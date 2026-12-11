# Codex's mobile exchange modules (vendored for W9)

Copied unchanged from Codex's checkpoint `31594d1` (`mobile-exchange/` on `origin/mobile/m3d11-device-commissioning`); the hashes are in `PROVENANCE.json` and `npm run check:exchange` compares them. They are the single implementation of the CSX package format, the identity registry and return review. The desktop does not reimplement any of it.

- `adapter.mjs`: package reading and validation, return review and approval.
- `desktop/workspace-identity.mjs`: the location registry (`identity.json`) and the issued archive's head.
- `desktop/workspace.mjs`: the exchange workspace commands (issue, add room, catalog, review, approve). Cabinet Studio Exchange on the Mac runs it under Node. The desktop app calls its read-only commands (`catalog`, `review`) in the browser, and `check:exchange` uses it under Node to make synthetic workspaces.
- `fixtures/`: Codex's fictional fixtures.
- `*.d.mts`: types written on the desktop side for the calls it makes. They are not part of Codex's code.

In the browser build, `node:*` imports resolve to `src/exchange/node/`: a read-only in-memory folder, SHA-256 and the globals the modules expect. Reading, checking and previewing work there. Every archive write (approve, issue, registry changes) throws, and is done in Cabinet Studio Exchange.

Native iOS and the Swift Exchange Desk sources stay on Codex's branches.
