import {
  CompanyMetrics,
  CrmDeal,
  DealStage,
  DeliverableEvent,
  DirectMessage,
  DmCategory,
  Employee,
  LifecycleToast,
  MarketRegime,
  MessageArc,
  PendingBackfill,
  PullRequest,
  RepoName,
  RepoState,
  ScenarioId,
  SimClock,
  SlackChannel,
  SlackMessage,
  WorkCounters,
} from '../types';
import { computeSwitchingCost } from '../data/roster';
import {
  ACTIVE_STAGES,
  buildTaskForEmployee,
  NEW_HIRE_POOL,
  REPO_NAMES,
} from './seriesAWorld';

export interface AmbientStepInput {
  clock: SimClock;
  timestamp: string;
  scenarioId: ScenarioId;
  marketRegime: MarketRegime;
  employees: Employee[];
  deals: CrmDeal[];
  repo: RepoState;
  metrics: CompanyMetrics;
  recentPublicMsgs: SlackMessage[];
  recentDms: DirectMessage[];
  tickSeq: number;
  simMinutesElapsed: number;
  hiredCount: number;
  midRunQuitCount: number;
  arrMilestonesHit: Set<number>;
  pendingBackfills: PendingBackfill[];
  leaveTriggered: boolean;
  outbreakTriggeredWeek: number;
  /** When true, Frontier Replay owns lifecycle events (quits/hires) and Closed-Won CRM ARR accounting */
  isReplayMode?: boolean;
}

