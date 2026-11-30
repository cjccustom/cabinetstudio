# M2-B · Native scan import and review

November 30, 2026 Eastern

| Checkpoint | Commit |
| --- | --- |
| Coordination assignment | `20ded1806f0ebe50869ce614f515a7421c577992` |
| Reviewed M2-A base | `9c97fd7b5d1aad463b807ea0ea6626612bbe3ec5` |
| Paused M1g physical commissioning | `f9e9a5c53a2e74154d09d81579be0617ea958c87` |

**Room Scans** is available from the Workspace tab or regular-width sidebar. Users create and select a property, floor and room, choose a legacy JSON file, and open a specific revision. The catalog uses stable UUIDs in private Application Support. Each archive operation verifies exact membership, including after relaunch. The review draws the original x/z wall segments and opening centers with uniform scale. It shows unresolved opening links, an estimated status, and entered dimensions for review. The archive retains the source bytes. Incomplete geometry stays incomplete.

The legacy scanner and desktop importer keep their existing contracts. Any shared interchange format needs separate review. Import cannot verify dimensions or approve manufacturing.

## Verification

- `ios/Tests/check-room-scan.sh` passed. The new checks cover persistent location IDs, duplicate labels across different locations, blocked cross-property reads and imports, explicit revision histories, damaged-catalog preservation and uniform projection. Existing targeted archive checks cover partial v1, irregular v2, exact bytes, unresolved opening references, revisions and recovery.
- A synthetic v2 fixture was generated with the standalone scanner’s Codable data model and sorted-key encoder. It includes the omitted optional opening parent and a legacy measurement note.
- The mobile app built for arm64 iOS Simulator. Native Device Hub on the iPhone 18 Pro simulator (iOS 27.0) showed **Workspace → Room Scans**, created and explicitly selected a fictional property, floor and room, and enabled import after selection.
- The system Files picker and the simulator’s standalone Files app both showed a blank screen. Interactive file selection remains unverified. A scratch-only simulator build preloaded the fictional file through the same local library and archive API. After relaunch, the app reopened the persisted location, listed its revision, and showed a plan with seven wall segments, three openings, and two unresolved links, plus the estimated and retained-source labels. The fixture preload and its separate simulator identity stay outside the repository.

The archive still needs an independent manifest for missing final revisions, stronger metadata integrity, staging cleanup, and large-input limits. The app surfaces known damage, keeps the valid revision prefix available, and blocks appending over it. Local storage does not provide a crash-durable backup.

Physical RoomPlan capture, floor alignment, production sync, and physical Shop Clock checks remain outside this increment. The [M1g handoff](M1G-HANDOFF.md) retains the pending commissioning gates.
