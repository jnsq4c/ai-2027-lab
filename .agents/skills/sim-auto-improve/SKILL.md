---
name: sim-auto-improve
description: Bounded, score-gated autonomous hill-climbing loop that iteratively selects 1 OPEN realism gap, implements it mechanistically, gates via /sim-change-gater, validates live via /sim-validate-run, and keeps or reverts based on strict fitness criteria.
---

# Sim Auto-Improve (`/sim-auto-improve`)

Explicit opt-in autonomous improvement mode. Follow the complete hill-climbing procedure in `.agents/workflows/sim-auto-improve.md`:

1. Create an isolated feature branch `auto/sim-improve-<YYYYMMDD-HHMM>` from current `HEAD` (never commit directly to `main`, never auto-push).
2. Enforce strict caps: `MAX_ITERATIONS = 3` (hard max `5`), `MAX_SESSION_BUDGET_USD = $1.00` (stop if remaining `< $0.25`), and early stop on 2 consecutive discards/rejects or target ceiling (`Verifier = PASS`, `Realism >= 9.2/10`, `Entropy = HEALTHY`, `0` `Broken Sim Assumption` divergences).
3. Per iteration: pick 1 `OPEN` item → implement mechanistically → static gate via `/sim-change-gater` (max 1 `REVISE` retry) → live validate via `node <sim-root>/scripts/run-validation-swarm.mjs` → `KEEP` (`APPLIED_VERIFIED` + commit) or `DISCARD`/`REVERT` (revert code only, keep immutable run/report artifacts, log `DISCARDED_NO_LIFT` / `REVERTED_REGRESSION` / `REJECTED_BY_GATER`).
4. Output the Final Session Ledger (Keep/Revert table, Net Baseline Delta, Total Spend & Branch Status, and replay staleness flag).
