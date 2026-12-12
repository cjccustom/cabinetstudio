# Cabinet Studio shared exchange

This directory owns CSX validation and review, the exchange workspace and its identity registry, RoomPlan normalization, scan-to-design and their shared fixtures and tests. `PROVENANCE.json` records the initial import from the mobile checkpoint. The desktop’s TypeScript declarations sit next to the `.mjs` entries they describe, so ordinary module resolution finds the types without a second module tree. Change declarations with the contract they expose.

The W9 desktop app calls the same modules through read-only filesystem shims in `src/exchange/node/`. Issue and archive writes use the native Exchange Desk or the standalone Node workspace adapter. The desktop app consumes the archive through its W9 port. Native iOS, Swift Exchange Desk and isolated sync-lab sources stay on the mobile development branches.

Run these checks before changing a shared API, its interpretation of a package, or its fixtures:

```sh
node --test mobile-exchange/adapter.test.mjs mobile-exchange/desktop/workspace.test.mjs mobile-exchange/scan-to-design/*.test.mjs
npm run check:exchange
npm run check:e2e
```

A wire-format or measurement change also needs the mobile Swift-to-Node return check. A browser projection or approval-flow change needs the W9 browser exchange gate. Keep source checkpoint and import evidence in the [integration handoff](../docs/development/W9-INTEGRATION-HANDOFF.md).
