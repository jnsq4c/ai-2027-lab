import React, { useState } from 'react';
import { MarketRegime, ScenarioId } from '../types';
import { SCENARIOS } from '../data/roster';
import { SWEEP_RESULTS, StatSummary } from '../data/sweepResults';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  Flame,
  FlaskConical,
  HelpCircle,
  Play,
  ShieldCheck,
  Snowflake,
  Terminal,
  UserX,
  X,
  XCircle,
} from 'lucide-react';

interface BenchmarkScorecardModalProps {
  activeScenario: ScenarioId;
  initialTab?: 'benchmarks' | 'matrix' | 'verdicts';
  marketRegime?: MarketRegime;
  onToggleRegime?: () => void;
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
    badge: 'bg-[#DCFCE7] text-[#15803D] border-[#B2EAC4]',
    icon: CheckCircle2,
    label: 'MATCHES DIRECTION',
  },
  PARTIAL: {
    badge: 'bg-[#FEF0D1] text-[#A15600] border-[#F2D69B]',
    icon: HelpCircle,
    label: 'PARTIAL MATCH',
  },
  DIVERGES: {
    badge: 'bg-[#FDE8E8] text-[#DC2626] border-[#F6C5C5]',
    icon: XCircle,
    label: 'DIVERGES',
  },
} as const;

