import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AgentTurn,
  CompanyMetrics,
  CrmDeal,
  DeliverableEvent,
  DirectMessage,
  Employee,
  ExecReviewReport,
  LifecycleToast,
  MarketRegime,
  MessageArc,
  PendingBackfill,
  PlaybackSpeed,
  PullRequest,
  ReplayCrmHighlight,
  ReplayLifecycleEvent,
  ReplayPrivateDm,
  ReplayRepoEvent,
  ReplayTurn,
  RepoState,
  ScenarioId,
  SimClock,
  SimulationCost,
  SlackMessage,
  WorkCounters,
} from './types';
import { computeSwitchingCost, createInitialEmployees, SCENARIOS } from './data/roster';
import { getCatalystForWeek } from './data/catalysts';
import {
  assignRealisticSchedule,
  generateDemoWeekTurns,
} from './engine/demoSimulator';
import { runExecReview } from './engine/reviewEngine';
import { estimateTurnCostUsd, MODEL_ID } from './engine/cost';
import {
  buildTaskForEmployee,
  createEmptyWorkCounters,
  createInitialDms,
  createInitialRepoState,
  createSeriesAPipeline,
  INITIAL_COMPANY_METRICS,
  NEW_HIRE_POOL,
} from './engine/seriesAWorld';
import {
  generateReactiveDmForPublicMessage,
  stepAmbientOfficeWorld,
} from './engine/ambientEngine';
import {
  applyReplayExecReview,
  getFrontierReplaySeed,
  getReplayWeekPacket,
} from './engine/replayLoader';
import { OrgCanvas } from './components/OrgCanvas';
import { RightPanel } from './components/RightPanel';
import { ReviewOverlay } from './components/ReviewOverlay';
import { BenchmarkScorecardModal } from './components/BenchmarkScorecardModal';
import { RotateOverlay } from './components/RotateOverlay';
import {
  formatSimTimestamp,
  formatTopHudClock,
} from './components/PixelCalendarClock';
import {
  Clock,
  FileCheck2,
  Flame,
  FlaskConical,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Sparkles,
} from 'lucide-react';

const TOTAL_WEEKS = 24;
const INITIAL_CLOCK: SimClock = { week: 1, dayIndex: 0, hour: 9.2 };
const SPEED_OPTIONS: PlaybackSpeed[] = [1, 5, 20, 60];

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function getAbsMinutes(clock: SimClock): number {
  return (Math.max(1, clock.week) - 1) * 7 * 24 * 60 + clock.dayIndex * 24 * 60 + clock.hour * 60;
}

function getAbsDay(clock: SimClock): number {
  return (Math.max(1, clock.week) - 1) * 7 + clock.dayIndex;
}

function buildInitialBundle(scenarioId: ScenarioId) {
  const seed = getFrontierReplaySeed(scenarioId);
  const deals = createSeriesAPipeline(seed?.pipelineSeed ?? 202701);
  const repo = createInitialRepoState();
  const employees = createInitialEmployees().map((emp, idx) => ({
    ...emp,
    currentTask: buildTaskForEmployee(emp, deals, repo, 100 + idx * 17),
  }));
  const starterPublic: SlackMessage[] = [
    {
      id: 'init-pub-1',
      week: 1,
      channel: '#general',
      senderId: 'e01',
      senderName: 'Marcus Vance',
      senderHandle: '@marcus',
      senderRole: 'CEO & Co-Founder',
      senderDept: 'Leadership',
      targetId: 'e19',
      action: 'escalate',
      message:
        'Morning team — $2.04M ARR with $10M+ open pipe and huge momentum going into Series B. Let’s keep our bias for action high and unblock SSO/SOC2 this sprint.',
      outputDelta: 0,
      visibilityDelta: 0,
      moraleDelta: 0,
      dealDelta: 0,
      timestamp: 'W1 · MON 9:02 AM',
      reactions: [
        { emoji: '🚀', count: 6 },
        { emoji: '🔥', count: 4 },
      ],
      source: 'system',
    },
    {
      id: 'init-pub-2',
      week: 1,
      channel: '#eng',
      senderId: 'e04',
      senderName: 'Kenji Sato',
      senderHandle: '@kenji',
      senderRole: 'Staff Infra Eng',
      senderDept: 'Engineering',
      targetId: 'e11',
      action: 'ship',
      message:
        'pr #418 (core-api) saml sso + soc2 audit log middleware is green — @aisha ptal when you have 10m',
      outputDelta: 0,
      visibilityDelta: 0,
      moraleDelta: 0,
      dealDelta: 0,
      timestamp: 'W1 · MON 9:06 AM',
      reactions: [{ emoji: '👀', count: 3 }],
      source: 'system',
    },
    {
      id: 'init-pub-3',
      week: 1,
      channel: '#deals',
      senderId: 'e20',
      senderName: 'Derek Kim',
      senderHandle: '@dk',
      senderRole: 'Enterprise AE',
      senderDept: 'Sales',
      targetId: 'e04',
      action: 'close_deal',
      message:
        '3 enterprise security deals ($340k+ total) waiting on pr #418 — once that ships we are locked in for negotiation, let’s go',
      outputDelta: 0,
      visibilityDelta: 0,
      moraleDelta: 0,
      dealDelta: 0,
      timestamp: 'W1 · MON 9:10 AM',
      reactions: [{ emoji: '💰', count: 4 }],
      source: 'system',
    },
  ];

  return {
    deals,
    repo,
    employees,
    metrics: seed?.initialMetrics
      ? { ...seed.initialMetrics }
      : { ...INITIAL_COMPANY_METRICS },
    starterPublic,
    starterDms: createInitialDms(),
    seedModel: seed?.model || MODEL_ID,
  };
}

