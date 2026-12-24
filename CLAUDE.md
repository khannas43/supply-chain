# Working rules for Claude Code in this repository

Follow the same rules as the Cursor agents:
- `.cursor/rules/working-rules.mdc` and `.cursor/rules/build-phase.mdc` (read both before any task)
- Task briefs are in `docs/agent-tasks/`; reports go to `docs/agent-reports/` using `docs/agent-reports/TEMPLATE.md`
- Commands: `/plan <brief>`, `/build <brief>`, `/fix <brief>` (in `.claude/commands/`, same as `.cursor/commands/`)

Never print, log, commit or paste the Credibl secret, demo passwords or `.env` values. Never edit `.env`. Do not push or merge unless the brief's approval says so. One agent runs code or tests at a time. Do not name the firm or any real client; use "the client". Credibl may be named.
