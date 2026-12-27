import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../../lib/state.ts";
import { startMockApi } from "../../test-utils.ts";
import { runGroupParticipants } from "./participants.ts";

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

const PARTICIPANTS = [
  {
    number: "+14155550101",
    name: "Ana",
    avatarUrl: "https://example.com/avatars/av_1.jpg",
    role: "creator",
  },
  { number: null, username: "sample.user_7", name: "Ben", avatarUrl: null, role: "admin" },
  { number: "+14155550102", name: null, avatarUrl: null, role: null },
];

async function serve(status: number, json: unknown) {
  api = await startMockApi((m, u) => (m === "GET" && u === PATH ? { status, json } : undefined));
  process.env.DIAL_API_URL = api.url;
  auth();
}

describe("group participants", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-group-participants-"));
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

  it("prints one row per member, with a dash for anything unknown", async () => {
    await serve(200, { participants: PARTICIPANTS });

    assert.equal(await runGroupParticipants({ groupId: "grp_1", json: false }), 0);
    assert.equal(logged.length, 3);
    assert.match(
      logged[0],
      /^\+14155550101\s+Ana\s+https:\/\/example\.com\/avatars\/av_1\.jpg\s+—\s+creator$/,
    );
    assert.match(logged[1], /^—\s+Ben\s+—\s+sample\.user_7\s+admin$/);
    assert.match(logged[2], /^\+14155550102\s+—\s+—\s+—\s+—$/);
    const out = logged.join("\n");
    assert.ok(!out.includes("null"), `a null field must not print as "null": ${out}`);
  });

  it("--json emits the participants unchanged", async () => {
    await serve(200, { participants: PARTICIPANTS });

    assert.equal(await runGroupParticipants({ groupId: "grp_1", json: true }), 0);
    assert.deepEqual(JSON.parse(logged[0]), { ok: true, participants: PARTICIPANTS });
  });

  it("says so plainly when the group has no participants", async () => {
    await serve(200, { participants: [] });

    assert.equal(await runGroupParticipants({ groupId: "grp_1", json: false }), 0);
    assert.match(logged.join("\n"), /no participants/);
  });

  it("a 503 surfaces the server's try-again message as whatsapp_unavailable", async () => {
    await serve(503, {
      code: "whatsapp_unavailable",
      error: "The group's line didn't answer in time. Try again.",
    });

    assert.equal(await runGroupParticipants({ groupId: "grp_1", json: true }), 2);
    assert.deepEqual(JSON.parse(logged[0]), {
      ok: false,
      code: "whatsapp_unavailable",
      message: "The group's line didn't answer in time. Try again.",
      status: 503,
    });
  });

  it("a 409 surfaces as no_line_in_group, a caller error with no retry", async () => {
    await serve(409, {
      code: "no_line_in_group",
      error: "None of your lines is in this group anymore.",
    });

    assert.equal(await runGroupParticipants({ groupId: "grp_1", json: true }), 1);
    assert.deepEqual(JSON.parse(logged[0]), {
      ok: false,
      code: "no_line_in_group",
      message: "None of your lines is in this group anymore.",
      status: 409,
    });
  });

  it("an iMessage group (400) and an unknown group (404) are caller errors", async () => {
    await serve(400, { error: "Participants are only available on WhatsApp groups." });
    assert.equal(await runGroupParticipants({ groupId: "grp_1", json: false }), 1);
    assert.match(errored.join("\n"), /only available on WhatsApp groups/);

    await api?.close();
    await serve(404, { error: "Group not found" });
    assert.equal(await runGroupParticipants({ groupId: "grp_1", json: true }), 1);
    assert.equal(JSON.parse(logged.at(-1) as string).code, "not_found");
  });
});
