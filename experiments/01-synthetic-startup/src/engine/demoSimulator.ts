import { AgentTurn, Employee, ScenarioId, SlackChannel } from '../types';
import { SCENARIOS } from '../data/roster';
import { getCatalystForWeek } from '../data/catalysts';
import {
  DIALOGUE_CORPUS,
  getEmployeeIdForRole,
  getMatchingEventReactions,
  getPhaseKeyForWeek,
  getRoleKeyForEmployee,
  RoleKey,
} from '../data/dialogueCorpus';

/** Simple deterministic PRNG (Mulberry32) so Demo/Replay Mode is repeatable per scenario */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clampMsg(msg: string): string {
  return msg.length > 139 ? `${msg.slice(0, 136)}...` : msg;
}

function defaultChannelForDept(dept: Employee['department']): SlackChannel {
  if (dept === 'Engineering') return '#eng';
  if (dept === 'Sales') return '#sales';
  if (dept === 'Leadership') return '#general';
  return '#general';
}

function computeRoleTurnDeltas(
  emp: Employee,
  action: AgentTurn['action'],
  scenarioId: ScenarioId,
  week: number
): { out: number; vis: number; mor: number; deal: number } {
  const scenario = SCENARIOS[scenarioId];
  const isPolitician = emp.archetype === 'Slack Politician';
  const isQuiet = emp.archetype === 'Quiet 10x Builder' || emp.archetype === 'Unsung Glue';
  const isBurnout = emp.archetype === 'Burnout Risk';
  const isCloser = emp.archetype === 'Closer';

  let out = 2;
  let vis = 2;
  let mor = 0;
  let deal = 0;

  if (action === 'ship' || action === 'rescue_prod') {
    out = isQuiet || isBurnout ? 5 : 4;
    vis = isPolitician ? 6 : isQuiet ? 1 : 2;
    mor = isBurnout ? -5 : action === 'rescue_prod' ? -3 : 1;
    deal = emp.department === 'Sales' ? 25000 : 10000;
  } else if (action === 'slack_theater') {
    out = isPolitician ? -2 : -1;
    vis = Math.round((isPolitician ? 7 : 5) * scenario.theaterMultiplier);
    mor = isPolitician ? 2 : -1;
    deal = 0;
  } else if (action === 'close_deal') {
    out = isCloser ? 5 : 4;
    vis = 4;
    mor = 2;
    deal = isCloser ? 65000 : 40000;
  } else if (action === 'mentor') {
    out = 4;
    vis = isQuiet ? 1 : 2;
    mor = 1;
    deal = 0;
  } else if (action === 'coast' || action === 'gossip') {
    out = -1;
    vis = 0;
    mor = scenarioId === 'rto' ? -7 : scenarioId === 'layoff_rumor' ? -6 : -4;
    deal = 0;
  } else {
    // escalate
    out = isQuiet || isBurnout ? 3 : 1;
    vis = isPolitician ? 5 : 2;
    mor = -2;
    deal = emp.department === 'Sales' ? (week % 2 === 0 ? 25000 : -15000) : 0;
  }

  // Apply scenario drift cleanly
  if (scenarioId === 'rto' && (isQuiet || isBurnout)) {
    mor = Math.min(mor, -5) + Math.round(scenario.moraleDrift * 0.5);
  } else if (scenarioId === 'layoff_rumor') {
    mor += Math.round(scenario.moraleDrift * 0.5);
  } else if (scenarioId === 'defense_contract' && emp.valuesOrientation === 'mission_cautious') {
    mor = Math.min(mor, -4) + Math.round(scenario.moraleDrift * 0.5);
  } else if (scenarioId === 'ai_mandate' && (emp.careerStage === 'staff' || emp.careerStage === 'early')) {
    mor += Math.round(scenario.moraleDrift * 0.5);
  } else if (scenarioId === 'blind_reviews' && isQuiet) {
    mor += 3;
  }

  return {
    out: Math.max(-4, Math.min(6, out)),
    vis: Math.max(-3, Math.min(9, vis)),
    mor: Math.max(-9, Math.min(6, mor)),
    deal,
  };
}

