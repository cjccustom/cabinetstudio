# M3-D.4 continuous RoomPlan and exchange identity

- Branch `mobile/m3d4-continuous-roomplan`
- Accepted baseline `6f0c5e3961acff2882056e1785c74bb36d04284e`

## Capture and review

On a supported iPhone in the imported project, open **Room scans → Scan multiple rooms**, choose one property, then select a room by floor. Save each scan before moving to the next room. Lab holds an external ARSession while transitioning between RoomPlan views. A coordinate-space ID is archived alongside original JSON and USDZ only after advancing, normally tracked frames qualify the origin and it stays valid through the save check. Tracking loss, an AR interruption, backgrounding, or stale frames end eligibility for that origin. Earlier verified captures remain eligible together. A capture that can still be saved after losing continuity stays reviewable individually. Lab starts a different origin after interruption and does not attempt relocalization.

**Review combined scans** is available for qualified saved groups on the iPhone and qualified received groups on the iPad. The floor picker selects by the issued floor ID. The plan projects walls into the common world X/Z plane and fits the whole floor together, with no room-specific transform or name-based alignment. Curved walls appear as approximate straight spans. Native Quick Look displays a derived USDZ built with Apple’s `StructureBuilder` from the original room captures. Neither view upgrades estimates to verified measurements. Older independent captures and older declared-but-unverified groups stay individually reviewable. [Apple RoomPlan session guidance](https://developer.apple.com/documentation/roomplan/scanning-the-rooms-of-a-single-structure)

Use **Prepare scan transfer → Share scans to iPad** to send the CSX. On iPad, a CSX opened into Lab from Files or a share can now go straight to the correct project's scan approval preview. The original Files picker remains available. Lab still needs the exact issued project before accepting the transfer and requires approval before publishing scans.

## Desktop identities

The standalone Exchange Desk keeps a project-to-workspace index for the current Mac user. It prevents a second local folder from issuing a parallel history for the same known project. **Recover identity** verifies a complete, single-headed issued archive and restores its authoritative IDs. A valid registry with unpublished location edits is retained. Damaged registry bytes are backed up. A moved workspace can claim ownership if the indexed path is gone and the verified head matches. Copies on separate Macs are outside the local index.

**Edit** keeps the room ID on rename. Moving the room creates or reuses its destination property and floor IDs and retains its old tuple as a read-only previous location. Earlier immutable issues, pinned meetings, returned visits and original scans keep their exact historical tuples. Issuing a successor makes the change available to Lab. Older Lab builds may display retired locations as ordinary rooms and should stay on their existing checkpoints.

Camera photos retain the pixel dimensions of the full image delivered by the native camera picker. Lab encodes a full-size JPEG within the existing 128 MiB cap. Camera RAW, sensor-mode controls and byte-identical camera metadata remain outside this scope. PDF working copies preserve external URI link annotations on marked pages using the same crop/rotation transform as the page. Internal links, forms and other interactive annotations on composited pages remain unverified.

## Tests and limitations

| Independent check | Evidence |
| --- | --- |
| Node adapter and workspace suites | Passed export, recovery from issued history, duplicate local workspace rejection, moved workspace recovery, room rename, relocation and review against pre-move issue. |
| Swift consultation and scan harness | Passed continuity qualification and invalidation, shared-coordinate eligibility, world-space outline spacing, original scan transfer, concurrent approval and pre-move scan/draft retention. Uses fictional captures. |
| PDF host check | Passed rotated/cropped searchable PDF, rendered ink and preserved external link placement. |
| Builds | Lab Debug Simulator and standalone macOS Exchange Desk built locally. |
| Native runtime | CoreSimulator service access was refused. The new share route, Quick Look, continuous AR walk and camera capture were not exercised on a simulator or physical device. No hardware or measurement-accuracy pass is claimed. |

Recommended next checkpoint is one focused independent instrumented walk and transfer with a LiDAR iPhone where available, plus iPad comparison of floor outlines and model placement against the original separate captures. True relocalization after interruptions, sensor-specific camera behavior and further PDF interaction fidelity remain separate. No additional owner testing was requested and no installed apps, production resources or Claude desktop branches were changed.
