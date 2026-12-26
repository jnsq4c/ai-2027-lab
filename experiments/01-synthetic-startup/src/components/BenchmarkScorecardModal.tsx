import React, { useState } from 'react';
import { ScenarioId } from '../types';
import { SCENARIOS } from '../data/roster';
import { SWEEP_RESULTS, StatSummary } from '../data/sweepResults';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  FlaskConical,
  HelpCircle,
  Play,
  ShieldCheck,
  Terminal,
  UserX,
  X,
  XCircle,
} from 'lucide-react';

interface BenchmarkScorecardModalProps {
  activeScenario: ScenarioId;
  onSelectScenario: (scenarioId: ScenarioId) => void;
  onClose: () => void;
}

const SCENARIO_ORDER: ScenarioId[] = [
  'baseline',
  'rto',
  'layoff_rumor',
  'blind_reviews',
  'defense_contract',
  'ai_mandate',
];

const ALIGNMENT_STYLE = {
  MATCHES: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    icon: CheckCircle2,
    label: 'MATCHES DIRECTION',
  },
  PARTIAL: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    icon: HelpCircle,
    label: 'PARTIAL MATCH',
  },
  DIVERGES: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    icon: XCircle,
    label: 'DIVERGES',
  },
} as const;

export const BenchmarkScorecardModal: React.FC<BenchmarkScorecardModalProps> = ({
  activeScenario,
  onSelectScenario,
  onClose,
}) => {
  const [tab, setTab] = useState<'benchmarks' | 'matrix' | 'verdicts'>('benchmarks');
  const [verdictScenario, setVerdictScenario] = useState<ScenarioId>(activeScenario);

  const { meta, scenarios, regimeComparison, realWorldComparisons } = SWEEP_RESULTS;

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(SWEEP_RESULTS, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `startup-sim-sweep-${meta.model}-n${meta.totalRuns}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const matchCount = realWorldComparisons.filter((c) => c.alignment === 'MATCHES').length;
  const partialCount = realWorldComparisons.filter((c) => c.alignment === 'PARTIAL').length;

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#05070c]/82 p-2 backdrop-blur-md sm:p-5">
      <div className="flex max-h-[93dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0b101b] shadow-2xl">
        {/* Top Provenance Header */}
        <div className="shrink-0 border-b border-slate-800/90 bg-[#080c15] px-4 py-3 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
                  <FlaskConical className="h-3 w-3" />
                  DE-BIASED MONTE CARLO v3 · N={meta.totalRuns}
                </span>
                <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                  {meta.mode === 'live' ? `LIVE · ${meta.model}` : 'DRY RUN'}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  {meta.totalSimulatedWeeks} sim weeks · {meta.totalApiCalls} API calls · $
                  {meta.totalCostUsd.toFixed(2)} total
                </span>
              </div>
              <h2 className="mt-1.5 text-base font-bold tracking-tight text-white sm:text-lg">
                Sim vs. Real-World Organizational Research Scorecard (6 Scenarios + Regime Elasticity)
              </h2>
              <p className="mt-0.5 text-[11.5px] text-slate-400">
                Zero outcome-hinting prompts, stripped archetype labels, switching-cost &amp; market-regime
                elasticity, and an information-asymmetric LLM CEO evaluated across {meta.seedsPerScenario}{' '}
                independent seeds per arm.
              </p>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              title="Back to Live Pixel Office"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sub-Navigation Tabs */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#060911] p-1">
              <TabButton
                active={tab === 'benchmarks'}
                onClick={() => setTab('benchmarks')}
                label={`Sim vs. Real Data (${matchCount}/${realWorldComparisons.length})`}
                icon={<ShieldCheck className="h-3.5 w-3.5" />}
              />
              <TabButton
                active={tab === 'matrix'}
                onClick={() => setTab('matrix')}
                label="6-Scenario Matrix + Regimes"
                icon={<BarChart3 className="h-3.5 w-3.5" />}
              />
              <TabButton
                active={tab === 'verdicts'}
                onClick={() => setTab('verdicts')}
                label="Emergent LLM CEO Verdicts"
                icon={<Award className="h-3.5 w-3.5" />}
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadJson}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1.5 font-mono text-[10.5px] font-medium text-slate-200 transition hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5 text-sky-400" />
                Export JSON
              </button>
              <button
                onClick={onClose}
                className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
              >
                <Play className="h-3 w-3 fill-current" />
                Back to Pixel Office
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'benchmarks' && (
            <div className="space-y-4">
              {/* Top Alignment Summary Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <SummaryPill
                  label="Empirical Alignment"
                  value={`${matchCount}/${realWorldComparisons.length} Matched`}
                  sub={
                    partialCount > 0
                      ? `${partialCount} partial · honest divergences kept`
                      : 'Honest divergences preserved'
                  }
                  accent="text-emerald-300"
                />
                <SummaryPill
                  label="Hot vs. Freeze Elasticity"
                  value={
                    regimeComparison
                      ? `${regimeComparison.hotMarket.overallQuitRatePct.mean}% → ${regimeComparison.hiringFreeze.overallQuitRatePct.mean}% quits`
                      : `${scenarios.rto.metrics.topQTotalLossPct.mean}% RTO loss`
                  }
                  sub={
                    regimeComparison
                      ? `Trapped quiet-quit: ${regimeComparison.hotMarket.disengagedRatePct.mean}% → ${regimeComparison.hiringFreeze.disengagedRatePct.mean}%`
                      : `vs ${scenarios.baseline.metrics.topQTotalLossPct.mean}% Baseline`
                  }
                  accent="text-cyan-300"
                />
                <SummaryPill
                  label="CEO Misallocation"
                  value={`${scenarios.baseline.metrics.ceoMisallocationRatePct.mean}% → ${scenarios.blind_reviews.metrics.ceoMisallocationRatePct.mean}%`}
                  sub={`Slack-only (RTO ${scenarios.rto.metrics.ceoMisallocationRatePct.mean}%) vs Blind Audit`}
                  accent="text-pink-300"
                />
                <SummaryPill
                  label="Verified Sweep Cost"
                  value={`$${meta.totalCostUsd.toFixed(2)}`}
                  sub={`$${meta.costPer24WeekRunUsd.toFixed(3)} per 24-week live run`}
                  accent="text-sky-300"
                />
              </div>

              {/* Hot Market vs. Hiring Freeze Regime Comparison Strip */}
              {regimeComparison && (
                <div className="rounded-xl border border-cyan-500/30 bg-[#0b1322] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-cyan-300">
                      Macro Labor-Market Elasticity (Same RTO &amp; Layoff Shocks: Hot Market vs. Hiring Freeze)
                    </div>
                    <span className="font-mono text-[9.5px] text-slate-400">
                      n={regimeComparison.hotMarket.n} Hot vs. n={regimeComparison.hiringFreeze.n} Freeze
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-2.5 font-mono">
                      <div className="text-[10px] font-bold text-amber-300">
                        🔥 HOT MARKET (Brain Drain Regime)
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-2 text-[10.5px]">
                        <div>
                          <div className="text-[9px] text-slate-400">QUITS</div>
                          <div className="font-bold text-amber-200">
                            {regimeComparison.hotMarket.overallQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-400">TOP-Q QUITS</div>
                          <div className="font-bold text-rose-300">
                            {regimeComparison.hotMarket.topQQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-400">TRAPPED</div>
                          <div className="font-bold text-indigo-300">
                            {regimeComparison.hotMarket.disengagedRatePct.mean}%
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/15 p-2.5 font-mono">
                      <div className="text-[10px] font-bold text-cyan-300">
                        ❄️ HIRING FREEZE (Trapped Quiet-Quitting Regime)
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-2 text-[10.5px]">
                        <div>
                          <div className="text-[9px] text-slate-400">QUITS</div>
                          <div className="font-bold text-emerald-300">
                            {regimeComparison.hiringFreeze.overallQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-400">TOP-Q QUITS</div>
                          <div className="font-bold text-slate-200">
                            {regimeComparison.hiringFreeze.topQQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-400">TRAPPED</div>
                          <div className="font-bold text-indigo-200">
                            {regimeComparison.hiringFreeze.disengagedRatePct.mean}%
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Empirical Benchmark Comparison Cards */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {realWorldComparisons.map((item) => {
                  const style = ALIGNMENT_STYLE[item.alignment];
                  const Icon = style.icon;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0e1422] p-3.5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[13px] font-bold leading-snug text-white">
                            {item.claim}
                          </h3>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${style.badge}`}
                          >
                            <Icon className="h-3 w-3" />
                            {style.label}
                          </span>
                        </div>

                        <div className="mt-2.5 rounded-lg border border-slate-800/80 bg-[#090d17] p-2.5">
                          <div className="font-mono text-[9.5px] uppercase tracking-wider text-sky-400">
                            Our De-Biased LLM Sweep ({item.simMetricLabel})
                          </div>
                          <div className="mt-1 font-mono text-[11.5px] font-semibold text-slate-100">
                            {item.simObserved}
                          </div>
                        </div>

                        <div className="mt-2.5">
                          <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
                            Published Real-World Evidence
                          </div>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-slate-300">
                            {item.realWorldFinding}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 border-t border-slate-800/70 pt-2 font-mono text-[10px] text-slate-400">
                        Source: {item.realWorldSource}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Anti-Slop Methodology Controls */}
              <div className="rounded-xl border border-slate-800/90 bg-[#090d16] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    De-Biasing Controls Enforced in Headless Runner
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                    <Terminal className="h-3 w-3 text-sky-400" />
                    <code>{meta.cliCommand}</code>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {meta.controls.map((ctrl, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded-lg border border-slate-800/70 bg-[#0d1220] px-2.5 py-1.5 text-[11px] text-slate-300"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                      <span>{ctrl}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'matrix' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {SCENARIO_ORDER.map((scId) => {
                  const sc = scenarios[scId];
                  if (!sc) return null;
                  const cfg = SCENARIOS[scId];
                  const m = sc.metrics;
                  return (
                    <div
                      key={scId}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 ${
                        activeScenario === scId
                          ? 'border-sky-500/50 bg-[#101829]'
                          : 'border-slate-800/90 bg-[#0d1320]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: cfg.accentColor }}
                            />
                            <h3 className="text-[13px] font-bold text-white">{sc.label}</h3>
                          </div>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300">
                            n={sc.n}
                          </span>
                        </div>

                        <p className="mt-1.5 line-clamp-3 text-[10.5px] leading-snug text-slate-400">
                          {sc.policyMemo}
                        </p>

                        <div className="mt-3 space-y-2.5">
                          <MetricDistBar
                            label="Top-Q Builder Loss (Quit+Cut)"
                            stat={m.topQTotalLossPct}
                            unit="%"
                            maxScale={100}
                            barClass="bg-amber-400"
                          />
                          {m.disengagedRatePct && (
                            <MetricDistBar
                              label="Trapped Quiet-Quitting"
                              stat={m.disengagedRatePct}
                              unit="%"
                              maxScale={60}
                              barClass="bg-indigo-400"
                            />
                          )}
                          <MetricDistBar
                            label="Performative Broadcast"
                            stat={m.performativeSharePct}
                            unit="%"
                            maxScale={60}
                            barClass="bg-pink-400"
                          />
                          <MetricDistBar
                            label="Metric Gaming (Goodhart)"
                            stat={m.metricGamingSharePct}
                            unit="%"
                            maxScale={35}
                            barClass="bg-violet-400"
                          />
                          <MetricDistBar
                            label="CEO Misallocation Rate"
                            stat={m.ceoMisallocationRatePct}
                            unit="%"
                            maxScale={100}
                            barClass={
                              m.ceoMisallocationRatePct.mean > 45
                                ? 'bg-rose-500'
                                : 'bg-emerald-400'
                            }
                          />
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-slate-800/80 pt-2.5 font-mono text-[10px]">
                          <div className="rounded bg-slate-900/90 px-2 py-1">
                            <div className="text-[9px] text-slate-500">PROMO GAP</div>
                            <div
                              className={
                                m.promotedPoliticsGap.mean > 10
                                  ? 'font-bold text-pink-400'
                                  : m.promotedPoliticsGap.mean < -10
                                  ? 'font-bold text-emerald-400'
                                  : 'font-bold text-slate-200'
                              }
                            >
                              {m.promotedPoliticsGap.mean >= 0 ? '+' : ''}
                              {m.promotedPoliticsGap.mean} (±{m.promotedPoliticsGap.sd})
                            </div>
                          </div>
                          <div className="rounded bg-slate-900/90 px-2 py-1">
                            <div className="text-[9px] text-slate-500">END ARR</div>
                            <div className="font-bold text-emerald-300">
                              ${(m.finalArrUsd.mean / 1_000_000).toFixed(2)}M
                            </div>
                          </div>
                          <div className="rounded bg-slate-900/90 px-2 py-1">
                            <div className="text-[9px] text-slate-500">BRAIN DRAIN</div>
                            <div className="font-bold text-amber-300">
                              {m.brainDrainSpreadPct.mean >= 0 ? '+' : ''}
                              {m.brainDrainSpreadPct.mean} pp
                            </div>
                          </div>
                          <div className="rounded bg-slate-900/90 px-2 py-1">
                            <div className="text-[9px] text-slate-500">END MORALE</div>
                            <div className="font-bold text-sky-300">
                              {m.finalAvgMorale.mean}%
                            </div>
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          onSelectScenario(scId);
                          onClose();
                        }}
                        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-sky-500/50 hover:bg-sky-500/15 hover:text-sky-200"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Watch Live in Pixel Office
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'verdicts' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {SCENARIO_ORDER.map((scId) => (
                    <button
                      key={scId}
                      onClick={() => setVerdictScenario(scId)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                        verdictScenario === scId
                          ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/45'
                          : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {scenarios[scId].label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  {scenarios[verdictScenario].blindAudit
                    ? 'Audit Committee saw ONLY anonymized output & ARR (no names/Slack)'
                    : 'CEO Agent saw ONLY public Slack & CRM (hidden actual output withheld)'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {scenarios[verdictScenario].sampleDecisions.map((d, idx) => (
                  <div
                    key={`${d.seed}-${d.week}-${d.employeeId}-${idx}`}
                    className={`rounded-xl border p-3 ${
                      d.misallocated
                        ? 'border-pink-500/40 bg-pink-500/5'
                        : 'border-slate-800/90 bg-[#0e1422]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          {d.verdict === 'promoted' ? (
                            <Award className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <UserX className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          <span className="text-xs font-bold text-white">{d.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {d.role}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[9.5px]">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                            Seed #{d.seed} · W{d.week}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                              d.verdict === 'promoted'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {d.verdict}
                          </span>
                          {d.misallocated && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-pink-500/20 px-1.5 py-0.5 font-bold text-pink-300">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              MISALLOCATED
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right font-mono text-[10px]">
                        <div className="text-emerald-300">Out {d.output}</div>
                        <div className="text-pink-300">Vis {d.visibility}</div>
                      </div>
                    </div>

                    <p className="mt-2 text-[11px] leading-snug text-slate-300">
                      “{d.rationale}”
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const TabButton: React.FC<{
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}> = ({ active, onClick, label, icon }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
      active
        ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-600/80'
        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

const SummaryPill: React.FC<{
  label: string;
  value: string;
  sub: string;
  accent: string;
}> = ({ label, value, sub, accent }) => (
  <div className="rounded-xl border border-slate-800/90 bg-[#0d1320] px-3 py-2">
    <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">{label}</div>
    <div className={`mt-0.5 font-mono text-sm font-bold ${accent}`}>{value}</div>
    <div className="mt-0.5 text-[10px] text-slate-500">{sub}</div>
  </div>
);

const MetricDistBar: React.FC<{
  label: string;
  stat: StatSummary;
  unit: string;
  maxScale: number;
  barClass: string;
}> = ({ label, stat, unit, maxScale, barClass }) => (
  <div>
    <div className="mb-0.5 flex items-baseline justify-between text-[10.5px]">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono font-semibold text-slate-100">
        {stat.mean}
        {unit}{' '}
        <span className="text-[9.5px] font-normal text-slate-500">
          ±{stat.sd}
        </span>
      </span>
    </div>
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
      <div
        className={`h-full rounded-full ${barClass}`}
        style={{ width: `${Math.max(2, Math.min(100, (stat.mean / maxScale) * 100))}%` }}
      />
    </div>
  </div>
);
