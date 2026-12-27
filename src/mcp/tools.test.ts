import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { tools } from "./tools/index.ts";
import { OPERATIONAL_TOOL_NAMES, LOCAL_ONLY_TOOL_NAMES } from "./tools/tool-names.ts";
import { sendMessageTool } from "./tools/send-message.ts";
import { replyToMessageTool } from "./tools/reply-to-message.ts";
import { placeCallTool } from "./tools/place-call.ts";
import { getCallTool } from "./tools/get-call.ts";
import { listCallsTool } from "./tools/list-calls.ts";
import { startTypingTool } from "./tools/start-typing.ts";
import { stopTypingTool } from "./tools/stop-typing.ts";
import { requestLocationTool } from "./tools/request-location.ts";
import { getLocationTool } from "./tools/get-location.ts";
import { listLocationsTool } from "./tools/list-locations.ts";
import { authVerifyOtpTool } from "./tools/auth-verify-otp.ts";
import { setNumberPropertiesTool } from "./tools/set-number-properties.ts";
import { phoneNumberSchema } from "./schemas.ts";

// One tool per non-excluded `dial` command (`dial listen` worker + `dial mcp` itself
// excluded). Both halves come from tools/tool-names.ts rather than a copy living here:
// OPERATIONAL_TOOL_NAMES is the list the hosted server's twin file must match exactly,
// and a list only this test could see would let the two servers drift apart while each
// file still read correctly on its own.
const EXPECTED = [...OPERATIONAL_TOOL_NAMES, ...LOCAL_ONLY_TOOL_NAMES];

// The remote MCP server's tool set (frontend/src/lib/mcp/tools/). The local server must be
// a strict superset. Duplicated as a committed list because the repos can't import one
// another — if the two files disagree, the fix is the server missing a tool.
const REMOTE = OPERATIONAL_TOOL_NAMES;

/** A registered tool's config, failing the test when the tool is missing. */
function toolConfig(name: string) {
  const tool = tools.find((t) => t.name === name);
  assert.ok(tool, `${name} must be registered on the local server`);
  return tool.config;
}

