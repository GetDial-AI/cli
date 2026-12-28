import { apiDelete, apiGet, apiPost } from "../api.ts";
import { maybeAuth, resolveFromSelector } from "./auth.ts";
import { DialError, groupSuspendedOr } from "./errors.ts";

export type GroupRow = {
  /** The group's Dial id — pass it as `--group` when sending or listing. */
  id: string;
  /** The channel the group is on — the same value its messages carry. Never changes. */
  channel: "whatsapp" | "imessage";
  /**
   * The group's current name, or null when it isn't available.
   */
  name: string | null;
  /**
   * The group's description, or null when it has none, no line could report it in time,
   * or it is an iMessage group.
   */
  description?: string | null;
  /**
   * URL of the group's photo, or null when it has none, it wasn't ready in time, or it is
   * an iMessage group.
   */
  avatarUrl?: string | null;
  /**
   * True when WhatsApp has suspended the group: changes and messages to it are refused with
   * `group_suspended`. Always false on iMessage groups. Absent from a server before this field.
   */
  suspended?: boolean;
  /** When Dial first learned of the group — a join, or its first message. */
  createdAt: string;
};

/**
 * The group conversations the account's lines are in.
 *
 * Shared by `dial group list` and the local MCP `list_groups` tool, so both speak to
 * the API through one place and inherit the saved key the same way.
 *
 * `numberId` narrows the list to the groups one of the account's own lines is in. An id not
 * on the account answers with an empty list, not an error.
 */
export async function listGroups(opts: { numberId?: string } = {}): Promise<GroupRow[]> {
  const auth = maybeAuth();
  const params = new URLSearchParams();
  if (opts.numberId) params.set("numberId", opts.numberId);
  const qs = params.toString();
  const res = await apiGet<{ groups: GroupRow[] }>(
    qs ? `/api/v1/groups?${qs}` : "/api/v1/groups",
    auth?.apiKey,
  );
  if (!res.ok) throw new DialError("list_failed", res.error, res.status);
  return res.data.groups ?? [];
}

/** One member of a WhatsApp group, your own numbers included. */
export type GroupParticipant = {
  /** The member's number, E.164 — null when the line has no number for them. */
  number: string | null;
  /** The WhatsApp username the member set, or null. Absent from a server before this field. */
  username?: string | null;
  /** The name the member set for themselves on WhatsApp, or null. */
  name: string | null;
  /** URL of the member's photo, or null when they have none or it wasn't ready in time. */
  avatarUrl: string | null;
  /**
   * The member's role in the group (the creator is an admin too), or null when not known yet.
   * Absent from a server before this field.
   */
  role?: "creator" | "admin" | "member" | null;
};

/**
 * Who is in a WhatsApp group. GET /api/v1/groups/<id>/participants.
 *
 * Shared by `dial group participants` and the local MCP `list_group_participants` tool.
 * A 503 (`whatsapp_unavailable`) means the list wasn't available in time and is worth retrying. A 409
 * (`no_line_in_group`) means none of the account's lines is in the group anymore, which no retry
 * changes. A 404 is a group not on the account; a 400 is an iMessage group, which has no
 * participant list.
 */
export async function listGroupParticipants(groupId: string): Promise<GroupParticipant[]> {
  const auth = maybeAuth();
  const res = await apiGet<{ participants: GroupParticipant[] }>(
    `/api/v1/groups/${encodeURIComponent(groupId)}/participants`,
    auth?.apiKey,
  );
  if (!res.ok) {
    // The server's message already says what to do ("Try again." on a 503), so it is
    // passed through as is; only the machine code is mapped here.
    const code =
      res.status === 404
        ? "not_found"
        : res.status === 400
          ? "bad_request"
          : res.status === 409
            ? "no_line_in_group"
            : res.status === 503
              ? "whatsapp_unavailable"
              : "list_failed";
    throw new DialError(code, res.error, res.status);
  }
  return res.data.participants ?? [];
}

/** Why a participant asked for at group creation, or in an add, is not in the group. */
export type GroupNotAddedReason = "privacy_restricted" | "already_member" | "not_added";

export type GroupNotAdded = {
  /** The participant, E.164 — null only when the line could not name them. */
  number: string | null;
  /**
   * `privacy_restricted`: their privacy settings only let contacts add them to groups.
   * `already_member`: they are in the group already (adding only).
   * `not_added`: anything else. Treat an unrecognized value like `not_added`.
   */
  reason: GroupNotAddedReason;
};

