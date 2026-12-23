# Experiment #01 — Synthetic Startup Office Sim (`Veloce AI`)

> **Pillar:** `[P1-Swarm]` · **Model:** `gemini-3.5-flash-lite` via `@google/genai` (with deterministic Demo/Replay fallback)

Simulates a 25-person Series A startup (**Veloce AI**) over 6 months (24 weekly ticks) across Engineering, Sales, Product, and Leadership. Tracks each employee's hidden **Actual Output** vs. **Slack Visibility** vs. **Morale**, running CEO/Exec reviews at **Week 12** and **Week 24** to expose who gets promoted for loud Slack politics vs. quiet shipping.

## Features
- **16:9 Frame-1 Dark-Mode Visualizer (`1920x1080`):** Starts running immediately on load with a live HTML5 Canvas office/org graph (65% left) and Slack + CRM + KPIs + HUD panel (35% right).
- **X-Ray Mode:** Visualizes hidden Actual Output (inner core) vs. Slack Visibility (outer optics halo) and Morale/Burnout color states, with live `PROMOTED`, `QUIT`, and `FIRED` badges.
- **4 One-Click Rule Toggles:**
  1. `Baseline Series A`
  2. `Sudden RTO Mandate`
  3. `10% Layoff Rumor`
  4. `Blind Output-Only Reviews`
- **Live Gemini API + Zero-Key Fallback:** Uses `@google/genai` (`gemini-3.5-flash-lite`) with strict structured JSON output when `GEMINI_API_KEY` is set; automatically runs in deterministic **Demo/Replay Mode** if no key is configured.

## Quick Start

```bash
npm install
# Optional: export GEMINI_API_KEY="your-key"
npm run dev
```
