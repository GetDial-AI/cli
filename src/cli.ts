#!/usr/bin/env node
import { Command, InvalidArgumentError } from "commander";
import { VERSION } from "./lib/version.ts";
import { runDoctor } from "./commands/doctor.ts";
import { runBilling } from "./commands/billing.ts";
import { runSignup } from "./commands/signup.ts";
import { runOnboard } from "./commands/onboard.ts";
import { runAuthLogin } from "./commands/auth/login.ts";
import { runAuthVerifyOtp } from "./commands/auth/verify-otp.ts";
import { runAuthRegisterNumber } from "./commands/auth/register-number.ts";
import { runAuthRotateKey } from "./commands/auth/rotate-key.ts";
import { runListen } from "./commands/listen/index.ts";
import { runListenInstall } from "./commands/listen/install.ts";
import { runListenUninstall } from "./commands/listen/uninstall.ts";
import { runListenStatus } from "./commands/listen/status.ts";
import { runWaitFor } from "./commands/wait-for.ts";
import { runNumberList } from "./commands/number/list.ts";
import { runNumberPurchase } from "./commands/number/purchase.ts";
import { runNumberSet } from "./commands/number/set.ts";
import { runNumberWhatsapp } from "./commands/number/whatsapp.ts";
import { runNumberVoice } from "./commands/number/voice.ts";
import { runGroupList } from "./commands/group/list.ts";
import { runGroupCreate } from "./commands/group/create.ts";
import { runGroupParticipants } from "./commands/group/participants.ts";
import { runGroupAdd } from "./commands/group/add.ts";
import { runGroupDemote, runGroupPromote } from "./commands/group/admins.ts";
import { runGroupRemove } from "./commands/group/remove.ts";
import { runLookup } from "./commands/lookup/lookup.ts";
import { runContactsList } from "./commands/contacts/list.ts";
import { runMessageSend } from "./commands/message/send.ts";
import { runMessageReply } from "./commands/message/reply.ts";
import { runMessageUpdate } from "./commands/message/update.ts";
import { runMessageList } from "./commands/message/list.ts";
import { runTypingStart } from "./commands/typing/start.ts";
import { runTypingStop } from "./commands/typing/stop.ts";
import { runLocationRequest } from "./commands/location/request.ts";
import { runLocationGet } from "./commands/location/get.ts";
import { runLocationList } from "./commands/location/list.ts";
import { runCallSend } from "./commands/call/send.ts";
import { runCallList } from "./commands/call/list.ts";
import { runCallGet } from "./commands/call/get.ts";
import { runCallStop } from "./commands/call/stop.ts";
import { runLocalTargetAddUrl } from "./commands/local-target/add-url.ts";
import { runLocalTargetAddCmd } from "./commands/local-target/add-cmd.ts";
import { runLocalTargetRemove } from "./commands/local-target/remove.ts";
import { runLocalTargetList } from "./commands/local-target/list.ts";
import { runMcp } from "./commands/mcp.ts";
import {
  runPolicyAllow,
  runPolicyCreate,
  runPolicyDelete,
  runPolicyDisallow,
  runPolicyGet,
  runPolicyList,
  runPolicyUpdate,
} from "./commands/policy/index.ts";
import {
  runWebhookCreate,
  runWebhookDelete,
  runWebhookGet,
  runWebhookList,
  runWebhookPing,
  runWebhookSecret,
  runWebhookUpdate,
} from "./commands/webhook/index.ts";
import { runUpdate } from "./commands/update.ts";
import { runUninstall } from "./commands/uninstall.ts";
import { maybeAutoUpdate } from "./lib/update.ts";
import { isSandbox, SANDBOX_DISABLED_COMMANDS, sandboxDisabledMessage } from "./lib/sandbox.ts";

// Sandbox mode (ephemeral agent container behind the OneCLI proxy): hide and
// disable machine-lifecycle / onboarding commands, and let requests go out
// keyless so the proxy injects auth. Computed once (memoized in lib/sandbox).
const sandbox = isSandbox();

const program = new Command();

function parsePositiveInteger(value: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || String(parsed) !== value.trim()) {
    throw new InvalidArgumentError(`must be a positive integer, got: ${value}`);
  }
  return parsed;
}

/**
 * `--calling <on|off>` → boolean.
 *
 * One flag taking an explicit value, rather than a `--calling`/`--no-calling`
 * pair: it reads the same in a script and in a skill, and it cannot be confused
 * with "leave unchanged" (which is what omitting the flag means). Anything other
 * than the two spellings is an error, never quietly read as off.
 */
function parseCalling(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized === "on") return true;
  if (normalized === "off") return false;
  throw new InvalidArgumentError(`must be "on" or "off", got: ${value}`);
}

/**
 * `--forward-to <e164|off>` → the number as typed, or null to stop forwarding.
 *
 * `off` (any case) or an empty string means "stop forwarding", sent as null.
 * Anything else is sent as-is: the CLI never validates phone numbers locally,
 * so the server's own 400 (invalid E.164, or the number's own number) is the
 * one message the user sees.
 */
function parseForwardTo(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "off") return null;
  return value;
}

program
  .name("dial")
  .description("Dial CLI — set up your account and run the listen service.")
  .version(VERSION)
  .enablePositionalOptions();

// Hourly detached self-update; a no-op for exempt commands, non-npm installs,
// fresh stamps, and DIAL_NO_AUTO_UPDATE=1. Never touches stdout/stderr.
program.hook("preAction", (_thisCommand, actionCommand) => {
  maybeAutoUpdate(actionCommand.name());
});

program
  .command("doctor")
  .description("Report state and what to do next.")
  .option("--json", "machine-readable output")
  .action(async (opts) => process.exit(await runDoctor({ json: !!opts.json })));

program
  .command("billing")
  .description(
    "Show account billing: balance, plan, per-number mode, recent activity. GET /api/v1/billing.",
  )
  .option("--json", "machine-readable output")
  .action(async (opts) => process.exit(await runBilling({ json: !!opts.json })));

