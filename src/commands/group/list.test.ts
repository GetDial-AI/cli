import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../../lib/state.ts";
import { startMockApi } from "../../test-utils.ts";
import { runGroupList } from "./list.ts";
import { runMessageSend } from "../message/send.ts";
import { runTypingStart } from "../typing/start.ts";
import { runTypingStop } from "../typing/stop.ts";
import { runNumberPurchase } from "../number/purchase.ts";

let tmp: string;
let api: { url: string; close: () => Promise<void> };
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

describe("group list and the group/channel flags", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-group-cmd-"));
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
    delete process.env.DIAL_API_URL;
  });

  it("renders ids, channels and names, and a dash for a group nobody could name", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/groups"
        ? {
            status: 200,
            json: {
              groups: [
                {
                  id: "grp_1",
                  channel: "whatsapp",
                  name: "Planning bday party",
                  createdAt: "2026-09-01T00:00:00Z",
                },
                { id: "grp_2", channel: "imessage", name: null, createdAt: "2026-09-02T00:00:00Z" },
              ],
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    assert.equal(await runGroupList({ json: false }), 0);
    const out = logged.join("\n");
    assert.match(out, /grp_1\s+whatsapp\s+Planning bday party/);
    // Never the literal "null", and never the id standing in for a name.
    assert.ok(!out.includes("null"), `a null name must not print as "null": ${out}`);
    assert.match(out, /grp_2\s+imessage\s+—/);
  });

  it("marks a suspended group, and --json carries suspended as the API sent it", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/groups"
        ? {
            status: 200,
            json: {
              groups: [
                {
                  id: "grp_1",
                  channel: "whatsapp",
                  name: "Book club",
                  suspended: true,
                  createdAt: "2026-09-01T00:00:00Z",
                },
                {
                  id: "grp_2",
                  channel: "whatsapp",
                  name: "Hikes",
                  suspended: false,
                  createdAt: "2026-09-02T00:00:00Z",
                },
              ],
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    assert.equal(await runGroupList({ json: false }), 0);
    const out = logged.join("\n");
    assert.match(out, /grp_1\s+whatsapp\s+Book club\s+\(suspended\)/);
    assert.ok(!/grp_2.*suspended/.test(out), `a group that isn't suspended has no marker: ${out}`);

    logged = [];
    assert.equal(await runGroupList({ json: true }), 0);
    const body = JSON.parse(logged.at(-1) as string);
    assert.equal(body.groups[0].suspended, true);
    assert.equal(body.groups[1].suspended, false);
  });

  it("--number-id sends numberId and narrows the list to that line", async () => {
    const seen: string[] = [];
    api = await startMockApi((m, u) => {
      if (m !== "GET" || !u.startsWith("/api/v1/groups")) return undefined;
      seen.push(u);
      return { status: 200, json: { groups: [] } };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    assert.equal(await runGroupList({ numberId: "pn_1", json: false }), 0);
    assert.deepEqual(seen, ["/api/v1/groups?numberId=pn_1"]);
    assert.match(logged.join("\n"), /no groups on that number/);
  });

  it("sends no numberId when the flag is absent", async () => {
    const seen: string[] = [];
    api = await startMockApi((m, u) => {
      if (m !== "GET" || !u.startsWith("/api/v1/groups")) return undefined;
      seen.push(u);
      return { status: 200, json: { groups: [] } };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    assert.equal(await runGroupList({ json: false }), 0);
    assert.deepEqual(seen, ["/api/v1/groups"]);
  });

  it("--json emits the API shape unchanged", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/groups"
        ? {
            status: 200,
            json: {
              groups: [
                { id: "grp_1", channel: "whatsapp", name: null, createdAt: "2026-09-01T00:00:00Z" },
              ],
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    assert.equal(await runGroupList({ json: true }), 0);
    assert.deepEqual(JSON.parse(logged[0]), {
      ok: true,
      groups: [{ id: "grp_1", channel: "whatsapp", name: null, createdAt: "2026-09-01T00:00:00Z" }],
    });
  });

  it("says so plainly when the account is in no groups", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/groups" ? { status: 200, json: { groups: [] } } : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();

    assert.equal(await runGroupList({ json: false }), 0);
    assert.match(logged.join("\n"), /no groups/);
  });

  // --- local validation: refused before any HTTP call ------------------------------
  //
  // No mock API is started in these, so a request would throw a connection error
  // rather than return the exit code asserted. That is the point: the check has to
  // happen locally, where the caller can be told which flag to fix.

  it("refuses --to together with --group, and neither, without calling the API", async () => {
    auth();
    assert.equal(
      await runMessageSend({ to: "+15551111", group: "grp_1", body: "hi", json: false }),
      2,
    );
    assert.equal(await runMessageSend({ body: "hi", json: false }), 2);
    assert.match(errored.join("\n"), /exactly one of --to and --group/);
  });

  it("refuses a channel that is not sms, imessage or whatsapp", async () => {
    auth();
    assert.equal(
      await runMessageSend({ to: "+15551111", body: "hi", channel: "rcs", json: false }),
      2,
    );
    assert.match(errored.join("\n"), /--channel must be one of sms, imessage, whatsapp/);
  });

  it("refuses a bad channel on both typing verbs", async () => {
    auth();
    assert.equal(await runTypingStart({ toNumber: "+15551111", channel: "rcs", json: false }), 2);
    assert.equal(await runTypingStop({ toNumber: "+15551111", channel: "rcs", json: false }), 2);
    assert.equal(errored.filter((e) => e.includes("--channel must be one of")).length, 2);
  });

  it("--whatsapp alone buys a WhatsApp line and says when it is inbound-first", async () => {
    const bodies: Record<string, unknown>[] = [];
    api = await startMockApi((m, u, body) => {
      if (m !== "POST" || u !== "/api/v1/numbers") return undefined;
      bodies.push(JSON.parse(body));
      return {
        status: 200,
        json: {
          number: {
            id: "pn_wa",
            number: "+15550001111",
            country: "US",
            whatsapp: {
              status: "ready",
              mode: "inbound_first",
              error: null,
              retryAvailableAt: null,
            },
          },
        },
      };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const code = await runNumberPurchase({
      inboundInstruction: "hi",
      explicitProgrammaticConsent: "consented",
      whatsapp: true,
      areaCode: "415",
      json: false,
    });
    assert.equal(code, 0);
    assert.deepEqual(bodies[0].capabilities, ["sms", "whatsapp"]);
    // Not the iMessage add-on flag, and no area code: a WhatsApp line ignores it.
    assert.equal(bodies[0].whatsapp, undefined);
    assert.equal(bodies[0].areaCode, undefined);
    assert.match(logged.join("\n"), /inbound-first/);
  });

  it("--local buys a Local number in the area code asked for", async () => {
    const bodies: Record<string, unknown>[] = [];
    api = await startMockApi((m, u, body) => {
      if (m !== "POST" || u !== "/api/v1/numbers") return undefined;
      bodies.push(JSON.parse(body));
      return {
        status: 201,
        json: {
          number: {
            id: "pn_local",
            number: "+14155550199",
            country: "US",
            capabilities: ["sms"],
            type: "local",
            setupStatus: "ready",
          },
        },
      };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const code = await runNumberPurchase({
      inboundInstruction: "hi",
      explicitProgrammaticConsent: "consented",
      local: true,
      areaCode: "415",
      json: false,
    });
    assert.equal(code, 0);
    assert.equal(bodies[0].type, "local");
    assert.equal(bodies[0].capabilities, undefined);
    // Strict for a Local number, so it is sent.
    assert.equal(bodies[0].areaCode, "415");
    assert.equal(bodies[0].whatsapp, undefined);
    assert.match(logged.join("\n"), /Local number/);
  });

  it("--local says nothing was charged when none is available", async () => {
    api = await startMockApi((m, u) => {
      if (m !== "POST" || u !== "/api/v1/numbers") return undefined;
      return {
        status: 503,
        json: { error: { code: "local_unavailable", message: "No Local numbers" } },
      };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const code = await runNumberPurchase({
      inboundInstruction: "hi",
      explicitProgrammaticConsent: "consented",
      local: true,
      json: false,
    });
    assert.notEqual(code, 0);
    assert.match(errored.join("\n"), /Nothing was bought or charged/);
  });

  it("--local --area-code with none in that area code says to try another, nothing charged", async () => {
    api = await startMockApi((m, u) => {
      if (m !== "POST" || u !== "/api/v1/numbers") return undefined;
      return { status: 404, json: { error: "No US numbers are available in area code 907." } };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const code = await runNumberPurchase({
      inboundInstruction: "hi",
      explicitProgrammaticConsent: "consented",
      local: true,
      areaCode: "907",
      json: false,
    });
    assert.notEqual(code, 0);
    assert.match(errored.join("\n"), /area code 907/);
    assert.match(errored.join("\n"), /Nothing was bought or charged/);
  });

  it("--local with --whatsapp is refused before anything is sent", async () => {
    let calls = 0;
    api = await startMockApi(() => {
      calls++;
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    const code = await runNumberPurchase({
      inboundInstruction: "hi",
      explicitProgrammaticConsent: "consented",
      local: true,
      whatsapp: true,
      json: false,
    });
    assert.notEqual(code, 0);
    assert.equal(calls, 0);
    assert.match(errored.join("\n"), /can't be bought together with iMessage or WhatsApp/);
  });

  it("--whatsapp with --include-imessage stays the iMessage add-on", async () => {
    const bodies: Record<string, unknown>[] = [];
    api = await startMockApi((m, u, body) => {
      if (m !== "POST" || u !== "/api/v1/numbers") return undefined;
      bodies.push(JSON.parse(body));
      return {
        status: 200,
        json: { number: { id: "pn_im", number: "+15550002222", country: "US" } },
      };
    });
    process.env.DIAL_API_URL = api.url;
    auth();

    await runNumberPurchase({
      inboundInstruction: "hi",
      explicitProgrammaticConsent: "consented",
      includeImessage: true,
      whatsapp: true,
      json: true,
    });
    assert.deepEqual(bodies[0].capabilities, ["sms", "call", "imessage"]);
    assert.equal(bodies[0].whatsapp, true);
  });
});
