# M3-D.5 mobile integration and verification

- Development branch `mobile/m3d5-integration-verification`
- Accepted baseline `5cbb096809b61d8cb8aa8c7007e2f997f73879fc`
- Consolidated development build `Cabinet Studio Lab` 0.1 (3), `com.cjccustomcarpentry.cabinetstudio.lab`, iPhone and iPad

## What changed

- RoomPlan keeps ownership of its delegates. Lab installs its tracker only on an unowned ARSession delegate slot. Before grading a capture, it checks that RoomPlan still uses the same ARSession and Lab still owns its observer slot. A per-session latch records interruption, failure and post-qualification tracking loss. Stale frames and changed ownership disqualify the origin. The original JSON and USDZ remain usable individually even if the framework or hardware prevents shared tracking.
- Combined plans depict walls, doors, windows and openings, with estimated widths in inches and an optional wall-dimension overlay. Floor IDs select layers. Earlier V1 tracking groups are restricted to a single floor. V2 device-observed origins may span floors, but that proposition carries no surveyed relationship between floor heights, stairs or control points. Canvas spans are schematic, especially for curved surfaces. Native Quick Look uses a separate derived model.
- The iPhone exports one scan transfer. The iPad approves it, reviews it in the project, and can include the approved originals in its own visit return using the review toggle. The selected revision IDs are bound when opening the review. The app checks hashes, exact issue and scan ancestry. The desktop receives one dated visit return with the iPad work and iPhone scan provenance. The iPhone does not need to record a separate visit.
- Exchange Desk refuses an issued archive that is missing or diverges from the workstation’s last known published head. A complete verified archive can recover the identity. Damaged or incomplete room registries cannot silently drop issued locations. A stale lock still requires checking for an active process before clearing it.
- The [authenticated consultation sync design](AUTHENTICATED-CONSULTATION-SYNC.md) defines enrollment, sender signatures, project scopes, revocation, atomic approvals, replay handling and rollout gates. Offline exchange remains the only implemented path. Shop Clock commissioning and signing remain separate.

## Evidence

| Independent check | Result |
| --- | --- |
| Swift consultation and scan integration | Passed tracking-fence invalidation, floor-layer policy and feature geometry, an isolated synthetic iPhone-to-iPad transfer, one desktop-approved iPad return containing both original scan pairs, duplicate and concurrency controls, and exact issued base/relocation checks. |
| Node adapter and desktop workspace | Four tests passed, including stale issued history rejection on open, recovery and export. |
| Xcode 27.1 Lab | Debug Simulator compiled and linked. Native arm64 Debug build 3 completed with the existing Apple Development identity and cached Xcode-managed profile. Strict nested code signature verification passed. Both device families are declared and the embedded profile covers two registered devices. |
| Native runtime | CoreSimulator service access was refused. Native RoomPlan delegate ownership on hardware, cross-floor capture, AirDrop/Quick Look presentation and fresh camera use remain unverified. Device replacement was not authorized or attempted. |

The signed bundle and independent fixture are staged locally under this chat’s `work/m3d5-lab` folder. The signed app embeds its development profile and stays off GitHub and out of shareable archives.

## One brief hardware acceptance session after installation approval

Allow approximately 10–12 minutes of owner involvement. Use the prepared three-room, two-floor fictional CSX and a physically safe walking route. The developer should stage the same issue on both devices, run pairing and data-preservation checks, and collect the RoomPlan continuity diagnostics and desktop evidence.

1. On iPhone, save two nearby rooms without leaving Lab. If practical, walk to a second floor under the same session. Review the floor selector and check that the estimated doors, windows and wall dimensions match the intended room labels. Momentarily background Lab once, then resume. Confirm that an unverified later capture is never grouped into the earlier origin.
2. Share the scan package to the iPad once. Open it in Lab and approve. Check the combined plan, Quick Look and one room’s original. Record a fictional visit with received scans included.
3. The developer should take the single iPad return through desktop review, verify the exact base and original hashes, and record results. Owner screenshots, duplicate transfers and repeated test cases are unnecessary.

This would verify the workflow and presentation on hardware. It would leave surveying accuracy and production trust outside the acceptance result.
