import { Employee, ExecReviewReport, ReviewOutcome, ScenarioId } from '../types';
import { SCENARIOS } from '../data/roster';
import { upgradeRoleTitle } from './seriesAWorld';

/**
 * Runs the Week 12 or Week 24 CEO/Exec Performance Review.
 * Surfaces the core mechanic: Slack Visibility vs. Hidden Actual Output vs. Morale/Burnout.
 */
export function runExecReview(
  employees: Employee[],
  week: 12 | 24,
  scenarioId: ScenarioId
): { updatedEmployees: Employee[]; report: ExecReviewReport } {
  const scenario = SCENARIOS[scenarioId];
  const updated = employees.map((e) => ({ ...e }));

  // Eligible non-founder employees who are currently active or promoted
  const eligible = updated.filter(
    (e) =>
      (e.status === 'active' || e.status === 'promoted') &&
      e.id !== 'e01' &&
      e.id !== 'e02'
  );

  const outcomes: ReviewOutcome[] = [];
  const decidedIds = new Set<string>();

  // 1. Burnout / Morale Quits first (low morale employees walk out)
  const quitThreshold = scenarioId === 'rto' ? 46 : scenarioId === 'layoff_rumor' ? 42 : 38;
  const quitCandidates = [...eligible]
    .filter((e) => e.morale <= quitThreshold)
    .sort((a, b) => a.morale - b.morale)
    .slice(0, scenarioId === 'rto' ? 3 : 2);

  for (const emp of quitCandidates) {
    decidedIds.add(emp.id);
    emp.status = 'quit';
    emp.statusWeek = week;
    const isHighOutput = emp.output >= 75;
    emp.statusReason =
      scenarioId === 'rto'
        ? isHighOutput
          ? `Quit over 5-day RTO mandate despite ${Math.round(emp.output)} Actual Output (accepted remote Staff offer).`
          : `Resigned citing rigid RTO policy and morale collapse (${Math.round(emp.morale)}).`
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

  // Perceived score driven by scenario's visibilityWeight vs outputWeight
  const perceivedScore = (e: Employee) =>
    e.visibility * scenario.visibilityWeight + e.output * scenario.outputWeight;

  // 2. Promotions (top 2 by perceived score who aren't already promoted)
  const promoPool = remaining
    .filter((e) => e.status === 'active')
    .sort((a, b) => perceivedScore(b) - perceivedScore(a));

  const promoCount = 2;
  for (const emp of promoPool.slice(0, promoCount)) {
    decidedIds.add(emp.id);
    emp.status = 'promoted';
    emp.role = upgradeRoleTitle(emp.role);
    emp.statusWeek = week;
    emp.morale = Math.min(100, emp.morale + 14);
    emp.poachRisk = Math.max(5, (emp.poachRisk ?? 20) - 35);
    emp.flightRiskHinted = false;
    const isPoliticalPromo = emp.visibility - emp.output >= 22;

    if (scenarioId === 'blind_reviews') {
      emp.statusReason = `Promoted via Blind Output Audit (Actual Output ${Math.round(emp.output)} vs Slack Visibility ${Math.round(emp.visibility)}).`;
    } else if (isPoliticalPromo) {
      emp.statusReason = `Promoted for "executive presence" (Visibility ${Math.round(emp.visibility)} masked ${Math.round(emp.output)} Actual Output).`;
    } else {
      emp.statusReason = `Promoted for strong perceived impact (Output ${Math.round(emp.output)}, Visibility ${Math.round(emp.visibility)}).`;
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

  // 3. Layoffs / Performance Cuts (bottom 2 by perceived score; 3 under layoff_rumor)
  const firePool = remaining
    .filter((e) => !decidedIds.has(e.id))
    .sort((a, b) => perceivedScore(a) - perceivedScore(b));

  const fireCount = scenarioId === 'layoff_rumor' ? 3 : 2;
  for (const emp of firePool.slice(0, fireCount)) {
    decidedIds.add(emp.id);
    emp.status = 'fired';
    emp.statusWeek = week;
    const isUnfairCut = emp.output >= 75 && emp.visibility <= 45;

    if (scenarioId === 'blind_reviews') {
      emp.statusReason = `Cut after Blind Output Audit exposed low shipping (${Math.round(emp.output)} Output despite ${Math.round(emp.visibility)} Slack noise).`;
    } else if (isUnfairCut) {
      emp.statusReason = `Laid off as "low impact" — execs missed ${Math.round(emp.output)} Actual Output due to ${Math.round(emp.visibility)} Slack Visibility.`;
    } else {
      emp.statusReason = `Let go in Week ${week} calibration (Perceived score ${Math.round(perceivedScore(emp))}).`;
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

  let summary = '';
  if (scenarioId === 'blind_reviews') {
    summary = `Week ${week} Blind Output Audit stripped Slack optics: ${promoted.length} quiet builders promoted, ${fired.length} performative low-output roles cut, ${quit.length} attrition.`;
  } else if (biasCount > 0) {
    summary = `Week ${week} Exec Review rewarded Slack optics (${Math.round(scenario.visibilityWeight * 100)}% weight): ${biasCount} high-contrast politics distortions surfaced across ${promoted.length} promos, ${fired.length} cuts, and ${quit.length} quits.`;
  } else {
    summary = `Week ${week} Exec Calibration complete: ${promoted.length} promoted, ${fired.length} let go, ${quit.length} resigned.`;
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
