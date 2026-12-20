import { requestLocation } from "../../lib/ops/locations.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type LocationRequestOptions = {
  /** The person to ask, one-to-one. Exclusive with --group. */
  to?: string;
  /** An iMessage group on this account. Exclusive with --to; needs --address. */
  group?: string;
  /** The group member to ask (E.164 or email). Required with --group. */
  address?: string;
  /** Flexible ref: number id, owned E.164, or nickname (defaults to onboard's number). */
  fromNumber?: string;
  json: boolean;
};

export async function runLocationRequest(opts: LocationRequestOptions): Promise<number> {
  // Checked locally so the caller is told which flag to fix, rather than handed a
  // server rejection they have to map back to their own flags.
  if ((opts.to === undefined) === (opts.group === undefined)) {
    console.error("error: provide exactly one of --to and --group.");
    return 2;
  }
  if (opts.group !== undefined && opts.address === undefined) {
    console.error("error: --address is required with --group: name the group member to ask.");
    return 2;
  }
  try {
    const result = await requestLocation({
      toNumber: opts.to,
      groupId: opts.group,
      address: opts.address,
      fromNumber: opts.fromNumber,
    });
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, ...result }));
    } else {
      console.log(`location request sent to ${result.address}.`);
      console.log(`  from:     ${result.fromNumberId}`);
      if (result.groupId) console.log(`  group:    ${result.groupId}`);
      console.log(
        `once they accept, read it with: dial location get ${result.address}` +
          (opts.fromNumber ? ` --from-number ${opts.fromNumber}` : ""),
      );
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
