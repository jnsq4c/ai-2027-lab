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

### [AUD-007] APPLIED_VERIFIED
- **Source Agent:** `sim-auto-improve`
- **Lens:** `Calibration`
- **Gap Observed:** In `scripts/run-sweep.mjs` and `scripts/run-validation-swarm.mjs`, agents lack visibility into their own observable review exposure (`posts`, `shipped`, upcoming calibration week), there is no turnover contagion morale drag when teammates exit (causing RTO survivor-bias morale of 77.56), and `orgMoraleShock` does not propagate into active employee morale trajectories (causing flat cross-seed morale SD < 0.7).
- **Proposed Addition:** Surface neutral, scenario-symmetric self-observables (`posts:N`, `shipped:N`, `next executive calibration at Week 12/24`) in `buildDebiasedSprintPrompt`, apply turnover contagion morale drag (`-5` same-dept / `-2.5` org-wide) whenever a teammate quits or is laid off, and propagate a per-block bounded stochastic org-climate drift (`N(0, 3.0)`) into active employee morale.
- **Expected Realism Lift & Est. Cost Impact:** High (addresses flat morale convergence, RTO survivor bias, and missing survival-stakes signals) + Est. `$0.00/run`.
- **Verified Lift (`run-20261227-0120-f2e710a`):** Benchmarks `2 MATCH / 1 PARTIAL / 2 DIVERGED` -> `4 MATCH / 1 PARTIAL / 0 DIVERGED` (Slack Theater `DIVERGED -> MATCH`, Series A/B Operating Ranges `PARTIAL -> MATCH`, Goodhart `DIVERGED -> PARTIAL`), Realism `8.7 -> 8.8/10`, Verifier `PASS`, spend `$0.1994`.

### [AUD-008] OPEN
- **Source Agent:** `improvement_agent`
- **Lens:** `Calibration`
- **Gap Observed:** src/engine/reviewEngine.ts: The CEO misallocation rate is 50-62.5% in non-blind scenarios because the LLM over-indexes on visibility (e.g., Devon Brooks promoted with output=50, visibility=96). In contrast, the 'Blind Audit' scenario reduced misallocation to 0% by forcing focus on objective metrics.
- **Proposed Addition:** Implement a 'Rank-Discrepancy' pre-processor in the reviewEngine that flags employees where (Visibility Rank - Output Rank) > 5. The prompt must then force the CEO to justify why a high-visibility/low-output 'Slack Politician' is being promoted over a low-visibility/high-output 'Quiet 10x Builder'.
- **Expected Realism Lift & Est. Cost Impact:** High Signal Lift: Expected to reduce ceoMisallocationRatePct by ~30% and promotedPoliticsGap by ~15 points. Low Cost: 3-5 engineering hours for prompt engineering and rank-sorting logic.

### [AUD-009] OPEN
- **Source Agent:** `improvement_agent`
- **Lens:** `Environment`
- **Gap Observed:** src/engine/ambientEngine.ts: There is a massive disconnect between private DMs ('half of eng is interviewing rn') and public metrics. While topQTotalLossPct hit 57.14% in RTO, the CEO rationale often missed the 'Shadow Turnover' signal, firing high-performers like Kenji Sato (out=85) for 'public resistance' rather than recognizing him as a flight risk to be retained.
- **Proposed Addition:** Add a 'Vibe Shift' state-machine in ambientEngine.ts that aggregates private DM sentiment into a hidden 'Organizational Debt' metric. When this metric crosses a threshold, it should trigger 'Exit Interview' events or 'Leaked Rumors' that provide the CEO with a 'Flight Risk' probability score for top-quartile talent.
- **Expected Realism Lift & Est. Cost Impact:** High Signal Lift: Will improve the predictive power of topQQuitRatePct and provide better observability into why ARR drops post-RTO. Moderate Cost: 6-8 engineering hours to update the state machine and telemetry hooks.

### [AUD-010] REVERTED_REGRESSION
- **Source Agent:** `realism_agent`
- **Lens:** `Calibration`
- **Gap Observed:** The morale curves in high-stress scenarios (RTO, Layoff Rumors) are too uniform (sd=1.11 and 0.13), failing to reflect the 'cliques' and 'panic-spirals' typical of startup volatility.
- **Proposed Addition:** Implement 'Sentiment Contagion' nodes where influencers (like a Staff Eng or VP) have a 3x multiplier on the morale of their direct peers/reports, allowing for localized 'pockets of rebellion' or 'mass-exodus' events.
- **Expected Realism Lift & Est. Cost Impact:** High realism lift by creating non-linear organizational collapses; medium engineering cost to map the social graph beyond simple department labels.
- **Revert Rationale (`run-20261227-0126-75f3896`):** Although Realism rose `8.8 -> 9.2/10` and Entropy rose `2.918 -> 2.982 bits`, the `1.8x` contagion multiplier + macro draw over-depressed Baseline morale to `49.9` (below `[58, 82]`), dropping benchmarks from `4 MATCH / 1 PARTIAL / 0 DIVERGED` to `1 MATCH / 4 PARTIAL / 0 DIVERGED`. Reverted code to `75f3896` (spend `$0.1998`).

### [AUD-011] OPEN
- **Source Agent:** `improvement_agent`
- **Lens:** `Calibration`
- **Gap Observed:** src/engine/reviewEngine.ts: The CEO engine hallucinated 'zero visible output' for high-performers like Priya Nair (out=89) and Kenji Sato (out=89), leading to a 31.25% misallocation rate in baseline and 62.5% in RTO.
- **Proposed Addition:** Add a mandatory 'Evidence Reconciliation' step in the LLM prompt: 'If Output Score > 75 and Visibility < 40, you must categorize the employee as a Quiet 10x Builder and are forbidden from citing lack of output as a termination reason.'
- **Expected Realism Lift & Est. Cost Impact:** High Lift: Estimated 20-25% reduction in ceoMisallocationRatePct by preventing 'visibility bias' fires. Low Cost: 1 engineering hour for prompt tuning.

### [AUD-012] OPEN
- **Source Agent:** `improvement_agent`
- **Lens:** `Environment`
- **Gap Observed:** src/engine/ambientEngine.ts: The simulation fired Kenji Sato (out=89) in the RTO scenario specifically citing he was 'currently being out on parental leave,' which is a logic failure in the CEO's heuristic.
- **Proposed Addition:** Modify the state machine to pass an 'isProtected' flag (derived from sick_or_ooo status) to the reviewEngine. If isProtected is true, the engine should apply a 2x penalty to the CEO's 'misallocation' score if they choose 'fired'.
- **Expected Realism Lift & Est. Cost Impact:** High Lift: Will eliminate the most egregious misallocations seen in the RTO scenario (where topQTotalLossPct hit 57.14%). Medium Cost: 3 engineering hours to update state-machine and context-passing.

### [AUD-013] OPEN
- **Source Agent:** `realism_agent`
- **Lens:** `Interaction`
- **Gap Observed:** Firing rationales are often too 'on-the-nose' about Slack activity, lacking the passive-aggressive 'corporate speak' or the 'PIP-culture' (Performance Improvement Plan) common in SF.
- **Proposed Addition:** Introduce 'soft-firing' terminology in rationales, such as 'failure to lean into the new operating model' or 'misalignment with the accelerated velocity requirements,' and mention 'severance negotiations' in DMs.
- **Expected Realism Lift & Est. Cost Impact:** High lift for immersion; it moves the agents from 'logical deciders' to 'political actors.' Low cost, requiring only a refinement of the rationale generation prompt.
