---
name: dial-whatsapp
description: Send and receive WhatsApp messages from a real phone number with the Dial CLI (getdial.ai), set up a WhatsApp line, create WhatsApp groups, and handle line status. Use when the user asks an agent to WhatsApp someone, get a number with WhatsApp, add WhatsApp to a number, or reply in a WhatsApp chat. Dial gives AI agents real phone numbers for SMS, iMessage, WhatsApp, AI voice calls, and inbound events.
---

# WhatsApp with Dial

Real phone numbers for AI agents: SMS, iMessage, WhatsApp, AI voice calls, and inbound events.

This skill covers WhatsApp lines. It uses the `dial` CLI. For install, sign-in and every other verb, load the `dial-cli` skill, or fetch `https://getdial.ai/skills.md` if `dial` is not installed.

WhatsApp is a channel on an iMessage line, not a separate kind of number. One number can send iMessage and WhatsApp, so you say which channel you mean on each message. WhatsApp is open to every account. By default a line is inbound-first: it can message only people who have messaged it first, and anything else is refused with `403 whatsapp_inbound_first`.

## Get a WhatsApp line

Buy a new number with WhatsApp already set up:

```bash
dial number purchase --include-imessage --whatsapp \
  --inbound-instruction "You are my receptionist." \
  --explicit-programmatic-consent "<short attestation that the account holder approved this>" --json
```

- Ask the user before buying. The number arrives with `whatsapp: ready`. If none is available right now, the purchase is refused with nothing bought or charged, so retrying shortly is safe.

Or connect WhatsApp to an iMessage number or Local number you already hold:

```bash
dial number whatsapp <id|E.164|nickname>
dial wait-for number.status_changed -f status=ready -f phoneNumberId=<id> --timeout 28800
```

This takes hours: the number registers, then reports `warming_up` for about 6 hours before it is `ready`. Wait with a long timeout instead of polling.

## Send

```bash
dial lookup +14155550123 --json        # can this number receive WhatsApp?
dial message --to +14155550123 --channel whatsapp --body "Hello over WhatsApp" --from-number <id|E.164|nickname>
```

- A WhatsApp message carries at most one attachment (`--media`). A caption (`--body`) is allowed only with an image or video.
- One send at a time per line. A second concurrent send is refused, not queued.
- Replies and reactions are native: `dial message reply <messageId> --react 👍` or `--body "Count me in"`.

## Groups

```bash
dial group create --channel whatsapp --name "Launch crew" --participant +14155550123 --participant +14155550188
dial message --group <id> --body "Welcome!"
dial group participants <id>   # who is in it: number, name, photo URL, username, role
dial group add <id> +14155550199   # add people; safe to retry
dial group promote <id> +14155550199   # make a member an admin; your line must be an admin
dial group demote <id> +14155550199    # make an admin a member again
dial group remove <id> +14155550199    # remove someone; your line must be an admin
```

Some participants may be left out (shown as `not added` with a reason). Message them one-to-one instead. A `504` means the group may still exist: check `dial group list` before retrying. `dial group add` is safe to retry (someone already in the group comes back as `already_member`); a `403 group_admin_only` means only admins can add members and none of your lines in the group is one. `dial group promote` / `dial group demote` / `dial group remove` are safe to retry too; a `403 group_admin_required` means none of your lines in the group is an admin. A `409 group_suspended` means WhatsApp has suspended the group (`suspended: true` in `dial group list --json`, `(suspended)` in its rows): every change and every message to it is refused and nothing is sent.

## Line status

- `409 whatsapp_offline`: WhatsApp is temporarily offline on the line and Dial is reconnecting it. Nothing was sent. Wait for `Retry-After`, or for `number.status_changed` to report `ready`, then resend.
- `403 whatsapp_limited`: the line can't start new chats yet. Replies to people who message it still work. Don't retry in a loop.
- Watch `dial wait-for number.status_changed -f phoneNumberId=<id>` for every status change on the line.

## Rules

- Get the user's go-ahead for the exact text and recipient before sending.
- Phone numbers are E.164. Sends are not idempotent: check `dial message list --contact <number>` before retrying an ambiguous failure.

## Docs

- WhatsApp lines: https://docs.getdial.ai/documentation/capabilities/whatsapp.md
- Group conversations: https://docs.getdial.ai/documentation/capabilities/group-conversations.md
- Errors: https://docs.getdial.ai/documentation/reference/errors.md
- CLI reference: https://docs.getdial.ai/documentation/cli/commands.md
