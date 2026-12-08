# 7C production commissioning checklist

Recategorization of posted purchases in the real company. **Each gate needs the owner's separate
approval.** Nothing here has been done in production. Sandbox and synthetic evidence:
SECURITY-REVIEW.md, SANDBOX-RUN.md.

## Gate 0: before anything is deployed

- [ ] SANDBOX-RUN.md section E complete, including the emergency stop with an approved proposal.
- [ ] Independent review of the implementation (`portal/src/finPolicy.ts`, `recat.ts`, `recatDO.ts`,
      `fin.ts`) and the evidence. FINANCIAL-SAFETY.md requires it for production acceptance.
- [ ] Integration gate on the release commit:
  - `npm run check:bookkeeping`, `check:portal`, `check:portal5`, `check:expense-review`;
  - the full suite (`npm test`, `npx tsc --noEmit -p .`).
- [ ] Merge order decided by the owner. `sprint/bookkeeping-7c` carries more than the bookkeeping work, so
      what is deployed is whatever is merged, not just 7C.
- [ ] Owner decision on the shop connector's `record_payment` and `qb_connect_link` (SECURITY-REVIEW §2).
      Leaving them as they are is acceptable: they are not exposed to bookkeeping clients.

## Gate 1: production configuration (owner, in Cloudflare; no writes yet)

- [ ] **`RECAT_LOCK_DATE`** (plain text, YYYY-MM-DD). It must be the latest of:
  - the end of the last filed tax year;
  - the last reconciled statement date of **every** bank and card account;
  - any period the accountant has adjusted.

  Without it, every proposal and write is refused.
- [ ] **`RECAT_WRITES`**: leave unset, so writes stay off.
- [ ] **Durable Object for the ledger.** `portal/deploy-meta.json` today binds only `CLOCK`, so production has
      no recategorization ledger and refuses (fail closed). The deploy needs the binding below and a one-time
      migration, prepared for review and not yet applied:

  ```json
  {"bindings":[{"type":"durable_object_namespace","name":"CLOCK","class_name":"ShopClock"},
               {"type":"durable_object_namespace","name":"RECAT","class_name":"RecatLedger"}],
   "migrations":{"old_tag":"clock-v1","new_tag":"recat-v1","new_sqlite_classes":["RecatLedger"]}}
  ```

  `deploy-portal.sh` then has to drop the migration once the worker's tag is `recat-v1`; today it checks
  `clock-v1`.

## Gate 2: deploy (owner approval; `scripts/deploy-portal.sh`)

- [ ] Note the current worker version in Cloudflare (Workers → cjc-portal → Deployments) for rollback.
- [ ] Deploy. Then check that the customer portal is unchanged:
  - a client page opens;
  - QuickBooks status reads connected;
  - the shop connector lists its tools.
- [ ] On `/fin`, existing addresses are listed. The read tools answer.
- [ ] Execute reports writes off (`RECAT_WRITES`).
- [ ] Propose a purchase dated on or before `RECAT_LOCK_DATE`. It is refused.
- [ ] Press **Emergency stop** on `/fin`. Execute says "emergency stop". Press **Allow** again.

## Gate 3: first live write (separate owner approval)

- [ ] Set `RECAT_WRITES=on`.
- [ ] Propose **one** small posted uncategorized 2026 purchase (one line, after the lock date).
- [ ] Owner approves it on `/fin/review`. Execute applies it once and verifies it.
- [ ] Owner checks it in QuickBooks:
  - the line's account is changed;
  - amount, date, payee and paid-from account are unchanged;
  - the audit log entry is there.
- [ ] Then batches of at most 25, each previewed and approved.

## Rollback and emergency

- Stop writes now: `/fin` **Emergency stop**. It takes effect at once in the company's ledger, and within
  about a minute everywhere.
- Revoke AI access: `/fin` **Revoke all**.
- Turn writes off: delete `RECAT_WRITES` in Cloudflare.
- Roll back the code: redeploy the noted previous version. The ledger's storage is kept.
- An applied recategorization is undone by proposing the reverse move (approved like any other) or by the
  owner in QuickBooks. It is never undone automatically.
