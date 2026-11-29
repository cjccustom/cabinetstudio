# Current work package — 6.3: Manufacturing cost reconciliation

Status: in progress, approved by the owner 2026-11-29.

- **Base:** 418c2fc, the end of 6.2. CS-612, CS-615 and CS-616 are provisionally accepted, subject to final integration and physical manufacturing verification.
- **Branch:** `sprint/cost-reconciliation`.
- **Limits:**
  - do not merge or deploy;
  - no new financial integrations, bookkeeping automation, CNC functionality or unrelated features.

## Scope

1. **CS-605: manufacturing cost reconciliation.** A transparent, itemized reconciliation between the estimates, engineering-derived manufacturing costs, the job-cost ledger and profitability reports.
   - **Categories:**
     - sheet goods, solid wood, hardware and purchased components;
     - consumables and waste allowances, purchase taxes;
     - direct shop labor, installation labor;
     - subcontractors (finishing, electrical), delivery and other direct expenses;
     - allocated overhead.
   - **Totals:**
     - total estimated direct project cost and the customer selling price;
     - estimated gross profit and margin, and profit after allocated overhead.
   - What each total includes and excludes is stated, with nothing double-counted.
   - Engineering-derived furniture costs are reconciled with the selling estimates without changing the selling-price standards.
2. **CS-613: missing prices.**
   - Missing prices can't silently produce apparently complete costs or profit.
   - Genuine zero cost, customer-supplied, intentional exclusions, allowances and unknown prices are told apart.
   - Known subtotals are shown, and incomplete figures are identified prominently.
   - No invented supplier prices.
3. **CS-607:** correct the outdated build and branch metadata.
4. **Carried in from the owner's CS-612 instruction:**
   - Blum Tandem 563H and 563F from Blum's published data, the default for all furniture drawers;
   - furniture slide defaults configurable through shop standards, not tied to inset or overlay.
5. **Register:**
   - CS-617 (pull hole spacing), retained;
   - also retained: verification of shop-built undermount drawer machining, physical sheet nesting and specialized cabinetry configurations.

## Acceptance

- **Benchmarks:** a readable cost reconciliation for all ten, with independently reproducible arithmetic.
- **Tests:** incomplete prices, customer-supplied materials, subcontracted finishing, purchased and shop-built drawer boxes, labor cost against billing rates, overhead allocation, and mixed cabinetry and furniture projects.
- **Unchanged:** existing selling estimates and signed agreements.
- **Process:** targeted regression tests; update the issue register, verification register and PROGRESS.md.
- **Delivery:** a single downloadable ZIP with the change report, sanitized source, incremental bundle, patches, updated fixtures and verification evidence. Stop when complete.
