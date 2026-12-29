import { addVoiceToNumber, resolveNumberId } from "../../lib/ops/numbers.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type NumberVoiceOptions = {
  /** Number ref: id, owned E.164, or nickname. */
  number: string;
  json: boolean;
};

/** What happens next: the calls arrive within a business day, and the account is emailed. */
export const VOICE_NEXT_STEP =
  "adding voice calls can take up to 1 business day; texting keeps working meanwhile. " +
  "you'll be emailed when they're live, and `call` then shows in the number's capabilities " +
  "(`dial number list --json`). nothing is charged until then: $15 once, then $15/mo more.";

export async function runNumberVoice(opts: NumberVoiceOptions): Promise<number> {
  try {
    const id = await resolveNumberId(opts.number);
    const n = await addVoiceToNumber(id);
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, number: n }));
      return 0;
    }
    console.log(`voice calls requested.`);
    console.log(`  number:   ${n.number}`);
    console.log(`  id:       ${n.id}`);
    console.log(`\n${VOICE_NEXT_STEP}`);
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
