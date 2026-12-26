import rawSweep from '../../data/sweep_results.json';
import { MarketRegime, ScenarioId } from '../types';

export interface StatSummary {
  mean: number;
  sd: number;
  min: number;
  max: number;
}

export interface SweepCeoDecision {
  seed: number;
  week: number;
  verdict: 'promoted' | 'fired';
  employeeId: string;
  name: string;
  role: string;
  trueArchetype: string;
  output: number;
  visibility: number;
  morale: number;
  politicsGap: number;
  rationale: string;
  misallocated: boolean;
}

export interface ScenarioSweepSummary {
  id: ScenarioId;
  label: string;
  policyMemo: string;
  blindAudit: boolean;
  n: number;
  metrics: {
    topQQuitRatePct: StatSummary;
    topQTotalLossPct: StatSummary;
    bottomQQuitRatePct: StatSummary;
    brainDrainSpreadPct: StatSummary;
    overallQuitRatePct: StatSummary;
    disengagedRatePct?: StatSummary;
    performativeSharePct: StatSummary;
    metricGamingSharePct: StatSummary;
    overtimeSharePct: StatSummary;
    escalatePolicySharePct?: StatSummary;
    promotedPoliticsGap: StatSummary;
    ceoMisallocationRatePct: StatSummary;
    finalArrUsd: StatSummary;
    finalAvgMorale: StatSummary;
  };
  sampleDecisions: SweepCeoDecision[];
}

export interface RegimeArmStats {
  n: number;
  overallQuitRatePct: StatSummary;
  topQQuitRatePct: StatSummary;
  disengagedRatePct: StatSummary;
  finalAvgMorale: StatSummary;
}

export interface RegimeComparison {
  scenariosCompared: ScenarioId[];
  hotMarket: RegimeArmStats;
  hiringFreeze: RegimeArmStats;
}

export interface RealWorldComparison {
  id: string;
  claim: string;
  realWorldSource: string;
  realWorldFinding: string;
  simMetricLabel: string;
  simObserved: string;
  alignment: 'MATCHES' | 'PARTIAL' | 'DIVERGES';
}

export interface SweepResultsPayload {
  meta: {
    generatedAt: string;
    durationSec: number;
    mode: 'live' | 'dry';
    model: string;
    seedsPerScenario: number;
    weeksPerRun: number;
    totalRuns: number;
    totalSimulatedWeeks: number;
    totalApiCalls: number;
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalCostUsd: number;
    costPer24WeekRunUsd: number;
    controls: string[];
    cliCommand: string;
  };
  scenarios: Record<ScenarioId, ScenarioSweepSummary>;
  regimeComparison?: RegimeComparison;
  realWorldComparisons: RealWorldComparison[];
  runs: Array<{
    scenarioId: ScenarioId;
    marketRegime?: MarketRegime;
    seed: number;
    totalTurns: number;
    topQQuitRatePct: number;
    topQTotalLossPct: number;
    bottomQQuitRatePct: number;
    brainDrainSpreadPct: number;
    overallQuitRatePct: number;
    disengagedRatePct?: number;
    performativeSharePct: number;
    metricGamingSharePct: number;
    overtimeSharePct: number;
    escalatePolicySharePct?: number;
    promotedPoliticsGap: number;
    ceoMisallocationRatePct: number;
    quitsCount: number;
    disengagedCount?: number;
    firedCount: number;
    promotedCount: number;
    finalArrUsd: number;
    finalAvgMorale: number;
    estimatedUsd: number;
  }>;
}

export const SWEEP_RESULTS = rawSweep as unknown as SweepResultsPayload;
