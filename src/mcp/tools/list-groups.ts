import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { listGroups } from "../../lib/ops/groups.ts";
import { groupSchema } from "../schemas.ts";

export const listGroupsTool: ToolModule = {
  name: "list_groups",
  config: {
    title: "List Groups",
    description:
      "List the group conversations your lines are in. A group is a conversation that isn't a phone " +
      "number, so it has an id of its own: pass it as groupId to send_message, or to list_messages to " +
      "read that conversation. Groups exist on WhatsApp lines and iMessage numbers. " +
      "A group's name can be null when it isn't available. " +
      "`suspended` is true when WhatsApp has suspended the group: every change and message to it is " +
      "refused with 409 group_suspended until it is lifted. " +
      "Pass `numberId` to list only the groups that number is in. " +
      "There is no join event: list again to see a group your line was just added to.",
    inputSchema: {
      numberId: z.string().optional().describe("Only the groups this phone number id is in"),
    },
    outputSchema: { groups: z.array(groupSchema) },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  run: async (args) =>
    jsonResult({ groups: await listGroups({ numberId: args.numberId as string | undefined }) }),
};
