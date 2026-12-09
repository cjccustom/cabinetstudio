# M3-D.11 · Consolidation and commissioning

Branch `mobile/m3d11-commissioning`, based on `f80ce477ddd12d712ca2ea03bd64a1aef230636c`.

## Consolidated builds

- **Cabinet Studio Lab Build 5** is an Apple Development–signed arm64 Debug build for iPhone and iPad. It retains the existing Lab bundle and container identity. The same compatible, unexpired development profile from the reviewed build was used. The profile lists two devices. No provisioning resources were created or changed.
- **Cabinet Studio Exchange 0.2 (build 2)** is an Apple Development–signed macOS build. Both application bundles passed strict recursive signature verification. The applications are staged locally in the private `work/m3d11/Signed` folder. Signing assets and fixture credentials are excluded from GitHub.

## Changes and evidence

| Area | Implementation and verification |
| --- | --- |
| Large packages | Raised synchronized CSX packages from 8 to 256 MiB. Streaming stays in 128 KiB chunks for wire compatibility. Transfers extend the staging expiry as chunks arrive. Review attachment extraction streams and rehashes into a temporary file before promotion. Manual CSX still supports its existing larger limit. The Swift/Node TLS test transferred a synthetic package over 12 MiB, lost acknowledgments during chunk, finalize and approval, and recovered the original bytes on another enrollment. |
| Multiple projects | An authenticated directory returns projects for the enrolled account’s organization and membership. Each project has its own outbox, receipt cursor and cache; existing seed-project queues stay in place. Both apps discover projects. Lab sync checks all available projects. Exchange Desk lets the operator select the review feed and drains other eligible publishing queues. Tests covered a second project, an unlisted project in the same organization, another organization, and independent local state. |
| Credential lifecycle | Active credentials renew their lifetime with proof of the enrolled private key. A trusted five-minute invitation can recover the same device’s expired credential and invalidate old sessions without clearing its queue. Recovery verifies the existing endpoint, organization and trust pins, uses the device’s existing private key, and rejects a revoked key or changed purpose. Tests covered wrong-key proof, replay, expiry, rotation and revocation. |
| Owner review | The Mac requires local device-owner authentication before loading the review credential and again before an approve or reject signature. Work and review remain separate Keychain records and separately scoped signing keys. Authenticated preview remains bound to the candidate, issued base and archive state. The signed app opened the compact Lab sync panel on the Mac. A successful owner biometric or password prompt still needs hardware acceptance. |
| Restore recovery | A new authority epoch is reserved before a sensitive SQLite transaction commits and sealed afterward. The original database file can recover an interrupted reservation on either side of commit. Other copies remain barred during recovery, and a stale snapshot cannot recover itself. Real worker processes were killed at both points. On restart the uncommitted publication stayed absent and the committed one appeared exactly once. |

The targeted Node suites passed 17 adapter, workspace and durable checks. The six network tests passed, including the shared Swift client. The native meeting-basis check passed exact-base, original-byte, idempotent import and retained continuity assertions. A separate loopback rehearsal drove the staged commissioning launcher using four disposable enrollments. It published two independent desktop projects, moved a byte-exact iPhone-role scan to the iPad role, recorded a fictional iPad-role return and approved it in its original Mac workspace. The Mac archive detected the second review as a duplicate. This was an automated protocol rehearsal; it used no physical captures.

## Simulator launch and physical readiness

Device Hub installed the disposable simulator-only bundle on iPhone 18 Pro and iPad (A16). Both showed a blank foreground screen. The previously installed Lab reached Projects on the same iPad simulator. A native-signed simulator variant without the debug dylib and moving startup Keychain access to the background did not clear the iPad symptom. The source or build cause is still unconfirmed. Simulator UI acceptance is open as MS-034. The physical update is authorized for the later combined session. No physical applications were changed during this pass.

## Isolated physical acceptance

Use the prepared **Network Fixture** folder, or start a fresh private directory with the launcher below. Select the Mac address of a dedicated RFC 1918 Wi-Fi network joined only by the commissioning devices. Use a stable address and port. The launcher binds only to that explicit interface and issues a TLS leaf whose SAN contains the exact IP. Each app pins the disposable CA and signing key. Loopback remains the default. The launcher supplies two real Exchange Desk workspaces populated with fictional issued PDFs, two CSX files, and separate five-minute invitations for Mac publishing, Mac review, iPhone and iPad.

```sh
node mobile-exchange/sync-lab/commissioning-lab.mjs /absolute/private-fixture-directory PRIVATE_IP 18443
```

Before the session, stage the four local invitation files, select Workspace 1 in Exchange Desk, prepare the signed bundles, and confirm Device Hub connectivity and app replacement authorization. SIGHUP refreshes invitations. Keep the owner review invitation on the Mac. Have the first fictional issue ready to publish. Only update the Lab bundle in place; leave Cabinet Consult and Shop Clock installed.

Plan one 10–15 minute session:

1. The owner unlocks the devices and approves the Mac’s owner authentication prompts. I handle installation, staging, enrollment and the Mac-side transfers where device tools permit.
2. The owner makes one continuous iPhone capture through two adjoining rooms under the fictional property, with a brief tracking interruption only if time and conditions permit. I collect RoomPlan continuity diagnostics and check that both originals survive. Combined geometry is accepted only when the two captures carry verified shared-space provenance.
3. Synchronize that scan-only package, authenticate its approval on the Mac and open the scans inside the iPad project. Record one short fictional visit that refers to those scans, synchronize it back and verify the exact issued fingerprint, original hashes and one archived visit on the Mac. Skip repeat annotation, camera, manual transfer and offline checks already accepted.

Physical LAN access, iOS Local Network permission and Keychain persistence, macOS owner authentication, and real sensor/session continuity remain hardware gates until directly observed. The sync lab is single-organization per enrollment, supports up to 64 discoverable projects and keeps a 2 GiB default server quota. Lost private keys require operator revocation and fresh enrollment. Credentials are never recovered from a revoked key. Resolve an interrupted authority epoch by restarting the original data directory with its authority unchanged; replacing either store with an older copy is unsupported. Retain the original SQLite file and WAL if recovery cannot proceed.

## Handoff for Claude’s desktop redesign

Keep issuance, exact-base validation, and the local archive behind `workspace.mjs` and the platform-neutral CSX contract. The sync controls can be embedded as a small review/publishing panel or driven by the existing scoped client; the design should pass the selected project identity and issued or verified return URL into those controls. Keep an issued document immutable, offer manual CSX from the same workspace, and show network submission, owner publication and local archive approval as distinct states. Preserve separate review-key custody and authenticate the owner at the decision. Do not reuse Shop Clock authentication, attach sync to QuickBooks or make the redesign depend on a network connection. No desktop redesign or changes to Claude’s branch are part of M3-D.11.
