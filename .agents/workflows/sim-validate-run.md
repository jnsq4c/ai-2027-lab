---
description: Run a fresh post-major-fix simulation test sweep and 6-agent parallel validation swarm with real-world benchmark comparison.
---

# Post-Major-Fix Simulation Test Run & 6-Agent Validation Swarm (`/sim-validate-run`)

Run this workflow after `/sim-change-gater` approves a **major simulation fix** (core engine math, state deltas, scenario rules, persona/prompt architecture, incentive structures, or new mechanics).

## Preconditions
1. Confirm `/sim-change-gater` returned **`APPROVE`** on the active working branch.
2. Confirm the user did **not** pass `"skip validation"`, `"no live run"`, or `"$0 only"`.
3. Never auto-push to `main`.

## Execution Steps
1. Run the validation swarm script from `<sim-root>`:
   - Default (8 runs: 2 seeds × 4 core scenarios, `~$0.15–$0.22`, hard `$0.50` cap):
     ```bash
     node <sim-root>/scripts/run-validation-swarm.mjs
     ```
   - Full sweep (16 runs: 4 seeds × 4 core scenarios, only when explicitly requested with `--full`):
     ```bash
     node <sim-root>/scripts/run-validation-swarm.mjs --full
     ```
2. Verify immutable run output was written to `<sim-root>/data/validation-runs/run-<YYYYMMDD-HHMM>-<short-sha>.json` (never mutating `data/sweep_results.json`) and the report was written to `<sim-root>/docs/LATEST_VALIDATION_REPORT.md` + `<sim-root>/docs/validation-reports/`.
3. Present the synthesized 6-agent Validation Report directly in chat:
   - Verifier Verdict (`PASS | WARN | FAIL`)
   - Executive Scorecard (Baseline vs. New Run across scenarios)
   - Entropy Health & Deterministic Telemetry
   - Real-World Benchmark Scorecard (`MATCH | PARTIAL | DIVERGED`)
   - Exact Token & USD Cost Ledger (Sim + Swarm)
   - Top 3 Net-New Fixes synced to `docs/REALISM_AUDIT_LOG.md` with a 1-line reply prompt (e.g., *"Apply #1 and #2"*).
4. **Stop after reporting.** Do NOT auto-mutate code or auto-retrigger another test run in the same turn.