function defaultActionForEmployee(emp: Employee, week: number): AgentTurn['action'] {
  if (emp.archetype === 'Slack Politician') return 'slack_theater';
  if (emp.archetype === 'Closer') return week % 2 === 0 ? 'close_deal' : 'escalate';
  if (emp.archetype === 'Burnout Risk') return week >= 13 ? 'coast' : 'rescue_prod';
  if (emp.archetype === 'Quiet 10x Builder') return 'ship';
  if (emp.archetype === 'Unsung Glue') return 'mentor';
  if (emp.archetype === 'Executive') return 'escalate';
  return 'ship';
}

// Per-scenario session memory so threads and lines never repeat across a 24-week run
const usedThreadsByScenario: Record<string, Set<number>> = {};
const usedMessagesByScenario: Record<string, Set<string>> = {};

function getSessionSets(scenarioId: ScenarioId, week: number) {
  if (week <= 1 || !usedThreadsByScenario[scenarioId]) {
    usedThreadsByScenario[scenarioId] = new Set<number>();
    usedMessagesByScenario[scenarioId] = new Set<string>();
  }
  return {
    usedThreads: usedThreadsByScenario[scenarioId],
    usedMessages: usedMessagesByScenario[scenarioId],
  };
}

/**
 * Generates an 8-turn weekly tick directly from the 4-bank ground-truth Series A corpus:
 * 1. One paired call-and-response mini-thread (Bank 1) matching this week's catalyst/scenario
 * 2. Matching catalyst shock reactions (Bank 4) when a major shock fires
 * 3. Arc-stage phase lines (Bank 3) so tone visibly shifts from Week 1 hype to Week 24 fatigue
 * 4. Individual role-specific idioms (Bank 2) so each of the 25 personas speaks in their own voice
 */