if (!sandbox) {
  const auth = program
    .command("auth")
    .description("Create an account or sign in: email OTP, then phone verification.");

  auth
    .command("login <email>")
    .description("Request an email OTP for the given address.")
    .option("--force", "overwrite any pending signup")
    .option(
      "--coupon <code>",
      "event coupon code: signs up past a signup pause and adds its credit to the new account",
    )
    .option("--json", "machine-readable output")
    .action(async (email, opts) =>
      process.exit(
        await runAuthLogin(email, { force: !!opts.force, json: !!opts.json, coupon: opts.coupon }),
      ),
    );

  auth
    .command("register-number <phone>")
    .description("Text a verification code to the phone number that will own the account.")
    .option(
      "--registration-id <id>",
      "explicit registration id (falls back to local pending signup)",
    )
    .option("--json", "machine-readable output")
    .action(async (phone, opts) =>
      process.exit(
        await runAuthRegisterNumber(phone, {
          registrationId: opts.registrationId,
          json: !!opts.json,
        }),
      ),
    );

  auth
    .command("rotate-key")
    .description(
      "Rotate the saved API key: the old key stops working now, the new one is saved and printed once.",
    )
    .option("--json", "machine-readable output")
    .action(async (opts) => process.exit(await runAuthRotateKey({ json: !!opts.json })));

  auth
    .command("verify-otp")
    .description("Verify a one-time code — the emailed one, or with --number the texted one.")
    .option(
      "--code <code>",
      "the 6-digit OTP (omit if already signed in — the command just installs the --agent skill and skips verification)",
    )
    .option(
      "--number",
      "verify the SMS code for a registered phone number instead of the email code",
    )
    .option(
      "--verification-id <id>",
      "explicit verification id for the email step (falls back to local pending signup)",
    )
    .option(
      "--registration-id <id>",
      "explicit registration id for --number (falls back to local pending signup)",
    )
    .option(
      "--agent <name>",
      "install the Dial skill into the named agent's config dir. One of: claude-code, cursor, codex, opencode, pi, openclaw, nanoclaw, hermes. Repeatable.",
      (v: string, prev: string[] = []) => [...prev, v],
      [] as string[],
    )
    .option("--json", "machine-readable output")
    .action(async (opts) =>
      process.exit(
        await runAuthVerifyOtp({
          verificationId: opts.verificationId,
          registrationId: opts.registrationId,
          code: opts.code,
          number: !!opts.number,
          agents: opts.agent as string[],
          json: !!opts.json,
        }),
      ),
    );
}

// DEPRECATED, kept registered so a stale skill gets a pointer rather than
// commander's "unknown command". Both exit non-zero without doing anything.
if (!sandbox)
  program
    .command("signup <email>")
    .description("DEPRECATED — use `dial auth login <email>`.")
    .option("--force", "overwrite any pending signup")
    .option("--json", "machine-readable output")
    .action(async (email, opts) =>
      process.exit(await runSignup(email, { force: !!opts.force, json: !!opts.json })),
    );

if (!sandbox)
  program
    .command("onboard")
    .description("DEPRECATED — use `dial auth verify-otp --code <code>`.")
    .option("--verification-id <id>", "no longer used")
    .option("--code <code>", "no longer used")
    .option("--inbound-instruction <text>", "no longer used")
    .option(
      "--agent <name>",
      "no longer used",
      (v: string, prev: string[] = []) => [...prev, v],
      [] as string[],
    )
    .option("--json", "machine-readable output")
    .action(async (opts) =>
      process.exit(
        await runOnboard({
          verificationId: opts.verificationId,
          code: opts.code,
          inboundInstruction: opts.inboundInstruction,
          agents: opts.agent as string[],
          json: !!opts.json,
        }),
      ),
    );

if (!sandbox) {
  const listen = program
    .command("listen")
    .description("Run the listen worker (used by launchd/systemd).")
    .action(async () => process.exit(await runListen()));

  listen
    .command("install")
    .description("Install the listen daemon (launchd or systemd user unit).")
    .option("--json", "machine-readable output")
    .action(async (opts) => process.exit(await runListenInstall({ json: !!opts.json })));

  listen
    .command("uninstall")
    .description("Stop and remove the listen daemon.")
    .option("--json", "machine-readable output")
    .action(async (opts) => process.exit(await runListenUninstall({ json: !!opts.json })));

  listen
    .command("status")
    .description("Report listen daemon state and last events.")
    .option("--json", "machine-readable output")
    .action(async (opts) => process.exit(await runListenStatus({ json: !!opts.json })));
}

const number = program.command("number").description("Manage your Dial phone numbers.");

number
  .command("list")
  .description("List the numbers on your account. GET /api/v1/numbers.")
  .option("--json", "machine-readable output")
  .action(async (opts) => process.exit(await runNumberList({ json: !!opts.json })));

number
  .command("purchase")
  .description("Purchase an additional phone number. POST /api/v1/numbers.")
  .requiredOption("--inbound-instruction <text>", "system prompt for inbound calls to this number")
  .requiredOption(
    "--explicit-programmatic-consent <text>",
    "required attestation that the account holder consented to provisioning this number programmatically (stored on the number)",
  )
  .option(
    "--inbound-voice-gender <male|female>",
    "voice gender for inbound calls (default: female; pass male to override)",
  )
  .option(
    "--inbound-language <bcp47>",
    "language tag inbound calls are pinned to (default: detect from the caller's country prefix, alongside en-US)",
  )
  .option(
    "--area-code <code>",
    "preferred US area code (only US numbers can be provisioned; ignored with --include-imessage and --whatsapp; strict with --local)",
  )
  .option(
    "--local",
    "buy a Local number: a real US carrier number that texts US numbers from day one (SMS only, $35/mo, ready at once). With --area-code it is taken only in that area code. WhatsApp can be added later with `dial number whatsapp`",
  )
  .option(
    "--include-imessage",
    "provision an iMessage number (provisioned asynchronously — poll `dial number list` until ready)",
  )
  .option(
    "--whatsapp",
    "buy a WhatsApp line (SMS + WhatsApp, no calls; $150/mo). With --include-imessage, an iMessage number with WhatsApp added ($300/mo). Inbound-first unless your account is enabled for outbound-first lines",
  )
  .option(
    "--voice-calls",
    "buy the number with voice calls: with --local, a Local number with voice calls ($50/mo); with --whatsapp, a WhatsApp line with voice calls ($165/mo). Calls reach US numbers, one at a time. Enabled per account. Can be added later with `dial number voice`",
  )
  .option(
    "--calling <on|off>",
    'whether calling is switched on for the new number (default: on). "off" provisions a messaging-only line with no window in which it answers a call',
    parseCalling,
  )
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runNumberPurchase({
        inboundInstruction: opts.inboundInstruction,
        explicitProgrammaticConsent: opts.explicitProgrammaticConsent,
        inboundVoiceGender: opts.inboundVoiceGender,
        inboundLanguage: opts.inboundLanguage,
        areaCode: opts.areaCode,
        includeImessage: !!opts.includeImessage,
        whatsapp: !!opts.whatsapp,
        local: !!opts.local,
        voiceCalls: !!opts.voiceCalls,
        callingEnabled: opts.calling,
        json: !!opts.json,
      }),
    ),
  );

