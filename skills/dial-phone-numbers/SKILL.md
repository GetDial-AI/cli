---
name: dial-phone-numbers
description: Get and configure real phone numbers for an AI agent with the Dial CLI (getdial.ai) - list numbers, buy another number, set how the AI voice answers inbound calls, nickname a line, switch calling off, forward calls, and limit who can call. Use when the user asks an agent for a phone number, a second number, a number in an area code, or to change how a number answers or who can reach it. Dial gives AI agents real phone numbers for SMS, iMessage, WhatsApp, AI voice calls, and inbound events.
---

# Phone numbers with Dial

Real phone numbers for AI agents: SMS, iMessage, WhatsApp, AI voice calls, and inbound events.

This skill covers getting and configuring Dial numbers. It uses the `dial` CLI. For install, sign-in and every other verb, load the `dial-cli` skill, or fetch `https://getdial.ai/skills.md` if `dial` is not installed. Your first number comes with onboarding.

## See what you have

```bash
dial number list --json
```

Each number has an `id`, the E.164 `number`, its `capabilities`, an optional `nickname`, and its inbound instruction. Use the id, number or nickname anywhere a command takes `--from-number`.

## Buy another number

```bash
dial number purchase \
  --inbound-instruction "You are my receptionist. Greet the caller and find out what they need." \
  --explicit-programmatic-consent "<short attestation that the account holder approved this>" \
  --area-code 415 --json
```

- Always ask the user before buying: a number has a monthly cost (`dial billing` shows the account's balance and plan).
- `--explicit-programmatic-consent` is required: a short note that the account holder consented to provisioning programmatically.
- Only US numbers can be provisioned at this time. `--area-code` is optional.
- Add `--include-imessage` for an iMessage number (see the `dial-imessage` skill) and `--whatsapp` with it for a WhatsApp line (see the `dial-whatsapp` skill).
- Add `--voice-calls` with `--local` or `--whatsapp` to buy that number with voice calls (enabled per account). `dial number voice <id|E.164|nickname>` adds them later to a US Local number or WhatsApp line: either at once, or as a request, and the number shows `voice:requested` until they're live.
- Purchases are not idempotent. After an ambiguous failure, run `dial number list` before retrying.

## Configure a number

All on `dial number set <id|E.164|nickname>`:

- `--inbound-instruction "..."`: the system prompt the AI voice uses on calls into the number.
- `--inbound-language es-ES`: pin inbound calls to one language (`""` clears it; unset, the language is detected from the caller's country prefix).
- `--nickname "Support line"`: a label for telling numbers apart (`""` clears it).
- `--calling off` / `--calling on`: run the number messaging-only. Inbound calls aren't connected and `dial call` from it fails with `calling_disabled`. Messaging is unaffected.
- `--forward-to +18005550100` / `--forward-to off`: ring inbound calls through to another phone instead of the AI voice answering.

## Limit who can call

```bash
dial policy create --name "Known customers" --all-numbers --allow +14155550123
dial policy allow <id> +14155550188
dial policy update <id> --off
```

Callers not on the allow list are declined before they connect. Use `--number <number>` instead of `--all-numbers` to cover chosen numbers. A list with no callers declines every inbound call.

## Docs

- Manage phone numbers: https://docs.getdial.ai/documentation/platform/manage-phone-numbers.md
- Allow lists: https://docs.getdial.ai/documentation/platform/allow-lists.md
- CLI reference: https://docs.getdial.ai/documentation/cli/commands.md
