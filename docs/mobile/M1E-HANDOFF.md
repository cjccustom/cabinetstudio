# M1e · Shop Clock integrity handoff

November 30, 2026 Eastern

| Checkpoint | Git reference |
| --- | --- |
| Coordination instructions reviewed | `coordination` at `10f34565f9e7690de187e40f7a61f6c7e6f75a1b` |
| Reviewed M0 ancestor | `67eef860ded1704d383afb6e226714fc9fa0fda5` |
| M1d baseline | `74c8059b2cb3f42790d8370e04f5408596d9a5cb` |
| Desktop comparison | `sprint/customer-presentation` at `f814eb38713644030b2f5cc714691d477af579b3` |
| Shared backend change and fixtures for later integration | `ea8c6301ab1bc072d02ea1cfaffd2d1032df6902` on `mobile/m1e-clock-integrity` |

Before editing, the desktop and mobile blobs matched for `clockCore.ts`, `clockDO.ts`, `apns.ts` and `store.ts`. The Worker differs elsewhere. Its Shop Clock routes and tool calls match the baseline and need no change for this handoff. The shared commit is the unit for later integration review.

## Shared behavior

- **MS-027.** Resolve and validate late timer operations before rewriting covered entries. Persist ledger changes, indexes, timer metadata and the successful operation receipt together using the existing owner Durable Object. Sync commits one operation at a time in timestamp order. Invalid operations receive individual refusals. A storage interruption returns a retryable request failure, so the client retains its queue and retries with the original IDs. Committed operations replay from their receipts.
- **MS-028.** Consume new codes atomically with creation of a hashed device credential. Codes expire in 15 minutes and pairing accepts POST. Eight failed attempts per source or 100 overall per 15-minute window trigger throttling. Authorization, revocation and push registration share the existing owner Durable Object. Revoking a device removes its push registrations. Revoking all devices also clears outstanding codes. Start, update and end delivery are selected per registered device and retain that device’s APNs environment.
- **Cutover.** Existing KV pairing codes, bearer credentials and remote push registrations require fresh pairing and registration. This keeps a stale KV read from authorizing a previously revoked credential. Plan an authorized cutover with the owner, confirm each existing device’s queue is drained or preserved before re-pairing, and verify queue continuity on the isolated signed installation. Review rollback before rollout, since the previous Worker trusts the legacy KV credentials. The existing timer, labor, projects, receipt keys, client API paths, App Group, Keychain group and production identifiers are retained.

## Verification

| Check | Result |
| --- | --- |
| `npm run check:portal` | Passed strict portal TypeScript checking. |
| `npm run check:clock` | All 114 checks passed. Synthetic fixtures verified no writes on invalid late activity, project, operation and timestamp, rollback on a failed receipt write, timestamp-ordered replay, unchanged committed replay, expiry and concurrent single use of codes, failed-attempt throttling, immediate revocation, and start/update/end routing against fake APNs. |
| Physical iPhone offline use and recovery | Untested this milestone. Prior owner-reported iPhone demo evidence remains in [M1d commissioning](M1D-COMMISSIONING.md). |
| Isolated HTTPS end-to-end trial, signed Release upgrade and APNs | Pending. Verify project and activity refresh, reconciliation, preserved queues and records, and delivery to two devices in the matching signing lane before any activation. The tests use an in-memory transaction fixture and mock push delivery. |
| Physical iPad and TestFlight | Deferred. |

GitHub public HTTPS reads succeeded. No mobile refs were advertised during verification. The authenticated connector did not resolve and a noninteractive Git push dry run could not obtain a GitHub username. Synchronization requires a write-enabled GitHub credential in the Codex session.

Production activation, deployment and distribution require separate owner approval. This milestone used fictional data throughout.
