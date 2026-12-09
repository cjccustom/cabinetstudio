# M3-D.8 durable authenticated synchronization lab

- Accepted baseline `d5f3d16d67b639aac814e8cd4c37cd84dff0e6e0`
- Development branch `mobile/m3d8-durable-sync`
- Tested with Node 24.21.0 and Xcode 27.1. All projects and credentials were disposable lab fixtures.

## Implementation

The new `DurableSyncLab` is a separate local engine. It persists membership, device revocation, expiring sessions and single-use challenges, upload offsets and chunks, immutable candidates, exact-request receipts, and project feed sequences. One SQLite write transaction consumes the nonce, publishes approval, and advances the feed. It uses WAL, full synchronous commits, and a bounded busy timeout. Temporary CSX verification files are reconstructable and cleared on restart. The staged bytes live in SQLite as fixed 128 KiB chunks except for the final chunk. Neither upload nor download assembles a complete package in memory. Package verification separately checks the manifest and each individual attachment. [SQLite durability settings](https://www.sqlite.org/pragma.html#pragma_synchronous)

The lab reserves requested package size against a 64 MiB default logical storage quota that includes staged and archived packages. It enforces limits on active uploads, candidates, sessions, challenges, and individual packages, with expiration cleanup for sessions, challenges, and incomplete uploads. A published file stays immutable. Exact authenticated retries recover the original signed receipt, and the same scoped package ID with altered bytes or another actor is rejected. A new proof is required to perform a new operation.

Each project member receives one explicit role. Issuers submit issued projects. Submitters supply scan-only transfers or visits against an exact issued base. Reviewers alone publish them and cannot approve their own earlier submissions after a role change. Other members read authorized published entries. Before publishing a successor issue, the engine checks the current predecessor, historical room IDs, and immutable attachments. Scan revisions may reference an earlier issue’s approved predecessors. Published feeds use a contiguous per-project sequence. P-256 receipts bind the project scope, submitter, reviewer, exact manifest and file digests, byte count, and sequence.

The JavaScript desktop client can resume, recover a lost receipt, verify feed order, and save a verified CSX without replacing an existing file. The Swift helper validates the pinned server key, canonical signed receipt, scope, feed order and staged file hash before a future import. The interoperability test enrolls a disposable Swift CryptoKit key in a restarted Node service and verifies live Node-generated signed feed receipts in Swift. Neither helper is wired to a deployed endpoint or a new app screen.

## Evidence

| Check | Observed result |
| --- | --- |
| `bash ios/Tests/check-sync-lab.sh` | Five durable Node scenarios plus two Swift/Node interoperability checks passed. The flow publishes all three directions, resumes a multi-chunk transfer, and downloads byte-exact RoomPlan fixture assets. Swift rejects altered receipts, reordered feeds, and bytes copied from another sequence. |
| Process interruption | Real subprocesses were killed after chunk write, during scratch verification, before finalize/approval commit, and after successful finalization or approval with the response lost. Reopening the store recovered the last committed offset or one signed receipt. The abandoned verification scratch file was cleaned. |
| Concurrency and isolation | Independent processes raced the same upload offset and approval nonce. Each race applied once. A competing review had to be refreshed. Restart preserved revocation and role removal. Wrong-organization, wrong-project, and self-approval requests failed. |
| Exhaustion | Oversized files/chunks and storage, upload, and challenge reservations were rejected. Session, challenge, and upload expiration released stale reservations and denied the old capabilities. |
| Existing CLI adapter, workspace and M3-D.7 lab | Nine targeted Node compatibility tests passed. The Swift feed helper also passed iPhoneOS SDK type-checking for the iOS 17 deployment target. |

## Remaining limits

This is a one-host SQLite lab. It uses a caller-supplied disposable signing key and a trusted fixture account provisioner. There is no HTTP service, identity provider, distributed storage, key rotation, backup/restore validation, or live client cursor persistence. Power-loss behavior was not independently exercised. The quota applies to logical CSX bytes and record counts. SQLite pages, its WAL and the bounded verification scratch file add disk overhead. Production readiness would also require operational storage/retention limits, network abuse controls, backup/restore and a dedicated security review.

Continuous RoomPlan hardware acceptance remains separately outstanding. This milestone did not ask the owner to repeat tests, install or replace an app, deploy, merge, or access production data or Shop Clock authentication.
