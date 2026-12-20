---
name: dial-inbound-events
description: Receive inbound texts, iMessages, WhatsApp messages and phone calls on a real phone number with the Dial CLI (getdial.ai), and react to them. Covers waiting for a reply, the background listen service, local event handlers, webhooks, and reading inbound call transcripts. Use when the user asks an agent to wait for a reply, watch for incoming messages or calls, run code when a text arrives, or send Dial events to a URL. Dial gives AI agents real phone numbers for SMS, iMessage, WhatsApp, AI voice calls, and inbound events.
---

# Inbound messages, calls and events with Dial

Real phone numbers for AI agents: SMS, iMessage, WhatsApp, AI voice calls, and inbound events.

This skill covers everything that arrives on a Dial number: messages, calls and status changes. It uses the `dial` CLI. For install, sign-in and every other verb, load the `dial-cli` skill, or fetch `https://getdial.ai/skills.md` if `dial` is not installed.

You don't poll for messages. Dial emits an event for each one, and you wait for it.

## Common events

- `message.received`: someone messaged one of your numbers. Text is at `data.body`, sender at `data.from`, attachments in `data.media`.
- `message.status_changed`: an outbound message was delivered, rejected or read.
- `call.ended`: a call finished (inbound or outbound). `call.transcribed` follows when its transcript is ready.
- `number.status_changed`: a number's channels changed state (for example WhatsApp becoming `ready`).

## Wait once

```bash
dial wait-for message.received --field from=+14155550123 --timeout 120 --json
```

- `--field name=value` (`-f`) matches exactly; `--regex name=pattern` (`-r`) matches a pattern. Both repeat and filter on the event's `data` fields.
- A match prints the event and exits `0`. A timeout exits non-zero (default timeout 30 seconds).
- One group only: `-f groupId=<id>`. One line only: `-f to=<your number>`.

## Inbound calls

Calls to your number are answered automatically by an AI voice using the number's inbound instruction (change it with `dial number set <number> --inbound-instruction "..."`).

```bash
dial wait-for call.ended --field direction=inbound --timeout 120 --json
dial call get <callId>          # status, duration and transcript
```

Wait for `call.transcribed` if you need the transcript the moment it is ready.

## Keep listening in the background

```bash
dial listen install     # background daemon (launchd on macOS, systemd user unit on Linux)
dial listen status      # state and recent events
tail -f ~/.local/state/dial/listen.log
```

- The daemon appends every event to the log as one JSON object per line, and `dial wait-for` reads from it when it is running.
- Without a service supervisor (some sandboxes, containers, CI), `dial wait-for` still works by asking the API directly.
- Run a program for each event: `dial local-target add cmd /path/to/handler` (the event JSON is the last argument), or post it to a local server: `dial local-target add url http://127.0.0.1:8787/dial`.

## Guaranteed delivery: webhooks

The event stream is presence-based: after a disconnect it replays missed events only if you reconnect within 2 minutes. For at-least-once delivery, register a webhook:

```bash
dial webhook create --url https://example.com/dial --event message.received
dial webhook ping <id>
```

Deliveries are signed (`X-Dial-Signature`); `dial webhook secret <id>` prints the signing secret for verifying them. Never ask the user to paste a secret into the chat.

## Docs

- Receive an SMS: https://docs.getdial.ai/documentation/capabilities/receive-an-sms.md
- Receive a voice call: https://docs.getdial.ai/documentation/capabilities/receive-a-voice-call.md
- Stream account events: https://docs.getdial.ai/documentation/platform/stream-account-events.md
- Listen service: https://docs.getdial.ai/documentation/cli/listen-service.md
- Webhooks: https://docs.getdial.ai/documentation/platform/webhooks.md
