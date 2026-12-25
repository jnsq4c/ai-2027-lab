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
  MessageArc,
  PlaybackSpeed,
  RepoState,
  ScenarioId,
  SimClock,
  SimulationCost,
  SlackMessage,
  WorkCounters,
} from './types';
import {
  createInitialDeals,
  createInitialEmployees,
  SCENARIOS,
} from './data/roster';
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
  INITIAL_COMPANY_METRICS,
} from './engine/seriesAWorld';
import {
  generateReactiveDmForPublicMessage,
  stepAmbientOfficeWorld,
} from './engine/ambientEngine';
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
  FlaskConical,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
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

function buildInitialBundle() {
  const deals = createInitialDeals();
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
        'Morning team — $2.04M ARR with $10M+ open pipe. Unblocking Enterprise SSO/SOC2 this sprint is our #1 unlock for Series B.',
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
        'PR #418 (core-api) SAML SSO + SOC2 audit log middleware is green on CI — @aisha ready for final review when you have 10m.',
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
        '3 Enterprise Security & Legal deals ($340k+ combined) waiting on PR #418 merge — ready to push to Negotiation ASAP!',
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
    metrics: { ...INITIAL_COMPANY_METRICS },
    starterPublic,
    starterDms: createInitialDms(),
  };
}

export function App() {
  const [init] = useState(() => buildInitialBundle());

  const [scenarioId, setScenarioId] = useState<ScenarioId>('baseline');
  const [simClock, setSimClock] = useState<SimClock>(INITIAL_CLOCK);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);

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
    modelName: MODEL_ID,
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
  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef(speed);
  const hasLiveKeyRef = useRef(hasLiveKey);
  const lastWeekActorsRef = useRef<string[]>([]);
  const lastReviewRef = useRef<ExecReviewReport | null>(lastReview);
  const costModelRef = useRef(cost.modelName);
  const runGenerationRef = useRef(0);

  // Ambient heartbeat & lifecycle tracking refs
  const ambientTickSeqRef = useRef(1);
  const lastAmbientAbsMinRef = useRef(getAbsMinutes(INITIAL_CLOCK));
  const lastAmbientRealMsRef = useRef(0);
  const lastTrackedAbsDayRef = useRef(getAbsDay(INITIAL_CLOCK));
  const hiredCountRef = useRef(0);
  const midRunQuitCountRef = useRef(0);
  const arrMilestonesHitRef = useRef<Set<number>>(new Set());

  // Queue of scheduled weekly LLM/Demo strategic turns waiting to fire at their exact day/hour
  const pendingTurnsRef = useRef<AgentTurn[]>([]);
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
  isPlayingRef.current = isPlaying;
  speedRef.current = speed;
  hasLiveKeyRef.current = hasLiveKey;
  lastReviewRef.current = lastReview;
  costModelRef.current = cost.modelName;

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((data: { hasGeminiKey?: boolean; model?: string }) => {
        const live = Boolean(data.hasGeminiKey);
        setHasLiveKey(live);
        setCost((prev) => ({
          ...prev,
          mode: live ? 'live' : 'demo',
          modelName: data.model ?? MODEL_ID,
        }));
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

  const applySingleTurn = useCallback((turn: AgentTurn, clockSnap: SimClock) => {
    const now = performance.now();
    const emps = employeesRef.current;
    const sender = emps.find((e) => e.id === turn.employee_id);
    if (!sender || sender.status === 'fired' || sender.status === 'quit') return;

    const target =
      emps.find((e) => e.id === turn.target_id && e.id !== sender.id) ??
      emps.find((e) => e.id === 'e01' && e.id !== sender.id) ??
      emps[0];

    const timeStampLabel = formatSimTimestamp(clockSnap);
    const fullTs = `W${clockSnap.week} · ${timeStampLabel}`;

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
        turn.action === 'close_deal'
          ? [{ emoji: '🔔', count: 5 }, { emoji: '🚀', count: 3 }]
          : turn.action === 'slack_theater'
          ? [{ emoji: '🙌', count: 4 }]
          : turn.action === 'ship'
          ? [{ emoji: '🔥', count: 3 }]
          : undefined,
      source: 'llm',
    };
    setMessages((prev) => [slackMsg, ...prev].slice(0, 220));
    setDailyMsgCount((c) => c + 1);

    // Trigger candid Private DM gossip reaction immediately after CEO/general/theater posts!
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

    // Update employee stats
    setEmployees((prev) => {
      const next = prev.map((e) => {
        if (e.id !== sender.id) return e;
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
      });
      employeesRef.current = next;
      return next;
    });

    // Advance CRM deal & ARR on revenue-impacting turns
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
  }, []);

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

    let turns: AgentTurn[] = [];
    let promptTokens = 0;
    let outputTokens = 0;
    let usedMode: 'live' | 'demo' = 'demo';
    let usedModel = costModelRef.current;

    if (hasLiveKeyRef.current) {
      try {
        // STRICT INFORMATION ASYMMETRY: only public Slack messages are sent to /api/tick (NEVER directMessages!)
        const publicOnlyMessages = messagesRef.current
          .filter((m) => m.channel.startsWith('#'))
          .slice(0, 10);

        const resp = await fetch('/api/tick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            week: targetWeek,
            scenario: SCENARIOS[activeScenario],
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
        // Fallback to deterministic demo engine
      }
    }

    if (turns.length === 0) {
      const demo = generateDemoWeekTurns(
        employeesRef.current,
        targetWeek,
        activeScenario
      );
      turns = demo.turns;
      promptTokens = demo.promptTokens;
      outputTokens = demo.outputTokens;
      usedMode = 'demo';
    }

    if (runGenerationRef.current !== gen) return;

    lastWeekActorsRef.current = Array.from(new Set(turns.map((t) => t.employee_id)));
    loadedWeekRef.current = targetWeek;
    pendingTurnsRef.current = turns;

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
        mode: usedMode,
        modelName,
      };
    });
  }, []);

  const resetSimulation = useCallback(
    (nextScenario: ScenarioId) => {
      runGenerationRef.current += 1;
      loadedWeekRef.current = 0;
      fetchingWeekRef.current = 0;
      pendingTurnsRef.current = [];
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

      const fresh = buildInitialBundle();

      setScenarioId(nextScenario);
      scenarioRef.current = nextScenario;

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
      setCost((prev) => ({
        ...prev,
        promptTokens: 0,
        outputTokens: 0,
        estimatedUsd: 0,
        apiCalls: 0,
      }));
      setIsPlaying(true);
      isPlayingRef.current = true;
      loadWeekTurns(1);
    },
    [loadWeekTurns]
  );

  // Kick off Week 1 turns immediately on Frame 1
  useEffect(() => {
    loadWeekTurns(1);
  }, [loadWeekTurns]);

  // Unified Continuous 24/7 Real-Time Simulation Clock:
  // At 1x speed: 9:00 AM -> 6:00 PM (9 sim hours) = 12.0 real-time minutes (0.0125 sim hrs/sec = 1.33 min/sim hr)
  // Speed multipliers: 1x, 5x, 20x, 60x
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

      // Realistic 1x pacing:
      // - Core Workday (9:00 AM - 6:00 PM): 0.0125 sim hr/sec => 9 sim hrs = 720s = 12.0 minutes @ 1x!
      // - Morning Commute (7:30 - 9:00 AM): 0.035 sim hr/sec (~2.5 min @ 1x)
      // - Evening Crunch (6:00 - 11:00 PM): 0.05 sim hr/sec (~1.6 min @ 1x)
      // - Overnight Quiet (11:00 PM - 7:30 AM): 0.65 sim hr/sec (~13s moonlit transition @ 1x)
      // - Weekends (Sat/Sun): 0.25 sim hr/sec (~1.6 min/day @ 1x)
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

        // Trigger Week 12 or Week 24 Exec Review at end of Sunday
        if (
          (cur.week === 12 || cur.week === 24) &&
          !reviewedWeeksRef.current.has(cur.week)
        ) {
          reviewedWeeksRef.current.add(cur.week);
          const { updatedEmployees, report } = runExecReview(
            employeesRef.current,
            cur.week as 12 | 24,
            scenarioRef.current
          );
          setEmployees(updatedEmployees);
          employeesRef.current = updatedEmployees;

          // Emit celebratory toasts, #general promo posts & candid peer DM reactions!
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
        loadWeekTurns(nextWeek);
      }

      const updatedClock: SimClock = {
        week: nextWeek,
        dayIndex: nextDay,
        hour: nextHour,
      };
      clockRef.current = updatedClock;

      // Reset daily counters cleanly on new day rollover
      const absDayNow = getAbsDay(updatedClock);
      if (absDayNow !== lastTrackedAbsDayRef.current) {
        lastTrackedAbsDayRef.current = absDayNow;
        setDailyMsgCount(0);
        setDailyWork(createEmptyWorkCounters());
      }

      // 1. Fire any scheduled weekly LLM/Demo turns whose (day, hour) has arrived
      const weekHourNow = updatedClock.dayIndex * 24 + updatedClock.hour;
      while (pendingTurnsRef.current.length > 0) {
        const nextTurn = pendingTurnsRef.current[0];
        const due =
          (nextTurn.preferred_day ?? 0) * 24 + (nextTurn.preferred_hour ?? 9.5);
        if (weekHourNow >= due) {
          pendingTurnsRef.current.shift();
          applySingleTurn(nextTurn, updatedClock);
        } else {
          break;
        }
      }

      // 2. Fire procedural Ambient Office Heartbeat (every ~3.8 sim minutes -> 140-220 msgs/day!)
      // Throttled in real time (min 220ms between React commits) so 20x/60x scrubbing stays silky smooth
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
        });

        hiredCountRef.current += out.hiredDelta;
        midRunQuitCountRef.current += out.midRunQuitDelta;

        employeesRef.current = out.employees;
        dealsRef.current = out.deals;
        repoRef.current = out.repo;
        metricsRef.current = out.metrics;

        setEmployees(out.employees);
        setDeals(out.deals);
        setRepo(out.repo);
        setMetrics(out.metrics);

        if (out.newPublicMessages.length > 0) {
          // Account for high-speed sampling in the daily volume counter so 60x accurately reflects 150-230 msgs/day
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
          const applyWork = (prev: WorkCounters): WorkCounters => ({
            prsMerged: prev.prsMerged + (out.workDelta.prsMerged ?? 0),
            deploysShipped: prev.deploysShipped + (out.workDelta.deploysShipped ?? 0),
            bugsFixed: prev.bugsFixed + (out.workDelta.bugsFixed ?? 0),
            outboundSent: prev.outboundSent + (out.workDelta.outboundSent ?? 0),
            demosCompleted: prev.demosCompleted + (out.workDelta.demosCompleted ?? 0),
            dealsClosedCount: prev.dealsClosedCount + (out.workDelta.dealsClosedCount ?? 0),
            dealsClosedArrUsd:
              prev.dealsClosedArrUsd + (out.workDelta.dealsClosedArrUsd ?? 0),
          });
          setDailyWork(applyWork);
          setTotalWork(applyWork);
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

      // Sync React clock state smoothly (~12fps)
      if (nowMs - lastReactSyncMs >= 80) {
        lastReactSyncMs = nowMs;
        setSimClock({ ...updatedClock });
      }

      rafId = requestAnimationFrame(stepClock);
    };

    rafId = requestAnimationFrame(stepClock);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activeReview, applySingleTurn, loadWeekTurns]);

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
      // Ignore if fullscreen is blocked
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
          {/* Brand + Live Top HUD Clock */}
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
              {/* Live Day + Time-of-Day Clock in Top HUD */}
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

          {/* Mobile Portrait Controls */}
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

        {/* 4 Preset Scenario Toggles */}
        <div
          className={`flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-800/90 bg-[#080a10] p-0.5 no-scrollbar ${
            isPortraitMobile ? 'w-full' : 'min-w-0 max-w-full p-1'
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
                    ? 'px-2 py-0.5 text-[10px]'
                    : 'px-2 py-1 text-[10.5px] xl:px-2.5 xl:text-[11px]'
                } ${
                  active
                    ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-600/80'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                <span
                  className="mr-1 inline-block h-1.5 w-1.5 rounded-full lg:mr-1.5"
                  style={{ backgroundColor: sc.accentColor }}
                />
                {isLandscapeMobile || isPortraitMobile ? sc.shortLabel : sc.label}
              </button>
            );
          })}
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

            {/* Segmented Speed Selector: 1x · 5x · 20x · 60x */}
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
            onSelectEmployee={setSelectedId}
            compactMode={isCompactPanel}
          />
        </section>

        {/* Week 12 / Week 24 Exec Review Verdict Overlay */}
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

        {/* De-Biased Monte Carlo & Sim-vs.-Real-World Scorecard */}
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
