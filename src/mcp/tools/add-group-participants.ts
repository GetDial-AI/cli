import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { addGroupParticipants } from "../../lib/ops/groups.ts";
import { groupNotAddedSchema } from "../schemas.ts";

export const addGroupParticipantsTool: ToolModule = {
  name: "add_group_participants",
  config: {
    title: "Add Group Participants",
    description:
      "Add people to a WhatsApp group one of your numbers is in. When the group lets only admins add " +
      "members and none of your numbers in it is an admin, it is refused (403 group_admin_only) and " +
      "nothing is sent to WhatsApp. Returns `added` (the numbers now in the group) and `notAdded`, " +
      "each with a reason: privacy_restricted (their privacy settings only let contacts add them), " +
      "already_member, or not_added. Safe to retry: someone already in the group comes back as " +
      "already_member. Only WhatsApp groups; an iMessage group is refused." +
      " A group WhatsApp has suspended (`suspended` in list_groups) is refused with 409 group_suspended and nothing is sent.",
    inputSchema: {
      groupId: z.string().min(1).describe("The group's id, from list_groups"),
      participants: z
        .array(z.string().min(7))
        .min(1)
        .max(256)
        .describe(
          "Phone numbers of the people to add, in E.164 form such as +14155550123. Duplicates are dropped",
        ),
      fromNumber: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Which of your numbers in the group adds them: its id, its E.164 number or its nickname, as list_numbers shows them. Use instead of fromNumberId, not with it; omit both to use one of your numbers that is in the group",
        ),
      fromNumberId: z
        .string()
        .optional()
        .describe(
          "Id of the number that adds them (the id field from list_numbers). Exclusive with fromNumber",
        ),
    },
    outputSchema: {
      added: z.array(z.string()).describe("The numbers now in the group, E.164"),
      notAdded: z.array(groupNotAddedSchema),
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
      await addGroupParticipants(args.groupId as string, {
        participants: args.participants as string[],
        fromNumber: args.fromNumber as string | undefined,
        fromNumberId: args.fromNumberId as string | undefined,
      }),
    ),
};
