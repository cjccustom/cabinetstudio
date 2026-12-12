# One-action saved-scan handoff

The project’s **Room scans** section now has **Hand off saved scans**. One tap creates the exact issued-revision scan package from already saved captures and automatically opens the system share sheet. The system still asks the sender to choose the AirDrop recipient. There is no separate preparation action or Files export step. The button is disabled while packing or presenting, and preparation errors are visible. If a project uses the existing isolated sync, the same action’s context menu retains the queue option.

The packaged original RoomPlan JSON and USDZ, scan revision IDs, location IDs and estimated standing use the existing CSX contract. The new temporary package is discarded when sharing finishes or is canceled. Preparation failure and cancellation also remove the temporary folder. Neither the saved scan archive nor the pinned meeting is edited. The receiver keeps exact-base validation and explicit import approval. When the system opens a received CSX in Lab, Lab routes straight to the scan preview. External-open errors now display where the recipient can see them. Manual Files intake remains available.

## Operator workflow

Use the exact issued fictional project already on both devices. The sender taps the new button and picks the Mac in the system share sheet once. The operator checks the received scan package in the exact issuing workspace, verifies attachment hashes and shared-coordinate evidence, then AirDrops the same package to the iPad. Keep the iPad on Lab and review its incoming preview. If the system requires the recipient to confirm or Lab asks for approval, that is the only receiver action. The operator records and verifies any later desktop return. No rescan, separate asset export or manual Files navigation is needed for the normal handoff.

Keep the physical installations and their saved data intact until a signed update is separately authorized. The actual AirDrop presentation, iPad receipt and returned hardware captures remain hardware checks. The existing isolated sync fixture and desktop integration branch are outside this change.

## Verification

The focused host check `bash ios/Tests/check-meeting-basis.sh` passed. It exercised the first handoff from previously saved synthetic captures, exact issued-revision binding, repeat/cancel cleanup, byte-exact originals, iPad-side approved intake, duplicate/conflict handling, and a matching Mac visit approval through the standalone desktop adapter. The unsigned Xcode simulator build compiled and linked successfully. The shell could not reach CoreSimulator for UI launch, and Device Hub cannot mirror the physical iPad OS used for the session. No physical app was replaced.

Apple’s share sheet presentation uses an iPad popover and iPhone modal presentation. [UIActivityViewController documentation](https://developer.apple.com/documentation/uikit/uiactivityviewcontroller/)

## Build 6 physical checkpoint

The signed device build uses application source `9780a54fbcad0774f2756950301e5aae95381910`. The device build compiled and linked. Its debug binary SHA-256 is `4be936bd47e044a935c59ed62687cbd38ebc2af7dddca5a21d9556f0a963b09a`. The bundle identifier, existing development profile and entitlements matched Build 5. Strict recursive signature verification passed. Device Hub completed the owner-approved in-place install on the iPhone, then the iPad. No app was removed.

With Lab-only private container exports, the operator verified that the exact fictional issue stayed on both devices. The iPhone still held the saved Kitchen and Pantry revisions. The iPad still held the approved scan transfer. The SHA-256 for each of the four original assets matched across the iPhone, iPad and the Mac’s private verification copy. The desktop adapter read both real native RoomPlan v2 captures. Each retained `delegateObservedV2` tracking provenance, with different declared origins and different native reference transforms. They remain two independent room groups. Both measurements remain estimated. No real field dimensions or additional floor were checked.

## Build 6 live handoff

The owner used **Hand off saved scans** once on the updated iPhone and chose the Mac. The Mac received a new scan-only CSX package. The adapter verified it against the exact fictional issued project, parsed both native RoomPlan captures and checked all four attachment digests. Its scan revision records and asset descriptors matched the previously approved iPad package. The two rooms remain separate estimated captures with distinct origins.

Finder confirmed delivery of the verified package to the physical iPad. Read-only Lab container exports before and after the relay show that the exact issue and the single approved package remained byte-for-byte unchanged, with two scan revisions and no duplicate. The iPad's on-screen message was not observed. This handoff verified scan transfer and archive integrity. It did not record a new visit or apply measurements to a design. Verification copies and signing material remain private and outside Git.
