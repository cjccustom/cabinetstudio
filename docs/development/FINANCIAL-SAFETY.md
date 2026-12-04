# Financial safety requirements — mandatory release gate

Owner approved the following safeguards on 2026-12-04. These are requirements, not a claim of deployed enforcement. Apply to all AI bookkeeping clients, including ChatGPT, Claude and Codex.

## Hard boundary
- Accounting records only. No actual movement of funds, ACH, wires, bill pay, card charges, refunds, withdrawals, payment initiation or bank-login automation.
- No bank credentials, payment credentials, bank sessions, or raw OAuth tokens exposed to agents. No direct bank connections or credential collection. Reconciliation uses owner-provided statements/CSV and authorized accounting reads.
- Do not request payment-processing or bank access scopes. Inventory actual granted scopes and existing tools; flag excess privileges for owner review, do not change live permissions without separate approval.
- Preserve existing separately authorized customer portal invoice/payment-recording workflows; do not expose payment initiation or payment endpoints to bookkeeping agents. Recording a payment is not permission to initiate one.

## Enforcement
- Server-side default-deny operation and endpoint allowlists; narrowly typed accounting read/propose/execute tools, no generic HTTP proxy, arbitrary query/write payloads, or agent-controlled destinations. Deny payment, banking, credential and administrative operations even if requested in an approval.
- Separate read/propose/execute capabilities; bind company, environment, exact transaction revision, exact allowed changes and single-use owner approval. No agent self-approval. Keep writes off by default and fail closed on missing policy or authorization.
- Only approved recategorization of existing posted records in the current write milestone. No create/delete, changes to amounts, bank account, payment details, reconciliation status or other unrelated fields. Future accounting operations require separate explicit design and approval.
- Filed periods and reconciled records protected; uncertain tax effects require accountant review. No override of closing-date controls.
- Independent verification, idempotency, concurrency protection, uncertain-outcome reconciliation, redacted audit logs and owner-controlled emergency write disable/revocation. No financial data or secrets in public repository.
- Browser workflows limited to authorized QuickBooks accounting pages and actions; no bank websites or payment flows, no arbitrary navigation or access to unrelated logged-in tabs. If browser tooling cannot enforce scope, do not use it for financial automation. Agent instructions alone are not a security boundary.

## Acceptance tests before production
Use synthetic fixtures and isolated sandbox only. Demonstrate rejection of payment and bank endpoints, arbitrary destinations, injected payloads, cross-company/environment operations, missing/expired approvals, self-approval, unauthorized fields, replay, concurrent execution, closed/reconciled records and disabled writes. Verify no outbound requests or mutation on rejected operations; test redaction and kill switch. Demonstrate permitted read/propose and approved recategorization still work. Document actual scopes, tool exposure, server enforcement and residual risks for each client. No live writes, permission changes, merge or deployment without separate owner approval.

Integrate into 7C commissioning and subsequent reconciliation work; production acceptance requires independent review of implementation and evidence.
