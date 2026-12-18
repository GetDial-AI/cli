import { listLocations } from "../../lib/ops/locations.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";
import { formatLocation } from "./get.ts";

export type LocationListOptions = {
  /** Flexible ref: number id, owned E.164, or nickname (defaults to onboard's number). */
  fromNumber?: string;
  json: boolean;
};

export async function runLocationList(opts: LocationListOptions): Promise<number> {
  try {
    const locations = await listLocations({ fromNumber: opts.fromNumber });
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, locations }));
      return 0;
    }
    if (locations.length === 0) {
      console.log(
        "nobody is sharing their location with this number. ask with `dial location request --to <e164>`.",
      );
      return 0;
    }
    for (const l of locations) {
      for (const line of formatLocation(l)) console.log(line);
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
