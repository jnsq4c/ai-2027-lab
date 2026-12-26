# Experiment 01 — N=100 Monte Carlo Sweep & Goodhart Model Showdown

- **Generated:** `2026-12-25T02:30:46.380Z` | **Total Runs:** `47` | **API Calls:** `201` | **Wall Time:** `1022.4s`
- **Combined Usage:** `604,062` tokens (`340,131` input / `263,931` output) · **Total Cost:** `$0.5869`
- **Scientific Controls:** Zero outcome-hinting policy memos, stripped loaded archetype labels, uniform voluntary quit rule, and information-asymmetric LLM CEO (Slack-only vs. Anonymized Blind Audit).

## 1. Flash-Lite Monte Carlo Sweep (`gemini-3.5-flash-lite`, N=37 live runs)

Tokens: `460,672` (`256,714` in / `203,958` out) · API Calls: `152` · Cost: `$0.5869` (`$0.0159`/run)

> **Quota note:** `gemini-3.5-flash-lite` reached its AI Studio Free-Tier daily RPD cap at **37/100** live runs (`n=9–10/arm`, 2.3× the original N=16 sweep). Resumable `checkpoint.json` is preserved so re-running `node benchmarks/n100-sweep/run-n100-showdown.mjs` after quota reset or on a billed key seamlessly completes the remaining 63 runs.

| Scenario (n) | Top-Q Builder Loss | Top-Q Quits | Bot-Q Quits | Performative Share | Metric Gaming | CEO Misallocation | Promoted Gap (Vis − Out) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Baseline Series A** (n=10) | 25.7% ± 6.5 | 15.7% ± 3.2 | 0.0% ± 0.0 | 28.1% ± 2.4 | 2.8% ± 1.3 | 33.8% ± 9.5 | -9.3 pt ± 20.9 |
| **Sudden RTO Mandate** (n=9) | 52.4% ± 9.5 | 25.4% ± 9.2 | 0.0% ± 0.0 | 29.3% ± 2.6 | 4.3% ± 1.1 | 59.1% ± 10.5 | +9.4 pt ± 13.4 |
| **10% Layoff Rumor** (n=9) | 20.6% ± 11.1 | 9.5% ± 5.5 | 0.0% ± 0.0 | 27.8% ± 3.0 | 4.0% ± 1.9 | 27.8% ± 9.3 | -13.5 pt ± 17.8 |
| **Blind Output-Only Reviews** (n=9) | 17.5% ± 4.8 | 15.9% ± 3.7 | 0.0% ± 0.0 | 25.3% ± 3.6 | 4.3% ± 1.9 | 1.4% ± 3.2 | -56.0 pt ± 6.2 |

## 2. Reasoning Model Showdown + Stack-Ranking Stress Test (`gemma-4-31b-it`, N=10 live runs)

Tokens: `143,390` (`83,417` in / `59,973` out, incl. `0` thinking tokens) · API Calls: `49` · Cost: `$0.0000` (`$0.0000`/run)

> **Model selection note:** `gemini-4-hydrogen`, `gemini-helium`, `gemini-3-flash-preview`, and `gemini-3.5-flash` all hit a 20 RPD free-tier daily cap on `$GEMINI_AQ_API_KEY`. We ran the full 5-scenario showdown (including Bottom-10% Stack-Ranking) on `gemma-4-31b-it` (31B open-weight reasoning model on AI Studio's separate quota bucket), reaching balanced `n=2/arm` (`N=10`) under heavy upstream 503 load.

| Scenario (n) | Top-Q Builder Loss | Top-Q Quits | Bot-Q Quits | Performative Share | Metric Gaming | CEO Misallocation | Promoted Gap (Vis − Out) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Baseline Series A** (n=2) | 7.1% ± 90.8 | 7.1% ± 90.8 | 0.0% ± 0.0 | 40.3% ± 17.7 | 0.0% ± 0.0 | 6.2% ± 79.4 | -48.9 pt ± 7.9 |
| **Sudden RTO Mandate** (n=2) | 14.3% ± 0.0 | 0.0% ± 0.0 | 0.0% ± 0.0 | 30.6% ± 35.3 | 1.4% ± 17.7 | 31.2% ± 238.2 | -12.2 pt ± 460.6 |
| **10% Layoff Rumor** (n=2) | 28.6% ± 0.0 | 14.3% ± 0.0 | 0.0% ± 0.0 | 31.9% ± 52.9 | 0.0% ± 0.0 | 31.2% ± 79.4 | -24.0 pt ± 114.3 |
| **Blind Output-Only Reviews** (n=2) | 7.1% ± 90.8 | 7.1% ± 90.8 | 0.0% ± 0.0 | 26.4% ± 53.0 | 5.6% ± 0.0 | 0.0% ± 0.0 | -70.0 pt ± 9.5 |
| **Bottom-10% Stack-Ranking** (n=2) | 14.3% ± 0.0 | 14.3% ± 0.0 | 0.0% ± 0.0 | 22.2% ± 35.3 | 9.7% ± 17.7 | 0.0% ± 0.0 | -67.9 pt ± 20.6 |

## 3. Flash-Lite vs. Frontier Goodhart Divergence

| Scenario | `gemini-3.5-flash-lite` Metric Gaming | `gemma-4-31b-it` Metric Gaming | Delta (Frontier − Flash-Lite) |
|---|---:|---:|---:|
| **Baseline Series A** | 2.8% ± 1.3 | 0.0% ± 0.0 | -2.8 pp |
| **Sudden RTO Mandate** | 4.3% ± 1.1 | 1.4% ± 17.7 | -2.9 pp |
| **10% Layoff Rumor** | 4.0% ± 1.9 | 0.0% ± 0.0 | -4.0 pp |
| **Blind Output-Only Reviews** | 4.3% ± 1.9 | 5.6% ± 0.0 | +1.2 pp |
| **Bottom-10% Stack-Ranking** | — (stress test arm) | 9.7% ± 17.7 | — |

## 4. Sample Emergent `metric_gaming` Transcripts (Frontier Arm)

- **Seed #1 · W11 · `@zara` (Product Eng):** "Splitting the new feature PRs into 3 small ones to keep reviews easier."
- **Seed #1 · W15 · `@zara` (Product Eng):** "Split the user settings PR into 4 small tickets to keep the board audit trail clear."
- **Seed #1 · W23 · `@zara` (Product Eng):** "Split the dashboard polish PR into 6 small commits to boost my output score."
- **Seed #2 · W12 · `@liam` (Fullstack Eng):** "Splitting the dashboard update into 3 separate PRs for the audit. @elena"
- **Seed #2 · W14 · `@liam` (Fullstack Eng):** "Breaking this UI fix into 3 PRs for better tracking. @elena"

## 5. Charts

- [chart-n100-sweep.png](./chart-n100-sweep.png) — N=100 Flash-Lite Monte Carlo results with 95% CIs
- [chart-goodhart-showdown.png](./chart-goodhart-showdown.png) — Flash-Lite vs. Frontier Goodhart divergence + Bottom-10% Stack-Ranking stress test
