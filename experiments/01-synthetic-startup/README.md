# Experiment #01 — Startup Sim (v3)

> **Pillar:** `[P1-Swarm]` · **Live Model:** `gemini-3.5-flash-lite` via `@google/genai` · **Pre-Baked $0.00 Frontier Replays:** 6 full 24-week scenarios (`gemini-3-flash-preview` + `gemini-4-helium`)

Simulates a 25-person Series A AI startup (**Veloce AI**, `$2.04M ARR → $5.0M` Series B bar) over 6 months (24 weekly cycles) across Engineering, Sales, Product, and Leadership. Tracks each employee's hidden **Actual Output**, **Slack Visibility**, **Morale**, **Personal Switching Cost**, and **Trapped Quiet-Quitting** state—running information-asymmetric CEO / Audit reviews at **Week 12** and **Week 24**.

## What's New in v3 (Tier 1 Realism + Values Splits)
- **Personal Switching Cost & Life-Stage Attributes:** All 25 personas (plus 8 backfill hires) carry grounded `age` (23–54), `careerStage`, `caregiver` (hard 5:15 PM pickup schedules), `commuteMins` (10–95m, including remote hires), `visaLocked` (H-1B/O-1 lock-in), `vestingCliffWeek`, dynamic `switchingCost` (`0–100`), and `disengaged` (**trapped quiet-quitting**) state.
- **Macro Labor-Market Regime Toggle (`HOT MARKET / HIRING FREEZE`):** One-click header toggle flips the exact same RTO, Layoff Rumor, or Values shock from **Brain Drain** (voluntary quits in a hot market) into **Trapped Quiet-Quitting** (low morale locked in place by hiring freezes, visas, or cliffs).
- **6 One-Click Scenario Toggles (All De-Biased & Factual):**
  1. `Baseline` — Hybrid Series A politics & executive visibility bias
  2. `5-Day RTO` — Abrupt 5-day SF HQ badge-tracked mandate
  3. `Layoff Rumor` — Verbatim Blind burn-multiple leak & survivor presenteeism
  4. `Blind Audit` — Anonymized output-only Week 12 & 24 calibration
  5. `Defense Deal` — `$1.8M` autonomous defense & surveillance analytics contract (ideological/mission split)
  6. `AI Mandate` — 50% AI-generated code quota + junior hiring freeze (code-churn & review-latency friction)
- **Contagious Illness & Multi-Week Leave:** Dense in-office RTO and layoff-rumor presenteeism trigger 2–4 person contagious respiratory outbreaks; a 3-week parental/medical leave tests Staff bus-factor and PR review queues.
- **Brooks's Law Onboarding Ramp & Knowledge-Loss Penalty:** Departed roles take 3–4 weeks to backfill (longer in a hiring freeze), new hires start at ~45 output ramping over 4 weeks, and losing a high-output Staff builder (`output >= 85`) inflicts a 5-week knowledge-loss penalty with elevated P1/P2 incident rates.
- **Dynamic Relationship Drift & Comp-Compression Catalyst:** `allies` and `rivals` mutate organically during runs (political promotions breed resentment; P0 rescues & SSO deal unlocks build trust), alongside a Week 7 Salary Compression / Pay-Band Leak catalyst.
- **De-Biased Live Prompts + `N=24` Monte Carlo Scorecard:** `simApi.mjs` and `scripts/run-sweep.mjs` both strip loaded archetype labels and outcome-hinting delta prescriptions, comparing simulation distributions against published empirical benchmarks (BLS JOLTS, Gallup, Bloom et al. *Nature*, Ding et al., Emanuel et al., DORA, GitClear, METR, Stack Overflow, Edelman).

## Quick Start

```bash
npm install
npm run build
npm start
# Optional live API mode: export GEMINI_API_KEY="your-key"
# Validate all 6 pre-baked frontier replays:
node scripts/validate-replays.mjs
# Re-run de-biased Monte Carlo sweep:
npm run sweep -- --seeds=3 --blockWeeks=12 --rpm=14 --concurrency=2 --model=gemini-3.5-flash-lite
```