export function App() {
  const [init] = useState(() => buildInitialBundle('baseline'));

  const [scenarioId, setScenarioId] = useState<ScenarioId>('baseline');
  const [marketRegime, setMarketRegime] = useState<MarketRegime>('hot_market');
  const [simClock, setSimClock] = useState<SimClock>(INITIAL_CLOCK);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  // Default to $0.00 pre-baked Frontier Demo Replay seeds; user can toggle to Live API anytime if a key is present
  const [simMode, setSimMode] = useState<'demo' | 'live'>('demo');

  const [employees, setEmployees] = useState<Employee[]>(init.employees);
  const [deals, setDeals] = useState<CrmDeal[]>(init.deals);
  const [repo, setRepo] = useState<RepoState>(init.repo);
  const [metrics, setMetrics] = useState<CompanyMetrics>(init.metrics);
  const [messages, setMessages] = useState<SlackMessage[]>(init.starterPublic);
  const [dailyMsgCount, setDailyMsgCount] = useState(init.starterPublic.length);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>(init.starterDms);
  const [unreadDmCount, setUnreadDmCount] = useState(init.starterDms.length);
  const [deliverables, setDeliverables] = useState<DeliverableEvent[]>([]);
  const [dailyWork, setDailyWork] = useState<WorkCounters>(() => createEmptyWorkCounters());
  const [totalWork, setTotalWork] = useState<WorkCounters>(() => createEmptyWorkCounters());
  const [arcs, setArcs] = useState<MessageArc[]>([]);
  const [toasts, setToasts] = useState<LifecycleToast[]>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeReview, setActiveReview] = useState<ExecReviewReport | null>(null);
  const [lastReview, setLastReview] = useState<ExecReviewReport | null>(null);
  const [showScorecard, setShowScorecard] = useState(false);
  const [hasLiveKey, setHasLiveKey] = useState(false);
  const [liveServerModel, setLiveServerModel] = useState(MODEL_ID);
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 810,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const [cost, setCost] = useState<SimulationCost>({
    promptTokens: 0,
    outputTokens: 0,
    estimatedUsd: 0,
    apiCalls: 0,
    mode: 'demo',
    modelName: init.seedModel,
  });

  // Live refs for smooth 60fps continuous simulation clock without stale closures
  const employeesRef = useRef(employees);
  const dealsRef = useRef(deals);
  const repoRef = useRef(repo);
  const metricsRef = useRef(metrics);
  const messagesRef = useRef(messages);
  const dmsRef = useRef(directMessages);
  const clockRef = useRef<SimClock>(INITIAL_CLOCK);
  const scenarioRef = useRef(scenarioId);
  const marketRegimeRef = useRef<MarketRegime>(marketRegime);
  const simModeRef = useRef(simMode);
  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef(speed);
  const hasLiveKeyRef = useRef(hasLiveKey);
  const liveServerModelRef = useRef(liveServerModel);
  const lastWeekActorsRef = useRef<string[]>([]);
  const lastReviewRef = useRef<ExecReviewReport | null>(lastReview);
  const runGenerationRef = useRef(0);

  // Ambient heartbeat & lifecycle tracking refs
  const ambientTickSeqRef = useRef(1);
  const lastAmbientAbsMinRef = useRef(getAbsMinutes(INITIAL_CLOCK));
  const lastAmbientRealMsRef = useRef(0);
  const lastTrackedAbsDayRef = useRef(getAbsDay(INITIAL_CLOCK));
  const hiredCountRef = useRef(0);
  const midRunQuitCountRef = useRef(0);
  const arrMilestonesHitRef = useRef<Set<number>>(new Set());
  const pendingBackfillsRef = useRef<PendingBackfill[]>([]);
  const leaveTriggeredRef = useRef(false);
  const outbreakTriggeredWeekRef = useRef(0);

  // Queues of scheduled weekly strategic turns & frontier replay events
  const pendingTurnsRef = useRef<Array<AgentTurn & { reactions?: ReplayTurn['reactions'] }>>([]);
  const pendingReplayDmsRef = useRef<ReplayPrivateDm[]>([]);
  const pendingReplayRepoRef = useRef<ReplayRepoEvent[]>([]);
  const pendingReplayCrmRef = useRef<ReplayCrmHighlight[]>([]);
  const pendingReplayLifecycleRef = useRef<ReplayLifecycleEvent[]>([]);
  const loadedWeekRef = useRef(0);
  const fetchingWeekRef = useRef(0);
  const reviewedWeeksRef = useRef<Set<number>>(new Set());

  employeesRef.current = employees;
  dealsRef.current = deals;
  repoRef.current = repo;
  metricsRef.current = metrics;
  messagesRef.current = messages;
  dmsRef.current = directMessages;
  scenarioRef.current = scenarioId;
  marketRegimeRef.current = marketRegime;
  simModeRef.current = simMode;
  isPlayingRef.current = isPlaying;
  speedRef.current = speed;
  hasLiveKeyRef.current = hasLiveKey;
  liveServerModelRef.current = liveServerModel;
  lastReviewRef.current = lastReview;

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((data: { hasGeminiKey?: boolean; model?: string }) => {
        const live = Boolean(data.hasGeminiKey);
        setHasLiveKey(live);
        if (data.model) setLiveServerModel(data.model);
      })
      .catch(() => {
        setHasLiveKey(false);
      });
  }, []);

  // Auto-expire floating lifecycle toasts after 8.5s
  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setInterval(() => {
      const now = performance.now();
      setToasts((prev) => prev.filter((t) => now - t.createdAt < 8500));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [toasts.length]);

  const bumpWorkCounters = useCallback((delta: Partial<WorkCounters>) => {
    const apply = (prev: WorkCounters): WorkCounters => ({
      prsMerged: prev.prsMerged + (delta.prsMerged ?? 0),
      deploysShipped: prev.deploysShipped + (delta.deploysShipped ?? 0),
      bugsFixed: prev.bugsFixed + (delta.bugsFixed ?? 0),
      outboundSent: prev.outboundSent + (delta.outboundSent ?? 0),
      demosCompleted: prev.demosCompleted + (delta.demosCompleted ?? 0),
      dealsClosedCount: prev.dealsClosedCount + (delta.dealsClosedCount ?? 0),
      dealsClosedArrUsd: prev.dealsClosedArrUsd + (delta.dealsClosedArrUsd ?? 0),
    });
    setDailyWork(apply);
    setTotalWork(apply);
  }, []);

  const applySingleTurn = useCallback(
    (turn: AgentTurn & { reactions?: ReplayTurn['reactions'] }, clockSnap: SimClock) => {
      const now = performance.now();
      const emps = employeesRef.current;
      const sender = emps.find((e) => e.id === turn.employee_id);
      if (!sender || sender.status === 'fired' || sender.status === 'quit') return;

      const target =
        emps.find((e) => e.id === turn.target_id && e.id !== sender.id) ??
        emps.find((e) => e.id === 'e01' && e.id !== sender.id) ??
        emps[0];

      const fullTs = `W${clockSnap.week} · ${formatSimTimestamp(clockSnap)}`;

      const newArc: MessageArc = {
        id: `${clockSnap.week}-${clockSnap.dayIndex}-${sender.id}-${now}-${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        fromId: sender.id,
        toId: target.id,
        channel: turn.channel,
        action: turn.action,
        message: turn.message,
        createdAt: now,
        durationMs: Math.max(1200, 2600 / Math.min(speedRef.current, 5)),
      };
      setArcs((prev) => [
        ...prev.filter((a) => now - a.createdAt < a.durationMs + 400),
        newArc,
      ]);

      const slackMsg: SlackMessage = {
        id: newArc.id,
        week: clockSnap.week,
        channel: turn.channel,
        senderId: sender.id,
        senderName: sender.name,
        senderHandle: sender.handle,
        senderRole: sender.role,
        senderDept: sender.department,
        targetId: target.id,
        action: turn.action,
        message: turn.message,
        outputDelta: turn.output_delta,
        visibilityDelta: turn.visibility_delta,
        moraleDelta: turn.morale_delta,
        dealDelta: turn.deal_delta,
        timestamp: fullTs,
        reactions:
          turn.reactions ??
          (turn.action === 'close_deal'
            ? [{ emoji: '🔔', count: 5 }, { emoji: '🚀', count: 3 }]
            : turn.action === 'slack_theater'
            ? [{ emoji: '🙌', count: 4 }]
            : turn.action === 'ship'
            ? [{ emoji: '🔥', count: 3 }]
            : undefined),
        source: 'llm',
      };
      setMessages((prev) => [slackMsg, ...prev].slice(0, 220));
      setDailyMsgCount((c) => c + 1);

      // In Live API mode, also trigger procedural reactive DM right after CEO/theater posts
      if (simModeRef.current === 'live') {
        const reactiveDm = generateReactiveDmForPublicMessage(
          slackMsg,
          emps,
          scenarioRef.current,
          clockSnap,
          fullTs,
          ambientTickSeqRef.current++
        );
        if (reactiveDm) {
          setDirectMessages((prev) => [reactiveDm, ...prev].slice(0, 140));
          setUnreadDmCount((u) => u + 1);
          const otherId =
            reactiveDm.participantIds.find((id) => id !== reactiveDm.senderId) ?? target.id;
          setArcs((prev) => [
            ...prev.slice(-24),
            {
              id: reactiveDm.id,
              fromId: reactiveDm.senderId,
              toId: otherId,
              channel: 'DM',
              action: 'dm_gossip',
              message: reactiveDm.message,
              createdAt: now,
              durationMs: 2800,
              isPrivateDm: true,
            },
          ]);
        }
      }

      const trustStep =
        turn.action === 'mentor' || turn.action === 'rescue_prod'
          ? 2
          : turn.action === 'slack_theater' || turn.action === 'escalate'
          ? -2
          : 0;

      setEmployees((prev) => {
        const next = prev.map((e) => {
          if (e.id === sender.id) {
            return {
              ...e,
              output: clamp(e.output + turn.output_delta, 5, 100),
              visibility: clamp(e.visibility + turn.visibility_delta, 5, 100),
              morale: clamp(e.morale + turn.morale_delta, 5, 100),
              recentLogs: [
                {
                  week: clockSnap.week,
                  channel: turn.channel,
                  message: turn.message,
                  action: turn.action,
                },
                ...e.recentLogs,
              ].slice(0, 8),
            };
          }
          if (
            trustStep !== 0 &&
            e.id === turn.target_id &&
            e.id !== sender.id &&
            e.status !== 'fired' &&
            e.status !== 'quit' &&
            sender.handle
          ) {
            const prevTrust = e.trustDeltas?.[sender.handle] ?? 0;
            const nextTrust = clamp(prevTrust + trustStep, -10, 10);
            const nextTrustMap = { ...(e.trustDeltas || {}), [sender.handle]: nextTrust };
            let nextAllies = e.allies;
            let nextRivals = e.rivals;
            if (nextTrust >= 4) {
              nextAllies = e.allies.includes(sender.handle) ? e.allies : [...e.allies, sender.handle];
              nextRivals = e.rivals.filter((h) => h !== sender.handle);
            } else if (nextTrust <= -4) {
              nextRivals = e.rivals.includes(sender.handle) ? e.rivals : [...e.rivals, sender.handle];
              nextAllies = e.allies.filter((h) => h !== sender.handle);
            }
            return {
              ...e,
              trustDeltas: nextTrustMap,
              allies: nextAllies,
              rivals: nextRivals,
            };
          }
          return e;
        });
        employeesRef.current = next;
        return next;
      });

      if (turn.deal_delta !== 0) {
        setDeals((prev) => {
          const openDeals = prev.filter(
            (d) => d.stage !== 'Closed-Won' && d.stage !== 'Closed-Lost' && !d.blockedBy
          );
          if (openDeals.length === 0) return prev;
          const owned =
            openDeals.find((d) => d.ownerId === sender.id) ??
            openDeals[clockSnap.week % openDeals.length];

          const next = prev.map((d) => {
            if (d.id !== owned.id) return d;
            const progressStep =
              turn.deal_delta > 0
                ? Math.min(20, Math.max(6, Math.round(turn.deal_delta / 3500)))
                : -12;
            const nextProg = clamp(d.progress + progressStep, 0, 100);
            let nextStage = d.stage;
            if (nextProg >= 100) nextStage = 'Closed-Won';
            else if (nextProg <= 5) nextStage = 'Closed-Lost';
            else if (nextProg >= 84) nextStage = 'Negotiation';
            else if (nextProg >= 70) nextStage = 'Security & Legal';
            else if (nextProg >= 54) nextStage = 'Pilot/POC';
            else if (nextProg >= 38) nextStage = 'Demo';
            else if (nextProg >= 22) nextStage = 'Discovery';
            else nextStage = 'Outbound/Lead';
            return {
              ...d,
              progress: nextProg,
              stage: nextStage,
              lastDelta: turn.deal_delta,
            };
          });
          dealsRef.current = next;
          return next;
        });

        setMetrics((prev) => {
          const nextArr = Math.max(1_500_000, prev.arrUsd + turn.deal_delta * 0.4);
          const next = { ...prev, arrUsd: nextArr };
          metricsRef.current = next;
          return next;
        });
      }
    },
    []
  );

  const applyReplayDm = useCallback((dm: ReplayPrivateDm, clockSnap: SimClock) => {
    const now = performance.now();
    const emps = employeesRef.current;
    const sender = emps.find((e) => e.id === dm.senderId);
    if (!sender || sender.status === 'fired' || sender.status === 'quit') return;
    const partnerId = dm.participantIds.find((id) => id !== dm.senderId) ?? 'e08';
    const fullTs = `W${clockSnap.week} · ${formatSimTimestamp(clockSnap)}`;

    const hydrated: DirectMessage = {
      id: `${dm.id}-${now}`,
      threadId: dm.threadId,
      threadLabel: dm.threadLabel,
      participantIds: dm.participantIds,
      senderId: sender.id,
      senderName: sender.name,
      senderHandle: sender.handle,
      senderRole: sender.role,
      message: dm.message,
      category: dm.category,
      week: clockSnap.week,
      timestamp: fullTs,
      unread: true,
    };
    setDirectMessages((prev) => [hydrated, ...prev].slice(0, 140));
    setUnreadDmCount((u) => u + 1);
    setArcs((prev) => [
      ...prev.filter((a) => now - a.createdAt < a.durationMs + 400).slice(-24),
      {
        id: hydrated.id,
        fromId: sender.id,
        toId: partnerId,
        channel: 'DM',
        action: 'dm_gossip',
        message: dm.message,
        createdAt: now,
        durationMs: 2800,
        isPrivateDm: true,
      },
    ]);
  }, []);

  const applyReplayRepoEvent = useCallback(
    (ev: ReplayRepoEvent, clockSnap: SimClock) => {
      const now = performance.now();
      const emps = employeesRef.current;
      const author = emps.find((e) => e.id === ev.authorId) ?? emps[3];
      const reviewer = emps.find((e) => e.id === ev.reviewerId) ?? emps[10];
      const fullTs = `W${clockSnap.week} · ${formatSimTimestamp(clockSnap)}`;
      const sha = ((clockSnap.week * 1337 + ev.additions * 31) >>> 0).toString(16).slice(0, 7);

      if (ev.kind === 'incident_p0') {
        const incNum = 102 + repoRef.current.incidents.length;
        const incCode = `INC-${incNum}`;
        const nextRepo: RepoState = {
          ...repoRef.current,
          incidents: [
            {
              id: `${ev.id}-${now}`,
              code: incCode,
              severity: ev.severity ?? 'P0',
              repo: ev.repo,
              title: ev.title,
              ownerId: author.id,
              ownerName: author.name,
              status: 'active' as const,
              uptimeImpact: ev.uptimeImpact ?? -0.18,
              ticketSpike: ev.ticketSpike ?? 8,
              timestamp: fullTs,
            },
            ...repoRef.current.incidents,
          ].slice(0, 14),
        };
        repoRef.current = nextRepo;
        setRepo(nextRepo);

        const nextMetrics: CompanyMetrics = {
          ...metricsRef.current,
          uptimePct: clamp(metricsRef.current.uptimePct + (ev.uptimeImpact ?? -0.18), 98.8, 99.99),
          openTickets: metricsRef.current.openTickets + (ev.ticketSpike ?? 8),
          logoChurnPct: clamp(metricsRef.current.logoChurnPct + 0.3, 2.2, 14),
        };
        metricsRef.current = nextMetrics;
        setMetrics(nextMetrics);

        const incToast: LifecycleToast = {
          id: `toast-rinc-${now}`,
          kind: 'incident',
          title: `${incCode} [${ev.severity ?? 'P0'}] ${ev.repo}`,
          subtitle: ev.title,
          employeeId: author.id,
          createdAt: now,
        };
        setToasts((prev) => [incToast, ...prev].slice(0, 4));
      } else if (ev.kind === 'incident_resolve') {
        const nextRepo: RepoState = {
          ...repoRef.current,
          incidents: repoRef.current.incidents.map((inc, idx) =>
            idx === 0 && inc.status !== 'resolved'
              ? { ...inc, status: 'resolved', timestamp: fullTs }
              : inc
          ),
        };
        repoRef.current = nextRepo;
        setRepo(nextRepo);
        const nextMetrics: CompanyMetrics = {
          ...metricsRef.current,
          uptimePct: clamp(metricsRef.current.uptimePct + 0.14, 99.1, 99.99),
          openTickets: Math.max(6, metricsRef.current.openTickets - 5),
        };
        metricsRef.current = nextMetrics;
        setMetrics(nextMetrics);
        bumpWorkCounters({ bugsFixed: 1 });
      } else {
        const prNum = repoRef.current.nextPrNumber;
        const status: PullRequest['status'] =
          ev.kind === 'pr_merge'
            ? 'merged'
            : ev.kind === 'pr_review_snark'
            ? 'blocked'
            : 'in_review';
        const ciStatus: PullRequest['ciStatus'] =
          ev.kind === 'pr_review_snark' ? 'failing' : 'passing';

        const newPr: PullRequest = {
          id: `${ev.id}-${prNum}`,
          number: prNum,
          repo: ev.repo,
          title: ev.title,
          authorId: author.id,
          authorName: author.name,
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          additions: ev.additions,
          deletions: ev.deletions,
          status,
          ciStatus,
          businessTag: ev.businessTag,
          updatedAt: fullTs,
        };

        const nextRepo: RepoState = {
          ...repoRef.current,
          nextPrNumber: prNum + 1,
          prs: [newPr, ...repoRef.current.prs].slice(0, 28),
          commits: [
            {
              id: `rc-${prNum}-${now}`,
              sha,
              repo: ev.repo,
              authorId: author.id,
              authorName: author.name,
              message: `${ev.title} (#${prNum})`,
              timestamp: fullTs,
            },
            ...repoRef.current.commits,
          ].slice(0, 30),
          deploys:
            ev.kind === 'pr_merge'
              ? [
                  {
                    id: `rdep-${prNum}-${now}`,
                    version: `v${clockSnap.week}.${prNum % 20}.0`,
                    repo: ev.repo,
                    deployerName: author.name,
                    status: 'live' as const,
                    timestamp: fullTs,
                  },
                  ...repoRef.current.deploys,
                ].slice(0, 16)
              : repoRef.current.deploys,
        };
        repoRef.current = nextRepo;
        setRepo(nextRepo);

        if (ev.kind === 'pr_merge') {
          bumpWorkCounters({ prsMerged: 1, deploysShipped: 1 });
          const prDel: DeliverableEvent = {
            id: `rdel-${prNum}-${now}`,
            week: clockSnap.week,
            timestamp: fullTs,
            employeeId: author.id,
            employeeName: author.name,
            department: author.department,
            kind: 'pr',
            summary: `Merged PR #${prNum} (${ev.repo}): ${ev.title}`,
            repo: ev.repo,
          };
          setDeliverables((prev) => [prDel, ...prev].slice(0, 100));

          // Unblock Enterprise deals when SSO/SOC2 or RBAC/Audit ships!
          if (ev.businessTag === 'SSO/SOC2' || ev.businessTag === 'RBAC/Audit') {
            let unblockedCount = 0;
            const nextDeals = dealsRef.current.map((d) => {
              if (
                d.blockedBy === ev.businessTag &&
                d.stage === 'Security & Legal' &&
                unblockedCount < 3
              ) {
                unblockedCount += 1;
                return {
                  ...d,
                  blockedBy: undefined,
                  stage: 'Negotiation' as const,
                  progress: Math.max(d.progress, 86),
                  lastActivity: `Unblocked by PR #${prNum} merge`,
                };
              }
              return d;
            });
            dealsRef.current = nextDeals;
            setDeals(nextDeals);
          }
        }
      }

      // Surface pointed PR-review snark / incident update directly into #eng!
      if (ev.reviewComment) {
        const speaker = ev.kind === 'pr_review_snark' ? reviewer : author;
        const peer = ev.kind === 'pr_review_snark' ? author : reviewer;
        const msgId = `reng-${ev.id}-${now}`;
        const engMsg: SlackMessage = {
          id: msgId,
          week: clockSnap.week,
          channel: '#eng',
          senderId: speaker.id,
          senderName: speaker.name,
          senderHandle: speaker.handle,
          senderRole: speaker.role,
          senderDept: speaker.department,
          targetId: peer.id,
          action: ev.kind === 'incident_p0' ? 'rescue_prod' : 'ship',
          message: `[${ev.repo}] ${ev.reviewComment}`,
          outputDelta: 0,
          visibilityDelta: 0,
          moraleDelta: 0,
          dealDelta: 0,
          timestamp: fullTs,
          reactions:
            ev.kind === 'pr_review_snark'
              ? [{ emoji: '😬', count: 3 }]
              : ev.kind === 'incident_p0'
              ? [{ emoji: '🚨', count: 5 }]
              : [{ emoji: '🚀', count: 3 }],
          source: 'llm',
        };
        setMessages((prev) => [engMsg, ...prev].slice(0, 220));
        setDailyMsgCount((c) => c + 1);
      }
    },
    [bumpWorkCounters]
  );

  const applyReplayCrmHighlight = useCallback(
    (crm: ReplayCrmHighlight, clockSnap: SimClock) => {
      const now = performance.now();
      const emps = employeesRef.current;
      const owner = emps.find((e) => e.id === crm.ownerId) ?? emps[19];
      const fullTs = `W${clockSnap.week} · ${formatSimTimestamp(clockSnap)}`;

      const stageProg: Record<CrmDeal['stage'], number> = {
        'Outbound/Lead': 15,
        Discovery: 28,
        Demo: 44,
        'Pilot/POC': 60,
        'Security & Legal': 76,
        Negotiation: 89,
        'Closed-Won': 100,
        'Closed-Lost': 0,
      };

      const existingIdx = dealsRef.current.findIndex(
        (d) => d.account.toLowerCase() === crm.account.toLowerCase()
      );
      let nextDeals: CrmDeal[];
      if (existingIdx >= 0) {
        nextDeals = dealsRef.current.map((d, i) =>
          i === existingIdx
            ? {
                ...d,
                stage: crm.toStage,
                progress: stageProg[crm.toStage],
                lastActivity: crm.note,
                lastDelta: crm.toStage === 'Closed-Won' ? crm.valueUsd : 0,
              }
            : d
        );
      } else {
        const added: CrmDeal = {
          id: `${crm.id}-${now}`,
          account: crm.account,
          segment: crm.segment,
          dealType: crm.dealType,
          ownerId: owner.id,
          ownerName: owner.name,
          valueUsd: crm.valueUsd,
          stage: crm.toStage,
          progress: stageProg[crm.toStage],
          lastDelta: crm.toStage === 'Closed-Won' ? crm.valueUsd : 0,
          cycleDays: crm.segment === 'Enterprise' ? 54 : 26,
          lastActivity: crm.note,
        };
        nextDeals = [added, ...dealsRef.current];
      }
      dealsRef.current = nextDeals;
      setDeals(nextDeals);

      if (crm.toStage === 'Closed-Won') {
        const nextMetrics: CompanyMetrics = {
          ...metricsRef.current,
          arrUsd: metricsRef.current.arrUsd + crm.valueUsd,
          activeCustomers:
            crm.dealType === 'New Logo'
              ? metricsRef.current.activeCustomers + 1
              : metricsRef.current.activeCustomers,
          nrrPct:
            crm.dealType === 'Expansion'
              ? clamp(metricsRef.current.nrrPct + 0.8, 95, 138)
              : metricsRef.current.nrrPct,
        };
        metricsRef.current = nextMetrics;
        setMetrics(nextMetrics);
        bumpWorkCounters({ dealsClosedCount: 1, dealsClosedArrUsd: crm.valueUsd });
        const crmDel: DeliverableEvent = {
          id: `rcrm-del-${now}`,
          week: clockSnap.week,
          timestamp: fullTs,
          employeeId: owner.id,
          employeeName: owner.name,
          department: owner.department,
          kind: 'deal',
          summary: `Closed-Won ${crm.account} (${crm.segment} ${crm.dealType})`,
          valueUsd: crm.valueUsd,
        };
        setDeliverables((prev) => [crmDel, ...prev].slice(0, 100));

        if (crm.segment === 'Enterprise') {
          const dealToast: LifecycleToast = {
            id: `toast-rcrm-${now}`,
            kind: 'deal_won',
            title: `Enterprise Won: ${crm.account}`,
            subtitle: `+$${Math.round(crm.valueUsd / 1000)}k ACV · ${owner.name}`,
            employeeId: owner.id,
            createdAt: now,
          };
          setToasts((prev) => [dealToast, ...prev].slice(0, 4));
        }
      }

      const dealMsg: SlackMessage = {
        id: `rcrm-msg-${crm.id}-${now}`,
        week: clockSnap.week,
        channel: '#deals',
        senderId: owner.id,
        senderName: owner.name,
        senderHandle: owner.handle,
        senderRole: owner.role,
        senderDept: owner.department,
        targetId: 'e19',
        action: 'close_deal',
        message: `${crm.toStage === 'Closed-Won' ? '🔔 CLOSED-WON ' : ''}${crm.account} ($${Math.round(crm.valueUsd / 1000)}k ${crm.segment}): ${crm.fromStage} → ${crm.toStage}. ${crm.note}`,
        outputDelta: 0,
        visibilityDelta: 0,
        moraleDelta: 0,
        dealDelta: crm.toStage === 'Closed-Won' ? crm.valueUsd : 0,
        timestamp: fullTs,
        reactions:
          crm.toStage === 'Closed-Won'
            ? [{ emoji: '🔔', count: 7 }, { emoji: '💰', count: 5 }]
            : [{ emoji: '🔥', count: 2 }],
        source: 'llm',
      };
      setMessages((prev) => [dealMsg, ...prev].slice(0, 220));
      setDailyMsgCount((c) => c + 1);
    },
    [bumpWorkCounters]
  );

  const applyReplayLifecycleEvent = useCallback(
    (lc: ReplayLifecycleEvent, clockSnap: SimClock) => {
      const now = performance.now();
      const emps = employeesRef.current;
      const fullTs = `W${clockSnap.week} · ${formatSimTimestamp(clockSnap)}`;

      if (lc.kind === 'poach_whisper') {
        const nextEmps = emps.map((e) =>
          e.id === lc.employeeId
            ? { ...e, flightRiskHinted: true, poachRisk: Math.max(e.poachRisk ?? 65, 76) }
            : e
        );
        employeesRef.current = nextEmps;
        setEmployees(nextEmps);

        const speaker = nextEmps.find((e) => e.id === lc.employeeId) ?? nextEmps[3];
        const partner = nextEmps.find((e) => e.id === lc.dmPartnerId && e.id !== speaker.id) ?? nextEmps[7];
        const dm: DirectMessage = {
          id: `rlc-dm-${lc.id}-${now}`,
          threadId: `dm-${[speaker.id, partner.id].sort().join('-')}`,
          threadLabel: `${speaker.name.split(' ')[0]} ↔ ${partner.name.split(' ')[0]}`,
          participantIds: [speaker.id, partner.id],
          senderId: speaker.id,
          senderName: speaker.name,
          senderHandle: speaker.handle,
          senderRole: speaker.role,
          message: lc.privateDmMessage,
          category: 'recruiter',
          week: clockSnap.week,
          timestamp: fullTs,
          unread: true,
        };
        setDirectMessages((prev) => [dm, ...prev].slice(0, 140));
        setUnreadDmCount((u) => u + 1);
      } else if (lc.kind === 'resignation') {
        const target = emps.find((e) => e.id === lc.employeeId);
        if (!target || target.status === 'quit' || target.status === 'fired') return;

        // Under Hiring Freeze, employees with high switching cost or pre-cliff become trapped & disengaged instead of quitting!
        const preCliff = target.vestingCliffWeek != null && target.vestingCliffWeek > clockSnap.week;
        if (marketRegimeRef.current === 'hiring_freeze' && (target.switchingCost >= 44 || preCliff)) {
          const nextEmps = emps.map((e) =>
            e.id === target.id
              ? {
                  ...e,
                  disengaged: true,
                  output: Math.max(28, Math.round(e.output - 9)),
                  statusReason: `Trapped quiet-quitting in Hiring Freeze (Switch cost ${e.switchingCost}/100).`,
                }
              : e
          );
          employeesRef.current = nextEmps;
          setEmployees(nextEmps);
          const disengToast: LifecycleToast = {
            id: `toast-rdiseng-${now}`,
            kind: 'disengaged',
            title: `${target.name} Quiet-Quitting (Hiring Freeze)`,
            subtitle: `Switch cost ${target.switchingCost}/100 · Dropped voluntary glue work`,
            employeeId: target.id,
            createdAt: now,
          };
          setToasts((prev) => [disengToast, ...prev].slice(0, 4));
          return;
        }

        const nextEmps = emps.map((e) =>
          e.id === target.id
            ? {
                ...e,
                status: 'quit' as const,
                statusWeek: clockSnap.week,
                statusReason: lc.reason,
              }
            : e
        );
        employeesRef.current = nextEmps;
        setEmployees(nextEmps);
        midRunQuitCountRef.current += 1;

        pendingBackfillsRef.current.push({
          id: `bf-rep-${target.id}-w${clockSnap.week}`,
          departedEmployeeId: target.id,
          departedName: target.name,
          department: target.department,
          openSpotId: target.homeSpotId || target.id,
          departWeek: clockSnap.week,
          readyWeek: clockSnap.week + (marketRegimeRef.current === 'hiring_freeze' ? 6 : 3),
        });

        setMetrics((prev) => {
          const next: CompanyMetrics = {
            ...prev,
            monthlyBurnUsd: clamp(prev.monthlyBurnUsd - 14_000, 240_000, 440_000),
            knowledgeLossWeeks:
              target.output >= 85
                ? Math.min(8, (prev.knowledgeLossWeeks ?? 0) + 5)
                : prev.knowledgeLossWeeks,
            knowledgeLossSource:
              target.output >= 85 ? target.name : prev.knowledgeLossSource,
          };
          metricsRef.current = next;
          return next;
        });

        const quitMsg: SlackMessage = {
          id: `rlc-quit-${lc.id}-${now}`,
          week: clockSnap.week,
          channel: '#general',
          senderId: target.id,
          senderName: target.name,
          senderHandle: target.handle,
          senderRole: target.role,
          senderDept: target.department,
          targetId: 'e01',
          action: 'coast',
          message: lc.publicMessage,
          outputDelta: 0,
          visibilityDelta: 0,
          moraleDelta: 0,
          dealDelta: 0,
          timestamp: fullTs,
          reactions: [{ emoji: '😢', count: 7 }, { emoji: '❤️', count: 5 }],
          source: 'llm',
        };
        setMessages((prev) => [quitMsg, ...prev].slice(0, 220));

        const dmSender = nextEmps.find((e) => e.id === lc.dmSenderId && e.status === 'active') ?? nextEmps[7];
        const dmPartner = nextEmps.find((e) => e.id === lc.dmPartnerId && e.status === 'active') ?? nextEmps[11];
        if (dmSender && dmPartner && lc.privateDmMessage) {
          const quitDm: DirectMessage = {
            id: `rlc-qdm-${lc.id}-${now}`,
            threadId: `dm-${[dmSender.id, dmPartner.id].sort().join('-')}`,
            threadLabel: `${dmSender.name.split(' ')[0]} ↔ ${dmPartner.name.split(' ')[0]}`,
            participantIds: [dmSender.id, dmPartner.id],
            senderId: dmSender.id,
            senderName: dmSender.name,
            senderHandle: dmSender.handle,
            senderRole: dmSender.role,
            message: lc.privateDmMessage,
            category: 'venting',
            week: clockSnap.week,
            timestamp: fullTs,
            unread: true,
          };
          setDirectMessages((prev) => [quitDm, ...prev].slice(0, 140));
          setUnreadDmCount((u) => u + 1);
        }

        const quitToast: LifecycleToast = {
          id: `toast-rquit-${now}`,
          kind: lc.poacherCompany ? 'poached' : 'resignation',
          title: lc.poacherCompany
            ? `${target.name} Poached by ${lc.poacherCompany}`
            : `${target.name} Resigned`,
          subtitle:
            target.output >= 85 ? `${lc.reason} · 5wk knowledge-loss drag!` : lc.reason,
          employeeId: target.id,
          createdAt: now,
        };
        setToasts((prev) => [quitToast, ...prev].slice(0, 4));
      } else if (lc.kind === 'new_hire') {
        const idx = (lc.hirePoolIndex ?? hiredCountRef.current) % NEW_HIRE_POOL.length;
        const cand = NEW_HIRE_POOL[idx];
        const newId = `e${26 + hiredCountRef.current}`;
        hiredCountRef.current += 1;

        const takenSpots = new Set(
          emps
            .filter((e) => e.status === 'active' || e.status === 'promoted')
            .map((e) => e.homeSpotId || e.id)
        );
        const departed = emps.find((e) => e.status === 'quit' || e.status === 'fired');
        const openSpot =
          (departed && !takenSpots.has(departed.homeSpotId || departed.id)
            ? departed.homeSpotId || departed.id
            : undefined) ??
          (['e07', 'e12', 'e16', 'e18', 'e22', 'e24'].find((k) => !takenSpots.has(k)) ||
            `hot_${(hiredCountRef.current % 4) + 1}`);

        const rampStartOutput = Math.round(42 + Math.max(0, cand.output - 75) * 0.4);

        const newEmp: Employee = {
          id: newId,
          name: cand.name,
          handle: cand.handle,
          role: cand.role,
          department: cand.department,
          archetype: cand.archetype,
          personaTitle: cand.personaTitle,
          incentive: cand.incentive,
          voice: cand.voice,
          allies: [...cand.allies],
          rivals: [...cand.rivals],
          stressMode: cand.stressMode,
          age: cand.age,
          careerStage: cand.careerStage,
          caregiver: cand.caregiver,
          commuteMins: cand.commuteMins,
          visaLocked: cand.visaLocked,
          vestingCliffWeek: clockSnap.week + 12,
          switchingCost: computeSwitchingCost(
            {
              age: cand.age,
              careerStage: cand.careerStage,
              caregiver: cand.caregiver,
              visaLocked: cand.visaLocked,
              vestingCliffWeek: clockSnap.week + 12,
            },
            clockSnap.week
          ),
          disengaged: false,
          valuesOrientation: cand.valuesOrientation,
          onboardRampWeeksLeft: 4,
          targetOutput: cand.output,
          output: rampStartOutput,
          visibility: cand.visibility,
          morale: cand.morale,
          status: 'active',
          statusWeek: clockSnap.week,
          statusReason: `${lc.reason} · Brooks's Law 4-wk ramp (${rampStartOutput}→${cand.output})`,
          anchorX: 0.5,
          anchorY: 0.85,
          homeSpotId: openSpot,
          isNewHire: true,
          poachRisk: 8,
          flightRiskHinted: false,
          recentDeliverables: [],
          recentLogs: [],
        };
        newEmp.currentTask = buildTaskForEmployee(newEmp, dealsRef.current, repoRef.current, clockSnap.week * 97);

        const nextEmps = [...emps, newEmp];
        employeesRef.current = nextEmps;
        setEmployees(nextEmps);

        setMetrics((prev) => {
          const next = {
            ...prev,
            monthlyBurnUsd: clamp(prev.monthlyBurnUsd + 14_500, 260_000, 460_000),
          };
          metricsRef.current = next;
          return next;
        });

        const hireMsg: SlackMessage = {
          id: `rlc-hire-${lc.id}-${now}`,
          week: clockSnap.week,
          channel: '#general',
          senderId: 'e01',
          senderName: 'Marcus Vance',
          senderHandle: '@marcus',
          senderRole: 'CEO & Co-Founder',
          senderDept: 'Leadership',
          targetId: newId,
          action: 'mentor',
          message:
            lc.publicMessage ||
            `🎉 Welcome ${newEmp.name} (${newEmp.handle}) joining as ${newEmp.role}!`,
          outputDelta: 0,
          visibilityDelta: 0,
          moraleDelta: 0,
          dealDelta: 0,
          timestamp: fullTs,
          reactions: [{ emoji: '🎉', count: 9 }, { emoji: '👋', count: 6 }],
          source: 'llm',
        };
        setMessages((prev) => [hireMsg, ...prev].slice(0, 220));

        const hireToast: LifecycleToast = {
          id: `toast-rhire-${now}`,
          kind: 'new_hire',
          title: `New Hire Joined: ${newEmp.name}`,
          subtitle: `${newEmp.role} · Ramp ${rampStartOutput}→${cand.output} over 4w`,
          employeeId: newId,
          createdAt: now,
        };
        setToasts((prev) => [hireToast, ...prev].slice(0, 4));
      }
    },
    []
  );

  const loadWeekTurns = useCallback(async (targetWeek: number) => {
    if (
      targetWeek > TOTAL_WEEKS ||
      loadedWeekRef.current >= targetWeek ||
      fetchingWeekRef.current === targetWeek
    ) {
      return;
    }

    fetchingWeekRef.current = targetWeek;
    const gen = runGenerationRef.current;
    const activeScenario = scenarioRef.current;

    // 1. Default $0.00 Frontier Demo Replay seed path
    if (simModeRef.current === 'demo') {
      const pkt = getReplayWeekPacket(activeScenario, targetWeek);
      const seed = getFrontierReplaySeed(activeScenario);
      if (pkt && pkt.turns.length > 0) {
        if (runGenerationRef.current !== gen) return;
        loadedWeekRef.current = targetWeek;
        pendingTurnsRef.current = [...pkt.turns];
        pendingReplayDmsRef.current = [...pkt.privateDms];
        pendingReplayRepoRef.current = [...pkt.repoEvents];
        pendingReplayCrmRef.current = [...pkt.crmHighlights];
        pendingReplayLifecycleRef.current = [...pkt.lifecycleEvents];
        lastWeekActorsRef.current = Array.from(new Set(pkt.turns.map((t) => t.employee_id)));
        setCost((prev) => ({
          ...prev,
          estimatedUsd: 0,
          mode: 'demo',
          modelName: seed?.model || prev.modelName,
        }));
        return;
      }
    }

    // 2. Live API path (strictly excluding private DMs from /api/tick!)
    let turns: AgentTurn[] = [];
    let promptTokens = 0;
    let outputTokens = 0;
    let usedMode: 'live' | 'demo' = 'demo';
    let usedModel = liveServerModelRef.current;

    if (simModeRef.current === 'live' && hasLiveKeyRef.current) {
      try {
        const publicOnlyMessages = messagesRef.current
          .filter((m) => m.channel.startsWith('#'))
          .slice(0, 10);

        const resp = await fetch('/api/tick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            week: targetWeek,
            scenario: SCENARIOS[activeScenario],
            marketRegime: marketRegimeRef.current,
            catalyst: getCatalystForWeek(activeScenario, targetWeek),
            week12Summary:
              lastReviewRef.current?.week === 12
                ? lastReviewRef.current.summary
                : undefined,
            employees: employeesRef.current,
            deals: dealsRef.current,
            recentMessages: publicOnlyMessages,
            lastWeekActors: lastWeekActorsRef.current,
            arrUsd: metricsRef.current.arrUsd,
            runwayMonths: metricsRef.current.runwayMonths,
          }),
        });
        const data = await resp.json();
        if (data.mode === 'live' && Array.isArray(data.turns) && data.turns.length > 0) {
          turns = assignRealisticSchedule(data.turns, targetWeek);
          promptTokens = data.promptTokens ?? 1300;
          outputTokens = data.outputTokens ?? 750;
          usedMode = 'live';
          if (typeof data.model === 'string') usedModel = data.model;
        }
      } catch {
        // Fallback cleanly to deterministic demo generator
      }
    }

    if (turns.length === 0) {
      const demo = generateDemoWeekTurns(
        employeesRef.current,
        targetWeek,
        activeScenario
      );
      turns = demo.turns;
      usedMode = 'demo';
    }

    if (runGenerationRef.current !== gen) return;

    lastWeekActorsRef.current = Array.from(new Set(turns.map((t) => t.employee_id)));
    loadedWeekRef.current = targetWeek;
    pendingTurnsRef.current = turns;

    if (usedMode === 'live') {
      setCost((prev) => {
        const p = prev.promptTokens + promptTokens;
        const o = prev.outputTokens + outputTokens;
        const modelName = usedModel || prev.modelName;
        return {
          ...prev,
          promptTokens: p,
          outputTokens: o,
          estimatedUsd: estimateTurnCostUsd(p, o, modelName),
          apiCalls: prev.apiCalls + 1,
          mode: 'live',
          modelName,
        };
      });
    }
  }, []);

  const resetSimulation = useCallback(
    (
      nextScenario: ScenarioId,
      nextMode?: 'demo' | 'live',
      nextRegime?: MarketRegime
    ) => {
      const resolvedMode = nextMode ?? simModeRef.current;
      const resolvedRegime = nextRegime ?? marketRegimeRef.current;
      runGenerationRef.current += 1;
      loadedWeekRef.current = 0;
      fetchingWeekRef.current = 0;
      pendingTurnsRef.current = [];
      pendingReplayDmsRef.current = [];
      pendingReplayRepoRef.current = [];
      pendingReplayCrmRef.current = [];
      pendingReplayLifecycleRef.current = [];
      lastWeekActorsRef.current = [];
      lastReviewRef.current = null;
      reviewedWeeksRef.current = new Set();
      ambientTickSeqRef.current = 1;
      lastAmbientAbsMinRef.current = getAbsMinutes(INITIAL_CLOCK);
      lastAmbientRealMsRef.current = 0;
      lastTrackedAbsDayRef.current = getAbsDay(INITIAL_CLOCK);
      hiredCountRef.current = 0;
      midRunQuitCountRef.current = 0;
      arrMilestonesHitRef.current = new Set();
      pendingBackfillsRef.current = [];
      leaveTriggeredRef.current = false;
      outbreakTriggeredWeekRef.current = 0;

      const fresh = buildInitialBundle(nextScenario);

      setScenarioId(nextScenario);
      scenarioRef.current = nextScenario;
      setMarketRegime(resolvedRegime);
      marketRegimeRef.current = resolvedRegime;
      setSimMode(resolvedMode);
      simModeRef.current = resolvedMode;

      clockRef.current = { ...INITIAL_CLOCK };
      setSimClock({ ...INITIAL_CLOCK });

      setEmployees(fresh.employees);
      employeesRef.current = fresh.employees;
      setDeals(fresh.deals);
      dealsRef.current = fresh.deals;
      setRepo(fresh.repo);
      repoRef.current = fresh.repo;
      setMetrics(fresh.metrics);
      metricsRef.current = fresh.metrics;
      setMessages(fresh.starterPublic);
      messagesRef.current = fresh.starterPublic;
      setDailyMsgCount(fresh.starterPublic.length);
      setDirectMessages(fresh.starterDms);
      dmsRef.current = fresh.starterDms;
      setUnreadDmCount(fresh.starterDms.length);
      setDeliverables([]);
      setDailyWork(createEmptyWorkCounters());
      setTotalWork(createEmptyWorkCounters());
      setArcs([]);
      setToasts([]);
      setSelectedId(null);
      setActiveReview(null);
      setLastReview(null);
      setCost({
        promptTokens: 0,
        outputTokens: 0,
        estimatedUsd: 0,
        apiCalls: 0,
        mode: resolvedMode,
        modelName:
          resolvedMode === 'live' ? liveServerModelRef.current : fresh.seedModel,
      });
      setIsPlaying(true);
      isPlayingRef.current = true;
      loadWeekTurns(1);
    },
    [loadWeekTurns]
  );

  // Kick off Week 1 immediately on Frame 1
  useEffect(() => {
    loadWeekTurns(1);
  }, [loadWeekTurns]);

  // Unified Continuous 24/7 Real-Time Simulation Clock:
  // At 1x speed: 9:00 AM -> 6:00 PM (9 sim hours) = 12.0 real-time minutes (0.0125 sim hrs/sec = 1.33 min/sim hr)
  useEffect(() => {
    if (!isPlaying || activeReview) return;

    let rafId = 0;
    let lastMs = performance.now();
    let lastReactSyncMs = 0;

    const stepClock = (nowMs: number) => {
      const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const cur = clockRef.current;
      const isNightQuiet = cur.hour >= 23.0 || cur.hour < 7.5;
      const isCommuteWindow = cur.hour >= 7.5 && cur.hour < 9.0;
      const isEveningCrunch = cur.hour >= 18.0 && cur.hour < 23.0;
      const isWeekend = cur.dayIndex >= 5;

      const baseHoursPerSec = isNightQuiet
        ? 0.65
        : isWeekend
        ? 0.25
        : isEveningCrunch
        ? 0.05
        : isCommuteWindow
        ? 0.035
        : 0.0125;

      let nextHour = cur.hour + dtSec * baseHoursPerSec * speedRef.current;
      let nextDay = cur.dayIndex;
      let nextWeek = cur.week;

      while (nextHour >= 24) {
        nextHour -= 24;
        nextDay += 1;
      }

      if (nextDay >= 7) {
        while (pendingTurnsRef.current.length > 0) {
          const leftover = pendingTurnsRef.current.shift();
          if (leftover) applySingleTurn(leftover, cur);
        }
        while (pendingReplayDmsRef.current.length > 0) {
          const dm = pendingReplayDmsRef.current.shift();
          if (dm) applyReplayDm(dm, cur);
        }
        while (pendingReplayRepoRef.current.length > 0) {
          const re = pendingReplayRepoRef.current.shift();
          if (re) applyReplayRepoEvent(re, cur);
        }
        while (pendingReplayCrmRef.current.length > 0) {
          const cr = pendingReplayCrmRef.current.shift();
          if (cr) applyReplayCrmHighlight(cr, cur);
        }
        while (pendingReplayLifecycleRef.current.length > 0) {
          const lc = pendingReplayLifecycleRef.current.shift();
          if (lc) applyReplayLifecycleEvent(lc, cur);
        }

        // Trigger Week 12 or Week 24 Exec Review at end of Sunday
        if (
          (cur.week === 12 || cur.week === 24) &&
          !reviewedWeeksRef.current.has(cur.week)
        ) {
          reviewedWeeksRef.current.add(cur.week);
          const replayResult =
            simModeRef.current === 'demo'
              ? applyReplayExecReview(
                  scenarioRef.current,
                  cur.week as 12 | 24,
                  employeesRef.current,
                  marketRegimeRef.current
                )
              : null;
          const { updatedEmployees, report } =
            replayResult ??
            runExecReview(
              employeesRef.current,
              cur.week as 12 | 24,
              scenarioRef.current,
              marketRegimeRef.current
            );

          setEmployees(updatedEmployees);
          employeesRef.current = updatedEmployees;

          // Enqueue 3-4w backfills & 5w knowledge-loss penalty for any high-output review exits!
          for (const outItem of report.outcomes) {
            if (outItem.verdict === 'quit' || outItem.verdict === 'fired') {
              const departedEmp = updatedEmployees.find((e) => e.id === outItem.employeeId);
              if (departedEmp) {
                pendingBackfillsRef.current.push({
                  id: `bf-rev-${departedEmp.id}-w${cur.week}`,
                  departedEmployeeId: departedEmp.id,
                  departedName: departedEmp.name,
                  department: departedEmp.department,
                  openSpotId: departedEmp.homeSpotId || departedEmp.id,
                  departWeek: cur.week,
                  readyWeek:
                    cur.week + (marketRegimeRef.current === 'hiring_freeze' ? 6 : 3 + (cur.week % 2)),
                });
                if (outItem.output >= 85) {
                  setMetrics((prev) => {
                    const next: CompanyMetrics = {
                      ...prev,
                      knowledgeLossWeeks: Math.min(8, (prev.knowledgeLossWeeks ?? 0) + 5),
                      knowledgeLossSource: departedEmp.name,
                    };
                    metricsRef.current = next;
                    return next;
                  });
                }
              }
            }
          }

          const promoOutcomes = report.outcomes.filter((o) => o.verdict === 'promoted');
          const promoToasts: LifecycleToast[] = promoOutcomes.map((p) => ({
            id: `toast-promo-${cur.week}-${p.employeeId}`,
            kind: 'promotion',
            title: `Promoted: ${p.employeeName}`,
            subtitle: `New title: ${updatedEmployees.find((e) => e.id === p.employeeId)?.role ?? p.role}`,
            employeeId: p.employeeId,
            createdAt: nowMs,
          }));
          if (promoToasts.length > 0) {
            setToasts((prev) => [...promoToasts, ...prev].slice(0, 4));
            const promoNames = promoOutcomes
              .map(
                (p) =>
                  `${p.employeeName} → ${
                    updatedEmployees.find((e) => e.id === p.employeeId)?.role ?? p.role
                  }`
              )
              .join(' & ');
            const promoMsg: SlackMessage = {
              id: `promo-ann-${cur.week}-${nowMs}`,
              week: cur.week,
              channel: '#general',
              senderId: 'e01',
              senderName: 'Marcus Vance',
              senderHandle: '@marcus',
              senderRole: 'CEO & Co-Founder',
              senderDept: 'Leadership',
              targetId: promoOutcomes[0].employeeId,
              action: 'mentor',
              message: `🎉 Huge congrats on Week ${cur.week} promotions: ${promoNames}!`,
              outputDelta: 0,
              visibilityDelta: 0,
              moraleDelta: 0,
              dealDelta: 0,
              timestamp: `W${cur.week} · FRI 5:00 PM`,
              reactions: [
                { emoji: '🎉', count: 12 },
                { emoji: '👏', count: 9 },
              ],
              source: 'system',
            };
            setMessages((prev) => [promoMsg, ...prev].slice(0, 220));
            const peerDm = generateReactiveDmForPublicMessage(
              promoMsg,
              updatedEmployees,
              scenarioRef.current,
              cur,
              `W${cur.week} · FRI 5:04 PM`,
              ambientTickSeqRef.current++
            );
            if (peerDm) {
              setDirectMessages((prev) => [peerDm, ...prev].slice(0, 140));
              setUnreadDmCount((u) => u + 1);
            }
          }

          setLastReview(report);
          setActiveReview(report);
          setIsPlaying(false);
          isPlayingRef.current = false;

          if (cur.week === 12) {
            clockRef.current = { week: 13, dayIndex: 0, hour: 8.5 };
            lastAmbientAbsMinRef.current = getAbsMinutes(clockRef.current);
            setSimClock({ ...clockRef.current });
            loadWeekTurns(13);
          } else {
            clockRef.current = { week: 24, dayIndex: 6, hour: 23.5 };
            setSimClock({ ...clockRef.current });
          }
          return;
        }

        nextDay = 0;
        nextWeek += 1;
        if (nextWeek > TOTAL_WEEKS) {
          setIsPlaying(false);
          isPlayingRef.current = false;
          return;
        }

        // Weekly Brooks's Law onboarding ramp & switchingCost update + knowledgeLossWeeks decay
        const rampedEmps = employeesRef.current.map((emp) => {
          const nextSc = computeSwitchingCost(emp, nextWeek);
          if ((emp.onboardRampWeeksLeft ?? 0) > 0 && emp.targetOutput != null) {
            const left = Math.max(0, (emp.onboardRampWeeksLeft ?? 1) - 1);
            const stepUp = Math.ceil((emp.targetOutput - emp.output) / (left + 1));
            return {
              ...emp,
              switchingCost: nextSc,
              onboardRampWeeksLeft: left,
              output: left === 0 ? emp.targetOutput : Math.min(emp.targetOutput, emp.output + stepUp),
            };
          }
          return { ...emp, switchingCost: nextSc };
        });
        employeesRef.current = rampedEmps;
        setEmployees(rampedEmps);

        if ((metricsRef.current.knowledgeLossWeeks ?? 0) > 0) {
          const nextMetrics: CompanyMetrics = {
            ...metricsRef.current,
            knowledgeLossWeeks: Math.max(0, (metricsRef.current.knowledgeLossWeeks ?? 0) - 1),
          };
          metricsRef.current = nextMetrics;
          setMetrics(nextMetrics);
        }

        loadWeekTurns(nextWeek);
      }

      const updatedClock: SimClock = {
        week: nextWeek,
        dayIndex: nextDay,
        hour: nextHour,
      };
      clockRef.current = updatedClock;

      const absDayNow = getAbsDay(updatedClock);
      if (absDayNow !== lastTrackedAbsDayRef.current) {
        lastTrackedAbsDayRef.current = absDayNow;
        setDailyMsgCount(0);
        setDailyWork(createEmptyWorkCounters());
      }

      // 1. Fire scheduled Frontier Replay / Live API turns, DMs, Repo events, CRM highlights, & Lifecycle events!
      const weekHourNow = updatedClock.dayIndex * 24 + updatedClock.hour;

      while (pendingTurnsRef.current.length > 0) {
        const nextTurn = pendingTurnsRef.current[0];
        const due = (nextTurn.preferred_day ?? 0) * 24 + (nextTurn.preferred_hour ?? 9.5);
        if (weekHourNow >= due) {
          pendingTurnsRef.current.shift();
          applySingleTurn(nextTurn, updatedClock);
        } else break;
      }

      while (pendingReplayDmsRef.current.length > 0) {
        const nextDm = pendingReplayDmsRef.current[0];
        const due = (nextDm.preferred_day ?? 0) * 24 + (nextDm.preferred_hour ?? 10.0);
        if (weekHourNow >= due) {
          pendingReplayDmsRef.current.shift();
          applyReplayDm(nextDm, updatedClock);
        } else break;
      }

      while (pendingReplayRepoRef.current.length > 0) {
        const nextRe = pendingReplayRepoRef.current[0];
        const due = (nextRe.preferred_day ?? 0) * 24 + (nextRe.preferred_hour ?? 10.5);
        if (weekHourNow >= due) {
          pendingReplayRepoRef.current.shift();
          applyReplayRepoEvent(nextRe, updatedClock);
        } else break;
      }

      while (pendingReplayCrmRef.current.length > 0) {
        const nextCrm = pendingReplayCrmRef.current[0];
        const due = (nextCrm.preferred_day ?? 0) * 24 + (nextCrm.preferred_hour ?? 11.5);
        if (weekHourNow >= due) {
          pendingReplayCrmRef.current.shift();
          applyReplayCrmHighlight(nextCrm, updatedClock);
        } else break;
      }

      while (pendingReplayLifecycleRef.current.length > 0) {
        const nextLc = pendingReplayLifecycleRef.current[0];
        const due = (nextLc.preferred_day ?? 2) * 24 + (nextLc.preferred_hour ?? 13.5);
        if (weekHourNow >= due) {
          pendingReplayLifecycleRef.current.shift();
          applyReplayLifecycleEvent(nextLc, updatedClock);
        } else break;
      }

      // 2. Fire procedural Ambient Office Heartbeat (100-250+ msgs/day high-frequency office bustle)
      const absMinNow = getAbsMinutes(updatedClock);
      const simMinDelta = absMinNow - lastAmbientAbsMinRef.current;
      const minSimStep = speedRef.current >= 20 ? 12 : 3.8;
      const minRealMs = speedRef.current >= 20 ? 260 : 320;

      if (simMinDelta >= minSimStep && nowMs - lastAmbientRealMsRef.current >= minRealMs) {
        lastAmbientAbsMinRef.current = absMinNow;
        lastAmbientRealMsRef.current = nowMs;
        ambientTickSeqRef.current += 1;

        const ts = `W${updatedClock.week} · ${formatSimTimestamp(updatedClock)}`;
        const out = stepAmbientOfficeWorld({
          clock: updatedClock,
          timestamp: ts,
          scenarioId: scenarioRef.current,
          marketRegime: marketRegimeRef.current,
          employees: employeesRef.current,
          deals: dealsRef.current,
          repo: repoRef.current,
          metrics: metricsRef.current,
          recentPublicMsgs: messagesRef.current,
          recentDms: dmsRef.current,
          tickSeq: ambientTickSeqRef.current,
          simMinutesElapsed: simMinDelta,
          hiredCount: hiredCountRef.current,
          midRunQuitCount: midRunQuitCountRef.current,
          arrMilestonesHit: arrMilestonesHitRef.current,
          pendingBackfills: pendingBackfillsRef.current,
          leaveTriggered: leaveTriggeredRef.current,
          outbreakTriggeredWeek: outbreakTriggeredWeekRef.current,
        });

        hiredCountRef.current += out.hiredDelta;
        midRunQuitCountRef.current += out.midRunQuitDelta;
        pendingBackfillsRef.current = out.pendingBackfills;
        leaveTriggeredRef.current = out.leaveTriggered;
        outbreakTriggeredWeekRef.current = out.outbreakTriggeredWeek;

        employeesRef.current = out.employees;
        dealsRef.current = out.deals;
        repoRef.current = out.repo;
        metricsRef.current = out.metrics;

        setEmployees(out.employees);
        setDeals(out.deals);
        setRepo(out.repo);
        setMetrics(out.metrics);

        if (out.newPublicMessages.length > 0) {
          const speedScaleCount =
            speedRef.current >= 60 ? 4 : speedRef.current >= 20 ? 2 : 1;
          setMessages((prev) => [...out.newPublicMessages, ...prev].slice(0, 220));
          setDailyMsgCount((c) => c + out.newPublicMessages.length * speedScaleCount);
        }
        if (out.newDirectMessages.length > 0) {
          setDirectMessages((prev) => [...out.newDirectMessages, ...prev].slice(0, 140));
          setUnreadDmCount((u) => u + out.newDirectMessages.length);
        }
        if (out.newDeliverables.length > 0) {
          setDeliverables((prev) => [...out.newDeliverables, ...prev].slice(0, 100));
        }
        if (Object.keys(out.workDelta).length > 0) {
          bumpWorkCounters(out.workDelta);
        }
        if (out.newArcs.length > 0) {
          setArcs((prev) => [
            ...prev.filter((a) => nowMs - a.createdAt < a.durationMs + 400).slice(-24),
            ...out.newArcs,
          ]);
        }
        if (out.newToasts.length > 0) {
          setToasts((prev) => [...out.newToasts, ...prev].slice(0, 4));
        }
      }

      if (nowMs - lastReactSyncMs >= 80) {
        lastReactSyncMs = nowMs;
        setSimClock({ ...updatedClock });
      }

      rafId = requestAnimationFrame(stepClock);
    };

    rafId = requestAnimationFrame(stepClock);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    activeReview,
    applySingleTurn,
    applyReplayDm,
    applyReplayRepoEvent,
    applyReplayCrmHighlight,
    applyReplayLifecycleEvent,
    bumpWorkCounters,
    loadWeekTurns,
  ]);

  const activeEmployees = employees.filter(
    (e) => e.status === 'active' || e.status === 'promoted'
  );
  const avgMorale =
    activeEmployees.length > 0
      ? activeEmployees.reduce((sum, e) => sum + e.morale, 0) / activeEmployees.length
      : 0;

  const isPortraitMobile = viewport.w < 768 && viewport.h > viewport.w;
  const isLandscapeMobile =
    viewport.w < 1024 && viewport.h <= 560 && viewport.w >= viewport.h;
  const isCompactPanel = isPortraitMobile || isLandscapeMobile || viewport.h < 620;
  const isFinished =
    simClock.week >= TOTAL_WEEKS && reviewedWeeksRef.current.has(24);

  const handleToggleFullscreenLandscape = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        const orient = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (orient && typeof orient.lock === 'function') {
          await orient.lock('landscape').catch(() => {});
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#090b10] text-slate-100">
      {isPortraitMobile && !portraitDismissed && (
        <RotateOverlay onDismiss={() => setPortraitDismissed(true)} />
      )}

      {/* Responsive Header with Live Day + Time Clock & 1x / 5x / 20x / 60x Controls */}
      <header
        className={`shrink-0 border-b border-slate-800/90 bg-[#0b0e16] safe-x ${
          isPortraitMobile
            ? 'flex flex-col gap-1.5 py-1.5'
            : isLandscapeMobile
            ? 'flex h-10 items-center justify-between gap-2'
            : 'flex h-12 items-center justify-between gap-2.5 px-3.5'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 ${
            isPortraitMobile ? 'w-full' : 'shrink-0'
          }`}
        >
          <div className="flex shrink-0 items-center gap-2">
            <div
              className={`flex items-center justify-center rounded-lg bg-sky-500/15 ring-1 ring-sky-400/40 ${
                isLandscapeMobile ? 'h-6 w-6' : 'h-7 w-7'
              }`}
            >
              <Sparkles
                className={
                  isLandscapeMobile
                    ? 'h-3.5 w-3.5 text-sky-400'
                    : 'h-4 w-4 text-sky-400'
                }
              />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`font-bold tracking-tight text-white ${
                  isLandscapeMobile ? 'text-xs' : 'text-sm'
                }`}
              >
                STARTUP SIM
              </span>
              <div className="flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0f1522] px-2 py-0.5 font-mono text-[10.5px] font-bold text-sky-200">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isPlaying ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <Clock className="hidden h-3 w-3 text-sky-400 sm:inline" />
                <span>{formatTopHudClock(simClock)}</span>
              </div>
            </div>
          </div>

          {isPortraitMobile && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                onClick={() => {
                  if (isFinished) resetSimulation(scenarioId);
                  else setIsPlaying((p) => !p);
                }}
                className="flex items-center gap-1 rounded-md bg-sky-500 px-2 py-1 text-[11px] font-semibold text-slate-950"
              >
                {isPlaying ? (
                  <Pause className="h-3 w-3 fill-current" />
                ) : (
                  <Play className="h-3 w-3 fill-current" />
                )}
              </button>
              <button
                onClick={() =>
                  setSpeed((s) => {
                    const idx = SPEED_OPTIONS.indexOf(s);
                    return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
                  })
                }
                className="rounded-md border border-slate-700 bg-slate-800 px-1.5 py-1 font-mono text-[10px] font-bold text-sky-300"
              >
                {speed}x
              </button>
              <button
                onClick={() => resetSimulation(scenarioId)}
                className="rounded-md border border-slate-800 bg-slate-900 p-1 text-slate-400"
                title="Reset simulation"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleToggleFullscreenLandscape}
                className="rounded-md border border-slate-800 bg-slate-900 p-1 text-sky-400"
                title="Enter Landscape Fullscreen"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 6 Compact Scenario Pills + Clickable Macro Labor-Market Regime Toggle */}
        <div
          className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar ${
            isPortraitMobile ? 'w-full' : 'min-w-0 max-w-full'
          }`}
        >
          <div
            className={`flex items-center gap-0.5 rounded-lg border border-slate-800/90 bg-[#080a10] p-0.5 ${
              isPortraitMobile ? 'shrink-0' : 'min-w-0'
            }`}
          >
            {(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => {
              const sc = SCENARIOS[id];
              const active = scenarioId === id;
              return (
                <button
                  key={id}
                  onClick={() => resetSimulation(id)}
                  title={sc.description}
                  className={`shrink-0 whitespace-nowrap rounded-md font-medium transition ${
                    isLandscapeMobile || isPortraitMobile
                      ? 'px-1.5 py-0.5 text-[10px]'
                      : 'px-2 py-1 text-[10.5px] 2xl:px-2.5 2xl:text-[11px]'
                  } ${
                    active
                      ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-600/80'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  <span
                    className="mr-1 inline-block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: sc.accentColor }}
                  />
                  {sc.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => {
              const nextRegime: MarketRegime =
                marketRegime === 'hot_market' ? 'hiring_freeze' : 'hot_market';
              resetSimulation(scenarioId, undefined, nextRegime);
            }}
            title={
              marketRegime === 'hot_market'
                ? 'HOT MARKET: Active recruiting — low morale turns into voluntary quits (Brain Drain). Click to switch to HIRING FREEZE.'
                : 'HIRING FREEZE: Scarce outside offers — low morale flips from Brain Drain into Trapped Quiet-Quitting! Click to switch to HOT MARKET.'
            }
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 font-mono text-[10px] font-bold tracking-tight transition ${
              marketRegime === 'hot_market'
                ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
            }`}
          >
            {marketRegime === 'hot_market' ? (
              <>
                <Flame className="h-3 w-3 text-amber-400" />
                <span>HOT MARKET</span>
              </>
            ) : (
              <>
                <Snowflake className="h-3 w-3 text-cyan-300" />
                <span>HIRING FREEZE</span>
              </>
            )}
          </button>
        </div>

        {/* Desktop & Landscape Playback Controls (Pause + 1x / 5x / 20x / 60x) */}
        {!isPortraitMobile && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => setShowScorecard(true)}
              className="flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
              title="Open De-Biased Monte Carlo & Sim-vs.-Real-World Scorecard"
            >
              <FlaskConical className="h-3 w-3" />
              <span className="hidden xl:inline">Scorecard</span>
            </button>

            {lastReview && (
              <button
                onClick={() => setActiveReview(lastReview)}
                className="flex items-center gap-1 rounded-md border border-pink-500/30 bg-pink-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-pink-300 hover:bg-pink-500/20"
              >
                <FileCheck2 className="h-3 w-3" />
                W{lastReview.week}
              </button>
            )}

            <button
              onClick={() => {
                if (isFinished) {
                  resetSimulation(scenarioId);
                } else {
                  setIsPlaying((p) => !p);
                }
              }}
              className="flex items-center gap-1 rounded-md bg-sky-500 px-2 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3 w-3 fill-current" />
                  <span className="hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" />
                  <span className="hidden sm:inline">
                    {isFinished ? 'Replay' : 'Play'}
                  </span>
                </>
              )}
            </button>

            <div
              className="flex items-center rounded-md border border-slate-700/80 bg-[#080a10] p-0.5 font-mono text-[10px]"
              title="Simulation speed (1x = ~12 min per 9AM–6PM workday)"
            >
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    setSpeed(opt);
                    if (!isPlaying && !isFinished) setIsPlaying(true);
                  }}
                  className={`rounded px-1.5 py-0.5 font-bold transition ${
                    speed === opt
                      ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt}x
                </button>
              ))}
            </div>

            <button
              onClick={() => resetSimulation(scenarioId)}
              className="rounded-md border border-slate-800 bg-slate-900 p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:p-1.5"
              title="Reset simulation"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            {isLandscapeMobile && (
              <button
                onClick={handleToggleFullscreenLandscape}
                className="rounded-md border border-slate-800 bg-slate-900 p-1 text-sky-400 hover:bg-slate-800"
                title="Toggle Fullscreen"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </header>

      {/* Main 16:9 Split */}
      <main
        className={`relative flex min-h-0 flex-1 overflow-hidden ${
          isPortraitMobile ? 'flex-col' : 'flex-row'
        }`}
      >
        <section
          className={`relative shrink-0 ${
            isPortraitMobile
              ? 'h-[43dvh] min-h-[215px] w-full'
              : isLandscapeMobile
              ? 'h-full w-[60%]'
              : 'h-full w-[64%]'
          }`}
        >
          <OrgCanvas
            employees={employees}
            arcs={arcs}
            directMessages={directMessages}
            deals={deals}
            repo={repo}
            toasts={toasts}
            selectedId={selectedId}
            onSelectEmployee={setSelectedId}
            simClock={simClock}
            scenarioId={scenarioId}
            isPlaying={isPlaying && !activeReview}
            speed={speed}
            scenarioLabel={SCENARIOS[scenarioId].label}
            activeCatalyst={getCatalystForWeek(scenarioId, simClock.week)}
          />
        </section>

        <section
          className={
            isPortraitMobile
              ? 'min-h-0 w-full flex-1'
              : isLandscapeMobile
              ? 'h-full w-[40%]'
              : 'h-full w-[36%]'
          }
        >
          <RightPanel
            week={simClock.week}
            metrics={metrics}
            avgMorale={avgMorale}
            employees={employees}
            activeCount={activeEmployees.length}
            totalCount={employees.length}
            messages={messages}
            dailyMsgCount={dailyMsgCount}
            directMessages={directMessages}
            unreadDmCount={unreadDmCount}
            onMarkDmsRead={() => setUnreadDmCount(0)}
            deals={deals}
            repo={repo}
            deliverables={deliverables}
            dailyWork={dailyWork}
            totalWork={totalWork}
            cost={cost}
            hasLiveKey={hasLiveKey}
            onToggleMode={() =>
              resetSimulation(scenarioId, simMode === 'demo' ? 'live' : 'demo')
            }
            onSelectEmployee={setSelectedId}
            compactMode={isCompactPanel}
          />
        </section>

        {activeReview && (
          <ReviewOverlay
            report={activeReview}
            onDismiss={() => {
              const wasWeek12 = activeReview.week === 12;
              setActiveReview(null);
              if (wasWeek12) {
                setIsPlaying(true);
              }
            }}
            onRestart={() => resetSimulation(scenarioId)}
          />
        )}

        {showScorecard && (
          <BenchmarkScorecardModal
            activeScenario={scenarioId}
            onSelectScenario={(nextId) => resetSimulation(nextId)}
            onClose={() => setShowScorecard(false)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
