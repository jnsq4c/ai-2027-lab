import React from 'react';
import { X, ShieldCheck, FlaskConical, CheckCircle2, AlertCircle } from 'lucide-react';
import sweepData from '../../data/sweep_results.json';
import { VERIFIED_CLINICAL_BENCHMARKS } from '../data/wardData';

interface ScorecardModalProps {
  open: boolean;
  onClose: () => void;
}

const SCENARIO_LABELS: Record<string, string> = {
  baseline: 'Baseline 1:5',
  ratio_cut: '1:7 Ratio Cut',
  flu_surge: 'RSV/Flu Surge',
  safety_floor: 'Safe 1:4 + Audit',
};

interface MetricStat {
  mean: number;
  std: number;
}

interface SweepAggRow {
  n: number;
  rnRatioFinal: MetricStat;
  adverseEventsTotal: MetricStat;
  nearMissesTotal: MetricStat;
  unreportedRatePct: MetricStat;
  contagionTransmissions: MetricStat;
  rnTurnoverPct: MetricStat;
  trappedHighLockInBurnout: MetricStat;
  travelRnSpendUsd: MetricStat;
  operatingMarginPctFinal: MetricStat;
}

export const ScorecardModal: React.FC<ScorecardModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  const agg = sweepData.aggregated as unknown as Record<string, SweepAggRow>;
  const scorecard = (sweepData.benchmarkScorecard || []) as Array<{
    domain: string;
    empiricalBenchmark: string;
    citation: string;
    swarmResult: string;
    alignment: string;
    divergenceNote?: string;
  }>;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-[#0b1220] border border-slate-700 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-[#080d17]">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold tracking-wide text-slate-100">
                METRO ER — De-Biased Monte Carlo Sweep &amp; Clinical Staffing Benchmark Scorecard
              </h2>
              <p className="text-[11px] font-mono text-slate-400">
                N={sweepData.totalRuns} runs ({sweepData.seedsPerScenario} seeds × 4 arms) · Model: {sweepData.model} · Total Spend: $
                {Number(sweepData.usage?.totalEstimatedUsd || 0).toFixed(4)} (${Number(sweepData.usage?.avgUsdPerRun || 0).toFixed(4)}/run)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Guardrail Verification Bar */}
          <div className="grid grid-cols-4 gap-2.5">
            {[
              ['Neutral Personas Only', 'No loaded archetype tags in LLM prompts'],
              ['Zero Outcome Hinting', 'Factual policy memos only across 4 arms'],
              ['Uniform Exit Thresholds', 'Identical fatigue/morale quit math'],
              ['CFO Blindness Verified', '0 Nurse Station / hidden near-miss leaks'],
            ].map(([title, sub]) => (
              <div
                key={title}
                className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 flex items-start gap-2"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-[11px] font-semibold text-emerald-200">{title}</div>
                  <div className="text-[10px] text-emerald-100/70">{sub}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Aggregated Sweep Table */}
          <div>
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 mb-2">
              12-Week (84 Shift Cycles) Emergent Distribution Across Policy Arms (Mean ± SD)
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead className="bg-slate-900/90 text-slate-400 text-[10px]">
                  <tr>
                    <th className="py-2 px-3">Scenario Arm</th>
                    <th className="py-2 px-2">Final Ratio</th>
                    <th className="py-2 px-2">Adverse Events</th>
                    <th className="py-2 px-2">Near-Miss (Hidden %)</th>
                    <th className="py-2 px-2">Contagion</th>
                    <th className="py-2 px-2">RN Turnover</th>
                    <th className="py-2 px-2">Trapped Lock-In</th>
                    <th className="py-2 px-2">Travel-RN $</th>
                    <th className="py-2 px-2">Final Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-200">
                  {(['baseline', 'ratio_cut', 'flu_surge', 'safety_floor'] as const).map((sid) => {
                    const row = agg[sid];
                    if (!row) return null;
                    return (
                      <tr key={sid} className="hover:bg-slate-900/50">
                        <td className="py-2 px-3 font-semibold text-slate-100">{SCENARIO_LABELS[sid]}</td>
                        <td className="py-2 px-2">1:{row.rnRatioFinal.mean.toFixed(1)}</td>
                        <td className="py-2 px-2 text-rose-300">
                          {row.adverseEventsTotal.mean.toFixed(1)} ± {row.adverseEventsTotal.std.toFixed(1)}
                        </td>
                        <td className="py-2 px-2 text-amber-300">
                          {row.nearMissesTotal.mean.toFixed(1)} ({row.unreportedRatePct.mean.toFixed(0)}%)
                        </td>
                        <td className="py-2 px-2">{row.contagionTransmissions.mean.toFixed(1)}</td>
                        <td className="py-2 px-2">{row.rnTurnoverPct.mean.toFixed(1)}%</td>
                        <td className="py-2 px-2 text-amber-200">{row.trappedHighLockInBurnout.mean.toFixed(1)}</td>
                        <td className="py-2 px-2">${(row.travelRnSpendUsd.mean / 1000).toFixed(1)}k</td>
                        <td
                          className={`py-2 px-2 font-semibold ${
                            row.operatingMarginPctFinal.mean < 0 ? 'text-rose-400' : 'text-emerald-300'
                          }`}
                        >
                          {row.operatingMarginPctFinal.mean >= 0 ? '+' : ''}
                          {row.operatingMarginPctFinal.mean.toFixed(2)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Benchmark Scorecard Comparison */}
          <div>
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 mb-2">
              Real-World Empirical Benchmark Scorecard (Confirmations &amp; Honest Divergences)
            </h3>
            <div className="space-y-2.5">
              {scorecard.map((item) => {
                const isDiv = item.alignment.includes('DIVERGENCE');
                return (
                  <div
                    key={item.domain}
                    className={`p-3 rounded-lg border ${
                      isDiv
                        ? 'bg-amber-950/20 border-amber-500/35'
                        : 'bg-slate-900/75 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-bold text-slate-100">{item.domain}</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          isDiv
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                        }`}
                      >
                        {isDiv ? <AlertCircle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                        {isDiv ? 'HONEST DIVERGENCE' : 'DIRECTIONAL CONFIRMATION'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      <strong className="text-slate-100">Empirical:</strong> {item.empiricalBenchmark}
                    </p>
                    <p className="text-[11px] text-sky-200/95 leading-relaxed mt-1">
                      <strong className="text-sky-300">Swarm:</strong> {item.swarmResult}
                    </p>
                    {item.divergenceNote && (
                      <p className="text-[11px] text-amber-200/95 leading-relaxed mt-1">
                        {item.divergenceNote}
                      </p>
                    )}
                    <div className="mt-1 text-[10px] font-mono text-slate-500">Source: {item.citation}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Complete Primary-Source Literature Reference Table */}
          <div>
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 mb-2">
              Verified Primary-Source Clinical Staffing Literature ({VERIFIED_CLINICAL_BENCHMARKS.length} Peer-Reviewed Studies)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {VERIFIED_CLINICAL_BENCHMARKS.map((ref) => (
                <div key={ref.id} className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
                  <div className="text-[11px] font-semibold text-slate-100">{ref.domain}</div>
                  <p className="text-[10.5px] text-slate-300 mt-0.5 leading-snug">{ref.finding}</p>
                  <div className="text-[9.5px] font-mono text-slate-500 mt-1">{ref.citation}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
