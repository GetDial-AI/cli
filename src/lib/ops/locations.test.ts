import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../state.ts";
import { startMockApi } from "../../test-utils.ts";
import { getLocation, listLocations, requestLocation } from "./locations.ts";
import { isDialError } from "./errors.ts";

let tmp: string;
let api: { url: string; close: () => Promise<void> } | undefined;

const LOCATION = {
  address: "+14155550123",
  name: "Maya",
  latitude: 37.77,
  longitude: -122.42,
  accuracyMeters: 12,
  shortAddress: "San Francisco, CA",
  longAddress: "1 Market St, San Francisco, CA",
  locating: false,
  freshness: "live",
  locatedAt: "2026-12-18T10:00:00Z",
  expiresAt: null,
};

function auth(phoneNumberId: string | null = "pn_1") {
  writeAuth({
    apiKey: "sk",
    accountId: "a",
    email: "e",
    phoneNumber: "+14155550100",
    phoneNumberId,
  });
}

describe("ops/locations", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-locations-"));
    process.env.HOME = tmp;
    delete process.env.XDG_DATA_HOME;
  });
  afterEach(async () => {
    rmSync(tmp, { recursive: true, force: true });
    if (api) await api.close();
    api = undefined;
    delete process.env.DIAL_API_URL;
  });

  it("requestLocation posts the explicit fromNumber ref as-is", async () => {
    let seen: { body?: string } = {};
    api = await startMockApi((m, u, body) => {
      if (m === "POST" && u === "/api/v1/locations/requests") {
        seen = { body };
        return {
          status: 200,
          json: {
            status: "requested",
            fromNumberId: "pn_2",
            address: "+14155550123",
            groupId: null,
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();
    const result = await requestLocation({ toNumber: "+14155550123", fromNumber: "Support line" });
    assert.equal(result.status, "requested");
    assert.deepEqual(JSON.parse(seen.body ?? "{}"), {
      toNumber: "+14155550123",
      fromNumber: "Support line",
    });
  });

  it("requestLocation falls back to the saved default phoneNumberId for a one-to-one ask", async () => {
    let seen: { body?: string } = {};
    api = await startMockApi((m, u, body) => {
      if (m === "POST" && u === "/api/v1/locations/requests") {
        seen = { body };
        return {
          status: 200,
          json: {
            status: "requested",
            fromNumberId: "pn_1",
            address: "+14155550123",
            groupId: null,
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();
    await requestLocation({ toNumber: "+14155550123" });
    assert.deepEqual(JSON.parse(seen.body ?? "{}"), {
      toNumber: "+14155550123",
      fromNumber: "pn_1",
    });
  });

  it("requestLocation in a group does not inherit the saved default from-number", async () => {
    let seen: { body?: string } = {};
    api = await startMockApi((m, u, body) => {
      if (m === "POST" && u === "/api/v1/locations/requests") {
        seen = { body };
        return {
          status: 200,
          json: {
            status: "requested",
            fromNumberId: "pn_9",
            address: "+14155550123",
            groupId: "grp_1",
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();
    const result = await requestLocation({ groupId: "grp_1", address: "+14155550123" });
    assert.equal(result.groupId, "grp_1");
    assert.deepEqual(JSON.parse(seen.body ?? "{}"), {
      groupId: "grp_1",
      address: "+14155550123",
    });
  });

  it("requestLocation omits fromNumber when neither an override nor a default exists", async () => {
    let seen: { body?: string } = {};
    api = await startMockApi((m, u, body) => {
      if (m === "POST" && u === "/api/v1/locations/requests") {
        seen = { body };
        return {
          status: 200,
          json: {
            status: "requested",
            fromNumberId: "pn_p",
            address: "+14155550123",
            groupId: null,
          },
        };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth(null);
    await requestLocation({ toNumber: "+14155550123" });
    assert.deepEqual(JSON.parse(seen.body ?? "{}"), { toNumber: "+14155550123" });
  });

  it("requestLocation maps an API error to a DialError with the response status", async () => {
    api = await startMockApi((m, u) =>
      m === "POST" && u === "/api/v1/locations/requests"
        ? {
            status: 400,
            json: { error: "Location sharing is only available on iMessage numbers." },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();
    await assert.rejects(requestLocation({ toNumber: "+14155550123" }), (err: unknown) => {
      assert.ok(isDialError(err));
      assert.equal(err.status, 400);
      assert.match(err.message, /only available on iMessage numbers/);
      return true;
    });
  });

  it("getLocation URL-encodes the address into the path and forwards fromNumber", async () => {
    let seenUrl = "";
    api = await startMockApi((m, u) => {
      if (m === "GET" && u.startsWith("/api/v1/locations/")) {
        seenUrl = u;
        return { status: 200, json: LOCATION };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();
    const loc = await getLocation({ address: "+14155550123", fromNumber: "+14155550100" });
    assert.deepEqual(loc, LOCATION);
    assert.equal(seenUrl, "/api/v1/locations/%2B14155550123?fromNumber=%2B14155550100");
  });

  it("getLocation falls back to the saved default number", async () => {
    let seenUrl = "";
    api = await startMockApi((m, u) => {
      if (m === "GET" && u.startsWith("/api/v1/locations/")) {
        seenUrl = u;
        return { status: 200, json: LOCATION };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth();
    await getLocation({ address: "maya@example.com" });
    assert.equal(seenUrl, "/api/v1/locations/maya%40example.com?fromNumber=pn_1");
  });

  it("getLocation maps a 404 to a not_found DialError", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u.startsWith("/api/v1/locations/")
        ? {
            status: 404,
            json: { error: "This contact is not sharing their location with this number." },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();
    await assert.rejects(getLocation({ address: "+14155550123" }), (err: unknown) => {
      assert.ok(isDialError(err));
      assert.equal(err.code, "not_found");
      assert.equal(err.status, 404);
      return true;
    });
  });

  it("listLocations returns the array and omits fromNumber when no default exists", async () => {
    let seenUrl = "";
    api = await startMockApi((m, u) => {
      if (m === "GET" && u.startsWith("/api/v1/locations")) {
        seenUrl = u;
        return { status: 200, json: { locations: [LOCATION] } };
      }
      return undefined;
    });
    process.env.DIAL_API_URL = api.url;
    auth(null);
    assert.deepEqual(await listLocations(), [LOCATION]);
    assert.equal(seenUrl, "/api/v1/locations");
  });
});
