import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AgentTurn,
  CrmDeal,
  Employee,
  ExecReviewReport,
  MessageArc,
  ScenarioId,
  SimulationCost,
  SlackMessage,
} from './types';
import {
  createInitialDeals,
  createInitialEmployees,
  SCENARIOS,
} from './data/roster';
import { generateDemoWeekTurns } from './engine/demoSimulator';
import { runExecReview } from './engine/reviewEngine';
import { estimateTurnCostUsd, MODEL_ID } from './engine/cost';
import { OrgCanvas } from './components/OrgCanvas';
import { RightPanel } from './components/RightPanel';
import { ReviewOverlay } from './components/ReviewOverlay';
import {
  FastForward,
  FileCheck2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

const INITIAL_ARR = 4_200_000;
const INITIAL_RUNWAY = 18.5;
const TOTAL_WEEKS = 24;

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function App() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('baseline');
  const [week, setWeek] = useState(0);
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
  const [hasLiveKey, setHasLiveKey] = useState(false);

  const [cost, setCost] = useState<SimulationCost>({
    promptTokens: 0,
    outputTokens: 0,
    estimatedUsd: 0,
    apiCalls: 0,
    mode: 'demo',
    modelName: MODEL_ID,
  });

  // Refs for clean async timers without stale closures
  const employeesRef = useRef(employees);
  const arrRef = useRef(arrUsd);
  const runwayRef = useRef(runwayMonths);
  const weekRef = useRef(week);
  const scenarioRef = useRef(scenarioId);
  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef(speed);
  const hasLiveKeyRef = useRef(hasLiveKey);
  const runGenerationRef = useRef(0);
  const isTickRunningRef = useRef(false);

  employeesRef.current = employees;
  arrRef.current = arrUsd;
  runwayRef.current = runwayMonths;
  weekRef.current = week;
  scenarioRef.current = scenarioId;
  isPlayingRef.current = isPlaying;
  speedRef.current = speed;
  hasLiveKeyRef.current = hasLiveKey;

  // Check if GEMINI_API_KEY is available on the dev server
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

  const resetSimulation = useCallback((nextScenario: ScenarioId) => {
    runGenerationRef.current += 1;
    isTickRunningRef.current = false;
    setScenarioId(nextScenario);
    scenarioRef.current = nextScenario;
    setWeek(0);
    weekRef.current = 0;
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
  }, []);

  const applySingleTurn = useCallback((turn: AgentTurn, currentWeek: number) => {
    const now = performance.now();
    const emps = employeesRef.current;
    const sender = emps.find((e) => e.id === turn.employee_id);
    if (!sender || sender.status === 'fired' || sender.status === 'quit') return;

    const target =
      emps.find((e) => e.id === turn.target_id && e.id !== sender.id) ??
      emps.find((e) => e.id === 'e01' && e.id !== sender.id) ??
      emps[0];

    // 1. Spawn animated canvas arc
    const newArc: MessageArc = {
      id: `${currentWeek}-${sender.id}-${now}-${Math.random().toString(36).slice(2, 6)}`,
      fromId: sender.id,
      toId: target.id,
      channel: turn.channel,
      action: turn.action,
      createdAt: now,
      durationMs: Math.max(950, 1850 / speedRef.current),
    };
    setArcs((prev) => [
      ...prev.filter((a) => now - a.createdAt < a.durationMs + 200),
      newArc,
    ]);

    // 2. Append to Live Slack feed
    const slackMsg: SlackMessage = {
      id: newArc.id,
      week: currentWeek,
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
      timestamp: `W${currentWeek}`,
    };
    setMessages((prev) => [slackMsg, ...prev].slice(0, 80));

    // 3. Update employee hidden output, visibility, morale, and recent logs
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
              week: currentWeek,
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

    // 4. Advance CRM pipeline & ARR if deal_delta != 0
    if (turn.deal_delta !== 0) {
      setDeals((prev) => {
        const openDeals = prev.filter(
          (d) => d.stage !== 'Closed Won' && d.stage !== 'Churned'
        );
        if (openDeals.length === 0) return prev;
        const owned =
          openDeals.find((d) => d.ownerId === sender.id) ??
          openDeals[currentWeek % openDeals.length];

        return prev.map((d) => {
          if (d.id !== owned.id) return d;
          const progressStep = turn.deal_delta > 0 ? Math.min(22, Math.max(6, Math.round(turn.deal_delta / 3000))) : -12;
          const nextProg = clamp(d.progress + progressStep, 0, 100);
          let nextStage = d.stage;
          if (nextProg >= 100) {
            nextStage = 'Closed Won';
          } else if (nextProg <= 5) {
            nextStage = 'Churned';
          } else if (nextProg >= 65) {
            nextStage = 'Negotiation';
          } else if (nextProg >= 38) {
            nextStage = 'Demo';
          } else {
            nextStage = 'Prospecting';
          }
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
  }, []);

  const executeWeekTick = useCallback(async () => {
    if (isTickRunningRef.current) return;
    const nextWeek = weekRef.current + 1;
    if (nextWeek > TOTAL_WEEKS) {
      setIsPlaying(false);
      return;
    }

    isTickRunningRef.current = true;
    const gen = runGenerationRef.current;
    const activeScenario = scenarioRef.current;

    setWeek(nextWeek);
    weekRef.current = nextWeek;

    let turns: AgentTurn[] = [];
    let promptTokens = 0;
    let outputTokens = 0;
    let usedMode: 'live' | 'demo' = 'demo';

    if (hasLiveKeyRef.current) {
      try {
        const resp = await fetch('/api/tick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            week: nextWeek,
            scenario: SCENARIOS[activeScenario],
            employees: employeesRef.current,
            arrUsd: arrRef.current,
            runwayMonths: runwayRef.current,
          }),
        });
        const data = await resp.json();
        if (data.mode === 'live' && Array.isArray(data.turns) && data.turns.length > 0) {
          turns = data.turns;
          promptTokens = data.promptTokens ?? 1300;
          outputTokens = data.outputTokens ?? 750;
          usedMode = 'live';
        }
      } catch {
        // Fallback to deterministic demo engine below
      }
    }

    if (turns.length === 0) {
      const demo = generateDemoWeekTurns(employeesRef.current, nextWeek, activeScenario);
      turns = demo.turns;
      promptTokens = demo.promptTokens;
      outputTokens = demo.outputTokens;
      usedMode = 'demo';
    }

    if (runGenerationRef.current !== gen) {
      isTickRunningRef.current = false;
      return;
    }

    setCost((prev) => {
      const p = prev.promptTokens + promptTokens;
      const o = prev.outputTokens + outputTokens;
      return {
        ...prev,
        promptTokens: p,
        outputTokens: o,
        estimatedUsd: estimateTurnCostUsd(p, o),
        apiCalls: prev.apiCalls + 1,
        mode: usedMode,
      };
    });

    // Slight weekly runway burn offset by ARR growth
    setRunwayMonths((prev) => {
      const arrLift = arrRef.current > 5_200_000 ? 0.08 : 0;
      const next = clamp(prev - 0.23 + arrLift, 3.0, 24.0);
      runwayRef.current = next;
      return next;
    });

    // Stream each agent turn smoothly onto the Canvas & Slack feed
    const stepDelayMs = Math.max(120, Math.round(310 / speedRef.current));
    for (let i = 0; i < turns.length; i++) {
      if (runGenerationRef.current !== gen) {
        isTickRunningRef.current = false;
        return;
      }
      applySingleTurn(turns[i], nextWeek);
      if (i < turns.length - 1) {
        await new Promise((r) => setTimeout(r, stepDelayMs));
      }
    }

    // Check for Week 12 or Week 24 Exec Review
    if (runGenerationRef.current === gen && (nextWeek === 12 || nextWeek === 24)) {
      const { updatedEmployees, report } = runExecReview(
        employeesRef.current,
        nextWeek,
        activeScenario
      );
      setEmployees(updatedEmployees);
      employeesRef.current = updatedEmployees;
      setLastReview(report);
      setActiveReview(report);
      setIsPlaying(false);
      isPlayingRef.current = false;
    }

    isTickRunningRef.current = false;
  }, [applySingleTurn]);

  // Auto-run simulation loop (starts immediately on Frame 1!)
  useEffect(() => {
    if (!isPlaying || activeReview) return;
    if (week >= TOTAL_WEEKS) {
      setIsPlaying(false);
      return;
    }

    const delay = week === 0 ? 180 : Math.max(350, Math.round(950 / speed));
    const timer = window.setTimeout(() => {
      executeWeekTick();
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isPlaying, week, speed, activeReview, executeWeekTick]);

  const activeEmployees = employees.filter(
    (e) => e.status === 'active' || e.status === 'promoted'
  );
  const avgMorale =
    activeEmployees.length > 0
      ? activeEmployees.reduce((sum, e) => sum + e.morale, 0) / activeEmployees.length
      : 0;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#090b10] text-slate-100">
      {/* Clean 16:9 Top Bar with 1-Click Scenario Toggles & Playback Controls */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800/90 bg-[#0b0e16] px-4">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 ring-1 ring-sky-400/40">
            <Sparkles className="h-4 w-4 text-sky-400" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-white">
                STARTUP SIM
              </span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-slate-300">
                SERIES A · 25 AGENTS
              </span>
            </div>
          </div>
        </div>

        {/* 4 Preset Scenario 1-Click Rule Toggles */}
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-800/90 bg-[#080a10] p-1">
          {(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => {
            const sc = SCENARIOS[id];
            const active = scenarioId === id;
            return (
              <button
                key={id}
                onClick={() => resetSimulation(id)}
                title={sc.description}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-600/80'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                <span
                  className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: sc.accentColor }}
                />
                {sc.label}
              </button>
            );
          })}
        </div>

        {/* Playback Controls */}
        <div className="flex items-center gap-1.5">
          {lastReview && (
            <button
              onClick={() => setActiveReview(lastReview)}
              className="flex items-center gap-1 rounded-md border border-pink-500/30 bg-pink-500/10 px-2 py-1 font-mono text-[10.5px] font-semibold text-pink-300 hover:bg-pink-500/20"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              W{lastReview.week} Review
            </button>
          )}

          <button
            onClick={() => {
              if (week >= TOTAL_WEEKS) {
                resetSimulation(scenarioId);
              } else {
                setIsPlaying((p) => !p);
              }
            }}
            className="flex items-center gap-1 rounded-md bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5 fill-current" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                {week >= TOTAL_WEEKS ? 'Replay' : 'Play'}
              </>
            )}
          </button>

          <button
            onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
            className="flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-800/80 px-2 py-1 font-mono text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
            title="Cycle simulation speed"
          >
            <FastForward className="h-3 w-3 text-sky-400" />
            {speed}x
          </button>

          <button
            onClick={() => resetSimulation(scenarioId)}
            className="rounded-md border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Reset simulation"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main 65% Left Canvas / 35% Right Feed Split */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <section className="relative h-full w-[65%]">
          <OrgCanvas
            employees={employees}
            arcs={arcs}
            selectedId={selectedId}
            onSelectEmployee={setSelectedId}
            week={week}
            isPlaying={isPlaying && !activeReview}
            speed={speed}
            scenarioLabel={SCENARIOS[scenarioId].label}
          />
        </section>

        <section className="h-full w-[35%]">
          <RightPanel
            week={week}
            arrUsd={arrUsd}
            runwayMonths={runwayMonths}
            avgMorale={avgMorale}
            activeCount={activeEmployees.length}
            totalCount={employees.length}
            messages={messages}
            deals={deals}
            cost={cost}
            onSelectEmployee={setSelectedId}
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
      </main>
    </div>
  );
}

export default App;
