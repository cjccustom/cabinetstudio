# M3-D.11 physical commissioning checkpoint

Branch `mobile/m3d11-device-commissioning`. Reviewed simulator and signed-build checkpoint `365f82d1aa7d9aba5b611d0a183dfa612316e901`.

The signed artifact is Cabinet Studio Lab Build 5, bundle identifier `com.cjccustomcarpentry.cabinetstudio.lab`. Its main executable SHA-256 is `f248e02724e6a528c5f5e18090ecd08cee5f02ccdcc0b418760bdc1021479455`. Strict recursive signature verification passed. The embedded Apple Development profile is current. Its team and application identifier match the app, and the physical iPad identifier is included in the profile. No certificate, key, device identifier or invitation is included in this report.

| Gate | Evidence |
| --- | --- |
| iPhone 15 Pro, iOS 18.7.8 | Device Hub completed the in-place update and sent the launch command. Its screen-sharing floor is higher than the device OS. The owner saw Projects and opened a previously saved fictional record. This verifies launch, navigation and preservation of that sampled record. |
| iPad Air 13-inch (M4), iPadOS 26.6 | Installed in place after the iPhone record check passed. Device Hub returned CoreDevice error 10002 with a SpringBoard Security denial for invalid signature, inadequate entitlements or untrusted profile. The local signature and registered-device match passed. The owner then directly opened Lab, reached Projects and opened a previously saved fictional record. Direct launch and preservation of that sampled record passed. The specific reason Device Hub was denied remains unconfirmed. |
| Isolated sync fixture | Both fictional CSX issues match their exact issued workspace files byte for byte. Signed Exchange Desk 0.2 opened Workspace 1 and showed the fictional Kitchen and Pantry. The owner confirmed all three devices joined an isolated network. The fixture then bound to the Mac’s private interface. Pinned TLS returned the expected HTTP 401 without credentials. Signed Exchange Desk enrolled the work key and submitted one fictional project candidate. |
| Mac owner authentication | The Mac accepted owner unlock. Exchange Desk enrolled a separate review credential with a fresh invitation and opened the verified candidate. The review cache matched the issued CSX byte for byte. The separate publication authentication opened; the ledger still showed zero published entries when the listener was stopped. |
| Physical enrollment and transfer | No mobile enrollment was observed. Finder did not discover either AirDrop receiver and CoreDevice file copy timed out. The queued issue and both Mac enrollments remain in the private fixture for resumption. The physical Keychain restart check, continuous RoomPlan scan, signed scan and visit publications, and desktop archive approval remain pending. |

The app updates used Device Hub’s in-place installation path. Cabinet Consult, Shop Clock and their storage were outside the operation. Production accounts, customer records, and labor data were outside the fixture. Build 5 remains the signed candidate until the hardware gate passes.

## Resumed isolated fixture

The existing private-LAN fixture restarted from its durable store with the same pinned TLS authority and receipt-signing key, both Mac device registrations and the original pending project candidate. Finder reported each device-specific invitation **Sent** to the correct owner device via Contacts Only AirDrop. The invitations were refreshed in place and retained their five-minute, single-use scope. [QR evaluation](QR-DEVICE-ENROLLMENT-EVALUATION.md) covers a future native intake path using explicit pinned trust.

After the initial approval attempt left the candidate pending, Exchange Desk reopened the exact reviewed candidate for a fresh short-lived challenge. With Mac owner authentication, the ledger published the project at sequence 1. Independent verification checked the receipt signature against the existing pinned receipt public key and matched its SHA-256 to the exact issued CSX.

The first delivered pair expired with zero mobile registrations observed. The two Mac registrations and project publication persisted. On resumption, have both Lab file pickers ready before sending fresh files so the five-minute window is spent on intake. A file marked Sent by Finder establishes delivery only. Mobile Keychain retention needs a real relaunch followed by authenticated sync with the same registration.

## Follow-up readiness after review at `01eddff`

Reopened the original fixture on the existing private interface using its staged certificate, CA and receipt-signing identity. A TLS-verified unauthenticated project request returned HTTP 401. The durable database retained both Mac registrations and the signed first project publication. Fresh mobile invitations are held until both file pickers are ready. Continuous scanning, mobile synchronization and desktop return acceptance still require the brief owner-assisted workflow below. No Build 5 rebuild or reinstallation was performed.

## Remaining owner interval

Use the [prepared M3-D.11 workflow](M3D11-COMMISSIONING-HANDOFF.md#isolated-physical-acceptance). After both devices open Lab on the isolated network, use one fictional consultation to cover the remaining gates. The owner handles the physical scan and system trust or authentication prompts. The operator starts the pinned-TLS fixture, transfers the app-specific disposable invitations locally, drives the signed desktop review, and verifies metadata, receipts and original asset hashes. Refresh expired invitations without replacing an existing device credential.

1. Start **Scan multiple rooms** for the fictional Kitchen and Pantry. Keep Lab foregrounded, save each room and check whether the preserved captures qualify for **Review 2 rooms**. Capture the shared-session diagnostics and compare coordinate-space metadata in the received package.
2. Publish the scan-only transfer after owner authentication. Verify the iPad receives the exact scan package and retains session enrollment after one real process relaunch. Record one fictional visit containing the received scans.
3. Publish the visit with owner approval and archive it in its exact original desktop workspace. Verify both receipt directions, the issued fingerprint, SHA-256 for each captured JSON and USDZ, and one archived visit. Keep the originals and mark capture measurements estimated.

The [W9 and scan-to-design requirements](W9-SCAN-TO-DESIGN-REQUIREMENTS.md) preserve the modular desktop exchange boundary and the later reference-to-editable-design approval step.
