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
