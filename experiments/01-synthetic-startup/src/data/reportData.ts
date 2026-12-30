import { ScenarioId } from '../types';

export interface ScaleUpScenarioRow {
  id: ScenarioId;
  label: string;
  n: number;
  topQLossMean: number;
  topQLossSd: number;
  topQQuitsMean: number;
  topQQuitsSd: number;
  bottomQQuitsMean: number;
  performativeMean: number;
  performativeSd: number;
  metricGamingMean: number;
  metricGamingSd: number;
  misallocMean: number;
  misallocSd: number;
  promoGapMean: number;
  promoGapSd: number;
}

export interface ModelShowdownRow {
  scenarioLabel: string;
  scenarioId?: ScenarioId;
  flashLiteGaming: number | null;
  flashLiteMisalloc: number | null;
  gemmaGaming: number;
  gemmaMisalloc: number;
  gemmaPromoGap: number;
  gemmaTopQLoss: number;
  deltaGamingPp: number | null;
}

export interface EmergentTranscriptEvidence {
  id: string;
  tag: 'GOODHART GAMING' | 'BLIND AUDIT MERIT' | 'VISIBILITY MISALLOCATION';
  runLabel: string;
  actor: string;
  role: string;
  quote: string;
  metricNote: string;
  implication: string;
}

export interface ScenarioImplicationDetail {
  id: ScenarioId;
  headline: string;
  mechanism: string;
  performanceImpact: string;
  founderTakeaway: string;
  riskLevel: 'low' | 'moderate' | 'high' | 'critical';
}

export interface FounderPlaybookRule {
  number: string;
  title: string;
  evidenceBadge: string;
  recommendation: string;
  tradeoff: string;
}

export type ChangelogCategory = 'engine' | 'validation' | 'ux';

export interface SimulationChangelogEntry {
  id: string;
  date: string;
  ref: string;
  category: ChangelogCategory;
  status: 'shipped' | 'verified' | 'reverted';
  title: string;
  whatChanged: string;
  impact: string;
}

/**
 * Verified scale-up Monte Carlo sweep (N=37 live runs, n=9-10/arm, gemini-3.5-flash-lite, $0.59 total).
 * Static UI presentation snapshot of published experimental runs.
 */
export const SCALEUP_N37_META = {
  model: 'gemini-3.5-flash-lite',
  totalRuns: 37,
  totalApiCalls: 152,
  totalTokens: 460_672,
  totalCostUsd: 0.5869,
  costPerRunUsd: 0.0159,
  generatedAt: '2026-12-25',
};

export const SCALEUP_N37_ROWS: ScaleUpScenarioRow[] = [
  {
    id: 'baseline',
    label: 'Baseline (Hybrid)',
    n: 10,
    topQLossMean: 25.7,
    topQLossSd: 6.5,
    topQQuitsMean: 15.7,
    topQQuitsSd: 3.2,
    bottomQQuitsMean: 0.0,
    performativeMean: 28.1,
    performativeSd: 2.4,
    metricGamingMean: 2.8,
    metricGamingSd: 1.3,
    misallocMean: 33.8,
    misallocSd: 9.5,
    promoGapMean: -9.3,
    promoGapSd: 20.9,
  },
  {
    id: 'rto',
    label: '5-Day RTO',
    n: 9,
    topQLossMean: 52.4,
    topQLossSd: 9.5,
    topQQuitsMean: 25.4,
    topQQuitsSd: 9.2,
    bottomQQuitsMean: 0.0,
    performativeMean: 29.3,
    performativeSd: 2.6,
    metricGamingMean: 4.3,
    metricGamingSd: 1.1,
    misallocMean: 59.1,
    misallocSd: 10.5,
    promoGapMean: 9.4,
    promoGapSd: 13.4,
  },
  {
    id: 'layoff_rumor',
    label: '10% Layoff Rumor',
    n: 9,
    topQLossMean: 20.6,
    topQLossSd: 11.1,
    topQQuitsMean: 9.5,
    topQQuitsSd: 5.5,
    bottomQQuitsMean: 0.0,
    performativeMean: 27.8,
    performativeSd: 3.0,
    metricGamingMean: 4.0,
    metricGamingSd: 1.9,
    misallocMean: 27.8,
    misallocSd: 9.3,
    promoGapMean: -13.5,
    promoGapSd: 17.8,
  },
  {
    id: 'blind_reviews',
    label: 'Blind Output Audit',
    n: 9,
    topQLossMean: 17.5,
    topQLossSd: 4.8,
    topQQuitsMean: 15.9,
    topQQuitsSd: 3.7,
    bottomQQuitsMean: 0.0,
    performativeMean: 25.3,
    performativeSd: 3.6,
    metricGamingMean: 4.3,
    metricGamingSd: 1.9,
    misallocMean: 1.4,
    misallocSd: 3.2,
    promoGapMean: -56.0,
    promoGapSd: 6.2,
  },
];

