import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { removeGroupParticipants } from "../../lib/ops/groups.ts";
import { groupNotRemovedSchema } from "../schemas.ts";

export const removeGroupParticipantsTool: ToolModule = {
  name: "remove_group_participants",
  config: {
    title: "Remove Group Participants",
    description:
      "Remove people from a WhatsApp group. One of your numbers in the group must be an admin; when " +
      "none is, it is refused (403 group_admin_required) and nothing is sent to WhatsApp. Returns " +
      "`removed` (the numbers no longer in the group) and `notRemoved`, each with a reason: not_member " +
      "(they are not in the group) or not_removed (the group's creator, your own number, or WhatsApp " +
      "declining). Each number may make 5 remove requests per hour, and group changes from one number " +
      "must be 30 seconds apart; past either, it is refused with 429 and nothing is sent. Safe to retry: " +
      "removing someone already out changes nothing. Only WhatsApp groups; an iMessage group is refused." +
      " A group WhatsApp has suspended (`suspended` in list_groups) is refused with 409 group_suspended and nothing is sent.",
    inputSchema: {
      groupId: z.string().min(1).describe("The group's id, from list_groups"),
      participants: z
        .array(z.string().min(7))
        .min(1)
        .max(256)
        .describe(
          "Phone numbers of the people to remove, in E.164 form such as +14155550123. Duplicates are dropped",
        ),
      fromNumber: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Which of your numbers in the group removes them: its id, its E.164 number or its nickname, as list_numbers shows them. It must be an admin of the group. Use instead of fromNumberId, not with it; omit both to use one of your numbers in the group",
        ),
      fromNumberId: z
        .string()
        .optional()
        .describe(
          "Id of the number that removes them (the id field from list_numbers). Exclusive with fromNumber",
        ),
    },
    outputSchema: {
      removed: z.array(z.string()).describe("The numbers no longer in the group, E.164"),
      notRemoved: z
        .array(groupNotRemovedSchema)
        .describe("The people who were not removed, each with a reason"),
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
      await removeGroupParticipants(args.groupId as string, {
        participants: args.participants as string[],
        fromNumber: args.fromNumber as string | undefined,
        fromNumberId: args.fromNumberId as string | undefined,
      }),
    ),
};