number
  .command("whatsapp <number>")
  .description(
    "Connect WhatsApp to an iMessage or Local number you already hold. POST /api/v1/numbers/<id>/whatsapp.",
  )
  .option("--json", "machine-readable output")
  .action(async (number: string, opts) =>
    process.exit(await runNumberWhatsapp({ number, json: !!opts.json })),
  );

number
  .command("voice <number>")
  .description(
    "Add voice calls to a Local number or WhatsApp line you already hold. Can take up to 1 business day. POST /api/v1/numbers/<id>/voice.",
  )
  .option("--json", "machine-readable output")
  .action(async (number: string, opts) =>
    process.exit(await runNumberVoice({ number, json: !!opts.json })),
  );

number
  .command("set <number>")
  .description("Update a number's properties (at least one flag). PATCH /api/v1/numbers/<id>.")
  .option("--inbound-instruction <text>", "new system prompt for inbound calls to this number")
  .option(
    "--inbound-voice-gender <male|female>",
    'voice gender for inbound calls; pass "" to clear (reverts to the default, female)',
  )
  .option(
    "--inbound-language <bcp47>",
    'language tag inbound calls are pinned to; pass "" to clear (reverts to detecting from the caller\'s country prefix)',
  )
  .option(
    "--nickname <text>",
    'human-readable label for the number, e.g. "Support line"; pass "" to clear',
  )
  .option(
    "--max-call-duration <seconds>",
    "call duration cap for this number, in seconds, applied as a hard ceiling to both inbound and outbound calls (the smallest of the per-number, account, and per-call caps wins)",
    (v: string) => {
      const n = parseInt(v, 10);
      if (!Number.isInteger(n) || n <= 0 || String(n) !== v.trim()) {
        console.error(`error: --max-call-duration must be a positive integer (seconds), got: ${v}`);
        process.exit(2);
      }
      return n;
    },
  )
  .option("--clear-max-call-duration", "remove the per-number call duration cap")
  .option(
    "--channel <imessage|whatsapp|both>",
    'which display profile(s) --name and --avatar are written to; "both" sets one identity on every channel the number has, in a single call. Cannot be combined with --first-name/--last-name/--whatsapp-name/--whatsapp-avatar',
  )
  .option(
    "--name <text>",
    'display name for --channel (required alongside it); WhatsApp stores it verbatim (1-25 chars), iMessage splits it on the first space ("Maya Chen" -> Maya / Chen)',
  )
  .option(
    "--first-name <text>",
    'iMessage display first name shown beside this number\'s messages (iMessage numbers only); pass "" to clear',
  )
  .option(
    "--last-name <text>",
    'iMessage display last name (iMessage numbers only); pass "" to clear',
  )
  .option(
    "--avatar <path-or-url>",
    "iMessage avatar photo (iMessage numbers only): a local image file (jpeg/png/gif/webp, max 5 MB) to upload, or a public image URL to fetch. Replaces the current photo; photos can't be removed",
  )
  .option(
    "--whatsapp-name <text>",
    "WhatsApp display name shown to recipients (WhatsApp-ready numbers only): 1-25 chars, no reserved marks. The call blocks until WhatsApp applies it",
  )
  .option(
    "--whatsapp-avatar <path-or-url>",
    "WhatsApp avatar photo (WhatsApp-ready numbers only): a local image file or public URL. Square jpeg/png between 192x192 and 640x640 (not resized), with no transparent pixels",
  )
  .option(
    "--calling <on|off>",
    "switch calling on or off for this number, both directions: off means inbound calls aren't connected and none can be placed from it (messaging is unaffected)",
    parseCalling,
  )
  .option(
    "--forward-to <e164|off>",
    "forward inbound calls to this phone number instead of answering them with the AI voice agent. `off` stops forwarding",
    parseForwardTo,
  )
  .option("--json", "machine-readable output")
  .action(async (numberArg: string, opts) => {
    let maxCallDurationSeconds: number | null | undefined;
    if (opts.clearMaxCallDuration) {
      maxCallDurationSeconds = null;
    } else if (opts.maxCallDuration !== undefined) {
      maxCallDurationSeconds = opts.maxCallDuration as number;
    }
    process.exit(
      await runNumberSet({
        number: numberArg,
        inboundInstruction: opts.inboundInstruction,
        inboundVoiceGender: opts.inboundVoiceGender,
        inboundLanguage: opts.inboundLanguage,
        nickname: opts.nickname,
        maxCallDurationSeconds,
        channel: opts.channel,
        name: opts.name,
        firstName: opts.firstName,
        lastName: opts.lastName,
        avatar: opts.avatar,
        whatsappName: opts.whatsappName,
        whatsappAvatar: opts.whatsappAvatar,
        callingEnabled: opts.calling,
        forwardTo: opts.forwardTo,
        json: !!opts.json,
      }),
    );
  });

