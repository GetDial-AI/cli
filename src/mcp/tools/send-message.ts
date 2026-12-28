import type { ImessageAppCard } from "../../lib/ops/messages.ts";
import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { sendMessage, MAX_MEDIA_ITEMS } from "../../lib/ops/messages.ts";
import { messageSchema } from "../schemas.ts";

/** The `imessageApp` input, shared with update_message. */
export const imessageAppInputSchema = z.object({
  url: z
    .string()
    .describe(
      "Absolute https:// (or http://) link the app opens when the card is tapped; other schemes such as data: are refused",
    ),
  appName: z
    .string()
    .optional()
    .describe("Your own iMessage app's display name (with teamId and extensionBundleId)"),
  teamId: z.string().optional().describe("Your app's 10-character Apple Team ID"),
  extensionBundleId: z
    .string()
    .optional()
    .describe("Your app's iMessage extension bundle identifier"),
  appStoreId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Your app's App Store ID, so recipients without it are offered the install"),
  live: z
    .boolean()
    .optional()
    .describe("Render the app's live UI in the bubble instead of the static layout"),
  layout: z
    .object({
      caption: z.string().optional(),
      subcaption: z.string().optional(),
      trailingCaption: z.string().optional(),
      trailingSubcaption: z.string().optional(),
      imageUrl: z.string().optional().describe("Public JPEG, at most 2 MB; needs imageTitle"),
      imageTitle: z.string().optional(),
      imageSubtitle: z.string().optional(),
      summary: z.string().optional().describe("Fallback text, also recorded as the message body"),
    })
    .optional()
    .describe("What the card shows. Required with your own app, not accepted without one"),
});

const inputSchema = {
  to: z
    .string()
    .min(7)
    .optional()
    .describe(
      "Destination phone number, E.164 (e.g. +14155550123). Provide exactly one of to or groupId",
    ),
  groupId: z
    .string()
    .min(1)
    .optional()
    .describe(
      "A group conversation to send into (see list_groups), instead of a to number. The sending line comes from the group, so no from-number is needed, and neither is channel — the group already knows which one it is on, and naming a different one is refused. A group WhatsApp has suspended is refused with 409 group_suspended. Provide exactly one of to or groupId",
    ),
  channel: z
    .enum(["sms", "imessage", "whatsapp"])
    .optional()
    .describe(
      "Which channel to send on, for a line that carries more than one. Omit to use the number's own default — a number without iMessage sends SMS, an iMessage number sends iMessage. 'sms' names the SMS rail on a number without iMessage (on a number that has both SMS and WhatsApp, WhatsApp needs 'whatsapp'). 'whatsapp' needs a line whose WhatsApp channel is ready; 'imessage' is refused on a number without an iMessage rail",
    ),
  body: z
    .string()
    .optional()
    .describe("Message body; optional when mediaUrls is given (media-only send)"),
  fromNumber: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Number to send from: a phone number id, one of your numbers in E.164, or a nickname. Exclusive with fromNumberId; omit both to use your primary number",
    ),
  fromNumberId: z
    .string()
    .optional()
    .describe("Number id to send from; defaults to your primary number"),
  mediaUrls: z
    .array(z.string().url())
    .max(MAX_MEDIA_ITEMS)
    .optional()
    .describe(
      "Publicly reachable http(s) URLs of media to attach (MMS); Dial mirrors and re-hosts them",
    ),
  forceAudioFile: z
    .boolean()
    .optional()
    .describe(
      "Send a lone audio attachment as a regular file instead of a voice message — an iMessage voice message on iMessage numbers, a WhatsApp voice note on WhatsApp numbers. No effect on standard numbers or non-audio media.",
    ),
  poll: z
    .object({
      title: z.string().min(1).max(300).describe("The question; becomes the message body"),
      options: z
        .array(z.string().min(1))
        .min(2)
        .max(10)
        .describe("2 to 10 choices in display order, unique"),
    })
    .optional()
    .describe(
      "Send a native poll instead of text (iMessage numbers only, one-to-one or into an iMessage group). " +
        "Exclusive with body, mediaUrls and forceAudioFile. Votes arrive as message.received events with " +
        "pollVote; the poll message's poll.options[].votes is the live tally (see list_messages).",
    ),
  imessageApp: imessageAppInputSchema
    .optional()
    .describe(
      "Send an iMessage app card instead of text (iMessage numbers only, one-to-one or into an iMessage group). " +
        "Name your own iMessage app with appName + teamId + extensionBundleId and a layout, or give only url to open " +
        "the page in a ready-made iMessage app. Exclusive with body, mediaUrls, forceAudioFile and poll.",
    ),
};

export const sendMessageTool: ToolModule = {
  name: "send_message",
  config: {
    title: "Send message",
    description:
      "Send a message from one of your Dial numbers — to a phone number, or into a group conversation — " +
      "optionally with media attachments (MMS). On an iMessage number, a single audio attachment is " +
      "delivered as a voice message unless forceAudioFile is true. " +
      "Address it with exactly one of to or groupId. A WhatsApp send — one-to-one or into a group — " +
      "carries at most one attachment, and a body may accompany it only for an image or video; an " +
      "iMessage group takes media like any other iMessage conversation.",
    inputSchema,
    outputSchema: { message: messageSchema },
    annotations: { openWorldHint: true },
  },
  run: async (args) =>
    jsonResult({
      message: await sendMessage({
        to: args.to as string | undefined,
        groupId: args.groupId as string | undefined,
        channel: args.channel as "sms" | "imessage" | "whatsapp" | undefined,
        body: args.body as string | undefined,
        fromNumber: args.fromNumber as string | undefined,
        fromNumberId: args.fromNumberId as string | undefined,
        media: args.mediaUrls as string[] | undefined,
        forceAudioFile: args.forceAudioFile as boolean | undefined,
        poll: args.poll as { title: string; options: string[] } | undefined,
        imessageApp: args.imessageApp as ImessageAppCard | undefined,
      }),
    }),
};
