import { z } from "zod";
import type { ToolModule } from "../tool.ts";
import { jsonResult } from "../result.ts";
import { listLocations } from "../../lib/ops/locations.ts";
import { locationSchema } from "../schemas.ts";

const inputSchema = {
  fromNumber: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The number they share with: a phone number id, one of your numbers in E.164, or a nickname. Defaults to your default number",
    ),
};

export const listLocationsTool: ToolModule = {
  name: "list_locations",
  config: {
    title: "List Locations",
    description:
      "List every contact currently sharing their location with an iMessage number, each with " +
      "their current fix. Empty when nobody shares. Read live on every call (Dial stores no copy).",
    inputSchema,
    outputSchema: { locations: z.array(locationSchema) },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  run: async (args) =>
    jsonResult({
      locations: await listLocations({ fromNumber: args.fromNumber as string | undefined }),
    }),
};