export const BenchmarkScorecardModal: React.FC<BenchmarkScorecardModalProps> = ({
  activeScenario,
  initialTab = 'matrix',
  marketRegime = 'hot_market',
  onToggleRegime,
  onSelectScenario,
  onClose,
}) => {
  const [tab, setTab] = useState<'benchmarks' | 'matrix' | 'verdicts'>(initialTab);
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
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#1D1B20]/45 p-3 backdrop-blur-sm sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Empirical Scorecard Matrix and Emergent CEO Verdicts"
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-[#E4DCCE] bg-[#FBF8F3] text-[#1D1B20] shadow-[var(--md-sys-elevation-modal)]"
      >
        {/* Top Provenance Header */}
        <div className="shrink-0 border-b border-[#EAE1D3] bg-[#F7F3EC] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="m3e-mono-num inline-flex items-center gap-1 rounded-full border border-[#B2EAC4] bg-[#DCFCE7] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                  <FlaskConical className="h-3 w-3" />
                  DE-BIASED MONTE CARLO v3 · N={meta.totalRuns}
                </span>
                <span className="m3e-mono-num rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-2.5 py-0.5 text-[10px] font-semibold text-[#3B28A8]">
                  {meta.mode === 'live' ? `LIVE · ${meta.model}` : 'DRY RUN'}
                </span>
                <span className="m3e-mono-num rounded-full border border-[#E4DCCE] bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#5C554C]">
                  {meta.totalSimulatedWeeks} sim weeks · {meta.totalApiCalls} API calls · $
                  {meta.totalCostUsd.toFixed(2)} total
                </span>
              </div>
              <h2 className="m3e-headline mt-2 text-lg font-extrabold text-[#1D1B20] sm:text-xl">
                Empirical Scorecard Matrix &amp; Emergent CEO Verdicts
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[#6B6257]">
                Zero outcome-hinting prompts, stripped archetype labels, switching-cost &amp; market-regime
                elasticity, and an information-asymmetric LLM CEO evaluated across {meta.seedsPerScenario}{' '}
                independent seeds per arm.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 text-[#6B6257] transition hover:bg-[#EAE2D6] hover:text-[#1D1B20]"
              title="Back to Live Pixel Office"
              aria-label="Close scorecard modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sub-Navigation Tabs + Regime Toggle + Actions */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-full border border-[#E4DCCE] bg-[#F2ECE2] p-1">
              <TabButton
                active={tab === 'matrix'}
                onClick={() => setTab('matrix')}
                label="Scenario Matrix"
                icon={<BarChart3 className="h-3.5 w-3.5" />}
              />
              <TabButton
                active={tab === 'verdicts'}
                onClick={() => setTab('verdicts')}
                label="Emergent CEO Verdicts"
                icon={<Award className="h-3.5 w-3.5" />}
              />
              <TabButton
                active={tab === 'benchmarks'}
                onClick={() => setTab('benchmarks')}
                label={`Real-World Data (${matchCount}/${realWorldComparisons.length})`}
                icon={<ShieldCheck className="h-3.5 w-3.5" />}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onToggleRegime && (
                <button
                  type="button"
                  onClick={onToggleRegime}
                  className={`m3e-mono-num inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10.5px] font-bold transition ${
                    marketRegime === 'hot_market'
                      ? 'border-[#F2D69B] bg-[#FEF0D1] text-[#8C4A00] hover:bg-[#FDE5B2]'
                      : 'border-[#DCD4FA] bg-[#EFEAFF] text-[#3B28A8] hover:bg-[#E4DCFF]'
                  }`}
                  title="Toggle macro labor market regime for the live simulation"
                >
                  {marketRegime === 'hot_market' ? (
                    <>
                      <Flame className="h-3.5 w-3.5 text-[#D97706]" />
                      <span>HOT MARKET</span>
                    </>
                  ) : (
                    <>
                      <Snowflake className="h-3.5 w-3.5 text-[#3B28A8]" />
                      <span>HIRING FREEZE</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadJson}
                className="m3e-mono-num inline-flex items-center gap-1.5 rounded-full border border-[#E4DCCE] bg-white px-3 py-1.5 text-[10.5px] font-semibold text-[#3D3832] transition hover:bg-[#F2ECE2]"
              >
                <Download className="h-3.5 w-3.5 text-[#3B28A8]" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#3B28A8] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#312092]"
              >
                <Play className="h-3 w-3 fill-current" />
                Back to Pixel Office
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="m3e-scroll min-h-0 flex-1 overflow-y-auto p-5">
          {tab === 'benchmarks' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <SummaryPill
                  label="Empirical Alignment"
                  value={`${matchCount}/${realWorldComparisons.length} Matched`}
                  sub={
                    partialCount > 0
                      ? `${partialCount} partial · honest divergences kept`
                      : 'Honest divergences preserved'
                  }
                  tone="emerald"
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
                  tone="indigo"
                />
                <SummaryPill
                  label="CEO Misallocation"
                  value={`${scenarios.baseline.metrics.ceoMisallocationRatePct.mean}% → ${scenarios.blind_reviews.metrics.ceoMisallocationRatePct.mean}%`}
                  sub={`Slack-only (RTO ${scenarios.rto.metrics.ceoMisallocationRatePct.mean}%) vs Blind Audit`}
                  tone="coral"
                />
                <SummaryPill
                  label="Verified Sweep Cost"
                  value={`$${meta.totalCostUsd.toFixed(2)}`}
                  sub={`$${meta.costPer24WeekRunUsd.toFixed(3)} per 24-week live run`}
                  tone="amber"
                />
              </div>

              {regimeComparison && (
                <div className="rounded-[22px] border border-[#DCD4FA] bg-[#F4F1FF] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="m3e-eyebrow text-[10.5px] font-bold text-[#3B28A8]">
                      Macro Labor-Market Elasticity (Hot Market vs. Hiring Freeze)
                    </div>
                    <span className="m3e-mono-num text-[10px] font-semibold text-[#5D5478]">
                      n={regimeComparison.hotMarket.n} Hot vs. n={regimeComparison.hiringFreeze.n} Freeze
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-[#F2D69B] bg-[#FEF4DB] p-3 font-mono">
                      <div className="text-[10.5px] font-bold text-[#8C4A00]">
                        🔥 HOT MARKET (Brain Drain Regime)
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <div className="text-[9px] text-[#7A5E36]">QUITS</div>
                          <div className="font-bold text-[#1D1B20]">
                            {regimeComparison.hotMarket.overallQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-[#7A5E36]">TOP-Q QUITS</div>
                          <div className="font-bold text-[#DC2626]">
                            {regimeComparison.hotMarket.topQQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-[#7A5E36]">TRAPPED</div>
                          <div className="font-bold text-[#3B28A8]">
                            {regimeComparison.hotMarket.disengagedRatePct.mean}%
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[#DCD4FA] bg-white p-3 font-mono">
                      <div className="text-[10.5px] font-bold text-[#3B28A8]">
                        ❄️ HIRING FREEZE (Trapped Quiet-Quitting Regime)
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <div className="text-[9px] text-[#6B6257]">QUITS</div>
                          <div className="font-bold text-[#15803D]">
                            {regimeComparison.hiringFreeze.overallQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-[#6B6257]">TOP-Q QUITS</div>
                          <div className="font-bold text-[#1D1B20]">
                            {regimeComparison.hiringFreeze.topQQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] text-[#6B6257]">TRAPPED</div>
                          <div className="font-bold text-[#3B28A8]">
                            {regimeComparison.hiringFreeze.disengagedRatePct.mean}%
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {realWorldComparisons.map((item) => {
                  const style = ALIGNMENT_STYLE[item.alignment];
                  const Icon = style.icon;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-[20px] border border-[#E6DEC9] bg-white p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="m3e-title text-[13.5px] font-bold leading-snug text-[#1D1B20]">
                            {item.claim}
                          </h3>
                          <span
                            className={`m3e-mono-num inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${style.badge}`}
                          >
                            <Icon className="h-3 w-3" />
                            {style.label}
                          </span>
                        </div>

                        <div className="mt-2.5 rounded-2xl border border-[#E6E0FA] bg-[#F4F1FF] p-2.5">
                          <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#3B28A8]">
                            Our De-Biased LLM Sweep ({item.simMetricLabel})
                          </div>
                          <div className="m3e-mono-num mt-1 text-[11.5px] font-bold text-[#1D1B20]">
                            {item.simObserved}
                          </div>
                        </div>

                        <div className="mt-2.5">
                          <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#7A7165]">
                            Published Real-World Evidence
                          </div>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-[#4A443C]">
                            {item.realWorldFinding}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 border-t border-[#EFE8DC] pt-2 font-mono text-[10px] text-[#7A7165]">
                        Source: {item.realWorldSource}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-[20px] border border-[#E6DEC9] bg-[#F7F3EC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#15803D]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    De-Biasing Controls Enforced in Headless Runner
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#5C554C]">
                    <Terminal className="h-3 w-3 text-[#3B28A8]" />
                    <code>{meta.cliCommand}</code>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {meta.controls.map((ctrl, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded-xl border border-[#E6DEC9] bg-white px-3 py-2 text-[11px] font-medium text-[#3D3832]"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#15803D]" />
                      <span>{ctrl}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'matrix' && (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {SCENARIO_ORDER.map((scId) => {
                const sc = scenarios[scId];
                if (!sc) return null;
                const cfg = SCENARIOS[scId];
                const m = sc.metrics;
                const isCurrent = activeScenario === scId;
                return (
                  <div
                    key={scId}
                    className={`flex flex-col justify-between rounded-[22px] border p-4 transition ${
                      isCurrent
                        ? 'border-[#3B28A8] bg-[#F4F1FF] shadow-sm'
                        : 'border-[#E6DEC9] bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: cfg.accentColor }}
                          />
                          <h3 className="m3e-title text-[14px] font-bold text-[#1D1B20]">
                            {sc.label}
                          </h3>
                        </div>
                        <span className="m3e-mono-num rounded-full bg-[#F2ECE2] px-2 py-0.5 text-[10px] font-bold text-[#5C554C]">
                          n={sc.n}
                        </span>
                      </div>

                      <p className="mt-1.5 line-clamp-3 text-[11px] leading-snug text-[#6B6257]">
                        {sc.policyMemo}
                      </p>

                      <div className="mt-3 space-y-2.5">
                        <MetricDistBar
                          label="Top-Q Builder Loss (Quit+Cut)"
                          stat={m.topQTotalLossPct}
                          unit="%"
                          maxScale={100}
                          barClass="bg-[#D97706]"
                        />
                        {m.disengagedRatePct && (
                          <MetricDistBar
                            label="Trapped Quiet-Quitting"
                            stat={m.disengagedRatePct}
                            unit="%"
                            maxScale={60}
                            barClass="bg-[#3B28A8]"
                          />
                        )}
                        <MetricDistBar
                          label="Performative Broadcast"
                          stat={m.performativeSharePct}
                          unit="%"
                          maxScale={60}
                          barClass="bg-[#A855F7]"
                        />
                        <MetricDistBar
                          label="CEO Misallocation Rate"
                          stat={m.ceoMisallocationRatePct}
                          unit="%"
                          maxScale={100}
                          barClass={
                            m.ceoMisallocationRatePct.mean > 35
                              ? 'bg-[#DC2626]'
                              : m.ceoMisallocationRatePct.mean === 0
                              ? 'bg-[#15803D]'
                              : 'bg-[#D97706]'
                          }
                        />
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-[#EFE8DC] pt-3 font-mono text-[10px]">
                        <div className="rounded-xl bg-[#F7F3EC] px-2.5 py-1.5">
                          <div className="text-[9px] text-[#7A7165]">PROMO GAP</div>
                          <div
                            className={
                              m.promotedPoliticsGap.mean > 10
                                ? 'font-bold text-[#DC2626]'
                                : m.promotedPoliticsGap.mean < -10
                                ? 'font-bold text-[#15803D]'
                                : 'font-bold text-[#1D1B20]'
                            }
                          >
                            {m.promotedPoliticsGap.mean >= 0 ? '+' : ''}
                            {m.promotedPoliticsGap.mean} (±{m.promotedPoliticsGap.sd})
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F7F3EC] px-2.5 py-1.5">
                          <div className="text-[9px] text-[#7A7165]">END ARR</div>
                          <div className="font-bold text-[#15803D]">
                            ${(m.finalArrUsd.mean / 1_000_000).toFixed(2)}M
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F7F3EC] px-2.5 py-1.5">
                          <div className="text-[9px] text-[#7A7165]">BRAIN DRAIN</div>
                          <div className="font-bold text-[#B45309]">
                            {m.brainDrainSpreadPct.mean >= 0 ? '+' : ''}
                            {m.brainDrainSpreadPct.mean} pp
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F7F3EC] px-2.5 py-1.5">
                          <div className="text-[9px] text-[#7A7165]">END MORALE</div>
                          <div className="font-bold text-[#3B28A8]">
                            {m.finalAvgMorale.mean}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectScenario(scId);
                        onClose();
                      }}
                      className={`mt-3.5 flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-[11.5px] font-bold transition ${
                        isCurrent
                          ? 'bg-[#3B28A8] text-white hover:bg-[#312092]'
                          : 'border border-[#E4DCCE] bg-[#F2ECE2] text-[#1D1B20] hover:bg-[#EAE2D6]'
                      }`}
                    >
                      <Play className="h-3 w-3 fill-current" />
                      {isCurrent ? 'Watching Live' : 'Watch Live in Pixel Office'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'verdicts' && (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {SCENARIO_ORDER.map((scId) => (
                    <button
                      key={scId}
                      type="button"
                      onClick={() => setVerdictScenario(scId)}
                      className={`m3e-channel-tab px-3 py-1.5 text-[11px] font-bold ${
                        verdictScenario === scId
                          ? ''
                          : 'border border-[#E4DCCE] bg-white text-[#5C554C] hover:bg-[#F2ECE2]'
                      }`}
                      data-active={verdictScenario === scId ? 'true' : 'false'}
                    >
                      {scenarios[scId].label}
                    </button>
                  ))}
                </div>
                <span className="m3e-mono-num rounded-full border border-[#F2D69B] bg-[#FEF0D1] px-2.5 py-1 text-[10px] font-semibold text-[#8C4A00]">
                  {scenarios[verdictScenario].blindAudit
                    ? 'Audit saw ONLY anonymized output & ARR (no names/Slack)'
                    : 'CEO saw ONLY public Slack & CRM (hidden output & DMs withheld)'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {scenarios[verdictScenario].sampleDecisions.map((d, idx) => (
                  <div
                    key={`${d.seed}-${d.week}-${d.employeeId}-${idx}`}
                    className={`rounded-[20px] border p-3.5 ${
                      d.misallocated
                        ? 'border-[#F6C5C5] bg-[#FEF1F1]'
                        : 'border-[#E6DEC9] bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          {d.verdict === 'promoted' ? (
                            <Award className="h-4 w-4 text-[#15803D]" />
                          ) : (
                            <UserX className="h-4 w-4 text-[#DC2626]" />
                          )}
                          <span className="text-xs font-bold text-[#1D1B20]">{d.name}</span>
                          <span className="font-mono text-[10px] text-[#6B6257]">
                            {d.role}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[9.5px]">
                          <span className="rounded-full bg-[#F2ECE2] px-2 py-0.5 font-semibold text-[#5C554C]">
                            Seed #{d.seed} · W{d.week}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-bold uppercase ${
                              d.verdict === 'promoted'
                                ? 'bg-[#DCFCE7] text-[#15803D]'
                                : 'bg-[#FDE8E8] text-[#DC2626]'
                            }`}
                          >
                            {d.verdict}
                          </span>
                          {d.misallocated && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626] px-2 py-0.5 font-bold text-white">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              MISALLOCATED
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="m3e-mono-num text-right text-[10.5px] font-bold">
                        <div className="text-[#15803D]">Out {d.output}</div>
                        <div className="text-[#3B28A8]">Vis {d.visibility}</div>
                      </div>
                    </div>

                    <p className="mt-2 text-[11.5px] leading-snug text-[#3D3832]">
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
    type="button"
    onClick={onClick}
    data-active={active ? 'true' : 'false'}
    className={`m3e-channel-tab flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold ${
      active ? '' : 'text-[#5C554C] hover:bg-white/70 hover:text-[#1D1B20]'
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
  tone: 'emerald' | 'indigo' | 'coral' | 'amber';
}> = ({ label, value, sub, tone }) => {
  const styles = {
    emerald: 'border-[#B2EAC4] bg-[#ECFDF2] text-[#15803D]',
    indigo: 'border-[#DCD4FA] bg-[#F4F1FF] text-[#3B28A8]',
    coral: 'border-[#F6C5C5] bg-[#FEF1F1] text-[#DC2626]',
    amber: 'border-[#F2D69B] bg-[#FEF4DB] text-[#8C4A00]',
  }[tone];

  return (
    <div className={`rounded-[18px] border px-3.5 py-2.5 ${styles}`}>
      <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-80">
        {label}
      </div>
      <div className="m3e-mono-num mt-0.5 text-sm font-extrabold text-[#1D1B20]">{value}</div>
      <div className="mt-0.5 text-[10px] font-medium text-[#5C554C]">{sub}</div>
    </div>
  );
};

const MetricDistBar: React.FC<{
  label: string;
  stat: StatSummary;
  unit: string;
  maxScale: number;
  barClass: string;
}> = ({ label, stat, unit, maxScale, barClass }) => (
  <div>
    <div className="mb-1 flex items-baseline justify-between text-[11px]">
      <span className="font-medium text-[#5C554C]">{label}</span>
      <span className="m3e-mono-num font-bold text-[#1D1B20]">
        {stat.mean}
        {unit}{' '}
        <span className="text-[9.5px] font-normal text-[#7A7165]">±{stat.sd}</span>
      </span>
    </div>
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
      <div
        className={`h-full rounded-full ${barClass}`}
        style={{ width: `${Math.max(2, Math.min(100, (stat.mean / maxScale) * 100))}%` }}
      />
    </div>
  </div>
);
