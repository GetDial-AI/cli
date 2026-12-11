---
name: dial-send-sms
description: Send SMS text messages from a real phone number with the Dial CLI (getdial.ai), attach media, and confirm delivery. Use when the user asks an agent to text someone, send an SMS or MMS, message a phone number, or check whether a text was delivered. Dial gives AI agents real phone numbers for SMS, iMessage, WhatsApp, AI voice calls, and inbound events.
---

# Send an SMS with Dial

Real phone numbers for AI agents: SMS, iMessage, WhatsApp, AI voice calls, and inbound events.

This skill covers one job: sending a text from a Dial number and finding out whether it arrived. It uses the `dial` CLI. For install, sign-in and every other verb, load the `dial-cli` skill, or fetch `https://getdial.ai/skills.md` if `dial` is not installed.

## Before you send

- Check the account is ready: `dial doctor --json` should report `nextStep: ready`. If not, follow the `dial-cli` skill's onboarding flow.
- Find the number to send from: `dial number list --json`. Every message goes out from one of your Dial numbers.
- Phone numbers are E.164 (`+14155550123`). Reject anything else before calling Dial.
- Get the user's go-ahead for the exact text and recipient before sending. A send can't be taken back.

## Send

```bash
dial message --to +14155550123 --body "Hello from Dial" --from-number <id|E.164|nickname> --json
```

- `--from-number` is optional when the account has one number; pass it whenever there is more than one.
- The response carries the message `id` and a `deliveryState` of `pending`.

### Attach media

```bash
dial message --to +14155550123 --body "Here's your summary" --media ./summary.png --media https://example.com/chart.jpg
```

Each `--media` is a local file (uploaded for you) or a public URL. Supported types and size limits, and where carriers deliver media inline versus as a link, are on [send-an-sms.md](https://docs.getdial.ai/documentation/capabilities/send-an-sms.md).

## Confirm delivery

Sending only tells you Dial accepted the message. Wait for what the carrier did with it:

```bash
dial wait-for message.status_changed -f messageId=<id> --json
```

- `deliveryState` runs `pending` to `delivered`, `undelivered` or `failed`. A failure carries a plain-language `deliveryError`.
- `readState` is `unsupported` on SMS. SMS never reports reads, so don't wait for one.
- To read a conversation back: `dial message list --contact +14155550123`.

## Rules

- Sends are **not idempotent**. On an ambiguous failure, check `dial message list --contact <number>` before retrying, or the recipient may get the text twice.
- Use `--json` whenever you parse the output.
- Never print the API key stored at `~/.local/share/dial/auth.json`.

## Docs

- Send an SMS: https://docs.getdial.ai/documentation/capabilities/send-an-sms.md
- CLI reference: https://docs.getdial.ai/documentation/cli/commands.md
- Errors: https://docs.getdial.ai/documentation/reference/errors.md
