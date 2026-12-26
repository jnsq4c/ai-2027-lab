---
name: sim-validate-run
description: Runs a fresh post-major-fix simulation test sweep and 6-agent parallel validation swarm (verifier, reporter, improvement, realism, entropy, real-world benchmark comparator) under a $0.50 hard cap.
---

# Sim Validate Run (`/sim-validate-run`)

Follow the full procedure in `.agents/workflows/sim-validate-run.md`:

1. Confirm `/sim-change-gater` passed (`APPROVE`) first.
2. Execute `node <sim-root>/scripts/run-validation-swarm.mjs` (default 8-run sweep under `$0.50` cap, or `--full` for 16 runs when requested).
3. Present the synthesized 6-agent Validation Report from `<sim-root>/docs/LATEST_VALIDATION_REPORT.md` directly in chat with exact USD cost and a 1-line prompt for applying the top fixes (e.g., *"Apply #1 and #2"*).
4. Stop after reporting—never auto-mutate code or auto-retrigger another test run in the same turn.