const message = program
  .command("message")
  .description(
    "Send a message to a number or a group, optionally with media (MMS). POST /api/v1/messages.",
  )
  .option("--to <e164>", "destination phone number, E.164 (e.g. +14155551234)")
  .option(
    "--group <id>",
    "send into a group conversation instead (see `dial group list`); the sending line comes from the group. Exclusive with --to",
  )
  .option(
    "--channel <sms|imessage|whatsapp>",
    "which channel to send on, for a line carrying more than one; omit to use the number's own default",
  )
  .option("--body <text>", "message body")
  .option(
    "--from-number <ref>",
    "number to send from: id, owned E.164, or nickname (defaults to onboard's number; exclusive with --from-number-id)",
  )
  .option(
    "--from-number-id <id>",
    "phoneNumberId to send from (defaults to onboard's number; exclusive with --from-number)",
  )
  .option(
    "--media <path-or-url>",
    "media attachment: local file path (uploaded) or public http(s) URL (repeatable, max 10)",
    (v: string, prev: string[] = []) => [...prev, v],
    [] as string[],
  )
  .option(
    "--force-audio-file",
    "send an audio attachment as a regular file attachment instead of an iMessage voice message",
  )
  .option(
    "--poll <title>",
    "send a poll with this title instead of text (iMessage numbers only; needs ≥2 --option)",
  )
  .option(
    "--option <text>",
    "one poll choice; repeat for each (2–10, unique). Only with --poll",
    (v: string, prev: string[] = []) => [...prev, v],
    [] as string[],
  )
  .option(
    "--app-url <url>",
    "send an iMessage app card that opens this https:// link (iMessage numbers only); alone, it opens in a ready-made iMessage app",
  )
  .option(
    "--app-name <name>",
    "your iMessage app's display name (with --app-team-id and --app-extension-id)",
  )
  .option("--app-team-id <id>", "your app's 10-character Apple Team ID")
  .option("--app-extension-id <id>", "your app's iMessage extension bundle identifier")
  .option(
    "--app-store-id <id>",
    "your app's App Store ID, so recipients without it are offered the install",
  )
  .option("--app-live", "render your app's live UI in the conversation bubble")
  .option("--app-caption <text>", "card caption (top-left, bold); your own app only")
  .option("--app-subcaption <text>", "card text below the caption; your own app only")
  .option(
    "--app-image-url <url>",
    "public JPEG (at most 2 MB) shown on the card; needs --app-image-title",
  )
  .option("--app-image-title <text>", "text over the card image")
  .option(
    "--app-summary <text>",
    "fallback text, also recorded as the message body; your own app only",
  )
  .option("--json", "machine-readable output")
  .action(async (opts) => {
    // A destination is still required — it just has two forms now. The exactly-one
    // rule itself lives in runMessageSend, so the MCP tool and the verb enforce it
    // from one place; this only keeps the familiar message for the common mistake.
    if (!opts.to && !opts.group) {
      console.error(
        "error: --to or --group is required to send a message. Use `dial message list` to list, `dial group list` for your groups, or `dial message --help` for usage.",
      );
      process.exit(2);
    }
    if (
      !opts.body &&
      (opts.media ?? []).length === 0 &&
      opts.poll === undefined &&
      opts.appUrl === undefined
    ) {
      console.error(
        "error: provide --body, --media, --poll, or --app-url — a message needs text, an attachment, a poll, or an iMessage app card.",
      );
      process.exit(2);
    }
    process.exit(
      await runMessageSend({
        to: opts.to,
        group: opts.group,
        channel: opts.channel,
        body: opts.body,
        fromNumber: opts.fromNumber,
        fromNumberId: opts.fromNumberId,
        media: opts.media,
        forceAudioFile: !!opts.forceAudioFile,
        poll: opts.poll,
        option: opts.option,
        appUrl: opts.appUrl,
        appName: opts.appName,
        appTeamId: opts.appTeamId,
        appExtensionId: opts.appExtensionId,
        appStoreId: opts.appStoreId,
        appLive: !!opts.appLive,
        appCaption: opts.appCaption,
        appSubcaption: opts.appSubcaption,
        appImageUrl: opts.appImageUrl,
        appImageTitle: opts.appImageTitle,
        appSummary: opts.appSummary,
        json: !!opts.json,
      }),
    );
  });

message
  .command("update <messageId>")
  .description(
    "Update an iMessage app card you sent, in place (cards only). PATCH /api/v1/messages/:id.",
  )
  .option("--app-url <url>", "the card's new https:// link (required)")
  .option(
    "--app-name <name>",
    "your iMessage app's display name (with --app-team-id and --app-extension-id)",
  )
  .option("--app-team-id <id>", "your app's 10-character Apple Team ID")
  .option("--app-extension-id <id>", "your app's iMessage extension bundle identifier")
  .option("--app-store-id <id>", "your app's App Store ID")
  .option("--app-live", "render your app's live UI in the conversation bubble")
  .option("--app-caption <text>", "card caption (top-left, bold); your own app only")
  .option("--app-subcaption <text>", "card text below the caption; your own app only")
  .option(
    "--app-image-url <url>",
    "public JPEG (at most 2 MB) shown on the card; needs --app-image-title",
  )
  .option("--app-image-title <text>", "text over the card image")
  .option(
    "--app-summary <text>",
    "fallback text, also recorded as the message body; your own app only",
  )
  .option("--json", "machine-readable output")
  .action(async (messageId: string, opts) => {
    process.exit(
      await runMessageUpdate({
        messageId,
        appUrl: opts.appUrl,
        appName: opts.appName,
        appTeamId: opts.appTeamId,
        appExtensionId: opts.appExtensionId,
        appStoreId: opts.appStoreId,
        appLive: !!opts.appLive,
        appCaption: opts.appCaption,
        appSubcaption: opts.appSubcaption,
        appImageUrl: opts.appImageUrl,
        appImageTitle: opts.appImageTitle,
        appSummary: opts.appSummary,
        json: !!opts.json,
      }),
    );
  });

message
  .command("reply <messageId>")
  .description("Reply or react to a message. POST /api/v1/messages/:id/reply.")
  .option("--body <text>", "reply text (threads under the target on iMessage numbers)")
  .option(
    "--react <reaction>",
    "reaction: love|like|dislike|laugh|emphasize|question, or a single emoji",
  )
  .option("--json", "machine-readable output")
  .action(async (messageId: string, opts) => {
    if ((opts.body === undefined) === (opts.react === undefined)) {
      console.error(
        "error: provide exactly one of --body or --react. Use `dial message reply --help` for usage.",
      );
      process.exit(2);
    }
    process.exit(
      await runMessageReply({
        messageId,
        body: opts.body,
        react: opts.react,
        json: !!opts.json,
      }),
    );
  });

message
  .command("list")
  .description("List recent messages on your account. GET /api/v1/messages.")
  .option("--number-id <id>", "filter to a single phone number")
  .option("--contact <e164>", "one contact's conversation, both directions, across every line")
  .option("--group <id>", "filter to one group conversation (see `dial group list`)")
  .option("--direction <dir>", "inbound or outbound")
  .option("--since <iso8601>", "only messages created after this timestamp")
  .option("--search <text>", "match message bodies containing this text (case-insensitive)")
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runMessageList({
        numberId: opts.numberId,
        contact: opts.contact,
        group: opts.group,
        direction: opts.direction,
        since: opts.since,
        search: opts.search,
        json: !!opts.json,
      }),
    ),
  );

