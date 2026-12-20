import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeAuth } from "../../lib/state.ts";
import { startMockApi } from "../../test-utils.ts";
import { runLocationRequest } from "./request.ts";
import { runLocationGet } from "./get.ts";
import { runLocationList } from "./list.ts";

let tmp: string;
let api: { url: string; close: () => Promise<void> } | undefined;
let logged: string[];
let errored: string[];
const realLog = console.log;
const realError = console.error;

const LOCATION = {
  address: "+14155550123",
  name: null,
  latitude: null,
  longitude: null,
  accuracyMeters: null,
  shortAddress: null,
  longAddress: null,
  locating: true,
  freshness: "unknown",
  locatedAt: null,
  expiresAt: null,
};

function auth() {
  writeAuth({
    apiKey: "sk",
    accountId: "a",
    email: "e",
    phoneNumber: "+14155550100",
    phoneNumberId: "pn_default",
  });
}

describe("dial location", () => {
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "dial-location-cmd-"));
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

  // No mock API in the validation cases: a request would fail with a connection error
  // rather than return the asserted exit code, which proves the check ran locally.
  it("refuses --to together with --group, and neither, without calling the API", async () => {
    auth();
    assert.equal(await runLocationRequest({ to: "+14155550123", group: "grp_1", json: false }), 2);
    assert.equal(await runLocationRequest({ json: false }), 2);
    assert.equal(errored.filter((e) => /exactly one of --to and --group/.test(e)).length, 2);
  });

  it("refuses --group without --address", async () => {
    auth();
    assert.equal(await runLocationRequest({ group: "grp_1", json: false }), 2);
    assert.match(errored.join("\n"), /--address is required with --group/);
  });

  it("request --json emits ok plus the API shape", async () => {
    api = await startMockApi((m, u) =>
      m === "POST" && u === "/api/v1/locations/requests"
        ? {
            status: 200,
            json: {
              status: "requested",
              fromNumberId: "pn_default",
              address: "+14155550123",
              groupId: null,
            },
          }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();
    assert.equal(await runLocationRequest({ to: "+14155550123", json: true }), 0);
    assert.deepEqual(JSON.parse(logged[0]), {
      ok: true,
      status: "requested",
      fromNumberId: "pn_default",
      address: "+14155550123",
      groupId: null,
    });
  });

  it("get renders a contact still locating without printing null", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u.startsWith("/api/v1/locations/%2B14155550123")
        ? { status: 200, json: LOCATION }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();
    assert.equal(await runLocationGet({ address: "+14155550123", json: false }), 0);
    const out = logged.join("\n");
    assert.match(out, /locating/);
    assert.ok(!out.includes("null"), `null must not print literally: ${out}`);
  });

  it("get exits 1 with the API message when the contact is not sharing", async () => {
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
    assert.equal(await runLocationGet({ address: "+14155550123", json: true }), 1);
    const out = JSON.parse(logged[0]);
    assert.equal(out.ok, false);
    assert.equal(out.code, "not_found");
    assert.equal(out.status, 404);
  });

  it("list --json wraps the array, and says so plainly when nobody shares", async () => {
    api = await startMockApi((m, u) =>
      m === "GET" && u.startsWith("/api/v1/locations")
        ? { status: 200, json: { locations: [] } }
        : undefined,
    );
    process.env.DIAL_API_URL = api.url;
    auth();
    assert.equal(await runLocationList({ json: true }), 0);
    assert.deepEqual(JSON.parse(logged[0]), { ok: true, locations: [] });
    assert.equal(await runLocationList({ json: false }), 0);
    assert.match(logged[1], /nobody is sharing/);
  });
});
