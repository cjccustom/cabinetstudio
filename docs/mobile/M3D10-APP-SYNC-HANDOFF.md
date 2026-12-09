# M3-D.10 · Application synchronization

Branch `mobile/m3d10-app-sync`, based on `6237d7ce3c67449448dae02e38c5174566e8ebaa`. The GitHub branch contains the committed implementation and this handoff.

## Application workflow

1. Exchange Desk issues the project CSX using the existing workspace. Its **Lab sync** panel queues that file or a previously issued CSX. The work credential submits it for review.
2. On the Mac, **Enroll owner review key** uses a separate invitation and a separate Keychain entry and signing key. The owner opens a candidate, reviews its exact issued base, notes and checksum-verified documents or scan assets, then explicitly approves publication or rejects it. Mobile enrollment accepts a work invitation only. The server enforces key purpose even when both keys belong to one owner.
3. In Cabinet Studio Lab, **Projects → Lab sync** enrolls a work device from its own fictional invitation. Approved projects appear in Projects; approved RoomPlan returns appear in Received room scans. In a consultation, prepared scan transfers and recorded visit returns can be queued. Manual import and sharing remain available.
4. Queues survive restart, recover interrupted sends and advance the signed feed cursor only after import succeeds. Lab retries in the foreground, and Exchange Desk retries while its sync panel is open. Exchange Desk offers published returns to its existing exact-base local archive review. Same-package replay preserves existing records.

## Independent verification

| Check | Evidence |
| --- | --- |
| Generic Lab simulator build | Xcode generated the app and compiled and linked the changed native SwiftUI, networking and Keychain code. |
| Exchange Desk build | The build script produced a scratch macOS application. The compiler used its command-local nested sandbox workaround. |
| Authenticated TLS | All five network tests passed. The Swift harness enrolled separate work and review keys through real Node TLS routes, reopened the offline queue, recovered dropped chunk, finalization and approval responses, reviewed verified scan assets and advanced the signed cursor. The harness injected an in-memory credential vault. |
| Native import and manual fallback | The expanded meeting-basis check imported an issued package, scan transfer and visit return twice into a separate local catalog and scan inbox, kept one issued package and two original scan records, and rejected corrupted bytes. The existing manual approval flow still accepted the exact issued base and detected replay. |
| Durable and exchange regressions | All 16 targeted Node tests passed across the exchange adapter, desktop workspace, original protocol and durable engine. Cases include concurrent review, interrupted transactions, revoked credentials, bounded retention, blocked stale restores and ordered history after restoring the current snapshot. |
| Fictional launcher | A disposable loopback run generated enrollment files, enrolled a work key over TLS and verified that the credential still worked after a server restart on the same port. Public and wildcard addresses were rejected by the address policy. |

## Isolated commissioning setup

From the checkout, use Node 24 and OpenSSL. Choose a new private directory outside the repository. For local testing run:

```sh
node mobile-exchange/sync-lab/commissioning-lab.mjs /absolute/private-lab-directory
```

An optional second argument is the Mac’s specific RFC 1918 IPv4 address on a dedicated local network, and an optional third argument is its port. The default is loopback on port 8443. Keep the address and port stable across restarts. The generated TLS leaf includes that exact IP, and the clients pin the private CA and receipt-signing key from their invitation. There is no system trust installation or public listener. The launcher creates a fictional CSX and three five-minute invitations. Only hand the mobile device its work invitation. Keep the review invitation on the Mac. Send the running process SIGHUP to refresh expired invitations. Keep the entire fixture directory and all invitation files out of Git.

A guarded SQLite backup depends on the separate authority directory. Keep that directory outside the database restore procedure and preserve its latest state. A latest-generation backup can open with the matching authority. An older snapshot fails closed after revocation, access changes or publication, including an older copy that was already running. A crash after advancing the authority and before the SQLite commit can deliberately leave a mismatch. Stop the lab and preserve both stores for reconciliation if it happens. Restore protection assumes the separately held authority cannot also be rolled back.

Rejected and cancelled payloads age out after one day. Pending candidates expire after seven days. Terminal receipts are retained for 30 days from rejection, cancellation or expiry. Closed candidates stop consuming the open-object quota, and their bytes are reclaimed on cleanup. Published history and original files remain retained.

## Remaining verification

- CoreSimulator refused its service connection in this session. The simulator build passed; visual interaction, macOS Keychain prompts, iOS Keychain persistence, Local Network permission and physical transport across an isolated LAN remain unverified.
- Enrollment is scoped to a single fictional project per client. Retry runs while Lab is active or the Exchange Desk panel is open. The lab supports CSX packages up to 8 MiB. Large packages can use manual CSX transfer. Received visits without RoomPlan assets stay in the verified feed cache; Exchange Desk can review and archive them.
- Continuous RoomPlan hardware acceptance is a separate gate. No app was installed or replaced. This milestone used fictional fixtures and disposable keys throughout.
