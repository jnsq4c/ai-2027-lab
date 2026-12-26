import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  Eye,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Zap,
  ShieldAlert,
} from 'lucide-react';
import { SCENARIO_LIST } from './data/wardData';
import { useWardSim, type PlaybackSpeed } from './engine/useWardSim';
import { WardCanvas } from './components/WardCanvas';
import { RightPanel, type RightTab } from './components/RightPanel';
import { ScorecardModal } from './components/ScorecardModal';

const SPEEDS: PlaybackSpeed[] = [1, 5, 20, 60];

export function App() {
  const sim = useWardSim();
  const [rightTab, setRightTab] = useState<RightTab>('comms');
  const [xrayMode, setXrayMode] = useState<boolean>(true);
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [scorecardOpen, setScorecardOpen] = useState<boolean>(false);

  const selectedStaff = sim.staff.find((s) => s.id === selectedStaffId) || null;
  const activeCount = sim.staff.filter((s) => s.status === 'active').length;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#080d14] text-slate-100 overflow-hidden">
      {/* TOP BAR (Optimized for 1920x1080 16:9 Screen Recording) */}
      <header className="h-12 px-3 flex items-center justify-between gap-3 bg-[#090f1c] border-b border-slate-800/90 shrink-0">
        {/* Brand + Scenario Policy Toggles */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/40 flex items-center justify-center">
              <Activity className="w-4 h-4 text-rose-400" />
            </div>
            <div className="leading-tight">
              <div className="text-xs font-bold tracking-wider text-slate-100 font-mono">
                METRO ER <span className="text-rose-400">· WARD SIM</span>
              </div>
              <div className="text-[9.5px] text-slate-400 font-mono">
                24-Bed Shift-Work &amp; Clinical Safety Swarm
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-slate-800 shrink-0" />

          {/* 4 De-Biased Policy Scenario Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {SCENARIO_LIST.map((sc) => {
              const active = sim.scenarioId === sc.id;
              return (
                <button
                  key={sc.id}
                  onClick={() => sim.selectScenario(sc.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold whitespace-nowrap transition-all border ${
                    active
                      ? sc.id === 'safety_floor'
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60 shadow-sm'
                        : sc.id === 'ratio_cut' || sc.id === 'flu_surge'
                        ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 shadow-sm'
                        : 'bg-sky-500/20 text-sky-200 border-sky-400/60 shadow-sm'
                      : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  {sc.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Controls: X-Ray Mode, Playback, Scorecard */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setXrayMode((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border transition-all ${
              xrayMode
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/70 shadow-[0_0_12px_rgba(34,211,238,0.22)]'
                : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
            title="Reveal hidden fatigue heat halos, contagion rings, and CFO-blind unreported near-misses"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>X-RAY SAFETY {xrayMode ? 'ON' : 'OFF'}</span>
          </button>

          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-md p-0.5">
            <button
              onClick={() => sim.setIsPlaying((p) => !p)}
              className="p-1.5 rounded text-slate-200 hover:bg-slate-800"
              title={sim.isPlaying ? 'Pause' : 'Play'}
            >
              {sim.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                onClick={() => sim.setSpeed(sp)}
                className={`px-1.5 py-1 rounded text-[10px] font-mono font-bold ${
                  sim.speed === sp ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {sp}x
              </button>
            ))}
            <button
              onClick={sim.reset}
              className="p-1.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800"
              title="Reset 12-week run"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={() => setScorecardOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold bg-emerald-500/15 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/25 transition-colors"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Scorecard</span>
          </button>
        </div>
      </header>

      {/* MAIN 16:9 SPLIT WORKSPACE (~64% Canvas Left / ~36% Tabbed Clinical Panel Right) */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT ~64%: HTML5 CANVAS HOSPITAL FLOORPLAN + CORNER HUD */}
        <section className="relative w-[64%] h-full flex flex-col bg-[#060a14] overflow-hidden">
          <div className="flex-1 relative min-h-0">
            <WardCanvas
              staff={sim.staff}
              beds={sim.beds}
              arcs={sim.arcs}
              kpis={sim.kpis}
              shift={sim.shift}
              clockMinutes={sim.shiftMinutes}
              xrayMode={xrayMode}
              selectedStaffId={selectedStaffId}
              onSelectStaff={(id) => {
                setSelectedStaffId(id);
                if (id) setRightTab('roster');
              }}
            />

            {/* TOP-LEFT CORNER RUNTIME HUD / PARAMETER BADGE (Anti-Slop Verifiable Telemetry) */}
            <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 pointer-events-auto">
              {/* Clickable REPLAY $0 / LIVE API Pill */}
              <button
                onClick={sim.toggleMode}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-mono font-bold border backdrop-blur-md transition-all ${
                  sim.telemetry.mode === 'live'
                    ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/70 shadow-sm'
                    : 'bg-slate-900/90 text-sky-200 border-sky-400/50 hover:border-sky-300'
                }`}
                title="Click to toggle between $0.00 Pre-Baked Frontier Replays and Live Gemini API"
              >
                <Zap className="w-3 h-3" />
                <span>{sim.telemetry.mode === 'live' ? 'LIVE API' : 'REPLAY $0'}</span>
              </button>

              <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-950/85 border border-slate-700/80 backdrop-blur-md text-[10.5px] font-mono text-slate-200">
                <Cpu className="w-3 h-3 text-slate-400" />
                <span>{sim.telemetry.activeModel}</span>
                <span className="text-slate-600">|</span>
                <span className="flex items-center gap-1 text-sky-300">
                  {sim.shift === 'NIGHT' ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3 text-amber-300" />}
                  W{String(sim.week).padStart(2, '0')}/12 · C{String(sim.cycle).padStart(2, '0')}/84 · {sim.shift} {sim.clockLabel}
                </span>
                <span className="text-slate-600">|</span>
                <span>{activeCount}/24 staff</span>
                <span className="text-slate-600">|</span>
                <span
                  className={
                    sim.kpis.rnRatio >= 6.5
                      ? 'text-rose-400 font-bold'
                      : sim.kpis.rnRatio >= 5.5
                      ? 'text-amber-300 font-bold'
                      : 'text-emerald-400 font-bold'
                  }
                >
                  1:{sim.kpis.rnRatio.toFixed(1)} RN
                </span>
                <span className="text-slate-600">|</span>
                <span className="text-emerald-300 font-semibold">
                  ${sim.telemetry.estimatedUsd.toFixed(sim.telemetry.mode === 'live' ? 4 : 2)}
                </span>
              </div>
            </div>

            {sim.telemetry.lastError && (
              <div className="absolute top-12 left-3 px-2.5 py-1 rounded bg-amber-950/90 border border-amber-500/50 text-[10.5px] font-mono text-amber-200">
                {sim.telemetry.lastError}
              </div>
            )}

            {/* BOTTOM-LEFT ACTIVE CATALYST & LIVE CLINICAL KPI RIBBON */}
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/88 border border-slate-800/90 backdrop-blur-md">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                    WEEK {sim.week} CATALYST · {sim.activeCatalyst.title}
                  </div>
                  <div className="text-[11px] text-slate-300 truncate">
                    {sim.activeCatalyst.summary}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 text-[10.5px] font-mono shrink-0">
                <div className="text-right">
                  <div className="text-slate-500 text-[9px]">WAIT / LWBS</div>
                  <div className="text-slate-100 font-semibold">
                    {sim.kpis.edWaitMinutes}m · {sim.kpis.lwbsPct}%
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 text-[9px]">HIDDEN NM / ADV</div>
                  <div className="text-rose-300 font-semibold">
                    {sim.kpis.nearMissesUnreported} · {sim.kpis.adverseEventsTotal}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 text-[9px]">MARGIN</div>
                  <div
                    className={`font-semibold ${
                      sim.kpis.operatingMarginPct < 0 ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    {sim.kpis.operatingMarginPct >= 0 ? '+' : ''}
                    {sim.kpis.operatingMarginPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>

            {/* Selected Staff Compact Floating Pill */}
            {selectedStaff && (
              <div className="absolute top-14 right-3 w-64 p-2.5 rounded-lg bg-slate-950/95 border border-sky-500/50 shadow-xl backdrop-blur-md">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-100">{selectedStaff.name}</span>
                  <button
                    onClick={() => setSelectedStaffId(null)}
                    className="text-[10px] font-mono text-slate-400 hover:text-white"
                  >
                    ESC
                  </button>
                </div>
                <div className="text-[10.5px] text-sky-300 font-mono">
                  {selectedStaff.role} · Age {selectedStaff.age} · {selectedStaff.assignedShift}
                </div>
                <p className="text-[10.5px] text-slate-300 mt-1 leading-snug">
                  {selectedStaff.workStyle}
                </p>
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-amber-300">
                  <span>Lock-in: {selectedStaff.switchingCost} ({selectedStaff.lockInReason})</span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT ~36%: LIVE TABBED PANEL */}
        <section className="w-[36%] h-full min-h-0">
          <RightPanel
            activeTab={rightTab}
            onTabChange={setRightTab}
            wardMessages={sim.wardMessages}
            nurseStationMessages={sim.nurseStationMessages}
            safetyEvents={sim.safetyEvents}
            staff={sim.staff}
            kpis={sim.kpis}
            week6Review={sim.week6Review}
            week12Review={sim.week12Review}
            selectedStaffId={selectedStaffId}
            onSelectStaff={setSelectedStaffId}
          />
        </section>
      </main>

      <ScorecardModal open={scorecardOpen} onClose={() => setScorecardOpen(false)} />
    </div>
  );
}

export default App;
