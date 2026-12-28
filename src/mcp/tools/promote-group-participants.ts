import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { promoteGroupParticipants } from "../../lib/ops/groups.ts";
import { groupAdminNotChangedSchema } from "../schemas.ts";

export const promoteGroupParticipantsTool: ToolModule = {
  name: "promote_group_participants",
  config: {
    title: "Promote Group Participants",
    description:
      "Make members of a WhatsApp group admins. One of your numbers in the group must already be an " +
      "admin; when none is, it is refused (403 group_admin_required) and nothing is sent to WhatsApp. " +
      "Returns `promoted` (the numbers that are admins now) and `notPromoted`, each with a reason: " +
      "not_member (they are not in the group) or not_promoted. Safe to retry: promoting an admin " +
      "changes nothing. Only WhatsApp groups; an iMessage group is refused." +
      " A group WhatsApp has suspended (`suspended` in list_groups) is refused with 409 group_suspended and nothing is sent.",
    inputSchema: {
      groupId: z.string().min(1).describe("The group's id, from list_groups"),
      participants: z
        .array(z.string().min(7))
        .min(1)
        .max(256)
        .describe(
          "Phone numbers of the members to make admins, in E.164 form such as +14155550123. Duplicates are dropped",
        ),
      fromNumber: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Which of your numbers in the group makes the change: its id, its E.164 number or its nickname, as list_numbers shows them. It must be an admin of the group. Use instead of fromNumberId, not with it; omit both to use one of your numbers in the group",
        ),
      fromNumberId: z
        .string()
        .optional()
        .describe(
          "Id of the number that makes the change (the id field from list_numbers). Exclusive with fromNumber",
        ),
    },
    outputSchema: {
      promoted: z.array(z.string()).describe("The numbers that are admins now, E.164"),
      notPromoted: z
        .array(groupAdminNotChangedSchema)
        .describe("The members who are not admins now, each with a reason"),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  run: async (args) =>
    jsonResult(
      await promoteGroupParticipants(args.groupId as string, {
        participants: args.participants as string[],
        fromNumber: args.fromNumber as string | undefined,
        fromNumberId: args.fromNumberId as string | undefined,
      }),
    ),
};
