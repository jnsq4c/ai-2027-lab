---
name: scaffold-swarm-sim
description: Enforces our proven v2 multi-agent swarm architecture: hybrid LLM + procedural hydration, de-biased Monte Carlo sweeps, pre-baked frontier replays, and information-asymmetry guardrails.
---

# Scaffold Swarm Sim (`[P1-Swarm]` v2 Blueprint)

Apply this architecture to every new multi-agent swarm simulation inside `experiments/NN-short-name/`. It codifies the four patterns proven in `01-synthetic-startup` v2 so experiments ship fast, stay cheap, hold up under scientific scrutiny, and open immediately in zero-cost demo mode.

## 1. Hybrid LLM + Procedural Architecture (`<$1.00/run`)

Do not spend an LLM call on every agent on every tick. Split the simulation into two layers:

- **Strategic LLM Layer (`gemini-3.5-flash-lite` via `@google/genai`):**
  - Batch strategic agent turns, negotiations, milestones, and periodic reviews/decisions into structured JSON calls using `responseMimeType: 'application/json'` and strict `responseSchema` (`Type.OBJECT` / `Type.ARRAY`).
  - Default live model: `gemini-3.5-flash-lite` (read from `GEMINI_MODEL` env override if set; resolve key via `GEMINI_API_KEY`).
  - Target **under `$1.00` per full live run** (typical batched runs should land around `$0.02–$0.25`).
- **Procedural Hydration Layer:**
  - Generate high-frequency ambient chatter, sub-tick visual motion, routine status updates, and background telemetry procedurally (deterministic PRNG + curated local corpus/templates in `data/`).
  - Hydrate the Canvas / WebGL / React Flow visualizer continuously between batched LLM rounds so the 16:9 viewport feels alive from Frame 1 without burning tokens.
- **Cost & Token Telemetry:**
  - Track exact `promptTokenCount`, `candidatesTokenCount`, call count, active model, and estimated USD cost on every call and surface them in the live corner HUD.

## 2. De-Biased Monte Carlo Harness (`scripts/run-sweep.mjs`)

Every swarm experiment must include a headless Monte Carlo runner (`scripts/run-sweep.mjs`) that tests whether emergent behavior holds across seeds without prompt rigging:

- **Neutral Persona Descriptors Only:**
  - Strip loaded archetype labels from every LLM prompt (never pass tags like `"Slack Politician"`, `"Quiet 10x Builder"`, or `"Burnout Risk"`).
  - Describe agents using only neutral, observable behavioral traits, roles, and work styles.
- **Zero Outcome-Hinting in Scenario Prompts:**
  - Scenario toggles / policy memos must state only factual policy rules or external events—never hint at desired reactions, morale deltas, attrition behavior, or Goodhart gaming.
  - Keep state-transition thresholds (e.g., voluntary exit, promotion eligibility, failure rules) uniform across all scenario arms unless the scenario explicitly changes an institutional rule.
- **Concurrent `N >= 16` Runs with Cost Tracking:**
  - Support CLI flags for `--seeds`, `--model`, `--rpm`, `--concurrency`, `--mode=dry|live`, and a hard `--maxBudgetUsd` safety cap.
  - Run at least **`N >= 16` total runs** (e.g., `4 scenarios x 4+ seeds`) concurrently with RPM pacing and per-run token/USD accounting, saving raw and aggregated stats to `data/sweep_results.json`.
- **Real-World Benchmark Scorecard:**
  - Compare emergent sweep distributions against real-world empirical benchmarks in the experiment report/README, documenting **both** directional confirmations and honest divergences where the swarm behaves differently from reality.

## 3. Pre-Baked Frontier Replay Pipeline (`data/replays/` + `scripts/validate-replays.mjs`)

Never force viewers or reviewers to supply an API key just to watch a rich simulation:

- **Pre-Baked `$0.00` Demo Replay Seeds (`data/replays/`):**
  - Include an offline generator (`scripts/generate-frontier-replays.mjs`) that pre-bakes one complete replay JSON seed per scenario toggle into `data/replays/` (e.g., `replay-<scenario>.json`).
  - Generate pre-baked seeds on a stronger Gemini reasoning/frontier model (with automatic fallback to `gemini-3-flash-preview` if quota-limited or unavailable) so default demos showcase peak dialogue and reasoning quality at `$0.00` runtime cost.
- **100% Schema Validation (`scripts/validate-replays.mjs`):**
  - Validate every replay file in `data/replays/` for JSON integrity, `schemaVersion`, full round/tick coverage, valid enums (channels, actions, stages, categories), required review/decision payloads, and non-empty event arrays.
  - Must exit non-zero on any schema or guardrail failure.
- **Clickable `REPLAY $0 / LIVE API` HUD Pill:**
  - Open on Frame 1 in `$0.00` Pre-Baked Replay mode by default (zero setup, instant motion).
  - Render a clickable **`REPLAY $0 / LIVE API`** pill in the corner HUD so users can switch cleanly between deterministic pre-baked frontier replays (`$0.00`) and live `gemini-3.5-flash-lite` API runs when a key is configured.

## 4. Information-Asymmetry Guardrails

Real organizational, market, and game-theoretic dynamics break down when decision-makers magically know hidden state:

- **Strict Visibility Boundaries:**
  - Separate **observer-only private state** (e.g., private backchannel DMs, hidden true output/skill scores, hidden ballots, private beliefs) from **decision-maker prompts**.
  - Decision-makers (e.g., CEOs, judges, regulators, market makers) may only receive observables legally visible to their in-world role; blind/audit scenario arms must receive only anonymized objective metrics (no names, no social chatter, no private channels).
- **Programmatic Verification in `scripts/validate-replays.mjs`:**
  - Enforce information-asymmetry assertions in code inside `scripts/validate-replays.mjs` (for example, verifying that decision-maker IDs never appear as participants/senders in employee-only private DMs and that private-channel fields never leak into public/review inputs).
  - Apply the same strict context-filtering helpers in both the live server (`simApi.mjs`) and the headless sweep harness (`scripts/run-sweep.mjs`).

## Pre-Ship Verification Checklist

Before running `ship-2hr-demo` or deploying:

1. Run `node scripts/validate-replays.mjs` and confirm **0 errors** across all scenario replay seeds and information-asymmetry checks.
2. Run a dry-run (`--mode=dry`) and a live `N >= 16` sweep via `scripts/run-sweep.mjs`, recording exact total cost and benchmark scorecard divergences.
3. Verify the UI opens on Frame 1 in `$0.00` Replay mode with a working clickable `REPLAY $0 / LIVE API` HUD pill and live cost/model telemetry.
4. If deploying a Node/Vite build to Cloud Run with `--no-build`, verify `.gcloudignore` anchors `/src/` (never unanchored `src/`).
