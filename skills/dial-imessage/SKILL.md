---
name: dial-imessage
description: Send iMessages from a real phone number with the Dial CLI (getdial.ai), including typing indicators, replies, reactions, polls, group chats and the sender name and photo. Use when the user asks an agent to iMessage someone, get an iMessage number, check whether a number can receive iMessage, or show a typing bubble. Dial gives AI agents real phone numbers for SMS, iMessage, WhatsApp, AI voice calls, and inbound events.
---

# iMessage with Dial

Real phone numbers for AI agents: SMS, iMessage, WhatsApp, AI voice calls, and inbound events.

This skill covers iMessage numbers: getting one, checking who can receive iMessage, and sending in ways only iMessage supports. It uses the `dial` CLI. For install, sign-in and every other verb, load the `dial-cli` skill, or fetch `https://getdial.ai/skills.md` if `dial` is not installed.

## Get an iMessage number

```bash
dial number purchase --include-imessage \
  --inbound-instruction "You are my receptionist. Greet the caller and find out what they need." \
  --explicit-programmatic-consent "<short attestation that the account holder approved this>" --json
```

- Ask the user before buying. `--explicit-programmatic-consent` is required: a short note that the account holder consented to provisioning programmatically.
- iMessage numbers are pay-as-you-go only. An account on a flat-rate subscription is refused with `403`.
- Setup is asynchronous. Wait for it rather than polling: `dial wait-for number.status_changed -f phoneNumberId=<id>` until the status is `ready` or `degraded`.

## Check before you send

```bash
dial lookup +14155550123 --json
```

Reports whether a number can receive iMessage (and WhatsApp). It works on any number. It is a live check, so treat a yes as a strong signal, not a guarantee.

## Send

```bash
dial typing start --to-number +14155550123          # show the typing bubble while you compose
dial message --to +14155550123 --body "On my way" --from-number <id|E.164|nickname>
```

- Sending clears the typing indicator. `dial typing stop --to-number <number>` clears it if you decide not to send.
- On a line that also has WhatsApp, pass `--channel imessage` to be explicit.
- Media sent from an iMessage number arrives as native attachments when the recipient supports rich messaging; otherwise as a text with links, from the same number.
- `deliveryState` is `unconfirmed` on iMessage numbers (no delivery receipts); a read upgrades it. Watch with `dial wait-for message.status_changed -f messageId=<id>`.

## Things only iMessage numbers do

- **Reply or react:** `dial message reply <messageId> --react 🎉` or `--body "..."` (exactly one).
- **Polls:** `dial message --to +1… --poll "Which day?" --option Mon --option Tue` (2 to 10 options, not combined with `--body` or `--media`). Votes arrive as `message.received` events with `replyToId` set to the poll.
- **Groups:** `dial group list`, then `dial message --group <id> --body "..."`.
- **Sender name and photo:** `dial number set <number> --first-name Maya --last-name Chen --avatar ./photo.png`.

## Rules

- Get the user's go-ahead for the exact text and recipient before sending.
- Phone numbers are E.164. Sends are not idempotent: check `dial message list --contact <number>` before retrying an ambiguous failure.
- Use `--json` whenever you parse the output.

## Docs

- Manage phone numbers (iMessage numbers): https://docs.getdial.ai/documentation/platform/manage-phone-numbers.md
- Send a message, media and polls: https://docs.getdial.ai/documentation/capabilities/send-an-sms.md
- Group conversations: https://docs.getdial.ai/documentation/capabilities/group-conversations.md
- Look up a number: https://docs.getdial.ai/documentation/capabilities/look-up-a-number.md
- CLI reference: https://docs.getdial.ai/documentation/cli/commands.md
