import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../../lib/state.ts";
import { startMockApi } from "../../test-utils.ts";
import { runMessageList } from "./list.ts";

let tmp: string;
let api: { url: string; close: () => Promise<void> } | undefined;
let logged: string[];
let messages: Record<string, unknown>[];
const realLog = console.log;

const MESSAGES = [
  {
    id: "m1",
    from: "+14155550101",
    senderName: "Ana",
    to: null,
    groupId: "grp_1",
    body: "see you there",
    channel: "whatsapp",
    status: "received",
    direction: "inbound",
    createdAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "m2",
    from: "+14155550000",
    senderName: null,
    to: "+14155550102",
    body: "hello",
    channel: "sms",
    status: "delivered",
    direction: "outbound",
    createdAt: "2026-12-01T00:01:00Z",
  },
];

describe("message list", () => {
  beforeEach(async () => {
    tmp = mkdtempSync(join(tmpdir(), "dial-message-list-"));
    process.env.HOME = tmp;
    delete process.env.XDG_DATA_HOME;
    logged = [];
    messages = MESSAGES;
    console.log = (...a: unknown[]) => void logged.push(a.join(" "));
    api = await startMockApi((m, u) =>
      m === "GET" && u.startsWith("/api/v1/messages")
        ? { status: 200, json: { messages } }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    writeAuth({
      apiKey: "sk",
      accountId: "a",
      email: "e",
      phoneNumber: "+14155550000",
      phoneNumberId: "pn_default",
    });
  });
  afterEach(async () => {
    console.log = realLog;
    rmSync(tmp, { recursive: true, force: true });
    if (api) await api.close();
    api = undefined;
    delete process.env.DIAL_API_URL;
  });

  it("shows a sender's WhatsApp name next to their number, and nothing when there is none", async () => {
    assert.equal(await runMessageList({ json: false }), 0);
    assert.match(logged[0], /\+14155550101 \(Ana\) -> group grp_1 {2}see you there/);
    assert.match(logged[1], /\+14155550000 -> \+14155550102 {2}hello/);
    assert.ok(!logged.join("\n").includes("null"));
  });

  it("explains a hidden verification code once, under the list", async () => {
    await runMessageList({ json: false });
    assert.ok(!logged.join("\n").includes("Local number"));

    logged = [];
    const hidden = { ...MESSAGES[0], body: "Your verification code: ••••••", codeHidden: true };
    messages = [hidden, hidden];
    await runMessageList({ json: false });
    assert.equal(logged.length, 3);
    assert.match(logged[2], /hidden on Virtual numbers.*dial number purchase --local/);
  });

  it("--json passes senderName through", async () => {
    assert.equal(await runMessageList({ json: true }), 0);
    const out = JSON.parse(logged[0]);
    assert.equal(out.messages[0].senderName, "Ana");
    assert.equal(out.messages[1].senderName, null);
  });
});
