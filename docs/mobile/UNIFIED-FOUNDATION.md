# Unified Cabinet Studio mobile foundation

The goal is one universal Cabinet Studio app for iPhone and iPad. The first build is **Cabinet Studio Lab** (`com.cjccustomcarpentry.cabinetstudio.lab`). Its Cabinet Studio mark has a visible LAB badge. The simulator build has its own container and no signing team, service configuration or customer data. The consultation and Shop Clock branches and artifacts remain separate.

## Implemented

- Compact screens use tabs for Projects, Consultation, Room Scans and Shop Clock. Regular-width screens show those sections and project selection in a sidebar beside the project detail. The current project and section restore per scene. Each section uses the same selected project identity.
- The project catalog contains two fictional records. Consultation drafts save offline in Application Support, scoped to the selected project. Writes are atomic. A stale draft cannot overwrite a different saved draft from another scene. Files with unreadable text remain available for recovery.
- Room Scans and Shop Clock are informational entry points in the Lab. Their native capabilities remain in the existing apps; this checkpoint does not link their storage or add target entitlements.

## Integration plan

| Area | Ownership and next integration gate |
| --- | --- |
| Project management | Cabinet Studio owns canonical project identity. Keep the fixture IDs separate from authoritative identifiers. Define a read-only snapshot and confirm a stable project ID contract with desktop before adding a connected provider. Scope edits and linked data to the resolved project. Avoid matching by title. |
| Consultation | Keep the issued estimate and PDFs read-only. Treat visit notes and Pencil-marked copies as separate artifacts. Confirm explicit attachment and import contracts with desktop before allowing any update to project records. |
| LiDAR | Reuse the existing RoomPlan adapter and immutable local revision archive once a stable project-to-property/floor/room mapping is agreed. Require explicit room selection and retain the original JSON, USDZ and estimated provenance. Plan a preview before any owner-authorized import or migration. |
| Shop Clock | Retain the existing authoritative service, pairing architecture and ledger. Define the explicit project-to-clock mapping before enabling log actions. Complete the paused M1g gates before evaluating any shared container changes, widget transfer or production activation. |

Before unification replaces any installed app, review the production bundle identity, widget and intent continuity, rollback paths, local queue preservation, and any owner-approved migration. Keep one icon and display-name treatment across phone and tablet. Development variants should keep an explicit environment label and icon badge.

Generate a local project with `xcodegen generate --spec ios/unified.yml`. Choose an **iPhone or iPad Simulator** in the **CabinetStudioLab** scheme. The verification below covers the current foundation.

## Verification and checkpoints

- The focused Swift check passed for fixture selection and fallback, file reopening, per-project isolation, stale-write rejection and preserving a damaged draft. Run it with `swiftc ios/Unified/ProjectWorkspace.swift ios/Tests/UnifiedWorkspaceCheck.swift -o /tmp/cabinet-lab-check && /tmp/cabinet-lab-check`.
- The arm64 simulator build passed. Xcode ran the Lab on iPhone 18 Pro (iOS 27.0) and iPad (A16, iPadOS 27.0). On iPhone, the four tabs rendered and switching to Harbor Built-ins updated the project details. The first regular-width shell rendered blank on iPad. The revised sidebar and project detail rendered together on iPad. Draft persistence was verified in the focused storage test. A full navigation and draft editor UI pass remains open.
- The shell could not connect to CoreSimulatorService, so the runtime checks used native Xcode and Device Hub. All Lab runtime work used simulators and fictional projects.
- Consultation branch baseline `79180b157b00952ad24ea455937815a343755430`. See the [consultation acceptance record](CONSULTATION-HANDOFF.md#owner-confirmed-meeting-readiness) for the owner's physical observations. M1g remains paused at `f9e9a5c53a2e74154d09d81579be0617ea958c87`.
