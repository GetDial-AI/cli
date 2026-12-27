import { listGroupParticipants } from "../../lib/ops/groups.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type GroupParticipantsOptions = { groupId: string; json: boolean };

export async function runGroupParticipants(opts: GroupParticipantsOptions): Promise<number> {
  try {
    const participants = await listGroupParticipants(opts.groupId);
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, participants }));
      return 0;
    }
    if (participants.length === 0) {
      console.log("no participants.");
      return 0;
    }
    for (const p of participants) {
      // Anything the API returned as null is a dash, as in `dial group list` — never the
      // literal "null", and never one field standing in for another.
      console.log(
        `${p.number ?? "—"}  ${p.name ?? "—"}  ${p.avatarUrl ?? "—"}  ${p.username ?? "—"}  ${p.role ?? "—"}`,
      );
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
