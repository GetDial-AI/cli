import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../../lib/state.ts";
import { startMockApi } from "../../test-utils.ts";
import { runGroupRemove } from "./remove.ts";

let tmp: string;
let api: { url: string; close: () => Promise<void> } | undefined;
let logged: string[];
let errored: string[];
const realLog = console.log;
const realError = console.error;

function auth() {
  writeAuth({
    apiKey: "sk",
    accountId: "a",
    email: "e",
    phoneNumber: "+15550000",
    phoneNumberId: "pn_default",
  });
}

const PATH = "/api/v1/groups/grp_1/participants";

async function serve(status: number, json: unknown, onBody?: (body: string) => void) {
  api = await startMockApi((m, u, body) => {
    if (m !== "DELETE" || u !== PATH) return undefined;
    onBody?.(body);
    return { status, json };
  });
  process.env.DIAL_API_URL = api.url;
  auth();
}

describe("group remove", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-group-remove-"));
    process.env.HOME = tmp;
    delete process.env.XDG_DATA_HOME;
    logged = [];
    errored = [];
    console.log = (...a: unknown[]) => void logged.push(a.join(" "));
    console.error = (...a: unknown[]) => void errored.push(a.join(" "));
  });
  afterEach(async () => {
    console.log = realLog;
    console.error = realError;
    rmSync(tmp, { recursive: true, force: true });
    if (api) await api.close();
    api = undefined;
    delete process.env.DIAL_API_URL;
  });

  it("sends a DELETE with the numbers and no from-number, and prints who was and wasn't removed", async () => {
    let seenBody = "";
    await serve(
      200,
      {
        removed: ["+14155550101"],
        notRemoved: [
          { number: "+14155550102", reason: "not_member" },
          { number: "+14155550103", reason: "not_removed" },
          { number: null, reason: "not_removed" },
        ],
      },
      (b) => {
        seenBody = b;
      },
    );

    const code = await runGroupRemove({
      groupId: "grp_1",
      numbers: ["+14155550101", "+14155550102", "+14155550103"],
      json: false,
    });
    assert.equal(code, 0);
    // The saved default line is not sent: the server picks one of your lines in the group.
    assert.deepEqual(JSON.parse(seenBody), {
      participants: ["+14155550101", "+14155550102", "+14155550103"],
    });
    const out = logged.join("\n");
    assert.match(out, /removed:\s+\+14155550101/);
    assert.match(out, /not removed: \+14155550102 — not in the group/);
    assert.match(out, /not removed: \+14155550103 — couldn't be removed/);
    assert.match(out, /not removed: \(unknown number\) — couldn't be removed/);
    assert.ok(!out.includes("null"), `must not print "null": ${out}`);
  });

  it("forwards an explicit --from-number", async () => {
    let seenBody = "";
    await serve(200, { removed: ["+14155550101"], notRemoved: [] }, (b) => {
      seenBody = b;
    });

    const code = await runGroupRemove({
      groupId: "grp_1",
      numbers: ["+14155550101"],
      fromNumber: "+14155550199",
      json: false,
    });
    assert.equal(code, 0);
    assert.deepEqual(JSON.parse(seenBody), {
      participants: ["+14155550101"],
      fromNumber: "+14155550199",
    });
  });

  it("--json emits the API shape unchanged with ok:true", async () => {
    const body = {
      removed: ["+14155550101"],
      notRemoved: [{ number: "+14155550102", reason: "not_member" }],
    };
    await serve(200, body);

    assert.equal(
      await runGroupRemove({
        groupId: "grp_1",
        numbers: ["+14155550101", "+14155550102"],
        fromNumberId: "pn_x",
        json: true,
      }),
      0,
    );
    assert.deepEqual(JSON.parse(logged[0]), { ok: true, ...body });
  });

  it("a 403 surfaces as group_admin_required, a caller error with no retry", async () => {
    await serve(403, {
      code: "group_admin_required",
      error: "Only group admins can remove members.",
    });

    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: true }),
      1,
    );
    assert.deepEqual(JSON.parse(logged[0]), {
      ok: false,
      code: "group_admin_required",
      message: "Only group admins can remove members.",
      status: 403,
    });
  });

  it("a 409 is no_line_in_group (exit 1); a 503 and a 429 are worth retrying (exit 2)", async () => {
    await serve(409, {
      code: "no_line_in_group",
      error: "None of your lines is in this group anymore.",
    });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: true }),
      1,
    );
    assert.equal(JSON.parse(logged.at(-1) as string).code, "no_line_in_group");

    await api?.close();
    await serve(503, {
      code: "whatsapp_unavailable",
      error: "WhatsApp didn't confirm the change in time. It's safe to try again.",
    });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: true }),
      2,
    );
    assert.equal(JSON.parse(logged.at(-1) as string).code, "whatsapp_unavailable");

    await api?.close();
    await serve(429, {
      code: "rate_limited",
      error: "This line has removed group members too often recently. Try again later.",
    });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: false }),
      2,
    );
    assert.match(errored.join("\n"), /too often recently/);
  });

  it("a 409 for a suspended group is group_suspended (exit 1), with the server's message", async () => {
    await serve(409, {
      code: "group_suspended",
      error: "This group is suspended on WhatsApp, so it can't be changed.",
    });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: true }),
      1,
    );
    assert.equal(JSON.parse(logged.at(-1) as string).code, "group_suspended");

    await api?.close();
    await serve(409, {
      code: "group_suspended",
      error: "This group is suspended on WhatsApp, so it can't be changed.",
    });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: false }),
      1,
    );
    assert.match(errored.join("\n"), /suspended on WhatsApp/);
  });

  it("a 502 is remove_failed (exit 2)", async () => {
    await serve(502, { error: "WhatsApp refused to remove them from the group." });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: true }),
      2,
    );
    assert.equal(JSON.parse(logged.at(-1) as string).code, "remove_failed");
  });

  it("an iMessage group (400) and an unknown group (404) are caller errors", async () => {
    await serve(400, { error: "Removing members is only supported on WhatsApp groups." });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: false }),
      1,
    );
    assert.match(errored.join("\n"), /only supported on WhatsApp groups/);

    await api?.close();
    await serve(404, { error: "Group not found" });
    assert.equal(
      await runGroupRemove({ groupId: "grp_1", numbers: ["+14155550101"], json: true }),
      1,
    );
    assert.equal(JSON.parse(logged.at(-1) as string).code, "not_found");
  });

  // --- local validation: refused before any HTTP call ------------------------------

  it("refuses no numbers, or more than 256, without calling the API", async () => {
    auth();
    assert.equal(await runGroupRemove({ groupId: "grp_1", numbers: [], json: false }), 2);
    const many = Array.from({ length: 257 }, (_, i) => `+1415555${String(i).padStart(4, "0")}`);
    assert.equal(await runGroupRemove({ groupId: "grp_1", numbers: many, json: false }), 2);
    assert.match(errored.join("\n"), /at least one number to remove/);
    assert.match(errored.join("\n"), /at most 256/);
  });

  it("refuses both --from-number and --from-number-id", async () => {
    auth();
    const code = await runGroupRemove({
      groupId: "grp_1",
      numbers: ["+14155550101"],
      fromNumber: "+14155550199",
      fromNumberId: "pn_x",
      json: false,
    });
    assert.equal(code, 2);
    assert.match(errored.join("\n"), /only one of --from-number and --from-number-id/);
  });
});