program
  .command("contacts")
  .description(
    "Every number your lines have texted or called, newest activity first. Walks every page " +
      "unless you pass --limit. GET /api/v1/contacts.",
  )
  .option("--number-id <id>", "only one of your numbers' contacts, with that line's counts")
  .option("--limit <n>", "return one page of at most n contacts (1-1000) instead of all", (v) =>
    Number.parseInt(v, 10),
  )
  .option("--starting-after <iso8601>", "page cursor: the lastAt of the last contact you received")
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runContactsList({
        numberId: opts.numberId,
        limit: opts.limit,
        startingAfter: opts.startingAfter,
        json: !!opts.json,
      }),
    ),
  );

program
  .command("lookup")
  .argument("<number>", "the phone number to look up, in E.164 (e.g. +14155550123)")
  .description(
    "What channels a phone number can receive on, so you can pick one before sending. Works on " +
      "any number, not just yours. GET /api/v1/lookup.",
  )
  .option("--json", "machine-readable output")
  .action(async (number, opts) => process.exit(await runLookup(number, { json: !!opts.json })));

const group = program
  .command("group")
  .description(
    "Group conversations your lines are in, creating new ones, and adding and removing people (WhatsApp).",
  );

group
  .command("list")
  .description("List the group conversations your lines are in. GET /api/v1/groups.")
  .option("--number-id <id>", "only groups this number is in")
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(await runGroupList({ numberId: opts.numberId, json: !!opts.json })),
  );

group
  .command("participants <groupId>")
  .description(
    "List who is in a WhatsApp group: each member's number, name, photo URL, WhatsApp username and role (your own numbers in the group are listed too). GET /api/v1/groups/<id>/participants.",
  )
  .option("--json", "machine-readable output")
  .action(async (groupId: string, opts) =>
    process.exit(await runGroupParticipants({ groupId, json: !!opts.json })),
  );

group
  .command("create")
  .description(
    "Create a WhatsApp group from one of your lines, which becomes its admin. POST /api/v1/groups.",
  )
  .option(
    "--channel <channel>",
    "channel to create the group on: whatsapp (the only one today, and the default)",
  )
  .option(
    "--from-number <ref>",
    "line to create the group from: id, owned E.164, or nickname (defaults to onboard's number; exclusive with --from-number-id)",
  )
  .option(
    "--from-number-id <id>",
    "phoneNumberId to create the group from (defaults to onboard's number; exclusive with --from-number)",
  )
  .option("--name <name>", "the group's name (1–100 characters)")
  .option(
    "--participant <e164>",
    "a number to add, E.164 (repeat for each; at least one, at most 256)",
    (v: string, prev: string[] = []) => [...prev, v],
    [] as string[],
  )
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runGroupCreate({
        channel: opts.channel,
        fromNumber: opts.fromNumber,
        fromNumberId: opts.fromNumberId,
        name: opts.name,
        participant: opts.participant,
        json: !!opts.json,
      }),
    ),
  );

group
  .command("add <groupId> <numbers...>")
  .description(
    "Add people to a WhatsApp group one of your lines is in. Safe to retry: someone already in the group is reported as already a member. POST /api/v1/groups/<id>/participants.",
  )
  .option(
    "--from-number <ref>",
    "your line in the group that adds them: id, owned E.164, or nickname (defaults to one of your lines in the group; exclusive with --from-number-id)",
  )
  .option(
    "--from-number-id <id>",
    "phoneNumberId of your line that adds them (defaults to one of your lines in the group; exclusive with --from-number)",
  )
  .option("--json", "machine-readable output")
  .action(async (groupId: string, numbers: string[], opts) =>
    process.exit(
      await runGroupAdd({
        groupId,
        numbers,
        fromNumber: opts.fromNumber,
        fromNumberId: opts.fromNumberId,
        json: !!opts.json,
      }),
    ),
  );

group
  .command("remove <groupId> <numbers...>")
  .description(
    "Remove people from a WhatsApp group. Your line must be an admin of the group. Safe to retry: removing someone already out changes nothing. DELETE /api/v1/groups/<id>/participants.",
  )
  .option(
    "--from-number <ref>",
    "your line in the group that removes them: id, owned E.164, or nickname (defaults to one of your lines in the group; exclusive with --from-number-id)",
  )
  .option(
    "--from-number-id <id>",
    "phoneNumberId of your line that removes them (defaults to one of your lines in the group; exclusive with --from-number)",
  )
  .option("--json", "machine-readable output")
  .action(async (groupId: string, numbers: string[], opts) =>
    process.exit(
      await runGroupRemove({
        groupId,
        numbers,
        fromNumber: opts.fromNumber,
        fromNumberId: opts.fromNumberId,
        json: !!opts.json,
      }),
    ),
  );

group
  .command("promote <groupId> <numbers...>")
  .description(
    "Make members of a WhatsApp group admins. Your line must be an admin of the group. Safe to retry: promoting an admin changes nothing. POST /api/v1/groups/<id>/admins.",
  )
  .option(
    "--from-number <ref>",
    "your line in the group that makes them admins: id, owned E.164, or nickname (defaults to one of your lines in the group; exclusive with --from-number-id)",
  )
  .option(
    "--from-number-id <id>",
    "phoneNumberId of your line that makes them admins (defaults to one of your lines in the group; exclusive with --from-number)",
  )
  .option("--json", "machine-readable output")
  .action(async (groupId: string, numbers: string[], opts) =>
    process.exit(
      await runGroupPromote({
        groupId,
        numbers,
        fromNumber: opts.fromNumber,
        fromNumberId: opts.fromNumberId,
        json: !!opts.json,
      }),
    ),
  );

group
  .command("demote <groupId> <numbers...>")
  .description(
    "Remove admins of a WhatsApp group as admins; they stay in the group as members. Your line must be an admin of the group. Safe to retry: demoting a member changes nothing. DELETE /api/v1/groups/<id>/admins.",
  )
  .option(
    "--from-number <ref>",
    "your line in the group that removes them as admins: id, owned E.164, or nickname (defaults to one of your lines in the group; exclusive with --from-number-id)",
  )
  .option(
    "--from-number-id <id>",
    "phoneNumberId of your line that removes them as admins (defaults to one of your lines in the group; exclusive with --from-number)",
  )
  .option("--json", "machine-readable output")
  .action(async (groupId: string, numbers: string[], opts) =>
    process.exit(
      await runGroupDemote({
        groupId,
        numbers,
        fromNumber: opts.fromNumber,
        fromNumberId: opts.fromNumberId,
        json: !!opts.json,
      }),
    ),
  );

const repeat = (v: string, prev: string[] = []) => [...prev, v];

