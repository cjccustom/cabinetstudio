# M3-D.2A physical commissioning

Development branch `mobile/m3d2a-device-commissioning`. Independent review covers changes after `e24184573a4dd34e215bf28e29a2fbe1c95e9ad2`, the source of the installed Lab build. The tested automation is at `a847a1664a579e5901df37cfbc6d67dead1402bd`. This handoff is a documentation-only checkpoint on top of that commit.

Cabinet Studio Lab Debug build 2 uses `com.cjccustomcarpentry.cabinetstudio.lab`, its own application container and iOS/iPadOS 17.0 or later. It has no shared App Group, shared Keychain access, iCloud, push entitlements or Shop Clock target. Keep Cabinet Consult and Shop Clock installed. This build does not adopt their data. Preserve their originals and working copies when considering a later migration.

## Changes since e241845

- Device Hub installed and launched the isolated Lab on both physical devices. The owner confirmed launch on both. Cabinet Consult and Shop Clock were left untouched.
- Added the project-wide [testing and commissioning policy](MOBILE-ROADMAP.md#testing-and-commissioning-policy). It assigns routine verification and evidence collection to the developer and limits owner involvement to necessary physical actions, Apple credentials or trust, business decisions, and confirmed technical blockers. Hardware acceptance uses one prepared workflow and targets 10–15 minutes or less of owner time. The observed hardware results were reused and the remaining revision-binding and desktop-return checks moved into automation.
- Extended the host regression to export a fictional R1 visit after R2 approval, verify attachment links and byte preservation, and exercise desktop rejection, approval and replay. The export method accepts a destination for isolated tests. The app still uses its existing export folder by default. The installed devices continue to run build 2 from `e241845`.
- Documented the distinction between issued CSX import and viewing RoomPlan models in the iPad Files app. Refreshed the desktop integration preflight against the bookkeeping branch without changing desktop or QuickBooks code.

## Commissioning ownership

Use the [testing and commissioning policy](MOBILE-ROADMAP.md#testing-and-commissioning-policy). Build 2 is already installed. Reuse the owner-observed iPhone RoomPlan captures and iPad Pencil, camera, Photos and offline recovery results. The developer owns the remaining revision-binding and desktop-return checks using synthetic fixtures and the automated host suite. The device checklist is a coverage reference. Any further owner session should use one short consultation workflow and target newly identified hardware risks.

## Local installation after owner approval

1. Connect and unlock the iPhone 15 Pro first. Confirm **Trust** if prompted. Select the iPhone in Xcode’s device window and confirm it is ready for development. If Developer Mode is off, enable it in **Settings → Privacy & Security → Developer Mode**, restart and confirm on the device. Repeat for the iPad Air when ready. [Apple Developer Mode instructions](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)
2. Use the prepared signed app from the Mac’s local commissioning folder. Verify the installed app list first. If Cabinet Studio Lab already exists on either device, confirm approval for that update and keep its local files and history. Install by selecting the prepared `.app` in Xcode’s device-management window, then launch **Cabinet Studio Lab** on the device. From an ordinary owner Terminal session, the equivalent commands are `xcrun devicectl list devices` and `xcrun devicectl device install app --device DEVICE_IDENTIFIER "$LAB_APP"`. Use the device identifier just observed in the list.
3. To rebuild, generate the Lab project with `xcodegen generate --spec ios/unified.yml`, open **CabinetStudioLab.xcodeproj**, select **CabinetStudioLab** and the existing Apple Developer team in **Signing & Capabilities**. After approval, select the physical device and choose **Product → Run**. Stop if Xcode asks for different signing resources or if the app name or bundle ID does not match. [Apple physical-device instructions](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)

## Verification coverage

Record device model, OS, app build, actual observation and any reproduction steps. Treat room geometry as estimated. Use a fictional project and rooms without customer material.

| Device | Steps and evidence |
| --- | --- |
| Both | Save the original `M3D2A-Sample-Project-R1.csx` to local Files. In Lab **Projects → Choose package from Files**, preview `CSX-DEMO-912`, revision `issued-project-912:r1`, and approve. Open **Demo Alder Kitchen** and confirm the proposal, drawing, rendering and fictional photograph. |
| iPhone 15 Pro | Open **Room scans**, choose **Sample Property → Main Level → Alder Kitchen → Capture with RoomPlan → Start scanning**. Allow camera access, then **Finish scan → Save scan → Done**. Repeat for **Pantry**. Confirm separate **Revision 1** entries, reopen each, and verify the estimated label and both original files. Cancel one extra attempt and confirm it creates no revision. This is two independently saved room captures. |
| Transfer | From each saved scan, choose **Save scan files to Files** and save both originals in a folder named for that room. In Files use AirDrop with Wi-Fi and Bluetooth enabled to send both room folders and the original R1 CSX to the iPad. Confirm the unchanged R1 imports and the USDZ models open in iPad Files, including after Wi-Fi is off. The iPad Air lacks LiDAR and should show the capability message for live capture. Its Lab does not import the native RoomPlan JSON/USDZ pair into scan history. [Apple iPad Air (M4) specifications](https://support.apple.com/en-us/126472) |
| iPad Air | Open each issued proposal, drawing and rendering. Choose **Annotate copy**, draw with the paired Apple Pencil, and **Save annotated copy**. Reopen the editor after relaunch to confirm the strokes and compare with the unmarked original. Confirm the iPad workspace shortcuts get to notes, field measurements, selections, photographs and scans. |
| Both | Under **Site photographs**, choose the correct room, use **Take photograph** on a fictional test scene, then **Import from Photos** and select an available local test image. Confirm the location and image after reopening the project. Import from Photos only grants access to selected items. |
| Both | Switch on Airplane Mode and turn Wi-Fi off. Change a note and a selection, wait for local recovery feedback, quit the app and relaunch. Confirm notes, ink and photos recover. On the iPhone reopen both scan revisions. |
| Revision binding | Before recording the R1 meeting, import `M3D2A-Sample-Project-R2.csx`. Confirm **Meeting issued revision** still shows R1 and **Latest approved revision** shows R2. Relaunch and reopen the R1 draft. Record and export it, review the old visit, then **Start separate visit** and confirm the new visit opens on R2 with the additional Loft room and carries unfinished follow-ups forward. |
| Return to desktop | Use **Record visit return**, then **Export visit** beside the recorded visit. Copy the `visit-*.csx` from **On My iPhone/iPad → Cabinet Studio Lab → Consultation Packages** to the Mac. Review against the exact issued CSX shown for that visit. Verify asset checksums, separate room IDs and originals, three marked PDFs, and linked site photographs as applicable. |

## Standalone review

**Choose package from Files** is the project picker. Select the issued `.csx` there. Use the standalone iPad **Files** app to open each `room.usdz` for 3D review. An **Error** thumbnail for a scan inside the project picker does not establish a transfer failure.

Run against a new fictional archive. Review and approve R1 before a dependent R2 scan delta. Preserve the exact issued files and the exported returns.

```sh
node mobile-exchange/adapter.mjs review M3D2A-Sample-Project-R1.csx visit-R1.csx ./lab-return-history
node mobile-exchange/adapter.mjs approve M3D2A-Sample-Project-R1.csx visit-R1.csx ./lab-return-history APPROVAL_TOKEN
```

Use the `approvalToken` returned by review after inspecting the records. Replay should show `duplicate`. A review of the R1 return against R2 should be rejected. R1 contains two rooms, and R2 adds a third on another floor. Both are generated from checked-in fictional inputs, with verifiable hashes and unchanged issued attachment bytes.

## Desktop integration boundary for Claude

Read-only inspection covered `main` at `1f2f6b1`, the offline consultation packet at `166fb0f`, and the QuickBooks bookkeeping branch at `dea5358`. The packet builder `scripts/consultation-packet.ts` already copies the as-sent proposal and design and renders offline material. Use those issued sources as the producer input, with the persistent `projectId` and an explicit property/floor/room map. Keep returning packages in a separate review archive. The adapter can validate and extract records before any desktop mapping is designed.

The desktop `src/model/meeting.ts` day-based helper can conflate distinct mobile visits on the same day. A future reviewed import must key by authoritative project, visit and revision IDs. The design writer in `src/jobFiles.ts` already handles backing revision conflicts. Keep it outside initial archive approval. Treat the existing room-scan-to-draft code as a separate opt-in design action. Do not have return approval rewrite a design, re-price a quote or mark LiDAR dimensions as field verified. See the [exchange contract](PROJECT-EXCHANGE-V2.md). No desktop application files or QuickBooks dependencies were modified.

## Verified and pending

- Xcode built and signed the universal device Debug target with the existing Apple Development identity and two-device wildcard profile. The signature, bundle ID, device families and entitlements were checked locally.
- iPhone 15 Pro, iOS 18.7.8. Device Hub verified build 2 installation, and the owner confirmed the Projects screen opened. The owner saved and reopened separate Alder Kitchen and Pantry scans and reported saving a JSON and USDZ pair for each room in Files. Capture cancellation, iPhone camera and Photos persistence, iPhone airplane-mode recovery and independent dimension accuracy are unverified.
- iPad Air 13-inch (M4), iPadOS 26.6. Device Hub verified the Lab installation and sent Launch. The owner confirmed importing R1 and opening **Demo Alder Kitchen** in Lab. The owner reported equal displayed file sizes for the iPhone and iPad copies of Alder Kitchen's USDZ and **Error** thumbnails for scan assets in the Lab project picker. The owner marked and saved the proposal, drawing and rendering with Apple Pencil, then confirmed after reopening Lab that all three marked copies retained their ink and all three issued originals were clean. In Airplane Mode, the owner reopened Lab and confirmed the test note, selection, camera photo and Photos import were still present. Both room models opened offline in Files. Inspection of exported annotated PDFs and physical issued-revision binding remain pending. The existing Cabinet Consult app remained installed.
- Automated on December 8, 2026. `bash ios/Tests/check-meeting-basis.sh` verified that the meeting stays bound to R1 through an R2 import and storage reopen. It rejected recording that meeting against R2 and preserved the draft and exact issued fingerprint. The exported fictional return included three linked PDF working copies, two room-linked photos, and byte-exact JSON and model payloads across two rooms. Re-export returned the same path. This check used fixture PDFs and opaque model bytes. The owner’s hardware observations cover Pencil input and viewing actual RoomPlan models.
- The same test verified standalone desktop review and approval against the exact R1 package, rejection against R2, and duplicate detection on replay. `node --test mobile-exchange/adapter.test.mjs` passed the stale-approval checks. These checks used an isolated test archive. No physical-device return was available on the Mac for inspection.
- Physical R1/R2 binding and physical visit export remain unverified. The independent host checks provide integrity evidence for both paths, and the iPad shortcut matrix and explicit no-LiDAR message were not individually observed. The recorded hardware and automated results support continuing isolated desktop integration without another owner session.
- Shell simulator access still fails at the CoreSimulator service boundary. No fresh simulator UI run was counted for this checkpoint. Earlier simulator evidence is recorded separately in the [M3-D.1 handoff](M3D1-HANDOFF.md). No completed tests were repeated to publish this checkpoint.

## Known issues and limitations

- The Lab project picker accepts issued `.csx` packages. RoomPlan JSON and USDZ files can show **Error** there even when the models open in Files. Shared native scans have no intake into the iPad Lab’s scan history.
- Scans are independent room records with estimated dimensions. There is no merged structure or measured-accuracy result.
- [MS-031–033](ISSUE-REGISTER.md) track recorded-visit amendments, rasterization of marked PDF pages, and preservation of original-resolution photographs. The physical Pencil result confirms editable ink survives relaunch. A PDF exported from the owner’s physical visit was not inspected.

## Desktop integration preflight

Refreshed the read-only consultation and bookkeeping refs on December 8. The packet producer, meeting model and job-file writer are identical between the consultation-ready ref at `166fb0f` and the bookkeeping ref at `b25b68f`. Use the existing packet producer as the issued source and the exact-base review adapter as the return boundary. Keep the next integration increment isolated from those shared desktop files, with fictional fixtures and a separate archive.

## Recommended next milestone

M3-D.2B, isolated desktop exchange integration. Connect the existing offline consultation packet producer to the mobile CSX export path for one fictional project. Route the returned visit into the exact-base review adapter and a separate archive for explicit approval. Automate the complete round trip, including wrong-base and stale-approval rejection, duplicate handling, and preservation of issued documents and scan originals. Keep the implementation isolated from active QuickBooks work. No production merge or deployment is part of this milestone.
