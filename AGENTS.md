# Cabinet Studio agent instructions

Read `docs/development/MASTER-ROADMAP.md`, `ACCEPTANCE-CRITERIA.md`, `ISSUE-REGISTER.md`, `VERIFICATION.md` and only the assigned work package in `CURRENT-SPRINT.md`. Treat these as proposed controls until owner adopts them. Consult `reference/` for original requirements; don't reimplement features merely because they appear there.

- Work from the explicitly assigned baseline in an isolated branch or worktree. Record base and head; do not change production, deploy, merge, publish, notify customers or write to live financial records without separate owner approval.
- Preserve signed agreements, pricing standards, old project files, stable IDs, revision/alternative release checks and existing integrations. Distinguish selling prices from internal costs.
- Prefer shared authoritative component definitions and derived outputs; do not duplicate dimensional or hardware logic. Add independently specified expected values for manufacturing regressions.
- Use synthetic records and local stubs. Do not expose credentials, actual client records or private connector addresses. Never bypass account restrictions.
- Run targeted tests for each change; full regression at integration/release gates. Log failures, exact commands and test counts. Never claim independent acceptance or hardware verification from synthetic tests.
- Keep scope to the assigned issue IDs. Commit coherent changes, update PROGRESS.md, ISSUE-REGISTER.md and VERIFICATION.md; include unresolved limitations, migration implications and owner decisions. Do not silently expand to bookkeeping, marketing, CNC posts or new modules.
- Stop after assigned deliverables. For a usage limit or blocked external service, checkpoint locally, export a safe patch/source archive and report the blocker rather than retrying indefinitely.
