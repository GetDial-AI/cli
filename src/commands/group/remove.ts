import { removeGroupParticipants } from "../../lib/ops/groups.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type GroupRemoveOptions = {
  groupId: string;
  numbers: string[];
  /** Flexible ref: number id, owned E.164, or nickname. Exclusive with fromNumberId. */
  fromNumber?: string;
  /** Omitted with fromNumber too, the server uses one of your lines in the group. */
  fromNumberId?: string;
  json: boolean;
};

/** The API's limit, checked locally so a typo is a flag error rather than a 400. */
const MAX_PARTICIPANTS = 256;

function notRemovedReason(reason: string): string {
  return reason === "not_member" ? "not in the group" : "couldn't be removed";
}

export async function runGroupRemove(opts: GroupRemoveOptions): Promise<number> {
  const numbers = opts.numbers ?? [];
  if (numbers.length === 0) {
    console.error("error: provide at least one number to remove, in E.164.");
    return 2;
  }
  if (numbers.length > MAX_PARTICIPANTS) {
    console.error(`error: at most ${MAX_PARTICIPANTS} numbers can be removed at once.`);
    return 2;
  }
  try {
    const res = await removeGroupParticipants(opts.groupId, {
      participants: numbers,
      fromNumber: opts.fromNumber,
      fromNumberId: opts.fromNumberId,
    });
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, ...res }));
      return 0;
    }
    for (const n of res.removed) console.log(`  removed:     ${n}`);
    for (const n of res.notRemoved) {
      // A participant the line could not name still gets a line — dropping it would read as
      // "everyone was removed".
      console.log(
        `  not removed: ${n.number ?? "(unknown number)"} — ${notRemovedReason(n.reason)}`,
      );
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
