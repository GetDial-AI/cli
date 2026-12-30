import { purchaseNumber } from "../../lib/ops/numbers.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";

export type NumberPurchaseOptions = {
  inboundInstruction: string;
  explicitProgrammaticConsent: string;
  inboundVoiceGender?: string;
  inboundLanguage?: string;
  areaCode?: string;
  includeImessage?: boolean;
  /**
   * WhatsApp. Alone it buys a WhatsApp line (SMS + WhatsApp, no calls); with includeImessage it
   * buys an iMessage number with WhatsApp added.
   */
  whatsapp?: boolean;
  /** A Local number: a real US carrier number that texts US numbers from day one, SMS only. */
  local?: boolean;
  /** Whether calling is switched on for the new number; undefined → on. */
  callingEnabled?: boolean;
  /** Voice calls on a Local number or WhatsApp line. */
  voiceCalls?: boolean;
  json: boolean;
};

export async function runNumberPurchase(opts: NumberPurchaseOptions): Promise<number> {
  try {
    const n = await purchaseNumber({
      inboundInstruction: opts.inboundInstruction,
      explicitProgrammaticConsent: opts.explicitProgrammaticConsent,
      inboundVoiceGender: opts.inboundVoiceGender,
      inboundLanguage: opts.inboundLanguage,
      areaCode: opts.areaCode,
      includeImessage: opts.includeImessage,
      callingEnabled: opts.callingEnabled,
      whatsapp: opts.whatsapp,
      local: opts.local,
      voiceCalls: opts.voiceCalls,
    });
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, number: n }));
    } else {
      console.log(`purchased.`);
      console.log(`  number:   ${n.number}`);
      console.log(`  id:       ${n.id}`);
      console.log(`  country:  ${n.country}`);
      // Only worth a line when it isn't the default — a messaging-only line is
      // a surprising thing to discover later.
      if (n.callingEnabled === false) console.log(`  calling:  off (messaging only)`);
      // A Local number is ready at once; say what it is, since its kind decides what can be added.
      if (opts.local && opts.voiceCalls) {
        console.log(`  type:     Local number with voice calls — texts US numbers from day one.`);
      } else if (opts.local) {
        console.log(`  type:     Local number — texts US numbers from day one; SMS only.`);
      }
      // iMessage numbers provision asynchronously: the number is returned right
      // away in setupStatus "provisioning". Tell the user to poll before using it.
      if (opts.includeImessage) {
        console.log(
          `  status:   ${n.setupStatus ?? "provisioning"} — run \`dial number list\` until it's "ready" before sending or calling from it.`,
        );
      }
      // Shown whenever the number has a WhatsApp track: bought with WhatsApp, it arrives ready.
      if (n.whatsapp) {
        console.log(`  whatsapp: ${n.whatsapp.status}`);
        // Inbound-first lines can only answer people who wrote first; worth saying at purchase,
        // before a cold send is refused with 403 whatsapp_inbound_first.
        if (n.whatsapp.mode === "inbound_first") {
          console.log(
            `  mode:     inbound-first — it can message only people who have messaged it first.`,
          );
        } else if (n.whatsapp.mode === "outbound_first") {
          console.log(`  mode:     outbound-first — it can start conversations with anyone.`);
        }
      }
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
