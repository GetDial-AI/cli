import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { listGroupParticipants } from "../../lib/ops/groups.ts";
import { groupParticipantSchema } from "../schemas.ts";

export const listGroupParticipantsTool: ToolModule = {
  name: "list_group_participants",
  config: {
    title: "List Group Participants",
    description:
      "List who is in a WhatsApp group: each member's number, their WhatsApp username, the name they " +
      "set on WhatsApp, their photo URL, and their role (creator, admin or member). Your own numbers " +
      "in the group are listed too. It fails when the list isn't available in " +
      "time — try again. It is refused, with no retry, " +
      "when none of your lines is in the group anymore. A member's number can be null " +
      "when the line has no number for them, and a photo is null when they have none or it wasn't " +
      "ready in time. Only WhatsApp groups have this; an iMessage group is refused.",
    inputSchema: {
      groupId: z.string().min(1).describe("The group's id, from list_groups"),
    },
    outputSchema: {
      participants: z
        .array(groupParticipantSchema)
        .describe("The group's members, your own numbers included"),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  run: async (args) =>
    jsonResult({ participants: await listGroupParticipants(args.groupId as string) }),
};