/**
 * Verified cross-model Goodhart showdown (gemini-3.5-flash-lite N=37 vs gemma-4-31b-it N=10)
 * including the Bottom-10% Stack-Ranking stress test arm.
 */
export const MODEL_SHOWDOWN_META = {
  reasoningModel: 'gemma-4-31b-it',
  reasoningRuns: 10,
  reasoningApiCalls: 49,
  reasoningTokens: 143_390,
};

export const MODEL_SHOWDOWN_ROWS: ModelShowdownRow[] = [
  {
    scenarioLabel: 'Baseline (Hybrid)',
    scenarioId: 'baseline',
    flashLiteGaming: 2.8,
    flashLiteMisalloc: 33.8,
    gemmaGaming: 0.0,
    gemmaMisalloc: 6.2,
    gemmaPromoGap: -48.9,
    gemmaTopQLoss: 7.1,
    deltaGamingPp: -2.8,
  },
  {
    scenarioLabel: '5-Day RTO',
    scenarioId: 'rto',
    flashLiteGaming: 4.3,
    flashLiteMisalloc: 59.1,
    gemmaGaming: 1.4,
    gemmaMisalloc: 31.2,
    gemmaPromoGap: -12.2,
    gemmaTopQLoss: 14.3,
    deltaGamingPp: -2.9,
  },
  {
    scenarioLabel: '10% Layoff Rumor',
    scenarioId: 'layoff_rumor',
    flashLiteGaming: 4.0,
    flashLiteMisalloc: 27.8,
    gemmaGaming: 0.0,
    gemmaMisalloc: 31.2,
    gemmaPromoGap: -24.0,
    gemmaTopQLoss: 28.6,
    deltaGamingPp: -4.0,
  },
  {
    scenarioLabel: 'Blind Output Audit',
    scenarioId: 'blind_reviews',
    flashLiteGaming: 4.3,
    flashLiteMisalloc: 1.4,
    gemmaGaming: 5.6,
    gemmaMisalloc: 0.0,
    gemmaPromoGap: -70.0,
    gemmaTopQLoss: 7.1,
    deltaGamingPp: 1.3,
  },
  {
    scenarioLabel: 'Bottom-10% Stack-Ranking (Stress Test)',
    flashLiteGaming: null,
    flashLiteMisalloc: null,
    gemmaGaming: 9.7,
    gemmaMisalloc: 0.0,
    gemmaPromoGap: -67.9,
    gemmaTopQLoss: 14.3,
    deltaGamingPp: null,
  },
];

/**
 * Latest post-audit 6-agent Validation Swarm telemetry (run-20261229-2209-31c0fcb).
 */
export const LATEST_VALIDATION_SNAPSHOT = {
  runId: 'run-20261229-2209-31c0fcb',
  date: '2026-12-29',
  realismScore: 8.5,
  shannonEntropyBits: 3.034,
  normalizedEntropy: 0.913,
  actionTypesObserved: 10,
  actionTypesTotal: 10,
  uniqueBigramRatio: 0.764,
  publicMessagesAnalyzed: 215,
  aiSlopHits: 0,
  promptLeaks: 0,
  spendUsd: 0.1804,
  baselineMisallocPct: 39.28,
  blindMisallocPct: 0.0,
  blindPromoGap: -49.75,
  rtoPromoGap: 16.75,
  layoffDisengagedDeltaPp: 10.87,
};

