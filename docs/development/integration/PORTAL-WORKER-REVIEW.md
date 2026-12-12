# Combined portal worker: security, migration and rollback review (CS-660)

This answers the brief in [PORTAL-COMBINED-REVIEW.md](../PORTAL-COMBINED-REVIEW.md) (Codex) for the parts the desktop owns (finance route, ledger binding, migration manifest) and records the combined runs. It is separate from the desktop release. Nothing here has been deployed, and the production worker, its Durable Objects, KV and secrets were not touched. Only `portal/` code was compared, combined in a scratch worktree and tested with fictional data.

| | Commit | Portal changes since `main` (`1f2f6b1`) |
|---|---|---|
| Desktop (`integration/w9`; its portal is unchanged from `a849fb4`) | this branch | `fin.ts`, `finPolicy.ts`, `recat.ts`, `recatDO.ts` (recategorization review and ledger, 7B), `showroom.ts`, `pages.ts`, `store.ts` (Env), `worker.ts` (+12 −1) |
| Codex (`origin/mobile/m3d11-device-commissioning`) | `31594d1` | `clockDevices.ts` (new), `clockDO.ts`, `clockCore.ts`, `apns.ts` (durable replay and device authorization, APNs off the request path), `worker.ts` (+20 −18) |

`integration/w9` deliberately carries the desktop's portal only. The combined worker is a reviewed patch, `portal-combined-worker.patch` in this folder. It applies cleanly to `integration/w9` and lands with Codex's other portal files only when the owner approves step S3.

## 1. Combining

- **The only file both sides changed:** `worker.ts`. A three-way merge (base `1f2f6b1`) has no conflicts because the hunks don't overlap. The desktop adds the `/fin/review` route and the `RecatLedger` export; Codex threads `ctx.waitUntil` through `rpc` and `tool` into `clockCall`.
- **Files only one side changed:** taken as they are.
- **Codex's clock test scripts:** taken from `31594d1` for the trial (`check-clock.ts`, `clock-fixture-store.ts`, `browser-clock.ts`, `browser-kiosk.ts`, `review/runtime.ts`, `check-clock-commissioning.mjs`). The desktop never changed them.

