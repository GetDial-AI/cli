import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import {
  apiGet,
  apiPost,
  apiPatch,
  apiPatchMultipart,
  ApiFormData,
  type ApiResult,
} from "../api.ts";
import { maybeAuth } from "./auth.ts";
import { DialError } from "./errors.ts";

export type PhoneNumberRow = {
  id: string;
  number: string;
  nickname?: string | null;
  country: string;
  capabilities?: string;
  /** The line type: "local" (a real US carrier number) or "virtual". */
  type?: "local" | "virtual";
  setupStatus?: string;
  accountId?: string;
  createdAt?: string;
  inboundInstruction?: string | null;
  inboundVoiceGender?: string | null;
  inboundLanguage?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
  whatsappName?: string | null;
  whatsappAvatarUrl?: string | null;
  /**
   * The WhatsApp channel's own setup state, or null when the number has no WhatsApp
   * registration. Independent of `setupStatus` — separate tracks on one line, so voice
   * caller-ID can be ready while WhatsApp has failed, and the other way round.
   */
  whatsapp?: {
    /**
     * `warming_up`: a number you connected is registered and warming up (about 6 hours) before
     * first use. `banned`: WhatsApp withdrew a line that was working; permanent. `paused`: Dial
     * temporarily paused WhatsApp sending. `offline`: WhatsApp is temporarily offline on the line
     * and Dial is reconnecting it; sends fail with `whatsapp_offline` until it is `ready` again.
     */
    status: WhatsappStatus;
    /**
     * `inbound_first`: can message only people who messaged it first (a cold send is refused
     * with 403 whatsapp_inbound_first). `outbound_first`: can start conversations with anyone.
     */
    mode?: "inbound_first" | "outbound_first";
    error: string | null;
    /** ISO-8601: when the channel will accept another attempt; null when it will now. */
    retryAvailableAt: string | null;
  } | null;
  /**
   * Whether calling is switched on for the number, both directions. Separate
   * from `capabilities`, which reports what the line was provisioned for and
   * does not change when the switch is flipped.
   */
  callingEnabled?: boolean;
  /** ISO-8601: when voice calls were asked for; present only until they're live. */
  voiceRequestedAt?: string;
  /**
   * E.164 number inbound calls are forwarded to instead of the AI voice agent
   * answering, or null when the agent answers.
   */
  forwardTo?: string | null;
  /**
   * The allow list screening inbound calls on the number (its own, else the
   * account-wide one), or null when every caller rings through.
   */
  inboundCallPolicy?: { id: string; name: string; scope: "account" | "numbers" } | null;
  /**
   * Numbers this one replaced, newest first. Dial can move a number onto a new line: the id and
   * settings stay, `number` becomes the new E.164, and the replaced number's id still works
   * anywhere a number is named — e.g. as `--from-number`. The old E.164 no longer works.
   */
  replaces?: { id: string; number: string; replacedAt: string }[];
  /** The live number a replaced number routes to; null for a live number. */
  replacedBy?: { id: string; number: string } | null;
  /** When the number was replaced; null for a live number. */
  replacedAt?: string | null;
};

// Image types the avatar upload accepts, keyed by file extension.
const AVATAR_EXT_CONTENT_TYPE: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

