import { apiGet, apiPost } from "../api.ts";
import type { Auth } from "../state.ts";
import { maybeAuth } from "./auth.ts";
import { DialError } from "./errors.ts";

/**
 * A contact's shared location, read live: Dial stores no copy, so every read is the
 * contact's current fix. Coordinates can be null even while the contact is sharing
 * (for example while a fresh fix is still being located).
 */
export type LocationRow = {
  /** The contact's phone (E.164) or email. */
  address: string;
  /** The contact's name, if known. */
  name: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Horizontal accuracy radius, in meters. */
  accuracyMeters: number | null;
  /** Short human-readable place, e.g. "San Francisco, CA". */
  shortAddress: string | null;
  /** Full street address. */
  longAddress: string | null;
  /** True while a fresh fix is being located. */
  locating: boolean;
  freshness: "live" | "approximate" | "legacy" | "unknown";
  /** ISO-8601: when this fix was taken. */
  locatedAt: string | null;
  /** ISO-8601: when the contact's sharing ends; null means indefinitely or unknown. */
  expiresAt: string | null;
};

export type LocationRequestResult = {
  status: "requested";
  fromNumberId: string;
  address: string;
  groupId: string | null;
};

/**
 * The from-number to send: an explicit ref, else the saved default number id, else
 * nothing at all. Unlike send/typing this never throws when no default is saved: every
 * location endpoint treats `fromNumber` as optional and falls back to the account's
 * primary number, so a keyless (sandbox) caller still works.
 */
function defaultFromNumber(auth: Auth | undefined, override?: string): string | undefined {
  return override ?? auth?.phoneNumberId ?? undefined;
}

/**
 * Ask a contact to share their location (POST /api/v1/locations/requests). The contact
 * sees a "Share Location" card in the iMessage conversation and must accept before
 * `getLocation` can read anything. Billed as one outbound iMessage.
 */
export async function requestLocation(opts: {
  /** The person to ask, one-to-one. Exclusive with groupId. */
  toNumber?: string;
  /** A Dial group (iMessage groups only). Exclusive with toNumber; needs `address`. */
  groupId?: string;
  /** The group member to ask (E.164 or email). Required with groupId; optional with toNumber. */
  address?: string;
  /** Flexible ref: number id, owned E.164, or nickname. */
  fromNumber?: string;
}): Promise<LocationRequestResult> {
  const auth = maybeAuth();
  // A group already lives on one of the account's lines, and the server refuses a
  // from-number that disagrees with it, so a group request must not inherit the saved
  // default (same rule as sendMessage). An explicitly passed one is still forwarded.
  const fromNumber =
    opts.groupId !== undefined ? opts.fromNumber : defaultFromNumber(auth, opts.fromNumber);
  // Each field only when given: the request schema is strict, and a key that is
  // present-but-empty reads as a second destination to the to/group XOR.
  const res = await apiPost<LocationRequestResult>(
    "/api/v1/locations/requests",
    {
      ...(opts.toNumber !== undefined ? { toNumber: opts.toNumber } : {}),
      ...(opts.groupId !== undefined ? { groupId: opts.groupId } : {}),
      ...(opts.address !== undefined ? { address: opts.address } : {}),
      ...(fromNumber !== undefined ? { fromNumber } : {}),
    },
    auth?.apiKey,
  );
  if (!res.ok) throw new DialError("location_request_failed", res.error, res.status);
  return res.data;
}

function withFromNumber(path: string, fromNumber: string | undefined): string {
  if (fromNumber === undefined) return path;
  return `${path}?${new URLSearchParams({ fromNumber }).toString()}`;
}

/**
 * Read one contact's shared location (GET /api/v1/locations/{address}). The address is
 * URL-encoded into the path, so `+14155550123` travels as `%2B14155550123` and is never
 * read as a space. A 404 means that contact is not sharing with this number.
 */
export async function getLocation(opts: {
  address: string;
  fromNumber?: string;
}): Promise<LocationRow> {
  const auth = maybeAuth();
  const path = withFromNumber(
    `/api/v1/locations/${encodeURIComponent(opts.address)}`,
    defaultFromNumber(auth, opts.fromNumber),
  );
  const res = await apiGet<LocationRow>(path, auth?.apiKey);
  if (!res.ok) {
    throw new DialError(
      res.status === 404 ? "not_found" : "location_failed",
      res.error,
      res.status,
    );
  }
  return res.data;
}

/** Every contact currently sharing their location with a number (GET /api/v1/locations). */
export async function listLocations(opts: { fromNumber?: string } = {}): Promise<LocationRow[]> {
  const auth = maybeAuth();
  const path = withFromNumber("/api/v1/locations", defaultFromNumber(auth, opts.fromNumber));
  const res = await apiGet<{ locations: LocationRow[] }>(path, auth?.apiKey);
  if (!res.ok) throw new DialError("list_failed", res.error, res.status);
  return res.data.locations ?? [];
}
