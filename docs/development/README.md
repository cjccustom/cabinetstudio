# Cabinet Studio development control package

Independent review baseline: Phase 6, commit `132cd4abc140a14ec96cc9e2e18f457c7c25a0c6`. Prepared 2026-11-28 from the sanitized source ZIP and fictional review ZIP. No production or repository changes made. Proposed development controls, not owner-approved changes to the application.

Copy the contents of this directory into the repository root after access is restored; compare existing AGENTS.md and CLAUDE.md first rather than overwrite existing agent instructions. While GitHub is unavailable, preserve the package locally alongside the original ZIPs and bundle. Do not publish this package or merge Phase 6 automatically.

Start with `docs/development/MASTER-ROADMAP.md` and `ISSUE-REGISTER.md`. The next implementation assignment is `CURRENT-SPRINT.md` (not started). The verification register distinguishes exported-data arithmetic, source inspection, author-reported tests, and real-device acceptance. Source reports are reproduced in `reference/` for traceability, not as independent acceptance evidence.

Reproduce the numeric audit: extract the original review ZIP and run from a writable output directory `python3 verify-benchmarks.py /path/to/extracted/benchmarks` using the script in `docs/development/`. It uses the Python standard library; no application source or external services. CSV results are supplied. It checks sums, selected nominal box-panel dimensions, gross area bounds and same-wall rectangular collisions. It does not solve nesting, certify furniture or exercise the application. The sanitized source ZIP lacks Git history and dependencies, so full tests were not independently executed. Browser-based acceptance remains blocked in the reviewer environment.
