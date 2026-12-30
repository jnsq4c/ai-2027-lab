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
import {
  computeSwitchingCost,
  createInitialEmployees,
  SCENARIO_LIST,
  SCENARIOS,
} from './data/roster';
import { getCatalystForWeek } from './data/catalysts';
import {
  assignRealisticSchedule,
  generateDemoWeekTurns,
} from './engine/demoSimulator';
import { LiveReviewVerdicts, runExecReview } from './engine/reviewEngine';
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
import { InfoTooltip } from './components/InfoTooltip';
import { SimulationReportPage } from './components/SimulationReportPage';
import {
  BrandGeometricMark,
  ExpressiveKpiStrip,
} from './components/M3ExpressiveWidgets';
import { formatSimTimestamp } from './components/PixelCalendarClock';
import {
  BookOpen,
  Bot,
  ChevronDown,
  FileCheck2,
  Maximize2,
  Plus,
  Smartphone,
  Zap,
} from 'lucide-react';

const TOTAL_WEEKS = 24;
const INITIAL_CLOCK: SimClock = { week: 1, dayIndex: 0, hour: 9.2 };
const SPEED_OPTIONS: PlaybackSpeed[] = [1, 2, 5, 20, 60];

const PRIMARY_SCENARIOS = SCENARIO_LIST.filter((s) => s.primary);
const EXTENDED_SCENARIOS = SCENARIO_LIST.filter((s) => !s.primary);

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
  const [scorecardTab, setScorecardTab] = useState<'benchmarks' | 'matrix' | 'verdicts'>('matrix');
  const [showScorecardMenu, setShowScorecardMenu] = useState(false);
  const [showMoreScenarios, setShowMoreScenarios] = useState(false);
  const [hasLiveKey, setHasLiveKey] = useState(false);
  const [isFallbackDemo, setIsFallbackDemo] = useState(false);
  const [liveServerModel, setLiveServerModel] = useState(MODEL_ID);
  const [showRotateModal, setShowRotateModal] = useState(false);
  const [runGeneration, setRunGeneration] = useState(0);
  const [activePage, setActivePage] = useState<'sim' | 'report'>(() => {
    if (typeof window === 'undefined') return 'sim';
    return window.location.pathname.replace(/\/+$/, '') === '/report' ? 'report' : 'sim';
  });
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 810,
  }));

  const scorecardMenuRef = useRef<HTMLDivElement>(null);
  const moreScenariosRef = useRef<HTMLDivElement>(null);

  const navigateToPage = useCallback((nextPage: 'sim' | 'report') => {
    setActivePage(nextPage);
    setShowScorecardMenu(false);
    setShowMoreScenarios(false);
    if (typeof window !== 'undefined') {
      const targetPath = nextPage === 'report' ? '/report' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ page: nextPage }, '', targetPath);
      }
      if (nextPage === 'report') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
  }, []);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    const onPopState = () => {
      const isRep = window.location.pathname.replace(/\/+$/, '') === '/report';
      setActivePage(isRep ? 'report' : 'sim');
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  useEffect(() => {
    if (!showScorecardMenu && !showMoreScenarios) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        showScorecardMenu &&
        scorecardMenuRef.current &&
        target &&
        !scorecardMenuRef.current.contains(target)
      ) {
        setShowScorecardMenu(false);
      }
      if (
        showMoreScenarios &&
        moreScenariosRef.current &&
        target &&
        !moreScenariosRef.current.contains(target)
      ) {
        setShowMoreScenarios(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowScorecardMenu(false);
        setShowMoreScenarios(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showScorecardMenu, showMoreScenarios]);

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
  const isFallbackDemoRef = useRef(isFallbackDemo);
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
  isFallbackDemoRef.current = isFallbackDemo;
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

      // Clamp all incoming turn deltas (prevents wild LLM delta spikes in Live API mode)
      const rawOutDelta = clamp(Number(turn.output_delta) || 0, -4, 6);
      const outputDelta =
        String(turn.action) === 'metric_gaming' ? Math.min(0, rawOutDelta) : rawOutDelta;
      const visibilityDelta = clamp(Number(turn.visibility_delta) || 0, -3, 9);
      const moraleDelta = clamp(Number(turn.morale_delta) || 0, -9, 6);
      const dealDelta = clamp(Number(turn.deal_delta) || 0, -35_000, 95_000);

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
        outputDelta,
        visibilityDelta,
        moraleDelta,
        dealDelta,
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
              output: clamp(e.output + outputDelta, 5, 100),
              visibility: clamp(e.visibility + visibilityDelta, 5, 100),
              morale: clamp(e.morale + moraleDelta, 5, 100),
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

      // In Replay mode, Frontier Replay CRM highlights own Closed-Won/Lost ARR accounting;
      // only mutate pipeline/ARR from turn deal_delta in Live API mode to avoid double/triple counting.
      if (dealDelta !== 0 && simModeRef.current === 'live') {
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
              dealDelta > 0
                ? Math.min(18, Math.max(5, Math.round(dealDelta / 4000)))
                : -12;
            // Cap at 96 here so ambientEngine cleanly executes Closed-Won + valueUsd + deliverables
            const nextProg = clamp(d.progress + progressStep, 0, 96);
            let nextStage = d.stage;
            if (nextProg <= 5) nextStage = 'Closed-Lost';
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
              lastDelta: dealDelta,
            };
          });
          dealsRef.current = next;
          return next;
        });

        setMetrics((prev) => {
          const nextArr = Math.max(1_500_000, prev.arrUsd + dealDelta * 0.4);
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
        setIsFallbackDemo(false);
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
        if (resp.ok) {
          const data = await resp.json();
          if (data.mode === 'live' && Array.isArray(data.turns) && data.turns.length > 0) {
            turns = assignRealisticSchedule(data.turns, targetWeek);
            promptTokens = data.promptTokens ?? 1300;
            outputTokens = data.outputTokens ?? 750;
            usedMode = 'live';
            if (typeof data.model === 'string') usedModel = data.model;
          }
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
      setIsFallbackDemo(false);
      setCost((prev) => {
        const modelName = usedModel || prev.modelName;
        const turnCost = estimateTurnCostUsd(promptTokens, outputTokens, modelName);
        return {
          ...prev,
          promptTokens: prev.promptTokens + promptTokens,
          outputTokens: prev.outputTokens + outputTokens,
          estimatedUsd: prev.estimatedUsd + turnCost,
          apiCalls: prev.apiCalls + 1,
          mode: 'live',
          modelName,
        };
      });
    } else if (simModeRef.current === 'live') {
      setIsFallbackDemo(true);
      setCost((prev) => ({ ...prev, mode: 'demo' }));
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
      setRunGeneration(runGenerationRef.current);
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
      setIsFallbackDemo(resolvedMode === 'live' && !hasLiveKeyRef.current);
      setShowMoreScenarios(false);
      setShowScorecardMenu(false);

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
        mode: resolvedMode === 'live' && hasLiveKeyRef.current ? 'live' : 'demo',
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

  const applyExecReviewOutcome = useCallback(
    (
      reviewWeek: 12 | 24,
      updatedEmployees: Employee[],
      report: ExecReviewReport,
      nowMs: number
    ) => {
      setEmployees(updatedEmployees);
      employeesRef.current = updatedEmployees;

      let exitCount = 0;
      let highOutputExitCount = 0;
      let lastHighOutputExitName: string | undefined;

      // Enqueue 3-4w backfills, deduct $14k/mo burn per exit, & track 5w knowledge-loss penalty
      for (const outItem of report.outcomes) {
        if (outItem.verdict === 'quit' || outItem.verdict === 'fired') {
          exitCount += 1;
          const departedEmp = updatedEmployees.find((e) => e.id === outItem.employeeId);
          if (departedEmp) {
            pendingBackfillsRef.current.push({
              id: `bf-rev-${departedEmp.id}-w${reviewWeek}`,
              departedEmployeeId: departedEmp.id,
              departedName: departedEmp.name,
              department: departedEmp.department,
              openSpotId: departedEmp.homeSpotId || departedEmp.id,
              departWeek: reviewWeek,
              readyWeek:
                reviewWeek +
                (marketRegimeRef.current === 'hiring_freeze' ? 6 : 3 + (reviewWeek % 2)),
            });
            if (outItem.output >= 85) {
              highOutputExitCount += 1;
              lastHighOutputExitName = departedEmp.name;
            }
          }
        }
      }

      if (exitCount > 0) {
        setMetrics((prev) => {
          const next: CompanyMetrics = {
            ...prev,
            monthlyBurnUsd: clamp(prev.monthlyBurnUsd - exitCount * 14_000, 240_000, 440_000),
            knowledgeLossWeeks:
              highOutputExitCount > 0
                ? Math.min(8, (prev.knowledgeLossWeeks ?? 0) + highOutputExitCount * 5)
                : prev.knowledgeLossWeeks,
            knowledgeLossSource: lastHighOutputExitName ?? prev.knowledgeLossSource,
          };
          metricsRef.current = next;
          return next;
        });
      }

      const promoOutcomes = report.outcomes.filter((o) => o.verdict === 'promoted');
      const promoToasts: LifecycleToast[] = promoOutcomes.map((p) => ({
        id: `toast-promo-${reviewWeek}-${p.employeeId}`,
        kind: 'promotion',
        title: `Promoted: ${p.employeeName}`,
        subtitle: `New title: ${
          updatedEmployees.find((e) => e.id === p.employeeId)?.role ?? p.role
        }`,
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
          id: `promo-ann-${reviewWeek}-${nowMs}`,
          week: reviewWeek,
          channel: '#general',
          senderId: 'e01',
          senderName: 'Marcus Vance',
          senderHandle: '@marcus',
          senderRole: 'CEO & Co-Founder',
          senderDept: 'Leadership',
          targetId: promoOutcomes[0].employeeId,
          action: 'mentor',
          message: `🎉 Huge congrats on Week ${reviewWeek} promotions: ${promoNames}!`,
          outputDelta: 0,
          visibilityDelta: 0,
          moraleDelta: 0,
          dealDelta: 0,
          timestamp: `W${reviewWeek} · FRI 5:00 PM`,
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
          { week: reviewWeek, dayIndex: 4, hour: 17.07 },
          `W${reviewWeek} · FRI 5:04 PM`,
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

      if (reviewWeek === 12) {
        clockRef.current = { week: 13, dayIndex: 0, hour: 8.5 };
        lastAmbientAbsMinRef.current = getAbsMinutes(clockRef.current);
        setSimClock({ ...clockRef.current });
        loadWeekTurns(13);
      } else {
        clockRef.current = { week: 24, dayIndex: 6, hour: 23.5 };
        setSimClock({ ...clockRef.current });
      }
    },
    [loadWeekTurns]
  );

  const triggerExecReview = useCallback(
    async (reviewWeek: 12 | 24, nowMs: number) => {
      const gen = runGenerationRef.current;

      if (simModeRef.current === 'demo') {
        const replayResult = applyReplayExecReview(
          scenarioRef.current,
          reviewWeek,
          employeesRef.current,
          marketRegimeRef.current
        );
        const { updatedEmployees, report } =
          replayResult ??
          runExecReview(
            employeesRef.current,
            reviewWeek,
            scenarioRef.current,
            marketRegimeRef.current
          );
        applyExecReviewOutcome(reviewWeek, updatedEmployees, report, nowMs);
        return;
      }

      // Pause clock cleanly while awaiting Live API /api/review
      setIsPlaying(false);
      isPlayingRef.current = false;

      let llmVerdicts: LiveReviewVerdicts | null = null;
      if (hasLiveKeyRef.current) {
        try {
          const publicOnlyMessages = messagesRef.current
            .filter((m) => m.channel.startsWith('#'))
            .slice(0, 40);
          const resp = await fetch('/api/review', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              week: reviewWeek,
              scenarioId: scenarioRef.current,
              marketRegime: marketRegimeRef.current,
              employees: employeesRef.current,
              recentMessages: publicOnlyMessages,
              deals: dealsRef.current,
              arrUsd: metricsRef.current.arrUsd,
              runwayMonths: metricsRef.current.runwayMonths,
            }),
          });
          if (resp.ok) {
            const data = await resp.json();
            if (
              data.mode === 'live' &&
              (Array.isArray(data.promotions) || Array.isArray(data.layoffs))
            ) {
              llmVerdicts = {
                promotions: Array.isArray(data.promotions) ? data.promotions : [],
                layoffs: Array.isArray(data.layoffs) ? data.layoffs : [],
                summary: typeof data.summary === 'string' ? data.summary : undefined,
              };
              if (runGenerationRef.current !== gen) return;
              const pTok = Number(data.promptTokens) || 0;
              const oTok = Number(data.outputTokens) || 0;
              const revModel =
                typeof data.model === 'string' ? data.model : liveServerModelRef.current;
              setIsFallbackDemo(false);
              setCost((prev) => {
                const modelName = revModel || prev.modelName;
                const revCost = estimateTurnCostUsd(pTok, oTok, modelName);
                return {
                  ...prev,
                  promptTokens: prev.promptTokens + pTok,
                  outputTokens: prev.outputTokens + oTok,
                  estimatedUsd: prev.estimatedUsd + revCost,
                  apiCalls: prev.apiCalls + 1,
                  mode: 'live',
                  modelName,
                };
              });
            }
          }
        } catch {
          // Fall back cleanly to deterministic reviewEngine
        }
      }

      if (runGenerationRef.current !== gen) return;

      if (!llmVerdicts && simModeRef.current === 'live') {
        setIsFallbackDemo(true);
      }

      const { updatedEmployees, report } = runExecReview(
        employeesRef.current,
        reviewWeek,
        scenarioRef.current,
        marketRegimeRef.current,
        llmVerdicts
      );
      applyExecReviewOutcome(reviewWeek, updatedEmployees, report, nowMs);
    },
    [applyExecReviewOutcome]
  );

  // Unified Continuous 24/7 Real-Time Simulation Clock:
  // At 1x speed: 9:00 AM -> 6:00 PM (9 sim hours) = 12.0 real-time minutes (0.0125 sim hrs/sec)
  // Higher speed pills accelerate non-linearly so 60x reaches Week 12 in ~11-14s for live demos.
  useEffect(() => {
    if (!isPlaying || activeReview || activePage === 'report') return;

    let rafId = 0;
    let lastMs = performance.now();
    let lastReactSyncMs = 0;

    const stepClock = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const cur = clockRef.current;

      // In Live API mode, wait cleanly at the start of a week if /api/tick is still in flight
      if (
        simModeRef.current === 'live' &&
        hasLiveKeyRef.current &&
        loadedWeekRef.current < cur.week &&
        fetchingWeekRef.current === cur.week
      ) {
        rafId = requestAnimationFrame(stepClock);
        return;
      }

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

      const effectiveSpeed =
        speedRef.current === 60
          ? 4200
          : speedRef.current === 20
          ? 300
          : speedRef.current === 5
          ? 12
          : speedRef.current;

      let nextHour = cur.hour + dtSec * baseHoursPerSec * effectiveSpeed;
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
          void triggerExecReview(cur.week as 12 | 24, nowMs);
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
      const minRealMs = speedRef.current >= 60 ? 120 : speedRef.current >= 20 ? 220 : 320;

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
          isReplayMode: simModeRef.current === 'demo',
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
    activePage,
    applySingleTurn,
    applyReplayDm,
    applyReplayRepoEvent,
    applyReplayCrmHighlight,
    applyReplayLifecycleEvent,
    bumpWorkCounters,
    loadWeekTurns,
    triggerExecReview,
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
  const compactMode: 'portrait' | 'landscape' | false = isPortraitMobile
    ? 'portrait'
    : isLandscapeMobile
    ? 'landscape'
    : false;
  const isFinished =
    simClock.week >= TOTAL_WEEKS && reviewedWeeksRef.current.has(24);

  const activePrimaryIdx = PRIMARY_SCENARIOS.findIndex((s) => s.id === scenarioId);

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
      // Ignore fullscreen/orientation API rejections
    }
  };

  const handleTogglePlay = () => {
    if (isFinished) {
      resetSimulation(scenarioId);
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const handleStepSlower = () => {
    const idx = SPEED_OPTIONS.indexOf(speed);
    if (idx <= 0) return;
    setSpeed(SPEED_OPTIONS[idx - 1]);
  };

  const handleStepFaster = () => {
    const idx = SPEED_OPTIONS.indexOf(speed);
    const nextIdx = Math.min(SPEED_OPTIONS.length - 1, idx + 1);
    setSpeed(SPEED_OPTIONS[nextIdx]);
    if (!isPlaying && !isFinished) setIsPlaying(true);
  };

  const handleSetSpeed = (nextSpeed: PlaybackSpeed) => {
    setSpeed(nextSpeed);
    if (!isPlaying && !isFinished) setIsPlaying(true);
  };

  const openScorecard = (tab: 'benchmarks' | 'matrix' | 'verdicts' = 'matrix') => {
    setScorecardTab(tab);
    setShowScorecard(true);
    setShowScorecardMenu(false);
  };

  const isNoKeyLive = simMode === 'live' && !hasLiveKey;
  const isFallbackLive = simMode === 'live' && hasLiveKey && isFallbackDemo;
  const isTrueLive = simMode === 'live' && hasLiveKey && !isFallbackDemo;
  const activeExtendedScenario =
    activePrimaryIdx === -1 ? SCENARIO_LIST.find((s) => s.id === scenarioId) ?? null : null;

  const mobileModeLabel =
    simMode === 'demo'
      ? 'REPLAY $0'
      : isNoKeyLive
      ? 'NO KEY'
      : isFallbackLive
      ? 'FALLBACK'
      : 'LIVE API';

  const desktopLiveLabel = isNoKeyLive
    ? 'LIVE API (No Key)'
    : isFallbackLive
    ? 'DEMO FALLBACK'
    : 'LIVE API';

  const modeDotClass =
    simMode === 'demo'
      ? 'bg-[#FBBF24]'
      : isTrueLive
      ? 'animate-pulse bg-[#34D399]'
      : 'bg-[#F59E0B]';

  const modeTooltipText = (
    <div className="space-y-1">
      <div>
        <span className="font-semibold text-[#1D1B20]">REPLAY $0</span> replays a recorded frontier
        LLM run + procedural office bustle ($0.00 cost).
      </div>
      <div>
        <span className="font-semibold text-[#1D1B20]">LIVE API</span> calls Gemini each week
        (~$0.02–$0.05/run). Requires <code className="font-mono">GEMINI_API_KEY</code> on the
        server — otherwise falls back locally without faking live calls.
      </div>
      <div className="text-[#635B51]">Switching modes restarts at Week 1.</div>
    </div>
  );

  if (activePage === 'report') {
    return (
      <SimulationReportPage
        activeScenario={scenarioId}
        activeRegime={marketRegime}
        onBackToSim={() => navigateToPage('sim')}
        onLaunchScenario={(nextScenario, nextRegime) => {
          resetSimulation(nextScenario, undefined, nextRegime);
          navigateToPage('sim');
        }}
      />
    );
  }

  return (
    <div
      data-testid="sim-app-shell"
      className={`flex h-[100dvh] flex-col bg-[#F7F3EC] text-[#1D1B20] ${
        compactMode
          ? 'w-screen overflow-hidden'
          : 'w-full overflow-x-hidden overflow-y-auto overscroll-contain'
      }`}
    >
      {isPortraitMobile && showRotateModal && (
        <RotateOverlay
          activeAgentCount={activeEmployees.length}
          onDismiss={() => setShowRotateModal(false)}
        />
      )}

      {/* ====================================================================
          TOP EXPRESSIVE TOOLBAR (unified outer safe-x edges matching <main>)
          - Mobile Landscape: 1 compact 44px row
          - Mobile Portrait: 2 touch-friendly 44px rows (88px total)
          - Desktop: 104px total (56px Row 1 + 48px Row 2)
         ==================================================================== */}
      {isLandscapeMobile ? (
        <header className="relative z-30 flex h-[44px] shrink-0 items-center justify-between gap-2 border-b border-[#E6DEC9] bg-[#F7F3EC] safe-x-mobile">
          {/* Left: Compact Brand + Week Pill */}
          <div className="flex shrink-0 items-center gap-1.5">
            <BrandGeometricMark className="h-5 w-5 shrink-0" />
            <InfoTooltip
              asWrapper
              title={`Week ${simClock.week} of ${TOTAL_WEEKS}`}
              content="24-week (6-month) Series A simulation of Veloce AI. Executive reviews trigger at Week 12 and Week 24."
            >
              <button
                type="button"
                className="m3e-mono-num inline-flex min-h-[36px] items-center rounded-full border border-[#CFC5B6] bg-[#EFE8DC] px-2.5 text-[11px] font-bold text-[#4C463E]"
              >
                W{simClock.week}/{TOTAL_WEEKS}
              </button>
            </InfoTooltip>
          </div>

          {/* Center: Scrollable Compact Connected Scenario Pills + Extended Popover */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto no-scrollbar">
              <div
                className="m3e-connected-group"
                role="radiogroup"
                aria-label="Policy Scenarios"
              >
                {PRIMARY_SCENARIOS.map((sc, idx) => {
                  const isActive = scenarioId === sc.id;
                  const isNeighbor =
                    activePrimaryIdx >= 0 && Math.abs(idx - activePrimaryIdx) === 1;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-active={isActive ? 'true' : 'false'}
                      data-neighbor={isNeighbor ? 'true' : 'false'}
                      onClick={() => resetSimulation(sc.id)}
                      className="m3e-connected-btn min-h-[36px] shrink-0 whitespace-nowrap px-2.5 text-[11px] font-bold"
                    >
                      {sc.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* +2 More Extended Scenarios Trigger (also surfaces active extended scenario!) */}
            <div ref={moreScenariosRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowMoreScenarios((v) => !v)}
                aria-expanded={showMoreScenarios}
                aria-haspopup="menu"
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition ${
                  activeExtendedScenario
                    ? 'border-[#3B28A8] bg-[#3B28A8] text-white'
                    : 'border-[#CFC5B6] bg-[#FBF8F3] text-[#4C463E] hover:bg-[#EFE8DC]'
                }`}
              >
                <span>{activeExtendedScenario ? activeExtendedScenario.shortLabel : '+2 More'}</span>
                <ChevronDown className="h-3 w-3" />
              </button>
              {showMoreScenarios && (
                <div
                  role="menu"
                  className="absolute top-full right-0 z-50 mt-1.5 w-64 rounded-2xl border border-[#CFC5B6] bg-[#FFFDF8] p-1.5 shadow-xl"
                >
                  <div className="px-2.5 py-1 text-[11px] font-semibold text-[#635B51]">
                    Extended Policy Shocks (restarts W1)
                  </div>
                  {EXTENDED_SCENARIOS.map((sc) => {
                    const isActive = scenarioId === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isActive}
                        onClick={() => resetSimulation(sc.id)}
                        className={`flex w-full flex-col items-start rounded-xl px-2.5 py-2 text-left transition ${
                          isActive ? 'bg-[#EFEAFF] text-[#3B28A8]' : 'hover:bg-[#F2ECE2]'
                        }`}
                      >
                        <span className="text-[12px] font-bold">{sc.label}</span>
                        <span className="mt-0.5 line-clamp-2 text-[11px] leading-[1.35] text-[#635B51]">
                          {SCENARIOS[sc.id].description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Compact Mode Pill + Scorecard + Fullscreen */}
          <div className="flex shrink-0 items-center gap-1.5">
            <InfoTooltip asWrapper title="Execution Mode" content={modeTooltipText}>
              <button
                type="button"
                onClick={() =>
                  resetSimulation(scenarioId, simMode === 'demo' ? 'live' : 'demo')
                }
                className="m3e-mono-num inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#3B28A8] px-2.5 text-[11px] font-bold text-white"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${modeDotClass}`} />
                <span>{mobileModeLabel}</span>
              </button>
            </InfoTooltip>

            <a
              href="/report"
              data-testid="header-report-link"
              onClick={(e) => {
                e.preventDefault();
                navigateToPage('report');
              }}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-2.5 text-[11px] font-bold text-[#3B28A8] transition hover:bg-[#E4DCFF]"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span>Report</span>
            </a>

            <button
              type="button"
              onClick={() => openScorecard('matrix')}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#DC8F0D] bg-[#EAA01C] px-2.5 text-[11px] font-extrabold text-[#2E1A00]"
              aria-label="Open Scorecard"
            >
              <span>Scorecard</span>
              <Zap className="h-3 w-3 fill-current" />
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreenLandscape}
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-[#CFC5B6] bg-[#FBF8F3] text-[#3B28A8]"
              aria-label="Toggle Fullscreen"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </header>
      ) : isPortraitMobile ? (
        <header className="relative z-30 shrink-0 bg-[#F7F3EC] safe-x-mobile">
          {/* Portrait Row 1 (44px): Compact Brand + Week + Mode Toggle + Report + Rotate */}
          <div className="flex h-[44px] items-center justify-between gap-2 border-b border-[#E6DEC9]">
            <div className="flex min-w-0 items-center gap-1.5">
              <BrandGeometricMark className="h-5 w-5 shrink-0" />
              <span className="m3e-headline shrink-0 text-[12px] font-extrabold tracking-[-0.02em] text-[#1D1B20]">
                STARTUP SIM
              </span>
              <InfoTooltip
                asWrapper
                title={`Week ${simClock.week} of ${TOTAL_WEEKS}`}
                content="24-week (6-month) Series A simulation of Veloce AI. Executive reviews trigger at Week 12 and Week 24."
              >
                <button
                  type="button"
                  className="m3e-mono-num inline-flex min-h-[30px] shrink-0 items-center rounded-full border border-[#CFC5B6] bg-[#EFE8DC] px-1.5 text-[11px] font-bold text-[#4C463E]"
                >
                  W{simClock.week}/{TOTAL_WEEKS}
                </button>
              </InfoTooltip>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <InfoTooltip asWrapper title="Execution Mode" content={modeTooltipText}>
                <button
                  type="button"
                  onClick={() =>
                    resetSimulation(scenarioId, simMode === 'demo' ? 'live' : 'demo')
                  }
                  className="m3e-mono-num inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#3B28A8] px-2 text-[11px] font-bold text-white"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${modeDotClass}`} />
                  <span>{mobileModeLabel}</span>
                </button>
              </InfoTooltip>

              <a
                href="/report"
                data-testid="header-report-link"
                onClick={(e) => {
                  e.preventDefault();
                  navigateToPage('report');
                }}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-2 text-[11px] font-bold text-[#3B28A8] transition hover:bg-[#E4DCFF]"
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span>Report</span>
              </a>

              <button
                type="button"
                onClick={() => setShowRotateModal(true)}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-[#CFC5B6] bg-[#FBF8F3] text-[#3B28A8]"
                title="Rotate to Landscape or Fullscreen"
                aria-label="Rotate to Landscape or Fullscreen"
              >
                <Smartphone className="h-4 w-4 -rotate-90" />
              </button>
            </div>
          </div>

          {/* Portrait Row 2 (44px): Scenario Pills + +2 More + Scorecard Button */}
          <div className="flex h-[44px] items-center justify-between gap-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <div className="flex min-w-0 flex-1 items-center overflow-x-auto no-scrollbar">
                <div
                  className="m3e-connected-group !gap-1"
                  role="radiogroup"
                  aria-label="Policy Scenarios"
                >
                  {PRIMARY_SCENARIOS.map((sc, idx) => {
                    const isActive = scenarioId === sc.id;
                    const isNeighbor =
                      activePrimaryIdx >= 0 && Math.abs(idx - activePrimaryIdx) === 1;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        data-active={isActive ? 'true' : 'false'}
                        data-neighbor={isNeighbor ? 'true' : 'false'}
                        onClick={() => resetSimulation(sc.id)}
                        className="m3e-connected-btn min-h-[40px] shrink-0 whitespace-nowrap px-2 text-[11px] font-bold"
                      >
                        {sc.tinyLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div ref={moreScenariosRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMoreScenarios((v) => !v)}
                  aria-expanded={showMoreScenarios}
                  aria-haspopup="menu"
                  className={`inline-flex min-h-[40px] items-center gap-0.5 rounded-full border px-2 text-[11px] font-bold transition ${
                    activeExtendedScenario
                      ? 'border-[#3B28A8] bg-[#3B28A8] text-white'
                      : 'border-[#CFC5B6] bg-[#FBF8F3] text-[#4C463E]'
                  }`}
                >
                  <span>{activeExtendedScenario ? activeExtendedScenario.tinyLabel : '+2'}</span>
                  <ChevronDown className="h-3 w-3" />
                </button>
                {showMoreScenarios && (
                  <div
                    role="menu"
                    className="absolute top-full right-0 z-50 mt-1.5 w-64 rounded-2xl border border-[#CFC5B6] bg-[#FFFDF8] p-1.5 shadow-xl"
                  >
                    <div className="px-2.5 py-1 text-[11px] font-semibold text-[#635B51]">
                      Extended Policy Shocks (restarts W1)
                    </div>
                    {EXTENDED_SCENARIOS.map((sc) => {
                      const isActive = scenarioId === sc.id;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isActive}
                          onClick={() => resetSimulation(sc.id)}
                          className={`flex w-full flex-col items-start rounded-xl px-2.5 py-2 text-left transition ${
                            isActive ? 'bg-[#EFEAFF] text-[#3B28A8]' : 'hover:bg-[#F2ECE2]'
                          }`}
                        >
                          <span className="text-[12px] font-bold">{sc.label}</span>
                          <span className="mt-0.5 line-clamp-2 text-[11px] leading-[1.35] text-[#635B51]">
                            {SCENARIOS[sc.id].description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => openScorecard('matrix')}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-[#DC8F0D] bg-[#EAA01C] px-3 text-[11px] font-extrabold text-[#2E1A00] shadow-xs"
            >
              <span>Scorecard</span>
              <Zap className="h-3 w-3 fill-current" />
            </button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-30 shrink-0 bg-[#F7F3EC]/95 backdrop-blur-sm safe-x-desktop">
          {/* DESKTOP ROW 1 (56px): Brand & Runtime HUD */}
          <div className="flex h-[56px] items-center justify-between gap-4 border-b border-[#E6DEC9]">
            {/* Left: Geometric Mark + Brand + Week Pill */}
            <div className="flex min-w-0 items-center gap-3">
              <BrandGeometricMark className="h-8 w-8 shrink-0" />
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="m3e-headline truncate text-[18px] font-extrabold tracking-[-0.02em] text-[#1D1B20]">
                  SYNTHETIC STARTUP
                </span>
                <span className="text-[#C9BFB0]">·</span>
                <span className="m3e-title hidden truncate text-[16px] font-semibold text-[#5C554C] sm:inline">
                  SERIES A SIM
                </span>
                <InfoTooltip
                  asWrapper
                  title={`Week ${simClock.week} of ${TOTAL_WEEKS}`}
                  content="24-week (6-month) Series A simulation of Veloce AI. Executive performance reviews trigger at Week 12 and Week 24."
                >
                  <button
                    type="button"
                    className="m3e-mono-num inline-flex h-8 shrink-0 items-center rounded-full border border-[#CFC5B6] bg-[#EFE8DC] px-3 text-[11px] font-bold text-[#4C463E] transition hover:bg-[#E6DEC9]"
                  >
                    WEEK {simClock.week} / {TOTAL_WEEKS}
                  </button>
                </InfoTooltip>
              </div>
            </div>

            {/* Right: Research Report Link + Tactile Segmented Mode Toggle + Runtime HUD Chip */}
            <div className="flex shrink-0 items-center gap-2.5">
              <a
                href="/report"
                data-testid="header-report-link"
                onClick={(e) => {
                  e.preventDefault();
                  navigateToPage('report');
                }}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-3 text-[12px] font-bold text-[#3B28A8] shadow-[var(--md-sys-elevation-1)] transition hover:border-[#C5B8F5] hover:bg-[#E4DCFF]"
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span>Research Report</span>
              </a>

              <InfoTooltip asWrapper title="Simulation Execution Mode" content={modeTooltipText}>
                <div
                  className="inline-flex h-8 items-center rounded-full border border-[#CFC5B6] bg-[#ECE5D9] p-0.5"
                  role="group"
                  aria-label="Simulation execution mode"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (simMode !== 'demo') resetSimulation(scenarioId, 'demo');
                    }}
                    className={`m3e-mono-num inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-bold transition-all ${
                      simMode === 'demo'
                        ? 'bg-[#3B28A8] text-white shadow-xs'
                        : 'text-[#5C554C] hover:text-[#1D1B20]'
                    }`}
                  >
                    {simMode === 'demo' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#FBBF24]" />
                    )}
                    <span>REPLAY $0</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (simMode !== 'live') resetSimulation(scenarioId, 'live');
                    }}
                    className={`m3e-mono-num inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-bold transition-all ${
                      simMode === 'live'
                        ? isTrueLive
                          ? 'bg-[#3B28A8] text-white shadow-xs'
                          : 'bg-[#8C4A00] text-white shadow-xs'
                        : 'text-[#5C554C] hover:text-[#1D1B20]'
                    }`}
                  >
                    {simMode === 'live' && (
                      <span className={`h-1.5 w-1.5 rounded-full ${modeDotClass}`} />
                    )}
                    <span>{desktopLiveLabel}</span>
                  </button>
                </div>
              </InfoTooltip>

              <InfoTooltip
                asWrapper
                title="Live Runtime Telemetry"
                content={`Active headcount: ${activeEmployees.length} (starts at 25; updates on hires and exits). Model: ${cost.modelName}. Session API spend: $${cost.estimatedUsd.toFixed(2)} (${cost.apiCalls} live calls; $0.00 in Replay mode).`}
              >
                <button
                  type="button"
                  className="m3e-mono-num inline-flex h-8 items-center gap-1.5 rounded-full border border-[#CFC5B6] bg-[#FBF8F3] px-3.5 text-[11px] font-semibold text-[#3D3832] shadow-[var(--md-sys-elevation-1)] transition hover:bg-[#F2ECE2]"
                >
                  <Bot className="h-3.5 w-3.5 shrink-0 text-[#5C554C]" />
                  <span>{activeEmployees.length} Agents</span>
                  <span className="text-[#C5BAA9]">·</span>
                  <span className="hidden text-[#5C554C] md:inline">{cost.modelName}</span>
                  <span className="hidden text-[#C5BAA9] md:inline">·</span>
                  <span className="font-bold text-[#1D1B20]">${cost.estimatedUsd.toFixed(2)}</span>
                </button>
              </InfoTooltip>
            </div>
          </div>

          {/* DESKTOP ROW 2 (48px): M3 Expressive Scenario Selector + Popover + Split Scorecard Button */}
          <div className="flex h-[48px] items-center justify-between gap-3">
            {/* Left: Primary Scenario Radio Group + +2 More Dropdown + W12/W24 Review Pill */}
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex min-w-0 items-center overflow-x-auto no-scrollbar">
                <div
                  className="m3e-connected-group"
                  role="radiogroup"
                  aria-label="Policy Scenarios"
                >
                  {PRIMARY_SCENARIOS.map((sc, idx) => {
                    const isActive = scenarioId === sc.id;
                    const isNeighbor =
                      activePrimaryIdx >= 0 && Math.abs(idx - activePrimaryIdx) === 1;
                    return (
                      <InfoTooltip
                        key={sc.id}
                        asWrapper
                        title={sc.label}
                        content={
                          <div className="space-y-1">
                            <div>{SCENARIOS[sc.id].description}</div>
                            <div className="font-semibold text-[#8C4A00]">
                              Switching scenarios restarts the run at Week 1.
                            </div>
                          </div>
                        }
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isActive}
                          data-active={isActive ? 'true' : 'false'}
                          data-neighbor={isNeighbor ? 'true' : 'false'}
                          onClick={() => resetSimulation(sc.id)}
                          className={`m3e-connected-btn inline-flex h-10 shrink-0 items-center whitespace-nowrap text-[13px] font-bold ${
                            isActive ? 'px-5' : 'px-4'
                          }`}
                        >
                          {sc.label}
                        </button>
                      </InfoTooltip>
                    );
                  })}
                </div>
              </div>

              {/* +2 More Extended Scenarios Popover (Defense Deal / AI Mandate) */}
              <div ref={moreScenariosRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMoreScenarios((v) => !v)}
                  aria-expanded={showMoreScenarios}
                  aria-haspopup="menu"
                  className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[12px] border px-3.5 text-[13px] font-bold transition ${
                    activeExtendedScenario
                      ? 'border-[#3B28A8] bg-[#3B28A8] text-white shadow-xs'
                      : 'border-[#CFC5B6] bg-[#FBF8F3] text-[#4C463E] hover:bg-[#EFE8DC]'
                  }`}
                >
                  {!activeExtendedScenario && <Plus className="h-3.5 w-3.5" />}
                  <span>
                    {activeExtendedScenario ? activeExtendedScenario.label : '2 More'}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>

                {showMoreScenarios && (
                  <div
                    role="menu"
                    className="absolute top-full left-0 z-50 mt-2 w-80 rounded-2xl border border-[#CFC5B6] bg-[#FFFDF8] p-2 shadow-xl"
                  >
                    <div className="px-2.5 py-1 text-[11px] font-semibold text-[#635B51]">
                      Extended Scenarios (restarts run at Week 1)
                    </div>
                    {EXTENDED_SCENARIOS.map((sc) => {
                      const isActive = scenarioId === sc.id;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isActive}
                          onClick={() => resetSimulation(sc.id)}
                          className={`flex w-full flex-col items-start rounded-xl px-3 py-2 text-left transition ${
                            isActive ? 'bg-[#EFEAFF] text-[#3B28A8]' : 'hover:bg-[#F2ECE2]'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-[13px] font-bold">{sc.label}</span>
                            {isActive && (
                              <span className="rounded-full bg-[#3B28A8] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          <span className="mt-0.5 text-[12px] leading-[1.4] text-[#635B51]">
                            {SCENARIOS[sc.id].description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {lastReview && (
                <InfoTooltip
                  asWrapper
                  title={`Week ${lastReview.week} Executive Review`}
                  content={`Re-open the Week ${lastReview.week} Executive Review verdicts, promotions, layoffs, and optics-bias breakdown.`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveReview(lastReview)}
                    className="m3e-mono-num inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-3 text-[11px] font-bold text-[#3B28A8] transition hover:bg-[#E4DCFF]"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <span>W{lastReview.week} Review</span>
                  </button>
                </InfoTooltip>
              )}
            </div>

            {/* Right: Bold Warm Amber Expressive Split Button with Real 3-Item Popover Menu */}
            <div ref={scorecardMenuRef} className="relative inline-flex shrink-0 items-center gap-[2px]">
              <button
                type="button"
                onClick={() => openScorecard('matrix')}
                className="inline-flex h-10 items-center gap-1.5 rounded-l-[16px] rounded-r-[4px] border border-[#DC8F0D] bg-[#EAA01C] px-4 text-[13px] font-extrabold text-[#2E1A00] shadow-xs transition hover:bg-[#E09210] active:scale-[0.98]"
              >
                <span>Scorecard Matrix</span>
                <Zap className="h-3.5 w-3.5 fill-current text-[#5A3200]" />
              </button>
              <button
                type="button"
                onClick={() => setShowScorecardMenu((v) => !v)}
                aria-expanded={showScorecardMenu}
                aria-haspopup="menu"
                aria-label="Choose Scorecard view"
                className="inline-flex h-10 w-9 items-center justify-center rounded-l-[4px] rounded-r-[16px] border border-[#DC8F0D] bg-[#E39412] text-[#2E1A00] shadow-xs transition hover:bg-[#D7880B] active:scale-[0.96]"
              >
                <ChevronDown className="h-4 w-4 stroke-[2.5]" />
              </button>

              {showScorecardMenu && (
                <div
                  role="menu"
                  aria-label="Scorecard Views"
                  className="absolute top-full right-0 z-50 mt-2 w-64 rounded-2xl border border-[#CFC5B6] bg-[#FFFDF8] p-1.5 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openScorecard('matrix')}
                    className="flex w-full flex-col items-start rounded-xl px-3 py-2 text-left transition hover:bg-[#F2ECE2]"
                  >
                    <span className="text-[13px] font-bold text-[#1D1B20]">Scenario Matrix</span>
                    <span className="text-[11px] text-[#635B51]">
                      All 6 Monte Carlo scenario arms (mean ± SD)
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openScorecard('verdicts')}
                    className="flex w-full flex-col items-start rounded-xl px-3 py-2 text-left transition hover:bg-[#F2ECE2]"
                  >
                    <span className="text-[13px] font-bold text-[#1D1B20]">
                      Emergent CEO Verdicts
                    </span>
                    <span className="text-[11px] text-[#635B51]">
                      W12 &amp; W24 promotion, layoff &amp; misallocation logs
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openScorecard('benchmarks')}
                    className="flex w-full flex-col items-start rounded-xl px-3 py-2 text-left transition hover:bg-[#F2ECE2]"
                  >
                    <span className="text-[13px] font-bold text-[#1D1B20]">Real-World Data</span>
                    <span className="text-[11px] text-[#635B51]">
                      Empirical workplace benchmarks &amp; elasticity
                    </span>
                  </button>
                  <div className="my-1 border-t border-[#EAE2D6]" />
                  <a
                    href="/report"
                    role="menuitem"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateToPage('report');
                    }}
                    className="flex w-full flex-col items-start rounded-xl px-3 py-2 text-left transition hover:bg-[#EFEAFF]"
                  >
                    <span className="flex items-center gap-1.5 text-[13px] font-bold text-[#3B28A8]">
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Full Research Report →</span>
                    </span>
                    <span className="text-[11px] text-[#635B51]">
                      All 69+ runs, Goodhart showdown &amp; founder playbook
                    </span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {/* ====================================================================
          MAIN WORKSPACE (identical outer safe-x margin as <header>)
          - Portrait Mobile: Compact KPI Strip -> 16:9 Office -> Tabbed Panel
          - Landscape Mobile: 60% Compact KPI+Office | 40% Tabbed Panel
          - Desktop: 64% KPI+Office | 36% Stacked 2-Card Right Column
         ==================================================================== */}
      <main
        className={`relative flex ${
          isPortraitMobile
            ? 'min-h-0 flex-1 flex-col gap-2 overflow-hidden pt-2 pb-3 safe-x-mobile'
            : isLandscapeMobile
            ? 'min-h-0 flex-1 flex-row gap-2 overflow-hidden py-2 safe-x-mobile'
            : 'shrink-0 flex-row items-start gap-4 pt-4 pb-6 safe-x-desktop'
        }`}
      >
        {/* LEFT-CENTER MAIN COLUMN */}
        <section
          className={`flex min-h-0 flex-col ${
            isPortraitMobile
              ? 'w-full shrink-0 gap-2'
              : isLandscapeMobile
              ? 'h-full w-[60%] gap-2'
              : 'sticky top-[120px] h-[calc(100dvh-144px)] min-h-[540px] w-[60%] gap-4 xl:w-[61%]'
          }`}
        >
          {/* 1. Top Expressive KPI Strip */}
          <ExpressiveKpiStrip
            metrics={metrics}
            avgMorale={avgMorale}
            scenarioId={scenarioId}
            lastReview={lastReview}
            isPlaying={isPlaying && !activeReview}
            onOpenScorecard={() => openScorecard('benchmarks')}
            compactMode={compactMode}
          />

          {/* 2. Live Pixel-Art Office Container */}
          <div className={isPortraitMobile ? 'w-full shrink-0' : 'min-h-0 flex-1'}>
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
              isFinished={isFinished}
              speed={speed}
              scenarioLabel={SCENARIOS[scenarioId].label}
              activeCatalyst={getCatalystForWeek(scenarioId, simClock.week)}
              activeCount={activeEmployees.length}
              simMode={simMode}
              isFallbackDemo={isNoKeyLive || isFallbackLive}
              isPausedOverlay={showScorecard || Boolean(activeReview) || showRotateModal}
              onTogglePlay={handleTogglePlay}
              onStepSlower={handleStepSlower}
              onStepFaster={handleStepFaster}
              onSetSpeed={handleSetSpeed}
              onReset={() => resetSimulation(scenarioId)}
              compactMode={compactMode}
              runGeneration={runGeneration}
            />
          </div>
        </section>

        {/* RIGHT COLUMN */}
        <section
          className={`min-h-0 ${
            isPortraitMobile
              ? 'w-full flex-1'
              : isLandscapeMobile
              ? 'h-full w-[40%]'
              : 'w-[40%] xl:w-[39%]'
          }`}
        >
          <RightPanel
            scenarioId={scenarioId}
            avgMorale={avgMorale}
            messages={messages}
            directMessages={directMessages}
            unreadDmCount={unreadDmCount}
            onMarkDmsRead={() => setUnreadDmCount(0)}
            deals={deals}
            repo={repo}
            lastReview={lastReview}
            onSelectEmployee={setSelectedId}
            onSelectScenario={(nextId) => resetSimulation(nextId)}
            onOpenVerdicts={() => openScorecard('verdicts')}
            compactMode={compactMode}
          />
        </section>

        {/* Week 12 / Week 24 Exec Review Modal */}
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

        {/* Full Empirical Scorecard Matrix & Emergent CEO Verdicts Modal */}
        {showScorecard && (
          <BenchmarkScorecardModal
            activeScenario={scenarioId}
            initialTab={scorecardTab}
            marketRegime={marketRegime}
            onToggleRegime={() => {
              const nextRegime: MarketRegime =
                marketRegime === 'hot_market' ? 'hiring_freeze' : 'hot_market';
              resetSimulation(scenarioId, undefined, nextRegime);
            }}
            onSelectScenario={(nextId) => resetSimulation(nextId)}
            onClose={() => setShowScorecard(false)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
