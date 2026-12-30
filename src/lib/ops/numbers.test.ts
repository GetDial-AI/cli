import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../state.ts";
import { startMockApi } from "../../test-utils.ts";
import {
  addVoiceToNumber,
  listNumbers,
  purchaseNumber,
  VOICE_CALLS_FLAG_CONFLICT,
  VOICE_CALLS_NOT_AVAILABLE,
  setNumberProperties,
  whatsappInProgress,
  WHATSAPP_NUMBERS_UNAVAILABLE,
} from "./numbers.ts";
import { whatsappConnectNextStep } from "../../commands/number/whatsapp.ts";
import { isDialError } from "./errors.ts";

let tmp: string;
let api: { url: string; close: () => Promise<void> };

function signIn() {
  writeAuth({
    apiKey: "sk_live_x",
    accountId: "a",
    email: "e",
    phoneNumber: "+15550000",
    phoneNumberId: "pn_1",
  });
}

describe("ops/numbers", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-numbers-"));
    process.env.HOME = tmp;
    delete process.env.XDG_DATA_HOME;
  });
  afterEach(async () => {
    rmSync(tmp, { recursive: true, force: true });
    if (api) await api.close();
    delete process.env.DIAL_API_URL;
  });

  it("listNumbers returns numbers + defaultNumberId from auth", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/numbers"
        ? { status: 200, json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] } }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    signIn();
    const { numbers, defaultNumberId } = await listNumbers();
    assert.equal(numbers.length, 1);
    assert.equal(defaultNumberId, "pn_1");
  });

  it("setNumberProperties throws number_not_found when E.164 absent", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u === "/api/v1/numbers" ? { status: 200, json: { numbers: [] } } : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    signIn();
    try {
      await setNumberProperties({ number: "+19998887777", inboundInstruction: "x" });
      assert.fail("expected throw");
    } catch (e) {
      assert.ok(isDialError(e) && e.code === "number_not_found");
    }
  });

  it("setNumberProperties PATCHes only the provided properties", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        return {
          status: 200,
          json: {
            number: { id: "pn_1", number: "+15550000", country: "US", nickname: "Support line" },
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await setNumberProperties({ number: "+15550000", nickname: "Support line" });
    assert.deepEqual(JSON.parse(patchBody), { nickname: "Support line" });
    assert.equal(n.nickname, "Support line");
  });

  it("setNumberProperties sends an empty-string nickname (clears it)", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        return {
          status: 200,
          json: { number: { id: "pn_1", number: "+15550000", country: "US", nickname: null } },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await setNumberProperties({ number: "+15550000", nickname: "" });
    assert.deepEqual(JSON.parse(patchBody), { nickname: "" });
    assert.equal(n.nickname, null);
  });

  it("setNumberProperties sends inboundLanguage, mapping an empty string to null (clears it)", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        return {
          status: 200,
          json: {
            number: { id: "pn_1", number: "+15550000", country: "US", inboundLanguage: "es-ES" },
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await setNumberProperties({ number: "+15550000", inboundLanguage: "es-ES" });
    assert.deepEqual(JSON.parse(patchBody), { inboundLanguage: "es-ES" });
    assert.equal(n.inboundLanguage, "es-ES");
    await setNumberProperties({ number: "+15550000", inboundLanguage: "" });
    assert.deepEqual(JSON.parse(patchBody), { inboundLanguage: null });
  });

  it("setNumberProperties sends forwardTo, mapping null and an empty string to null (stops forwarding)", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        const forwardTo = (JSON.parse(body) as { forwardTo: string | null }).forwardTo;
        return {
          status: 200,
          json: { number: { id: "pn_1", number: "+15550000", country: "US", forwardTo } },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await setNumberProperties({ number: "+15550000", forwardTo: "+18005550100" });
    assert.deepEqual(JSON.parse(patchBody), { forwardTo: "+18005550100" });
    assert.equal(n.forwardTo, "+18005550100");
    const cleared = await setNumberProperties({ number: "+15550000", forwardTo: null });
    assert.deepEqual(JSON.parse(patchBody), { forwardTo: null });
    assert.equal(cleared.forwardTo, null);
    await setNumberProperties({ number: "+15550000", forwardTo: "" });
    assert.deepEqual(JSON.parse(patchBody), { forwardTo: null });
  });

  it("setNumberProperties throws bad_request when no properties are given", async () => {
    signIn();
    try {
      await setNumberProperties({ number: "+15550000" });
      assert.fail("expected throw");
    } catch (e) {
      assert.ok(isDialError(e) && e.code === "bad_request");
    }
  });

  it("setNumberProperties sends maxCallDurationSeconds when set", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        return {
          status: 200,
          json: { number: { id: "pn_1", number: "+15550000", country: "US" } },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    await setNumberProperties({ number: "+15550000", maxCallDurationSeconds: 300 });
    assert.deepEqual(JSON.parse(patchBody), { maxCallDurationSeconds: 300 });
  });

  it("setNumberProperties sends null maxCallDurationSeconds to clear the cap", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        return {
          status: 200,
          json: { number: { id: "pn_1", number: "+15550000", country: "US" } },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    await setNumberProperties({ number: "+15550000", maxCallDurationSeconds: null });
    assert.deepEqual(JSON.parse(patchBody), { maxCallDurationSeconds: null });
  });

  it("setNumberProperties sends display-identity names in the JSON body (empty string clears)", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        return {
          status: 200,
          json: {
            number: {
              id: "pn_1",
              number: "+15550000",
              country: "US",
              firstName: "Maya",
              lastName: null,
            },
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await setNumberProperties({ number: "+15550000", firstName: "Maya", lastName: "" });
    assert.deepEqual(JSON.parse(patchBody), { firstName: "Maya", lastName: "" });
    assert.equal(n.firstName, "Maya");
  });

  it("setNumberProperties sends an http(s) avatar as avatarUrl in JSON", async () => {
    let patchBody = "";
    api = await startMockApi((m, u, body) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        return {
          status: 200,
          json: {
            number: {
              id: "pn_1",
              number: "+15550000",
              country: "US",
              avatarUrl: "https://getdial.ai/public-media/x.png",
            },
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await setNumberProperties({
      number: "+15550000",
      avatar: "https://cdn.example.com/a.png",
    });
    assert.deepEqual(JSON.parse(patchBody), { avatarUrl: "https://cdn.example.com/a.png" });
    assert.ok(n.avatarUrl);
  });

  it("setNumberProperties uploads a local avatar file as a multipart PATCH with the other fields as text parts", async () => {
    const png = Buffer.from("89504e470d0a1a0a", "hex");
    const avatarPath = join(tmp, "avatar.png");
    writeFileSync(avatarPath, png);
    let patchBody = "";
    let patchContentType = "";
    api = await startMockApi((m, u, body, headers) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1") {
        patchBody = body;
        patchContentType = String(headers?.["content-type"] ?? "");
        return {
          status: 200,
          json: { number: { id: "pn_1", number: "+15550000", country: "US", firstName: "Maya" } },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    await setNumberProperties({ number: "+15550000", firstName: "Maya", avatar: avatarPath });
    assert.match(patchContentType, /^multipart\/form-data; boundary=/);
    assert.match(patchBody, /name="firstName"[\s\S]*Maya/, "firstName travels as a text part");
    assert.match(
      patchBody,
      /name="avatar"; filename="avatar\.png"/,
      "the file part is named avatar",
    );
    assert.match(patchBody, /Content-Type: image\/png/i, "the part declares its image type");
  });

  it("setNumberProperties rejects an unsupported avatar file extension without hitting the API", async () => {
    signIn();
    const badPath = join(tmp, "avatar.tiff");
    writeFileSync(badPath, "x");
    try {
      await setNumberProperties({ number: "+15550000", avatar: badPath });
      assert.fail("expected throw");
    } catch (e) {
      assert.ok(isDialError(e) && e.code === "unsupported_avatar");
    }
  });

  it("purchaseNumber throws purchase_failed on non-2xx", async () => {
    api = await startMockApi((m, u) =>
      m === "POST" && u === "/api/v1/numbers"
        ? { status: 402, json: { error: "payment required" } }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    signIn();
    try {
      await purchaseNumber({ inboundInstruction: "x" });
      assert.fail("expected throw");
    } catch (e) {
      assert.ok(isDialError(e) && e.code === "purchase_failed" && e.status === 402);
    }
  });

  it("purchaseNumber maps a WhatsApp 503 to whatsapp_numbers_unavailable, safe to retry", async () => {
    api = await startMockApi((m, u) =>
      m === "POST" && u === "/api/v1/numbers"
        ? {
            status: 503,
            json: {
              error: "WhatsApp numbers are temporarily unavailable. Please try again shortly.",
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    signIn();
    try {
      await purchaseNumber({
        inboundInstruction: "x",
        explicitProgrammaticConsent: "y",
        includeImessage: true,
        whatsapp: true,
      });
      assert.fail("expected throw");
    } catch (e) {
      assert.ok(isDialError(e));
      assert.equal(e.code, "whatsapp_numbers_unavailable");
      assert.equal(e.message, WHATSAPP_NUMBERS_UNAVAILABLE);
      assert.equal(e.status, 503);
    }
  });

  it("a 503 without WhatsApp stays an ordinary purchase failure", async () => {
    api = await startMockApi((m, u) =>
      m === "POST" && u === "/api/v1/numbers"
        ? { status: 503, json: { error: "unavailable" } }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    signIn();
    try {
      await purchaseNumber({ inboundInstruction: "x", explicitProgrammaticConsent: "y" });
      assert.fail("expected throw");
    } catch (e) {
      assert.ok(isDialError(e) && e.code === "purchase_failed");
    }
  });

  for (const [label, opts, wanted] of [
    ["a Local number", { local: true }, { type: "local", capabilities: ["sms", "call"] }],
    ["a WhatsApp line", { whatsapp: true }, { capabilities: ["sms", "call", "whatsapp"] }],
  ] as const) {
    it(`--voice-calls buys ${label} with call in its capabilities`, async () => {
      let sent: Record<string, unknown> = {};
      api = await startMockApi((m, u, body) => {
        if (m !== "POST" || u !== "/api/v1/numbers") return undefined;
        sent = JSON.parse(body);
        return {
          status: 201,
          json: { number: { id: "pn_2", number: "+14155550123", country: "US" } },
        };
      });
      process.env.DIAL_API_URL = api.url;
      signIn();
      await purchaseNumber({
        inboundInstruction: "x",
        explicitProgrammaticConsent: "y",
        voiceCalls: true,
        ...opts,
      });
      for (const [k, v] of Object.entries(wanted)) assert.deepEqual(sent[k], v);
    });
  }

  it("--voice-calls without --local or --whatsapp, or with iMessage, is refused before anything is sent", async () => {
    let calls = 0;
    api = await startMockApi(() => {
      calls++;
      return { status: 201, json: {} };
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    for (const extra of [{}, { includeImessage: true, whatsapp: true }]) {
      await assert.rejects(
        purchaseNumber({
          inboundInstruction: "x",
          explicitProgrammaticConsent: "y",
          voiceCalls: true,
          ...extra,
        }),
        (e) =>
          isDialError(e) && e.code === "bad_request" && e.message === VOICE_CALLS_FLAG_CONFLICT,
      );
    }
    assert.equal(calls, 0);
  });

  it("addVoiceToNumber posts to the number's voice path and returns the number", async () => {
    api = await startMockApi((m, u) =>
      m === "POST" && u === "/api/v1/numbers/pn_1/voice"
        ? {
            status: 202,
            json: {
              number: {
                id: "pn_1",
                number: "+14155550123",
                country: "US",
                voiceRequestedAt: "2026-12-29T12:00:00.000Z",
              },
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await addVoiceToNumber("pn_1");
    assert.equal(n.voiceRequestedAt, "2026-12-29T12:00:00.000Z");
  });

  it("addVoiceToNumber returns the number with calls on when they're added at once", async () => {
    api = await startMockApi((m, u) =>
      m === "POST" && u === "/api/v1/numbers/pn_1/voice"
        ? {
            status: 200,
            json: {
              number: {
                id: "pn_1",
                number: "+14155550123",
                country: "US",
                capabilities: ["sms", "call"],
              },
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await addVoiceToNumber("pn_1");
    assert.equal(n.voiceRequestedAt, undefined);
  });

  it("addVoiceToNumber keeps the server's refusal, and names a 404 plainly", async () => {
    api = await startMockApi((_m, u) => {
      if (u === "/api/v1/numbers/pn_1/voice")
        return { status: 400, json: { error: "This number already has voice calls." } };
      if (u === "/api/v1/numbers/pn_x/voice") return { status: 404, json: { error: "Not found" } };
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    await assert.rejects(
      addVoiceToNumber("pn_1"),
      (e) =>
        isDialError(e) &&
        e.code === "voice_failed" &&
        e.status === 400 &&
        e.message === "This number already has voice calls.",
    );
    await assert.rejects(
      addVoiceToNumber("pn_x"),
      (e) =>
        isDialError(e) && e.code === "voice_unavailable" && e.message === VOICE_CALLS_NOT_AVAILABLE,
    );
  });

  it("warming_up counts as in progress; ready, failed and banned don't", () => {
    assert.equal(whatsappInProgress("provisioning"), true);
    assert.equal(whatsappInProgress("warming_up"), true);
    for (const s of ["ready", "failed", "banned"] as const)
      assert.equal(whatsappInProgress(s), false);
  });

  it("offline counts as in progress: Dial is reconnecting the line, so waiting makes sense", () => {
    assert.equal(whatsappInProgress("offline"), true);
    assert.equal(whatsappInProgress("paused"), false);
  });

  it("connecting WhatsApp tells the caller it takes hours and how to wait for it", () => {
    const text = whatsappConnectNextStep("pn_1");
    assert.match(text, /about 6 hours/);
    assert.match(text, /warming_up/);
    assert.match(
      text,
      /dial wait-for number\.status_changed -f status=ready -f phoneNumberId=pn_1 --timeout \d+/,
    );
  });

  it("setNumberProperties carries each channel's outcome as profileResults", async () => {
    const results = {
      imessage: { status: "updated" },
      whatsapp: {
        status: "failed",
        httpStatus: 400,
        error: "WhatsApp isn't ready on this number yet.",
        code: "bad_request",
      },
    };
    api = await startMockApi((m, u) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1")
        return {
          status: 200,
          json: {
            number: { id: "pn_1", number: "+15550000", country: "US", firstName: "Ana" },
            profileResults: results,
          },
        };
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    const n = await setNumberProperties({ number: "+15550000", channel: "both", name: "Ana Lee" });
    assert.equal(n.firstName, "Ana");
    assert.deepEqual(n.profileResults, results);
  });

  it("setNumberProperties names every channel when every display profile failed", async () => {
    const profileResults = {
      imessage: {
        status: "failed",
        httpStatus: 502,
        error: "The iMessage profile couldn't be updated.",
        code: "upstream",
      },
      whatsapp: {
        status: "failed",
        httpStatus: 400,
        error: "WhatsApp isn't ready on this number yet.",
        code: "bad_request",
      },
    };
    api = await startMockApi((m, u) => {
      if (m === "GET" && u === "/api/v1/numbers")
        return {
          status: 200,
          json: { numbers: [{ id: "pn_1", number: "+15550000", country: "US" }] },
        };
      if (m === "PATCH" && u === "/api/v1/numbers/pn_1")
        return {
          status: 502,
          json: {
            error: "The iMessage profile couldn't be updated.",
            code: "upstream",
            profileResults,
          },
        };
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    signIn();
    try {
      await setNumberProperties({ number: "+15550000", channel: "both", name: "Ana Lee" });
      assert.fail("expected throw");
    } catch (e) {
      assert.ok(isDialError(e));
      assert.equal(e.status, 502);
      assert.match(e.message, /Nothing was changed/);
      assert.match(e.message, /iMessage profile: The iMessage profile couldn't be updated\./);
      assert.match(e.message, /WhatsApp profile: WhatsApp isn't ready/);
      assert.deepEqual(e.data?.profileResults, profileResults);
    }
  });
});
