import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { purchaseNumber } from "../../lib/ops/numbers.ts";
import { phoneNumberSchema } from "../schemas.ts";

const inputSchema = {
  inboundInstruction: z.string().min(1).describe("System prompt for inbound calls to this number"),
  explicitProgrammaticConsent: z
    .string()
    .min(1)
    .max(2000)
    .describe(
      "Required attestation (max 2000 chars) that the account holder consented to provisioning this number programmatically; stored on the number",
    ),
  inboundVoiceGender: z
    .enum(["male", "female"])
    .optional()
    .describe("Voice gender for inbound calls to this number; the default is female"),
  inboundLanguage: z
    .string()
    .optional()
    .describe(
      "BCP-47 language tag pinning inbound calls to this number to one language (e.g. es-ES); omitted → the language is detected from the caller's country prefix on each call (plus en-US)",
    ),
  areaCode: z
    .string()
    .optional()
    .describe(
      "Preferred US area code; omitted → any available US number. Only US numbers can be provisioned at this time. Ignored for iMessage numbers and WhatsApp lines; strict for a Local number",
    ),
  includeImessage: z
    .boolean()
    .optional()
    .describe(
      'Provision an iMessage number (provisioned asynchronously — poll List Numbers until setupStatus is "ready")',
    ),
  whatsapp: z
    .boolean()
    .optional()
    .describe(
      "WhatsApp. Alone: a WhatsApp line (SMS + WhatsApp, no calls), ready at once; sends default to SMS, so pass " +
        "channel 'whatsapp' to send WhatsApp. With includeImessage: an iMessage number with WhatsApp added. The line " +
        "is inbound-first unless the account is enabled for outbound-first lines (whatsapp.mode): an inbound-first " +
        "line can message only people who messaged it first, and anything else is refused with whatsapp_inbound_first",
    ),
  local: z
    .boolean()
    .optional()
    .describe(
      'Buy a Local number: a real US carrier number that texts US numbers from day one (type "local"), ' +
        "SMS only, $35/mo, ready at once. With areaCode it " +
        "is taken only in that area code. Can't be combined with includeImessage or whatsapp; WhatsApp can be added " +
        "to it later. With none in that area code the purchase is refused with not_found (try another area code or " +
        "leave it out); when no Local number is available at all, with local_unavailable (retrying shortly is safe). " +
        "Nothing is charged either way",
    ),
  voiceCalls: z
    .boolean()
    .optional()
    .describe(
      "Buy the number with voice calls. With local: a Local number with voice calls ($50/mo, ready at once). " +
        "With whatsapp alone: a WhatsApp line with voice calls ($165/mo). Calls reach US numbers, one at a time. " +
        "Enabled per account; refused with 400 without access. Voice calls can also be added later to a Local " +
        "number or WhatsApp line (dial number voice)",
    ),
  callingEnabled: z
    .boolean()
    .optional()
    .describe(
      "Whether calling is switched on for the new number; omitted → true. Pass false for a messaging-only line: inbound calls are never connected and place_call from it fails, with no window in which it answers a call. Changeable later with set_number_properties.",
    ),
};

export const purchaseNumberTool: ToolModule = {
  name: "purchase_number",
  config: {
    title: "Purchase Phone Number",
    description: "Purchase an additional phone number. This spends money on the account.",
    inputSchema,
    outputSchema: { number: phoneNumberSchema },
    annotations: { destructiveHint: true, openWorldHint: true },
  },
  run: async (args) =>
    jsonResult({
      number: await purchaseNumber({
        inboundInstruction: args.inboundInstruction as string,
        explicitProgrammaticConsent: args.explicitProgrammaticConsent as string,
        inboundVoiceGender: args.inboundVoiceGender as string | undefined,
        inboundLanguage: args.inboundLanguage as string | undefined,
        areaCode: args.areaCode as string | undefined,
        includeImessage: args.includeImessage as boolean | undefined,
        callingEnabled: args.callingEnabled as boolean | undefined,
        whatsapp: args.whatsapp as boolean | undefined,
        local: args.local as boolean | undefined,
        voiceCalls: args.voiceCalls as boolean | undefined,
      }),
    }),
};
