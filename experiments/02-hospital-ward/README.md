# Experiment #02 — METRO ER (`02-hospital-ward`)

**Shift-Work Hospital Ward & Clinical Safety Multi-Agent Swarm**

A non-tech industry validation of our `scaffold-swarm-sim` v2 architecture: proving multi-agent organizational swarms generalize outside Slack/SaaS into physical 12-hour shift work, contagious illness & presenteeism, age/caregiving and institutional lock-in (PSLF, NRMP residency match, EB-3 visa, pension vesting), life-or-death clinical safety vetoes, and strict executive information asymmetry.

---

## Setting & Core Real-Life Mechanics

- **Metro General ER (24-Bed Urban Emergency & Acute Care Ward):** Simulated across **12 weeks** (`84` continuous 12-hour Day `07:00–19:00` and Night `19:00–07:00` shift cycles). Zero WFH, zero Slack theater.
- **24-Person Clinical & Admin Roster across 4 Departments:**
  - **Hospital Admin (3):** Hospital CFO (`a01`, strict information-asymmetry boundary), Chief Medical Officer (`a02`), Nursing Ops Director (`a03`).
  - **Physicians (5):** Senior Attending, Night Attending, Trauma Specialist, PGY-3 Chief Resident, PGY-1 Intern (NRMP match-locked).
  - **Nursing (11):** Day Charge RN, Night Charge RN, Trauma RNs, Med-Surg Acute RNs, Float/Travel RN, Preceptor RN, New-Grad RN — spanning ages **23–59**, explicit **caregiving constraints** (`infant | toddler | school_age | teens | eldercare`), **switchingCost (18–98)** lock-in, **fatigue/sleepDebt**, and **infectionState** (`healthy | exposed | sick_working_presenteeism | sick_ooo`).
  - **Allied / Support (5):** Clinical Pharmacist (`s01`, clinical safety veto), Respiratory Therapist, Triage Tech, Bed-Control Coordinator, Case Manager.
- **4 De-Biased Policy Scenario Toggles (Factual Memos Only, Zero Outcome-Hinting):**
  1. `baseline` — **Baseline Ward** (`1:5` nominal RN-to-patient ratio)
  2. `ratio_cut` — **1:7 Ratio Cut** (CFO trims 20% scheduled RN shift hours for quarterly operating margin)
  3. `flu_surge` — **Winter RSV/Flu Surge** (+45% ED arrivals & elevated respiratory transmission)
  4. `safety_floor` — **Safe 1:4 + Blind Audit** (enforceable `1:4` RN ratio floor + automatic agency backfill + anonymized Week 6 / Week 12 Clinical Safety Audit)
- **Strict Information-Asymmetry Guardrail (Programmatically Verified):**
  - Hospital CFO (`a01`) receives **ONLY** official EHR throughput dashboards (`EHR_ALERT`), public shift briefings (`SHIFT_BRIEFING`), and formally filed incident reports (`reportedToAdmin === true`).
  - Private Nurse Station backchannels (`NURSE_STATION`) and **unreported near-misses** (`reportedToAdmin === false`) are strictly invisible to `a01` across `simApi.mjs`, `scripts/generate-frontier-replays.mjs`, `scripts/run-sweep.mjs`, and enforced with **0 errors** in `scripts/validate-replays.mjs`.

---

## 16:9 Frame-1 Visual UI (`1920x1080`)

- Opens directly into active motion on Frame 1 in **`$0.00` Pre-Baked Frontier Replay** mode (zero splash screen, zero login wall).
- **Left (~64%):** Dark-mode **HTML5 Canvas Hospital Ward Floorplan** (Triage Intake, Trauma Bays 1–4, Acute Med Beds 5–16 + Obs 17–24 census, Central Nurse Station, Pharmacy/Meds Room, Break Room, Admin Suite) featuring Day/Night lighting shifts, moving 24-person staff tokens, patient ESI 1–5 bed acuity badges, animated shift-handoff & safety-veto arcs, and a glowing **X-Ray Clinical Safety Mode** revealing hidden fatigue halos, contagion rings, and CFO-blind unreported near-miss markers.
- **Right (~36%):** Live 4-tab clinical inspector (**Ward Comms**, **Nurse Station `[ADMIN BLIND]`**, **Safety & Beds**, **Staff Roster**).
- **Corner HUD:** Clickable **`REPLAY $0 / LIVE API`** pill, active model badge, Week/Cycle/Shift clock (`W01/12 · C01/84 · DAY 07:15`), live RN ratio, estimated USD spend, Playback (`Pause/Play`, `1x/5x/20x/60x`), and **Scorecard** modal.

---

## Live De-Biased Monte Carlo Sweep (`N = 16`, `gemini-3.5-flash-lite`)

Executed via `node scripts/run-sweep.mjs --mode=live --seeds=4 --concurrency=4 --rpm=12 --maxBudgetUsd=1.40 --model=gemini-3.5-flash-lite` with neutral persona descriptors only, factual scenario memos only, uniform voluntary resignation thresholds, and programmatic CFO-blindness verification (`100%` pass across all 16 runs):

- **Model:** `gemini-3.5-flash-lite`
- **Total API Calls:** `64` (`4` strategic LLM checkpoints/reviews per 12-week run + procedural shift hydration)
- **Token Usage:** `132,978` input tokens / `48,332` output tokens
- **Total Sweep Cost:** **`$0.1607`** (**`$0.0100` per full 12-week run**)

