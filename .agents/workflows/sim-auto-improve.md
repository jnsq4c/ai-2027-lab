---
description: Bounded, score-gated autonomous hill-climbing loop (/sim-auto-improve) that iteratively implements, gates, validates, and keeps or reverts simulation realism improvements.
---

# Autonomous Simulation Improvement Loop (`/sim-auto-improve`)

Closed-loop hill-climbing workflow built on `/sim-realism-auditor`, `/sim-change-gater`, and `/sim-validate-run` to continuously implement, validate, and keep/revert simulation improvements under strict scientific and budget guardrails.

## Operating & Budget Caps (Strict)

- **Branch Isolation:** Always work on a dedicated feature branch `auto/sim-improve-<YYYYMMDD-HHMM>` branched from current `HEAD`. Never commit directly to `main` and never auto-push.
- **Iteration & Spend Caps:**
  - Default `MAX_ITERATIONS = 3` (hard max `5`).
  - Default `MAX_SESSION_BUDGET_USD = $1.00`.
  - Before starting any iteration, check cumulative session spend from `run-validation-swarm.mjs` outputs; **stop immediately** if remaining budget `< $0.25`.
- **Early Stopping:** Stop immediately if:
  1. `2` consecutive iterations are `DISCARDED` or `REJECTED_BY_GATER`, OR
  2. Target quality ceiling is reached: Verifier = `PASS`, Realism `>= 9.2/10`, Entropy Health = `HEALTHY`, and `0` `Broken Sim Assumption` benchmark divergences remain.

---

## Per-Iteration Loop (Repeat up to `MAX_ITERATIONS`)

Initialize `ACTIVE_BEST_RUN` from the latest passing validation run (e.g., `data/validation-runs/run-20261226-1939-ebf012a.json` + its report) and record `ITER_START_SHA = git rev-parse HEAD` before each iteration:

1. **Select 1 High-Leverage Candidate:**
   - Read `<sim-root>/docs/REALISM_AUDIT_LOG.md` and `<sim-root>/docs/LATEST_VALIDATION_REPORT.md`.
   - Pick **1** `OPEN` item (never already marked `APPLIED_VERIFIED`, `DISCARDED_NO_LIFT`, `REVERTED_REGRESSION`, or `REJECTED_BY_GATER`), prioritizing items that directly address a `DIVERGED (Broken Sim Assumption)` benchmark, a `Convergence Flag`, or a clear voice/realism gap.
   - Skip or narrow any item that risks breaking CEO blindness (e.g., scope any hard-output comparison strictly to post-hoc diagnostics or Blind Audit only).
   - If no remaining `OPEN` item addresses the active `Broken Sim Assumption` or `Convergence Flag`, log 1 concrete mechanistic candidate in `REALISM_AUDIT_LOG.md` first and select it.
2. **Implement Isolated Change:**
   - Implement that single hypothesis cleanly in `<sim-root>` using strictly mechanistic changes (incentives, survival stakes, persona micro-state, stochastic shocks, or channel-appropriate templates—never outcome-hinting or benchmark constants).
3. **Static Gate (`/sim-change-gater`):**
   - Run `/sim-change-gater` (independent skeptical pass verifying build/typecheck, replay schema, CEO blindness, and the Gate 2 Mechanistic-Only rule). Allow at most `1` `REVISE` retry.
   - If `REJECT & REVERT`, revert modified code files to `ITER_START_SHA` (`git checkout <ITER_START_SHA> -- <modified-code-files>`), mark the item `REJECTED_BY_GATER` in `REALISM_AUDIT_LOG.md` with the reason, commit the log update, and move to the next iteration.
4. **Live Validation (`/sim-validate-run`):**
   - Run `node <sim-root>/scripts/run-validation-swarm.mjs` (default 8-run sweep, `~$0.20`) and compare against `ACTIVE_BEST_RUN`.
5. **Keep-or-Revert Fitness Decision:**
   Evaluate the candidate run against `ACTIVE_BEST_RUN`:
   - **Hard Veto (Immediate Revert):**
     - Verifier Verdict != `PASS`, OR any deterministic integrity check fails, OR
     - Any benchmark that was `MATCH` in `ACTIVE_BEST_RUN` regresses to `DIVERGED`, OR
     - Realism Score drops by `> 0.3` or AI-slop hits increase above `0`.
   - **Promote (`KEEP`):** Must pass all Hard Vetoes AND achieve at least ONE verifiable lift:
     - **Benchmark Lift:** Net increase in `MATCH` count, OR a `DIVERGED (Broken Sim Assumption)` metric moves `>= 25%` closer to its empirical band without worsening other benchmarks; OR
     - **Entropy Lift:** Entropy Health improves (e.g., `MODERATE_CONVERGENCE` → `HEALTHY`) or deterministic convergence flags decrease while maintaining Realism `>= ACTIVE_BEST_RUN - 0.1`; OR
     - **Realism Lift:** Realism Score increases by `>= +0.2` with no drop in benchmark matches or entropy health.
   - **If `KEEP`:**
     - Mark the item `APPLIED_VERIFIED` in `REALISM_AUDIT_LOG.md` with exact before/after metrics.
     - Update `ACTIVE_BEST_RUN` to this new run.
     - Commit all changes on the feature branch: `sim(auto): keep AUD-NNN — <concise metric lift>`.
   - **If `DISCARD` (No Lift or Hard Veto):**
     - Revert **only code/config files** back to `ITER_START_SHA` (`git checkout <ITER_START_SHA> -- <modified-code-files>`), keeping the immutable run artifact in `data/validation-runs/` and report in `docs/validation-reports/` intact.
     - Mark the item `DISCARDED_NO_LIFT` (or `REVERTED_REGRESSION`) in `REALISM_AUDIT_LOG.md` with exact metric deltas so future passes never retry it, and commit the log update: `chore(audit): record discarded AUD-NNN`.

---

## Final Session Ledger (Output in Chat)

After the loop halts, output:
1. **Keep/Revert Ledger Table:** `Iter | Item ID | Hypothesis | Gater | Verifier | Realism (Δ) | Entropy | Benchmarks (M/P/D) | Cost | Decision (KEEP/REVERT)`
2. **Net Baseline Delta:** Starting baseline vs. Final `ACTIVE_BEST_RUN` across all scenarios and benchmarks.
3. **Total Spend & Branch Status:** Exact cumulative USD cost, exact kept commit hashes on the feature branch, and whether `$0.00` pre-baked replays in `data/replays/` are now stale and ready to re-bake.
