# M3-D.9 network-connected synchronization lab

- Accepted baseline `524487f596be59d600f1022dedf2f6dffb3fbb67`
- Development branch `mobile/m3d9-network-sync`
- Tested with Node 24.21.0 and Xcode 27.1 using fictional CSX packages and ephemeral TLS and device credentials.

## Transport and single-owner workflow

The network wrapper listens on `127.0.0.1` over TLS. Clients trust an explicitly configured test certificate authority. No production hostname, certificate, account, or listener is configured. A fixed route set permits invitation enrollment, session renewal, chunked staging, signed finalization, reviewer inbox and candidate access, explicit decisions, and signed project feed reads. There are no HTTP provision, privilege, signing-key, or backup administration routes. Credentials are carried in Authorization headers. Request, body, connection, enrollment, stage and archive reservations are bounded.

One fictional owner can keep an issuing/submitting work key and a separate review key. The local provisioner issues single-use, five-minute invitations pinned to those purposes. The same public key cannot enroll for both purposes. A short access session can be renewed using the enrolled device’s time-limited refresh credential. Upload finalization and reviewer decisions still require a device signature. Version 2 receipts distinguish author and reviewer device IDs even when the account ID matches. Existing version 1 receipts still verify. The review key is intended for a separate operator action and key custody. The lab does not claim second-person control or hardware attestation.

The reviewer discovers pending candidates in the project's inbox. The desktop client downloads and verifies the exact submitted CSX before exposing the approval challenge. It can extract a proposal, drawing, photo, original RoomPlan JSON or USDZ by attachment ID with the existing checksum rules. Approval remains explicit. A lost approval response can recover the committed receipt. If the approval did not commit, a fresh review is required.

Rejection and cancellation close the candidate and produce a signed terminal receipt without moving the project feed. Approved items remain immutable. Abandoned candidates expire after seven days. Rejected and cancelled payloads are retained for one day, then their chunks are removed and logical capacity reclaimed. Signed tombstones and package bindings remain for replay prevention. The local owner can cancel an incomplete upload with its issuing device session.

## Client integration

The Swift mobile module and JavaScript desktop client keep project-bound state in their private file directories, including a persistent outbox, upload identifier and feed cursor. Each directory is single-writer. Device keys and refresh credentials are supplied by the caller. Credentials are absent from the queue state and exchanged files. Their routes resume from the durable server offset after interruption and query exact receipts after a lost final acknowledgment. Each client verifies receipt signature, project and feed order, then downloads and hashes the original package. The cursor advances only when the caller's import callback succeeds. A callback must be idempotent for a replay after local import but before cursor commit.

The installed app and desktop UI still use the manual offline CSX paths. Network integration is modular and available only to the local fixture harness. Neither production UI is wired to the lab, and no LAN discovery or device endpoint is configured.

## Independent evidence

| Check | Observed result |
| --- | --- |
| `bash ios/Tests/check-network-sync-lab.sh` | Five scenarios passed over real HTTPS. One host run timed out in the Swift subprocess; the clean rerun passed. Coverage includes trusted and untrusted certificates, intent-bound roles and invitations, malformed or excessive traffic, approval with one account and two distinct keys, and verified pre-approval proposal/scan extraction. |
| Interrupted delivery | The desktop client resumed its persistent outbox after lost chunk, finalization and approval responses. A failed import left the cursor unchanged. The Swift client recreated its local queue, sent a fictional scan through the Node TLS listener after dropped responses, and reopened its verified feed cursor. |
| Backup and restore | Created an integrity-checked SQLite snapshot without exposing an admin route. The isolated restore recovered published bytes, an archived terminal receipt, an active device credential and a partial upload offset. It resumed that upload and verified the final digest. The backup operation refused an existing destination. |
| Compatibility | Fourteen existing Node adapter, desktop workspace, and previous sync lab tests passed. The new Swift modules also passed iPhoneOS SDK type-checking. |
| RoomPlan hardware | Separate outstanding gate. No owner tasks or physical-device changes in this milestone. |

## Limits

SQLite and lab backups are local plaintext stores and contain credential hashes and fictional records. Restore requires the separately held matching receipt signer. Logical reservations bound active data. WAL/page overhead and retained tombstones consume separate disk space. No device Keychain enrollment UX, remote account provider, certificate or signing-key rotation, production rate limiting, LAN onboarding, or physical iOS TLS run was verified. Production design work must retain manual CSX recovery and should use an authenticated trust bootstrap and independently reviewed retention, storage and backup policies before connecting any real project.

No production deployment, merge, app replacement, QuickBooks changes or Shop Clock authentication changes.
