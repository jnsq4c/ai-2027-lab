---
name: ship-2hr-demo
description: Audits and packages an experiment inside experiments/ for an X demo and GitHub release. Use when the user is ready to record, ship, or publish a finished 2-hour build.
---

# Ship 2-Hour Demo Checklist

When invoked on an experiment folder inside `experiments/`, run the following steps in order without adding new features:

1. **16:9 Demo & Frame-1 Audit**
   - Verify the app renders cleanly at `1920x1080` with no clipped controls or horizontal scrollbars.
   - Confirm it starts immediately on live motion or an interactive state (no modal/login blockers).
   - Confirm an on-screen HUD displays the model name, key simulation/UI parameters, and estimated API cost (if applicable).

2. **Secret & Cleanliness Check**
   - Scan the experiment folder for hardcoded API keys or `.env` files.
   - Ensure a clean `.env.example` exists if API keys are required.

3. **Generate a Tight `README.md`**
   - Create or update `README.md` inside the experiment folder with:
     - One-sentence hook of what it does
     - Placeholder line for the 16:9 demo GIF/video
     - Copy-paste 3-step quickstart (`install`, `env`, `run`)
     - Exact model(s) used and estimated cost per run

4. **Output the Gemini Handoff Summary**
   - End your response with a copy-pasteable 5-line summary formatted for the user's `02_Ship_Log_&_Projects.md` notebook:
     - **Tag & Name:** `[P1-Swarm | P2-CommerceUI | P3-Video | P4-OpenWeight] <Name>`
     - **Stack & Model:** `<tools + model>`
     - **Est. Cost / Run:** `$X.XX`
     - **Core Finding / What It Proved:** `<1–2 sentences with real numbers or emergent outcomes from running the experiment>`
     - **Key Technical Takeaway / Bug Found:** `<1 sentence>`
