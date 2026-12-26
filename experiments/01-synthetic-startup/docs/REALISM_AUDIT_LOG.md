# Simulation Realism & Integrity Audit Log (`01-synthetic-startup`)

Status legend: `OPEN` (proposed, awaiting approval) | `APPLIED` (implemented & verified) | `DISMISSED` (intentionally declined)

---

### [AUD-001] APPLIED
- **Lens:** `Persona`
- **Gap Observed:** `simApi.mjs` (`selectDynamicCorpusSlice` line 129 and `buildWeeklyPrompt` lines 280, 285, 290) injects loaded `dialogue_corpus.json` role keys (`[ai_slop_dev]`, `[visibility_pm]`, `[happy_ears_ae]`, `[territorial_staff]`, `[sandbagging_senior]`) directly into live weekly LLM prompts, contradicting the de-biasing guardrail on line 219, while agents lack rolling personal memory across weeks.
- **Proposed Addition:** Strip `roleKey` bracket tags from all prompt strings (mapping few-shot lines to neutral role titles like `Senior Frontend` or `Growth PM`) and add a 2-slot rolling `personalMemory` array per employee (e.g., skipped promo, incident rescue, ally exit) injected into `activeRosterCompact`.
- **Expected Realism Lift & Est. Cost Impact:** High + Est. `+$0.003/run` (~150 extra input tokens/week).

### [AUD-002] APPLIED
- **Lens:** `Calibration`
- **Gap Observed:** `src/data/roster.ts` (`computeSwitchingCost`, lines 78–106) and `scripts/run-sweep.mjs` (lines 85–101) linearly stack correlated retention factors (`visaLocked + caregiver + age + cliff + careerStage`) with a hard clamp, while `src/engine/reviewEngine.ts` (lines 44–117) uses deterministic hard cutoffs (`switchingCost >= 62`, scenario-varying `baseQuitMorale`, and fixed linear `visibilityWeight * visibility + outputWeight * output`) with zero correlated org/market shock variance.
- **Proposed Addition:** Replace linear stacking with a saturating logistic/`tanh` exit-propensity curve plus a shared per-run macro/org shock draw (`sigma`), and align `reviewEngine.ts` to use the same uniform quit threshold rule as `scripts/run-sweep.mjs` (removing scenario-hardcoded `baseQuitMorale` offsets).
- **Expected Realism Lift & Est. Cost Impact:** High + Est. `$0.00/run` (pure deterministic/PRNG engine math; requires new baseline snapshot rather than mutating existing `data/sweep_results.json`).

### [AUD-003] OPEN
- **Lens:** `Interaction`
- **Gap Observed:** Relationship state (`allies`/`rivals`) is static between Week 12/24 reviews in `src/engine/reviewEngine.ts` (lines 163–181), completely absent in `scripts/run-sweep.mjs`, and neither engine tracks public-vs.-private contradictions (e.g., CEO optimism vs. burn-multiple leaks or credit-stealing in `#general`), limiting emergent coalitions and grudges.
- **Proposed Addition:** Add a lightweight pairwise `trustDelta` ledger (`Map<string, number>`) updated when an agent's `target_id` receives `escalate`/`slack_theater`/`rescue_prod` or when a public `#general` claim contradicts a recent catalyst/metric, surfacing each spotlighted agent's top trust shift in `buildWeeklyPrompt`.
- **Expected Realism Lift & Est. Cost Impact:** Med-High + Est. `+$0.002/run` (~100 extra input tokens/week).
