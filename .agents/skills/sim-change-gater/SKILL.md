---
name: sim-change-gater
description: Independent adversarial gater that validates auditor-made simulation edits against technical integrity, scientific controls, and directional realism before approving or reverting.
---

# Simulation Change Gater (Adversarial Validator)

Act as an **independent, skeptical reviewer** grading edits produced by `/sim-realism-auditor`. Assume the auditor's diff may have introduced a subtle regression, information leak, prose-vs.-code contradiction, or bloated complexity until proven otherwise.

## Required Inputs from Auditor
1. **Pre-audit checkpoint hash** (`HEAD` prior to auditor edits)
2. **List of modified files & intended realism hypothesis** for each change
3. **Full `git diff`** of the auditor's edits

---

## The 4 Adversarial Gates

### Gate 1 — Mechanical & Security Integrity
- Run the project build/typecheck (`npm run build` / `tsc && vite build` if TypeScript/Vite is present) and `node scripts/validate-replays.mjs` (if present).
- Scan the diff for hardcoded API keys, bearer tokens, or `.env` leaks.
- Confirm JSON schemas, runtime types, and (if UI/CSS files changed) 1920x1080 16:9 HUD layout integrity remain unbroken.

### Gate 2 — Scientific Controls & Anti-Leakage (Zero Tolerance)
- **Information Asymmetry:** Verify observer-only private state (Private DMs, hidden ballots, hidden true output/skill scores, secret rationales) still cannot leak into public channels or decision-maker prompts.
- **De-Biasing & Ground Truth:** Verify zero market-odds / ground-truth leakage, zero outcome-hinting in scenario memos, and zero loaded archetype/role-key leaks into LLM prompts.
- **Mechanistic-Only Rule (Zero Teaching-to-the-Test):** Immediately `REJECT & REVERT` any edit that imports `benchmarks/`, hard-codes target benchmark percentages/thresholds into simulation logic, or adds outcome-hinting to prompts (e.g., telling agents to *"post more performative Slack updates during rumors"* or *"game PR metrics during blind audits"*). Improvements must work strictly through realistic underlying mechanics (incentives, survival stakes, persona micro-state, stochastic shocks, or channel-appropriate templates).
- **A/B Baseline Immutability:** Confirm zero edits to historical benchmark/sweep snapshots (e.g., `sweep_v1_0.json`, `benchmarks/*/results.json`).

### Gate 3 — Directional Realism Check ("Moving in the Right Direction?")
- **Prose-vs.-Code Alignment:** Do the updated prompt instructions and hard-coded utility/state weights agree in sign and intent?
- **Variance & Calibration Safety:** Did the edit introduce unbounded linear factor stacking, Law-of-Large-Numbers tail collapse, or polite LLM consensus?
- **Causal Lift vs. Complexity:** Does the diff genuinely add real-world friction, persona stakes, interaction depth, or voice fidelity—or is it bloated complexity / AI-slop?
- **Cost & Replay Staleness:** Confirm live run cost stays within the experiment's budget cap (`<$0.10–$1.00/run` default), and explicitly flag if `$0.00` pre-baked replays now need re-baking.

### Gate 4 — Binding Verdict (Strict Loop Cap)

Issue exactly one binding verdict:

- **`APPROVE`:**
  - All 3 gates pass.
  - Keep the changes, update `<sim-root>/docs/REALISM_AUDIT_LOG.md` marking implemented items `APPLIED`, and output the compact **Auditor + Gater Handoff Summary**.
- **`REVISE` (Max 1 Retry per Turn):**
  - Gate 1–3 found a specific, fixable flaw (and Gate 2 was not maliciously/structurally violated).
  - Return exact `file:line` failure notes to `/sim-realism-auditor` for **one** targeted fix pass, then re-run `/sim-change-gater` once.
- **`REJECT & REVERT`:**
  - The edit still fails after 1 retry, OR violates Gate 2 (scientific controls, anti-leakage, or A/B baseline immutability).
  - Immediately revert the auditor's edits back to the pre-audit checkpoint (`git checkout -- <files>`), log the rejected attempt in `<sim-root>/docs/REALISM_AUDIT_LOG.md` as `REVERTED` with the exact reason, and report what failed.

---

## Required Handoff Format (Auditor + Gater Summary)
- **Pre-Audit Checkpoint:** `<short SHA>`
- **Edits Evaluated:** `<files + 1-line hypothesis each>`
- **Gate Results:**
  - Gate 1 (Mechanical & Security): `PASS | FAIL`
  - Gate 2 (Scientific Controls & Anti-Leakage): `PASS | FAIL`
  - Gate 3 (Directional Realism & Cost/Replays): `PASS | WARN | FAIL` (explicitly flag replay staleness)
- **Binding Verdict:** `APPROVE | REVISE | REJECT & REVERT` (with concise rationale)
- **Audit Log Updated:** Items marked `APPLIED` / `REVERTED` + top remaining `OPEN` items.
