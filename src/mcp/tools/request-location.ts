import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { requestLocation } from "../../lib/ops/locations.ts";

const inputSchema = {
  toNumber: z
    .string()
    .min(7)
    .optional()
    .describe(
      "The person to ask, one-to-one, E.164 (e.g. +14155550123). Exactly one of toNumber / groupId",
    ),
  groupId: z
    .string()
    .min(1)
    .optional()
    .describe(
      "An iMessage group on this account (see list_groups). Exactly one of toNumber / groupId; needs address",
    ),
  address: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The group member to ask (E.164 or email). Required with groupId; with toNumber it is optional and must equal toNumber",
    ),
  fromNumber: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Number to ask from: a phone number id, one of your numbers in E.164, or a nickname. " +
        "Omitted: your default number for toNumber, or the group's own line for groupId",
    ),
};

export const requestLocationTool: ToolModule = {
  name: "request_location",
  config: {
    title: "Request Location",
    description:
      "Ask a contact to share their location from an iMessage number. The contact gets a Find My " +
      "request card in the iMessage conversation and must accept it before get_location can read " +
      "anything. Billed as one outbound iMessage. There is no event when they accept: poll " +
      "get_location (404 until they share). Location is sensitive - ask only with consent and a clear reason.",
    inputSchema,
    outputSchema: {
      status: z.literal("requested"),
      fromNumberId: z.string().describe("The number the request was sent from"),
      address: z.string().describe("Who was asked - pass to get_location"),
      groupId: z.string().nullable().describe("The group it was asked in, or null for one-to-one"),
    },
    annotations: { openWorldHint: true },
  },
  run: async (args) =>
    jsonResult(
      await requestLocation({
        toNumber: args.toNumber as string | undefined,
        groupId: args.groupId as string | undefined,
        address: args.address as string | undefined,
        fromNumber: args.fromNumber as string | undefined,
      }),
    ),
};
