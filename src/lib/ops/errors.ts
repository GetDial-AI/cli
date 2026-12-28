/**
 * Typed error thrown by ops. Carries a stable machine `code` (reused from the
 * existing CLI command error codes), a human message, and an optional HTTP status.
 * Commands map it to their `--json`/exit-code output; MCP tools map it to an error
 * tool result. Mirrors the server-side `ServiceError`.
 */
export class DialError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number,
    /** Extra structured context for commands with bespoke error output (e.g. signup's pending_exists). */
    public readonly data?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DialError";
  }
}

/**
 * `group_suspended` when the server refused because WhatsApp has suspended the group, else
 * `fallback`. The server's own message is passed through either way.
 */
export function groupSuspendedOr(body: unknown, fallback: string): string {
  return (body as { code?: unknown } | undefined)?.code === "group_suspended"
    ? "group_suspended"
    : fallback;
}

export function isDialError(e: unknown): e is DialError {
  return e instanceof DialError;
}
