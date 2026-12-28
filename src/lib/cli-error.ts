import type { DialError } from "./ops/errors.ts";

// Codes that map to exit 1 (caller/precondition problems); everything else is 2
// (operation failure). Matches the exit codes the commands used before the ops refactor.
const EXIT_1_CODES = new Set([
  "not_signed_in",
  "no_from_number",
  "number_not_found",
  "not_found",
  "no_pending_signup",
  "bad_request",
  // None of the account's lines is in the group anymore: no retry changes it.
  "no_line_in_group",
  // Only admins may add members to the group, and none of the account's lines in it is one.
  // Nothing was sent; no retry changes it.
  "group_admin_only",
  // Only group admins may change who is an admin or remove members, and none of the account's
  // lines in it is one.
  // Nothing was sent; no retry changes it.
  "group_admin_required",
  // WhatsApp has suspended the group: changes and messages to it are refused. Nothing was sent;
  // no retry changes it while it stays suspended.
  "group_suspended",
]);

/**
 * Print a DialError the way the generic REST commands always have — `--json` emits
 * `{ok:false, code, message, status?}`, human mode prints the message to stderr — and
 * return the matching exit code. Commands with bespoke error JSON (signup, onboard,
 * wait-for) handle their own printing instead.
 */
export function printDialError(json: boolean, e: DialError): number {
  if (json) {
    console.log(
      JSON.stringify({
        ok: false,
        code: e.code,
        message: e.message,
        ...(e.status ? { status: e.status } : {}),
        // A number update whose every display profile failed lists each channel's outcome.
        ...(e.data?.profileResults ? { profileResults: e.data.profileResults } : {}),
      }),
    );
  } else {
    console.error(e.message);
  }
  return EXIT_1_CODES.has(e.code) ? 1 : 2;
}
