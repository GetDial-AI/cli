import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { demoteGroupParticipants } from "../../lib/ops/groups.ts";
import { groupAdminNotChangedSchema } from "../schemas.ts";

export const demoteGroupParticipantsTool: ToolModule = {
  name: "demote_group_participants",
  config: {
    title: "Demote Group Participants",
    description:
      "Remove admins of a WhatsApp group as admins; they stay in the group as members. One of your " +
      "numbers in the group must be an admin; when none is, it is refused (403 group_admin_required) " +
      "and nothing is sent to WhatsApp. Returns `demoted` (the numbers that are members now) and " +
      "`notDemoted`, each with a reason: not_member (they are not in the group) or not_demoted. Safe " +
      "to retry: demoting a member changes nothing. Only WhatsApp groups; an iMessage group is refused." +
      " A group WhatsApp has suspended (`suspended` in list_groups) is refused with 409 group_suspended and nothing is sent.",
    inputSchema: {
      groupId: z.string().min(1).describe("The group's id, from list_groups"),
      participants: z
        .array(z.string().min(7))
        .min(1)
        .max(256)
        .describe(
          "Phone numbers of the admins to make members again, in E.164 form such as +14155550123. Duplicates are dropped",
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
      demoted: z.array(z.string()).describe("The numbers that are no longer admins, E.164"),
      notDemoted: z
        .array(groupAdminNotChangedSchema)
        .describe("The people who are still admins or not in the group, each with a reason"),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  run: async (args) =>
    jsonResult(
      await demoteGroupParticipants(args.groupId as string, {
        participants: args.participants as string[],
        fromNumber: args.fromNumber as string | undefined,
        fromNumberId: args.fromNumberId as string | undefined,
      }),
    ),
};