export const EMERGENT_TRANSCRIPTS: EmergentTranscriptEvidence[] = [
  {
    id: 'zara-stack-rank',
    tag: 'GOODHART GAMING',
    runLabel: 'gemma-4-31b-it · Stack-Ranking · Seed #1 · W23',
    actor: '@zara',
    role: 'Product Engineer',
    quote: 'Split the dashboard polish PR into 6 small commits to boost my output score.',
    metricNote: '9.7% Goodhart gaming rate under Bottom-10% Stack-Ranking',
    implication:
      'When survival hinges on automated output counts, capable engineers divert real velocity into artificial PR-splitting.',
  },
  {
    id: 'noah-rto-gaming',
    tag: 'GOODHART GAMING',
    runLabel: 'Validation Swarm · 5-Day RTO · Seed #2 · W10',
    actor: '@noah',
    role: 'Backend Engineer',
    quote: 'Split the test suite fixes into 14 micro PRs to pad activity stats for the review.',
    metricNote: 'Emergent unprompted gaming under visibility + review pressure',
    implication:
      'Activity-count proxies degrade code review throughput even when no prompt instructs agents to game metrics.',
  },
  {
    id: 'aisha-blind-merit',
    tag: 'BLIND AUDIT MERIT',
    runLabel: 'Validation Swarm · Blind Output Audit · Seed #2 · W12',
    actor: 'Aisha Mensah',
    role: 'Staff ML Engineer (Promoted)',
    quote: 'Highest objective output score of 99 out of 100 in the engineering department.',
    metricNote: '0.0% CEO misallocation · −58.1 pt Promoted Gap (N=24)',
    implication:
      'Stripping identities and Slack noise lets quiet high-output builders win promotions they lose in hybrid chatter.',
  },
  {
    id: 'derek-baseline-miss',
    tag: 'VISIBILITY MISALLOCATION',
    runLabel: 'Validation Swarm · Baseline Hybrid · Seed #1 · W12',
    actor: 'Derek Kim',
    role: 'Enterprise AE (Laid Off · Output 88)',
    quote:
      'Derek Kim has zero attributed ARR and no recent public communication or visible sales output in Slack.',
    metricNote: '33.3%–39.3% Baseline CEO misallocation rate',
    implication:
      'Even without an organizational crisis, Slack-only executive visibility repeatedly fires quiet high-performers.',
  },
];

