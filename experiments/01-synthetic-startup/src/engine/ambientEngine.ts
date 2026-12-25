import {
  CompanyMetrics,
  CrmDeal,
  DealStage,
  DeliverableEvent,
  DirectMessage,
  DmCategory,
  Employee,
  LifecycleToast,
  MessageArc,
  PullRequest,
  RepoName,
  RepoState,
  ScenarioId,
  SimClock,
  SlackChannel,
  SlackMessage,
  WorkCounters,
} from '../types';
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
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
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
      `did ${first} really just post a victory thread for work they didn't even merge? 😂`,
      `classic ${first} in ${msg.channel} — 3 paragraphs of hype, zero lines of code reviewed.`,
      `watching ${first} manage up in ${msg.channel} right before calibration is honestly wild.`,
      `mute ${msg.channel} for 10 mins, ${first} is doing Slack theater again.`,
    ];
    text = seededPick(lines, seq);
    category = 'gossip';
  } else if (isCeoOrExec && scenarioId === 'rto') {
    const lines = [
      `lmao "${first}" preaching in-person culture from the boardroom while half of infra is interviewing remote.`,
      `if they start checking badge swipes after that ${msg.channel} post I'm answering that Stripe recruiter.`,
      `coffee badging until 11am and heading home, zero chance I debug prod in this open floor plan.`,
    ];
    text = seededPick(lines, seq);
    category = 'venting';
  } else if (isCeoOrExec && scenarioId === 'layoff_rumor') {
    const lines = [
      `every time ${first} says "sharpening execution" in #general my blood pressure spikes.`,
      `did you see how quiet #eng went after ${first}'s post? everyone is updating their resume.`,
      `honestly feels like they're prepping a 10% cut before the board meeting.`,
    ];
    text = seededPick(lines, seq);
    category = 'venting';
  } else if (isCeoOrExec) {
    const lines = [
      `wait did ${first} just promise a Q3 ship date without asking eng again?`,
      `love how #general sounds like we're cruising while we still have 14 open support tickets.`,
      `between us, ${first}'s update skipped the whole Enterprise security backlog.`,
    ];
    text = seededPick(lines, seq);
    category = 'gossip';
  } else {
    const lines = [
      `quick sanity check on ${first}'s post in ${msg.channel} — are we actually aligned on that scope?`,
      `fyi saw ${first}'s thread, let's sync privately at my desk before tomorrow's standup.`,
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
    tickSeq,
    simMinutesElapsed,
    hiredCount,
    midRunQuitCount,
    arrMilestonesHit,
  } = input;

  const isWeekend = clock.dayIndex >= 5;
  const isWorkdayHours = !isWeekend && clock.hour >= 8.75 && clock.hour <= 18.25;
  const isEveningCrunch = !isWeekend && clock.hour > 18.25 && clock.hour <= 22.75;

  let employees: Employee[] = input.employees.map((e) => ({
    ...e,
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
    };
  }

  const nowMs = performance.now();
  const avgMorale = active.reduce((s, e) => s + e.morale, 0) / active.length;
  const engActive = active.filter((e) => e.department === 'Engineering');
  const salesActive = active.filter((e) => e.department === 'Sales');
  const prodActive = active.filter((e) => e.department === 'Product');
  const avgEngMorale =
    engActive.length > 0
      ? engActive.reduce((s, e) => s + e.morale, 0) / engActive.length
      : avgMorale;
  const avgEngOutput =
    engActive.length > 0
      ? engActive.reduce((s, e) => s + e.output, 0) / engActive.length
      : 70;

  // Recompute velocity indices smoothly from org health
  const rtoPenalty = scenarioId === 'rto' ? -10 : 0;
  const layoffPenalty = scenarioId === 'layoff_rumor' ? -12 : 0;
  const blindBonus = scenarioId === 'blind_reviews' ? 8 : 0;
  metrics.engVelocity = clamp(
    Math.round(avgEngOutput * 0.55 + avgEngMorale * 0.45 + rtoPenalty + layoffPenalty + blindBonus),
    25,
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
    if (!emp.currentTask) {
      emp.currentTask = buildTaskForEmployee(emp, deals, repo, tickSeq + clock.week * 100);
    }
    if (isWorkdayHours || (isEveningCrunch && (emp.archetype === 'Quiet 10x Builder' || emp.archetype === 'Burnout Risk' || emp.archetype === 'Closer'))) {
      const rate = 0.55 + (emp.output / 100) * 0.9;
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
          `${inc.code} (${inc.severity} ${inc.repo}): rollback deployed, error rate dropping — watching Datadog 10m.`,
          [{ emoji: '👀', count: 3 }]
        );
      } else {
        inc.status = 'resolved';
        inc.timestamp = timestamp;
        metrics.uptimePct = clamp(metrics.uptimePct + Math.abs(inc.uptimeImpact) * 0.75, 99.1, 99.99);
        metrics.openTickets = Math.max(6, metrics.openTickets - Math.ceil(inc.ticketSpike * 0.6));
        addDeliverable(resolver, 'bugfix', `Resolved ${inc.code} (${inc.severity}) on ${inc.repo}`, undefined, inc.repo);
        pushPublic(
          resolver,
          findAlly(resolver, active),
          '#eng',
          'rescue_prod',
          `✅ ${inc.code} RESOLVED on ${inc.repo}. SLA recovering (${metrics.uptimePct.toFixed(2)}%), postmortem doc started.`,
          [{ emoji: '✅', count: 5 }, { emoji: '🙏', count: 3 }]
        );
      }
    } else if (
      activeIncidents.length === 0 &&
      tickSeq % 18 === 10 &&
      (metrics.engVelocity < 78 || scenarioId === 'rto' || scenarioId === 'layoff_rumor' || tickSeq % 36 === 10)
    ) {
      // B) Trigger a P0/P1 production incident -> impacts uptime, tickets, churn risk & #eng fire drill!
      const tmpl = seededPick(INCIDENT_TEMPLATES, tickSeq + clock.week);
      const owner =
        engActive.find((e) => e.id === 'e08') ??
        engActive.find((e) => e.id === 'e04') ??
        engActive[0];
      const incNum = 102 + repo.incidents.length;
      const newInc = {
        id: `inc-${incNum}-${tickSeq}`,
        code: `INC-${incNum}`,
        severity: tmpl.severity,
        repo: tmpl.repo,
        title: tmpl.title,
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
        `🚨 ${newInc.code} [${newInc.severity}] ${newInc.repo}: ${newInc.title}. +${newInc.ticketSpike} customer tickets!`,
        [{ emoji: '🚨', count: 4 }, { emoji: '👀', count: 6 }]
      );

      // CS lead reacts in private DM about churn risk
      const csLead = active.find((e) => e.id === 'e25') ?? salesActive[0];
      if (csLead && csLead.id !== owner.id) {
        pushDm(
          csLead,
          owner,
          'coordination',
          `hey ${owner.name.split(' ')[0]} — 3 Enterprise admins just emailed about ${newInc.code}. Any ETA I can share so they don't escalate to Marcus?`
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
      const reviewPr = repo.prs.find((p) => p.status === 'in_review' && p.ciStatus === 'passing');
      const blockedPr = repo.prs.find((p) => p.status === 'blocked');
      const openPr = repo.prs.find((p) => p.status === 'open');

      if (reviewPr && tickSeq % 4 === 2) {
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
              `Merged PR #${reviewPr.number} (${reviewPr.repo}) [${reviewPr.businessTag}] + deployed ${deployVer}. Unblocked ${unblocked.length} Enterprise deals ($${totalUnblockedK}k)!`,
              [{ emoji: '🚀', count: 6 }, { emoji: '🔥', count: 4 }]
            );
            const salesLead = salesActive[0] ?? active[0];
            pushPublic(
              salesLead,
              author,
              '#deals',
              'close_deal',
              `Huge unlock from @${author.handle.replace('@', '')}'s PR #${reviewPr.number}! ${unblocked[0].account} ($${Math.round(unblocked[0].valueUsd / 1000)}k) + ${Math.max(0, unblocked.length - 1)} more moved to Negotiation!`,
              [{ emoji: '🎉', count: 5 }, { emoji: '💰', count: 3 }],
              unblocked[0].valueUsd * 0.25
            );
          } else {
            pushPublic(
              author,
              reviewer,
              '#eng',
              'ship',
              `Merged PR #${reviewPr.number} into ${reviewPr.repo} (+${reviewPr.additions}/-${reviewPr.deletions}) · ${deployVer} live.`,
              [{ emoji: '✅', count: 3 }]
            );
          }
        } else {
          pushPublic(
            author,
            reviewer,
            '#eng',
            'ship',
            `Merged PR #${reviewPr.number} (${reviewPr.repo}): ${reviewPr.title.slice(0, 68)} · CI green.`,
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
          `Fixed failing tests on PR #${blockedPr.number} (${blockedPr.repo}) — CI green now, ready for re-review ${rev.handle}.`,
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
            ? `PR #${openPr.number} (${openPr.repo}) hit CI flake on integration suite — checking logs now.`
            : `PR #${openPr.number} (${openPr.repo}) ready for review ${rev.handle} (+${openPr.additions}/-${openPr.deletions}).`,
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
        const isSlop = author.archetype === 'Slack Politician';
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
      targetDeal.progress = clamp(targetDeal.progress + Math.max(5, step), 5, 100);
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

      if (targetDeal.progress >= 100) {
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
            `🔔 CLOSED-WON: ${targetDeal.account} — $${Math.round(targetDeal.valueUsd / 1000)}k ACV (${targetDeal.segment} ${targetDeal.dealType})! ARR now $${(metrics.arrUsd / 1_000_000).toFixed(2)}M.`,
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
            `Closed-Lost ${targetDeal.account} ($${Math.round(targetDeal.valueUsd / 1000)}k) — buyer paused spend until Q4.`,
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
            `${targetDeal.account} ($${Math.round(targetDeal.valueUsd / 1000)}k ${targetDeal.segment}) → ${nextStage}${targetDeal.blockedBy ? ` (needs ${targetDeal.blockedBy} PR)` : ''}.`,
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
        `Updated Figma specs for Enterprise audit log table — ${openPr ? `pairs with PR #${openPr.number}` : 'ready for eng handoff'}.`,
        `Customer discovery note: 4 of 5 pilot admins asked for Okta SCIM before rollout.`,
        `Series B metric check: ARR $${(metrics.arrUsd / 1_000_000).toFixed(2)}M · NRR ${metrics.nrrPct.toFixed(1)}% · Burn $${Math.round(metrics.monthlyBurnUsd / 1000)}k/mo.`,
        `Filled 240 rows of the ${openDeal?.account ?? 'Enterprise'} SIG security questionnaire — 12 infra rows left for @mateo.`,
        `Standup: cutting modal friction in onboarding flow to lift trial-to-demo conversion.`,
      ];
      pushPublic(pSpeaker, pTarget, '#product', 'ship', seededPick(prodLines, tickSeq + clock.week), [
        { emoji: '👍', count: 2 },
      ]);
    } else if (speaker.department === 'Engineering') {
      const engLines = [
        openPr
          ? `Reviewing PR #${openPr.number} (${openPr.repo}) — left 3 nits on retry idempotency.`
          : `Standup: trimming p99 inference latency on agent-runtime.`,
        `Staging deploy green on ${seededPick(REPO_NAMES, tickSeq)} — running smoke suite now.`,
        `Anyone else seeing intermittent 429s from upstream eval endpoint? Adding jitter.`,
        `Paired with ${partner.handle} on ${seededPick(REPO_NAMES, tickSeq + 2)} test flake — fixed locally.`,
        `Closed 2 P2 tickets from support queue (${metrics.openTickets} open remaining).`,
      ];
      pushPublic(speaker, partner, '#eng', 'ship', seededPick(engLines, tickSeq), [
        { emoji: '👀', count: 2 },
      ]);
    } else if (speaker.department === 'Sales') {
      const salesLines = [
        `Sent 30 outbound sequences to VP Eng persona — 3 replies, 1 disco booked for Thursday.`,
        openDeal
          ? `Just wrapped call with ${openDeal.account} ($${Math.round(openDeal.valueUsd / 1000)}k) — champion wants POC sandbox by Friday.`
          : `Pipeline scrub complete ahead of afternoon forecast call.`,
        `QBR check-in with active accounts: ${metrics.openTickets} tickets open, flagging 1 expansion opp.`,
        `Multi-threading CISO + Legal on ${openDeal?.account ?? 'Enterprise'} deal to hold Q2 close date.`,
      ];
      pushPublic(speaker, partner, '#sales', 'close_deal', seededPick(salesLines, tickSeq), [
        { emoji: '🔥', count: 2 },
      ]);
    } else if (tickSeq % 3 === 0) {
      const watercoolerLines = [
        `Espresso machine is dialed in today ☕ anyone grabbing lunch at 12:15?`,
        `The office cat literally just walked across the keyboard during my standup lol`,
        `DoorDash lunch poll: Mediterranean bowls or ramen?`,
        scenarioId === 'rto'
          ? `Anyone else fighting for the 2 phone booths now that everyone's back in-office?`
          : `Friday demo day lineup is stacked — can't wait to see the new agent-runtime benchmarks.`,
      ];
      pushPublic(speaker, partner, '#watercooler', 'gossip', seededPick(watercoolerLines, tickSeq), [
        { emoji: '☕', count: 3 },
      ]);
    } else {
      const genLines = [
        `Quick pulse: ${metrics.activeCustomers} active B2B logos, uptime ${metrics.uptimePct.toFixed(2)}% — strong momentum into board prep.`,
        `Reminder: update Linear & CRM stages before 4pm sync so the weekly dashboard is crisp.`,
        `Shoutout to eng + SE for turning around the Enterprise sandbox overnight!`,
      ];
      pushPublic(speaker, partner, '#general', 'slack_theater', seededPick(genLines, tickSeq), [
        { emoji: '👏', count: 4 },
      ]);
    }
  }

  // --- 5. Ambient Private DMs (Gossip, Coordination, Recruiter/Flight-Risk Whispers) ---
  if ((isWorkdayHours || isEveningCrunch) && tickSeq % 3 === 1) {
    // Update poaching risk for high-output / under-recognized / low-morale staff
    for (const emp of active) {
      if (emp.id === 'e01' || emp.id === 'e02') continue;
      let drift = 0;
      if (emp.output >= 78 && emp.visibility < 45) drift += 0.55;
      if (emp.morale < 56) drift += 0.8;
      if (scenarioId === 'rto' && (emp.archetype === 'Quiet 10x Builder' || emp.archetype === 'Burnout Risk')) {
        drift += 0.85;
      }
      if (scenarioId === 'layoff_rumor') drift += 0.5;
      if (scenarioId === 'blind_reviews' && emp.archetype === 'Quiet 10x Builder') drift -= 0.6;
      if (emp.status === 'promoted') drift -= 0.7;
      emp.poachRisk = clamp((emp.poachRisk ?? 15) + drift, 2, 100);
    }

    // Check if someone crosses the flight-risk whisper threshold!
    const flightCandidate = active.find(
      (e) =>
        e.id !== 'e01' &&
        e.id !== 'e02' &&
        (e.poachRisk ?? 0) >= 58 &&
        !e.flightRiskHinted
    );

    if (flightCandidate) {
      flightCandidate.flightRiskHinted = true;
      const ally = findAlly(flightCandidate, active);
      const poacher = seededPick(POACH_COMPANIES, tickSeq + flightCandidate.id.charCodeAt(2));
      const recruiterLines = [
        `keeping this strictly between us — ${poacher} recruiter reached out for a Staff role (+30% comp, hybrid). Taking an intro call tomorrow.`,
        `don't say anything in #general, but I have a final loop with ${poacher} next week. Feeling super under-recognized here.`,
        `honestly after this week I replied to that ${poacher} hiring manager DM. Need a breather from the chaos.`,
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
            ? `can you quietly sanity-check PR #${openPr.number} before Chloe turns it into a 3-week RFC?`
            : `ngl half our velocity drop is because we spend 2 hours a day writing status updates.`,
          `between us, if we ship one more hotfix without tests Mateo is going to lose his mind.`,
          `grabbing espresso in 5 — want to whiteboard the auth refactor away from the boardroom?`,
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
            ? `psst — ${openDeal.account} ($${Math.round(openDeal.valueUsd / 1000)}k) is way shakier than it looks in CRM. Don't put it in Commit yet.`
            : `between us, Claire's Q2 forecast has at least $400k of happy ears in it.`,
          `if eng merges that SSO PR this week we'll blow past our monthly target.`,
          `heads up before the 2pm call — procurement is going to push hard on net-60 + ZDR.`,
        ];
        pushDm(sS, sP, 'gossip', seededPick(lines, tickSeq), {
          id: 'dm-sales-vent',
          label: '#sales-backchannel (3)',
          ids: salesActive.slice(0, 3).map((e) => e.id),
        });
      } else {
        const lines = [
          `heads up before standup — Marcus is asking why burn is at $${Math.round(metrics.monthlyBurnUsd / 1000)}k/mo.`,
          `did you catch that passive-aggressive thread in #general? grab coffee in 5 and I'll tell you what happened.`,
          `quietly fixing a bug before anyone notices — owe you a latte later ☕`,
          scenarioId === 'rto'
            ? `badge-swiped at 9:15 so leadership sees me, sneaking into the meeting pod for actual focus.`
            : `feels like we're actually starting to hit our Series A stride when meetings stay off the calendar.`,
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

  // --- 6. Mid-Run Voluntary Resignation (Poaching / Burnout) ---
  if (
    isWorkdayHours &&
    clock.week >= 2 &&
    midRunQuitCount < 3 &&
    tickSeq % 22 === 15
  ) {
    const quitTarget = active.find(
      (e) =>
        e.id !== 'e01' &&
        e.id !== 'e02' &&
        e.flightRiskHinted &&
        ((e.poachRisk ?? 0) >= 82 || e.morale <= 30)
    );
    if (quitTarget) {
      const poacher = seededPick(POACH_COMPANIES, tickSeq + clock.week);
      const isPoached = quitTarget.output >= 75;
      quitTarget.status = 'quit';
      quitTarget.statusWeek = clock.week;
      quitTarget.statusReason = isPoached
        ? `Poached by ${poacher} (+35% comp & Staff title) after feeling under-recognized.`
        : `Voluntary resignation citing burnout (Morale ${Math.round(quitTarget.morale)}).`;
      midRunQuitDelta += 1;

      const ally = findAlly(quitTarget, active);
      pushPublic(
        quitTarget,
        active.find((e) => e.id === 'e01') ?? ally,
        '#general',
        'coast',
        isPoached
          ? `Bittersweet news — I've accepted an offer at ${poacher}. Wrapping handoff docs today; cheering for everyone here!`
          : `Sharing that I'm stepping down to recharge after a heavy sprint. Handing off my tickets to ${ally.handle} today.`,
        [{ emoji: '😢', count: 6 }, { emoji: '❤️', count: 5 }]
      );

      // Candid peer DM reaction right after the farewell!
      const peer = findAlly(ally, active.filter((e) => e.id !== quitTarget.id && e.id !== 'e01'));
      if (ally.id !== quitTarget.id && peer.id !== quitTarget.id) {
        pushDm(
          ally,
          peer,
          'venting',
          `losing ${quitTarget.name.split(' ')[0]} to ${poacher} right now is brutal — they were carrying half the architecture.`
        );
      }

      newToasts.push({
        id: `toast-quit-${quitTarget.id}-${tickSeq}`,
        kind: isPoached ? 'poached' : 'resignation',
        title: isPoached
          ? `${quitTarget.name} Poached by ${poacher}`
          : `${quitTarget.name} Resigned`,
        subtitle: quitTarget.statusReason,
        employeeId: quitTarget.id,
        createdAt: nowMs,
      });

      // Lower monthly burn slightly when someone departs
      metrics.monthlyBurnUsd = clamp(metrics.monthlyBurnUsd - 14_000, 240_000, 440_000);
    }
  }

  // --- 7. New Hires & Backfills (ARR milestone OR backfilling an open desk!) ---
  const currentActiveCount = employees.filter(
    (e) => e.status === 'active' || e.status === 'promoted'
  ).length;
  const openDeparted = employees.find((e) => e.status === 'quit' || e.status === 'fired');
  const nextMilestone = [2_400_000, 3_000_000, 3_800_000, 4_600_000].find(
    (m) => metrics.arrUsd >= m && !arrMilestonesHit.has(m)
  );

  const shouldBackfill = Boolean(openDeparted) && currentActiveCount < 25 && tickSeq % 20 === 8;
  const shouldGrowthHire = Boolean(nextMilestone) && currentActiveCount < 28;

  if (
    isWorkdayHours &&
    hiredCount < NEW_HIRE_POOL.length &&
    (shouldBackfill || shouldGrowthHire)
  ) {
    if (nextMilestone) arrMilestonesHit.add(nextMilestone);
    const candidate = NEW_HIRE_POOL[hiredCount];
    const newId = `e${26 + hiredCount}`;

    // Claim departed employee's desk if available, else a hot-desk spot
    const takenSpots = new Set(
      employees
        .filter((e) => e.status === 'active' || e.status === 'promoted')
        .map((e) => e.homeSpotId || e.id)
    );
    const openDeskSpot =
      (openDeparted && !takenSpots.has(openDeparted.homeSpotId || openDeparted.id)
        ? openDeparted.homeSpotId || openDeparted.id
        : undefined) ??
      (['e07', 'e12', 'e16', 'e18', 'e22', 'e24'].find((k) => !takenSpots.has(k)) ||
        `hot_${(hiredCount % 4) + 1}`);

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
      output: candidate.output,
      visibility: candidate.visibility,
      morale: candidate.morale,
      status: 'active',
      statusWeek: clock.week,
      statusReason: shouldGrowthHire
        ? `Growth hire unlocked at $${((nextMilestone ?? metrics.arrUsd) / 1_000_000).toFixed(1)}M ARR`
        : `Backfill hire joining ${candidate.department}`,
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
      `🎉 Welcome ${newEmp.name} (${newEmp.handle}) joining as ${newEmp.role}! Grabbing an onboarding huddle in the glass pod now.`,
      [{ emoji: '🎉', count: 8 }, { emoji: '👋', count: 6 }]
    );

    const peer = findAlly(newEmp, active);
    pushDm(
      peer,
      findAlly(peer, active.filter((e) => e.id !== newEmp.id)),
      'coordination',
      `finally some reinforcement — ${newEmp.name.split(' ')[0]} already looks super sharp during onboarding.`
    );

    newToasts.push({
      id: `toast-hire-${newEmp.id}`,
      kind: 'new_hire',
      title: `New Hire Joined: ${newEmp.name}`,
      subtitle: `${newEmp.role} · ${newEmp.statusReason}`,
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
  };
}
