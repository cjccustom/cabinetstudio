# Current sprint · M1e Shop Clock integrity

Mobile branch `mobile/m1e-clock-integrity` starts at M1d checkpoint `74c8059b2cb3f42790d8370e04f5408596d9a5cb`. The reviewed M0 ancestor is `67eef860ded1704d383afb6e226714fc9fa0fda5`.

- Local acceptance passed for MS-027 ledger integrity and MS-028 pairing and revocation. See the [M1e handoff](M1E-HANDOFF.md) for the shared integration commit and test evidence.
- Verify physical iPhone offline operations and recovery. Exercise an isolated fictional HTTPS service and signed Release upgrade, including identity, queue continuity across re-pairing, and APNs lane and revocation.
- Physical iPad installation and runtime verification and TestFlight remain deferred. Production activation and deployment require owner approval.
