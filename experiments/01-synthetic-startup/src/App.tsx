import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AgentTurn,
  CrmDeal,
  Employee,
  ExecReviewReport,
  MessageArc,
  ScenarioId,
  SimClock,
  SimulationCost,
  SlackMessage,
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
import { OrgCanvas } from './components/OrgCanvas';
import { RightPanel } from './components/RightPanel';
import { ReviewOverlay } from './components/ReviewOverlay';
import { BenchmarkScorecardModal } from './components/BenchmarkScorecardModal';
import { RotateOverlay } from './components/RotateOverlay';
import { formatSimTimestamp } from './components/PixelCalendarClock';
import {
  FastForward,
  FileCheck2,
  FlaskConical,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

const INITIAL_ARR = 4_200_000;
const INITIAL_RUNWAY = 18.5;
const TOTAL_WEEKS = 24;
const INITIAL_CLOCK: SimClock = { week: 1, dayIndex: 0, hour: 9.15 };

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function App() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('baseline');
  const [simClock, setSimClock] = useState<SimClock>(INITIAL_CLOCK);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [employees, setEmployees] = useState<Employee[]>(() => createInitialEmployees());
  const [deals, setDeals] = useState<CrmDeal[]>(() => createInitialDeals());
  const [messages, setMessages] = useState<SlackMessage[]>([]);
  const [arcs, setArcs] = useState<MessageArc[]>([]);
  const [arrUsd, setArrUsd] = useState(INITIAL_ARR);
  const [runwayMonths, setRunwayMonths] = useState(INITIAL_RUNWAY);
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

  // Refs for smooth 60fps continuous simulation clock without stale closures
  const employeesRef = useRef(employees);
  const dealsRef = useRef(deals);
  const messagesRef = useRef(messages);
  const arrRef = useRef(arrUsd);
  const runwayRef = useRef(runwayMonths);
  const clockRef = useRef<SimClock>(INITIAL_CLOCK);
  const scenarioRef = useRef(scenarioId);
  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef(speed);
  const hasLiveKeyRef = useRef(hasLiveKey);
  const lastWeekActorsRef = useRef<string[]>([]);
  const lastReviewRef = useRef<ExecReviewReport | null>(lastReview);
  const costModelRef = useRef(cost.modelName);
  const runGenerationRef = useRef(0);

  // Queue of scheduled weekly turns waiting to fire at their exact day/hour
  const pendingTurnsRef = useRef<AgentTurn[]>([]);
  const loadedWeekRef = useRef(0);
  const fetchingWeekRef = useRef(0);
  const reviewedWeeksRef = useRef<Set<number>>(new Set());

  employeesRef.current = employees;
  dealsRef.current = deals;
  messagesRef.current = messages;
  arrRef.current = arrUsd;
  runwayRef.current = runwayMonths;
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

  const applySingleTurn = useCallback(
    (turn: AgentTurn, clockSnap: SimClock) => {
      const now = performance.now();
      const emps = employeesRef.current;
      const sender = emps.find((e) => e.id === turn.employee_id);
      if (!sender || sender.status === 'fired' || sender.status === 'quit') return;

      const target =
        emps.find((e) => e.id === turn.target_id && e.id !== sender.id) ??
        emps.find((e) => e.id === 'e01' && e.id !== sender.id) ??
        emps[0];

      const timeStampLabel = formatSimTimestamp(clockSnap);

      // 1. Spawn live sprite-sync event arc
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
        durationMs: Math.max(1200, 2400 / speedRef.current),
      };
      setArcs((prev) => [
        ...prev.filter((a) => now - a.createdAt < a.durationMs + 400),
        newArc,
      ]);

      // 2. Append to Live Slack feed stamped with exact live simulation day & hour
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
        timestamp: `W${clockSnap.week} · ${timeStampLabel}`,
      };
      setMessages((prev) => [slackMsg, ...prev].slice(0, 80));

      // 3. Update employee hidden output, visibility, morale, and logs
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
            ].slice(0, 6),
          };
        });
        employeesRef.current = next;
        return next;
      });

      // 4. Advance CRM pipeline & ARR
      if (turn.deal_delta !== 0) {
        setDeals((prev) => {
          const openDeals = prev.filter(
            (d) => d.stage !== 'Closed Won' && d.stage !== 'Churned'
          );
          if (openDeals.length === 0) return prev;
          const owned =
            openDeals.find((d) => d.ownerId === sender.id) ??
            openDeals[clockSnap.week % openDeals.length];

          return prev.map((d) => {
            if (d.id !== owned.id) return d;
            const progressStep =
              turn.deal_delta > 0
                ? Math.min(22, Math.max(6, Math.round(turn.deal_delta / 3000)))
                : -12;
            const nextProg = clamp(d.progress + progressStep, 0, 100);
            let nextStage = d.stage;
            if (nextProg >= 100) nextStage = 'Closed Won';
            else if (nextProg <= 5) nextStage = 'Churned';
            else if (nextProg >= 65) nextStage = 'Negotiation';
            else if (nextProg >= 38) nextStage = 'Demo';
            else nextStage = 'Prospecting';
            return {
              ...d,
              progress: nextProg,
              stage: nextStage,
              lastDelta: turn.deal_delta,
            };
          });
        });

        setArrUsd((prev) => {
          const next = Math.max(2_500_000, prev + turn.deal_delta * 0.45);
          arrRef.current = next;
          return next;
        });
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

    let turns: AgentTurn[] = [];
    let promptTokens = 0;
    let outputTokens = 0;
    let usedMode: 'live' | 'demo' = 'demo';
    let usedModel = costModelRef.current;

    if (hasLiveKeyRef.current) {
      try {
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
            recentMessages: messagesRef.current.slice(0, 10),
            lastWeekActors: lastWeekActorsRef.current,
            arrUsd: arrRef.current,
            runwayMonths: runwayRef.current,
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

    setRunwayMonths((prev) => {
      const arrLift = arrRef.current > 5_200_000 ? 0.08 : 0;
      const next = clamp(prev - 0.23 + arrLift, 3.0, 24.0);
      runwayRef.current = next;
      return next;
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

      setScenarioId(nextScenario);
      scenarioRef.current = nextScenario;

      clockRef.current = { ...INITIAL_CLOCK };
      setSimClock({ ...INITIAL_CLOCK });

      const freshEmps = createInitialEmployees();
      setEmployees(freshEmps);
      employeesRef.current = freshEmps;
      setDeals(createInitialDeals());
      setMessages([]);
      setArcs([]);
      setArrUsd(INITIAL_ARR);
      arrRef.current = INITIAL_ARR;
      setRunwayMonths(INITIAL_RUNWAY);
      runwayRef.current = INITIAL_RUNWAY;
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

  // Immediately kick off Week 1 turns on Frame 1
  useEffect(() => {
    loadWeekTurns(1);
  }, [loadWeekTurns]);

  // Unified Continuous 24/7 Day/Night Simulation Clock (never freezes at Friday 5:30 PM!)
  useEffect(() => {
    if (!isPlaying || activeReview) return;

    let rafId = 0;
    let lastMs = performance.now();
    let lastReactSyncMs = 0;

    const stepClock = (nowMs: number) => {
      const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const cur = clockRef.current;

      // Smooth Day/Night pacing:
      // - Active workday & evening crunch (7:30 AM -> 11:15 PM): ~2.4 sim hours/sec @ 1x (~6.5s/day, ~1.6s @ 4x)
      // - Quiet overnight (11:15 PM -> 7:30 AM): smooth moonlit fast-forward ~12 sim hours/sec @ 1x
      // - Quiet weekends (SAT/SUN): ~6.5 sim hours/sec @ 1x
      const isNightQuiet = cur.hour >= 23.25 || cur.hour < 7.5;
      const isWeekend = cur.dayIndex >= 5;
      const baseHoursPerSec = isNightQuiet
        ? 12.0
        : isWeekend
        ? 6.5
        : 2.4;

      let nextHour = cur.hour + dtSec * baseHoursPerSec * speedRef.current;
      let nextDay = cur.dayIndex;
      let nextWeek = cur.week;

      if (nextHour >= 24) {
        nextHour -= 24;
        nextDay += 1;
      }

      if (nextDay >= 7) {
        // Flush any remaining turns from the closing week
        while (pendingTurnsRef.current.length > 0) {
          const leftover = pendingTurnsRef.current.shift();
          if (leftover) applySingleTurn(leftover, cur);
        }

        // Trigger Week 12 or Week 24 Exec Review at end of Sunday!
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
          setLastReview(report);
          setActiveReview(report);
          setIsPlaying(false);
          isPlayingRef.current = false;

          if (cur.week === 12) {
            clockRef.current = { week: 13, dayIndex: 0, hour: 8.0 };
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

      // Fire any scheduled weekly turns whose (preferred_day, preferred_hour) has been reached!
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

      // Sync React clock state smoothly (~15fps is plenty for 15-min snapped clock & smooth lighting)
      if (nowMs - lastReactSyncMs >= 66) {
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
      {/* Force-Landscape Prompt on narrow mobile portrait viewports */}
      {isPortraitMobile && !portraitDismissed && (
        <RotateOverlay onDismiss={() => setPortraitDismissed(true)} />
      )}

      {/* Responsive Header */}
      <header
        className={`shrink-0 border-b border-slate-800/90 bg-[#0b0e16] safe-x ${
          isPortraitMobile
            ? 'flex flex-col gap-1.5 py-1.5'
            : isLandscapeMobile
            ? 'flex h-10 items-center justify-between gap-2'
            : 'flex h-12 items-center justify-between gap-3 px-4'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 ${
            isPortraitMobile ? 'w-full' : 'shrink-0'
          }`}
        >
          {/* Brand */}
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
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-bold tracking-tight text-white ${
                    isLandscapeMobile ? 'text-xs' : 'text-sm'
                  }`}
                >
                  STARTUP SIM
                </span>
                <span className="hidden rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-slate-300 xl:inline">
                  SERIES A · 25 AGENTS
                </span>
              </div>
            </div>
          </div>

          {/* Playback Controls (Portrait row 1) */}
          {isPortraitMobile && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                onClick={() => setShowScorecard(true)}
                className="flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-1.5 py-1 font-mono text-[10px] font-semibold text-emerald-300"
                title="Open Sim vs. Real-World Scorecard"
              >
                <FlaskConical className="h-3 w-3" />
                Data
              </button>
              {lastReview && (
                <button
                  onClick={() => setActiveReview(lastReview)}
                  className="flex items-center gap-1 rounded-md border border-pink-500/30 bg-pink-500/10 px-1.5 py-1 font-mono text-[10px] font-semibold text-pink-300"
                >
                  <FileCheck2 className="h-3 w-3" />
                  W{lastReview.week}
                </button>
              )}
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
                {isPlaying ? 'Pause' : isFinished ? 'Replay' : 'Play'}
              </button>
              <button
                onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
                className="flex items-center gap-0.5 rounded-md border border-slate-700/80 bg-slate-800/80 px-1.5 py-1 font-mono text-[10px] font-semibold text-slate-200"
              >
                <FastForward className="h-3 w-3 text-sky-400" />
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
                    : 'px-2.5 py-1 text-[11px]'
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

        {/* Playback Controls (Desktop & Mobile Landscape) */}
        {!isPortraitMobile && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => setShowScorecard(true)}
              className="flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20 lg:text-[10.5px]"
              title="Open De-Biased Monte Carlo & Sim-vs.-Real-World Scorecard"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Scorecard</span>
            </button>

            {lastReview && (
              <button
                onClick={() => setActiveReview(lastReview)}
                className="flex items-center gap-1 rounded-md border border-pink-500/30 bg-pink-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-pink-300 hover:bg-pink-500/20 lg:text-[10.5px]"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                W{lastReview.week}
                <span className="hidden lg:inline"> Review</span>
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
              className={`flex items-center gap-1 rounded-md bg-sky-500 font-semibold text-slate-950 transition hover:bg-sky-400 ${
                isLandscapeMobile ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3 w-3 fill-current lg:h-3.5 lg:w-3.5" />
                  <span className="hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current lg:h-3.5 lg:w-3.5" />
                  <span className="hidden sm:inline">
                    {isFinished ? 'Replay' : 'Play'}
                  </span>
                </>
              )}
            </button>

            <button
              onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              className="flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-800/80 px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-200 hover:bg-slate-700 lg:text-[11px]"
              title="Cycle simulation speed"
            >
              <FastForward className="h-3 w-3 text-sky-400" />
              {speed}x
            </button>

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

      {/* Main Split */}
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
              ? 'h-full w-[62%]'
              : 'h-full w-[65%]'
          }`}
        >
          <OrgCanvas
            employees={employees}
            arcs={arcs}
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
              ? 'h-full w-[38%]'
              : 'h-full w-[35%]'
          }
        >
          <RightPanel
            week={simClock.week}
            arrUsd={arrUsd}
            runwayMonths={runwayMonths}
            avgMorale={avgMorale}
            activeCount={activeEmployees.length}
            totalCount={employees.length}
            messages={messages}
            deals={deals}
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