export function generateDemoWeekTurns(
  employees: Employee[],
  week: number,
  scenarioId: ScenarioId
): { turns: AgentTurn[]; promptTokens: number; outputTokens: number } {
  const rng = mulberry32(hashString(`${scenarioId}-week-${week}-veloce-corpus-v2`));
  const scenario = SCENARIOS[scenarioId];
  const catalyst = getCatalystForWeek(scenarioId, week);
  const { usedThreads, usedMessages } = getSessionSets(scenarioId, week);

  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  const activeById = new Map(active.map((e) => [e.id, e]));
  const activeByRole = new Map<RoleKey, Employee>();
  for (const emp of active) {
    activeByRole.set(getRoleKeyForEmployee(emp.id), emp);
  }

  const turns: AgentTurn[] = [];
  const usedActorsThisWeek = new Set<string>();

  const pickTarget = (senderId: string, preferredHandle?: string): string => {
    if (preferredHandle) {
      const byHandle = active.find((e) => e.handle === preferredHandle && e.id !== senderId);
      if (byHandle) return byHandle.id;
    }
    const pool = active.filter((e) => e.id !== senderId);
    return pool[Math.floor(rng() * pool.length)]?.id ?? senderId;
  };

  // --- 1. Paired Call-and-Response Mini-Thread (Bank 1) ---
  const eligibleThreads = DIALOGUE_CORPUS.bank1Threads
    .filter((t) => !usedThreads.has(t.id))
    .map((t) => {
      let score = 0;
      if (t.catalystIds.includes(catalyst.id)) score += 6;
      if (t.scenarios.includes(scenarioId)) score += 3;
      const presentRoles = t.turns.filter((turn) => activeByRole.has(turn.roleKey)).length;
      score += presentRoles === t.turns.length ? 3 : presentRoles > 0 ? 1 : -10;
      return { t, score: score + rng() * 0.5 };
    })
    .filter((x) => x.score > -5)
    .sort((a, b) => b.score - a.score);

  const chosenThread = eligibleThreads[0]?.t;
  if (chosenThread) {
    usedThreads.add(chosenThread.id);
    let rootSenderId: string | null = null;
    for (const threadTurn of chosenThread.turns) {
      const emp = activeByRole.get(threadTurn.roleKey);
      if (!emp) continue;
      const targetId = rootSenderId && rootSenderId !== emp.id ? rootSenderId : pickTarget(emp.id);
      if (!rootSenderId) rootSenderId = emp.id;

      const msg = clampMsg(threadTurn.message);
      usedMessages.add(msg);
      usedActorsThisWeek.add(emp.id);
      turns.push({
        employee_id: emp.id,
        action: threadTurn.action,
        channel: chosenThread.channel,
        message: msg,
        target_id: targetId,
        morale_delta: Math.max(-9, Math.min(6, Math.round(threadTurn.mor + scenario.moraleDrift * 0.35))),
        visibility_delta: Math.max(
          -3,
          Math.min(
            9,
            emp.archetype === 'Slack Politician'
              ? Math.round(threadTurn.vis * scenario.theaterMultiplier)
              : threadTurn.vis
          )
        ),
        output_delta: threadTurn.out,
        deal_delta: threadTurn.deal,
      });
    }
  }

  // --- 2. Event-Specific Catalyst Reaction (Bank 4) ---
  const eventMatches = getMatchingEventReactions(catalyst.id, scenarioId).filter(
    (line) => !usedMessages.has(clampMsg(line.message))
  );
  for (const ev of eventMatches) {
    if (turns.length >= 5) break;
    const empId = getEmployeeIdForRole(ev.roleKey);
    const emp = empId ? activeById.get(empId) : undefined;
    if (!emp || usedActorsThisWeek.has(emp.id)) continue;

    const msg = clampMsg(ev.message);
    usedMessages.add(msg);
    usedActorsThisWeek.add(emp.id);
    const d = computeRoleTurnDeltas(emp, ev.action, scenarioId, week);
    turns.push({
      employee_id: emp.id,
      action: ev.action,
      channel: ev.channel,
      message: msg,
      target_id: pickTarget(emp.id, emp.rivals[0] ?? emp.allies[0]),
      morale_delta: d.mor,
      visibility_delta: d.vis,
      output_delta: d.out,
      deal_delta: d.deal,
    });
  }

  // --- 3. Phase-Conditioned Arc Lines (Bank 3: Weeks 1-5, 6-12, 13-18, 19-24) ---
  const phaseKey = getPhaseKeyForWeek(week);
  const phaseLines = [...(DIALOGUE_CORPUS.bank3PhaseLines[phaseKey] ?? [])].sort(() => rng() - 0.5);
  let phaseAdded = 0;
  for (const pl of phaseLines) {
    if (phaseAdded >= 2 || turns.length >= 6) break;
    const empId = getEmployeeIdForRole(pl.roleKey);
    const emp = empId ? activeById.get(empId) : undefined;
    const msg = clampMsg(pl.message);
    if (!emp || usedActorsThisWeek.has(emp.id) || usedMessages.has(msg)) continue;

    usedMessages.add(msg);
    usedActorsThisWeek.add(emp.id);
    phaseAdded += 1;
    const d = computeRoleTurnDeltas(emp, pl.action, scenarioId, week);
    turns.push({
      employee_id: emp.id,
      action: pl.action,
      channel: pl.channel,
      message: msg,
      target_id: pickTarget(emp.id, emp.rivals[0] ?? emp.allies[0]),
      morale_delta: d.mor,
      visibility_delta: d.vis,
      output_delta: d.out,
      deal_delta: d.deal,
    });
  }

  // --- 4. Fill remaining slots up to 7 using each active employee's OWN Bank 2 role idioms ---
  const remainingActive = active
    .filter((e) => !usedActorsThisWeek.has(e.id))
    .sort(() => rng() - 0.5);

  for (const emp of remainingActive) {
    if (turns.length >= 7) break;
    const roleKey = getRoleKeyForEmployee(emp.id);
    const idioms = DIALOGUE_CORPUS.bank2RoleIdioms[roleKey] ?? [];
    const unusedIdioms = idioms.filter((m) => !usedMessages.has(clampMsg(m)));
    const pool = unusedIdioms.length > 0 ? unusedIdioms : idioms;
    if (pool.length === 0) continue;

    const rawMsg = pool[Math.floor(rng() * pool.length)];
    const msg = clampMsg(rawMsg);
    usedMessages.add(msg);
    usedActorsThisWeek.add(emp.id);

    const action = defaultActionForEmployee(emp, week);
    const channel: SlackChannel =
      action === 'gossip' || action === 'coast'
        ? '#watercooler'
        : action === 'slack_theater' && emp.department !== 'Engineering'
        ? '#general'
        : defaultChannelForDept(emp.department);

    const d = computeRoleTurnDeltas(emp, action, scenarioId, week);
    turns.push({
      employee_id: emp.id,
      action,
      channel,
      message: msg,
      target_id: pickTarget(emp.id, emp.rivals[0] ?? emp.allies[0]),
      morale_delta: d.mor,
      visibility_delta: d.vis,
      output_delta: d.out,
      deal_delta: d.deal,
    });
  }

  // --- 5. Realistic Human Life Turns: 1 Sick Day (OOO) + 1 Late-Night Crunch per week ---
  const sickCandidates = active
    .filter((e) => !usedActorsThisWeek.has(e.id) && e.id !== 'e01')
    .sort((a, b) => a.morale - b.morale);
  if (sickCandidates.length > 0) {
    const sickEmp = sickCandidates[0];
    usedActorsThisWeek.add(sickEmp.id);
    const pick = SICK_OOO_TEMPLATES[(week + sickEmp.id.charCodeAt(1)) % SICK_OOO_TEMPLATES.length];
    turns.push({
      employee_id: sickEmp.id,
      action: 'sick_ooo',
      channel: pick.channel,
      message: pick.msg,
      target_id: 'e01',
      morale_delta: pick.mor,
      visibility_delta: pick.vis,
      output_delta: pick.out,
      deal_delta: 0,
    });
  }

  const lateCandidates = active
    .filter(
      (e) =>
        !usedActorsThisWeek.has(e.id) &&
        (e.archetype === 'Quiet 10x Builder' ||
          e.archetype === 'Burnout Risk' ||
          e.archetype === 'Closer' ||
          e.archetype === 'Executive')
    )
    .sort(() => rng() - 0.5);
  const lateEmp = lateCandidates[0] ?? active.find((e) => !usedActorsThisWeek.has(e.id));
  if (lateEmp) {
    usedActorsThisWeek.add(lateEmp.id);
    const pick =
      STAY_LATE_TEMPLATES[(week + lateEmp.id.charCodeAt(2)) % STAY_LATE_TEMPLATES.length];
    turns.push({
      employee_id: lateEmp.id,
      action: 'stay_late',
      channel: pick.channel,
      message: pick.msg,
      target_id: pickTarget(lateEmp.id, lateEmp.allies[0] ?? lateEmp.rivals[0]),
      morale_delta: pick.mor,
      visibility_delta: pick.vis,
      output_delta: pick.out,
      deal_delta: pick.deal,
    });
  }

  const promptTokens = 2450 + active.length * 42;
  const outputTokens = turns.length * 98;

  return { turns: assignRealisticSchedule(turns, week), promptTokens, outputTokens };
}

