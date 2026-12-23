# AI 2027 Lab

Monorepo for shipping 2-hour visual, runnable AI experiments and X demos in 2027.

## Structure

- [`experiments/`](./experiments/) — Self-contained experiment folders (`experiments/NN-short-name/`), each structured so it can be run locally or split into a standalone repository.
- [`GEMINI.md`](./GEMINI.md) — Workspace rules, 16:9 X demo defaults, and pillar tech stacks.
- [`.agents/skills/ship-2hr-demo/SKILL.md`](./.agents/skills/ship-2hr-demo/SKILL.md) — Release checklist skill for auditing and packaging finished 2-hour builds.

## Priority Pillars

1. **Swarm Simulations (`[P1-Swarm]`)** — Low-cost (<$3/run) multi-agent runs with strict structured JSON outputs streamed live into interactive visualizers.
2. **Game-Like Commerce UIs (`[P2-CommerceUI]`)** — Tactile, zero-friction storefront and agent-callable UIs built with React, Tailwind, Framer Motion, and Canvas/WebGL.
3. **AI Brand Video Tooling (`[P3-Video]`)** — Reproducible pipeline scripts, FFmpeg/ComfyUI exports, and shot-list/cost-math utilities.
4. **Open-Weight Model Research (`[P4-OpenWeight]`)** — Reproducible benchmarks and comparison cards on real visual and agentic tasks.
