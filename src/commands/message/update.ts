import { updateMessage } from "../../lib/ops/messages.ts";
import { isDialError } from "../../lib/ops/errors.ts";
import { printDialError } from "../../lib/cli-error.ts";
import { buildCard, type MessageSendOptions } from "./send.ts";

export type MessageUpdateOptions = Pick<
  MessageSendOptions,
  | "appUrl"
  | "appName"
  | "appTeamId"
  | "appExtensionId"
  | "appStoreId"
  | "appLive"
  | "appCaption"
  | "appSubcaption"
  | "appImageUrl"
  | "appImageTitle"
  | "appSummary"
  | "json"
> & { messageId: string };

/** `dial message update <id>` — update an iMessage app card you sent, in place. */
export async function runMessageUpdate(opts: MessageUpdateOptions): Promise<number> {
  if (opts.appUrl === undefined) {
    console.error(
      "error: --app-url is required: give the card's full new content (the same --app-* flags as `dial message`).",
    );
    return 2;
  }
  const card = buildCard({ ...opts, json: opts.json });
  if (typeof card === "string" || card === undefined) {
    console.error(`error: ${card ?? "--app-url is required."}`);
    return 2;
  }
  try {
    const m = await updateMessage({ messageId: opts.messageId, imessageApp: card });
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, message: m }));
    } else {
      console.log(`updated.`);
      console.log(`  id:       ${m.id}`);
      console.log(`  card:     ${m.imessageApp?.url ?? card.url}`);
      console.log(`  body:     ${m.body}`);
    }
    return 0;
  } catch (e) {
    if (isDialError(e)) return printDialError(opts.json, e);
    throw e;
  }
}