Tests on the combined tree (scratch worktree from `integration/w9` plus Codex's portal files and the merged `worker.ts`):

| Check | Result |
|---|---|
| `check:portal` (worker type check) | clean |
| `check:clock` | 114/114 |
| `check:browser-clock` | 13/13 |
| `check:portal5` (showroom) | 46/46 |
| `check:bookkeeping`, `check:expense-review` (recategorization ledger and review) | 193, 40 |
| `node scripts/check-clock-commissioning.mjs <miniflare>` (Codex's local Workers-runtime pass, Miniflare 3) | all PASS: SQLite rollback and replay after restart; revoked credential denied; replay after re-pairing keeps IDs; APNs routed per device; clock reads and revocation complete while APNs delivery is blocked; a late push-to-start doesn't restore a revoked route |
| `check:kiosk` | **fails at `31594d1`** with `ReferenceError: m is not defined` (`browser-kiosk.ts` line 106). Codex's change replaced the local map with `clockFixtureStore()` but the forgotten-timer step still writes `m`. With `const m = store.m;` after the store line: 18/18. A test-script defect, not a worker defect; handed to Codex (§6). The trial fix was not committed. |

## 2. Security

| Surface | Finding |
|---|---|
| Device authorization (Codex) | **Improved.** Device records move from KV into the `ShopClock` Durable Object's transactional storage, keyed by `sha256('cjc-clock:' + token)`, so no raw tokens are stored. Pairing codes are 8 characters from a 32-character alphabet (40 bits), live 15 minutes, with at most 20 outstanding. Failed pairings are limited per 15-minute window: 8 per source (hashed IP) and 100 in total. Device calls are restricted to an allowlist (`DEVICE_METHODS`), settings patches from devices are filtered (`DEVICE_SETTINGS`), and only iOS devices may register an APNs route. Authorization, ledger operations and revocation run in arrival order. |
| Error responses (Codex) | **Improved.** Unexpected errors return a generic message; only `ClockError` text reaches the client. |
| APNs (Codex) | **Improved.** Delivery runs on its own queue (`waitUntil`), so a slow or failing Apple endpoint no longer delays clock operations or revocation. The JWT is made from the existing `APNS_*` secrets. |
| `/fin/review` (desktop) | Owner-gated by the shop key (compared through `shopCode`; `SHOP_KEY_NEXT` is accepted during rotation). Pages are `no-store`, `noindex`, `frame-ancestors 'none'`, `nosniff`. Approving covers only the proposals and revisions shown. Writes to the real company stay **off** unless `RECAT_WRITES=on`, and any write is refused without `RECAT_LOCK_DATE` or for anything dated on or before it. ~~Residual risk: after sign-in the page puts the shop key in a hidden form field.~~ **Fixed in RC2** (`ownerSession.ts`): entering the key starts a 15-minute session, an HMAC-signed `__Host-` cookie (HttpOnly, Secure, SameSite=Strict) under a key derived from the SHOP_KEY, plus a CSRF token in each form. The key is never put back into a page. Changing the SHOP_KEY ends every session. Signing in decides nothing, even when the form carries an approval. The same applies to `/fin`, whose write switches it protects. `check:owner-session` 31/31. |
| `/fin/*` connector (desktop) | Read-only reports, unchanged by the combination. Propose and execute addresses are separate, and execute can't approve. |
| Combined `worker.ts` | The two sides' changes touch different routes and functions; neither weakens the other's checks. `clockApi` (kiosk and iPhone) and the MCP `clock_*` tools both pass through Codex's serialized Durable Object. |

## 3. Migration

1. **Durable Object migration (blocker for a combined deploy):** `portal/deploy-meta.json` declares only `clock-v1` (`ShopClock`) and the `CLOCK` binding on both branches. The desktop's `RecatLedger` needs a new migration tag adding it as a new SQLite class and a `RECAT` binding. Until then, the review route reports the ledger unavailable (`RECAT` is optional in `Env`). The migration is additive and is not reversed by a rollback (§4).
2. **Clock devices must be paired again (owner-visible):** Codex's worker reads devices only from Durable Object storage (`device:`). Devices paired under the current production worker are in KV (`clockdev:`), and no code copies them across. At cutover the shop tablet (kiosk) and the iPhone must each pair again. Codex's acceptance criteria and the Miniflare pass cover keeping queued clock operations across re-pairing. Keep the old KV records until the cutover is accepted (they are what a rollback would read), then delete them.
3. **APNs routes** re-register after pairing (Codex's `apns` device call); KV push tokens are no longer read.
4. **Clock ledger data:** no storage key renames in `clockCore.ts`. The changes add stricter validation (operation names, timestamps, types) and retryable storage failures in `sync`. Existing entries are read as before.
5. **Secrets and variables:** none new for the clock. The recategorization ledger reads `RECAT_WRITES` (leave unset: off) and `RECAT_LOCK_DATE` (required before any write). `keep_bindings` keeps KV, secrets and plain-text variables.

## 4. Rollback

- **Before deploying:**
  - export the clock (`clock_export`) and keep a KV backup of `clockdev:` and `clockpair:` keys;
  - note the current worker version;
  - prepare a **rollback build**: today's production code plus an inert `RecatLedger` export. Durable Object class migrations are forward-only, and a version that predates a migration can't be rolled back to directly. The rollback build returns to the old behaviour without undoing the migration.
- **Code:** redeploy the rollback build, or a previous version that already has the `RecatLedger` migration. The clock ledger lives in Durable Object storage and is kept across versions.
- **Devices:** a rollback returns to KV device records. Devices re-paired into the Durable Object are rejected by the old code and must pair again (the old KV records are still there if not yet deleted, but the devices now hold their new tokens).
- **Finance:** with `RECAT_WRITES` unset, nothing in QuickBooks changes, so a rollback has no financial effect.

## 5. Order (each step needs the owner's approval)

1. Codex fixes the `check:kiosk` script and confirms `31594d1` (or a later commit) as the portal source.
2. Apply `portal-combined-worker.patch` and Codex's portal files on an integration branch. Add the `recat-v1` migration and `RECAT` binding to `deploy-meta.json`. Run the checks in §1 again, including Miniflare.
3. Deploy to a fictional, isolated portal (Codex's commissioning lane), not production. Pair a test kiosk and a test iPhone, then run Codex's physical commissioning (§6).
4. Production deploy at a quiet time with the rollback build ready. Re-pair the tablet and the iPhone; leave `RECAT_WRITES` off.
5. After a week without problems, delete the old KV device records.

## 6. Against Codex's review gates (PORTAL-COMBINED-REVIEW.md)

| Gate | State |
|---|---|
| 1. Ownership and joint review | Desktop parts reviewed here (§2, §3.1, §3.5); clock parts reviewed for how they combine, the clock itself stays Codex's |
| 2. Disposable local harness | RC2: `scripts/rehearse-portal-migration.mjs` (Miniflare, fictional data, one persisted store) runs production `main`, then the combined worker, then a rollback build, then the combined worker again. Labor entries and totals are identical at every step. A production device must pair again after the upgrade. After a rollback the KV credential works again and a re-paired one is refused; after rolling forward the re-paired credential works again. 12/12. Earlier: done in part: Codex's Miniflare commissioning pass on the combined worker, and the Node suites with stubbed finance providers (`check:bookkeeping`, `check:expense-review`). **Open:** upgrade and restart from fixture exports with before/after labor totals, receipts and finance approval history, and a no-`RECAT`-binding run in Miniflare |
| 3. Forward repair and rollback | Written (§4) and rehearsed locally (gate 2). The proposed migration manifest is `portal-combined-deploy-meta.json` (adds `recat-v1`, `RecatLedger` and the `RECAT` binding), not applied. Miniflare doesn't enforce Cloudflare's migration tags, so the forward-only rule is from Cloudflare's documentation, not this rehearsal |
| 4. Separate approval request | This document; it authorizes nothing |

## 7. Handed to Codex

- `browser-kiosk.ts` line 106: `m` no longer exists; `const m = store.m;` after `const store = clockFixtureStore();` passes 18/18.
- Physical commissioning that only hardware can show stays with Codex: signed Release upgrade on a test iPhone, offline relaunch, queue retention across re-pairing, APNs and revocation on the Apple lane, and iPad installation. The desktop doesn't duplicate any of it, and none of it needs owner testing beyond re-pairing at cutover.