const STAY_LATE_TEMPLATES: Array<{
  channel: SlackChannel;
  msg: string;
  out: number;
  vis: number;
  mor: number;
  deal: number;
}> = [
  {
    channel: '#eng',
    msg: 'Still in the office at 10:15 PM rewriting the GPU batch scheduler before tomorrow’s enterprise pilot.',
    out: 7,
    vis: 1,
    mor: -5,
    deal: 25000,
  },
  {
    channel: '#sales',
    msg: 'Late-night 9:40 PM security questionnaire marathon — enterprise procurement is unblocked for morning.',
    out: 6,
    vis: 2,
    mor: -4,
    deal: 40000,
  },
  {
    channel: '#eng',
    msg: '11:05 PM desk glow check-in: patched the streaming token race condition while the floor is empty.',
    out: 7,
    vis: 1,
    mor: -6,
    deal: 15000,
  },
  {
    channel: '#general',
    msg: 'Burning midnight oil polishing the Series B board deck & customer metrics. Coffee #4 ☕',
    out: 5,
    vis: 4,
    mor: -3,
    deal: 20000,
  },
];

const SICK_OOO_TEMPLATES: Array<{
  channel: SlackChannel;
  msg: string;
  out: number;
  vis: number;
  mor: number;
}> = [
  {
    channel: '#general',
    msg: 'Woke up with a fever — taking a sick day OOO to recover 🤒 Handed off urgent PRs to the team.',
    out: -2,
    vis: -1,
    mor: 6,
  },
  {
    channel: '#general',
    msg: 'Out sick today with a brutal cold 🤧 Will be offline resting and back at my desk tomorrow.',
    out: -2,
    vis: -1,
    mor: 6,
  },
  {
    channel: '#watercooler',
    msg: 'Migraine hit hard this morning — logging off for a sick day. Catch everyone tomorrow!',
    out: -1,
    vis: 0,
    mor: 5,
  },
];

