import { z } from "zod";

/**
 * Reusable Zod output schemas for tool results. Inner entity objects are
 * `.passthrough()` so extra fields aren't stripped from `structuredContent`.
 * Mirrors the remote server's schemas so the two surfaces stay aligned.
 */

// Status is either a simple string (e.g. a message's "queued"/"delivered") or a
// structured call-status object. `.passthrough()` tolerates extra provider fields.
const callStatusObjectSchema = z
  .object({
    state: z.string().nullish().describe('Lifecycle state, e.g. "Terminated", "Registered"'),
    terminationType: z
      .string()
      .nullish()
      .describe('How it ended, e.g. "completed", "no-answer" (null until the call ends)'),
    label: z.string().nullish().describe('Human-readable status, e.g. "Completed"'),
    cancelRequested: z.boolean().nullish(),
    cancelPending: z.boolean().nullish(),
  })
  .passthrough();

const statusSchema = z
  .union([z.string(), callStatusObjectSchema])
  .describe("Status — a plain string, or a structured call-status object");

export const phoneNumberSchema = z
  .object({
    id: z.string().describe("Phone number id (pn_…)"),
    number: z.string().describe("E.164 phone number"),
    nickname: z.string().nullable().optional().describe("Human-readable label for the number"),
    country: z.string().optional(),
    type: z
      .enum(["virtual", "local"])
      .optional()
      .describe(
        '"local": a real US carrier number that texts US numbers from day one (Local numbers, iMessage numbers ' +
          'and WhatsApp lines). "virtual": every other number, which texts US numbers after a one-time 10DLC registration',
      ),
    inboundInstruction: z.string().nullable().optional(),
    inboundVoiceGender: z
      .string()
      .nullable()
      .optional()
      .describe('Voice gender for inbound calls ("male"/"female"); null → female (the default)'),
    inboundLanguage: z
      .string()
      .nullable()
      .optional()
      .describe(
        "BCP-47 language tag inbound calls are pinned to; null → detected from the caller's country prefix per call",
      ),
    callingEnabled: z
      .boolean()
      .optional()
      .describe(
        "Whether calling is switched on for this number, both directions. false → inbound calls are not connected and place_call from it fails with calling_disabled; messaging is unaffected",
      ),
    voiceRequestedAt: z
      .string()
      .optional()
      .describe(
        "ISO-8601: when voice calls were asked for on this number; present only until they're live and call is in capabilities",
      ),
    forwardTo: z
      .string()
      .nullable()
      .optional()
      .describe(
        "E.164 number inbound calls are forwarded to instead of the AI voice agent answering, or null when the agent answers.",
      ),
    inboundCallPolicy: z
      .object({ id: z.string(), name: z.string(), scope: z.enum(["account", "numbers"]) })
      .nullable()
      .optional()
      .describe(
        "The allow list screening inbound calls on this number right now (its own list, else the account-wide one), " +
          "or null when every caller rings through. Callers not on it are declined. Always null on numbers that can't take calls.",
      ),
    firstName: z
      .string()
      .nullable()
      .optional()
      .describe("iMessage display first name; null on numbers without iMessage"),
    lastName: z
      .string()
      .nullable()
      .optional()
      .describe("iMessage display last name; null on numbers without iMessage"),
    avatarUrl: z
      .string()
      .nullable()
      .optional()
      .describe(
        "URL of the number's iMessage avatar photo; null when unset or not an iMessage number",
      ),
    whatsappName: z
      .string()
      .nullable()
      .optional()
      .describe("WhatsApp display name; null on numbers without a WhatsApp track"),
    whatsappAvatarUrl: z
      .string()
      .nullable()
      .optional()
      .describe("URL of the number's WhatsApp avatar; null when unset"),
    whatsapp: z
      .object({
        status: z.enum([
          "provisioning",
          "warming_up",
          "ready",
          "failed",
          "banned",
          "paused",
          "offline",
        ]),
        mode: z
          .enum(["inbound_first", "outbound_first"])
          .optional()
          .describe(
            "inbound_first: can message only people who messaged it first (anything else is refused with " +
              "whatsapp_inbound_first); outbound_first: can start conversations with anyone",
          ),
        error: z
          .string()
          .nullable()
          .describe("Reason when status is 'failed', 'banned', 'paused' or 'offline'"),
        retryAvailableAt: z
          .string()
          .nullable()
          .describe(
            "ISO-8601: when the channel will accept another verification attempt; null when it will now",
          ),
      })
      .passthrough()
      .nullable()
      .optional()
      .describe(
        "The WhatsApp channel's own setup state, independent of setupStatus, or null when the number has no " +
          "WhatsApp registration. 'warming_up' means a number you connected is registered and is being " +
          "warmed up for about 6 hours before first use. Sending with channel 'whatsapp' is refused until " +
          "status is 'ready', and again once 'banned' — the channel was withdrawn from a line that was working. " +
          "'paused' is temporary: Dial has paused WhatsApp sending on the line, and it returns to 'ready' on its " +
          "own. 'offline' is temporary too: WhatsApp is temporarily offline on the line and Dial is reconnecting " +
          "it, sends are refused with whatsapp_offline (retry after the Retry-After interval), and it returns to " +
          "'ready' on its own, or to 'failed' if it cannot be reconnected.",
      ),
  })
  .passthrough();