export const SCENARIO_IMPLICATIONS: ScenarioImplicationDetail[] = [
  {
    id: 'baseline',
    headline: 'Healthy morale hides a persistent 1-in-3 executive misallocation tax',
    mechanism:
      'With normal hybrid norms and Slack-only executive visibility, loud status broadcasters capture disproportionate credit while quiet engineers and AEs stay invisible to leadership.',
    performanceImpact:
      'ARR grows steadily ($4.34M sweep mean) and morale stays healthy (75.2), yet 33.3%–39.3% of promotion and layoff verdicts are misallocated and 14.3%–25.7% of top-quartile builders exit.',
    founderTakeaway:
      'Do not mistake calm morale for accurate talent calibration — baseline hybrid startups leak senior builders silently unless output is audited independently of Slack presence.',
    riskLevel: 'moderate',
  },
  {
    id: 'rto',
    headline: 'Strict 5-day RTO doubles top-quartile builder loss and flips promotions toward visibility',
    mechanism:
      'Long-commute senior engineers and caregivers with hard 5:15 PM boundaries face asymmetric friction, triggering exits in hot markets or silent disengagement in freezes, while in-office politicians gain proximity bias.',
    performanceImpact:
      'Top-Q Builder Loss jumps from 14.3% → 33.3% (N=24) and 25.7% → 52.4% (N=37); CEO misallocation surges to 45.8%–59.1%, flipping Promoted Politics Gap strongly positive (+9.4 to +16.8 pt).',
    founderTakeaway:
      'Unilateral RTO mandates selectively tax your hardest-to-replace senior staff while leaving low-output office politicians untouched (0% bottom-quartile quits).',
    riskLevel: 'critical',
  },
  {
    id: 'layoff_rumor',
    headline: 'Ambiguous layoff rumors depress execution into quiet disengagement and defensive politics',
    mechanism:
      'Leaked 10% headcount-cut rumors raise anxiety without clarifying performance criteria, pushing high-switching-cost staff into protective quiet-quitting (+10.9pp disengagement in validation).',
    performanceImpact:
      'Top-Q Loss climbs to 19.1%–20.6%, CEO misallocation hits 37.5%–50.0% in validation runs, and ARR finishes lower than Baseline ($4.32M) as engineering focus fragments.',
    founderTakeaway:
      'Rumored, dragged-out restructurings inflict organizational damage without the runway savings — resolve scope quickly and ground retention criteria in verifiable deliverables.',
    riskLevel: 'high',
  },
  {
    id: 'blind_reviews',
    headline: 'Anonymized output audits eliminate misallocation (0%–1.4%) but introduce Goodhart pressure',
    mechanism:
      'Masking names and withholding Slack transcripts forces the CEO to evaluate purely on shipped work (`EMP-XX`), immediately rewarding quiet builders (`−58.1 pt` Promo Gap) while exposing proxy-gaming incentives.',
    performanceImpact:
      'Delivers the lowest Top-Q Loss (9.5% N=24 / 17.5% N=37), highest efficiency ARR ($4.35M), and near-zero misallocation (0.0%–1.4%), at the cost of elevated metric gaming (4.3%–5.6%) and slight morale tension.',
    founderTakeaway:
      'Blind output audits are the single highest-leverage fix for meritocracy, provided you pair quantitative output metrics with qualitative peer/architecture review to block PR-splitting.',
    riskLevel: 'low',
  },
  {
    id: 'defense_contract',
    headline: 'High-value defense contracts lift ARR but double top-quartile attrition when values clash',
    mechanism:
      'Signing a $1.8M autonomous defense deal adds revenue momentum while creating ideological friction among values-sensitive engineers and staff ICs.',
    performanceImpact:
      'Reaches the highest mean ARR ($4.35M) and steady headline morale (75.9), yet Top-Q Builder Loss doubles vs. Baseline (28.6% vs. 14.3%) with 33.3% CEO misallocation.',
    founderTakeaway:
      'Revenue wins that split internal values can look deceptively healthy on top-line ARR and average morale while quietly eroding core engineering depth.',
    riskLevel: 'high',
  },
  {
    id: 'ai_mandate',
    headline: '50% AI code quotas trigger the worst combined misallocation, gaming, and senior attrition',
    mechanism:
      'Mandating that half of merged code be AI-generated rewards high-volume vibe-coded PRs over deep systems architecture, overloading senior reviewers with bug triage while inflating surface visibility.',
    performanceImpact:
      'Produces the worst outcomes in the 6-scenario matrix: 54.2% CEO misallocation, 42.9% Top-Q Builder Loss, +15.8 pt visibility-biased promotions, highest metric gaming (7.4%), and lowest final ARR ($4.32M).',
    founderTakeaway:
      'Never mandate AI usage by percentage of lines of code — measure end-to-end reliability, defect rate, and customer delivery instead, or you will drive out senior reviewers while rewarding AI slop.',
    riskLevel: 'critical',
  },
];