export type CreatedGroup = {
  /** The new group, already recorded — its id works with send_message at once. */
  group: GroupRow;
  /** Participants who are not in the group. Empty when everyone was added. */
  notAdded: GroupNotAdded[];
};

/**
 * Create a WhatsApp group from one of the account's lines, which becomes its admin.
 *
 * Shared by `dial group create` and the local MCP `create_group` tool. The from-number
 * defaults to the saved one exactly as a message send does: unlike a group send, a
 * create has no group to name its line, so the onboarding default is the right fill.
 */
export async function createGroup(opts: {
  /** The channel to create the group on. Only "whatsapp" today; omitted, the API defaults to it. */
  channel?: string;
  /** Flexible ref: number id, owned E.164, or nickname. Exclusive with fromNumberId. */
  fromNumber?: string;
  fromNumberId?: string;
  name: string;
  participants: string[];
}): Promise<CreatedGroup> {
  const auth = maybeAuth();
  const from = resolveFromSelector(auth, opts);
  const res = await apiPost<CreatedGroup>(
    "/api/v1/groups",
    {
      ...(opts.channel !== undefined ? { channel: opts.channel } : {}),
      ...from,
      name: opts.name,
      participants: opts.participants,
    },
    auth?.apiKey,
  );
  if (!res.ok) throw new DialError("create_failed", res.error, res.status);
  return { group: res.data.group, notAdded: res.data.notAdded ?? [] };
}

export type AddedParticipants = {
  /** The numbers now in the group, E.164. */
  added: string[];
  /** Participants who are not in the group, each with a reason. Empty when everyone was added. */
  notAdded: GroupNotAdded[];
};

/**
 * Add people to a WhatsApp group one of the account's lines is in.
 * POST /api/v1/groups/<id>/participants.
 *
 * Shared by `dial group add` and the local MCP `add_group_participants` tool. Unlike a
 * create, the from-number does NOT default to the saved one: the group already has lines in
 * it, and with neither given the server picks one of them. Only an explicitly named line is
 * forwarded.
 *
 * Safe to retry: someone already in the group comes back as `already_member`. A 403
 * (`group_admin_only`) means only admins may add members and none of the account's lines in
 * the group is one; nothing was sent, and no retry changes it. A 409 (`no_line_in_group`)
 * means none of the account's lines is in the group anymore, and a 409 (`group_suspended`) that
 * WhatsApp has suspended the group. A 429 and a 503
 * (`whatsapp_unavailable`) are worth retrying later.
 */
export async function addGroupParticipants(
  groupId: string,
  opts: {
    participants: string[];
    /** Flexible ref: number id, owned E.164, or nickname. Exclusive with fromNumberId. */
    fromNumber?: string;
    fromNumberId?: string;
  },
): Promise<AddedParticipants> {
  const auth = maybeAuth();
  const explicitFrom = opts.fromNumber !== undefined || opts.fromNumberId !== undefined;
  const from = explicitFrom ? resolveFromSelector(auth, opts) : {};
  const res = await apiPost<AddedParticipants>(
    `/api/v1/groups/${encodeURIComponent(groupId)}/participants`,
    { participants: opts.participants, ...from },
    auth?.apiKey,
  );
  if (!res.ok) {
    // The server's message already says what to do, so it is passed through as is; only
    // the machine code is mapped here. A 403 keeps the server's own code: group_admin_only,
    // or a line-level refusal such as whatsapp_inbound_first.
    const serverCode = (res.body as { code?: unknown } | undefined)?.code;
    const code =
      res.status === 404
        ? "not_found"
        : res.status === 400
          ? "bad_request"
          : res.status === 403
            ? typeof serverCode === "string"
              ? serverCode
              : "add_failed"
            : res.status === 409
              ? groupSuspendedOr(res.body, "no_line_in_group")
              : res.status === 429
                ? "rate_limited"
                : res.status === 503
                  ? "whatsapp_unavailable"
                  : "add_failed";
    throw new DialError(code, res.error, res.status);
  }
  return { added: res.data.added ?? [], notAdded: res.data.notAdded ?? [] };
}

/** Someone whose admin role did not change. `number` is null when the line could not name them. */
export type GroupAdminNotChanged = {
  number: string | null;
  /** `not_member`, `not_promoted` or `not_demoted`; treat an unrecognized one like the last two. */
  reason: string;
};

export type PromotedAdmins = { promoted: string[]; notPromoted: GroupAdminNotChanged[] };
export type DemotedAdmins = { demoted: string[]; notDemoted: GroupAdminNotChanged[] };

