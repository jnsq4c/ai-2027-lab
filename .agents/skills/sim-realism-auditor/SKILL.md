---
name: sim-realism-auditor
description: Automatically audits simulation changes for technical integrity, scientific controls, calibration math, and real-world fidelity; applies safe fixes and logs prioritized realism upgrades.
---

# Simulation Realism & Integrity Auditor

Run this 4-phase audit loop after changes to any simulation directory to verify technical integrity, scientific controls, calibration math, and real-world fidelity—fixing safe issues automatically and logging high-impact realism upgrades without burning API credits or breaking A/B baselines.

## Operating Guardrails (Strict)

- **Dynamic Scope (`<sim-root>`):** Detect the modified simulation directory from `git status` / `git diff` (e.g., `experiments/NN-short-name/` in a monorepo, or `.` in a standalone simulation repo). If the working tree is clean (e.g., manual run or dry run), ask or target the most recently modified simulation folder and audit its core engine, prompt builders, and persona files directly.
- **No Infinite Loops:** Run at most **1 audit pass per user turn**. Auto-fixes applied during Phase 3 must NOT re-trigger the auditor.
- **`$0.00` Audit Spend Rule:** Never run paid LLM API calls, Monte Carlo sweeps, or replay re-bakes automatically during an audit. If prompt or engine changes make pre-baked replays stale, flag them in the handoff instead.
- **A/B Baseline Immutability:** Never modify or overwrite historical benchmark/sweep snapshots (e.g., `sweep_v1_0.json`, `benchmarks/*/results.json`).

---

## Phase 1: Hard Verification (Must Pass Before Proceeding)

1. **Build, Schema & Secrets:**
   - Run the project's typecheck/build command (e.g., `npx tsc --noEmit && npm run build` or `tsc && vite build` if TypeScript/Vite is present).
   - Run `node scripts/validate-replays.mjs` (if present).
   - Scan modified files (or core simulation files on a clean tree) for hardcoded API keys, bearer tokens, or `.env` leaks.
2. **Information-Asymmetry Check:**
   - Verify observer-only private state (Private DMs, hidden ballots, true hidden output/skill scores, secret rationales) never leaks into public channels or decision-maker prompts.
3. **De-Biasing & Anti-Leakage Check:**
   - Confirm scenario memos contain zero outcome-hinting (only factual policy rules or external events).
   - Confirm loaded archetype labels remain stripped from LLM prompts.
   - Confirm external ground truth (e.g., market odds, post-cutoff events, benchmark targets) is excluded from agent context.
4. **Prose-vs.-Code Sign Check:**
   - Audit hard-coded utility weights, penalties, probabilities, or state deltas against persona system prompts to flag any place where code silently overrides or contradicts what the LLM persona says it is doing.
5. **Cost, Pacing & Replay Staleness:**
   - Verify high-frequency ambient chatter remains procedural (keeping live API runs under the experiment's budget cap, default `<$0.10–$1.00/run`).
   - Check whether modified prompts, roster definitions, or engine mechanics make `$0.00` pre-baked replays in `data/replays/` stale (flag if stale; do not re-bake automatically).
6. **16:9 HUD Sanity (UI Diffs Only):**
   - If UI/CSS files were modified, verify 1920x1080 Frame-1 layout integrity and check for HUD pill overlaps or console errors. (Mark `N/A — no UI diff` when no UI/CSS files changed.)

---

## Phase 2: 5-Lens Realism Audit (Hunt for Blind Spots)

Inspect the latest `git diff` (or core simulation files if the tree is clean), prompt builders, persona definitions, and simulation engine through five lenses:

1. **Persona Depth & Micro-State:**
   - Are agents relying on flat adjective bios (which collapse into polite LLM consensus), or do they have concrete stakes, constraints, relationship/trust matrices, rolling personal memory, and channel-scoped vernacular?
2. **Environment & Hard Constraints:**
   - What real-world friction is missing? Look for missing "parking valves," finite resource/time bottlenecks, competing external offers, asymmetric information, or omitted-variable traps.
3. **Calibration Math & Variance:**
   - Check for Law-of-Large-Numbers tail collapse (missing correlated electorate/group shocks) and **linear factor stacking** (multiple correlated bonuses added without saturation/`tanh` caps, causing favorites to collapse to 95–100%).
4. **Interaction Depth & Emergent Dynamics:**
   - Are agents talking into the void, or do they form alliances, hold grudges, react to public-vs.-private contradictions, and adapt under survival pressure (e.g., Goodhart metric gaming)?
5. **Anti-Slop & Voice Fidelity:**
   - Scan prompt templates and procedural message pools for stiff AI-isms (*"I appreciate the transparency"*, *"moving forward"*, *"let's align offline"*, *"delve"*, *"foster"*, *"navigate"*) or uniform "same-model voice" across distinct characters.

---

## Phase 3: Auto-Fix vs. Propose Boundary

- **Auto-Fix Immediately (Safe Edits Only):**
  - Directly edit and fix broken builds, schema mismatches, stiff AI-isms in procedural templates, minor HUD/layout bugs, or missing negative voice constraints—then re-run Phase 1 verification once.
  - Skip all code edits when invoked in **report-only mode**.
- **Propose Only (Never Silently Mutate):**
  - Do NOT silently alter core scoring math, shock sigmas, scenario rules, persona rosters, prose-vs.-code sign conflicts, or historical A/B baselines.
  - Instead, read `<sim-root>/docs/REALISM_AUDIT_LOG.md` (create it with a short `OPEN | APPLIED | DISMISSED` status legend header if missing):
    - Mark any previously logged items that were just resolved as `APPLIED`.
    - Do not duplicate existing `OPEN` items.
    - Append at most **2–3 net-new, high-leverage additions** formatted as:
      - **ID & Status:** `[AUD-NNN] OPEN`
      - **Lens:** `[Persona | Environment | Calibration | Interaction | Voice]`
      - **Gap Observed:** `<1 sentence citing the exact file/behavior>`
      - **Proposed Addition:** `<concrete mechanic or data structure>`
      - **Expected Realism Lift & Est. Cost Impact:** `<High/Med/Low + Est. $ delta>`

---

## Phase 4: Audit Handoff Output

End every run with a compact **Audit Summary**:

- **Verification Status:** Pass/Fail across all 6 Phase 1 checks (explicitly noting if pre-baked replays are now stale)
- **Auto-Fixes Applied:** Exact files edited + 1-line reason each (or `None`)
- **Top 3 `OPEN` Realism Upgrades Ready to Kick Off:** Ranked by impact-to-effort, with a 1-line reply command the user can send (e.g., *"Apply AUD-001 and AUD-002"*) to implement them.
