import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../state.ts";
import { startMockApi } from "../../test-utils.ts";
import { addGroupParticipants, listGroups, listGroupParticipants } from "./groups.ts";
import { isDialError } from "./errors.ts";
import { sendMessage, listMessages } from "./messages.ts";

let tmp: string;
let api: { url: string; close: () => Promise<void> };

function auth() {
  writeAuth({
    apiKey: "sk",
    accountId: "a",
    email: "e",
    phoneNumber: "+15550000",
    phoneNumberId: "pn_default",
  });
}

describe("ops/groups", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-groups-"));
    process.env.HOME = tmp;
    delete process.env.XDG_DATA_HOME;
  });
  afterEach(async () => {
    rmSync(tmp, { recursive: true, force: true });
    if (api) await api.close();
    delete process.env.DIAL_API_URL;
  });

  it("listGroups returns the groups, including one no line could name", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/groups"
        ? {
            status: 200,
            json: {
              groups: [
                { id: "grp_1", name: "Planning bday party", createdAt: "2026-09-01T00:00:00Z" },
                { id: "grp_2", name: null, createdAt: "2026-09-02T00:00:00Z" },
              ],
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    const groups = await listGroups();
    assert.equal(groups.length, 2);
    assert.equal(groups[0].name, "Planning bday party");
    // A group whose name could not be read is still a group, not an error.
    assert.equal(groups[1].name, null);
  });

  it("listGroups passes a group's description and photo through", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/groups"
        ? {
            status: 200,
            json: {
              groups: [
                {
                  id: "grp_1",
                  channel: "whatsapp",
                  name: "Launch crew",
                  description: "Planning the launch",
                  avatarUrl: "https://example.com/avatars/av_1.jpg",
                  createdAt: "2026-09-01T00:00:00Z",
                },
                {
                  id: "grp_2",
                  channel: "imessage",
                  name: null,
                  description: null,
                  avatarUrl: null,
                  createdAt: "2026-09-02T00:00:00Z",
                },
              ],
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    const groups = await listGroups();
    assert.equal(groups[0].description, "Planning the launch");
    assert.equal(groups[0].avatarUrl, "https://example.com/avatars/av_1.jpg");
    assert.equal(groups[1].description, null);
    assert.equal(groups[1].avatarUrl, null);
  });

  it("listGroupParticipants reads the group's participants by id", async () => {
    let seenUrl = "";
    api = await startMockApi((m, u) => {
      if (m !== "GET" || !u.endsWith("/participants")) return undefined;
      seenUrl = u;
      return {
        status: 200,
        json: { participants: [{ number: "+14155550101", name: "Ana", avatarUrl: null }] },
      };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const participants = await listGroupParticipants("grp 1");
    // The id is path-encoded, never spliced in raw.
    assert.equal(seenUrl, "/api/v1/groups/grp%201/participants");
    assert.deepEqual(participants, [{ number: "+14155550101", name: "Ana", avatarUrl: null }]);
  });

  it("listGroupParticipants maps 404, 400 and 503 to stable codes", async () => {
    let status = 404;
    api = await startMockApi((m, u) =>
      m === "GET" && u.endsWith("/participants")
        ? { status, json: { error: `status ${status}` } }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    for (const [s, code] of [
      [404, "not_found"],
      [400, "bad_request"],
      [503, "whatsapp_unavailable"],
      [500, "list_failed"],
    ] as const) {
      status = s;
      await assert.rejects(
        listGroupParticipants("grp_1"),
        (e) => isDialError(e) && e.code === code && e.status === s,
      );
    }
  });

  it("addGroupParticipants posts the participants and does NOT inherit the saved from-number", async () => {
    // The group already has the account's lines in it; with no line named, the server
    // picks one of them. The saved default may not be in the group at all.
    let seenUrl = "";
    let seenBody = "";
    api = await startMockApi((m, u, body) => {
      if (m !== "POST" || !u.endsWith("/participants")) return undefined;
      seenUrl = u;
      seenBody = body;
      return {
        status: 200,
        json: {
          added: ["+14155550101"],
          notAdded: [{ number: "+14155550102", reason: "already_member" }],
        },
      };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const res = await addGroupParticipants("grp 1", {
      participants: ["+14155550101", "+14155550102"],
    });
    // The id is path-encoded, never spliced in raw.
    assert.equal(seenUrl, "/api/v1/groups/grp%201/participants");
    assert.deepEqual(JSON.parse(seenBody), { participants: ["+14155550101", "+14155550102"] });
    assert.deepEqual(res, {
      added: ["+14155550101"],
      notAdded: [{ number: "+14155550102", reason: "already_member" }],
    });
  });

  it("addGroupParticipants forwards an explicitly named line, and refuses both selectors", async () => {
    const bodies: Record<string, unknown>[] = [];
    api = await startMockApi((m, u, body) => {
      if (m !== "POST" || !u.endsWith("/participants")) return undefined;
      bodies.push(JSON.parse(body));
      return { status: 200, json: { added: ["+14155550101"], notAdded: [] } };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    await addGroupParticipants("grp_1", { participants: ["+14155550101"], fromNumber: "Support" });
    await addGroupParticipants("grp_1", { participants: ["+14155550101"], fromNumberId: "pn_x" });
    assert.deepEqual(bodies, [
      { participants: ["+14155550101"], fromNumber: "Support" },
      { participants: ["+14155550101"], fromNumberId: "pn_x" },
    ]);

    await assert.rejects(
      addGroupParticipants("grp_1", {
        participants: ["+14155550101"],
        fromNumber: "Support",
        fromNumberId: "pn_x",
      }),
      (e) => isDialError(e) && e.code === "from_number_conflict",
    );
    assert.equal(bodies.length, 2, "a conflicting selector never reaches the API");
  });

  it("addGroupParticipants maps each refusal to a stable code", async () => {
    let status = 404;
    let serverCode: string | undefined;
    api = await startMockApi((m, u) =>
      m === "POST" && u.endsWith("/participants")
        ? {
            status,
            json: { error: `status ${status}`, ...(serverCode ? { code: serverCode } : {}) },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    for (const [s, sent, code] of [
      [404, "not_found", "not_found"],
      [400, "bad_request", "bad_request"],
      [403, "group_admin_only", "group_admin_only"],
      // Another 403 keeps the server's own code rather than being read as admin-only.
      [403, "whatsapp_inbound_first", "whatsapp_inbound_first"],
      [403, undefined, "add_failed"],
      [409, "no_line_in_group", "no_line_in_group"],
      [429, "rate_limited", "rate_limited"],
      [503, "whatsapp_unavailable", "whatsapp_unavailable"],
      [502, "upstream", "add_failed"],
    ] as const) {
      status = s;
      serverCode = sent;
      await assert.rejects(
        addGroupParticipants("grp_1", { participants: ["+14155550101"] }),
        (e) => isDialError(e) && e.code === code && e.status === s,
        `${s} ${sent ?? "(no code)"} should map to ${code}`,
      );
    }
  });

  it("a group send carries groupId and does NOT inherit the saved from-number", async () => {
    // The saved default exists to be filled in — but a group already names its line,
    // and the server refuses a from-number that disagrees with the group. Inheriting it
    // would turn the onboarding convenience into a failed send.
    let seenBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "POST" && u === "/api/v1/messages") {
        seenBody = body;
        return {
          status: 201,
          json: {
            message: {
              id: "m1",
              from: "+15550000",
              to: null,
              groupId: "grp_1",
              body: "hi",
              channel: "whatsapp",
              status: "unknown",
            },
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const msg = await sendMessage({ groupId: "grp_1", body: "hi" });
    const parsed = JSON.parse(seenBody);
    assert.equal(parsed.groupId, "grp_1");
    assert.ok(!("to" in parsed), "to must be absent on a group send");
    assert.ok(!("fromNumberId" in parsed), "the saved default must not be applied to a group send");
    assert.equal(msg.to, null);
    assert.equal(msg.groupId, "grp_1");
  });

  it("an explicit from-number IS forwarded on a group send", async () => {
    // Allowed, and checked server-side against the group's own line — the CLI does not
    // second-guess a line the caller named on purpose.
    let seenBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "POST" && u === "/api/v1/messages") {
        seenBody = body;
        return {
          status: 201,
          json: {
            message: {
              id: "m2",
              from: "+1",
              to: null,
              groupId: "grp_1",
              body: "hi",
              channel: "whatsapp",
              status: "unknown",
            },
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    await sendMessage({ groupId: "grp_1", body: "hi", fromNumber: "Support line" });
    assert.equal(JSON.parse(seenBody).fromNumber, "Support line");
  });

  it("a channel is sent only when named", async () => {
    const bodies: string[] = [];
    api = await startMockApi((m, u, body) => {
      if (m === "POST" && u === "/api/v1/messages") {
        bodies.push(body);
        return {
          status: 201,
          json: {
            message: {
              id: "m3",
              from: "+1",
              to: "+2",
              body: "hi",
              channel: "whatsapp",
              status: "unknown",
            },
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    await sendMessage({ to: "+15551111", body: "hi", channel: "whatsapp" });
    await sendMessage({ to: "+15551111", body: "hi" });
    assert.equal(JSON.parse(bodies[0]).channel, "whatsapp");
    // The send schema is strict: an empty channel field would be a 400, not a no-op.
    assert.ok(!("channel" in JSON.parse(bodies[1])), "an unset channel must not be sent");
  });

  it("listMessages puts groupId in the query", async () => {
    let seenUrl = "";
    api = await startMockApi((m, u) => {
      if (m === "GET" && u.startsWith("/api/v1/messages")) {
        seenUrl = u;
        return { status: 200, json: { messages: [] } };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    await listMessages({ groupId: "grp_1", direction: "inbound" });
    assert.match(seenUrl, /groupId=grp_1/);
    assert.match(seenUrl, /direction=inbound/);
  });
});