const profileChannelResultSchema = z.object({
  status: z.enum(["updated", "failed"]).describe("What happened to this channel's profile"),
  httpStatus: z
    .number()
    .int()
    .optional()
    .describe(
      "On a failure: the HTTP status it maps to (400 rejected value or channel not on the number; 5xx failure applying it)",
    ),
  error: z
    .string()
    .optional()
    .describe("On a failure: plain-language reason the channel's profile wasn't updated"),
  code: z.string().optional(),
});

/** Each targeted display profile's outcome on a number update. */
export const profileResultsSchema = z
  .object({
    imessage: profileChannelResultSchema.optional(),
    whatsapp: profileChannelResultSchema.optional(),
  })
  .describe(
    "Present whenever the update targeted a display profile: each targeted channel's outcome. A `failed` channel " +
      "was left unchanged while the other channel and the rest of the update were saved. Fix the cause and retry just that channel.",
  );

/**
 * A group conversation. Mirrors the hosted server's `groupSchema` — `createdAt` is a
 * string, never a z.date(), because a Date is unrepresentable in JSON Schema and one
 * bad schema fails the whole `tools/list`.
 */
export const groupSchema = z.object({
  id: z.string().describe("Group id — pass as groupId to send_message or list_messages"),
  channel: z
    .enum(["whatsapp", "imessage"])
    .describe("The channel the group is on; its rules apply to anything sent into the group"),
  name: z
    .string()
    .nullable()
    .describe("The group's current name, or null when no line could report it in time"),
  description: z
    .string()
    .nullable()
    .optional()
    .describe(
      "The group's description, or null when it has none, no line could report it in time, or it's an iMessage group",
    ),
  avatarUrl: z
    .string()
    .nullable()
    .optional()
    .describe(
      "URL of the group's photo, or null when it has none, it wasn't ready in time, or it's an iMessage group",
    ),
  suspended: z
    .boolean()
    .optional()
    .describe(
      "True when WhatsApp has suspended the group: every change and message to it is refused (409 group_suspended). Always false on iMessage groups",
    ),
  createdAt: z
    .string()
    .optional()
    .describe("ISO-8601: when Dial first learned of this group (a join, or its first message)"),
  messageCount: z
    .number()
    .int()
    .optional()
    .describe("Messages in the group, each counted once; 0 when nobody has written in it"),
  lastAt: z
    .string()
    .nullable()
    .optional()
    .describe("ISO-8601 of the most recent message, or null when there is none"),
  lastDirection: z
    .enum(["inbound", "outbound"])
    .nullable()
    .optional()
    .describe("Whether the most recent message came from a participant or from your line"),
  lastFrom: z
    .string()
    .nullable()
    .optional()
    .describe("Who sent the most recent message, as its `from`: a participant, or your line"),
  lastFromIdentifierType: z
    .string()
    .nullable()
    .optional()
    .describe(
      "What `lastFrom` is, with the same values as a message's fromIdentifierType; null when there is no message",
    ),
  lastPhoneNumberId: z
    .string()
    .nullable()
    .optional()
    .describe("Which of your numbers the most recent message was on"),
  lastBody: z
    .string()
    .optional()
    .describe("The most recent message's text; empty for none, media-only, or redacted"),
  lastMediaCount: z.number().int().optional().describe("Attachments on the most recent message"),
  lastRedacted: z
    .boolean()
    .optional()
    .describe("True when data retention cleared the most recent message's content"),
});

