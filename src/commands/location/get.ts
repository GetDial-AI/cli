import { getLocation, type LocationRow } from "../../lib/ops/locations.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type LocationGetOptions = {
  /** The contact's E.164 phone or email. */
  address: string;
  /** Flexible ref: number id, owned E.164, or nickname (defaults to onboard's number). */
  fromNumber?: string;
  json: boolean;
};

/** Human rendering of one shared location, shared by `location get` and `location list`. */
export function formatLocation(l: LocationRow): string[] {
  const lines = [`${l.address}${l.name ? `  (${l.name})` : ""}`];
  if (l.latitude !== null && l.longitude !== null) {
    const accuracy = l.accuracyMeters !== null ? `  (+/- ${Math.round(l.accuracyMeters)} m)` : "";
    lines.push(`  coords:    ${l.latitude}, ${l.longitude}${accuracy}`);
  } else {
    lines.push(`  coords:    ${l.locating ? "locating..." : "not available yet"}`);
  }
  const place = l.longAddress ?? l.shortAddress;
  if (place) lines.push(`  place:     ${place}`);
  lines.push(`  freshness: ${l.freshness}${l.locating ? " (locating a fresh fix)" : ""}`);
  if (l.locatedAt) lines.push(`  located:   ${l.locatedAt}`);
  lines.push(`  sharing:   ${l.expiresAt ? `until ${l.expiresAt}` : "no end time reported"}`);
  return lines;
}

export async function runLocationGet(opts: LocationGetOptions): Promise<number> {
  try {
    const location = await getLocation({ address: opts.address, fromNumber: opts.fromNumber });
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, location }));
    } else {
      for (const line of formatLocation(location)) console.log(line);
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