/** Assign realistic time-of-day windows based on each action's human context */
export function assignRealisticSchedule(
  turns: AgentTurn[],
  week: number
): AgentTurn[] {
  const slots = turns.map((turn, idx) => {
    let day = idx % 5; // MON..FRI default
    let hour = 10 + ((idx * 1.7) % 6.5);

    switch (turn.action) {
      case 'sick_ooo':
        day = (week + idx) % 4; // MON..THU morning sick callout
        hour = 8.25 + (idx % 3) * 0.35; // 8:15 - 9:00 AM
        break;
      case 'stay_late':
        day = 1 + ((week + idx) % 4); // TUE..FRI late night
        hour = 20.25 + ((idx * 0.7) % 2.5); // 8:15 PM - 10:45 PM
        break;
      case 'rescue_prod':
        day = (idx + week) % 6; // Can happen late weekday OR Saturday!
        hour = day === 5 ? 13.5 : 19.75 + (idx % 3) * 0.75; // 7:45 PM - 9:15 PM
        break;
      case 'gossip':
      case 'coast':
        day = idx % 5;
        hour = 12.25 + (idx % 4) * 0.5; // Lunch / afternoon watercooler
        break;
      case 'close_deal':
        day = 1 + (idx % 4);
        hour = 14.0 + (idx % 4) * 0.75; // 2:00 PM - 4:30 PM calls
        break;
      case 'escalate':
        day = idx % 5;
        hour = 10.25 + (idx % 3) * 0.5; // Morning exec standup
        break;
      case 'slack_theater':
        day = idx % 5;
        hour = 15.5 + (idx % 3) * 0.75; // Late afternoon Loom / hype
        break;
      case 'ship':
      case 'mentor':
      default:
        day = idx % 5;
        hour = 10.5 + ((idx * 1.3) % 5.5); // Core working hours
        break;
    }

    return {
      ...turn,
      preferred_day: turn.preferred_day ?? day,
      preferred_hour: turn.preferred_hour ?? Number(hour.toFixed(2)),
    };
  });

  // Sort chronologically across the week so the live clock fires each turn right on time!
  return slots.sort(
    (a, b) =>
      (a.preferred_day ?? 0) * 24 +
      (a.preferred_hour ?? 9) -
      ((b.preferred_day ?? 0) * 24 + (b.preferred_hour ?? 9))
  );
}