/** One member of a WhatsApp group, as list_group_participants returns them. Mirrors the hosted server's `groupParticipantSchema`. */
export const groupParticipantSchema = z.object({
  number: z
    .string()
    .nullable()
    .describe("The member's number, E.164 — null when the line has no number for them"),
  username: z
    .string()
    .nullable()
    .optional()
    .describe(
      "The WhatsApp username the member set, or null. Someone with one can hide their number, so it can be all there is when number is null",
    ),
  name: z
    .string()
    .nullable()
    .describe("The name the member set for themselves on WhatsApp, or null"),
  avatarUrl: z
    .string()
    .nullable()
    .describe("URL of the member's photo, or null when they have none or it wasn't ready in time"),
  role: z
    .enum(["creator", "admin", "member"])
    .nullable()
    .optional()
    .describe(
      "The member's role in the group (the creator is an admin too), or null when not known yet",
    ),
});

/**
 * Someone whose admin role did not change, as promote_group_participants and
 * demote_group_participants return them. Mirrors the hosted server's `groupAdminNotChangedSchema`.
 * `reason` is a plain string so a value added later doesn't fail validation.
 */
export const groupAdminNotChangedSchema = z.object({
  number: z
    .string()
    .nullable()
    .describe("The participant, E.164 — null only when the line could not name them"),
  reason: z
    .string()
    .describe(
      "not_member: they are not in the group. not_promoted / not_demoted: WhatsApp did not change their role for another reason",
    ),
});

/**
 * Someone not removed from a group, as remove_group_participants returns them. Mirrors the hosted
 * server's `groupNotRemovedSchema`. `reason` is a plain string so a value added later doesn't fail
 * validation.
 */
export const groupNotRemovedSchema = z.object({
  number: z
    .string()
    .nullable()
    .describe("The participant, E.164 — null only when the line could not name them"),
  reason: z
    .string()
    .describe(
      "not_member: they are not in the group. not_removed: anything else — the group's creator, your own number, or WhatsApp declining",
    ),
});

/**
 * A participant asked for at group creation, or in an add, who is not in the group. Mirrors the hosted
 * server's `groupNotAddedSchema`. `reason` is a plain string so a value added later
 * doesn't fail validation; treat an unrecognized one like `not_added`.
 */
export const groupNotAddedSchema = z.object({
  number: z
    .string()
    .nullable()
    .describe("The participant, E.164 — null only when the line could not name them"),
  reason: z
    .string()
    .describe(
      "privacy_restricted: their privacy settings only let contacts add them to groups. " +
        "already_member: they are in the group already (adding only). not_added: anything else",
    ),
});

/**
 * One derived contact. Mirrors the hosted server's `contactSchema`.
 *
 * The preview fields report facts rather than a sentence — `lastKind` selects whether `lastBody`
 * or `lastCallDuration` means anything, and `lastRedacted` / `lastMediaCount` explain an empty
 * `lastBody` — so an agent can word the summary itself.
 */
export const contactSchema = z.object({
  number: z.string().describe("The contact's number, E.164 — pass as `contact` to list_messages"),
  messageCount: z
    .number()
    .describe(
      "One-to-one messages with this contact across every line on the account, both directions",
    ),
  callCount: z
    .number()
    .describe("Calls with this contact across every line on the account, both directions"),
  lastAt: z.string().describe("ISO-8601 timestamp of the most recent message or call"),
  lastDirection: z
    .enum(["inbound", "outbound"])
    .describe("Whether the most recent interaction came from them or you"),
  lastKind: z.enum(["message", "call"]).describe("What the most recent interaction was"),
  lastBody: z
    .string()
    .describe(
      "The most recent message's text. Empty for a call, a media-only message, or a redacted one",
    ),
  lastMediaCount: z
    .number()
    .describe("Attachments on the most recent message; 0 for a call or a text-only message"),
  lastRedacted: z
    .boolean()
    .describe("True when data retention cleared the most recent message's content"),
  lastCallDuration: z
    .number()
    .nullable()
    .describe(
      "The most recent call's duration in seconds, or null when the most recent interaction was a message",
    ),
});