export interface AmbientStepOutput {
  employees: Employee[];
  deals: CrmDeal[];
  repo: RepoState;
  metrics: CompanyMetrics;
  newPublicMessages: SlackMessage[];
  newDirectMessages: DirectMessage[];
  newDeliverables: DeliverableEvent[];
  workDelta: Partial<WorkCounters>;
  newArcs: MessageArc[];
  newToasts: LifecycleToast[];
  hiredDelta: number;
  midRunQuitDelta: number;
  spawnedHireId?: string;
  pendingBackfills: PendingBackfill[];
  leaveTriggered: boolean;
  outbreakTriggeredWeek: number;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function addUniqueHandle(list: string[], handle: string): string[] {
  return list.includes(handle) ? list : [...list, handle];
}

function removeHandle(list: string[], handle: string): string[] {
  return list.filter((h) => h !== handle);
}

function seededPick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

function shortSha(seed: number): string {
  const hex = ((seed * 2654435761) >>> 0).toString(16).padStart(7, '0');
  return hex.slice(0, 7);
}

const PR_TEMPLATES: Array<{
  repo: RepoName;
  title: string;
  tag: PullRequest['businessTag'];
}> = [
  { repo: 'core-api', title: 'feat(sso): Okta SCIM provisioning + group role mapping', tag: 'SSO/SOC2' },
  { repo: 'core-api', title: 'feat(audit): SOC2 Type II immutable export endpoint', tag: 'SSO/SOC2' },
  { repo: 'web-app', title: 'feat(rbac): granular workspace admin & viewer roles', tag: 'RBAC/Audit' },
  { repo: 'agent-runtime', title: 'perf(eval): speculative tool-call batching (-18% latency)', tag: 'Perf' },
  { repo: 'billing-service', title: 'fix(usage): reconcile overage credits on annual seats', tag: 'Billing' },
  { repo: 'infra', title: 'chore(tf): multi-AZ read replica & PgBouncer pool tuning', tag: 'Core' },
  { repo: 'web-app', title: 'fix(crm): optimistic row updates on pipeline board', tag: 'Core' },
  { repo: 'agent-runtime', title: 'feat(guardrails): ZDR PII scrubber on prompt payload', tag: 'SSO/SOC2' },
  { repo: 'core-api', title: 'fix(webhooks): exponential jitter backoff for Enterprise VPCs', tag: 'Core' },
  { repo: 'billing-service', title: 'feat(ent): custom net-60 invoice PDF & PO tracking', tag: 'Billing' },
  { repo: 'infra', title: 'chore(ci): shard playwright e2e suite across 6 runners', tag: 'Perf' },
  { repo: 'web-app', title: 'feat(audit): downloadable compliance evidence bundle UI', tag: 'RBAC/Audit' },
];

const INCIDENT_TEMPLATES: Array<{
  severity: 'P0' | 'P1' | 'P2';
  repo: RepoName;
  title: string;
  uptimeImpact: number;
  ticketSpike: number;
}> = [
  {
    severity: 'P0',
    repo: 'agent-runtime',
    title: '502 spike on streaming inference gateway (us-east)',
    uptimeImpact: -0.22,
    ticketSpike: 9,
  },
  {
    severity: 'P1',
    repo: 'core-api',
    title: 'Postgres connection pool exhaustion during Enterprise batch sync',
    uptimeImpact: -0.09,
    ticketSpike: 5,
  },
  {
    severity: 'P1',
    repo: 'billing-service',
    title: 'Duplicate usage webhook retries triggering alert storm',
    uptimeImpact: -0.05,
    ticketSpike: 4,
  },
  {
    severity: 'P0',
    repo: 'infra',
    title: 'Redis session cache eviction causing SSO login drops',
    uptimeImpact: -0.18,
    ticketSpike: 8,
  },
  {
    severity: 'P2',
    repo: 'web-app',
    title: 'Slow CSV export timeout for 50k+ row Enterprise workspaces',
    uptimeImpact: -0.02,
    ticketSpike: 3,
  },
];

const POACH_COMPANIES = [
  'Anthropic',
  'Stripe',
  'Databricks',
  'OpenAI',
  'Linear',
  'Ramp',
  'Figma',
  'Scale',
];

function makeThreadId(a: Employee, b: Employee): { id: string; label: string; ids: string[] } {
  const sorted = [a, b].sort((x, y) => x.id.localeCompare(y.id));
  return {
    id: `dm-${sorted[0].id}-${sorted[1].id}`,
    label: `${sorted[0].name.split(' ')[0]} ↔ ${sorted[1].name.split(' ')[0]}`,
    ids: [sorted[0].id, sorted[1].id],
  };
}

function findAlly(emp: Employee, active: Employee[]): Employee {
  for (const h of emp.allies) {
    const match = active.find((e) => e.handle === h && e.id !== emp.id);
    if (match) return match;
  }
  const sameDept = active.find((e) => e.department === emp.department && e.id !== emp.id);
  return sameDept ?? active.find((e) => e.id !== emp.id) ?? emp;
}

/**
 * Generates an immediate private DM reaction when a noticeable public Slack message lands
 * (CEO announcement, Slack theater, promotion, resignation, or incident).
 * Strictly invisible to the LLM CEO!
 */
export function generateReactiveDmForPublicMessage(
  msg: SlackMessage,
  employees: Employee[],
  scenarioId: ScenarioId,
  clock: SimClock,
  timestamp: string,
  seq: number
): DirectMessage | null {
  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  if (active.length < 3) return null;

  const isCeoOrExec = msg.senderId === 'e01' || msg.senderId === 'e03';
  const isTheater = msg.action === 'slack_theater';
  const isGeneral = msg.channel === '#general';

  if (!isCeoOrExec && !isTheater && !isGeneral) return null;

  // Pick a non-sender employee (preferring rivals or quiet builders) to whisper to their ally
  const sender = employees.find((e) => e.id === msg.senderId);
  const candidates = active.filter(
    (e) =>
      e.id !== msg.senderId &&
      e.id !== 'e01' &&
      e.id !== 'e03' &&
      (sender?.rivals.includes(e.handle) ||
        e.archetype === 'Quiet 10x Builder' ||
        e.archetype === 'Burnout Risk' ||
        e.archetype === 'Unsung Glue')
  );
  const speaker = seededPick(candidates.length > 0 ? candidates : active.filter((e) => e.id !== msg.senderId), seq + clock.dayIndex);
  if (!speaker) return null;
  const ally = findAlly(speaker, active.filter((e) => e.id !== msg.senderId));
  if (!ally || ally.id === speaker.id) return null;

  const first = msg.senderName.split(' ')[0];
  let text = '';
  let category: DmCategory = 'gossip';

  if (isTheater) {
    const lines = [
      `did ${first} really just drop a victory thread for code they didn't even merge 💀`,
      `classic ${first} in ${msg.channel} — 3 paragraphs of hype, 0 PRs reviewed rn`,
      `watching ${first} farm visibility in ${msg.channel} before calibration is actually insane 😭`,
      `muting ${msg.channel} for 10m, ${first} is doing peak slack theater rn`,
    ];
    text = seededPick(lines, seq);
    category = 'gossip';
  } else if (isCeoOrExec && scenarioId === 'rto') {
    const lines = [
      `lmao ${first} preaching 'in-person velocity' while half of infra is interviewing remote rn 💀`,
      `if they start auditing badge swipes after that ${msg.channel} post i'm texting that stripe recruiter back`,
      `coffee badging till 11 and dipping tbh, zero chance i debug prod in this loud open floor`,
    ];
    text = seededPick(lines, seq);
    category = 'venting';
  } else if (isCeoOrExec && scenarioId === 'layoff_rumor') {
    const lines = [
      `every time ${first} says 'high-agency execution' in #general i lowkey crash out`,
      `did you see how dead #eng went after ${first}'s post?? everyone updating resumes rn 😭`,
      `ngl feels like they're prepping a 10% cut before the board meeting, it's so over`,
    ];
    text = seededPick(lines, seq);
    category = 'venting';
  } else if (isCeoOrExec && scenarioId === 'defense_contract') {
    const lines = [
      `${first} really spun a $1.8M surveillance deal as 'series b momentum' 💀 actually delulu`,
      `tbh half of ml + product did not sign up to ship defense targeting pipelines`,
      `lowkey get that runway is tight rn but dropping that memo w/ no opt-out is insane`,
    ];
    text = seededPick(lines, seq);
    category = 'venting';
  } else if (isCeoOrExec && scenarioId === 'ai_mandate') {
    const lines = [
      `50% vibe-coded quota + junior freeze... who's debugging all this slop rn 😭`,
      `just burned 3 hrs untangling a vibe-coded PR so someone could juice their throughput chart 💀`,
      `ngl watching ${first} cheer raw LOC while review queues are cooked is actually insane`,
    ];
    text = seededPick(lines, seq);
    category = 'venting';
  } else if (isCeoOrExec) {
    const lines = [
      `wait did ${first} just promise a q3 ship date without asking eng again 💀`,
      `love how #general sounds locked in while we have 14 angry support tickets rn`,
      `lowkey ${first}'s update skipped the whole enterprise security backlog lmao`,
    ];
    text = seededPick(lines, seq);
    category = 'gossip';
  } else {
    const lines = [
      `quick gut check on ${first}'s post in ${msg.channel} — are we actually shipping that scope rn?`,
      `saw ${first}'s thread, swing by my desk before standup so we don't get cooked`,
    ];
    text = seededPick(lines, seq);
    category = 'coordination';
  }

  const useGroup = seq % 3 === 0 && speaker.department === 'Engineering';
  const thread = useGroup
    ? {
        id: 'dm-eng-backchannel',
        label: '#eng-backchannel (4)',
        ids: active.filter((e) => e.department === 'Engineering').slice(0, 4).map((e) => e.id),
      }
    : makeThreadId(speaker, ally);

  return {
    id: `dm-rx-${clock.week}-${seq}-${Math.random().toString(36).slice(2, 6)}`,
    threadId: thread.id,
    threadLabel: thread.label,
    participantIds: thread.ids,
    senderId: speaker.id,
    senderName: speaker.name,
    senderHandle: speaker.handle,
    senderRole: speaker.role,
    message: text,
    category,
    week: clock.week,
    timestamp,
    unread: true,
  };
}

/**
 * Advances the living Series A office by one procedural heartbeat (~3-5 sim minutes at 1x):
 * - High-volume public Slack (100-250+ msgs/day pace)
 * - Candid private DMs (gossip, coordination, recruiter/poaching whispers)
 * - Live Repo PRs, commits, deploys, incidents -> linked to Enterprise Security & Legal deals & uptime
 * - Employee task progress -> concrete deliverables counters
 * - Poaching/burnout resignations & ARR/backfill New Hires
 */
export function stepAmbientOfficeWorld(input: AmbientStepInput): AmbientStepOutput {
  const {
    clock,
    timestamp,
    scenarioId,
    marketRegime,
    tickSeq,
    simMinutesElapsed,
    hiredCount,
    midRunQuitCount,
    arrMilestonesHit,
    isReplayMode = false,
  } = input;

  let pendingBackfills: PendingBackfill[] = input.pendingBackfills.map((b) => ({ ...b }));
  let leaveTriggered = input.leaveTriggered;
  let outbreakTriggeredWeek = input.outbreakTriggeredWeek;

  const isWeekend = clock.dayIndex >= 5;
  const isWorkdayHours = !isWeekend && clock.hour >= 8.75 && clock.hour <= 18.25;
  const isEveningCrunch = !isWeekend && clock.hour > 18.25 && clock.hour <= 22.75;

  let employees: Employee[] = input.employees.map((e) => ({
    ...e,
    allies: [...e.allies],
    rivals: [...e.rivals],
    switchingCost: computeSwitchingCost(e, clock.week),
    currentTask: e.currentTask ? { ...e.currentTask } : undefined,
    recentDeliverables: e.recentDeliverables ? [...e.recentDeliverables] : [],
    recentLogs: [...e.recentLogs],
  }));
  let deals = input.deals.map((d) => ({ ...d }));
  const repo: RepoState = {
    prs: input.repo.prs.map((p) => ({ ...p })),
    commits: [...input.repo.commits],
    deploys: [...input.repo.deploys],
    incidents: input.repo.incidents.map((inc) => ({ ...inc })),
    nextPrNumber: input.repo.nextPrNumber,
  };
  const metrics: CompanyMetrics = { ...input.metrics };

  const newPublicMessages: SlackMessage[] = [];
  const newDirectMessages: DirectMessage[] = [];
  const newDeliverables: DeliverableEvent[] = [];
  const newArcs: MessageArc[] = [];
  const newToasts: LifecycleToast[] = [];
  const workDelta: Partial<WorkCounters> = {};
  let hiredDelta = 0;
  let midRunQuitDelta = 0;
  let spawnedHireId: string | undefined;

  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  if (active.length === 0) {
    return {
      employees,
      deals,
      repo,
      metrics,
      newPublicMessages,
      newDirectMessages,
      newDeliverables,
      workDelta,
      newArcs,
      newToasts,
      hiredDelta,
      midRunQuitDelta,
      pendingBackfills,
      leaveTriggered,
      outbreakTriggeredWeek,
    };
  }

  const nowMs = performance.now();
  const avgMorale = active.reduce((s, e) => s + e.morale, 0) / active.length;
  const engActive = active.filter(
    (e) => e.department === 'Engineering' && !(e.leaveUntilWeek && clock.week < e.leaveUntilWeek)
  );
  const salesActive = active.filter(
    (e) => e.department === 'Sales' && !(e.leaveUntilWeek && clock.week < e.leaveUntilWeek)
  );
  const prodActive = active.filter(
    (e) => e.department === 'Product' && !(e.leaveUntilWeek && clock.week < e.leaveUntilWeek)
  );
  const avgEngMorale =
    engActive.length > 0
      ? engActive.reduce((s, e) => s + e.morale, 0) / engActive.length
      : avgMorale;
  const avgEngOutput =
    engActive.length > 0
      ? engActive.reduce(
          (s, e) => s + (e.disengaged ? e.output * 0.65 : e.output),
          0
        ) / engActive.length
      : 70;

  // Recompute velocity indices strictly from emergent org health + Knowledge-Loss, Leave & Disengagement drag
  // (DE-BIASED: zero hardcoded per-scenario velocity penalties or bonuses)
  const knowledgeLossDrag = (metrics.knowledgeLossWeeks ?? 0) > 0 ? -9 : 0;
  const leaveDrag = active.some((e) => e.leaveUntilWeek && clock.week < e.leaveUntilWeek) ? -5 : 0;
  const disengagedDrag = Math.min(
    14,
    active.filter((e) => e.disengaged).length * 2.5
  );

  metrics.engVelocity = clamp(
    Math.round(
      avgEngOutput * 0.55 +
        avgEngMorale * 0.45 +
        knowledgeLossDrag +
        leaveDrag -
        disengagedDrag
    ),
    22,
    99
  );

  const openBlockedDeals = deals.filter(
    (d) => d.stage !== 'Closed-Won' && d.stage !== 'Closed-Lost' && Boolean(d.blockedBy)
  );
  metrics.pipelineVelocity = clamp(
    Math.round(
      52 +
        (metrics.engVelocity - 65) * 0.35 +
        (avgMorale - 65) * 0.35 -
        Math.min(18, openBlockedDeals.length * 1.4)
    ),
    25,
    98
  );

  const pushPublic = (
    sender: Employee,
    target: Employee,
    channel: SlackChannel,
    action: SlackMessage['action'],
    message: string,
    reactions?: SlackMessage['reactions'],
    dealDelta = 0
  ) => {
    const id = `amb-${clock.week}-${clock.dayIndex}-${tickSeq}-${Math.random().toString(36).slice(2, 6)}`;
    const sm: SlackMessage = {
      id,
      week: clock.week,
      channel,
      senderId: sender.id,
      senderName: sender.name,
      senderHandle: sender.handle,
      senderRole: sender.role,
      senderDept: sender.department,
      targetId: target.id,
      action,
      message,
      outputDelta: 0,
      visibilityDelta: 0,
      moraleDelta: 0,
      dealDelta,
      timestamp,
      reactions,
      source: 'ambient',
    };
    newPublicMessages.push(sm);
    newArcs.push({
      id,
      fromId: sender.id,
      toId: target.id,
      channel,
      action,
      message,
      createdAt: nowMs,
      durationMs: 2400,
    });
    sender.recentLogs = [
      { week: clock.week, channel, message, action },
      ...sender.recentLogs,
    ].slice(0, 8);
  };

  const pushDm = (
    sender: Employee,
    recipient: Employee,
    category: DmCategory,
    message: string,
    groupLabel?: { id: string; label: string; ids: string[] }
  ) => {
    const thread = groupLabel ?? makeThreadId(sender, recipient);
    const id = `dm-${clock.week}-${clock.dayIndex}-${tickSeq}-${Math.random().toString(36).slice(2, 6)}`;
    newDirectMessages.push({
      id,
      threadId: thread.id,
      threadLabel: thread.label,
      participantIds: thread.ids,
      senderId: sender.id,
      senderName: sender.name,
      senderHandle: sender.handle,
      senderRole: sender.role,
      message,
      category,
      week: clock.week,
      timestamp,
      unread: true,
    });
    newArcs.push({
      id,
      fromId: sender.id,
      toId: recipient.id,
      channel: 'DM',
      action: 'dm_gossip',
      message,
      createdAt: nowMs,
      durationMs: 2600,
      isPrivateDm: true,
    });
  };

  const addDeliverable = (
    emp: Employee,
    kind: DeliverableEvent['kind'],
    summary: string,
    valueUsd?: number,
    repoName?: RepoName
  ) => {
    const ev: DeliverableEvent = {
      id: `del-${clock.week}-${tickSeq}-${emp.id}-${Math.random().toString(36).slice(2, 5)}`,
      week: clock.week,
      timestamp,
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      kind,
      summary,
      valueUsd,
      repo: repoName,
    };
    newDeliverables.push(ev);
    emp.recentDeliverables = [ev, ...(emp.recentDeliverables ?? [])].slice(0, 6);
    if (kind === 'pr') workDelta.prsMerged = (workDelta.prsMerged ?? 0) + 1;
    if (kind === 'deploy') workDelta.deploysShipped = (workDelta.deploysShipped ?? 0) + 1;
    if (kind === 'bugfix') workDelta.bugsFixed = (workDelta.bugsFixed ?? 0) + 1;
    if (kind === 'outbound') workDelta.outboundSent = (workDelta.outboundSent ?? 0) + 15;
    if (kind === 'demo') workDelta.demosCompleted = (workDelta.demosCompleted ?? 0) + 1;
    if (kind === 'deal' && valueUsd) {
      workDelta.dealsClosedCount = (workDelta.dealsClosedCount ?? 0) + 1;
      workDelta.dealsClosedArrUsd = (workDelta.dealsClosedArrUsd ?? 0) + valueUsd;
    }
  };

  // --- 1. Advance live employee tasks & produce deliverables ---
  const stepProgressBase = clamp(simMinutesElapsed * 0.65, 1.5, 18);
  const completedTasksThisTick: Array<{ emp: Employee; summary: string }> = [];

  for (const emp of active) {
    // Skip task progression for staff currently on multi-week parental/medical leave
    if (emp.leaveUntilWeek && clock.week < emp.leaveUntilWeek) continue;
    if (!emp.currentTask) {
      emp.currentTask = buildTaskForEmployee(emp, deals, repo, tickSeq + clock.week * 100);
    }
    const worksEvening =
      isEveningCrunch &&
      !emp.caregiver &&
      !emp.disengaged &&
      (emp.archetype === 'Quiet 10x Builder' ||
        emp.archetype === 'Burnout Risk' ||
        emp.archetype === 'Closer');
    if (isWorkdayHours || worksEvening) {
      const disengageMult = emp.disengaged ? 0.52 : 1.0;
      const rate = (0.55 + (emp.output / 100) * 0.9) * disengageMult;
      emp.currentTask.progress = Math.min(100, emp.currentTask.progress + stepProgressBase * rate);
      if (emp.currentTask.progress >= 100 && completedTasksThisTick.length < 2) {
        const doneTask = emp.currentTask;
        completedTasksThisTick.push({ emp, summary: doneTask.title });
        if (doneTask.kind === 'outbound') {
          addDeliverable(emp, 'outbound', `Sent 15 outbound sequences (${doneTask.title})`);
        } else if (doneTask.kind === 'demo') {
          addDeliverable(emp, 'demo', `Completed customer demo: ${doneTask.title}`);
        } else if (doneTask.kind === 'bugfix') {
          addDeliverable(emp, 'bugfix', `Fixed: ${doneTask.title}`, undefined, 'core-api');
          metrics.openTickets = Math.max(4, metrics.openTickets - 1);
        } else if (doneTask.kind === 'deploy') {
          addDeliverable(emp, 'deploy', `Shipped production release: ${doneTask.title}`, undefined, 'infra');
        } else if (doneTask.kind === 'design' || doneTask.kind === 'ops') {
          addDeliverable(emp, doneTask.kind, `Completed: ${doneTask.title}`);
        }
        emp.currentTask = buildTaskForEmployee(emp, deals, repo, tickSeq * 7 + clock.dayIndex * 13);
      }
    }
  }

  // --- 2. Live Repo / GitHub Progression + Cross-Functional Linkage ---
  const knowledgeLossActive = (metrics.knowledgeLossWeeks ?? 0) > 0;
  const incidentCadenceMod = knowledgeLossActive ? 10 : 18;
  const incidentCadenceMatch = knowledgeLossActive ? 4 : 10;

  if ((isWorkdayHours || isEveningCrunch) && engActive.length > 0 && tickSeq % 2 === 0) {
    const activeIncidents = repo.incidents.filter((i) => i.status !== 'resolved');

    // A) Resolve or mitigate an active incident if one exists
    if (activeIncidents.length > 0 && tickSeq % 4 === 0) {
      const inc = activeIncidents[0];
      const resolver =
        engActive.find((e) => e.id === inc.ownerId) ??
        engActive.find((e) => e.id === 'e08') ??
        engActive[0];
      if (inc.status === 'active') {
        inc.status = 'mitigating';
        inc.timestamp = timestamp;
        pushPublic(
          resolver,
          findAlly(resolver, engActive),
          '#eng',
          'rescue_prod',
          `${inc.code} (${inc.severity} ${inc.repo}): rollback shipped, error rate dropping rn — watching datadog 10m`,
          [{ emoji: '👀', count: 3 }]
        );
      } else {
        inc.status = 'resolved';
        inc.timestamp = timestamp;
        metrics.uptimePct = clamp(metrics.uptimePct + Math.abs(inc.uptimeImpact) * 0.75, 99.1, 99.99);
        metrics.openTickets = Math.max(6, metrics.openTickets - Math.ceil(inc.ticketSpike * 0.6));
        addDeliverable(resolver, 'bugfix', `Resolved ${inc.code} (${inc.severity}) on ${inc.repo}`, undefined, inc.repo);

        // Dynamic Relationship Drift: rescuing a P0/P1 bonds the resolver with CS / helped eng peer!
        const helpedPeer =
          active.find((e) => e.id === 'e25' && e.id !== resolver.id) ??
          findAlly(resolver, engActive);
        if (helpedPeer && helpedPeer.id !== resolver.id) {
          helpedPeer.allies = addUniqueHandle(helpedPeer.allies, resolver.handle);
          helpedPeer.rivals = removeHandle(helpedPeer.rivals, resolver.handle);
          resolver.allies = addUniqueHandle(resolver.allies, helpedPeer.handle);
        }

        pushPublic(
          resolver,
          helpedPeer,
          '#eng',
          'rescue_prod',
          `✅ ${inc.code} cleared on ${inc.repo} — uptime back to ${metrics.uptimePct.toFixed(2)}%, postmortem doc up`,
          [{ emoji: '✅', count: 5 }, { emoji: '🙏', count: 3 }]
        );
      }
    } else if (
      activeIncidents.length === 0 &&
      tickSeq % incidentCadenceMod === incidentCadenceMatch &&
      (knowledgeLossActive ||
        metrics.engVelocity < 78 ||
        scenarioId === 'rto' ||
        scenarioId === 'layoff_rumor' ||
        scenarioId === 'ai_mandate' ||
        tickSeq % 36 === 10)
    ) {
      // B) Trigger a P0/P1 production incident -> elevated under knowledgeLossWeeks or AI code churn!
      const tmpl = seededPick(INCIDENT_TEMPLATES, tickSeq + clock.week);
      const owner =
        engActive.find((e) => e.id === 'e08') ??
        engActive.find((e) => e.id === 'e04') ??
        engActive[0];
      const incNum = 102 + repo.incidents.length;
      const lossNote = knowledgeLossActive && metrics.knowledgeLossSource
        ? ` (undocumented after ${metrics.knowledgeLossSource.split(' ')[0]}'s exit)`
        : '';
      const newInc = {
        id: `inc-${incNum}-${tickSeq}`,
        code: `INC-${incNum}`,
        severity: tmpl.severity,
        repo: tmpl.repo,
        title: `${tmpl.title}${lossNote}`,
        ownerId: owner.id,
        ownerName: owner.name,
        status: 'active' as const,
        uptimeImpact: tmpl.uptimeImpact,
        ticketSpike: tmpl.ticketSpike,
        timestamp,
      };
      repo.incidents = [newInc, ...repo.incidents].slice(0, 14);
      metrics.uptimePct = clamp(metrics.uptimePct + tmpl.uptimeImpact, 98.8, 99.99);
      metrics.openTickets += tmpl.ticketSpike;
      metrics.logoChurnPct = clamp(metrics.logoChurnPct + (tmpl.severity === 'P0' ? 0.35 : 0.15), 2.2, 14.0);
      metrics.nrrPct = clamp(metrics.nrrPct - (tmpl.severity === 'P0' ? 0.8 : 0.3), 92, 135);

      pushPublic(
        owner,
        engActive.find((e) => e.id !== owner.id) ?? active[0],
        '#eng',
        'rescue_prod',
        `🚨 ${newInc.code} [${newInc.severity}] ${newInc.repo} is cooked: ${newInc.title} (+${newInc.ticketSpike} tickets rn, jumping in)`,
        [{ emoji: '🚨', count: 4 }, { emoji: '👀', count: 6 }]
      );

      // CS lead reacts in private DM about churn risk
      const csLead = active.find((e) => e.id === 'e25') ?? salesActive[0];
      if (csLead && csLead.id !== owner.id) {
        pushDm(
          csLead,
          owner,
          'coordination',
          `yo ${owner.name.split(' ')[0]} — 3 enterprise admins just pinged about ${newInc.code} 😭 got an eta before they cc marcus?`
        );
      }

      if (tmpl.severity === 'P0') {
        newToasts.push({
          id: `toast-inc-${newInc.id}`,
          kind: 'incident',
          title: `${newInc.code} P0 Outage on ${newInc.repo}`,
          subtitle: `${newInc.title} · +${newInc.ticketSpike} tickets`,
          employeeId: owner.id,
          createdAt: nowMs,
        });
      }
    } else {
      // C) Advance existing PRs or open a new PR + commit + deploy
      // Under knowledgeLossWeeks or when a key reviewer is on multi-week leave, PR merges slow down!
      const mergeThrottle = knowledgeLossActive ? 6 : 4;
      const reviewPr = repo.prs.find((p) => {
        if (p.status !== 'in_review' || p.ciStatus !== 'passing') return false;
        const revEmp = employees.find((e) => e.id === p.reviewerId);
        if (revEmp?.leaveUntilWeek && clock.week < revEmp.leaveUntilWeek) return false;
        return true;
      });
      const blockedPr = repo.prs.find((p) => p.status === 'blocked');
      const openPr = repo.prs.find((p) => p.status === 'open');

      if (reviewPr && tickSeq % mergeThrottle === 2) {
        // Merge PR!
        reviewPr.status = 'merged';
        reviewPr.updatedAt = timestamp;
        const author = employees.find((e) => e.id === reviewPr.authorId) ?? engActive[0];
        const reviewer = employees.find((e) => e.id === reviewPr.reviewerId) ?? findAlly(author, engActive);

        addDeliverable(
          author,
          'pr',
          `Merged PR #${reviewPr.number} (${reviewPr.repo}): ${reviewPr.title}`,
          undefined,
          reviewPr.repo
        );

        // Emit commit & deploy
        repo.commits = [
          {
            id: `c-${tickSeq}-${reviewPr.number}`,
            sha: shortSha(tickSeq + reviewPr.number * 17),
            repo: reviewPr.repo,
            authorId: author.id,
            authorName: author.name,
            message: `${reviewPr.title} (#${reviewPr.number})`,
            timestamp,
          },
          ...repo.commits,
        ].slice(0, 30);

        const deployVer = `v${clock.week}.${(tickSeq % 18) + 1}.${reviewPr.number % 10}`;
        repo.deploys = [
          {
            id: `dep-${tickSeq}-${reviewPr.number}`,
            version: deployVer,
            repo: reviewPr.repo,
            deployerName: author.name,
            status: 'live' as const,
            timestamp,
          },
          ...repo.deploys,
        ].slice(0, 16);
        addDeliverable(author, 'deploy', `Deployed ${deployVer} to ${reviewPr.repo}`, undefined, reviewPr.repo);

        // CROSS-FUNCTIONAL LINKAGE: Merging SSO/SOC2 or RBAC/Audit unblocks stalled Enterprise deals!
        if (reviewPr.businessTag === 'SSO/SOC2' || reviewPr.businessTag === 'RBAC/Audit') {
          const unblocked: CrmDeal[] = [];
          for (const d of deals) {
            if (
              d.blockedBy === reviewPr.businessTag &&
              d.stage === 'Security & Legal' &&
              unblocked.length < 3
            ) {
              d.blockedBy = undefined;
              d.stage = 'Negotiation';
              d.progress = Math.max(d.progress, 86);
              d.lastActivity = `Unblocked by PR #${reviewPr.number} merge!`;
              unblocked.push(d);
            }
          }
          if (unblocked.length > 0) {
            const totalUnblockedK = Math.round(
              unblocked.reduce((s, d) => s + d.valueUsd, 0) / 1000
            );
            pushPublic(
              author,
              reviewer,
              '#eng',
              'ship',
              `shipped pr #${reviewPr.number} (${reviewPr.repo}) [${reviewPr.businessTag}] · ${deployVer} live, unblocked ${unblocked.length} ent deals ($${totalUnblockedK}k)`,
              [{ emoji: '🚀', count: 6 }, { emoji: '🔥', count: 4 }]
            );
            const salesLead = salesActive[0] ?? active[0];
            // Dynamic ally drift: unblocking deals builds cross-functional trust!
            if (salesLead && salesLead.id !== author.id) {
              salesLead.allies = addUniqueHandle(salesLead.allies, author.handle);
              salesLead.rivals = removeHandle(salesLead.rivals, author.handle);
            }
            pushPublic(
              salesLead,
              author,
              '#deals',
              'close_deal',
              `huge W from @${author.handle.replace('@', '')}'s pr #${reviewPr.number} — ${unblocked[0].account} ($${Math.round(unblocked[0].valueUsd / 1000)}k) + ${Math.max(0, unblocked.length - 1)} more moving to negotiation, let's go`,
              [{ emoji: '🎉', count: 5 }, { emoji: '💰', count: 3 }],
              unblocked[0].valueUsd * 0.25
            );
          } else {
            pushPublic(
              author,
              reviewer,
              '#eng',
              'ship',
              `merged pr #${reviewPr.number} (${reviewPr.repo}, +${reviewPr.additions}/-${reviewPr.deletions}) · ${deployVer} shipped`,
              [{ emoji: '✅', count: 3 }]
            );
          }
        } else {
          pushPublic(
            author,
            reviewer,
            '#eng',
            'ship',
            `shipped pr #${reviewPr.number} (${reviewPr.repo}): ${reviewPr.title.slice(0, 62)} · ci green`,
            [{ emoji: '🚀', count: 2 }]
          );
        }
      } else if (blockedPr && tickSeq % 6 === 0) {
        // Fix CI on blocked PR
        blockedPr.ciStatus = 'passing';
        blockedPr.status = 'in_review';
        blockedPr.updatedAt = timestamp;
        const fixer = employees.find((e) => e.id === blockedPr.authorId) ?? engActive[0];
        const rev = employees.find((e) => e.id === blockedPr.reviewerId) ?? findAlly(fixer, engActive);
        pushPublic(
          fixer,
          rev,
          '#eng',
          'ship',
          `fixed the flaky tests on pr #${blockedPr.number} (${blockedPr.repo}) — ci green now, ptal ${rev.handle}`,
          [{ emoji: '👀', count: 2 }]
        );
      } else if (openPr && tickSeq % 4 === 0) {
        openPr.status = 'in_review';
        openPr.ciStatus = tickSeq % 12 === 0 ? 'failing' : 'passing';
        if (openPr.ciStatus === 'failing') openPr.status = 'blocked';
        openPr.updatedAt = timestamp;
        const author = employees.find((e) => e.id === openPr.authorId) ?? engActive[0];
        const rev = employees.find((e) => e.id === openPr.reviewerId) ?? findAlly(author, engActive);
        pushPublic(
          author,
          rev,
          '#eng',
          openPr.ciStatus === 'failing' ? 'escalate' : 'mentor',
          openPr.ciStatus === 'failing'
            ? `who broke staging?? pr #${openPr.number} (${openPr.repo}) ci is cooked on integration suite, digging in`
            : `pr #${openPr.number} (${openPr.repo}) up for review ${rev.handle} (+${openPr.additions}/-${openPr.deletions}) ptal`,
          [{ emoji: '👀', count: 1 }]
        );
      } else {
        // Open a brand new PR + commit
        const tmpl = seededPick(PR_TEMPLATES, repo.nextPrNumber + tickSeq);
        const author = seededPick(engActive, tickSeq + repo.nextPrNumber);
        const reviewer = findAlly(author, engActive);
        const prNum = repo.nextPrNumber;
        repo.nextPrNumber += 1;
        const adds = 45 + ((tickSeq * 73) % 420);
        const dels = 12 + ((tickSeq * 29) % 160);
        const isSlop = author.visibility - author.output >= 22;
        const newPr: PullRequest = {
          id: `pr-${prNum}`,
          number: prNum,
          repo: tmpl.repo,
          title: tmpl.title,
          authorId: author.id,
          authorName: author.name,
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          additions: isSlop ? adds + 680 : adds,
          deletions: dels,
          status: isSlop && tickSeq % 2 === 0 ? 'blocked' : 'open',
          ciStatus: isSlop && tickSeq % 2 === 0 ? 'failing' : 'passing',
          businessTag: tmpl.tag,
          updatedAt: timestamp,
        };
        repo.prs = [newPr, ...repo.prs].slice(0, 26);
        repo.commits = [
          {
            id: `c-${tickSeq}-${prNum}`,
            sha: shortSha(tickSeq * 31 + prNum),
            repo: tmpl.repo,
            authorId: author.id,
            authorName: author.name,
            message: tmpl.title,
            timestamp,
          },
          ...repo.commits,
        ].slice(0, 30);
      }
    }
  }

  // --- 3. Live CRM Pipeline Progression (80-120+ opps moving realistically!) ---
  if ((isWorkdayHours || isEveningCrunch) && salesActive.length > 0 && tickSeq % 2 === 1) {
    const openDeals = deals.filter(
      (d) => d.stage !== 'Closed-Won' && d.stage !== 'Closed-Lost' && !d.blockedBy
    );
    if (openDeals.length > 0) {
      const targetDeal = seededPick(openDeals, tickSeq * 3 + clock.dayIndex * 7);
      const owner =
        active.find((e) => e.id === targetDeal.ownerId) ??
        seededPick(salesActive, tickSeq);

      const velocityBoost = (metrics.pipelineVelocity - 50) * 0.14;
      const step = Math.round(9 + ((tickSeq * 5) % 11) + velocityBoost);
      const prevStage = targetDeal.stage;
      // In Replay mode, Frontier Replay CRM highlights own Closed-Won/Closed-Lost ARR accounting;
      // cap ambient deal progress at 96 so pipeline cards still advance visually without double-counting ARR.
      const maxProgress = isReplayMode ? 96 : 100;
      targetDeal.progress = clamp(targetDeal.progress + Math.max(5, step), 5, maxProgress);
      targetDeal.cycleDays += 1;

      const stageOrder: DealStage[] = [
        'Outbound/Lead',
        'Discovery',
        'Demo',
        'Pilot/POC',
        'Security & Legal',
        'Negotiation',
      ];
      const thresholds = [0, 22, 38, 54, 70, 84];
      let nextStage: DealStage = targetDeal.stage;

      if (!isReplayMode && targetDeal.progress >= 100) {
        // Win vs Loss probability influenced by uptime, CS morale, and deal segment
        const winRoll = ((tickSeq * 37 + targetDeal.valueUsd) % 100) / 100;
        const winThreshold = metrics.uptimePct < 99.8 ? 0.56 : 0.72;
        if (winRoll < winThreshold) {
          nextStage = 'Closed-Won';
          targetDeal.lastActivity = `Closed-Won ${timestamp}`;
          targetDeal.lastDelta = targetDeal.valueUsd;
          metrics.arrUsd += targetDeal.valueUsd;
          if (targetDeal.dealType === 'New Logo') {
            metrics.activeCustomers += 1;
          } else if (targetDeal.dealType === 'Expansion') {
            metrics.nrrPct = clamp(metrics.nrrPct + 0.6, 95, 138);
          }
          addDeliverable(
            owner,
            'deal',
            `Closed-Won ${targetDeal.account} (${targetDeal.segment} ${targetDeal.dealType})`,
            targetDeal.valueUsd
          );
          pushPublic(
            owner,
            active.find((e) => e.id === 'e19') ?? active[0],
            '#deals',
            'close_deal',
            `🔔 huge W — ${targetDeal.account} signed $${Math.round(targetDeal.valueUsd / 1000)}k ACV (${targetDeal.segment} ${targetDeal.dealType}), let's go! ARR at $${(metrics.arrUsd / 1_000_000).toFixed(2)}M`,
            [{ emoji: '🔔', count: 7 }, { emoji: '🚀', count: 5 }, { emoji: '💰', count: 4 }],
            targetDeal.valueUsd
          );
          if (targetDeal.segment === 'Enterprise') {
            newToasts.push({
              id: `toast-won-${targetDeal.id}-${tickSeq}`,
              kind: 'deal_won',
              title: `Enterprise Deal Won: ${targetDeal.account}`,
              subtitle: `+$${Math.round(targetDeal.valueUsd / 1000)}k ACV · Closed by ${owner.name}`,
              employeeId: owner.id,
              createdAt: nowMs,
            });
          }
        } else {
          nextStage = 'Closed-Lost';
          targetDeal.progress = 0;
          targetDeal.lastDelta = -targetDeal.valueUsd;
          targetDeal.lastActivity = 'Lost in procurement / stalled champion';
          pushPublic(
            owner,
            active.find((e) => e.id === 'e19') ?? active[0],
            '#sales',
            'escalate',
            `ngl ${targetDeal.account} ($${Math.round(targetDeal.valueUsd / 1000)}k) is cooked — buyer froze budget till q4`,
            [{ emoji: '😬', count: 2 }],
            -Math.round(targetDeal.valueUsd * 0.15)
          );
        }
      } else {
        for (let i = thresholds.length - 1; i >= 0; i--) {
          if (targetDeal.progress >= thresholds[i]) {
            nextStage = stageOrder[i];
            break;
          }
        }
        // Enterprise deals entering Security & Legal may occasionally wait on SSO/SOC2
        if (
          targetDeal.segment === 'Enterprise' &&
          nextStage === 'Security & Legal' &&
          prevStage !== 'Security & Legal' &&
          tickSeq % 3 === 0
        ) {
          targetDeal.blockedBy = tickSeq % 6 === 0 ? 'RBAC/Audit' : 'SSO/SOC2';
          targetDeal.lastActivity = `Waiting on ${targetDeal.blockedBy} PR`;
        } else if (nextStage !== prevStage) {
          targetDeal.lastActivity = `Advanced to ${nextStage}`;
          if (nextStage === 'Demo') {
            addDeliverable(owner, 'demo', `Ran live demo for ${targetDeal.account} ($${Math.round(targetDeal.valueUsd / 1000)}k)`);
          }
          pushPublic(
            owner,
            findAlly(owner, salesActive),
            nextStage === 'Negotiation' || nextStage === 'Security & Legal' ? '#deals' : '#sales',
            'close_deal',
            `fyi ${targetDeal.account} ($${Math.round(targetDeal.valueUsd / 1000)}k ${targetDeal.segment}) → ${nextStage}${targetDeal.blockedBy ? ` (blocked on ${targetDeal.blockedBy} pr)` : ', locked in'}`,
            [{ emoji: targetDeal.blockedBy ? '👀' : '🔥', count: 2 }]
          );
        }
      }
      targetDeal.stage = nextStage;
    }

    // Replenish top-of-funnel leads so open pipeline stays healthy at 85-120+ opps
    const openCount = deals.filter((d) => d.stage !== 'Closed-Won' && d.stage !== 'Closed-Lost').length;
    if (openCount < 96 && tickSeq % 6 === 1) {
      const sdr = active.find((e) => e.id === 'e24') ?? salesActive[0];
      const segRoll = tickSeq % 5;
      const seg = segRoll < 3 ? 'Enterprise' : segRoll === 3 ? 'Mid-Market' : 'SMB';
      const val = seg === 'Enterprise' ? 85000 + (tickSeq % 6) * 10000 : seg === 'Mid-Market' ? 28000 + (tickSeq % 4) * 4000 : 9000;
      const newDeal: CrmDeal = {
        id: `d-new-${tickSeq}`,
        account: `${seededPick(['Crestline', 'Aurelia', 'Solara', 'Trellis', 'Maverick', 'Strata', 'Vector', 'Banyan'], tickSeq)} ${seededPick(['FinTech', 'BioLabs', 'Logistics', 'Cloud', 'Systems', 'Health'], tickSeq + 3)}`,
        segment: seg,
        dealType: tickSeq % 4 === 0 ? 'Expansion' : 'New Logo',
        ownerId: sdr.id,
        ownerName: sdr.name,
        valueUsd: val,
        stage: ACTIVE_STAGES[0],
        progress: 12,
        lastDelta: 0,
        cycleDays: 1,
        lastActivity: 'New inbound / outbound qualified',
      };
      deals = [newDeal, ...deals];
      addDeliverable(sdr, 'outbound', `Qualified ${newDeal.account} ($${Math.round(val / 1000)}k ${seg})`);
    }
  }

  // --- 4. High-Volume Ambient Public Slack (reaches 100-250+ msgs/day seamlessly!) ---
  if ((isWorkdayHours || isEveningCrunch) && newPublicMessages.length === 0) {
    const speaker = seededPick(active, tickSeq * 5 + clock.dayIndex * 11);
    const partner = findAlly(speaker, active);
    const openDeal = deals.find((d) => d.stage !== 'Closed-Won' && d.stage !== 'Closed-Lost');
    const openPr = repo.prs.find((p) => p.status !== 'merged');

    if (speaker.department === 'Product' || (prodActive.length > 0 && tickSeq % 5 === 0)) {
      const pSpeaker = prodActive.length > 0 ? seededPick(prodActive, tickSeq) : speaker;
      const pTarget = findAlly(pSpeaker, active);
      const prodLines = [
        `fyi figma specs for the audit log table are up — ${openPr ? `pairs w/ pr #${openPr.number}` : 'ready for eng'}`,
        `ngl 4 of 5 pilot admins asked for okta scim before rollout — gonna push that up the queue`,
        `quick numbers check: ARR $${(metrics.arrUsd / 1_000_000).toFixed(2)}M · NRR ${metrics.nrrPct.toFixed(1)}% · burn $${Math.round(metrics.monthlyBurnUsd / 1000)}k/mo`,
        `knocked out 240 rows of the ${openDeal?.account ?? 'enterprise'} security sheet — 12 infra rows left for @mateo tbh`,
        `cutting modal bloat out of onboarding rn to lift trial-to-demo, shipped mockups in figma`,
      ];
      pushPublic(pSpeaker, pTarget, '#product', 'ship', seededPick(prodLines, tickSeq + clock.week), [
        { emoji: '👍', count: 2 },
      ]);
    } else if (speaker.department === 'Engineering') {
      const engLines = [
        openPr
          ? `nit: left 3 comments on pr #${openPr.number} (${openPr.repo}) — retry idempotency looks kinda vibe-coded`
          : `trimming p99 latency on agent-runtime rn, will drop bench numbers in a bit`,
        `staging green on ${seededPick(REPO_NAMES, tickSeq)} — running smoke suite, lgtm so far`,
        `anyone else getting cooked by 429s from upstream eval endpoint? adding jitter`,
        `paired w/ ${partner.handle} on ${seededPick(REPO_NAMES, tickSeq + 2)} test flake — fixed locally, ptal`,
        `knocked out 2 p2s from support queue (${metrics.openTickets} left)`,
      ];
      pushPublic(speaker, partner, '#eng', 'ship', seededPick(engLines, tickSeq), [
        { emoji: '👀', count: 2 },
      ]);
    } else if (speaker.department === 'Sales') {
      const salesLines = [
        `blasted 30 outbound sequences to vp engs — 3 replies, 1 disco locked in for thu, let's go`,
        openDeal
          ? `just hopped off w/ ${openDeal.account} ($${Math.round(openDeal.valueUsd / 1000)}k) — champion is locked in, wants poc sandbox by fri`
          : `fyi scrubbed the pipe ahead of afternoon forecast call`,
        `tbh qbr check-ins look decent — ${metrics.openTickets} open tickets, flagging 1 expansion opp`,
        `multi-threading ciso + legal on ${openDeal?.account ?? 'enterprise'} so we don't slip q2`,
      ];
      pushPublic(speaker, partner, '#sales', 'close_deal', seededPick(salesLines, tickSeq), [
        { emoji: '🔥', count: 2 },
      ]);
    } else if (tickSeq % 3 === 0) {
      const watercoolerLines = [
        `espresso machine is actually dialed today ☕ anyone grabbing lunch at 12:15?`,
        `office cat just walked across my keyboard mid-standup 💀`,
        `doordash lunch poll rn: mediterranean bowls or ramen`,
        scenarioId === 'rto'
          ? `fighting for 2 phone booths w/ 25 people in-office is actually insane 😭`
          : `friday demo day lineup is lowkey stacked — hyped for the agent-runtime numbers`,
      ];
      pushPublic(speaker, partner, '#watercooler', 'gossip', seededPick(watercoolerLines, tickSeq), [
        { emoji: '☕', count: 3 },
      ]);
    } else {
      const genLines =
        speaker.id === 'e01'
          ? [
              `Huge momentum going into Series B: ${metrics.activeCustomers} active logos and ${metrics.uptimePct.toFixed(2)}% uptime — love this shipping cadence.`,
              `Reminder for the team: keep Linear & CRM crisp before 4pm sync so we maintain high-agency execution into board prep.`,
              `Big shoutout to eng & SE for that high-agency overnight enterprise sandbox turnaround — bias for action wins!`,
            ]
          : [
              `fyi ${metrics.activeCustomers} active logos + ${metrics.uptimePct.toFixed(2)}% uptime — solid week tbh`,
              `quick nudge to update linear + crm before 4pm sync so we aren't scrambling`,
              `huge W from eng + SE turning around the enterprise sandbox overnight, let's go`,
            ];
      pushPublic(speaker, partner, '#general', 'slack_theater', seededPick(genLines, tickSeq), [
        { emoji: '👏', count: 4 },
      ]);
    }
  }

  // --- 5. Ambient Private DMs, Trapped Quiet-Quitting, Bus-Factor Leave & Contagious Illness ---
  if ((isWorkdayHours || isEveningCrunch) && tickSeq % 3 === 1) {
    const marketMult = marketRegime === 'hiring_freeze' ? 0.28 : 1.0;

    // Update poaching risk & trapped quiet-quitting state
    // (DE-BIASED: driven strictly by emergent morale, output/visibility gap, commute/caregiver load & market regime — zero hardcoded scenario offsets)
    for (const emp of active) {
      if (emp.id === 'e01' || emp.id === 'e02') continue;
      let drift = 0;
      if (emp.output >= 78 && emp.visibility < 45) drift += 0.55;
      if (emp.morale < 56) drift += 0.85;
      if (emp.morale < 48 && (emp.commuteMins >= 60 || emp.caregiver)) drift += 0.65;
      if (emp.status === 'promoted') drift -= 0.7;

      // High switching cost or hiring_freeze suppresses external poaching but triggers trapped disengagement!
      const switchFactor = emp.switchingCost >= 60 ? 0.45 : 1.0;
      emp.poachRisk = clamp((emp.poachRisk ?? 15) + drift * marketMult * switchFactor, 2, 100);

      // Trapped Quiet-Quitting check: low morale + high switchingCost OR hiring_freeze -> disengaged!
      const preCliff = emp.vestingCliffWeek != null && emp.vestingCliffWeek > clock.week;
      const trappedCondition =
        emp.morale <= 46 &&
        (marketRegime === 'hiring_freeze' || emp.switchingCost >= 56 || preCliff);

      if (trappedCondition && !emp.disengaged) {
        emp.disengaged = true;
        emp.output = Math.max(30, Math.round(emp.output - 8));
        const ally = findAlly(emp, active);
        const lockReason = emp.visaLocked
          ? 'visa transfer is way too risky rn'
          : preCliff
          ? `my w${emp.vestingCliffWeek} cliff is right around the corner`
          : marketRegime === 'hiring_freeze'
          ? 'this hiring freeze nuked outside roles'
          : 'family + commute lock me in here rn';
        pushDm(
          emp,
          ally,
          'venting',
          `lowkey checked out rn — ${lockReason}, so i'm dropping extra glue work and doing bare minimum tbh 💀`
        );
        newToasts.push({
          id: `toast-diseng-${emp.id}-${tickSeq}`,
          kind: 'disengaged',
          title: `${emp.name} Quiet-Quitting (Trapped)`,
          subtitle: `Switch cost ${emp.switchingCost}/100 · ${marketRegime === 'hiring_freeze' ? 'Hiring Freeze' : emp.visaLocked ? 'Visa-Locked' : preCliff ? `Pre-Cliff W${emp.vestingCliffWeek}` : 'Caregiver Lock-In'}`,
          employeeId: emp.id,
          createdAt: nowMs,
        });
      }
    }

    // 5B. Multi-Week Parental / Medical Leave (Bus-Factor Shock around Week 6-8, once per run)
    if (!leaveTriggered && clock.week >= 6 && clock.week <= 9 && clock.dayIndex <= 2) {
      const leaveTarget =
        active.find((e) => e.id === 'e11') ??
        active.find((e) => e.id === 'e04') ??
        active.find((e) => e.id === 'e17');
      if (leaveTarget) {
        leaveTriggered = true;
        leaveTarget.leaveUntilWeek = clock.week + 3;
        leaveTarget.leaveReason = `3-wk parental/medical leave (W${clock.week}–W${clock.week + 2})`;
        const ally = findAlly(leaveTarget, active);
        pushPublic(
          leaveTarget,
          ally,
          '#general',
          'sick_ooo',
          `fyi heading out on 3-week parental/medical leave through w${clock.week + 2} — handoff notes in notion, ${ally.handle} covering urgent reviews`,
          [{ emoji: '❤️', count: 9 }, { emoji: '🎉', count: 6 }]
        );
        pushDm(
          ally,
          findAlly(ally, engActive.filter((e) => e.id !== leaveTarget.id)),
          'coordination',
          `happy for ${leaveTarget.name.split(' ')[0]} taking 3 wks off tbh, but our core pr review queue is about to be cooked 😭`
        );
        newToasts.push({
          id: `toast-leave-${leaveTarget.id}-${clock.week}`,
          kind: 'leave',
          title: `3-Week Leave: ${leaveTarget.name}`,
          subtitle: `${leaveTarget.role} OOO W${clock.week}–W${clock.week + 2} · Bus-factor stress test`,
          employeeId: leaveTarget.id,
          createdAt: nowMs,
        });
      }
    }

    // 5C. Seasonal Office Respiratory Illness Cluster (scenario-neutral across all 6 scenarios)
    if (
      clock.week >= 3 &&
      clock.week - outbreakTriggeredWeek >= 9 &&
      tickSeq % 21 === 4
    ) {
      outbreakTriggeredWeek = clock.week;
      const inOfficePool = active.filter(
        (e) => e.id !== 'e01' && !(e.leaveUntilWeek && clock.week < e.leaveUntilWeek)
      );
      if (inOfficePool.length >= 4) {
        const indexCase = seededPick(inOfficePool, tickSeq + clock.week);
        const coworkers = inOfficePool
          .filter((e) => e.id !== indexCase.id && e.department === indexCase.department)
          .slice(0, 2);
        const affected = [indexCase, ...coworkers];
        metrics.outbreakCount = affected.length;
        const outbreakNote = `seasonal flu bug swept the ${indexCase.department.toLowerCase()} bay`;
        pushPublic(
          indexCase,
          coworkers[0] ?? active[0],
          '#watercooler',
          'sick_ooo',
          `🤒 ${outbreakNote} — ${affected.map((a) => a.name.split(' ')[0].toLowerCase()).join(', ')} are all knocked out sick rn 💀`,
          [{ emoji: '🤒', count: 6 }, { emoji: '😷', count: 4 }]
        );
        for (const sickEmp of affected) {
          newArcs.push({
            id: `sick-outbreak-${clock.week}-${sickEmp.id}-${tickSeq}`,
            fromId: sickEmp.id,
            toId: 'e01',
            channel: '#watercooler',
            action: 'sick_ooo',
            message: 'Out sick (office flu cluster)',
            createdAt: nowMs,
            durationMs: 2400,
          });
        }
        newToasts.push({
          id: `toast-outbreak-${clock.week}-${tickSeq}`,
          kind: 'outbreak',
          title: `Office Illness Cluster (${affected.length} Staff OOO)`,
          subtitle: `Seasonal office flu cluster · ${affected.map((a) => a.name.split(' ')[0]).join(', ')}`,
          employeeId: indexCase.id,
          createdAt: nowMs,
        });
      }
    }

    // Check if someone crosses the flight-risk whisper threshold!
    const flightCandidate = active.find(
      (e) =>
        e.id !== 'e01' &&
        e.id !== 'e02' &&
        !e.disengaged &&
        (e.poachRisk ?? 0) >= 58 &&
        !e.flightRiskHinted
    );

    if (flightCandidate) {
      flightCandidate.flightRiskHinted = true;
      const ally = findAlly(flightCandidate, active);
      const poacher = seededPick(POACH_COMPANIES, tickSeq + flightCandidate.id.charCodeAt(2));
      const recruiterLines = [
        `strictly between us — ${poacher.toLowerCase()} recruiter hit me up for staff (+30% comp, hybrid). taking the intro call tmrw ngl`,
        `keep this off #general lol, got a final loop w/ ${poacher.toLowerCase()} next wk. lowkey invisible here anyway`,
        `tbh after this week i replied to that ${poacher.toLowerCase()} hm dm. actually need out of this chaos 😭`,
      ];
      pushDm(flightCandidate, ally, 'recruiter', seededPick(recruiterLines, tickSeq));
    } else {
      // Regular ambient private DM: gossip / venting / coordination
      const dmSpeaker = seededPick(
        active.filter((e) => e.id !== 'e01'),
        tickSeq * 7 + clock.dayIndex * 3
      );
      const dmAlly = findAlly(dmSpeaker, active.filter((e) => e.id !== 'e01'));
      const openPr = repo.prs.find((p) => p.status !== 'merged');
      const openDeal = deals.find((d) => d.stage === 'Security & Legal' || d.stage === 'Negotiation');

      if (tickSeq % 9 === 1 && engActive.length >= 3) {
        const engS = seededPick(engActive, tickSeq);
        const engP = findAlly(engS, engActive);
        const lines = [
          openPr
            ? `can you quietly glance at pr #${openPr.number} before chloe turns it into a 3-wk rfc 💀`
            : `ngl half our velocity drop is cuz we spend 2 hrs/day writing status updates rn`,
          `if we push one more vibe-coded hotfix w/o tests mateo is gonna crash out fr 😭`,
          scenarioId === 'ai_mandate'
            ? `ai quota has ppl splitting 20-line refactors into 5 PRs — review queue is actually cooked 💀`
            : scenarioId === 'defense_contract'
            ? `lowkey half of #eng is asking if they can opt out of the defense analytics integration rn`
            : `grabbing coffee in 5 — wanna whiteboard the auth refactor away from the boardroom?`,
        ];
        pushDm(engS, engP, 'coordination', seededPick(lines, tickSeq), {
          id: 'dm-eng-backchannel',
          label: '#eng-backchannel (4)',
          ids: engActive.slice(0, 4).map((e) => e.id),
        });
      } else if (tickSeq % 9 === 4 && salesActive.length >= 3) {
        const sS = seededPick(salesActive, tickSeq);
        const sP = findAlly(sS, salesActive);
        const lines = [
          openDeal
            ? `psst — ${openDeal.account.toLowerCase()} ($${Math.round(openDeal.valueUsd / 1000)}k) is way shakier than crm says, don't put it in commit yet ngl`
            : `tbh claire's q2 forecast has at least $400k of pure delulu happy ears in it 💀`,
          `if eng merges that sso pr this wk we're locked in for monthly target`,
          `heads up before 2pm call — procurement is gonna cook us on net-60 + zdr`,
        ];
        pushDm(sS, sP, 'gossip', seededPick(lines, tickSeq), {
          id: 'dm-sales-vent',
          label: '#sales-backchannel (3)',
          ids: salesActive.slice(0, 3).map((e) => e.id),
        });
      } else {
        const lines = [
          `heads up before standup — marcus is asking why burn is $${Math.round(metrics.monthlyBurnUsd / 1000)}k/mo rn`,
          `did you see that passive-aggressive thread in #general 😭 grab coffee in 5, spilling everything`,
          `quietly patching a bug before anyone notices — owe you an oat latte later ☕`,
          scenarioId === 'rto'
            ? `badge-swiped at 9:15 so execs see me, hiding in the phone booth till my 5:15 pickup tbh`
            : marketRegime === 'hiring_freeze'
            ? `market is completely frozen rn — nobody quitting even tho half the floor is cooked 💀`
            : `ngl we're actually locked in when meetings stay off the calendar`,
        ];
        pushDm(
          dmSpeaker,
          dmAlly,
          tickSeq % 2 === 0 ? 'gossip' : 'coordination',
          seededPick(lines, tickSeq)
        );
      }
    }
  }

  // --- 6. Mid-Run Voluntary Resignation (Switching Cost + Cliff + Market Regime Gated!) ---
  // Suppressed in Replay mode so pre-baked Frontier Replay lifecycle events stay deterministic.
  if (
    !isReplayMode &&
    isWorkdayHours &&
    clock.week >= 2 &&
    midRunQuitCount < (marketRegime === 'hiring_freeze' ? 1 : 3) &&
    tickSeq % 22 === 15
  ) {
    const quitTarget = active.find((e) => {
      if (e.id === 'e01' || e.id === 'e02') return false;
      const preCliff = e.vestingCliffWeek != null && e.vestingCliffWeek > clock.week;
      if (preCliff) return false;
      if (marketRegime === 'hiring_freeze') {
        // Only leaves in hiring freeze if extreme morale collapse AND very low switching cost
        return e.morale <= 22 && e.switchingCost < 38;
      }
      // In hot market: low/medium switching cost staff with high poach risk or burnout walk out
      return (
        e.flightRiskHinted &&
        e.switchingCost < 64 &&
        ((e.poachRisk ?? 0) >= 80 || e.morale <= 32)
      );
    });

    if (quitTarget) {
      const poacher = seededPick(POACH_COMPANIES, tickSeq + clock.week);
      const isPoached = quitTarget.output >= 75;
      quitTarget.status = 'quit';
      quitTarget.statusWeek = clock.week;
      quitTarget.statusReason = isPoached
        ? `Poached by ${poacher} (+35% comp & Staff title; switch cost ${quitTarget.switchingCost}).`
        : `Voluntary resignation citing burnout (Morale ${Math.round(quitTarget.morale)}).`;
      midRunQuitDelta += 1;

      // Turnover contagion morale drag (-5 same-dept peers, -2.5 org-wide peers; excludes CEO e01)
      for (const peer of employees) {
        if (peer.id === quitTarget.id || peer.status === 'quit' || peer.status === 'fired' || peer.id === 'e01') {
          continue;
        }
        const drag = peer.department === quitTarget.department ? -5 : -2.5;
        peer.morale = clamp(peer.morale + drag, 5, 100);
      }

      // Brooks's Law: enqueue backfill with realistic 3-4 week hiring delay (longer in freeze)
      pendingBackfills.push({
        id: `bf-${quitTarget.id}-w${clock.week}`,
        departedEmployeeId: quitTarget.id,
        departedName: quitTarget.name,
        department: quitTarget.department,
        openSpotId: quitTarget.homeSpotId || quitTarget.id,
        departWeek: clock.week,
        readyWeek: clock.week + (marketRegime === 'hiring_freeze' ? 6 : 3 + (clock.week % 2)),
      });

      // Knowledge-Loss Penalty: if a Staff/Founding builder (output >= 85) exits, apply 4-6 weeks penalty!
      if (quitTarget.output >= 85) {
        metrics.knowledgeLossWeeks = Math.min(8, (metrics.knowledgeLossWeeks ?? 0) + 5);
        metrics.knowledgeLossSource = quitTarget.name;
      }

      const ally = findAlly(quitTarget, active);
      pushPublic(
        quitTarget,
        active.find((e) => e.id === 'e01') ?? ally,
        '#general',
        'coast',
        isPoached
          ? `bittersweet update — accepted an offer at ${poacher}. wrapping handoff docs today, rooting for y'all!`
          : `fyi stepping down to recharge after a brutal sprint. handing my tickets over to ${ally.handle} today`,
        [{ emoji: '😢', count: 6 }, { emoji: '❤️', count: 5 }]
      );

      // Candid peer DM reaction right after the farewell!
      const peer = findAlly(ally, active.filter((e) => e.id !== quitTarget.id && e.id !== 'e01'));
      if (ally.id !== quitTarget.id) {
        const memNote = isPoached
          ? `W${clock.week}: ally ${quitTarget.handle} left for ${poacher}`
          : `W${clock.week}: ally ${quitTarget.handle} resigned from burnout`;
        ally.personalMemory = [...(ally.personalMemory || []), memNote].slice(-2);
      }
      if (ally.id !== quitTarget.id && peer.id !== quitTarget.id) {
        pushDm(
          ally,
          peer,
          'venting',
          `losing ${quitTarget.name.split(' ')[0].toLowerCase()} to ${poacher.toLowerCase()} rn is actually insane — it's so over, half their runbooks aren't even written 💀`
        );
      }

      newToasts.push({
        id: `toast-quit-${quitTarget.id}-${tickSeq}`,
        kind: isPoached ? 'poached' : 'resignation',
        title: isPoached
          ? `${quitTarget.name} Poached by ${poacher}`
          : `${quitTarget.name} Resigned`,
        subtitle:
          quitTarget.output >= 85
            ? `${quitTarget.statusReason} · 5wk knowledge-loss drag!`
            : quitTarget.statusReason,
        employeeId: quitTarget.id,
        createdAt: nowMs,
      });

      // Lower monthly burn slightly when someone departs
      metrics.monthlyBurnUsd = clamp(metrics.monthlyBurnUsd - 14_000, 240_000, 440_000);
    }
  }

  // --- 7. New Hires & Backfills (Brooks's Law 3-4 Week Hiring Delay + 4-Week Ramp from ~45 Output!) ---
  // Suppressed in Replay mode so Replay lifecycle events own new hires without duplicating NEW_HIRE_POOL candidates.
  const currentActiveCount = employees.filter(
    (e) => e.status === 'active' || e.status === 'promoted'
  ).length;
  const readyBackfillIdx = pendingBackfills.findIndex((b) => clock.week >= b.readyWeek);
  const readyBackfill = readyBackfillIdx >= 0 ? pendingBackfills[readyBackfillIdx] : null;

  const nextMilestone =
    marketRegime === 'hot_market'
      ? [2_400_000, 3_000_000, 3_800_000, 4_600_000].find(
          (m) => metrics.arrUsd >= m && !arrMilestonesHit.has(m)
        )
      : undefined;

  const shouldBackfill = Boolean(readyBackfill) && currentActiveCount < 25;
  const shouldGrowthHire =
    Boolean(nextMilestone) && currentActiveCount < 28 && scenarioId !== 'ai_mandate';

  const existingHandles = new Set(employees.map((e) => e.handle));
  const availableCandidate = NEW_HIRE_POOL.find((c) => !existingHandles.has(c.handle));

  if (
    !isReplayMode &&
    isWorkdayHours &&
    availableCandidate &&
    hiredCount < NEW_HIRE_POOL.length &&
    (shouldBackfill || shouldGrowthHire)
  ) {
    if (shouldBackfill && readyBackfillIdx >= 0) {
      pendingBackfills.splice(readyBackfillIdx, 1);
    } else if (nextMilestone) {
      arrMilestonesHit.add(nextMilestone);
    }
    const candidate = availableCandidate;
    const newId = `e${26 + hiredCount}`;

    // Claim departed employee's desk if available, else a hot-desk spot
    const takenSpots = new Set(
      employees
        .filter((e) => e.status === 'active' || e.status === 'promoted')
        .map((e) => e.homeSpotId || e.id)
    );
    const openDeskSpot =
      (readyBackfill && !takenSpots.has(readyBackfill.openSpotId)
        ? readyBackfill.openSpotId
        : undefined) ??
      (['e07', 'e12', 'e16', 'e18', 'e22', 'e24'].find((k) => !takenSpots.has(k)) ||
        `hot_${(hiredCount % 4) + 1}`);

    // Brooks's Law Onboarding Ramp: start at ~45 output, climbing toward targetOutput over 4 weeks!
    const rampStartOutput = Math.round(42 + Math.max(0, candidate.output - 75) * 0.4);

    const newEmp: Employee = {
      id: newId,
      name: candidate.name,
      handle: candidate.handle,
      role: candidate.role,
      department: candidate.department,
      archetype: candidate.archetype,
      personaTitle: candidate.personaTitle,
      incentive: candidate.incentive,
      voice: candidate.voice,
      allies: [...candidate.allies],
      rivals: [...candidate.rivals],
      stressMode: candidate.stressMode,
      age: candidate.age,
      careerStage: candidate.careerStage,
      caregiver: candidate.caregiver,
      commuteMins: candidate.commuteMins,
      visaLocked: candidate.visaLocked,
      vestingCliffWeek: clock.week + 12,
      switchingCost: computeSwitchingCost(
        {
          age: candidate.age,
          careerStage: candidate.careerStage,
          caregiver: candidate.caregiver,
          visaLocked: candidate.visaLocked,
          vestingCliffWeek: clock.week + 12,
        },
        clock.week
      ),
      disengaged: false,
      valuesOrientation: candidate.valuesOrientation,
      onboardRampWeeksLeft: 4,
      targetOutput: candidate.output,
      output: rampStartOutput,
      visibility: candidate.visibility,
      morale: candidate.morale,
      status: 'active',
      statusWeek: clock.week,
      statusReason: shouldBackfill && readyBackfill
        ? `Backfill for ${readyBackfill.departedName} (${clock.week - readyBackfill.departWeek}w search) · ramping over 4 wks`
        : `Growth hire unlocked at $${((nextMilestone ?? metrics.arrUsd) / 1_000_000).toFixed(1)}M ARR · ramping over 4 wks`,
      anchorX: 0.5,
      anchorY: 0.85,
      homeSpotId: openDeskSpot,
      isNewHire: true,
      poachRisk: 8,
      flightRiskHinted: false,
      recentDeliverables: [],
      recentLogs: [],
    };
    newEmp.currentTask = buildTaskForEmployee(newEmp, deals, repo, tickSeq + 77);
    employees = [...employees, newEmp];
    hiredDelta = 1;
    spawnedHireId = newId;

    // Increase monthly burn for new headcount
    metrics.monthlyBurnUsd = clamp(metrics.monthlyBurnUsd + 14_500, 260_000, 450_000);

    const ceo = active.find((e) => e.id === 'e01') ?? active[0];
    pushPublic(
      ceo,
      newEmp,
      '#general',
      'mentor',
      `🎉 Thrilled to welcome ${newEmp.name} (${newEmp.handle}) as ${newEmp.role}! Huge high-agency addition to our shipping cadence going into Series B.`,
      [{ emoji: '🎉', count: 8 }, { emoji: '👋', count: 6 }]
    );

    const peer = findAlly(newEmp, active);
    pushDm(
      peer,
      findAlly(peer, active.filter((e) => e.id !== newEmp.id)),
      'coordination',
      `finally some backfill 😭 ${newEmp.name.split(' ')[0].toLowerCase()} seems sharp tbh, tho onboarding them is gonna cook our sprint bandwidth this month`
    );

    newToasts.push({
      id: `toast-hire-${newEmp.id}`,
      kind: 'new_hire',
      title: `New Hire Joined: ${newEmp.name}`,
      subtitle: `${newEmp.role} · Ramp ${rampStartOutput}→${candidate.output} over 4w`,
      employeeId: newEmp.id,
      createdAt: nowMs,
    });
  }

  // --- 8. Recompute cash burn & runway smoothly ---
  const netMonthlyBurn = Math.max(
    65_000,
    metrics.monthlyBurnUsd - (metrics.arrUsd / 12) * 0.62
  );
  // 1 month ~ 30 days * 24h * 60m = 43200 sim minutes
  const cashSpent = (netMonthlyBurn / 43_200) * simMinutesElapsed;
  metrics.cashUsd = Math.max(450_000, metrics.cashUsd - cashSpent);
  metrics.runwayMonths = clamp(metrics.cashUsd / netMonthlyBurn, 2.0, 36.0);

  return {
    employees,
    deals,
    repo,
    metrics,
    newPublicMessages,
    newDirectMessages,
    newDeliverables,
    workDelta,
    newArcs,
    newToasts,
    hiredDelta,
    midRunQuitDelta,
    spawnedHireId,
    pendingBackfills,
    leaveTriggered,
    outbreakTriggeredWeek,
  };
}
