import { addVoiceToNumber, resolveNumberId } from "../../lib/ops/numbers.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type NumberVoiceOptions = {
  /** Number ref: id, owned E.164, or nickname. */
  number: string;
  json: boolean;
};

/** The calls are on now: charged at once. */
export const VOICE_ADDED_NOTE =
  "calls are on. $15 was charged once, and the number bills $15/mo more from the next billing date.";

/** The calls were requested: no wait is promised, and the account is emailed if they go live. */
export const VOICE_REQUESTED_NOTE =
  "texting keeps working. once the calls are live, `call` shows in the number's capabilities " +
  "(`dial number list --json`) and you're emailed. nothing is charged until then: $15 once, then $15/mo more.";

export async function runNumberVoice(opts: NumberVoiceOptions): Promise<number> {
  try {
    const id = await resolveNumberId(opts.number);
    const n = await addVoiceToNumber(id);
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, number: n }));
      return 0;
    }
    const requested = Boolean(n.voiceRequestedAt);
    console.log(requested ? `voice calls requested.` : `voice calls added.`);
    console.log(`  number:   ${n.number}`);
    console.log(`  id:       ${n.id}`);
    console.log(`\n${requested ? VOICE_REQUESTED_NOTE : VOICE_ADDED_NOTE}`);
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
