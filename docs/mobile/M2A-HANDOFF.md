# M2-A · Phone-independent LiDAR foundations

November 30, 2026 Eastern

| Checkpoint | Commit |
| --- | --- |
| Coordination assignment | `8aa70944f8788d69dd5f9d8faf8c521e58be3877` |
| Preserved M1g physical pause and M2-A base | `f9e9a5c53a2e74154d09d81579be0617ea958c87` |

The new Swift core imports CJC Room Scan v1 and v2 files offline. It retains the exact input bytes and supplied wall, opening and corner coordinates, including angled and inset walls. It keeps missing opening parents visible for review. The previous desktop importer builds a rectangular design draft. Its behavior stays in the desktop path.

A local revision associates stable property, floor and room UUIDs with a new capture UUID and predecessor link. The archive publishes each record atomically and refuses overwrites. It reopens the valid revision prefix after an interruption and blocks appending over a damaged chain. Exact-byte reimports return the original revision. The local storage format stays private until shared interchange is reviewed.

LiDAR dimensions remain estimated. Legacy entered text stays available for verification, including unparseable notes. Import provides no promotion to verified or manufacturing-approved. Modern RoomPlan assets will require a capture adapter that stores the original serialized capture and USDZ separately from the plan. The legacy file supplies its own rounded data and a reported ceiling maximum.

## Verification

- `ios/Tests/check-room-scan.sh` passed with fictional v1 partial geometry and v2 irregular geometry. The check covered seven independent walls, source precision and bytes, exact opening references, unresolved parents, note provenance, stable location IDs, immutable revisions, restart, interrupted staging and corrupt-revision recovery.
- A targeted Swift type check against the iPhoneOS SDK for `arm64-apple-ios17.0` passed for both new files.
- Physical LiDAR acceptance remains open. The core has no import picker, live capture, 3D review, floor alignment or legacy text parser in this increment. No Shop Clock suite was rerun.

The [M1g commissioning handoff](M1G-HANDOFF.md) tracks the paused phone checks. The isolated test Worker and signed artifacts remain available for that separate task.
