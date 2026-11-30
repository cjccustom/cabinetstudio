# M1f · Isolated commissioning and cutover readiness

November 30, 2026 Eastern

| Checkpoint | Commit |
| --- | --- |
| Coordination assignment | `db44236b790ccef233bde1a433883042568636fe` |
| Reviewed mobile baseline | `f9a500e06a73e2ae6376143b259fae0e4b3dfb60` |
| Shared M1e clock integration | `ea8c6301ab1bc072d02ea1cfaffd2d1032df6902` |
| M1f notification isolation and verification | `b34fc75cfc7b51716368736516b5e9f32fce844b` |
| Desktop comparison, `sprint/usability` | `1d33f190e0539c8bc7c4e80d9e2df541facc85b4` |

Both shared clock commits apply cleanly in that order to the desktop snapshot. The existing Clock bindings, routes and connector tool schemas remain compatible at the source level. The check used temporary files and left the desktop branch separate.

## Verification

| Acceptance check | Observed result |
| --- | --- |
| Confirmed defect, MS-029 | At the M1e baseline, a held mock APNs request kept clock reads, revocation and desktop clock-out from completing within 1,200 ms. After the fix those operations completed in 14 ms in the isolated run while the push was still held. The subsequent mock HTTP 503 left clock operations and ledger persistence intact. Push initiation still follows device authorization. A late successful response did not restore a revoked route. |
| Service transaction and replay | Passed against the actual portal Worker and local `workerd` with an SQLite-backed Durable Object. An injected receipt write failure rolled back the affected operation and preserved the earlier batch commit. Restarting the process and replaying the same IDs recovered the correct record. Duplicates kept the revision and ledger unchanged. |
| Re-pair, rejected operation and reconciliation | The isolated service refused the revoked credential, accepted the same operation IDs after fresh pairing, refused an invalid historical activity without changing the ledger, and allowed correction of the fictional record while retaining its interval. This was an API-client fixture. On-device queue retention and the rejection notice remain unverified. |
| Per-device APNs routing | Passed with intercepted outbound requests. A sandbox destination received its update while the second destination received an independent push-to-start. Revocation denied further access and removed future delivery to that device. Apple delivery, actual Lock Screen receipt, and signing-lane compatibility remain unverified. |
| Portal type checking | `npm run check:portal` passed. |
| Signed Release upgrade and physical offline recovery | Pending. Xcode 27.1 found a development signing identity. The local profile scan found no matching Release app or widget profile. The shell device query timed out. The reviewed M1d unsigned build and simulator results remain the prior evidence. |
| Physical iPad | Deferred. |

The local fixture uses Miniflare `4.20260730.0`, compatibility date `2026-07-30`, temporary SQLite/KV storage, and intercepted outbound traffic. The hosted Worker uses a later compatibility date. The test created no hosted resources and contacted no Apple push endpoint. [Cloudflare local Workers runtime](https://developers.cloudflare.com/workers/testing/miniflare/)

Run from the repository root with Node 24 and the repository's existing dependencies.

```sh
fixture_dir=$(mktemp -d)
npm --cache "$fixture_dir/npm-cache" --prefix "$fixture_dir" install --no-save --no-audit --no-fund miniflare@4.20260730.0
node scripts/check-clock-commissioning.mjs "$fixture_dir/node_modules/miniflare/dist/src/index.js"
```

## Cutover and rollback gates

1. Rehearse on a clean test iPhone with a previous signed Release already paired to the same isolated HTTPS host. Compare the previous and candidate signed application identifier prefixes, App Group and Keychain access group for the app and widget. Keep the installation and its shared data in place. Run the physical offline sequence with fictional entries, force-quit, and relaunch while offline. Record the waiting count before restoring connectivity.
2. Revoke the old test credential and let the client receive the authorization refusal. Pair through the normal pairing screen using a new code. Keep the app installed and preserve its shared data. The explicit **Unpair this device** command clears the queue, so leave it unused while events are waiting. Confirm that the original IDs drain once. Verify that a refused event is visible and review its fictional interval with Today's Time. Compare the result with the authoritative ledger.
3. Before any later approved live cutover, agree a change window and establish the authoritative checkpoint. Reconcile existing intervals and drain each device or record how pending events will be preserved through re-pairing. Issue new device credentials at cutover. Re-register Live Activity tokens only after the signed Apple lane passes independent verification. Confirm the active timer, project/activity catalog, daily tally and pending counts before releasing the change window.
4. If the rehearsal fails, pause pairing and writes, preserve the ledger and pending device queues, and use a rollback candidate that retains the current authorization and receipt handling. A rollback to an image that accepts legacy credentials requires its own security and queue-continuity rehearsal. Keep activation paused until ledger continuity and revocation both pass.

## Owner action for the remaining checks

- Provide the approved fictional HTTPS endpoint with dedicated test storage, or authorize its provisioning as a separate task. Keep the production host and bindings outside the test. Connect and unlock an iPhone with Developer Mode enabled and an isolated prior signed Release installation, or provide that prior build for the rehearsal.
- In Xcode, make existing Apple Development profiles available for `com.cjccustomcarpentry.shopclock` and `com.cjccustomcarpentry.shopclock.widgets`, covering the test device, `group.com.cjccustomcarpentry.shopclock` and the team-prefixed `com.cjccustomcarpentry.shopclock.shared` Keychain group. The app profile needs the development push entitlement. If suitable profiles are unavailable, authorize their creation before any Apple resource changes.
- For real per-device APNs, supply a second eligible test iPhone and an approved sandbox credential through local secret storage. Verify start, update and end on both phones, then revoke one and verify future sends reach only the other. Physical iPad installation remains deferred. [Apple ActivityKit push testing reference](https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications)

Production labor tracking, deployment and M2 require separate approval.