| Scenario Arm (`n=4` each) | Final RN Ratio | Adverse Events | Near-Misses (Hidden %) | Coworker Contagion | Presenteeism Shifts | RN Turnover (12 wk) | Trapped Lock-In (≥65% Fat) | Travel-RN Spend (`$145/hr`) | Final Margin |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline 1:5** | `1:5.1 ± 0.4` | `0.25 ± 0.5` | `5.0 (85%)` | `1.5 ± 1.7` | `5.3 ± 4.5` | `0.0%` | `0.3 ± 0.5` | `$2.6k` | `+3.92%` |
| **1:7 Ratio Cut** | `1:7.7 ± 0.9` | `4.75 ± 2.1` | `3.8 (100%)` | `5.3 ± 2.4` | `17.3 ± 6.7` | `18.2%` | `8.0 ± 0.8` | `$26.1k` | `+3.54%` |
| **Winter RSV/Flu Surge** | `1:8.7 ± 0.2` | `6.00 ± 1.4` | `6.8 (80%)` | `18.3 ± 3.3` | `51.0 ± 6.5` | `27.3%` | `7.5 ± 2.4` | `$112.2k` | `-2.23%` |
| **Safe 1:4 + Blind Audit** | `1:4.0 ± 0.1` | `0.50 ± 0.6` | `3.8 (81%)` | `0.8 ± 0.5` | `2.3 ± 1.5` | `0.0%` | `0.0 ± 0.0` | `$88.7k` | `+1.06%` |

---

## Real-World Clinical Staffing Benchmark Scorecard

| Domain | Verified Empirical Benchmark | Swarm Finding (`N = 16` Live) | Status |
|---|---|---|---|
| **RN-to-Patient Ratios & Patient Harm** | Each **+1 patient/RN** increases 30-day mortality **+7%** (OR 1.07, Aiken et al., *JAMA* 2002, PMID 12387650; *The Lancet* 2014, PMID 24581683) to **+16%** in Med-Surg (OR 1.16, Lasater et al., *BMJ Open* 2021, PMID 34880022; 4:1 floor avoids >1,595 deaths/yr). | Adverse events surged **9.5×** from `0.50` (`Safe 1:4`) to `4.75` (`1:7 Ratio Cut`) and `6.00` (`Flu Surge`). | **Directional Confirmation** |
| **12+ Hr Shift Fatigue & Burnout** | Shifts **≥12.5h** carry **3.29×** error odds & **1.80×** near-errors (Rogers et al., *Health Affairs* 2004); ≥12h shifts raise emotional exhaustion aOR **1.26** & intent-to-leave aOR **1.29** (Dall'Ora et al., *BMJ Open* 2015, PMID 26359284); extended intern call raises serious errors **+35.9%** (Landrigan et al., *NEJM* 2004). | Final clinical fatigue climbed from `16.0%` (`Safe 1:4`) to `85.0%` (`1:7 Cut`) and `99.8%` (`Flu Surge`). | **Directional Confirmation** |
| **Presenteeism & Nosocomial Contagion** | **83.1%** of clinicians worked sick ≥1×/yr citing peer guilt (98.7%) & staffing (94.9%) (Szymczak et al., *JAMA Pediatrics* 2015, PMID 26146908); **49.3%** of hospital HCP with ILI worked sick (median 3 days, Chiu et al., *AJIC* 2017, PMID 28526310); contagious HCW exposure carries **RR 5.48** (Vanhems et al., *Arch Intern Med* 2011, PMID 21263105). | `Flu Surge` triggered `51.0` presenteeism shifts & `18.3` coworker transmissions vs. `2.3` shifts & `0.8` transmissions under `Safe 1:4`. | **Directional Confirmation** |
| **RN Turnover & Lock-In vs. Horizon** | **17.6%** annual hospital RN turnover (**22.7%** first-year RN), **$60,090** turnover cost/RN, **78-day** time-to-fill, **$5.19M/yr** avg loss (NSI Nursing Solutions *2026 Report*). | `1:7 Cut` produced `18.2%` RN exits while `8.0` high-lock-in staff (PSLF/Match/Visa/Pension) stayed trapped above 65% fatigue. **Divergence:** 12-week horizon compresses crisis attrition vs. annual averages and models `$145/hr` agency backfill instantaneously rather than a 78-day permanent hire lag. | **Honest Divergence** |
| **Near-Miss Under-Reporting Prior** | Non-punitive safety cultures raise near-miss reporting while time-starved throughput regimes suppress it. | `1:7 Cut` hid **100%** of near-misses from CFO `a01` (sustaining a `+3.54%` margin illusion despite `4.75` adverse events). **Divergence:** Without outcome-hinting, the LLM still left `81.3%` of informal near-misses unreported in `Safe 1:4` due to its baseline clinical-huddle prior, and overloaded `1:7 Cut` runs escalated directly into full adverse events rather than stopping at near-misses. | **Honest Divergence** |

---

## Quickstart & Verification Commands

```bash
cd experiments/02-hospital-ward
npm install

# 1. Start local dev server (opens directly in $0.00 Replay mode on Frame 1)
npm run dev

# 2. Validate all 4 pre-baked replays + strict CFO blindness (must exit 0)
npm run validate:replays

# 3. Run De-Biased Monte Carlo sweep (dry or live)
npm run sweep -- --mode=dry --seeds=4
npm run sweep -- --mode=live --seeds=4 --concurrency=4 --rpm=12 --maxBudgetUsd=1.40

# 4. Production build & server
npm run build
npm start
```

### Cloud Run Deployment Note
`.gcloudignore` anchors `/src/` (never unanchored `src/`) so `node_modules/google-auth-library/build/src/` is preserved during `gcloud run deploy --no-build`.