export const messageSchema = z
  .object({
    id: z.string(),
    from: z
      .string()
      .describe(
        "Sender: usually a phone number in E.164; fromIdentifierType says what it is. On a group message, the participant who sent it",
      ),
    fromIdentifierType: z
      .string()
      .optional()
      .describe(
        "What `from` is: e164 (a phone number), email, short_code, whatsapp_username, rcs_agent, anonymous, or unknown. Treat a value you don't recognize as unknown",
      ),
    senderName: z
      .string()
      .nullable()
      .optional()
      .describe(
        "The name the sender set for themselves on WhatsApp, as it was when the message arrived; null when unknown, on outbound messages, and on other channels",
      ),
    to: z
      .string()
      .nullable()
      .describe("Recipient, E.164 — null on a group message, whose destination is groupId"),
    groupId: z
      .string()
      .nullish()
      .describe("The group this message belongs to, or null for a one-to-one conversation"),
    body: z.string(),
    codeHidden: z
      .boolean()
      .optional()
      .describe(
        "True when the message carried a verification code that Dial hid because it arrived on a Virtual number; body shows • in its place. " +
          "The code can't be recovered. Tell the user verification codes work on Local numbers (purchase_number with type local), then request a new code there",
      ),
    channel: z.string().optional(),
    direction: z.string().optional(),
    status: statusSchema,
    statusError: z.string().nullish().describe("Failure reason when status is undelivered/failed"),
    replyToId: z
      .string()
      .nullish()
      .describe("Id of the message this one replies or reacts to; null for ordinary messages"),
    reaction: z
      .string()
      .nullish()
      .describe("The reaction this message carries (a reaction name or an emoji); null otherwise"),
    poll: z
      .object({
        options: z.array(
          z.object({ id: z.string(), text: z.string(), votes: z.array(z.string()) }),
        ),
      })
      .nullable()
      .optional()
      .describe(
        "Set on a poll message: its options with Dial-issued ids and the current voters per option; null otherwise",
      ),
    pollVote: z
      .object({ optionId: z.string(), selected: z.boolean() })
      .nullable()
      .optional()
      .describe(
        "Set on an inbound vote on one of your polls (replyToId is the poll); selected false is a retracted vote",
      ),
    imessageApp: z
      .object({
        url: z.string(),
        appName: z.string().nullable(),
        teamId: z.string().nullable(),
        extensionBundleId: z.string().nullable(),
        appStoreId: z.number().nullable(),
        live: z.boolean(),
        sessionId: z.string().nullable(),
        layout: z.record(z.string(), z.string().nullable()).nullable(),
      })
      .nullable()
      .optional()
      .describe(
        "Set on an iMessage app card, sent or received (including a card the recipient changed by tapping it; sessionId ties it to the card you sent); null otherwise",
      ),
    createdAt: z.string().optional(),
  })
  .passthrough();

export const transcriptTurnSchema = z
  .object({
    speaker: z
      .enum(["agent", "user", "transfer_target"])
      .describe(
        "`agent` is Dial's AI voice agent, `user` the human on the other end, and " +
          "`transfer_target` the human the call was cold-transferred to",
      ),
    text: z.string().describe("What was said during the turn"),
    startMs: z.number().describe("Approximate ms into the call's audio at which the turn began"),
    endMs: z.number().describe("Approximate ms into the call's audio at which the turn ended"),
  })
  .describe("One uninterrupted stretch of speech by one party, placed in time");

export const callSchema = z
  .object({
    id: z.string(),
    from: z
      .string()
      .describe("Caller: usually a phone number in E.164; fromIdentifierType says what it is"),
    fromIdentifierType: z
      .string()
      .optional()
      .describe(
        "What `from` is, with the same values as on a message: e164 for a phone number, anonymous for a caller who withheld theirs, or unknown",
      ),
    to: z.string(),
    forwardedFrom: z
      .string()
      .nullish()
      .describe(
        "Inbound only: the line that forwarded this call to your Dial number (E.164), for telling " +
          "apart calls several lines forward to one number. Null when not forwarded or the carrier " +
          "did not report it (best effort).",
      ),
    direction: z.string().optional(),
    status: statusSchema,
    duration: z.number().nullish(),
    failureReason: z
      .string()
      .nullish()
      .describe(
        "Why the call failed, when status's terminationType is failed and Dial knows the cause " +
          "(e.g. self_hosted_key_rejected from a Self-Hosted audio target). Null otherwise, and on a " +
          "failed call whose cause Dial can't name. Treat an unrecognized value like null.",
      ),
    transcript: z.string().nullish(),
    transcriptTurns: transcriptTurnSchema
      .array()
      .nullish()
      .describe(
        "The same conversation as `transcript`, split into timed turns and ordered by " +
          "startMs. Use it to measure pacing: the pause before a turn is its startMs minus " +
          "the previous turn's endMs. Null when the call has no transcript, or when the " +
          "call's turn timing was not recorded.",
      ),
    instruction: z.string().nullable().optional(),
    blockedByPolicyId: z
      .string()
      .nullish()
      .describe(
        'The allow list that declined this inbound call when status.terminationType is "blocked"; null otherwise',
      ),
    createdAt: z.string().optional(),
  })
  .passthrough();