type GroupAdminsOpts = {
  participants: string[];
  /** Flexible ref: number id, owned E.164, or nickname. Exclusive with fromNumberId. */
  fromNumber?: string;
  fromNumberId?: string;
};

async function changeGroupMembers<T>(
  method: "POST" | "DELETE",
  groupId: string,
  resource: "admins" | "participants",
  opts: GroupAdminsOpts,
  failCode: string,
): Promise<T> {
  const auth = maybeAuth();
  const explicitFrom = opts.fromNumber !== undefined || opts.fromNumberId !== undefined;
  const from = explicitFrom ? resolveFromSelector(auth, opts) : {};
  const path = `/api/v1/groups/${encodeURIComponent(groupId)}/${resource}`;
  const body = { participants: opts.participants, ...from };
  const res =
    method === "POST"
      ? await apiPost<T>(path, body, auth?.apiKey)
      : await apiDelete<T>(path, body, auth?.apiKey);
  if (!res.ok) {
    // As for an add: the server's message is passed through, only the code is mapped. A 403
    // keeps the server's own code (group_admin_required).
    const serverCode = (res.body as { code?: unknown } | undefined)?.code;
    const code =
      res.status === 404
        ? "not_found"
        : res.status === 400
          ? "bad_request"
          : res.status === 403
            ? typeof serverCode === "string"
              ? serverCode
              : failCode
            : res.status === 409
              ? groupSuspendedOr(res.body, "no_line_in_group")
              : res.status === 429
                ? "rate_limited"
                : res.status === 503
                  ? "whatsapp_unavailable"
                  : failCode;
    throw new DialError(code, res.error, res.status);
  }
  return res.data;
}

/**
 * Make members of a WhatsApp group admins, from one of the account's lines in it that is an admin.
 * POST /api/v1/groups/{id}/admins. Safe to retry: promoting an admin changes nothing.
 */
export async function promoteGroupParticipants(
  groupId: string,
  opts: GroupAdminsOpts,
): Promise<PromotedAdmins> {
  const data = await changeGroupMembers<Partial<PromotedAdmins>>(
    "POST",
    groupId,
    "admins",
    opts,
    "admin_change_failed",
  );
  return { promoted: data.promoted ?? [], notPromoted: data.notPromoted ?? [] };
}

/**
 * Make admins of a WhatsApp group members again; they stay in the group. DELETE
 * /api/v1/groups/{id}/admins. Safe to retry: demoting a member changes nothing.
 */
export async function demoteGroupParticipants(
  groupId: string,
  opts: GroupAdminsOpts,
): Promise<DemotedAdmins> {
  const data = await changeGroupMembers<Partial<DemotedAdmins>>(
    "DELETE",
    groupId,
    "admins",
    opts,
    "admin_change_failed",
  );
  return { demoted: data.demoted ?? [], notDemoted: data.notDemoted ?? [] };
}

/** Someone not removed from a group. `number` is null when the line could not name them. */
export type GroupNotRemoved = {
  number: string | null;
  /**
   * `not_member`: they are not in the group. `not_removed`: anything else — the group's creator,
   * your own number, or WhatsApp declining. Treat an unrecognized value like `not_removed`.
   */
  reason: string;
};

export type RemovedParticipants = { removed: string[]; notRemoved: GroupNotRemoved[] };

/**
 * Remove people from a WhatsApp group, from one of the account's lines in it that is an admin.
 * DELETE /api/v1/groups/{id}/participants.
 *
 * Shared by `dial group remove` and the local MCP `remove_group_participants` tool. Safe to
 * retry: removing someone already out changes nothing. A 403 (`group_admin_required`) means none
 * of the account's lines in the group is an admin; nothing was sent, and no retry changes it. A
 * 409 (`no_line_in_group`) means none of the account's lines is in the group anymore, and a 409
 * (`group_suspended`) that WhatsApp has suspended the group. A 429 and a 503
 * (`whatsapp_unavailable`) are worth retrying later.
 */
export async function removeGroupParticipants(
  groupId: string,
  opts: GroupAdminsOpts,
): Promise<RemovedParticipants> {
  const data = await changeGroupMembers<Partial<RemovedParticipants>>(
    "DELETE",
    groupId,
    "participants",
    opts,
    "remove_failed",
  );
  return { removed: data.removed ?? [], notRemoved: data.notRemoved ?? [] };
}
