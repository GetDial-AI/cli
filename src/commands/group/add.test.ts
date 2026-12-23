import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../../lib/state.ts";
import { startMockApi } from "../../test-utils.ts";
import { runGroupAdd } from "./add.ts";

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

const ADDED = {
  added: ["+14155550101"],
  notAdded: [
    { number: "+14155550102", reason: "privacy_restricted" },
    { number: "+14155550103", reason: "already_member" },
    { number: null, reason: "not_added" },
  ],
};

async function serve(status: number, json: unknown, onBody?: (body: string) => void) {
  api = await startMockApi((m, u, body) => {
    if (m !== "POST" || u !== PATH) return undefined;
    onBody?.(body);
    return { status, json };
  });
  process.env.DIAL_API_URL = api.url;
  auth();
}

describe("group add", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-group-add-"));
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

  it("posts the numbers with no from-number, and prints who was and wasn't added", async () => {
    let seenBody = "";
    await serve(200, ADDED, (b) => {
      seenBody = b;
    });

    const code = await runGroupAdd({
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
    assert.match(out, /added:\s+\+14155550101/);
    assert.match(out, /\+14155550102.*their privacy settings only let contacts add them/);
    assert.match(out, /\+14155550103.*in the group already/);
    // A participant the line couldn't name still gets a line, never the literal "null".
    assert.match(out, /unknown number.*couldn't be added/);
    assert.ok(!out.includes("null"), `must not print "null": ${out}`);
  });

  it("--from-number is sent as fromNumber, --from-number-id as fromNumberId", async () => {
    const bodies: Record<string, unknown>[] = [];
    await serve(200, { added: ["+14155550101"], notAdded: [] }, (b) => {
      bodies.push(JSON.parse(b));
    });

    await runGroupAdd({
      groupId: "grp_1",
      numbers: ["+14155550101"],
      fromNumber: "+14155550199",
      json: false,
    });
    await runGroupAdd({
      groupId: "grp_1",
      numbers: ["+14155550101"],
      fromNumberId: "pn_x",
      json: false,
    });
    assert.deepEqual(bodies, [
      { participants: ["+14155550101"], fromNumber: "+14155550199" },
      { participants: ["+14155550101"], fromNumberId: "pn_x" },
    ]);
  });

  it("--json emits the API shape unchanged with ok:true", async () => {
    await serve(200, ADDED);

    assert.equal(await runGroupAdd({ groupId: "grp_1", numbers: ["+14155550101"], json: true }), 0);
    assert.deepEqual(JSON.parse(logged[0]), { ok: true, ...ADDED });
  });

  it("a 403 surfaces as group_admin_only, a caller error with no retry", async () => {
    await serve(403, {
      code: "group_admin_only",
      error: "Only admins can add members to this group.",
    });

    assert.equal(await runGroupAdd({ groupId: "grp_1", numbers: ["+14155550101"], json: true }), 1);
    assert.deepEqual(JSON.parse(logged[0]), {
      ok: false,
      code: "group_admin_only",
      message: "Only admins can add members to this group.",
      status: 403,
    });
  });

  it("a 409 surfaces as no_line_in_group, a caller error with no retry", async () => {
    await serve(409, {
      code: "no_line_in_group",
      error: "None of your lines is in this group anymore.",
    });

    assert.equal(await runGroupAdd({ groupId: "grp_1", numbers: ["+14155550101"], json: true }), 1);
    assert.equal(JSON.parse(logged[0]).code, "no_line_in_group");
  });

  it("a 503 and a 429 are operation failures worth retrying, with the server's message", async () => {
    await serve(503, {
      code: "whatsapp_unavailable",
      error: "WhatsApp didn't confirm the add in time. It's safe to try again.",
    });
    assert.equal(await runGroupAdd({ groupId: "grp_1", numbers: ["+14155550101"], json: true }), 2);
    assert.deepEqual(JSON.parse(logged[0]), {
      ok: false,
      code: "whatsapp_unavailable",
      message: "WhatsApp didn't confirm the add in time. It's safe to try again.",
      status: 503,
    });

    await api?.close();
    await serve(429, {
      code: "rate_limited",
      error: "This line has added members too often recently. Try again later.",
    });
    assert.equal(
      await runGroupAdd({ groupId: "grp_1", numbers: ["+14155550101"], json: false }),
      2,
    );
    assert.match(errored.join("\n"), /too often recently/);
  });

  it("an iMessage group (400) and an unknown group (404) are caller errors", async () => {
    await serve(400, { error: "Adding members is only supported on WhatsApp groups." });
    assert.equal(
      await runGroupAdd({ groupId: "grp_1", numbers: ["+14155550101"], json: false }),
      1,
    );
    assert.match(errored.join("\n"), /only supported on WhatsApp groups/);

    await api?.close();
    await serve(404, { error: "Group not found" });
    assert.equal(await runGroupAdd({ groupId: "grp_1", numbers: ["+14155550101"], json: true }), 1);
    assert.equal(JSON.parse(logged.at(-1) as string).code, "not_found");
  });

  // --- local validation: refused before any HTTP call ------------------------------
  // No mock API is started, so a request would fail differently than asserted.

  it("refuses no numbers, or more than 256, without calling the API", async () => {
    auth();
    assert.equal(await runGroupAdd({ groupId: "grp_1", numbers: [], json: false }), 2);
    const many = Array.from({ length: 257 }, (_, i) => `+1415555${String(i).padStart(4, "0")}`);
    assert.equal(await runGroupAdd({ groupId: "grp_1", numbers: many, json: false }), 2);
    assert.match(errored.join("\n"), /at least one number/);
    assert.match(errored.join("\n"), /at most 256/);
  });

  it("refuses both --from-number and --from-number-id", async () => {
    auth();
    const code = await runGroupAdd({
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
