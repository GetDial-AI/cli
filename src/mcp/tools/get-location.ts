import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { getLocation } from "../../lib/ops/locations.ts";
import { locationSchema } from "../schemas.ts";

const inputSchema = {
  address: z.string().min(1).describe("The contact's phone in E.164 (e.g. +14155550123) or email"),
  fromNumber: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The number they share with: a phone number id, one of your numbers in E.164, or a nickname. Defaults to your default number",
    ),
};

export const getLocationTool: ToolModule = {
  name: "get_location",
  config: {
    title: "Get Location",
    description:
      "Read one contact's current shared location on an iMessage number. Read live on every " +
      "call (Dial stores no copy). Fails with 404 when that contact is not sharing with this " +
      "number - ask first with request_location. Coordinates can be null while `locating` is true.",
    inputSchema,
    outputSchema: locationSchema.shape,
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  run: async (args) =>
    jsonResult(
      await getLocation({
        address: args.address as string,
        fromNumber: args.fromNumber as string | undefined,
      }),
    ),
};
