# M3-D.6 isolated device commissioning checkpoint

- Reviewed and signed source baseline `ba57f884e28634d64076c59f6006c51ba058a878`
- Checkpoint branch `mobile/m3d6-device-commissioning`
- Installed artifact `Cabinet Studio Lab`, bundle ID `com.cjccustomcarpentry.cabinetstudio.lab`, build 3
- Fixture project `CSX-M3D5-HARDWARE-001`, fictional three-room, two-floor issue

## Device updates and evidence

| Device | Observed result |
| --- | --- |
| iPhone 15 Pro | Device Hub accepted the strictly verified signed Build 3 app into the existing Lab bundle ID. The installation indicator cleared and the Lab app row remained. A launch command was sent. Cabinet Consult and Shop Clock remained listed. |
| iPad Air M4 | After USB connection, Device Hub accepted the same signed bundle into the existing Lab bundle ID. The installation indicator cleared and the Lab app row remained. A launch command was sent. Cabinet Consult remained listed. |

Both updates were in place. There was no uninstall, container replacement or device restore. Device Hub could not mirror the installed system versions, so app UI launch and old data reopening require workflow evidence. CoreDevice timed out when reading the installed iPhone app metadata from the managed shell. The build number was verified on the actual local bundle selected for both updates.

A filtered Console stream was started on the iPhone for Lab’s RoomPlan continuity subsystem. Ownership, interruption and saved V2 provenance still require a physical capture. Finder file sharing did not confirm copying the fixture, and the Mac’s AirDrop picker exposed no peer during preparation. The fictional issue is staged locally and supplied for the one owner-assisted walk. A separate fictional Issue 2 was generated for later revision checks. The local signed artifact and physical scan payloads stay outside GitHub.

## Confirmed cross-issue bug and regression fix

Build 3 correctly retains the original scan row, captured bytes, location, lineage, and visit binding when a newer project issue is approved. It also rejects an unchanged scan transfer project-wide. That rejection is wrong when the scan is being approved against a different exact issued base for the first time. The iPad inbox filters eligible visit attachments by issued fingerprint, so an unchanged received scan can be visible in history and still be impossible to approve for the new issue.

The regression test reproduced that error with synthetic data before the change. The source fix scopes unchanged-transfer deduplication to the exact issued fingerprint. Existing global scan ID, asset and lineage checks still reject divergent bytes or conflicting revisions. The targeted Swift and standalone desktop harness passed with the fix. It verifies approval under both bases, one visible history row per immutable revision, same-issue replay rejection, no duplicate scan publication in a subsequent visit, and preserved relocated history and pinned drafts. The update on the devices used the original reviewed Build 3 artifact. This source correction is for the next authorized build.

## Single hardware acceptance workflow

Use fictional Issue 1 on both devices. Capture and save two nearby rooms in iPhone Lab’s **Scan multiple rooms**, with Lab active between rooms. Briefly open shared review if offered. Then background Lab once, resume, and save an optional third capture in a safe space. Transfer the scan package to the iPad once. Open and approve it inside the project, review the plan and combined model if available, then record a fictional visit with received scans included and return that one package to the Mac. For this Build 3 walk, stay on Issue 1. The developer checks Console events if present, verifies any V2 markers and shared origin IDs, validates exact issue/current package checksums, and executes desktop review and approval in an isolated local archive.

The hardware walkthrough is pending at this checkpoint. Build 3 has not yet been designated the consolidated hardware-accepted baseline. The fictional authenticated synchronization implementation is gated on that acceptance. No production data, customer archives, signing resources, QuickBooks branches, or deployment targets changed.
