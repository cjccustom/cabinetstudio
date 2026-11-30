# Current sprint · M1 universal foundation and Shop Clock commissioning

M0 baseline `67eef860ded1704d383afb6e226714fc9fa0fda5`. Work is on the local `mobile/m1-foundation` branch in an independent clone.

## Review scope

- Universal SwiftUI navigation, runtime RoomPlan and device-owner policy capability checks, and clearly labeled module availability.
- Existing Shop Clock app, embedded widget, and portal contract. Debug runs a fictional local service. Release retains the established app identity and uses a local HTTPS hostname.
- Architecture decisions are recorded and MS-015 through MS-020 are tracked for later packages. Multi-room scanning, field synchronization, native Meeting and Presenting are later milestones.

## Acceptance pending

- Run the Debug app on iPhone and iPad simulators. Exercise compact and regular navigation, RoomPlan capability visibility, and Clock deep links. Capture screenshots.
- Run signed device tests on iPhone and iPad, including widget shared data, Live Activities, Dynamic Island, Shortcuts, Siri, and reminders.
- Verify signed upgrade over the previous Shop Clock, original pairing and queued actions against a non-production portal. Verify APNs lane and push-to-start with existing authorized credentials.

Setup and device steps are in [the iOS README](../../ios/README.md). The [progress log](PROGRESS.md) records actual measurements and blockers.