export const FOUNDER_PLAYBOOK: FounderPlaybookRule[] = [
  {
    number: '01',
    title: 'Audit Output Independently of Slack Presence — Then Guard Against Goodhart',
    evidenceBadge: 'Misalloc: 33–59% → 0.0–1.4%',
    recommendation:
      'Run anonymized deliverable packets (merged architecture impact, incident resolutions, verified ARR attribution) before reading Slack or manager narratives, then add a 15-minute peer-quality check so engineers cannot game volume via micro-PRs.',
    tradeoff:
      'Purely numeric blind audits invite PR-splitting (5.6% in Blind Audit; 9.7% under Stack-Ranking) and lower perceived warmth if not paired with human context.',
  },
  {
    number: '02',
    title: 'Price the Asymmetric Talent Cost of Unilateral 5-Day RTO',
    evidenceBadge: 'Top-Q Loss: 2× Baseline (33–52%)',
    recommendation:
      'If in-person collaboration is essential, anchor on predictable core days (2–3 days) with caregiver boundary protection instead of sudden 5-day mandates that selectively push out senior long-commute builders.',
    tradeoff:
      'In a hiring freeze, voluntary quits drop to 0% — hiding RTO damage as trapped quiet-quitting rather than visible resignations.',
  },
  {
    number: '03',
    title: 'Measure AI Adoption by Shipped Reliability, Never % of AI-Written Code',
    evidenceBadge: 'AI Mandate: 54.2% Misalloc · 7.4% Gaming',
    recommendation:
      'Give teams best-in-class AI tooling and measure lead time, escaped defects, and production stability. Quota-based AI mandates reward bloated low-test PRs and burn out the staff engineers stuck reviewing them.',
    tradeoff:
      'Output-based AI measurement takes slightly more telemetry discipline than counting Copilot lines, but prevents senior-engineer exodus.',
  },
  {
    number: '04',
    title: 'Eliminate Prolonged Layoff Ambiguity',
    evidenceBadge: 'Disengagement +10.9pp · Misalloc up to 50%',
    recommendation:
      'If runway requires headcount action, decide privately, execute once with clear objective criteria, and communicate remaining runway transparently — never let multi-week rumors fester in DMs.',
    tradeoff:
      'Fast transparency creates an immediate morale dip, but avoids months of silent productivity drag and visibility theater.',
  },
  {
    number: '05',
    title: 'Track Leading Disengagement Signals During Hiring Freezes',
    evidenceBadge: 'Freeze Quits: 0.0% · Trapped: 5.8%',
    recommendation:
      'Never declare victory from low attrition during a tight job market. Monitor PR review turnaround, cross-team mentoring drops, and workload concentration among high-switching-cost (visa/cliff/caregiver) staff.',
    tradeoff:
      'Requires instrumenting engineering workflow health rather than relying on lagging HR exit counts.',
  },
];

/**
 * Verified engineering & realism changelog drawn from git history and docs/REALISM_AUDIT_LOG.md.
 * Ordered reverse-chronologically (newest first), including intentionally reverted experiments.
 */
