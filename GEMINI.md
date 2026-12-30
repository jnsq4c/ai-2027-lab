# AI 2027 Lab — Workspace Instructions

## Core Mission & Constraints
- **Theme:** Visual, runnable AI builds. Every experiment must produce something people can immediately watch, click, or clone.
- **The 2-Hour Ship Rule:** Optimize ruthlessly for speed to a working, visual artifact. Do not over-engineer boilerplate, auth, or databases unless explicitly asked.
- **Workspace Layout:** Build every new project inside `experiments/NN-short-name/` as a self-contained subfolder so it can be split into a standalone public GitHub repo if it takes off.

## X Demo & Visual Defaults (Apply to Every UI / Visualizer)
- Design primary viewports cleanly for **16:9 horizontal (1920x1080)** screen recording.
- **Responsive Mobile Gate:** Never ship or deploy a UI refactor after checking desktop alone—always preserve laptop and mobile portrait/landscape breakpoints and verify **Laptop (`1280x800`)**, **Desktop (`1920x1080`)**, **Mobile Portrait (`390x844`)**, and **Mobile Landscape (`844x390`)** in a live browser with zero horizontal clipping, zero sibling pill overlap, zero playback/control bar occlusion over the active simulation canvas, zero crushed canvases, and zero outer overflow before committing/deploying.
- **Frame 1 Rule:** The app must open directly into active motion or an interactive state (no landing pages, splash screens, or login walls).
- Always render a subtle, live **HUD / Parameter Badge** in the corner showing key runtime stats (e.g., model name, agent count, round/tick, estimated API cost in USD) so demos feel verifiable and anti-slop.

## Pillar Tech Stacks (In Priority Order)
1. **Swarm Simulations (`[P1-Swarm]`):**
   - Follow `.agents/skills/scaffold-swarm-sim/SKILL.md` (`scaffold-swarm-sim`) for all new swarm builds: hybrid LLM + procedural hydration (`<$1.00/run`), de-biased Monte Carlo sweeps (`scripts/run-sweep.mjs`), pre-baked `$0.00` frontier replays (`data/replays/` + `scripts/validate-replays.mjs` + clickable `REPLAY $0 / LIVE API` HUD pill), and strict information-asymmetry guardrails.
   - Default live swarm model: `gemini-3.5-flash-lite` via `@google/genai` (`GEMINI_API_KEY`) for batched strategic turns/reviews (keeping single runs under **$1** and full sweeps under **$3**, alongside cheap open-weight APIs like DeepSeek V4.1 Flash / Qwen4-35B-A3B / Gemma 4; use stronger Gemini models—falling back to `gemini-3-flash-preview` if quota-limited—only for offline pre-baked replays or optional summarization).
   - Enforce strict structured JSON agent outputs (`{ action, message, target_id, state_delta }`) streamed directly into an HTML5 Canvas / WebGL / React Flow visualizer.
2. **Game-Like Commerce UIs (`[P2-CommerceUI]`):**
   - Default stack: Vite or Next.js + React + Tailwind CSS + shadcn/ui + Framer Motion (plus HTML5 Canvas / Matter.js / Three.js for tactile game feel).
   - Favor zero-friction guest checkout and agent-callable patterns (AG-UI, MCP-Apps, WebMCP, UCP) over login walls.
3. **AI Brand Video Tooling (`[P3-Video]`):**
   - Focus on reproducible pipeline scripts (FFmpeg, ComfyUI JSON exports, shot-list / cost-math generators) rather than one-off prompt wrappers.
4. **Open-Weight Model Research (`[P4-OpenWeight]`):**
   - Benchmark models on real visual/agentic tasks (swarm JSON adherence, UI codegen, tokens/sec per dollar) and output clean, reproducible comparison cards.

## Deployment Notes
- **Cloud Run (`--no-build`):** When deploying Node/Vite experiments to Cloud Run with `--no-build`, always anchor `/src/` in `.gcloudignore` (never unanchored `src/`) so `node_modules/google-auth-library/build/src/` isn't stripped from the uploaded bundle.

## Mandatory Post-Change Audit Loop (2-Tier Trigger Policy)
- **Tier 1 — Routine / Minor Edits** (copy tweaks, HUD/CSS polish, small refactors inside a simulation directory `experiments/NN-short-name/`): Automatically run **`/sim-realism-auditor` → `/sim-change-gater`** once per turn (`$0.00` API spend, max 1 `REVISE` retry; distinct from `/ship-2hr-demo`, which is only for final demo packaging/shipping).
- **Tier 2 — Major Simulation Fixes** (changes to core engine math, state deltas, scenario rules, persona/prompt architecture, incentive structures, or new mechanics): After `/sim-change-gater` approves, **automatically execute `/sim-validate-run`** (`node <sim-root>/scripts/run-validation-swarm.mjs`, hard `$0.50` cap) to run a fresh live test sweep + the 6-agent Validation Swarm and present the report before handoff. Stop after reporting—never auto-mutate or re-run in the same turn.
- **Opt-In Autonomous Mode (`/sim-auto-improve`):** Do **not** auto-launch multi-iteration loops on normal edits. Trigger `/sim-auto-improve` (`.agents/workflows/sim-auto-improve.md`) only when the user explicitly says `"auto-improve"`, `"run improvement loop"`, or invokes `/sim-auto-improve` (supporting overrides like `max_iterations=3 budget=$1.00`, isolated on `auto/sim-improve-<YYYYMMDD-HHMM>`).
- **Skip Rules:** Skip Tier 1 & Tier 2 on non-simulation experiments (e.g., Commerce UIs, video scripts), docs-only edits, or whenever the user says `"skip audit"` or `"report only"`. Skip Tier 2 only if the user explicitly says `"skip validation"`, `"no live run"`, or `"$0 only"`.
- **Safety Boundaries:** Keep all auditor edits and gater reverts on the active working branch; never auto-push to `main`; never overwrite historical A/B baseline snapshots (`data/sweep_results.json`); never import or read `benchmarks/` inside any simulation engine or prompt builder.




