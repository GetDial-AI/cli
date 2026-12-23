import { addGroupParticipants } from "../../lib/ops/groups.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";
import { notAddedReason } from "./create.ts";

export type GroupAddOptions = {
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

export async function runGroupAdd(opts: GroupAddOptions): Promise<number> {
  const numbers = opts.numbers ?? [];
  if (numbers.length === 0) {
    console.error("error: provide at least one number to add, in E.164.");
    return 2;
  }
  if (numbers.length > MAX_PARTICIPANTS) {
    console.error(`error: at most ${MAX_PARTICIPANTS} numbers can be added at once.`);
    return 2;
  }
  try {
    const res = await addGroupParticipants(opts.groupId, {
      participants: numbers,
      fromNumber: opts.fromNumber,
      fromNumberId: opts.fromNumberId,
    });
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, ...res }));
      return 0;
    }
    for (const n of res.added) console.log(`  added:     ${n}`);
    for (const n of res.notAdded) {
      // A participant the line could not name still gets a line — dropping it would
      // read as "everyone was added".
      console.log(`  not added: ${n.number ?? "(unknown number)"} — ${notAddedReason(n.reason)}`);
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
