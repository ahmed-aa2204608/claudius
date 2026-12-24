---
name: claudius
description: Start Claudius, a live helper that uses apps and websites on this computer while the user watches, talks to it and steers it.
argument-hint: "[what to do first | stop | status]"
disable-model-invocation: true
---

The user typed `/claudius` to open the Claudius app. The app is separate from this conversation: it has its own bar at the top of the screen (or a panel in the browser) and its own Claude session.

What they typed after the command, if anything:

<typed>
$ARGUMENTS
</typed>

Run exactly one command with the Bash tool, then repeat its result to the user in one or two short sentences.

- Nothing typed: `node "${CLAUDE_SKILL_DIR}/app/launch.mjs" start`
- Only `stop`, `quit` or `close`: `node "${CLAUDE_SKILL_DIR}/app/launch.mjs" stop`
- Only `status`: `node "${CLAUDE_SKILL_DIR}/app/launch.mjs" status`
- Anything else is their first request for Claudius. Pass it on word for word. Do not carry it out yourself:

```bash
node "${CLAUDE_SKILL_DIR}/app/launch.mjs" start --say <<'CLAUDIUS_REQUEST'
their words
CLAUDIUS_REQUEST
```

Do not answer Claudius's questions, press its buttons, or read its files. Those approvals belong to the user. If it did not start, show the reason it gave.