const policy = program
  .command("policy")
  .description(
    "Allow lists for inbound calls: only callers on the list that covers a number ring through; others are declined.",
  );

policy
  .command("list")
  .description("List the account's allow lists. GET /api/v1/policies.")
  .option("--json", "machine-readable output")
  .action(async (opts) => process.exit(await runPolicyList({ json: !!opts.json })));

policy
  .command("get <id>")
  .description("Show one allow list and its callers. GET /api/v1/policies/<id>.")
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) => process.exit(await runPolicyGet({ id, json: !!opts.json })));

policy
  .command("create")
  .description(
    "Create an allow list (exactly one of --all-numbers or --number). A list with no callers declines every inbound call on its numbers. POST /api/v1/policies.",
  )
  .requiredOption("--name <text>", "name of the list, up to 60 characters")
  .option("--all-numbers", "cover every number on the account, including numbers added later")
  .option(
    "--number <number>",
    "cover this number (id, E.164 or nickname); repeat for several",
    repeat,
  )
  .option(
    "--allow <e164>",
    "a caller allowed through; repeat for several. 10-digit numbers are read as US",
    repeat,
  )
  .option("--off", "create the list turned off")
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runPolicyCreate({
        name: opts.name,
        allNumbers: !!opts.allNumbers,
        numbers: opts.number ?? [],
        allow: opts.allow ?? [],
        enabled: !opts.off,
        json: !!opts.json,
      }),
    ),
  );

policy
  .command("update <id>")
  .description(
    "Rename, rescope, or turn an allow list on or off (at least one flag). PATCH /api/v1/policies/<id>.",
  )
  .option("--name <text>", "new name")
  .option("--all-numbers", "make it the account-wide list")
  .option(
    "--number <number>",
    "cover exactly these numbers (replaces the current set); repeat for several",
    repeat,
  )
  .option("--on", "turn the list on")
  .option("--off", "turn the list off; its numbers fall back to the account-wide list, if any")
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) =>
    process.exit(
      await runPolicyUpdate({
        id,
        name: opts.name,
        allNumbers: !!opts.allNumbers,
        numbers: opts.number,
        enabled: opts.on ? true : opts.off ? false : undefined,
        json: !!opts.json,
      }),
    ),
  );

policy
  .command("delete <id>")
  .description("Delete an allow list. DELETE /api/v1/policies/<id>.")
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) =>
    process.exit(await runPolicyDelete({ id, json: !!opts.json })),
  );

policy
  .command("allow <id> <numbers...>")
  .description("Add callers to an allow list. POST /api/v1/policies/<id>/entries.")
  .option("--label <text>", "label for the callers being added")
  .option("--json", "machine-readable output")
  .action(async (id: string, numbers: string[], opts) =>
    process.exit(await runPolicyAllow({ id, numbers, label: opts.label, json: !!opts.json })),
  );

policy
  .command("disallow <id> <numbers...>")
  .description("Remove callers from an allow list. DELETE /api/v1/policies/<id>/entries.")
  .option("--json", "machine-readable output")
  .action(async (id: string, numbers: string[], opts) =>
    process.exit(await runPolicyDisallow({ id, numbers, json: !!opts.json })),
  );

const webhook = program
  .command("webhook")
  .description(
    "Server webhooks: Dial POSTs account events to your HTTPS endpoint, signed with the webhook's secret.",
  );

webhook
  .command("list")
  .description("List the account's webhooks. GET /api/v1/webhooks.")
  .option("--json", "machine-readable output")
  .action(async (opts) => process.exit(await runWebhookList({ json: !!opts.json })));

webhook
  .command("get <id>")
  .description("Show one webhook. GET /api/v1/webhooks/<id>.")
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) => process.exit(await runWebhookGet({ id, json: !!opts.json })));

webhook
  .command("create")
  .description(
    "Create a webhook (every event and every number unless narrowed). POST /api/v1/webhooks.",
  )
  .requiredOption("--url <https-url>", "the HTTPS endpoint Dial POSTs events to")
  .option(
    "--event <type>",
    "an event type to deliver; repeat for several (default: all, *)",
    repeat,
  )
  .option(
    "--number <number>",
    "only this number's events (id, E.164 or nickname); repeat for several (default: every number)",
    repeat,
  )
  .option("--header <header>", 'a custom header, "Name: value"; repeat for several', repeat)
  .option("--query <pair>", "a custom query parameter, key=value; repeat for several", repeat)
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runWebhookCreate({
        url: opts.url,
        events: opts.event,
        numbers: opts.number,
        headers: opts.header,
        query: opts.query,
        json: !!opts.json,
      }),
    ),
  );

webhook
  .command("update <id>")
  .description(
    "Change a webhook (at least one flag); the signing secret stays the same. PATCH /api/v1/webhooks/<id>.",
  )
  .option("--url <https-url>", "new endpoint")
  .option("--event <type>", "deliver exactly these event types; repeat for several", repeat)
  .option(
    "--number <number>",
    "cover exactly these numbers (replaces the current set); repeat for several",
    repeat,
  )
  .option("--all-numbers", "cover every number on the account again")
  .option(
    "--header <header>",
    'replace every custom header with these, "Name: value"; repeat for several',
    repeat,
  )
  .option("--clear-headers", "remove every custom header")
  .option(
    "--query <pair>",
    "replace every custom query parameter with these, key=value; repeat for several",
    repeat,
  )
  .option("--clear-query", "remove every custom query parameter")
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) =>
    process.exit(
      await runWebhookUpdate({
        id,
        url: opts.url,
        events: opts.event,
        numbers: opts.number,
        allNumbers: !!opts.allNumbers,
        headers: opts.header,
        clearHeaders: !!opts.clearHeaders,
        query: opts.query,
        clearQuery: !!opts.clearQuery,
        json: !!opts.json,
      }),
    ),
  );

webhook
  .command("delete <id>")
  .description("Delete a webhook; events stop being delivered to it. DELETE /api/v1/webhooks/<id>.")
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) =>
    process.exit(await runWebhookDelete({ id, json: !!opts.json })),
  );

webhook
  .command("secret <id>")
  .description(
    "Print a webhook's full signing secret, to verify the X-Dial-Signature header. GET /api/v1/webhooks/<id>/secret.",
  )
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) =>
    process.exit(await runWebhookSecret({ id, json: !!opts.json })),
  );

