import { demoteGroupParticipants, promoteGroupParticipants } from "../../lib/ops/groups.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type GroupAdminsOptions = {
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

function notChangedReason(reason: string, action: "promote" | "demote"): string {
  if (reason === "not_member") return "not in the group";
  return action === "promote" ? "couldn't be made an admin" : "couldn't be removed as admin";
}

async function run(action: "promote" | "demote", opts: GroupAdminsOptions): Promise<number> {
  const numbers = opts.numbers ?? [];
  if (numbers.length === 0) {
    console.error(`error: provide at least one number to ${action}, in E.164.`);
    return 2;
  }
  if (numbers.length > MAX_PARTICIPANTS) {
    console.error(`error: at most ${MAX_PARTICIPANTS} numbers can be changed at once.`);
    return 2;
  }
  const ask = {
    participants: numbers,
    fromNumber: opts.fromNumber,
    fromNumberId: opts.fromNumberId,
  };
  try {
    const res =
      action === "promote"
        ? await promoteGroupParticipants(opts.groupId, ask).then((r) => ({
            json: r,
            changed: r.promoted,
            notChanged: r.notPromoted,
          }))
        : await demoteGroupParticipants(opts.groupId, ask).then((r) => ({
            json: r,
            changed: r.demoted,
            notChanged: r.notDemoted,
          }));
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, ...res.json }));
      return 0;
    }
    const done = action === "promote" ? "promoted:" : "demoted: ";
    const notDone = action === "promote" ? "not promoted:" : "not demoted: ";
    for (const n of res.changed) console.log(`  ${done}     ${n}`);
    for (const n of res.notChanged) {
      // A participant the line could not name still gets a line — dropping it would read as
      // "everyone changed".
      console.log(
        `  ${notDone} ${n.number ?? "(unknown number)"} — ${notChangedReason(n.reason, action)}`,
      );
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}

export const runGroupPromote = (opts: GroupAdminsOptions) => run("promote", opts);
export const runGroupDemote = (opts: GroupAdminsOptions) => run("demote", opts);
