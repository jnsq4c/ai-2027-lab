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

### [AUD-003] APPLIED
- **Lens:** `Interaction`
- **Gap Observed:** Relationship state (`allies`/`rivals`) is static between Week 12/24 reviews in `src/engine/reviewEngine.ts` (lines 163–181), completely absent in `scripts/run-sweep.mjs`, and neither engine tracks public-vs.-private contradictions (e.g., CEO optimism vs. burn-multiple leaks or credit-stealing in `#general`), limiting emergent coalitions and grudges.
- **Proposed Addition:** Add a lightweight pairwise `trustDelta` ledger (`Map<string, number>`) updated when an agent's `target_id` receives `escalate`/`slack_theater`/`rescue_prod` or when a public `#general` claim contradicts a recent catalyst/metric, surfacing each spotlighted agent's top trust shift in `buildWeeklyPrompt`.
- **Expected Realism Lift & Est. Cost Impact:** Med-High + Est. `+$0.002/run` (~100 extra input tokens/week).

### [AUD-004] OPEN
- **Source Agent:** `improvement_agent`
- **Lens:** `Calibration`
- **Gap Observed:** src/engine/reviewEngine.ts: The CEO consistently misallocates talent based on Slack visibility, with a ceoMisallocationRatePct of 43.75% in baseline and 62.5% in RTO. High-output 'Quiet Builders' like Priya Nair (Output 89, Visibility 28) are fired for 'zero public Slack activity' while 'Slack Politicians' like Bianca Rossi (Output 38, Visibility 97) are promoted for 'strong commercial impact' that is actually performative.
- **Proposed Addition:** Modify the reviewEngine prompt to explicitly provide a 'Hard Output vs. Visibility' delta score. Force the LLM to justify any verdict where the visibility-to-output ratio exceeds a 2.0 threshold, requiring it to cite specific CRM/Git metrics provided in the context rather than relying on the Slack message log.
- **Expected Realism Lift & Est. Cost Impact:** Expected to reduce ceoMisallocationRatePct by 25-30% in non-blind scenarios. Engineering cost is low (prompt engineering and context assembly).

### [AUD-005] OPEN
- **Source Agent:** `improvement_agent`
- **Lens:** `Interaction`
- **Gap Observed:** src/engine/ambientEngine.ts: Public dialogue shows signs of 'slop' with a uniqueBigramRatio of 0.707. Sample messages show 'Slack Politicians' and 'Quiet Builders' using identical 'incident_fix' templates (e.g., Mateo and Elena both reporting 'postgres migration' issues). This flattens the signal the CEO uses to differentiate archetypes.
- **Proposed Addition:** Update ambientEngine.ts to use archetype-specific message templates. 'Slack Politicians' should trigger 'performative_shoutout' or 'process_policing' events, while 'Quiet Builders' should only trigger 'technical_deep_dive' or 'silent_commit' logs. This creates a distinct linguistic signature for different employee types.
- **Expected Realism Lift & Est. Cost Impact:** Expected to increase actionEntropy and provide higher signal for the Review Engine to detect 'PerformativeSharePct'. Engineering cost is medium (refactoring the message generation state machine).

### [AUD-006] OPEN
- **Source Agent:** `realism_agent`
- **Lens:** `Interaction`
- **Gap Observed:** Firing rationales for high-output/low-visibility employees (like Priya Nair in layoff_rumor W12) are too honest about the visibility metric, making the CEO feel like a transparent algorithm rather than a defensive human manager.
- **Proposed Addition:** Inject 'culture fit' and 'leadership presence' gaslighting into firing rationales. Instead of saying 'zero Slack activity,' the CEO should say 'Lacks the cross-functional synergy required for our current stage' or 'Doesn't lean into our radical transparency values.'
- **Expected Realism Lift & Est. Cost Impact:** High lift for emotional realism. Cost is low, requiring only a refinement of the rationale generation prompt to prioritize 'corporate-speak' justifications over raw metric citations.