describe("mcp tools", () => {
  it("registers exactly the expected tools with unique names", () => {
    const names = tools.map((t) => t.name);
    assert.equal(new Set(names).size, names.length, "tool names must be unique");
    assert.deepEqual([...names].sort(), [...EXPECTED].sort());
  });

  it("is a superset of the remote MCP tool names", () => {
    const names = new Set(tools.map((t) => t.name));
    for (const r of REMOTE) assert.ok(names.has(r), `missing remote tool: ${r}`);
  });

  it("exposes list_groups, which both servers must carry", () => {
    // Named explicitly rather than left to the list comparison above: this is the tool
    // the groups work adds, and a rename would otherwise only show as a count mismatch.
    assert.ok(
      tools.some((t) => t.name === "list_groups"),
      "list_groups must be registered on the local server too",
    );
  });

  it("list_groups accepts an optional numberId", () => {
    const input = z.object(toolConfig("list_groups").inputSchema);
    assert.equal(input.safeParse({}).success, true);
    assert.deepEqual(input.parse({ numberId: "pn_1" }), { numberId: "pn_1" });
  });

  it("list_groups declares each group's channel, as the hosted server does", () => {
    const tool = tools.find((t) => t.name === "list_groups")!;
    const groups = tool.config.outputSchema!.groups as z.ZodArray<z.ZodObject<z.ZodRawShape>>;
    assert.ok("channel" in groups.element.shape, "group schema is missing channel");
    assert.equal(
      groups.element.safeParse({ id: "grp_1", channel: "imessage", name: null }).success,
      true,
    );
    assert.equal(
      groups.element.safeParse({ id: "grp_1", channel: "sms", name: null }).success,
      false,
    );
  });

  it("list_group_participants takes a groupId and declares each member's number, name, photo and role", () => {
    const { inputSchema, outputSchema, annotations } = toolConfig("list_group_participants");
    const input = z.object(inputSchema);
    assert.equal(input.safeParse({ groupId: "grp_1" }).success, true);
    assert.equal(input.safeParse({ groupId: "" }).success, false);
    assert.equal(input.safeParse({}).success, false);
    const participants = outputSchema?.participants as z.ZodArray<z.ZodObject<z.ZodRawShape>>;
    assert.equal(
      participants.element.safeParse({ number: null, name: "Ana", avatarUrl: null }).success,
      true,
    );
    for (const role of ["creator", "admin", "member", null]) {
      assert.equal(
        participants.element.safeParse({
          number: "+14155550101",
          name: "Ana",
          avatarUrl: null,
          role,
        }).success,
        true,
      );
    }
    assert.equal(
      participants.element.safeParse({ number: null, name: null, avatarUrl: null, role: "owner" })
        .success,
      false,
    );
    assert.equal(annotations?.readOnlyHint, true);
  });

  for (const [name, changed, notChanged, destructive] of [
    ["promote_group_participants", "promoted", "notPromoted", false],
    ["demote_group_participants", "demoted", "notDemoted", true],
    ["remove_group_participants", "removed", "notRemoved", true],
  ] as const) {
    it(`${name} takes a groupId, 1–256 numbers and an optional line, and returns ${changed}/${notChanged}`, () => {
      const { inputSchema, outputSchema, annotations } = toolConfig(name);
      const input = z.object(inputSchema).strict();
      assert.equal(
        input.safeParse({ groupId: "grp_1", participants: ["+14155550101"], fromNumber: "Support" })
          .success,
        true,
      );
      assert.equal(input.safeParse({ groupId: "grp_1", participants: [] }).success, false);
      assert.equal(input.safeParse({ participants: ["+14155550101"] }).success, false);
      const output = z.object(outputSchema as z.ZodRawShape);
      assert.equal(
        output.safeParse({
          [changed]: ["+14155550101"],
          [notChanged]: [
            { number: "+14155550102", reason: "not_member" },
            { number: null, reason: "some_future_reason" },
          ],
        }).success,
        true,
      );
      // Safe to retry; only a demote or a remove takes something away.
      assert.equal(annotations?.idempotentHint, true);
      assert.equal(annotations?.destructiveHint, destructive);
    });
  }

  it("add_group_participants takes a groupId, 1–256 numbers and an optional line, and returns added/notAdded", () => {
    const { inputSchema, outputSchema, annotations } = toolConfig("add_group_participants");
    const input = z.object(inputSchema).strict();
    assert.equal(
      input.safeParse({ groupId: "grp_1", participants: ["+14155550101"] }).success,
      true,
    );
    assert.equal(
      input.safeParse({ groupId: "grp_1", participants: ["+14155550101"], fromNumber: "Support" })
        .success,
      true,
    );
    assert.equal(input.safeParse({ groupId: "grp_1", participants: [] }).success, false);
    assert.equal(
      input.safeParse({
        groupId: "grp_1",
        participants: Array.from({ length: 257 }, () => "+14155550101"),
      }).success,
      false,
    );
    assert.equal(input.safeParse({ participants: ["+14155550101"] }).success, false);
    const output = z.object(outputSchema as z.ZodRawShape);
    assert.equal(
      output.safeParse({
        added: ["+14155550101"],
        notAdded: [
          { number: "+14155550102", reason: "already_member" },
          { number: null, reason: "not_added" },
        ],
      }).success,
      true,
    );
    // Safe to retry, and it never removes anyone.
    assert.equal(annotations?.idempotentHint, true);
    assert.equal(annotations?.destructiveHint, false);
    assert.equal(annotations?.readOnlyHint, false);
  });

  it("list_groups declares a group's description and photo; list_messages declares senderName", () => {
    const groups = toolConfig("list_groups").outputSchema?.groups as z.ZodArray<
      z.ZodObject<z.ZodRawShape>
    >;
    assert.ok("description" in groups.element.shape);
    assert.ok("avatarUrl" in groups.element.shape);
    const messages = toolConfig("list_messages").outputSchema?.messages as z.ZodArray<
      z.ZodObject<z.ZodRawShape>
    >;
    assert.ok("senderName" in messages.element.shape, "messageSchema is missing senderName");
    assert.ok(
      "fromIdentifierType" in messages.element.shape,
      "messageSchema is missing fromIdentifierType",
    );
  });

  it("get_call and list_calls declare failureReason in the call output schema", () => {
    // Mirrors the hosted server's serializer: a failed call's failureReason must be
    // visible to a model reading the schema, not just riding along via .passthrough().
    for (const tool of [getCallTool, listCallsTool]) {
      const schema = tool.config.outputSchema as z.ZodRawShape;
      const callShape =
        tool === getCallTool
          ? (schema.call as z.ZodObject<z.ZodRawShape>).shape
          : (schema.calls as z.ZodArray<z.ZodObject<z.ZodRawShape>>).element.shape;
      assert.ok("failureReason" in callShape, `${tool.name} is missing failureReason`);
    }
  });

  it("auth_verify_otp declares dashboardUrl and email in its output schema", () => {
    // The account path spreads OnboardResult, so both fields already flow
    // through — but a field absent from the schema is invisible to the model
    // reading it, which is the whole point of returning them.
    const schema = authVerifyOtpTool.config.outputSchema as z.ZodRawShape;
    assert.ok("dashboardUrl" in schema, "dashboardUrl must be declared");
    assert.ok("email" in schema, "email must be declared");
  });

  it("the auth tools mirror the CLI verbs one-to-one", () => {
    // A derived surface must not drift from the verbs it wraps: every `dial auth
    // <verb>` has exactly one tool, and no stale pre-phone-verification name
    // survives.
    const names = new Set(tools.map((t) => t.name));
    for (const expected of ["auth_login", "auth_register_number", "auth_verify_otp"]) {
      assert.ok(names.has(expected), `missing auth tool: ${expected}`);
    }
    assert.ok(!names.has("sign_up"), "sign_up was replaced by auth_login");
    assert.ok(!names.has("onboard"), "onboard was replaced by auth_verify_otp");
  });

  it("auth_verify_otp can verify the SMS code, not just the emailed one", () => {
    const schema = authVerifyOtpTool.config.inputSchema as z.ZodRawShape;
    assert.ok("number" in schema, "the SMS step needs a `number` switch");
    assert.ok("registrationId" in schema, "the SMS step keys off a registration id");
  });

  it("send_message accepts media-only sends, mediaUrls, and a forceAudioFile boolean", () => {
    const schema = z.object(sendMessageTool.config.inputSchema as z.ZodRawShape);
    assert.equal(
      schema.safeParse({ to: "+14155550123", mediaUrls: ["https://cdn.example.com/a.m4a"] })
        .success,
      true,
    );
    assert.equal(
      schema.safeParse({ to: "+14155550123", body: "hi", forceAudioFile: true }).success,
      true,
    );
    assert.equal(
      schema.safeParse({ to: "+14155550123", body: "hi", forceAudioFile: "true" }).success,
      false,
    );
  });

  it("typing tools take either destination, and reject a value field", () => {
    for (const tool of [startTypingTool, stopTypingTool]) {
      const schema = z.object(tool.config.inputSchema as z.ZodRawShape).strict();
      assert.equal(
        schema.safeParse({ toNumber: "+14155550123", fromNumber: "Support line" }).success,
        true,
      );
      assert.equal(
        schema.safeParse({ groupId: "grp_1" }).success,
        true,
        `${tool.name}: a group names its own line, so fromNumber is optional`,
      );
      // "Exactly one destination" is a cross-field rule and this is a flat shape, so the
      // server is what enforces it — mirrored here only as the fields being present.
      assert.ok("groupId" in (tool.config.inputSchema as object), `${tool.name} takes a groupId`);
      assert.equal(
        schema.safeParse({ toNumber: "+14155550123", fromNumber: "pn_1", value: true }).success,
        false,
        `${tool.name}: no value field — the verb is the tool name`,
      );
    }
  });

  it("set_number_properties accepts forwardTo as a string or null, and the number shape carries it", () => {
    const input = z.object(setNumberPropertiesTool.config.inputSchema as z.ZodRawShape).strict();
    assert.equal(
      input.safeParse({ number: "+14155550123", forwardTo: "+18005550100" }).success,
      true,
    );
    assert.equal(input.safeParse({ number: "+14155550123", forwardTo: null }).success, true);
    assert.equal(input.safeParse({ number: "+14155550123", forwardTo: 5 }).success, false);
    const out = phoneNumberSchema;
    assert.equal(
      out.safeParse({ id: "pn_1", number: "+14155550123", forwardTo: "+18005550100" }).success,
      true,
    );
    assert.equal(
      out.safeParse({ id: "pn_1", number: "+14155550123", forwardTo: null }).success,
      true,
    );
  });

  it("location tools take the contract's args: address required only on get_location", () => {
    const request = z.object(requestLocationTool.config.inputSchema as z.ZodRawShape).strict();
    assert.equal(request.safeParse({ toNumber: "+14155550123" }).success, true);
    assert.equal(
      request.safeParse({ groupId: "grp_1", address: "+14155550123", fromNumber: "pn_1" }).success,
      true,
    );
    assert.equal(request.safeParse({ toNumber: "+14155550123", to: "x" }).success, false);

    const get = z.object(getLocationTool.config.inputSchema as z.ZodRawShape).strict();
    assert.equal(get.safeParse({ address: "+14155550123" }).success, true);
    assert.equal(get.safeParse({ fromNumber: "pn_1" }).success, false, "address required");

    const list = z.object(listLocationsTool.config.inputSchema as z.ZodRawShape).strict();
    assert.equal(list.safeParse({}).success, true);
    assert.equal(list.safeParse({ fromNumber: "Support line" }).success, true);
  });

  it("send_message and place_call accept the flexible fromNumber selector", () => {
    const send = z.object(sendMessageTool.config.inputSchema as z.ZodRawShape);
    assert.equal(
      send.safeParse({ to: "+14155550123", body: "hi", fromNumber: "Support line" }).success,
      true,
    );
    const call = z.object(placeCallTool.config.inputSchema as z.ZodRawShape);
    assert.equal(
      call.safeParse({ to: "+14155550123", outboundInstruction: "x", fromNumber: "Support line" })
        .success,
      true,
    );
  });

  it("reply_to_message takes a messageId plus optional body/reaction strings", () => {
    const schema = z.object(replyToMessageTool.config.inputSchema as z.ZodRawShape);
    assert.equal(schema.safeParse({ messageId: "msg_1", body: "on my way" }).success, true);
    assert.equal(schema.safeParse({ messageId: "msg_1", reaction: "🔥" }).success, true);
    assert.equal(schema.safeParse({ body: "no target" }).success, false);
    assert.equal(schema.safeParse({ messageId: "msg_1", reaction: 7 }).success, false);
  });

  it("serves tools/list over stdio with only JSON-RPC on stdout", async () => {
    const cliPath = fileURLToPath(new URL("../cli.ts", import.meta.url));
    const home = mkdtempSync(join(tmpdir(), "dial-mcp-smoke-"));
    const child = spawn(process.execPath, ["--import", "tsx", cliPath, "mcp"], {
      env: { ...process.env, HOME: home },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d.toString()));
    child.stdin.write(
      '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}\n',
    );
    child.stdin.write('{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n');
    child.stdin.end();
    await new Promise<void>((resolve) => child.on("close", () => resolve()));

    const lines = out.split("\n").filter(Boolean);
    // Every stdout line must be valid JSON-RPC — no stray logging on stdout.
    const parsed = lines.map((l) => JSON.parse(l));
    const listResp = parsed.find((m) => m.id === 2);
    assert.ok(listResp, "no tools/list response on stdout");
    // Counted from the committed lists, not written out: a literal here is a second
    // place to forget when a tool is added, and this assertion is about the stdio
    // transport serving the whole registry — not about how many tools there happen to be.
    assert.equal(listResp.result.tools.length, EXPECTED.length);
  });
});