webhook
  .command("ping <id>")
  .description(
    "Send a webhook.ping event to a webhook and print its eventId; delivery is asynchronous. POST /api/v1/webhooks/<id>/ping.",
  )
  .option("--json", "machine-readable output")
  .action(async (id: string, opts) =>
    process.exit(await runWebhookPing({ id, json: !!opts.json })),
  );

const typing = program
  .command("typing")
  .description(
    "Show or clear a typing indicator. iMessage numbers display it; SMS numbers ignore it. POST /api/v1/typing.",
  );

typing
  .command("start")
  .description(
    "Show a typing indicator to a recipient, as if composing a message from your number.",
  )
  .option("--to-number <e164>", "recipient phone number, E.164 (e.g. +14155551234)")
  .option(
    "--group <id>",
    "a group conversation to show it in instead (see `dial group list`); the line comes from the group",
  )
  .option(
    "--from-number <ref>",
    "number the indicator appears from: id, owned E.164, or nickname (defaults to onboard's number); optional with --group",
  )
  .option(
    "--channel <sms|imessage|whatsapp>",
    "which channel to show it on, for a line carrying more than one; omit to use the number's own default, and omit it with --group — the group names its own channel. SMS has no typing indicator, so sms shows nothing",
  )
  .option("--json", "machine-readable output")
  .action(async (opts) => {
    if (!opts.toNumber && !opts.group) {
      console.error(
        "error: --to-number or --group is required. Use `dial group list` for your groups, or `dial typing start --help` for usage.",
      );
      process.exit(2);
    }
    process.exit(
      await runTypingStart({
        toNumber: opts.toNumber,
        group: opts.group,
        fromNumber: opts.fromNumber,
        channel: opts.channel,
        json: !!opts.json,
      }),
    );
  });

typing
  .command("stop")
  .description("Clear a typing indicator previously shown with `typing start`.")
  .option("--to-number <e164>", "recipient phone number, E.164 (e.g. +14155551234)")
  .option("--group <id>", "the group conversation to clear it in (see `dial group list`)")
  .option(
    "--from-number <ref>",
    "number the indicator appears from: id, owned E.164, or nickname (defaults to onboard's number); optional with --group",
  )
  .option(
    "--channel <sms|imessage|whatsapp>",
    "which channel to clear it on; pass the same channel `typing start` was given, and omit it with --group",
  )
  .option("--json", "machine-readable output")
  .action(async (opts) => {
    if (!opts.toNumber && !opts.group) {
      console.error(
        "error: --to-number or --group is required. Use `dial typing stop --help` for usage.",
      );
      process.exit(2);
    }
    process.exit(
      await runTypingStop({
        toNumber: opts.toNumber,
        group: opts.group,
        fromNumber: opts.fromNumber,
        channel: opts.channel,
        json: !!opts.json,
      }),
    );
  });

const location = program
  .command("location")
  .description(
    "Ask a contact to share their location, then read it. iMessage numbers only. Poll-only: there is no location event.",
  );

location
  .command("request")
  .description(
    "Ask a contact to share their location: they get a Find My request card in the iMessage conversation and must accept it. Billed as one outbound iMessage. POST /api/v1/locations/requests.",
  )
  .option("--to <e164>", "the person to ask, one-to-one, E.164 (e.g. +14155550123)")
  .option(
    "--group <id>",
    "ask inside an iMessage group instead (see `dial group list`); needs --address. Exclusive with --to",
  )
  .option(
    "--address <e164|email>",
    "the group member to ask; required with --group, optional with --to (must equal --to)",
  )
  .option(
    "--from-number <ref>",
    "number to ask from: id, owned E.164, or nickname (defaults to onboard's number; with --group, the group's own line)",
  )
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runLocationRequest({
        to: opts.to,
        group: opts.group,
        address: opts.address,
        fromNumber: opts.fromNumber,
        json: !!opts.json,
      }),
    ),
  );

location
  .command("get <address>")
  .description(
    "Read one contact's current shared location (E.164 phone or email). Fails with 404 until they accept a request. GET /api/v1/locations/{address}.",
  )
  .option(
    "--from-number <ref>",
    "number they share with: id, owned E.164, or nickname (defaults to onboard's number)",
  )
  .option("--json", "machine-readable output")
  .action(async (address: string, opts) =>
    process.exit(await runLocationGet({ address, fromNumber: opts.fromNumber, json: !!opts.json })),
  );

location
  .command("list")
  .description(
    "List every contact currently sharing their location with a number. GET /api/v1/locations.",
  )
  .option(
    "--from-number <ref>",
    "number they share with: id, owned E.164, or nickname (defaults to onboard's number)",
  )
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(await runLocationList({ fromNumber: opts.fromNumber, json: !!opts.json })),
  );

const call = program
  .command("call")
  .description("Place an outbound voice call. POST /api/v1/calls.")
  .option("--to <e164>", "destination phone number, E.164 (e.g. +14155551234)")
  .option("--outbound-instruction <text>", "system prompt for the agent that will speak")
  .option(
    "--language <bcp47>",
    "BCP-47 language tag for the call (default: auto-detect from the destination number's country, alongside en-US)",
  )
  .option(
    "--voice-gender <male|female>",
    "voice gender for the agent (default: female; pass male to override)",
  )
  .option(
    "--transfer-to <e164>",
    "forward-to number, E.164: the agent waits for a real human (riding out hold/IVR) then cold-transfers the call here",
  )
  .option(
    "--idempotency-key <key>",
    "unique key (e.g. a UUID) making the placement idempotent: re-running with the same key returns the already-placed call instead of dialing again",
  )
  .option(
    "--from-number <ref>",
    "number to call from: id, owned E.164, or nickname (defaults to onboard's number; exclusive with --from-number-id)",
  )
  .option(
    "--from-number-id <id>",
    "phoneNumberId to call from (defaults to onboard's number; exclusive with --from-number)",
  )
  .option(
    "--max-call-duration <seconds>",
    "maximum call duration cap (seconds); call is terminated when this limit is reached",
    (v: string) => {
      const n = parseInt(v, 10);
      if (!Number.isInteger(n) || n <= 0 || String(n) !== v.trim()) {
        console.error(`error: --max-call-duration must be a positive integer (seconds), got: ${v}`);
        process.exit(2);
      }
      return n;
    },
  )
  .option("--json", "machine-readable output")
  .action(async (opts) => {
    if (!opts.to || !opts.outboundInstruction) {
      console.error(
        "error: --to and --outbound-instruction are required to place a call. Use `dial call list` to list, `dial call get <id>` to fetch one, or `dial call --help` for usage.",
      );
      process.exit(2);
    }
    process.exit(
      await runCallSend({
        to: opts.to,
        outboundInstruction: opts.outboundInstruction,
        language: opts.language,
        voiceGender: opts.voiceGender,
        transferTo: opts.transferTo,
        idempotencyKey: opts.idempotencyKey,
        fromNumber: opts.fromNumber,
        fromNumberId: opts.fromNumberId,
        maxCallDurationSeconds: opts.maxCallDuration as number | undefined,
        json: !!opts.json,
      }),
    );
  });

