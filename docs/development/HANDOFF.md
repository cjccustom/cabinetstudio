# Desktop handoff — consultation readiness (urgent)

- **Branch:** `sprint/consultation-ready`.
- **Base:** c7a34ca.
- **Not merged, not deployed.** No customer data is in the repository; the owner's project was handled privately.

## Done

`scripts/consultation-packet.ts` builds an offline packet from a job's `Cabinet Studio design.json` and its sent proposal:

| File | What it is |
|---|---|
| 1 | The proposal as sent: a byte-for-byte copy (checked by hash) and a PDF of it |
| 2 | The customer drawing set (the existing `customerSet`) |
| 3 | A worksheet for the Pencil |
| 4 | Site photos |
| Backup | The design as sent |
| Manifest | The hashes of the design and proposal |

- **The worksheet:** read-only design summary; visit notes; selections; field dimensions; utility locations (the meeting screen's kinds); the site checklist (the meeting screen's `siteChecks`); follow-ups; sketch.
- **Nothing is recalculated:** the price and scope are referenced from the sent proposal only.

## Why PDFs

iPad Files opens PDFs offline and supports Pencil markup. HTML opened from Files doesn't run scripts, so a local web app isn't dependable offline. Online, the existing Meeting screen records notes, measurements, site checks and photos into the job.

## Tests

| Test | Result |
|---|---|
| `check:consultation-packet` | 6 (fictional data) |
| `tsc` | clean |

**Not verified:** a physical iPad. The owner opens the files there.

## Owner steps

1. Save the four PDFs to Files and keep them available offline.
2. Mark up the worksheet at the visit.
3. Afterwards, enter the notes in the Meeting screen, or keep the marked-up PDF in the client folder.
4. Any change becomes a revised proposal; v1 stays as sent.

Preserved: CS-623 to CS-626, 7A and the other deferred work.
