# Authenticated consultation synchronization design

Status is proposed. Lab and Exchange Desk still use offline CSX. No service, trust key, endpoint, production storage or cross-device identity is configured.

## Authorities and scopes

Cabinet Studio remains the authority for project and location IDs and issued revisions. The service transports encrypted project files and records approvals. It cannot infer identity from a filename, email address, room name or CSX checksum. Shop Clock keeps its existing authentication, API and labor record store. Consultation exchange has separate credentials and permissions.

| Actor | Authorization |
| --- | --- |
| Organization administrator | Bind existing user accounts, enroll and revoke devices, grant project memberships and review audit records. |
| Project issuer | Publish issues for assigned projects. The role and authoritative predecessor must both match. |
| Consultation device | Read authorized issues and upload scan or visit candidates. Issuing documents and approving visits require separate roles. |
| Project reviewer | Approve exact candidates against an exact issued revision and a current archive generation. |

Use the existing organization identity provider once its service owner approves integration. Enroll a per-device signing key after interactive sign-in using a single-use, short-lived challenge. Register the public key, device key ID, user, organization and enrollment time. Use hardware-backed P-256 when supported. Software-backed keys require a separately defined trust policy. Keep private keys in the Keychain. Access tokens are short-lived and audience-bound. Every mutation checks current project membership and device revocation. Signatures bind mutation content independently of bearer tokens.

## Exchange and audit

1. Begin an upload with direction, project IDs, exact issued fingerprint, package ID, length, manifest digest and whole-file SHA-256. Give the enrolled device a short-lived capability for one private, project-scoped staging object. Bind resumable upload sessions to the same enrollment and request.
2. On finalize, verify the account, project membership, route, current role and device signature. Check the uploaded bytes, package limits, attachment digests, issued base, room references and predecessor chain. Staging bytes remain inaccessible to reviewers until validation succeeds.
3. A review presents the exact issued fingerprint, candidate digest and archive generation. Approval binds all three. In one project transaction, recheck the archive generation, enforce stable package and nested record IDs, append approval and publish the immutable reference. A stale approval requires rereview. The same package ID with different bytes is a conflict. An authorized exact retry recovers the prior receipt without adding another revision.
4. Clients consume a project feed ordered by server sequence and checkpoint only after atomic local import. Verify downloaded signatures and server receipts before preview. Device revocation or loss of membership blocks new access immediately. Offline copies require a separate retention and device-management policy. Log actor, key ID, project, operation, digests, server sequence and time. Keep payloads, credentials and private notes out of logs.

## Version 1 signature and replay contract

Use P-256 ECDSA with SHA-256 and fixed-width 64-byte P1363 signatures encoded as unpadded base64url. The candidate canonical bytes are a UTF-8 JSON object serialized with RFC 8785 canonicalization. Restrict IDs to the CSX ASCII grammar and timestamps to canonical UTC. Before implementation, publish cross-platform test vectors and reject duplicate JSON keys, unknown fields, alternate encodings and unsupported algorithms.

| Signed fields | Purpose |
| --- | --- |
| Version, audience and operation | Separate trust domains and distinguish upload, finalize and approve. |
| Organization, authority, project, actor and device key IDs | Bind the authenticated account and project scope. |
| Direction, issue fingerprint, package ID, manifest digest, file digest and byte length | Bind the exact exchange object and issued base. |
| Server nonce, issued time and expiry | Limit replay. Consume the nonce inside the corresponding authorization transaction. |
| Archive generation and candidate digest for approval | Bind approval to current history and the exact candidate. |

Separate nonce expiry and durable idempotency retention. Idempotency records bind organization, project, direction, package ID, digest and authorized actor context. A freshly authenticated retry of an exact committed object recovers its receipt. This lets offline outboxes recover after uncertain delivery. A manually opened file is an unsigned offline candidate requiring explicit approval. A RoomPlan capture marker is device provenance. Even an authenticated marker leaves measuring accuracy, including cross-floor alignment, subject to field verification.

## Implementation gates

- Start with an isolated harness using fictional accounts, local files and generated disposable keys. Test wrong account/project/key, revocation after staging, nonce replay and forgery, concurrent approval, failed transaction rollback and resumed uploads.
- Review retention, local cache deletion, lost-device recovery, cross-organization permissions, key rotation, receipt verification and object-store access before creating persistent staging resources.
- Agree on the authority, deployment architecture and reviewer role ownership with desktop development. Production services and live project access require separate approval. See the [CSX contract](PROJECT-EXCHANGE-V2.md).

## M3-D.7 implementation checkpoint

The isolated [sync lab handoff](M3D7-SYNC-LAB-HANDOFF.md) records the in-process P-256 challenge, resumable staging, CSX validation and approval path. The public interoperability vector uses generated disposable credentials. Lab and Exchange Desk still use offline CSX in their normal entry points. The prototype retains its transactional state only for its own process lifetime.

## M3-D.8 durable checkpoint

The [durable sync handoff](M3D8-DURABLE-SYNC-HANDOFF.md) documents the local transactional implementation, signed ordered feed, and cross-platform evidence. The original in-process lab remains available for its regression tests. The newer lab tests restart and process interruption independently of devices and uses neither a network listener nor the production identity provider.

## M3-D.9 loopback transport checkpoint

The [network sync handoff](M3D9-NETWORK-SYNC-HANDOFF.md) defines the tested local TLS routes, exact-candidate review and single-owner work/review key model. Version 2 receipts add distinct device IDs and terminal outcomes. The fixture identity provider and client callbacks are intentionally separate from the installed apps and production authorization.