call
  .command("list")
  .description("List recent calls on your account. GET /api/v1/calls.")
  .option("--number-id <id>", "filter to a single phone number")
  .option("--contact <e164>", "one contact's calls, both directions, across every line")
  .option("--direction <dir>", "inbound or outbound")
  .option("--since <iso8601>", "only calls created after this timestamp")
  .option("--json", "machine-readable output")
  .action(async (opts) =>
    process.exit(
      await runCallList({
        numberId: opts.numberId,
        contact: opts.contact,
        direction: opts.direction,
        since: opts.since,
        json: !!opts.json,
      }),
    ),
  );

call
  .command("get <call-id>")
  .description("Fetch a single call by id. GET /api/v1/calls/<id>.")
  .option("--json", "machine-readable output")
  .action(async (callId: string, opts) =>
    process.exit(await runCallGet({ callId, json: !!opts.json })),
  );

call
  .command("stop <call-id>")
  .description(
    "Cancel a queued or ringing call, or hang up one in progress. POST /api/v1/calls/<id>/stop.",
  )
  .option("--json", "machine-readable output")
  .action(async (callId: string, opts) =>
    process.exit(await runCallStop({ callId, json: !!opts.json })),
  );

if (!sandbox) {
  const localTarget = program
    .command("local-target")
    .description("Register local fan-out targets the listen daemon delivers events to.")
    .enablePositionalOptions();

  const localTargetAdd = localTarget
    .command("add")
    .description("Register a new local fan-out target (url or cmd).")
    .enablePositionalOptions();

  localTargetAdd
    .command("url <url>")
    .description("Register a loopback HTTP endpoint. The daemon POSTs each event JSON to <url>.")
    .option(
      "--secret <value>",
      "HMAC-SHA256 key. The daemon signs each request body and sends the hex digest.",
    )
    .option(
      "--signature-header <name>",
      "HTTP header for the HMAC signature (defaults to X-Dial-Signature; only used with --secret)",
    )
    .option("--bearer <token>", "static bearer token, sent as `Authorization: Bearer <token>`")
    .option("--timeout <seconds>", "per-attempt timeout (default 5)", parsePositiveInteger)
    .option("--json", "machine-readable output")
    .action(async (url: string, opts) =>
      process.exit(
        await runLocalTargetAddUrl({
          url,
          secret: opts.secret,
          signatureHeader: opts.signatureHeader,
          bearer: opts.bearer,
          timeoutSeconds: opts.timeout as number | undefined,
          json: !!opts.json,
        }),
      ),
    );

  localTargetAdd
    .command("cmd <path> [args...]")
    .description(
      "Register an executable. The daemon spawns it per event with the event JSON as the final positional argument.",
    )
    .option("--timeout <seconds>", "per-attempt timeout (default 5)", parsePositiveInteger)
    .option("--json", "machine-readable output")
    .passThroughOptions(true)
    .action(async (path: string, args: string[], opts) =>
      process.exit(
        await runLocalTargetAddCmd({
          path,
          args: args ?? [],
          timeoutSeconds: opts.timeout as number | undefined,
          json: !!opts.json,
        }),
      ),
    );

  localTarget
    .command("remove <id>")
    .description("Unregister a target by id (URL for url targets, path for cmd targets).")
    .option("--json", "machine-readable output")
    .action(async (id: string, opts) =>
      process.exit(await runLocalTargetRemove({ id, json: !!opts.json })),
    );

  localTarget
    .command("list")
    .description("List the local targets currently registered for fan-out.")
    .option("--json", "machine-readable output")
    .action(async (opts) => process.exit(await runLocalTargetList({ json: !!opts.json })));
}

program
  .command("wait-for <event-type>")
  .description(
    "Wait for the next matching event in the listen log (e.g. call.ended, message.received).",
  )
  .option(
    "-f, --field <name=value>",
    "exact match on a top-level field (repeatable)",
    (v: string, prev: string[] = []) => [...prev, v],
    [] as string[],
  )
  .option(
    "-r, --regex <name=pattern>",
    "regex match on a top-level field (repeatable). Pattern can be /re/flags or a bare RE.",
    (v: string, prev: string[] = []) => [...prev, v],
    [] as string[],
  )
  .option(
    "-t, --timeout <seconds>",
    "timeout in seconds (default 30)",
    (v: string) => parseInt(v, 10),
    30,
  )
  .option("--json", "machine-readable output")
  .action(async (eventType: string, opts) =>
    process.exit(
      await runWaitFor({
        eventType,
        fields: opts.field as string[],
        regexes: opts.regex as string[],
        timeoutSeconds: opts.timeout as number,
        json: !!opts.json,
      }),
    ),
  );

if (!sandbox)
  program
    .command("mcp")
    .description(
      "Run a local stdio MCP server exposing Dial as agent tools (reuses your saved API key).",
    )
    .action(async () => process.exit(await runMcp()));

if (!sandbox)
  program
    .command("update")
    .description("Update the CLI to the latest published version (global npm installs).")
    .option("--json", "machine-readable output")
    .action(async (opts) => process.exit(await runUpdate({ json: !!opts.json })));

if (!sandbox)
  program
    .command("uninstall")
    .description(
      "Remove the listen daemon, agent skills, and all local Dial state, then print how to remove the package.",
    )
    .option("--json", "machine-readable output")
    .action(async (opts) => process.exit(await runUninstall({ json: !!opts.json })));

// In sandbox mode the commands above are never registered, so invoking one
// would otherwise surface commander's generic "unknown command". Intercept the
// disabled verb first and print a message that names sandbox mode + the escape
// hatches, so the agent isn't left guessing.
if (sandbox) {
  const invoked = process.argv.slice(2).find((a) => !a.startsWith("-"));
  if (invoked && (SANDBOX_DISABLED_COMMANDS as readonly string[]).includes(invoked)) {
    console.error(sandboxDisabledMessage(invoked));
    process.exit(2);
  }
}

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(2);
});
