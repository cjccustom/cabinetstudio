# Test results

Commit `132cd4a` (the app's code identical to `cfb5be6`, where it ran; only the packaging scripts and documents changed since), run 2026-11-28T13:05Z in a Linux container (Chromium, software rendering). Fictional data only; the portal runs in memory; nothing reaches QuickBooks, Dropbox or a client.

| Suite | What it covers | Result | Time |
|---|---|---|---|
| `tsc -p .`, `check:portal` | Type checks of the app and the portal | 0 and 0 type errors | |
| `test` | The model: cabinets, parts, quotes, drawings basics | All model checks passed | 4 s |
| `check:audit` | Audit findings from the original review | All 100 audit checks passed | 1 s |
| `check:failures` | Portal failure handling, key rotation | All 22 failure checks passed | 0 s |
| `check:design` | Design rules, alternatives, assemblies, locks | All 72 design checks passed | 1 s |
| `check:drawings` | Drawing sets, sheets, revisions, scales | All 43 drawing checks passed | 1 s |
| `check:phase4` | Business records: ledger, receivables, procurement, capacity, decisions, backups | All 93 phase 4 checks passed | 1 s |
| `check:business` | Finance baseline, expansion, owner time, pipeline, orders, finance connector | All 97 business checks passed | 0 s |
| `check:clock` | Shop Clock: authority, offline ops, reconciliation, kiosk API | All 92 clock checks passed | 1 s |
| `check:phase5` | Rendering looks, presentation data and privacy, sales record, furniture, choices in proposals | All 76 phase 5 checks passed | 2 s |
| `check:portal5` | Portal showroom: approvals, versioned selections, change orders, reconciliation, isolation, phone | All 45 showroom checks passed | 1 s |
| `check:phase6` | Phase 6: review findings P5-01..08, bed and case engineering, joinery, components, exploded geometry, outlines, templates | All 54 phase 6 checks passed | 0 s |
| `check:browser` | Saving and loading in a real browser, schema | All 16 browser save checks passed | 107 s |
| `check:browser-design` | Measured drawing QA in a browser | All 15 browser design checks passed | 68 s |
| `check:kiosk` | Shop Clock kiosk in a browser | All 18 kiosk checks passed | 17 s |
| `check:browser-clock` | Shop Clock in the app, moving it to the portal | All 13 app clock checks passed | 8 s |
| `check:browser-present` | Presentations: cleared alternatives, package offline, phone, PDF, print, Present mode | All 25 presentation checks passed | 49 s |
| `check:browser-2d` | No WebGL: 2D stand-ins, editing, every tab, furniture, Present mode | All 15 no-WebGL checks passed | 23 s |
| `rehearsal` | End to end: portal publish, sign, signed copy; every tab of the built app | Rehearsal passed | 142 s |
| `review:check` | The review package: samples, simulated portal, 2D copy, portal demo, phone | All 15 review build checks passed | 115 s |

## Performance (`npm run bench`, milliseconds per run, median; software, not the owner's hardware)

```
Project	Cabinets	File KB	Open	Quote	Checks	Checks ×5 panels	Fingerprint	Sheet layout	Shop drawings	Customer drawings
Sample kitchen	11	5	0.1	13.9	4.5	3.9	0.3	5.1	75.5	17.2
Three rooms	33	12	0.1	50.3	12.5	7.9	0.7	20.9	57.9	92.3
Stress (5x cabinets)	55	18	0.1	73.9	68.2	72.0	0.9	33.4	409.0	95.6
heap used 36 MB
```

Rendering speed, GPU memory, and render cancellation on real hardware weren't measured here: they need the owner's MacBook Air (see the Phase 6 report).
