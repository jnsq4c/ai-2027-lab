import rawCorpus from '../../data/dialogue_corpus.json';
import { AgentTurn, ScenarioId, SlackChannel } from '../types';

export type RoleKey = keyof typeof rawCorpus.bank2RoleIdioms;
export type PhaseKey = 'phase1_w1_w5' | 'phase2_w6_w12' | 'phase3_w13_w18' | 'phase4_w19_w24';

export interface CorpusThreadTurn {
  roleKey: RoleKey;
  action: AgentTurn['action'];
  message: string;
  out: number;
  vis: number;
  mor: number;
  deal: number;
}

export interface CorpusThread {
  id: number;
  channel: SlackChannel;
  topic: string;
  catalystIds: number[];
  scenarios: ScenarioId[];
  turns: CorpusThreadTurn[];
}

export interface PhaseLine {
  roleKey: RoleKey;
  channel: SlackChannel;
  action: AgentTurn['action'];
  message: string;
}

export interface EventReactionBucket {
  catalystIds: number[];
  lines: PhaseLine[];
}

export const DIALOGUE_CORPUS = rawCorpus as unknown as {
  version: string;
  bannedCliches: string[];
  employeeRoleMap: Record<string, RoleKey>;
  bank1Threads: CorpusThread[];
  bank2RoleIdioms: Record<RoleKey, string[]>;
  bank3PhaseLines: Record<PhaseKey, PhaseLine[]>;
  bank4EventReactions: Record<string, EventReactionBucket>;
};

export function getPhaseKeyForWeek(week: number): PhaseKey {
  if (week <= 5) return 'phase1_w1_w5';
  if (week <= 12) return 'phase2_w6_w12';
  if (week <= 18) return 'phase3_w13_w18';
  return 'phase4_w19_w24';
}

export function getRoleKeyForEmployee(employeeId: string): RoleKey {
  return DIALOGUE_CORPUS.employeeRoleMap[employeeId] ?? 'glue_devex';
}

export function getEmployeeIdForRole(roleKey: RoleKey): string | undefined {
  for (const [empId, rk] of Object.entries(DIALOGUE_CORPUS.employeeRoleMap)) {
    if (rk === roleKey) return empId;
  }
  return undefined;
}

export function getMatchingEventReactions(catalystId: number, scenarioId?: ScenarioId): PhaseLine[] {
  const matches: PhaseLine[] = [];
  for (const [key, bucket] of Object.entries(DIALOGUE_CORPUS.bank4EventReactions)) {
    if (
      bucket.catalystIds.includes(catalystId) ||
      (scenarioId === 'blind_reviews' && key === 'goodhart_pr_splitting')
    ) {
      matches.push(...bucket.lines);
    }
  }
  return matches;
}
