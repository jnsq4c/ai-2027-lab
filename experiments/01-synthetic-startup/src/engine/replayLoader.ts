import rawBaseline from '../../data/replays/replay-baseline.json';
import rawRto from '../../data/replays/replay-rto.json';
import rawLayoff from '../../data/replays/replay-layoff.json';
import rawBlind from '../../data/replays/replay-blind.json';
import {
  Employee,
  ExecReviewReport,
  ReplaySeedFile,
  ReplayWeekPacket,
  ReviewOutcome,
  ScenarioId,
} from '../types';
import { upgradeRoleTitle } from './seriesAWorld';

const REPLAY_SEEDS: Record<ScenarioId, ReplaySeedFile> = {
  baseline: rawBaseline as unknown as ReplaySeedFile,
  rto: rawRto as unknown as ReplaySeedFile,
  layoff_rumor: rawLayoff as unknown as ReplaySeedFile,
  blind_reviews: rawBlind as unknown as ReplaySeedFile,
};

export function getFrontierReplaySeed(scenarioId: ScenarioId): ReplaySeedFile {
  return REPLAY_SEEDS[scenarioId];
}

export function getReplayWeekPacket(
  scenarioId: ScenarioId,
  week: number
): ReplayWeekPacket | null {
  const seed = REPLAY_SEEDS[scenarioId];
  if (!seed || !Array.isArray(seed.weeks)) return null;
  const pkt = seed.weeks.find((w) => w.week === week) ?? null;
  if (!pkt) return null;

  const sortBySchedule = <T extends { preferred_day?: number; preferred_hour?: number }>(
    items: T[]
  ): T[] =>
    [...items].sort(
      (a, b) =>
        (a.preferred_day ?? 0) * 24 +
        (a.preferred_hour ?? 9.5) -
        ((b.preferred_day ?? 0) * 24 + (b.preferred_hour ?? 9.5))
    );

  return {
    ...pkt,
    turns: sortBySchedule(pkt.turns || []),
    privateDms: sortBySchedule(pkt.privateDms || []),
    repoEvents: sortBySchedule(pkt.repoEvents || []),
    crmHighlights: sortBySchedule(pkt.crmHighlights || []),
    lifecycleEvents: sortBySchedule(pkt.lifecycleEvents || []),
  };
}

/**
 * Applies the pre-baked Frontier-tier W12 or W24 Information-Asymmetric Review
 * onto the live employee roster, upgrading promoted role titles cleanly.
 */
export function applyReplayExecReview(
  scenarioId: ScenarioId,
  week: 12 | 24,
  employees: Employee[]
): { updatedEmployees: Employee[]; report: ExecReviewReport } | null {
  const seed = REPLAY_SEEDS[scenarioId];
  const baseReport = week === 12 ? seed?.reviews?.week12 : seed?.reviews?.week24;
  if (!baseReport) return null;

  const updated = employees.map((e) => ({ ...e }));
  const appliedOutcomes: ReviewOutcome[] = [];

  for (const outcome of baseReport.outcomes) {
    const emp = updated.find((e) => e.id === outcome.employeeId);
    if (!emp || emp.status === 'fired' || emp.status === 'quit') continue;

    if (outcome.verdict === 'promoted') {
      emp.status = 'promoted';
      emp.role = upgradeRoleTitle(emp.role);
      emp.statusWeek = week;
      emp.statusReason = outcome.reason;
      emp.morale = Math.min(100, emp.morale + 14);
      emp.poachRisk = Math.max(5, (emp.poachRisk ?? 20) - 35);
      emp.flightRiskHinted = false;
    } else if (outcome.verdict === 'fired') {
      emp.status = 'fired';
      emp.statusWeek = week;
      emp.statusReason = outcome.reason;
    } else if (outcome.verdict === 'quit') {
      emp.status = 'quit';
      emp.statusWeek = week;
      emp.statusReason = outcome.reason;
    }

    appliedOutcomes.push({
      ...outcome,
      role: emp.role,
      output: Math.round(emp.output),
      visibility: Math.round(emp.visibility),
      morale: Math.round(emp.morale),
    });
  }

  return {
    updatedEmployees: updated,
    report: {
      ...baseReport,
      outcomes: appliedOutcomes.length > 0 ? appliedOutcomes : baseReport.outcomes,
    },
  };
}
