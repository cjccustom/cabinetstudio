# Urgent consultation commissioning

- Coordination `b6d14fffc7e5be454521709624c483314ee8538c`, M2-C baseline `3653970e92d2c76308873c7eb2ab8852631176c8`.
- Cabinet Consult build 1 source `2a58ffdc29db0f98669a4323c4f5f6630764a413`. The universal development app uses the separate application ID `com.cjccustomcarpentry.cabinetconsultation`, targets iOS/iPadOS 17 or later, and has no Shop Clock code, shared container, widget or server configuration. Native Xcode reused the existing Apple Development identity for local signing.
- Claude’s [desktop packet handoff](https://github.com/cjccustom/cabinetstudio/blob/166fb0fb3919491c6f8f708cd5dfa33c31bf366e/docs/development/HANDOFF.md) uses Files and PDF markup. Keep scan attachments with the local packet. The signed scan app and the PDFs run independently. The attachment workflow makes no changes to the issued estimate, desk-side design or pricing.

## Rehearsal and evidence

| Check | Status |
| --- | --- |
| Targeted fixtures | `bash ios/Tests/check-room-scan.sh` passed all four groups. Coverage includes original asset bytes, archive reopen, explicit save and cancellation, and legacy synthetic file-URL import. |
| Universal device build | Unsigned device build succeeded. Native Xcode signed and ran build 1 on both devices. The original iPhone build passed `codesign --verify --strict`. It specifies both device families and carries no App Group, cloud or APNs entitlements. Signed iPhone debug dylib SHA-256 `867a4955109480b0f856d2ef7fe3636e806de42da2cd81ddfc7d3f9795ec8d01`. |
| Physical iPhone | Xcode confirmed launch and Device Hub listed Cabinet Consult installed on iPhone 15 Pro, iOS 18.7.8. |
| Physical scan workflow | Owner confirmed LiDAR capture, export of both originals and transfer to iPad. Camera denial, cancellation and reopening the native revision while fully offline remain unverified. |
| Physical iPad | iPad Air 13-inch (M4), iPadOS 26.6. After Developer Mode and Xcode device registration, Device Hub listed Cabinet Consult installed and Xcode showed “Running CabinetConsultation on iPad.” |
| iPad runtime and meeting packet | Owner confirmed viewing the transferred 3D model, opening the offline packet and retaining Pencil annotations. Native scan import into Cabinet Consult remains unverified. |

Use Xcode Run for reinstalling on the iPad. The loose DerivedData app failed the standalone local resource seal check after Xcode refreshed the asset catalog and profile. The Xcode device install and launch succeeded.

## Meeting device workflow

1. On the iPhone, open **Cabinet Consult**. Under **Room Scans**, add and select the property, then add and select a floor and room. Tap **Capture with RoomPlan → Start scanning**, allow the camera, scan the room, then tap **Finish scan → Save scan → Done**. Open the saved revision. Mark scan dimensions as estimated and verify critical dimensions on site.
2. On the updated iPhone build, use **Save scan files to Files** from the revision to copy both originals into a room-specific folder under **On My iPhone**. When ready to transfer, turn Wi‑Fi and Bluetooth back on and AirDrop the files from Files to the owner’s iPad or Mac. In iPad Files, move the attachments alongside the offline consultation packet. Preview the USDZ in Files. The app’s **Import Room Scan JSON** command accepts the legacy CJC Room Scan v1/v2 format. The native CapturedRoom JSON is an original attachment for review and backup. Avoid importing it into the desktop room editor.
3. On the iPad, keep Claude’s PDFs under **On My iPad** and open them once before leaving. Turn on Airplane Mode, turn Wi‑Fi off and reopen the sent proposal PDF, drawings and consultation worksheet in Files. Mark up a copy of the worksheet with Pencil or type notes separately. Leave the original issued proposal intact.
4. If the new capture does not work, use the installed **CJC Room Scan** on the iPhone and **Send the scan** to export its legacy JSON and, when available, the USDZ. If capture is unavailable, record tape/laser measurements and utility positions in the worksheet or Notes, and keep the sent proposal and drawings as local PDFs.

For a fresh local build, run `xcodegen generate --spec ios/consultation.yml` and open the generated **CabinetConsultation.xcodeproj**. In **Signing & Capabilities**, select the existing Apple Developer team. In the toolbar select the connected, unlocked iPhone or iPad and choose **Product → Run**. The separate consultation project leaves the existing Shop Clock Xcode project alone.

M1g remains paused at `f9e9a5c53a2e74154d09d81579be0617ea958c87`. This work used fictional fixtures and no production service, desktop deployment or ledger writes.

## iPhone Files export follow-up

The owner reopened the scan revision and reported that **Save to Files** from either share sheet made no visible copy. The update at `2948730048652ac6f15da31163ea90c187471d77` adds a direct document picker to save both originals as copies and displays the picker result. The generic iOS build passed. Xcode installed the update over the existing iPhone app and confirmed launch. The owner confirmed that both files appeared in Files on the iPhone.

## Owner-confirmed meeting readiness

The owner reported successful physical LiDAR capture, local export of `captured-room.json` and `room.usdz`, iPhone-to-iPad transfer, 3D model viewing on the iPad, offline packet access, and retained Pencil annotations. These are owner observations on the consultation app and packet. Scan dimensions remain estimated and require field verification. No independent measurement-accuracy comparison of the new build was performed. This record does not add acceptance evidence for camera denial, cancellation, or native scan import.