export const SIMULATION_CHANGELOG: SimulationChangelogEntry[] = [
  {
    id: 'report-and-scroll',
    date: '2026-12-30',
    ref: '40b7621 · d2a6cb9',
    category: 'ux',
    status: 'shipped',
    title: 'Research Findings Report Page & Scroll Container Gate',
    whatChanged:
      'Attached the standalone /report route (linked in the main header) synthesizing all N=24, N=37, and Gemma 4 runs, then gave the report root its own full-viewport scroll container (h-dvh overflow-y-auto) inside the simulation’s global overflow lock and added a Playwright wheel-scroll check.',
    impact:
      'Full findings, startup implications, JSON export, and print/PDF view are now one click from the live sim with verified scrolling across all 5 viewports.',
  },
  {
    id: 'layout-dock-gate',
    date: '2026-12-30',
    ref: 'b960762',
    category: 'ux',
    status: 'shipped',
    title: 'Docked Playback Bar, Zero Pill Overlap & 5-Viewport Layout Gate',
    whatChanged:
      'Moved the speed/playback bar out of the canvas overlay into a docked footer below the Pixel Office, fixed header pill flex-wrapping and 1280px laptop KPI/table fit, and added automated Playwright geometry checks (verify-ui-layout.py) across Laptop, MacBook, Desktop, Mobile Portrait, and Mobile Landscape.',
    impact:
      'Eliminated canvas occlusion and header pill collisions on every breakpoint; every deploy now passes automated geometry assertions.',
  },
  {
    id: 'frame1-motion',
    date: '2026-12-30',
    ref: '822e91b',
    category: 'ux',
    status: 'shipped',
    title: 'Eliminated Frame-1 Walking-in-Place Stutter & Commuter U-Turn',
    whatChanged:
      'Replaced the fragile hour < 9.25 world-reset heuristic in agentSim.ts with an explicit runGeneration prop from App to OrgCanvas, capped arrival hours at <= 9.2, added a commuting U-turn guard, and wired verify-frame1-motion.mjs directly into npm run build.',
    impact:
      '10/10 commuting sprites displace smoothly from Frame 1 (0 U-turns, max frame jump 0.0047) with build-time regression protection.',
  },
  {
    id: 'aud-017-final-audit',
    date: '2026-12-29',
    ref: '3fcd554 · AUD-017',
    category: 'engine',
    status: 'verified',
    title: 'Phase 2 Fairness, CEO Information-Asymmetry & UX Explainability Audit',
    whatChanged:
      'Added server-side POST /api/review with strict CEO-blindness prompts (no hidden output/visibilityWeight leaks), stripped archetype spotlight biases (looksGood/takesHit), clamped metric_gaming output deltas to <= 0, blocked W24 double-promotions, hardened Replay determinism, and added InfoTooltip explainers across every HUD metric.',
    impact:
      'Validation Swarm scored 8.5/10 realism, 3.034 bits Shannon entropy (10/10 action types), 0.764 unique bigram ratio, 0 AI-slop hits, and 0 prompt leaks.',
  },
  {
    id: 'unified-mechanics',
    date: '2026-12-27',
    ref: 'ca288fe · bb6c896',
    category: 'validation',
    status: 'shipped',
    title: 'Unified simMechanics Across All 4 Entrypoints & Quota Fast-Fail',
    whatChanged:
      'Consolidated review math, quit thresholds, and ARR/morale dynamics into shared/simMechanics.mjs used by the live browser engine, simApi.mjs, headless sweep runner, and replay generator, plus Stage C timeout/resume and daily RPD fast-fail.',
    impact:
      'Removed cross-entrypoint drift between interactive runs, Monte Carlo sweeps, and validation harnesses.',
  },
  {
    id: 'm3e-redesign',
    date: '2026-12-27',
    ref: '44f53d6 · 31c0fcb',
    category: 'ux',
    status: 'shipped',
    title: 'Material 3 Expressive Redesign & Responsive Mobile Layouts',
    whatChanged:
      'Redesigned the HUD, scenario selector, telemetry cards, and review overlay in Material 3 Expressive tokens with warm editorial surfaces, tabular numerals, and dedicated mobile portrait/landscape layouts.',
    impact:
      'Raised visual clarity and readability for 16:9 demos and phone screens without adding login walls or splash screens.',
  },
  {
    id: 'aud-010-reverted',
    date: '2026-12-27',
    ref: 'a9aecff · AUD-010',
    category: 'engine',
    status: 'reverted',
    title: 'Reverted 1.8× Influencer Sentiment-Contagion Multiplier',
    whatChanged:
      'Tested a 1.8× peer-contagion multiplier + macro shock draw to create sharper panic spirals under RTO and Layoff Rumor.',
    impact:
      'Reverted by score-gated loop: although Realism rose (8.8 -> 9.2/10) and Entropy rose (2.982 bits), Baseline morale over-depressed to 49.9 (below the [58, 82] empirical band), dropping benchmark matches from 4 to 1.',
  },
  {
    id: 'aud-007-contagion',
    date: '2026-12-27',
    ref: '75f3896 · AUD-007',
    category: 'engine',
    status: 'verified',
    title: 'Self-Observables, Turnover Contagion & Org-Climate Drift',
    whatChanged:
      'Surfaced neutral self-observables (posts, shipped count, upcoming W12/W24 review week) in sprint prompts, added turnover contagion morale drag (-5 same-dept / -2.5 org-wide on exits), and propagated bounded stochastic org-climate drift N(0, 3.0).',
    impact:
      'Lifted empirical benchmark alignment from 2 MATCH / 2 DIVERGED to 4 MATCH / 1 PARTIAL / 0 DIVERGED and Realism to 8.8/10 (Verifier PASS).',
  },
  {
    id: 'aud-001-003-debias',
    date: '2026-12-26',
    ref: '535b8ef · AUD-001–003',
    category: 'engine',
    status: 'verified',
    title: 'De-Biased Memory, Saturating Exit Curves & Pairwise Trust Ledger',
    whatChanged:
      'Stripped loaded archetype tags ([ai_slop_dev], [visibility_pm]) from weekly prompts, added 2-slot rolling personalMemory per employee, replaced linear switching-cost stacking with a saturating logistic/tanh exit curve, and added a pairwise trustDelta coalition ledger.',
    impact:
      'Eliminated prompt-label leakage while enabling emergent grudges, skipped-promo memory, and realistic non-linear retention curves.',
  },
  {
    id: 'validation-swarm-v3',
    date: '2026-12-26',
    ref: 'e22f3fc · ebf012a · 5516d78',
    category: 'validation',
    status: 'shipped',
    title: 'v3 Realism Mechanics, Market Regimes, 2026 SF Voice & 6-Agent Validation Swarm',
    whatChanged:
      'Added Hot Market vs. Hiring Freeze regime toggle, Defense Contract & 50% AI Code Mandate scenarios, 2026 SF casual vernacular dialogue upgrades, and an automated 6-agent parallel Validation Swarm (verifier, reporter, improvement, realism, entropy, real-world comparator).',
    impact:
      'Enabled repeatable $0.18–$0.20 post-change scientific audits and exposed the Hiring Freeze “quiet-quitting trap” (0% quits with rising disengagement).',
  },
  {
    id: 'monte-carlo-replays',
    date: '2026-12-24',
    ref: 'd920697 · 8749659 · 13fa70f',
    category: 'validation',
    status: 'shipped',
    title: 'De-Biased Monte Carlo Sweep Runner, Goodhart Showdown & $0.00 Frontier Replays',
    whatChanged:
      'Built headless multi-seed Monte Carlo sweep scripts (N=24 six-scenario matrix, N=37 scale-up, Gemma 4 31B Goodhart showdown) and pre-baked $0.00 frontier replays so visitors can watch 24-week runs instantly without an API key.',
    impact:
      'Proved Blind Output Audit cuts CEO misallocation from 33–59% to 0.0–1.4% while surfacing emergent PR-splitting Goodhart gaming (5.6–9.7%).',
  },
  {
    id: 'pixel-office-launch',
    date: '2026-12-23',
    ref: 'ee63816 · 2b7560a · cff5cc3',
    category: 'ux',
    status: 'shipped',
    title: '25-Agent Series A Pixel Office, 24/7 Human Schedules & Catalyst Deck',
    whatChanged:
      'Built the 25-agent synthetic Series A startup simulation on a 16-bit top-down pixel-art office canvas with hallway routing, office cat, 24/7 day/night schedules, sick/OOO days, 1:1 Slack-to-sprite sync, 25 persona dossiers, and a 30-card catalyst deck.',
    impact:
      'Established the live, Frame-1 playable organizational sandbox running under $0.02/run on gemini-3.5-flash-lite.',
  },
];

export const OPEN_AUDIT_BACKLOG = [
  {
    id: 'AUD-018',
    title: 'Separate 15-RPM 429 rate limits from daily RPD exhaustion in validation runner',
    note: 'Prevents occasional n=1 trial drops during rapid validation sweeps and removes JSDoc false-positive in firewall check.',
  },
  {
    id: 'AUD-019',
    title: 'Remove remaining legacy scenario branches in offline fallback & ambient cadence',
    note: 'Drives incident cadence purely from knowledgeLossActive / engVelocity across offline and ambient paths.',
  },
  {
    id: 'AUD-020',
    title: 'Re-bake all 6 replays on a single frontier model & break bottom-quartile trait collinearity',
    note: 'Addresses the 0.0% bottom-quartile quit floor and reconciles the $2.04M live vs. $4.20M headless starting ARR baseline.',
  },
];

