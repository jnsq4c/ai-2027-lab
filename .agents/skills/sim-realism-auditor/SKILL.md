---
name: sim-realism-auditor
description: Active simulation realism auditor that checkpoints the repo, diagnoses gaps across 5 realism lenses, directly implements the top 1–2 high-impact upgrades, and hands off to /sim-change-gater for adversarial validation.
---

# Simulation Realism & Integrity Auditor (Active Mutator)

Run this 2-agent **Autonomous Auditor → Adversarial Gater** loop after changes to any simulation directory. Instead of passively logging proposals, this skill diagnoses the highest-impact realism gaps, implements the top 1–2 upgrades directly, verifies the build, and hands off to `/sim-change-gater` for binding approval or rollback.

## Operating Guardrails (Strict)

- **Dynamic Scope (`<sim-root>`):** Detect the modified simulation directory from `git status` / `git diff` (e.g., `experiments/NN-short-name/` in a monorepo, or `.` in a standalone simulation repo). If the working tree is clean, target the most recently modified simulation folder and audit its core engine, prompt builders, and persona files directly.
- **Checkpoint First:** Before making any edits, record the current `HEAD` commit hash (or create a clean pre-audit checkpoint commit on the active working branch—**never** auto-push to `main`).
- **No Infinite Loops:** Run at most **1 audit pass per user turn** (plus at most **1 targeted `REVISE` retry** if requested by `/sim-change-gater`).
- **`$0.00` Audit Spend Rule:** Keep `$0.00` API spend during the audit itself unless the user explicitly enables live micro-rollout gating. If prompt or engine changes make pre-baked replays stale, flag them in the handoff instead of auto-rebaking.
- **Hard Boundaries (Protected):**
  - Never overwrite or modify historical A/B baseline snapshots (e.g., `sweep_v1_0.json`, `benchmarks/*/results.json`).
  - Never inject external ground truth / market odds into agent prompts or break observer-only information asymmetry (Private DMs, hidden ballots, secret rationales).
  - Never auto-push directly to `main`.

---

## Phase 1: Baseline Check & 5-Lens Realism Audit

1. **Record Pre-Audit Checkpoint:**
   - Capture `git rev-parse HEAD` (and verify clean or explicitly scoped working tree on the active branch).
2. **Baseline Integrity Scan:**
   - Check build/typecheck (`tsc && vite build` if present), `node scripts/validate-replays.mjs` (if present), and scan for hardcoded secrets or `.env` leaks.
3. **5-Lens Realism Audit:** Inspect the latest `git diff` (or core simulation files on a clean tree), prompt builders, persona definitions, and engine through five lenses:
   - **Persona Depth & Micro-State:** Concrete stakes, constraints, relationship/trust matrices, rolling personal memory, channel-scoped vernacular (avoid flat adjective bios).
   - **Environment & Hard Constraints:** Missing "parking valves," finite resource/time bottlenecks, competing external offers, asymmetric information, omitted-variable traps.
   - **Calibration Math & Variance:** Guard against Law-of-Large-Numbers tail collapse (missing correlated org/electorate shocks) and unbounded linear factor stacking (missing `tanh`/logistic saturation).
   - **Interaction Depth & Emergent Dynamics:** Alliances, grudges, public-vs.-private contradiction tracking, adaptive behavior under survival pressure (e.g., Goodhart gaming).
   - **Anti-Slop & Voice Fidelity:** Eliminate stiff AI-isms (*"I appreciate the transparency"*, *"moving forward"*, *"let's align offline"*, *"delve"*, *"synergies"*) and same-model voice collapse.

---

## Phase 2: Active Implementation (Top 1–2 Upgrades)

- **Active Edit Authority:** Unless the user explicitly asked for `"report only"`, **directly implement the top 1–2 highest-impact realism upgrades** in `<sim-root>` (prompt builders, persona micro-state, ambient templates, interaction rules, or bounded environment/calibration tweaks), plus any safe integrity/voice fixes uncovered in Phase 1.
- **Local Verification Before Handoff:**
  - Run the project typecheck/build (`tsc && vite build` if present) and `node scripts/validate-replays.mjs` (if present).
  - Confirm zero new secrets, zero broken schemas, and zero edits to historical A/B baseline files.
- **Log Remaining Proposals:** Any lower-priority gaps not implemented in this pass may be appended as `OPEN` in `<sim-root>/docs/REALISM_AUDIT_LOG.md` (max 2–3 net-new items, no duplicates).

---

## Phase 3: Mandatory Gater Handoff (`/sim-change-gater`)

Immediately after applying edits and passing local build verification, **automatically invoke `/sim-change-gater`** (preferably via an independent subagent pass with skeptical reviewer framing) and pass:
1. **Pre-audit checkpoint hash** (`HEAD` before auditor edits)
2. **Modified files & realism hypothesis** for each change (what blind spot it fixes and expected directional lift)
3. **Full `git diff`** of the auditor's edits

### Handling Gater Verdict
- **`APPROVE`:** Keep edits, mark implemented items `APPLIED` in `<sim-root>/docs/REALISM_AUDIT_LOG.md`, and present the compact **Auditor + Gater Handoff Summary**.
- **`REVISE` (Max 1 Retry per Turn):** Apply one targeted fix pass addressing the exact file/line notes returned by `/sim-change-gater`, re-verify build, and re-invoke `/sim-change-gater` once.
- **`REJECT & REVERT`:** Ensure edits are reverted back to the pre-audit checkpoint (`git checkout -- <files>`), record the rejected attempt as `REVERTED` in `REALISM_AUDIT_LOG.md` with the gater's rationale, and report the failure clearly.