export const policyEntryInputSchema = z.object({
  number: z
    .string()
    .min(1)
    .describe("A caller allowed through, E.164 (10-digit numbers are read as US)"),
  label: z.string().max(60).nullish().describe("Who this caller is, for your own reference"),
});

export const policySchema = z
  .object({
    id: z.string().describe("Policy id"),
    name: z.string(),
    type: z.literal("allow_list"),
    appliesTo: z.literal("inbound_calls"),
    scope: z
      .enum(["account", "numbers"])
      .describe(
        '"account" covers every number without a list of its own; "numbers" covers numberIds and replaces the account list on them',
      ),
    numberIds: z.array(z.string()),
    enabled: z.boolean().describe("A disabled policy counts as if it weren't there"),
    entryCount: z.number(),
    entries: z.array(z.object({ number: z.string(), label: z.string().nullable() })).optional(),
    blockedCallsLast7Days: z
      .number()
      .describe("Inbound calls this policy declined in the last 7 days"),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .passthrough();

export const webhookSchema = z
  .object({
    id: z.string().describe("Webhook id"),
    targetUrl: z.string().describe("The HTTPS endpoint events are POSTed to"),
    eventTypes: z.array(z.string()).describe('The event types delivered; ["*"] means all'),
    phoneNumberIds: z
      .array(z.string())
      .nullable()
      .describe(
        "Ids of the numbers covered, or null for every number on the account; [] after every chosen number was released",
      ),
    secretMasked: z.string().describe("The signing secret, masked; get_webhook_secret reveals it"),
    headers: z
      .record(z.string(), z.string())
      .describe("Custom headers sent with every delivery, values masked; {} when none"),
    queryParams: z
      .record(z.string(), z.string())
      .describe("Custom query parameters added to every delivery, values masked; {} when none"),
    lastPingSucceededAt: z
      .string()
      .nullable()
      .describe("When a ping last got a 2xx from the endpoint, ISO-8601; null if never"),
    createdAt: z.string().describe("When the webhook was created, ISO-8601"),
  })
  .passthrough();

/** The input descriptions shared by create_webhook and update_webhook (and the hosted twin). */
export const WEBHOOK_TARGET_URL_DESCRIPTION =
  "The HTTPS endpoint Dial POSTs events to. Must not be a private or loopback address.";
export const WEBHOOK_EVENT_TYPES_DESCRIPTION =
  'Event types to deliver: ["*"] for all, or any of message.received, message.status_changed, call.status_changed, ' +
  "call.ended, call.transcribed, number.status_changed";
export const WEBHOOK_ID_DESCRIPTION = "Id of the webhook, from list_webhooks";
export const WEBHOOK_DASHBOARD_HINT_DESCRIPTION =
  "Next-step guidance: the dashboard links that create or edit a webhook, to offer the user when a secret is needed you don't have";

export const eventSchema = z
  .object({})
  .passthrough()
  .describe("The matched account event; shape varies by event type");

export const localTargetSchema = z
  .object({
    kind: z.string().describe('"url" or "cmd"'),
    id: z.string().describe("Target id (URL for url targets, path for cmd targets)"),
    target: z.object({}).passthrough(),
  })
  .passthrough();

/**
 * A contact's shared location. Mirrors the hosted server's `locationSchema`. Read live
 * on every call (Dial stores no copy), so coordinates can be null while still sharing.
 */
export const locationSchema = z.object({
  address: z.string().describe("The contact's phone (E.164) or email"),
  name: z.string().nullable().describe("The contact's name, if known"),
  latitude: z
    .number()
    .nullable()
    .describe("Null even while sharing when no fix is available yet (e.g. still locating)"),
  longitude: z.number().nullable(),
  accuracyMeters: z.number().nullable().describe("Horizontal accuracy radius in meters"),
  shortAddress: z
    .string()
    .nullable()
    .describe('Short human-readable place, e.g. "San Francisco, CA"'),
  longAddress: z.string().nullable().describe("Full street address"),
  locating: z.boolean().describe("True while a fresh fix is being located"),
  freshness: z
    .enum(["live", "approximate", "legacy", "unknown"])
    .describe(
      "live = continuously updated; approximate = lower-precision or less recent fix; " +
        "legacy = from an older sharing mode; unknown = not reported",
    ),
  locatedAt: z.string().nullable().describe("ISO-8601: when this fix was taken"),
  expiresAt: z
    .string()
    .nullable()
    .describe("ISO-8601: when the contact's sharing ends; null = indefinitely or unknown"),
});
