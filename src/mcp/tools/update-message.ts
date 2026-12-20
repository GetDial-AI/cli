import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { updateMessage, type ImessageAppCard } from "../../lib/ops/messages.ts";
import { messageSchema } from "../schemas.ts";
import { imessageAppInputSchema } from "./send-message.ts";

const inputSchema = {
  messageId: z
    .string()
    .describe("Id of the iMessage app card message you sent (from send_message or list_messages)"),
  imessageApp: imessageAppInputSchema.describe(
    "The card's new content, with the same fields as on send_message. It must keep the card's app: the same " +
      "appName + teamId + extensionBundleId, or none of them for a card with no app of your own.",
  ),
};

export const updateMessageTool: ToolModule = {
  name: "update_message",
  config: {
    title: "Update an iMessage app card",
    description:
      "Change an iMessage app card you sent, in place: the recipient's existing bubble shows the new link, layout or " +
      "live setting, and no new message is sent. Only iMessage app cards can be updated; any other message is refused. " +
      "Not billed. Returns the message with its new imessageApp and body.",
    inputSchema,
    outputSchema: { message: messageSchema },
    annotations: { openWorldHint: true },
  },
  run: async (args) =>
    jsonResult({
      message: await updateMessage({
        messageId: args.messageId as string,
        imessageApp: args.imessageApp as ImessageAppCard,
      }),
    }),
};
