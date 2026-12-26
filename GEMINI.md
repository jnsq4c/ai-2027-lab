# AI 2027 Lab — Workspace Instructions

## Core Mission & Constraints
- **Theme:** Visual, runnable AI builds. Every experiment must produce something people can immediately watch, click, or clone.
- **The 2-Hour Ship Rule:** Optimize ruthlessly for speed to a working, visual artifact. Do not over-engineer boilerplate, auth, or databases unless explicitly asked.
- **Workspace Layout:** Build every new project inside `experiments/NN-short-name/` as a self-contained subfolder so it can be split into a standalone public GitHub repo if it takes off.

## X Demo & Visual Defaults (Apply to Every UI / Visualizer)
- Design primary viewports cleanly for **16:9 horizontal (1920x1080)** screen recording.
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

## Mandatory Post-Change Audit Loop
- Whenever a feature, persona, prompt, or engine change is implemented in a **simulation** directory (e.g., `experiments/NN-short-name/`), automatically run the full **`/sim-realism-auditor` → `/sim-change-gater`** pipeline once per turn (max 1 `REVISE` retry; never auto-push to `main`; distinct from `/ship-2hr-demo`, which is only for final demo packaging/shipping).
- **Skip automatically** on non-simulation experiments (e.g., Commerce UIs, video scripts), docs-only edits, or whenever the user says `"skip audit"` or `"report only"`.
- Keep all auditor edits and gater reverts on the active working branch; never overwrite historical A/B baseline snapshots.



