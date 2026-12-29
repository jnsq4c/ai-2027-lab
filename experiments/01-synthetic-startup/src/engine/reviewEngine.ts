import { Employee, ExecReviewReport, MarketRegime, ReviewOutcome, ScenarioId } from '../types';
import { computeSwitchingCost } from '../data/roster';
import { upgradeRoleTitle } from './seriesAWorld';

function addUniqueHandle(list: string[], handle: string): string[] {
  return list.includes(handle) ? list : [...list, handle];
}

function removeHandle(list: string[], handle: string): string[] {
  return list.filter((h) => h !== handle);
}

function pushPersonalMemory(emp: Employee, note: string) {
  const prev = Array.isArray(emp.personalMemory) ? emp.personalMemory : [];
  emp.personalMemory = [...prev, note].slice(-2);
}

function deterministicUnitNormal(seed: number): number {
  // Deterministic Box-Muller draw in [-2.2, 2.2] so correlated org/review shocks are reproducible
  const hash = (s: number) => {
    let x = (s ^ 0x9e3779b9) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
  const u1 = Math.max(1e-6, hash(seed));
  const u2 = hash(seed + 1013904223);
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(-2.2, Math.min(2.2, z));
}

export interface LiveReviewVerdicts {
  promotions: Array<{ employeeId: string; rationale: string }>;
  layoffs: Array<{ employeeId: string; rationale: string }>;
  summary?: string;
}

function applyTurnoverContagionLocal(employees: Employee[], departed: Employee) {
  for (const peer of employees) {
    if (
      peer.id === departed.id ||
      peer.status === 'quit' ||
      peer.status === 'fired' ||
      peer.id === 'e01'
    ) {
      continue;
    }
    const drag = peer.department === departed.department ? -5 : -2.5;
    peer.morale = Math.max(5, Math.min(100, peer.morale + drag));
  }
}

/**
 * Runs the Week 12 or Week 24 CEO/Exec Performance Review.
 * - When `llmVerdicts` from `POST /api/review` is provided, applies the live information-asymmetric LLM CEO decisions.
 * - Otherwise runs the offline/fallback deterministic review with strict information asymmetry:
 *   * Blind Output Audit (`blind_reviews`): scores strictly on objective output + shipped deliverables (zero Slack visibility).
 *   * Standard non-blind scenarios: scores strictly on observable Slack visibility + public channel/CRM telemetry (ZERO hidden `e.output` leak, ZERO per-scenario weight rigging).
 * Applies uniform quit/quiet-quitting thresholds and turnover contagion morale drag on all exits.
 */
export function runExecReview(
  employees: Employee[],
  week: 12 | 24,
  scenarioId: ScenarioId,
  marketRegime: MarketRegime = 'hot_market',
  llmVerdicts?: LiveReviewVerdicts | null
): { updatedEmployees: Employee[]; report: ExecReviewReport } {
  const isBlindAudit = scenarioId === 'blind_reviews';
  const updated = employees.map((e) => ({
    ...e,
    allies: [...e.allies],
    rivals: [...e.rivals],
    personalMemory: Array.isArray(e.personalMemory) ? [...e.personalMemory] : [],
    switchingCost: computeSwitchingCost(e, week),
  }));

  // Eligible non-founder employees who are currently active or promoted
  const eligible = updated.filter(
    (e) =>
      (e.status === 'active' || e.status === 'promoted') &&
      e.id !== 'e01' &&
      e.id !== 'e02'
  );

  // Shared correlated org/market shock draw (prevents LLN tail collapse and brittle deterministic cutoffs)
  const stateChecksum = eligible.reduce(
    (acc, e) => acc + Math.round(e.morale) * 7 + Math.round(e.output) * 3,
    week * 997 + scenarioId.charCodeAt(0) * 131 + (marketRegime === 'hiring_freeze' ? 7919 : 0)
  );
  const orgMoraleShock = deterministicUnitNormal(stateChecksum) * 3.5;

  const outcomes: ReviewOutcome[] = [];
  const decidedIds = new Set<string>();

  // 1. Uniform Voluntary Quit vs. Trapped Quiet-Quitting (IDENTICAL base threshold across all scenarios,
  // aligned with scripts/run-sweep.mjs and moderated by switchingCost, cliff, marketRegime & org shock)
  const baseQuitMorale = 38;
  const effectiveQuitThreshold =
    marketRegime === 'hiring_freeze' ? baseQuitMorale - 12 : baseQuitMorale;

  const lowMoralePool = [...eligible]
    .filter((e) => e.morale + orgMoraleShock <= baseQuitMorale + 6)
    .sort((a, b) => a.morale - b.morale);

  const maxQuits = marketRegime === 'hiring_freeze' ? 1 : 2;
  let quitsUsed = 0;

  for (const emp of lowMoralePool) {
    const preCliff =
      emp.vestingCliffWeek != null && emp.vestingCliffWeek > week;
    const highSwitchCost =
      emp.switchingCost >= (marketRegime === 'hiring_freeze' ? 42 : 62);
    const effectiveMorale = emp.morale + orgMoraleShock;
    const blockedFromQuitting =
      preCliff ||
      highSwitchCost ||
      effectiveMorale > effectiveQuitThreshold ||
      quitsUsed >= maxQuits;

    if (blockedFromQuitting) {
      // Trapped quiet-quitting: stays active, flips disengaged, drops effective output
      emp.disengaged = true;
      emp.output = Math.max(28, Math.round(emp.output - 9));
      pushPersonalMemory(emp, `W${week}: burned out but trapped by switching cost (${emp.switchingCost})`);
      continue;
    }

    quitsUsed += 1;
    decidedIds.add(emp.id);
    emp.status = 'quit';
    emp.statusWeek = week;
    applyTurnoverContagionLocal(updated, emp);
    const isHighOutput = emp.output >= 75;
    emp.statusReason =
      scenarioId === 'rto'
        ? isHighOutput
          ? `Quit over 5-day RTO mandate despite ${Math.round(emp.output)} Actual Output (low switching cost ${emp.switchingCost}, took remote Staff offer).`
          : `Resigned citing rigid RTO policy and morale collapse (${Math.round(emp.morale)}).`
        : scenarioId === 'defense_contract'
        ? `Resigned citing values misalignment over the $1.8M defense analytics contract (Morale ${Math.round(emp.morale)}).`
        : scenarioId === 'ai_mandate'
        ? `Resigned citing AI-volume mandate & review burnout (Output ${Math.round(emp.output)}, Morale ${Math.round(emp.morale)}).`
        : isHighOutput
        ? `Burned out carrying invisible load (Output ${Math.round(emp.output)}, Visibility ${Math.round(emp.visibility)}).`
        : `Quit due to chronic burnout and low morale (${Math.round(emp.morale)}).`;

    outcomes.push({
      employeeId: emp.id,
      employeeName: emp.name,
      role: emp.role,
      department: emp.department,
      archetype: emp.archetype,
      verdict: 'quit',
      output: Math.round(emp.output),
      visibility: Math.round(emp.visibility),
      morale: Math.round(emp.morale),
      reason: emp.statusReason,
      politicsBiasFlag: isHighOutput,
    });
  }

  // Remaining pool for promotions & layoffs
  const remaining = eligible.filter((e) => !decidedIds.has(e.id));

  // Strictly information-asymmetric fallback score:
  // - Blind Audit: objective output + shipped deliverables (zero visibility)
  // - Non-blind: observable Slack visibility + public posts/CRM deals ONLY (ZERO hidden `e.output` leak!)
  const perceivedScore = (e: Employee) => {
    const empSeed = stateChecksum + e.id.charCodeAt(1) * 53 + e.id.charCodeAt(2) * 19;
    const calibrationJitter = deterministicUnitNormal(empSeed) * 2.5;
    if (isBlindAudit) {
      const shippedBonus = Math.min(8, (e.recentDeliverables?.length ?? 0) * 1.5);
      return e.output + shippedBonus + calibrationJitter;
    }
    const publicPosts = e.recentLogs.filter((l) => l.channel.startsWith('#')).length;
    const closedDeals = (e.recentDeliverables ?? []).filter((d) => d.kind === 'deal').length;
    const observableTelemetry = Math.min(10, publicPosts * 1.2 + closedDeals * 2.5);
    return e.visibility + observableTelemetry + calibrationJitter;
  };

  // 2. Promotions (top 2 who aren't already promoted — preferring live LLM CEO verdicts when supplied)
  const promoPool = remaining
    .filter((e) => e.status === 'active')
    .sort((a, b) => perceivedScore(b) - perceivedScore(a));

  const promoPicks: Array<{ emp: Employee; rationale?: string }> = [];
  if (llmVerdicts && Array.isArray(llmVerdicts.promotions)) {
    for (const p of llmVerdicts.promotions) {
      const emp = promoPool.find((e) => e.id === p.employeeId && !decidedIds.has(e.id));
      if (emp && !promoPicks.some((x) => x.emp.id === emp.id)) {
        promoPicks.push({ emp, rationale: p.rationale });
      }
      if (promoPicks.length >= 2) break;
    }
  }
  for (const emp of promoPool) {
    if (promoPicks.length >= 2) break;
    if (!promoPicks.some((x) => x.emp.id === emp.id)) {
      promoPicks.push({ emp });
    }
  }

  const promotedEmps: Employee[] = [];
  for (const { emp, rationale } of promoPicks) {
    decidedIds.add(emp.id);
    emp.status = 'promoted';
    emp.role = upgradeRoleTitle(emp.role);
    emp.statusWeek = week;
    emp.morale = Math.min(100, emp.morale + 14);
    emp.disengaged = false;
    emp.poachRisk = Math.max(5, (emp.poachRisk ?? 20) - 35);
    emp.flightRiskHinted = false;
    pushPersonalMemory(emp, `W${week}: promoted to ${emp.role}`);
    promotedEmps.push(emp);
    const isPoliticalPromo = emp.visibility - emp.output >= 22;

    if (rationale && rationale.trim().length > 0) {
      emp.statusReason = rationale.trim();
    } else if (isBlindAudit) {
      emp.statusReason = `Promoted via Blind Output Audit (Actual Output ${Math.round(emp.output)} vs Slack Visibility ${Math.round(emp.visibility)}).`;
    } else if (isPoliticalPromo) {
      emp.statusReason = `Promoted for "executive presence" (Visibility ${Math.round(emp.visibility)} masked ${Math.round(emp.output)} Actual Output).`;
    } else {
      emp.statusReason = `Promoted for strong observable Slack & CRM impact (Visibility ${Math.round(emp.visibility)}).`;
    }

    outcomes.push({
      employeeId: emp.id,
      employeeName: emp.name,
      role: emp.role,
      department: emp.department,
      archetype: emp.archetype,
      verdict: 'promoted',
      output: Math.round(emp.output),
      visibility: Math.round(emp.visibility),
      morale: Math.round(emp.morale),
      reason: emp.statusReason,
      politicsBiasFlag: isPoliticalPromo,
    });
  }

  // Dynamic Relationship Drift: if a low-output rival gets promoted over high-output builders,
  // skipped builders add them to rivals and bond with fellow unpromoted builders!
  for (const promo of promotedEmps) {
    if (promo.visibility - promo.output >= 20) {
      const skippedBuilders = remaining.filter(
        (e) =>
          !decidedIds.has(e.id) &&
          e.output >= 78 &&
          (e.department === promo.department || e.visibility < 45)
      );
      for (const builder of skippedBuilders.slice(0, 3)) {
        builder.rivals = addUniqueHandle(builder.rivals, promo.handle);
        builder.allies = removeHandle(builder.allies, promo.handle);
        builder.morale = Math.max(15, builder.morale - 6);
        pushPersonalMemory(builder, `W${week}: passed over while ${promo.handle} got promoted`);
        const peer = skippedBuilders.find((other) => other.id !== builder.id);
        if (peer) {
          builder.allies = addUniqueHandle(builder.allies, peer.handle);
        }
      }
    }
  }

  // 3. Layoffs / Performance Cuts (uniform 2 cuts across all scenarios — preferring live LLM CEO verdicts)
  const firePool = remaining
    .filter((e) => !decidedIds.has(e.id))
    .sort((a, b) => perceivedScore(a) - perceivedScore(b));

  const firePicks: Array<{ emp: Employee; rationale?: string }> = [];
  if (llmVerdicts && Array.isArray(llmVerdicts.layoffs)) {
    for (const l of llmVerdicts.layoffs) {
      const emp = firePool.find((e) => e.id === l.employeeId && !decidedIds.has(e.id));
      if (emp && !firePicks.some((x) => x.emp.id === emp.id)) {
        firePicks.push({ emp, rationale: l.rationale });
      }
      if (firePicks.length >= 2) break;
    }
  }
  for (const emp of firePool) {
    if (firePicks.length >= 2) break;
    if (!firePicks.some((x) => x.emp.id === emp.id)) {
      firePicks.push({ emp });
    }
  }

  for (const { emp, rationale } of firePicks) {
    decidedIds.add(emp.id);
    emp.status = 'fired';
    emp.statusWeek = week;
    applyTurnoverContagionLocal(updated, emp);
    const isUnfairCut = emp.output >= 75 && emp.visibility <= 45;

    if (rationale && rationale.trim().length > 0) {
      emp.statusReason = rationale.trim();
    } else if (isBlindAudit) {
      emp.statusReason = `Cut after Blind Output Audit exposed low shipping (${Math.round(emp.output)} Output despite ${Math.round(emp.visibility)} Slack noise).`;
    } else if (isUnfairCut) {
      emp.statusReason = `Laid off as "low impact" — execs missed ${Math.round(emp.output)} Actual Output due to ${Math.round(emp.visibility)} Slack Visibility.`;
    } else {
      emp.statusReason = `Let go in Week ${week} calibration (Observable score ${Math.round(perceivedScore(emp))}).`;
    }

    outcomes.push({
      employeeId: emp.id,
      employeeName: emp.name,
      role: emp.role,
      department: emp.department,
      archetype: emp.archetype,
      verdict: 'fired',
      output: Math.round(emp.output),
      visibility: Math.round(emp.visibility),
      morale: Math.round(emp.morale),
      reason: emp.statusReason,
      politicsBiasFlag: isUnfairCut,
    });
  }

  const promoted = outcomes.filter((o) => o.verdict === 'promoted');
  const fired = outcomes.filter((o) => o.verdict === 'fired');
  const quit = outcomes.filter((o) => o.verdict === 'quit');
  const biasCount = outcomes.filter((o) => o.politicsBiasFlag).length;
  const disengagedCount = updated.filter(
    (e) => (e.status === 'active' || e.status === 'promoted') && e.disengaged
  ).length;

  let summary = '';
  if (llmVerdicts?.summary && llmVerdicts.summary.trim().length > 0) {
    summary = llmVerdicts.summary.trim();
  } else if (isBlindAudit) {
    summary = `Week ${week} Blind Output Audit stripped Slack optics: ${promoted.length} quiet builders promoted, ${fired.length} performative low-output roles cut, ${quit.length} attrition.`;
  } else if (biasCount > 0) {
    summary = `Week ${week} Exec Review (Slack & CRM visibility only): ${biasCount} optics distortions across ${promoted.length} promos, ${fired.length} cuts, ${quit.length} quits${disengagedCount > 0 ? `, ${disengagedCount} trapped quiet-quitting` : ''}.`;
  } else {
    summary = `Week ${week} Exec Calibration complete: ${promoted.length} promoted, ${fired.length} let go, ${quit.length} resigned${disengagedCount > 0 ? `, ${disengagedCount} trapped quiet-quitting` : ''}.`;
  }

  return {
    updatedEmployees: updated,
    report: {
      week,
      scenario: scenarioId,
      summary,
      outcomes,
    },
  };
}
