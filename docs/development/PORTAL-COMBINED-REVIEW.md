# Separate Shop Clock and finance portal review

Review brief for Claude and Codex. Desktop and finance checkpoint `a849fb441d216850683878547ea619c5bf7760a3`. Mobile clock changes are `ea8c630` and `b34fc75`, present at `31594d151e069f7eea6b513b8a188d759e9a72ff`. The W9 integration branch does not import these mobile worker changes.

## Findings from the source review

- The finance route exports `RecatLedger` and its connector expects a `RECAT` namespace. The checked-in `portal/deploy-meta.json` only binds `CLOCK` and records the `clock-v1` migration. Confirm the actual release environment’s migration chain through a separately authorized metadata review. Prepare and locally rehearse an additive ledger migration. Preserve the existing clock namespace identity and storage.
- Fidelity of a Git merge is separate from security of the combined worker. The clock work threads background APNs delivery through `waitUntil` and moves pairing, revoked-device controls and idempotency into transactional storage. A code rollback to the old KV authorization path could restore stale authorization or replay behavior. Include the credential and operation ledgers in rollback rehearsal.
- Finance owner review and connector execution use different authority. Keep all finance writes switched off. Test owner-only decisions, connector scope, realm/environment isolation, stale approval and uncertain execution with synthetic records and stubbed providers.

## Review and approval gates

1. Claude owns the finance route, ledger binding, migration manifest and finance deny-by-default cases. Codex owns Shop Clock preservation of labor, pairing, revocation, replay and APNs. Review worker routing, connector authority, secrets separation, cache headers and background delivery together.
2. Run the combined worker only in a disposable local harness with fake finance and APNs endpoints. Rehearse upgrade and restart from fixture exports. Verify before/after labor totals, receipts, finance approval history, namespace identities and binding behavior. Rehearse no-binding and interruption paths. No production credentials or customer records are required for this review.
3. Document both a forward repair and a rollback. Capture export checksums and test restoration to a named checkpoint. Disable affected capabilities during rollback if older code cannot enforce evolved credentials or receipts. For finance, keep execution disabled and reconcile any uncertain result before a retry. Preserve the ledger and its audit history.
4. Present isolated test evidence and the remaining prerequisites as a separate approval request. This document does not authorize a migration, its deployment, any financial write or production time tracking.
