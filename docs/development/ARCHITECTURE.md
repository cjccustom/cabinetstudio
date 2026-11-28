# Architecture reference

Source tree at 132cd4a (sanitized export). This is a compact navigation reference, not a redesign mandate.

| Layer | Paths / role |
|---|---|
| App | React/TypeScript/Vite, `src/App.tsx`, `src/ui/`, Zustand store in `src/store.ts` |
| Design and engineering | `src/model/parts.ts`, `layout.ts`, `assembly.ts`, `alternatives.ts`, `rooms.ts`, `validate.ts`, `revisions.ts`, `release.ts` |
| Furniture | `src/model/furniture.ts`, `tableParts.ts`, `bed.ts`, `casePiece.ts`, `joinery.ts`, `pieceEngineering.ts`; component authority currently inconsistent, see CS-601–604 |
| Pricing and hardware | `src/model/quote.ts`, `hardware.ts`, `pricebook.ts`, supplier pricing modules; pricing separate from manufacturing costs |
| Drawings/exports | `src/drawings/`, `src/export/`, `src/model/presentation.ts`; customer data and production outputs must remain distinct |
| Graphics | `src/three/`, `src/graphics.ts`, `src/ui/Viewport.tsx`; 2D fallback is not a separate design model |
| Persistence | `src/dropbox.ts`, `jobFiles.ts`, `snapshots.ts`, `src/shop/`; local working copy, portal conditional writes to Dropbox, shared artifact store; fallback limitations |
| Portal worker | `portal/src/worker.ts`, `pages.ts`, `showroom.ts`, `store.ts`, `dbx.ts`, `qb.ts`, `qbreports.ts`, `fin.ts`; token-scoped client/finance access; separate from owner shop capability |
| Shop Clock | `portal/src/clockDO.ts`, `clockCore.ts`, `kiosk.ts`, `apns.ts`; Durable Object authoritative, per-device credentials, owner labor and CNC separate; `ios/` native companion |
| Tests/review | `scripts/check-*.ts`, `scripts/browser-*.ts`, `scripts/review/`; use package.json exact commands; simulated integrations in review archives |

Authority boundaries: QuickBooks remains accounting system of record; Dropbox job files retain revisions; portal stores customer state and clock authority; owner-controlled pricing standards; customer approvals bound to design and applicable published drawing set. No real secrets in source exports. Release must not depend on the alternative merely displayed on screen. Proposed correction: one authoritative physical component/placement definition should derive manufacturing, hardware, drawing, quote-cost and export outputs; selling price remains separately governed.

Deployment: source archive omits git history and build outputs; actual live deployment state not verified. Recover repository when authorized access returns; never blindly overwrite history. Preserve production tag/build and rollback before approved deployment. Source export substitutes non-live addresses and email, so do not deploy it directly.