/** Read a local avatar image and resolve its MIME type from the extension. */
function readAvatarFile(path: string): { data: Buffer; contentType: string; name: string } {
  const ext = extname(path).slice(1).toLowerCase();
  const contentType = AVATAR_EXT_CONTENT_TYPE[ext];
  if (!contentType) {
    const supported = Object.keys(AVATAR_EXT_CONTENT_TYPE).join(", ");
    throw new DialError(
      "unsupported_avatar",
      `unsupported avatar file extension ".${ext}" (${path}). Supported: ${supported}`,
    );
  }
  try {
    return { data: readFileSync(path), contentType, name: basename(path) };
  } catch (err) {
    throw new DialError(
      "avatar_read_failed",
      `could not read avatar file ${path}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export async function listNumbers(): Promise<{
  numbers: PhoneNumberRow[];
  defaultNumberId: string | null;
}> {
  const auth = maybeAuth();
  const res = await apiGet<{ numbers: PhoneNumberRow[] }>("/api/v1/numbers", auth?.apiKey);
  if (!res.ok) throw new DialError("list_failed", res.error, res.status);
  return { numbers: res.data.numbers ?? [], defaultNumberId: auth?.phoneNumberId ?? null };
}

export async function purchaseNumber(opts: {
  inboundInstruction: string;
  /** Required attestation that the account holder consented to provisioning this number programmatically. */
  explicitProgrammaticConsent: string;
  inboundVoiceGender?: string;
  /** BCP-47 tag pinning inbound calls to one language; omitted → detected per call. */
  inboundLanguage?: string;
  areaCode?: string;
  /** When true, provision an iMessage number (async; setupStatus starts "provisioning"). */
  includeImessage?: boolean;
  /** Whether calling is switched on for the new number; omitted → on. */
  callingEnabled?: boolean;
  /**
   * Voice calls on a Local number (capabilities ["sms","call"]) or a WhatsApp line
   * (["sms","call","whatsapp"]). Needs `local` or `whatsapp` alone; enabled per account.
   */
  voiceCalls?: boolean;
  /**
   * WhatsApp. Alone it buys a WhatsApp line (capabilities ["sms","whatsapp"]); alongside
   * includeImessage it adds WhatsApp to the new iMessage number.
   */
  whatsapp?: boolean;
  /**
   * A Local number: a real US carrier number that texts US numbers from day one (type "local"),
   * SMS only, ready at once. Can't be combined with includeImessage
   * or whatsapp; WhatsApp can be added to it later with `dial number whatsapp`.
   */
  local?: boolean;
}): Promise<PhoneNumberRow> {
  const auth = maybeAuth();
  const body: Record<string, unknown> = {
    inboundInstruction: opts.inboundInstruction,
    explicitProgrammaticConsent: opts.explicitProgrammaticConsent,
  };
  if (opts.inboundVoiceGender) body.inboundVoiceGender = opts.inboundVoiceGender;
  if (opts.inboundLanguage) body.inboundLanguage = opts.inboundLanguage;
  // Only sent when asked for, so the server's default (on) stays the one place
  // that decides what an unspecified number does.
  if (opts.callingEnabled !== undefined) body.callingEnabled = opts.callingEnabled;
  // A Local number is its own kind: the server refuses it alongside iMessage or WhatsApp, so say so
  // here before anything is sent rather than after a round-trip.
  if (opts.local && (opts.includeImessage || opts.whatsapp)) {
    throw new DialError("bad_request", LOCAL_FLAG_CONFLICT, 400);
  }
  // Voice calls are bought on a Local number or a WhatsApp line only; standard and iMessage
  // numbers already have them.
  if (opts.voiceCalls && (opts.includeImessage || !(opts.local || opts.whatsapp))) {
    throw new DialError("bad_request", VOICE_CALLS_FLAG_CONFLICT, 400);
  }
  // iMessage and WhatsApp numbers ignore areaCode, so only send it for standard and Local numbers.
  if (opts.local) {
    body.type = "local";
    if (opts.voiceCalls) body.capabilities = ["sms", "call"];
    // Strict for a Local number: taken only in that area code, else refused with 404.
    if (opts.areaCode) body.areaCode = opts.areaCode;
  } else if (opts.includeImessage) {
    body.capabilities = ["sms", "call", "imessage"];
    if (opts.whatsapp) body.whatsapp = true;
  } else if (opts.whatsapp) {
    body.capabilities = opts.voiceCalls ? ["sms", "call", "whatsapp"] : ["sms", "whatsapp"];
  } else if (opts.areaCode) {
    body.areaCode = opts.areaCode;
  }
  const res = await apiPost<{ number: PhoneNumberRow }>("/api/v1/numbers", body, auth?.apiKey);
  if (!res.ok) {
    // A WhatsApp number that isn't available right now: nothing was bought or charged, so
    // unlike a failed purchase this one is safe to retry. Told apart by status alone, since
    // the CLI keeps the server's text and not its code.
    if (res.status === 503 && opts.whatsapp) {
      throw new DialError("whatsapp_numbers_unavailable", WHATSAPP_NUMBERS_UNAVAILABLE, 503);
    }
    // Same for a Local number: none in stock at all, nothing charged.
    if (res.status === 503 && opts.local) {
      throw new DialError("local_unavailable", LOCAL_NUMBERS_UNAVAILABLE, 503);
    }
    // A Local number in an area code with none free (while others are): nothing charged, and the
    // fix is the caller's — another area code, or none.
    if (res.status === 404 && opts.local && opts.areaCode) {
      throw new DialError("not_found", LOCAL_NUMBERS_NONE_IN_AREA(opts.areaCode), 404);
    }
    throw new DialError("purchase_failed", res.error, res.status);
  }
  return res.data.number;
}

/** The WhatsApp track's statuses, as the server reports them. */
export type WhatsappStatus =
  | "provisioning"
  | "warming_up"
  | "ready"
  | "failed"
  | "banned"
  | "paused"
  | "offline";

/** Still working on it: waiting makes sense. `offline` is Dial reconnecting the line. */
export function whatsappInProgress(status: WhatsappStatus | undefined): boolean {
  return status === "provisioning" || status === "warming_up" || status === "offline";
}

export const LOCAL_NUMBERS_UNAVAILABLE =
  "No Local numbers are available right now. Nothing was bought or charged — it's safe to retry shortly.";

export const LOCAL_NUMBERS_NONE_IN_AREA = (areaCode: string): string =>
  `No Local numbers are available in area code ${areaCode}. Nothing was bought or charged — try a different area code, or leave it out to take any US Local number.`;

export const LOCAL_FLAG_CONFLICT =
  "A Local number can't be bought together with iMessage or WhatsApp. Buy it on its own; WhatsApp can be added to it later (`dial number whatsapp`).";

export const VOICE_CALLS_FLAG_CONFLICT =
  "--voice-calls goes with --local or --whatsapp: standard and iMessage numbers already have voice calls.";

export const VOICE_CALLS_NOT_AVAILABLE =
  "Voice calls can't be added: no such number on this account, or voice calls aren't enabled for it.";

export const WHATSAPP_NUMBERS_UNAVAILABLE =
  "WhatsApp numbers are temporarily unavailable. Nothing was bought or charged — it's safe to retry shortly.";

/**
 * Resolve a number reference — an id, an owned E.164, or a nickname — to its id.
 *
 * The REST API keys numbers by id while every CLI verb takes whichever form the caller
 * has to hand, so one lookup serves them all. An id is returned as given when it
 * matches a number the account owns, which also keeps a copy-pasted id from a previous
 * `dial number list` working.
 */
export async function resolveNumberId(ref: string): Promise<string> {
  const auth = maybeAuth();
  const list = await apiGet<{ numbers: PhoneNumberRow[] }>("/api/v1/numbers", auth?.apiKey);
  if (!list.ok) throw new DialError("list_failed", list.error, list.status);
  const match = list.data.numbers.find(
    (n) => n.id === ref || n.number === ref || n.nickname === ref,
  );
  if (!match) {
    const known = list.data.numbers.map((n) => n.number).join(", ") || "(none)";
    throw new DialError(
      "number_not_found",
      `No phone number ${ref} on your account. Yours: ${known}.`,
    );
  }
  return match.id;
}

/** Copy for the 404 connecting WhatsApp answers: the number isn't one this account holds. */
export const WHATSAPP_NO_NUMBER =
  "This number isn't on your account, so WhatsApp can't be added to it. " +
  "Run `dial number list` to see your numbers.";

/**
 * Connect WhatsApp to a number the account already holds
 * (POST /api/v1/numbers/{id}/whatsapp).
 *
 * WhatsApp is open to every account, so a 404 means one thing: the account doesn't hold this
 * number (for example, it was released after it was listed).
 */
export async function addWhatsappToNumber(numberId: string): Promise<PhoneNumberRow> {
  const auth = maybeAuth();
  const res = await apiPost<{ number: PhoneNumberRow }>(
    `/api/v1/numbers/${encodeURIComponent(numberId)}/whatsapp`,
    {},
    auth?.apiKey,
  );
  if (!res.ok) {
    if (res.status === 404) throw new DialError("whatsapp_unavailable", WHATSAPP_NO_NUMBER, 404);
    throw new DialError("whatsapp_failed", res.error, res.status);
  }
  return res.data.number;
}

/**
 * Add voice calls to a US Local number or WhatsApp line bought without them. The number comes back
 * either with the calls on (`call` in its capabilities, charged at once) or with them requested
 * (`voiceRequestedAt` set until `call` joins its capabilities). Nothing is charged until they're live.
 */
export async function addVoiceToNumber(numberId: string): Promise<PhoneNumberRow> {
  const auth = maybeAuth();
  const res = await apiPost<{ number: PhoneNumberRow }>(
    `/api/v1/numbers/${encodeURIComponent(numberId)}/voice`,
    {},
    auth?.apiKey,
  );
  if (!res.ok) {
    if (res.status === 404)
      throw new DialError("voice_unavailable", VOICE_CALLS_NOT_AVAILABLE, 404);
    throw new DialError("voice_failed", res.error, res.status);
  }
  return res.data.number;
}

export async function setNumberProperties(opts: {
  number: string;
  inboundInstruction?: string;
  /** "male"/"female"; an empty string clears it (reverts to the default, female). */
  inboundVoiceGender?: string;
  /** BCP-47 tag pinning inbound calls to one language; an empty string clears it (reverts to per-call detection). */
  inboundLanguage?: string;
  /** Human-readable label for the number; an empty string clears it. */
  nickname?: string;
  /**
   * Per-number call duration cap in seconds, applied as a hard ceiling to both
   * inbound and outbound calls on the number.
   * Pass `null` to clear; omit to leave unchanged.
   */
  maxCallDurationSeconds?: number | null;
  /** Which display profile(s) `name`/`avatar` are written to: "imessage", "whatsapp", or "both". */
  channel?: string;
  /** One display name for `channel`. WhatsApp takes it verbatim; iMessage splits it on the first space. */
  name?: string;
  /** iMessage display first name; an empty string clears it. iMessage numbers only. */
  firstName?: string;
  /** iMessage display last name; an empty string clears it. iMessage numbers only. */
  lastName?: string;
  /**
   * iMessage avatar photo (replace-only). A local file path is uploaded as
   * multipart; an http(s) URL is sent for the server to download. iMessage
   * numbers only.
   */
  avatar?: string;
  /** WhatsApp display name; 1-25 chars, no reserved marks. WhatsApp-ready numbers only. */
  whatsappName?: string;
  /** WhatsApp avatar: local file path (uploaded) or http(s) URL. Square 192-640 jpeg/png, no transparent pixels. */
  whatsappAvatar?: string;
  /**
   * Switch calling on/off for the number, both directions. Messaging is
   * unaffected. Omit to leave unchanged.
   */
  callingEnabled?: boolean;
  /**
   * Forward inbound calls to this E.164 number instead of the AI voice agent
   * answering. null or an empty string stops forwarding. Omit to leave unchanged.
   */
  forwardTo?: string | null;
}): Promise<PhoneNumberRow & { profileResults?: ProfileResults }> {
  const body: Record<string, unknown> = {};
  if (opts.inboundInstruction !== undefined) body.inboundInstruction = opts.inboundInstruction;
  // Empty string clears the override → send null (the enum API rejects "").
  if (opts.inboundVoiceGender !== undefined)
    body.inboundVoiceGender = opts.inboundVoiceGender || null;
  if (opts.inboundLanguage !== undefined) body.inboundLanguage = opts.inboundLanguage || null;
  if (opts.nickname !== undefined) body.nickname = opts.nickname;
  if (opts.maxCallDurationSeconds !== undefined)
    body.maxCallDurationSeconds = opts.maxCallDurationSeconds;
  if (opts.channel !== undefined) body.channel = opts.channel;
  if (opts.name !== undefined) body.name = opts.name;
  if (opts.firstName !== undefined) body.firstName = opts.firstName;
  if (opts.lastName !== undefined) body.lastName = opts.lastName;
  if (opts.callingEnabled !== undefined) body.callingEnabled = opts.callingEnabled;
  // Empty string stops forwarding → send null, the one "off" spelling on the wire.
  if (opts.forwardTo !== undefined) body.forwardTo = opts.forwardTo || null;
  if (opts.whatsappName !== undefined) body.whatsappName = opts.whatsappName;
  // A URL avatar goes in the JSON body; a local file forces multipart (below).
  // Read + validate the file up front, before any API round-trip, so a bad
  // path or unsupported type fails fast.
  const avatarFile =
    opts.avatar !== undefined && !isHttpUrl(opts.avatar) ? readAvatarFile(opts.avatar) : null;
  if (opts.avatar !== undefined && !avatarFile) body.avatarUrl = opts.avatar;
  const whatsappAvatarFile =
    opts.whatsappAvatar !== undefined && !isHttpUrl(opts.whatsappAvatar)
      ? readAvatarFile(opts.whatsappAvatar)
      : null;
  if (opts.whatsappAvatar !== undefined && !whatsappAvatarFile)
    body.whatsappAvatarUrl = opts.whatsappAvatar;

  if (Object.keys(body).length === 0 && !avatarFile && !whatsappAvatarFile) {
    throw new DialError(
      "bad_request",
      "Provide at least one property to update (inboundInstruction, inboundVoiceGender, inboundLanguage, nickname, maxCallDurationSeconds, calling, forwardTo, channel with name/avatar, firstName, lastName, avatar, whatsappName, or whatsappAvatar).",
    );
  }
  const auth = maybeAuth();
  // The REST API keys numbers by id; the CLI/tool takes the E.164 number for ergonomics,
  // so resolve it to its id first.
  const list = await apiGet<{ numbers: PhoneNumberRow[] }>("/api/v1/numbers", auth?.apiKey);
  if (!list.ok) throw new DialError("list_failed", list.error, list.status);
  const match = list.data.numbers.find((n) => n.number === opts.number);
  if (!match) {
    const known = list.data.numbers.map((n) => n.number).join(", ") || "(none)";
    throw new DialError(
      "number_not_found",
      `No phone number ${opts.number} on your account. Yours: ${known}.`,
    );
  }
  const path = `/api/v1/numbers/${match.id}`;

  // A local avatar file forces a multipart PATCH: every scalar field goes in as a
  // text part alongside the uploaded `avatar` file. Otherwise a plain JSON PATCH.
  let res: ApiResult<NumberUpdateResponse>;
  if (avatarFile || whatsappAvatarFile) {
    const form = new ApiFormData();
    // A null (a clear, e.g. `--forward-to off`) goes as an empty text part —
    // multipart has no null, and String(null) would send the word "null".
    for (const [field, value] of Object.entries(body))
      form.set(field, value === null ? "" : String(value));
    if (avatarFile) {
      form.append(
        "avatar",
        new Blob([new Uint8Array(avatarFile.data)], { type: avatarFile.contentType }),
        avatarFile.name,
      );
    }
    if (whatsappAvatarFile) {
      form.append(
        "whatsappAvatar",
        new Blob([new Uint8Array(whatsappAvatarFile.data)], {
          type: whatsappAvatarFile.contentType,
        }),
        whatsappAvatarFile.name,
      );
    }
    res = await apiPatchMultipart<NumberUpdateResponse>(path, form, auth?.apiKey);
  } else {
    res = await apiPatch<NumberUpdateResponse>(path, body, auth?.apiKey);
  }
  if (!res.ok) {
    // Every display profile the update targeted failed: name each channel's reason,
    // not only the first, and keep the per-channel outcomes for --json.
    const profileResults = (res.body as { profileResults?: ProfileResults } | undefined)
      ?.profileResults;
    const failedLines = profileResults ? describeFailedProfiles(profileResults) : "";
    if (profileResults && Object.keys(profileResults).length > 1) {
      throw new DialError("update_failed", `Nothing was changed.\n${failedLines}`, res.status, {
        profileResults,
      });
    }
    throw new DialError(
      "update_failed",
      res.error,
      res.status,
      profileResults ? { profileResults } : undefined,
    );
  }
  const { number, profileResults } = res.data;
  return profileResults ? { ...number, profileResults } : number;
}

/** What happened to one display profile the update targeted, as the server reports it. */
export type ProfileChannelResult =
  | { status: "updated" }
  | { status: "failed"; httpStatus: number; error: string; code?: string };
/** Keyed by channel; a channel the update didn't target has no key. */
export type ProfileResults = { imessage?: ProfileChannelResult; whatsapp?: ProfileChannelResult };

type NumberUpdateResponse = { number: PhoneNumberRow; profileResults?: ProfileResults };

const PROFILE_CHANNEL_LABEL: Record<string, string> = {
  imessage: "iMessage",
  whatsapp: "WhatsApp",
};

/** One line per failed channel: "  WhatsApp profile: <reason>". Empty when none failed. */
export function describeFailedProfiles(profileResults: ProfileResults): string {
  return Object.entries(profileResults)
    .flatMap(([channel, r]) =>
      r?.status === "failed"
        ? [`  ${PROFILE_CHANNEL_LABEL[channel] ?? channel} profile: ${r.error}`]
        : [],
    )
    .join("\n");
}
