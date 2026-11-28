# Master roadmap

Baseline: Phase 6 source archive, 132cd4a. Status is implementation evidence, not acceptance. Original audit identifiers retained where known. The detailed Phase 5/6 requirement rows in `reference/phase-6-requirements-matrix.md` remain part of this roadmap; its author-reported status is superseded by independently observed issues in ISSUE-REGISTER.md. `reference/original-audit-phase-2.md` retains original A–K requirements. No item is removed simply because a later phase began.

| Area | Existing implementation (reported/source) | Remaining / acceptance |
|---|---|---|
| A engineering/release | Multi-room measurements, versioned approvals, fingerprints, G-code preflight, tool validation | CS-606 hardware gate; CS-608 collisions; CS-609 approval version; verify cabinets/actual plywood; machine-specific controller validation deferred |
| B reliability | Dropbox conditional saves and version history, conflict detection, fallback labels, recovery copies, backups, newer schema read-only, partial save recovery | Live restore, conflict and rollback rehearsal; non-atomic fallback limitation; local storage capacity/IndexedDB reconsider at larger files; security/auth scope |
| C1–C7 design | Group properties, match, arrange, assemblies, locks, alternatives, command search | End-to-end real usage; resize/lock/detach/shared trim; undo; 2D-specific match/align/distribute |
| D1–D6 drawings | QA, job revisions, orphan edits, installation sets, scale, partial templates | Actual letter/tabloid print; template sheet coverage for shop/furniture, configurable standards/default scales/title fields; drawing-only revision integrity |
| E rendering | Physically based materials, cameras, lighting presets, AI labeling, model imagery, batches | Per-component grain and veneer, interior lighting, furniture hardware, photo perspective/scale, active cancellation, GPU/memory testing, image provenance throughout |
| F furniture | Tables, benches, beds, cases, custom parts, joinery, rough stock, exploded drawings/DXF | CS-601–604 manufacturing correctness first; reusable standalone components, per-component materials, parametric connections, individual machining and grain, actual frame/panel parts, additional sections/details, internal engineering cost estimates; no structural certification |
| G1–G4 CRM | Dashboard, stages, activity, decision records/deadlines, pipeline | Verify actual job flows; navigation and settings consolidation proposed; tablet consultation testing |
| H1–H6 portal | Formal approvals, selection versions, change-order reconciliation, timeline, actions, care/warranty, isolation, headers | Independent live security/sandbox and simulated workflows, drawing-version gate, visual alternatives, stage hierarchy, scheduling clarity; verify P5-01–08 fixes |
| I1–I5 finance | Cost ledger, receivables, payables, forecast, labor calibration, price statuses/dates, read-only finance connector | CS-605 transparent cost breakdown; missing price vs incompatibility; dates/source coverage; real data reconciliation; owner approves standards; QuickBooks bookkeeping backlog |
| J1–J4 production | Capacity, lead times, purchases, manufacturing-only orders | J3 part/cabinet tracking, J4 remakes, labels, machine commissioning deferred |
| K1–K2 performance | Model benchmarks, 2D fallback, browser suites (reported) | Complete continuous workflows A–D, startup/frame/render/memory metrics, hardware and tablet checks |
| Shop Clock | Durable Object authority, kiosk, offline ops, reconciliation, detection, native Swift source | Compile/run iPhone, pair kiosk, cross-device offline checks, Apple push and TestFlight; independent track |
| Phase 5 presentation/sales | Authorized alternatives, offline HTML, print/PDF, comparison pricing, presentation logs | CS-610 PDF layout/visual coverage; revision ID, true visual alternatives on portal, interactive 3D, privacy checks, sale metrics need real data |
| Phase 6 review support | Source and fictional benchmark exports, 2D mode, reported regressions, matrix | CS-607 metadata; fix fixtures; independent interactive testing and regression execution |

## Release milestones (proposed)
1. Recover source/history and preserve original archives; keep existing production unchanged.
2. Resolve release integrity and furniture BOM defects in small packages (see CURRENT-SPRINT.md and BACKLOG.md).
3. Reproduce engineering benchmarks, acceptance workflows and owner hardware tests. Address customer-facing defects and high-risk gaps.
4. Establish approved stable release, rollback plan and known limitations. Incomplete furniture types may remain explicitly non-manufacturing-ready if owner accepts constrained release.
5. Only then expand bookkeeping/operations/marketing; machine-specific work follows purchase/commissioning.

Pricing policy: no automatic selling-price changes when manufacturing methods improve. Financial data is QuickBooks system of record; live accounting writes excluded from development tests.
