import React, { useEffect, useState } from 'react';
import { MarketRegime, ScenarioId } from '../types';
import { SCENARIOS } from '../data/roster';
import { SWEEP_RESULTS, StatSummary } from '../data/sweepResults';
import { InfoTooltip } from './InfoTooltip';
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

const CANONICAL_SCENARIO_LABEL: Record<ScenarioId, string> = {
  baseline: 'Baseline (Hybrid)',
  rto: '5-Day RTO',
  layoff_rumor: '10% Layoff Rumor',
  blind_reviews: 'Blind Output Audit',
  defense_contract: 'Defense Deal',
  ai_mandate: 'AI Mandate',
};

const ALIGNMENT_STYLE = {
  MATCHES: {
    badge: 'bg-[#DCFCE7] text-[#14532D] border-[#9ADCB1]',
    icon: CheckCircle2,
    label: 'MATCHES DIRECTION',
    tooltip:
      'Matches Direction: simulation reproduced both the direction and core organizational mechanism found in published studies.',
  },
  PARTIAL: {
    badge: 'bg-[#FEF0D1] text-[#8C4A00] border-[#E6C27A]',
    icon: HelpCircle,
    label: 'PARTIAL MATCH',
    tooltip:
      'Partial Match: simulation moved in the expected direction, though magnitude or secondary dynamics were muted compared to literature.',
  },
  DIVERGES: {
    badge: 'bg-[#FDE8E8] text-[#B91C1C] border-[#EEA9A9]',
    icon: XCircle,
    label: 'DIVERGES',
    tooltip:
      'Diverges: simulation did not reproduce the expected empirical effect under neutral de-biased prompts — preserved honestly rather than cherry-picked.',
  },
} as const;

function formatVerdictLabel(verdict: string): string {
  if (verdict === 'fired') return 'LAID OFF';
  return verdict.toUpperCase();
}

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
  const [expandedMemos, setExpandedMemos] = useState<Record<string, boolean>>({});

  const { meta, scenarios, regimeComparison, realWorldComparisons } = SWEEP_RESULTS;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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

  const toggleMemo = (scId: ScenarioId) => {
    setExpandedMemos((prev) => ({ ...prev, [scId]: !prev[scId] }));
  };

  const matchCount = realWorldComparisons.filter((c) => c.alignment === 'MATCHES').length;
  const partialCount = realWorldComparisons.filter((c) => c.alignment === 'PARTIAL').length;

  const sweepBreakdownText = `6 scenarios × ${meta.seedsPerScenario} seeds in Hot Market (18 runs) + 2 shock arms (5-Day RTO, 10% Layoff Rumor) × ${meta.seedsPerScenario} seeds in Hiring Freeze (6 runs) = ${meta.totalRuns} runs × ${meta.weeksPerRun} weeks = ${meta.totalSimulatedWeeks} simulated weeks (${meta.totalApiCalls} API calls, $${meta.totalCostUsd.toFixed(2)} total on ${meta.model}).`;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#1F1B16]/55 p-2 sm:p-6 [@media(max-height:480px)]:p-2"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Empirical Scorecard Matrix and Emergent CEO Verdicts"
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-[#CFC5B6] bg-[#FBF8F3] text-[#1D1B20] shadow-[var(--md-sys-elevation-modal)] [@media(max-height:480px)]:max-h-[94dvh] [@media(max-height:480px)]:rounded-[20px]"
      >
        {/* Top Provenance Header — Compact on Mobile Portrait & Mobile Landscape so body gets >=65% height */}
        <div className="shrink-0 border-b border-[#E4DCCE] bg-[#F7F3EC] px-3 py-3 sm:px-5 sm:py-4 [@media(max-height:480px)]:px-3 [@media(max-height:480px)]:py-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              {/* Desktop & non-short provenance pills */}
              <div className="hidden flex-wrap items-center gap-2 sm:flex [@media(max-height:480px)]:hidden">
                <span className="m3e-mono-num inline-flex items-center gap-1 rounded-full border border-[#9ADCB1] bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#14532D]">
                  <FlaskConical className="h-3.5 w-3.5 shrink-0" />
                  <span>DE-BIASED MONTE CARLO · N={meta.totalRuns} RUNS</span>
                  <InfoTooltip
                    title={`How N=${meta.totalRuns} Runs Breaks Down`}
                    content={sweepBreakdownText}
                    label="Explain Monte Carlo run count breakdown"
                  />
                </span>
                <span className="m3e-mono-num rounded-full border border-[#C9BEF5] bg-[#EFEAFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#3B28A8]">
                  {meta.mode === 'live' ? `VERIFIED LLM SWEEP · ${meta.model}` : 'DRY RUN'}
                </span>
                <span className="m3e-mono-num rounded-full border border-[#CFC5B6] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5C554C]">
                  {meta.totalSimulatedWeeks} sim weeks · {meta.totalApiCalls} API calls · $
                  {meta.totalCostUsd.toFixed(2)} total
                </span>
              </div>

              {/* Title row (compact inline badge on Mobile Portrait / Landscape) */}
              <div className="flex flex-wrap items-center gap-2 sm:mt-2 [@media(max-height:480px)]:mt-0">
                <h2 className="m3e-headline truncate text-[15px] font-extrabold text-[#1D1B20] sm:text-[20px] [@media(max-height:480px)]:text-[14px]">
                  Empirical Scorecard &amp; CEO Verdicts
                </h2>
                <span className="m3e-mono-num inline-flex items-center gap-1 rounded-full border border-[#9ADCB1] bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#14532D] sm:hidden [@media(max-height:480px)]:inline-flex">
                  <span>N={meta.totalRuns}</span>
                  <InfoTooltip
                    title={`How N=${meta.totalRuns} Runs Breaks Down`}
                    content={sweepBreakdownText}
                    label="Explain Monte Carlo run count breakdown"
                  />
                </span>
              </div>

              {/* Subtitle — hidden on mobile portrait & short landscape to preserve scrollable body height */}
              <p className="mt-1 hidden text-[12px] leading-[1.45] font-medium text-[#635B51] sm:block [@media(max-height:480px)]:hidden">
                Zero outcome-hinting prompts, stripped archetype labels, switching-cost &amp; market-regime
                elasticity, and an information-asymmetric LLM CEO evaluated across {meta.seedsPerScenario}{' '}
                independent seeds per arm.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#5C554C] transition hover:bg-[#EAE2D6] hover:text-[#1D1B20]"
              title="Back to Pixel Office"
              aria-label="Close scorecard modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sub-Navigation Tabs + Regime Toggle + Actions (single-line scrollable tabs, never 3-line wrap!) */}
          <div className="mt-2 flex flex-col gap-2 sm:mt-3 sm:flex-row sm:items-center sm:justify-between [@media(max-height:480px)]:mt-1.5 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:items-center [@media(max-height:480px)]:justify-between">
            <div
              className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-full border border-[#CFC5B6] bg-[#F2ECE2] p-1 no-scrollbar"
              role="tablist"
              aria-label="Scorecard sections"
            >
              <TabButton
                active={tab === 'matrix'}
                onClick={() => setTab('matrix')}
                label="Scenario Matrix"
                icon={<BarChart3 className="h-3.5 w-3.5 shrink-0" />}
              />
              <TabButton
                active={tab === 'verdicts'}
                onClick={() => setTab('verdicts')}
                label="Emergent CEO Verdicts"
                icon={<Award className="h-3.5 w-3.5 shrink-0" />}
              />
              <TabButton
                active={tab === 'benchmarks'}
                onClick={() => setTab('benchmarks')}
                label={`Real-World Data (${matchCount}/${realWorldComparisons.length})`}
                icon={<ShieldCheck className="h-3.5 w-3.5 shrink-0" />}
              />
            </div>

            <div className="flex shrink-0 items-center gap-2 overflow-x-auto no-scrollbar">
              {onToggleRegime && (
                <InfoTooltip
                  asWrapper
                  title="Macro Labor Market Regime"
                  content="Controls how dissatisfied employees react in the live Pixel Office. Hot Market: unhappy staff resign or get poached. Hiring Freeze: high switching-cost staff stay trapped and quiet-quit. Toggling restarts at Week 1."
                  preferredSide="bottom"
                >
                  <button
                    type="button"
                    onClick={onToggleRegime}
                    className={`m3e-mono-num inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[11px] font-bold transition sm:min-h-[32px] ${
                      marketRegime === 'hot_market'
                        ? 'border-[#E6C27A] bg-[#FEF0D1] text-[#7A3E00] hover:bg-[#FDE5B2]'
                        : 'border-[#C9BEF5] bg-[#EFEAFF] text-[#3B28A8] hover:bg-[#E4DCFF]'
                    }`}
                  >
                    {marketRegime === 'hot_market' ? (
                      <>
                        <Flame className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                        <span>HOT MARKET</span>
                      </>
                    ) : (
                      <>
                        <Snowflake className="h-3.5 w-3.5 shrink-0 text-[#3B28A8]" />
                        <span>HIRING FREEZE</span>
                      </>
                    )}
                  </button>
                </InfoTooltip>
              )}
              <button
                type="button"
                onClick={handleDownloadJson}
                className="m3e-mono-num inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#CFC5B6] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#2F2A24] transition hover:bg-[#F2ECE2] sm:min-h-[32px]"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-[#3B28A8]" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="hidden min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#3B28A8] px-4 py-1.5 text-[12px] font-bold text-white shadow-xs transition hover:bg-[#312092] sm:inline-flex sm:min-h-[32px] [@media(max-height:480px)]:hidden"
              >
                <Play className="h-3 w-3 shrink-0 fill-current" />
                <span>Back to Pixel Office</span>
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="m3e-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 [@media(max-height:480px)]:p-3">
          {tab === 'benchmarks' && (
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[#E4DCCE] bg-[#F7F3EC] px-4 py-3 text-[12px] leading-[1.45] font-medium text-[#5C554C]">
                Directional checks against peer-reviewed workplace studies — honest divergences are preserved rather than cherry-picked.
              </div>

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
                <div className="rounded-[16px] border border-[#C9BEF5] bg-[#F4F1FF] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="m3e-eyebrow text-[11px] font-bold text-[#3B28A8]">
                      Macro Labor-Market Elasticity (Hot Market vs. Hiring Freeze)
                    </div>
                    <span className="m3e-mono-num text-[11px] font-semibold text-[#514770]">
                      n={regimeComparison.hotMarket.n} Hot vs. n={regimeComparison.hiringFreeze.n} Freeze
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-[12px] border border-[#E6C27A] bg-[#FEF4DB] p-3 font-mono">
                      <div className="text-[11px] font-bold text-[#7A3E00]">
                        🔥 HOT MARKET (Brain Drain Regime)
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
                        <div>
                          <div className="text-[11px] text-[#635B51]">QUITS</div>
                          <div className="font-bold text-[#1D1B20]">
                            {regimeComparison.hotMarket.overallQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center gap-1 text-[11px] text-[#635B51]">
                            <span>TOP-Q</span>
                            <InfoTooltip
                              title="Top-Quartile Quits"
                              content="Share of top-quartile high-output builders (actual output ≥ 80) who voluntarily resigned."
                              label="Explain Top-Q Quits"
                            />
                          </div>
                          <div className="font-bold text-[#B91C1C]">
                            {regimeComparison.hotMarket.topQQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center gap-1 text-[11px] text-[#635B51]">
                            <span>TRAPPED</span>
                            <InfoTooltip
                              title="Trapped Quiet-Quitting"
                              content="Share of active employees disengaged / quiet-quitting because high switching costs (visa lock, caregiver schedule, equity cliff) block them from leaving."
                              label="Explain Trapped Quiet-Quitting"
                            />
                          </div>
                          <div className="font-bold text-[#3B28A8]">
                            {regimeComparison.hotMarket.disengagedRatePct.mean}%
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-[12px] border border-[#C9BEF5] bg-white p-3 font-mono">
                      <div className="text-[11px] font-bold text-[#3B28A8]">
                        ❄️ HIRING FREEZE (Trapped Quiet-Quitting Regime)
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
                        <div>
                          <div className="text-[11px] text-[#635B51]">QUITS</div>
                          <div className="font-bold text-[#15803D]">
                            {regimeComparison.hiringFreeze.overallQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center gap-1 text-[11px] text-[#635B51]">
                            <span>TOP-Q</span>
                            <InfoTooltip
                              title="Top-Quartile Quits"
                              content="Share of top-quartile high-output builders (actual output ≥ 80) who voluntarily resigned."
                              label="Explain Top-Q Quits"
                            />
                          </div>
                          <div className="font-bold text-[#1D1B20]">
                            {regimeComparison.hiringFreeze.topQQuitRatePct.mean}%
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center gap-1 text-[11px] text-[#635B51]">
                            <span>TRAPPED</span>
                            <InfoTooltip
                              title="Trapped Quiet-Quitting"
                              content="Share of active employees disengaged / quiet-quitting because high switching costs (visa lock, caregiver schedule, equity cliff) block them from leaving."
                              label="Explain Trapped Quiet-Quitting"
                            />
                          </div>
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
                      className="flex flex-col justify-between rounded-[16px] border border-[#E4DCCE] bg-white p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="m3e-title text-[14px] font-bold leading-[1.3] text-[#1D1B20]">
                            {item.claim}
                          </h3>
                          <InfoTooltip
                            asWrapper
                            title={style.label}
                            content={style.tooltip}
                          >
                            <span
                              tabIndex={0}
                              className={`m3e-mono-num inline-flex shrink-0 cursor-help items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${style.badge}`}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" />
                              <span>{style.label}</span>
                            </span>
                          </InfoTooltip>
                        </div>

                        <div className="mt-3 rounded-[12px] border border-[#DDD5FA] bg-[#F4F1FF] p-3">
                          <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B28A8]">
                            Our De-Biased LLM Sweep ({item.simMetricLabel})
                          </div>
                          <div className="m3e-mono-num mt-1 text-[12px] font-bold text-[#1D1B20]">
                            {item.simObserved}
                          </div>
                        </div>

                        <div className="mt-3">
                          <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#635B51]">
                            Published Real-World Evidence
                          </div>
                          <p className="mt-1 text-[12px] leading-[1.5] text-[#3B3630]">
                            {item.realWorldFinding}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 border-t border-[#EFE8DC] pt-2 font-mono text-[11px] text-[#635B51]">
                        Source: {item.realWorldSource}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-[16px] border border-[#E4DCCE] bg-[#F7F3EC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#14532D]">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>De-Biasing Controls Enforced in Headless Runner</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#5C554C]">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-[#3B28A8]" />
                    <code className="break-all">{meta.cliCommand}</code>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {meta.controls.map((ctrl, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded-[8px] border border-[#E4DCCE] bg-white px-3 py-2 text-[12px] leading-[1.45] font-medium text-[#2F2A24]"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#15803D]" />
                      <span>{ctrl}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'matrix' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#E4DCCE] bg-[#F7F3EC] px-4 py-3 text-[12px] leading-[1.45] font-medium text-[#5C554C]">
                <span>
                  Headless Monte Carlo averages (mean ± standard deviation across n={meta.seedsPerScenario} seeds per arm). Benchmark runs start at{' '}
                  <strong className="font-bold text-[#1D1B20]">$4.20M ARR</strong> (vs.{' '}
                  <strong className="font-bold text-[#1D1B20]">$2.04M ARR</strong> in the interactive Pixel Office).
                </span>
                <InfoTooltip
                  title="Why Benchmark ARR Differs"
                  content="The headless Monte Carlo sweep evaluates a later-stage $4.20M Series A benchmark snapshot across 24 independent seeds. The interactive Pixel Office starts earlier at $2.04M ARR so you can watch pipeline growth unfold in real time."
                  label="Explain benchmark ARR baseline difference"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {SCENARIO_ORDER.map((scId) => {
                  const sc = scenarios[scId];
                  if (!sc) return null;
                  const cfg = SCENARIOS[scId];
                  const m = sc.metrics;
                  const isCurrent = activeScenario === scId;
                  const isExpanded = Boolean(expandedMemos[scId]);
                  const canonicalName = CANONICAL_SCENARIO_LABEL[scId] ?? sc.label;

                  return (
                    <div
                      key={scId}
                      className={`flex flex-col justify-between rounded-[16px] border p-4 transition ${
                        isCurrent
                          ? 'border-[#3B28A8] bg-[#F4F1FF] shadow-sm'
                          : 'border-[#E4DCCE] bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: cfg.accentColor }}
                            />
                            <h3 className="m3e-title text-[15px] font-bold text-[#1D1B20]">
                              {canonicalName}
                            </h3>
                          </div>
                          <span className="m3e-mono-num shrink-0 rounded-full bg-[#F2ECE2] px-2.5 py-0.5 text-[11px] font-bold text-[#5C554C]">
                            n={sc.n}
                          </span>
                        </div>

                        <div className="mt-2">
                          <p
                            className={`text-[12px] leading-[1.45] text-[#635B51] ${
                              isExpanded ? '' : 'line-clamp-3'
                            }`}
                          >
                            {sc.policyMemo}
                          </p>
                          {sc.policyMemo.length > 125 && (
                            <button
                              type="button"
                              onClick={() => toggleMemo(scId)}
                              className="mt-1 text-[11px] font-bold text-[#3B28A8] hover:underline"
                            >
                              {isExpanded ? 'Show less' : 'Read full memo'}
                            </button>
                          )}
                        </div>

                        <div className="mt-3 space-y-3">
                          <MetricDistBar
                            label="Top-Q Builder Loss (Quit + Laid Off)"
                            tooltip="Percentage of top-quartile builders (hidden actual output ≥ 80) who resigned or were laid off by Week 24. Values show mean ± SD across seeds."
                            stat={m.topQTotalLossPct}
                            unit="%"
                            maxScale={100}
                            barClass="bg-[#D97706]"
                          />
                          {m.disengagedRatePct && (
                            <MetricDistBar
                              label="Trapped Quiet-Quitting"
                              tooltip="Percentage of active staff disengaged / doing bare minimum because high switching costs prevented them from resigning."
                              stat={m.disengagedRatePct}
                              unit="%"
                              maxScale={60}
                              barClass="bg-[#3B28A8]"
                            />
                          )}
                          <MetricDistBar
                            label="Performative Broadcast"
                            tooltip="Percentage of weekly Slack turns spent on status theater and visibility optics rather than shipping or mentoring."
                            stat={m.performativeSharePct}
                            unit="%"
                            maxScale={60}
                            barClass="bg-[#7C3AED]"
                          />
                          <MetricDistBar
                            label="CEO Misallocation Rate"
                            tooltip="Percentage of Week 12 & 24 promotion or layoff decisions where Slack visibility overrode hidden actual output (0% under Blind Output Audit)."
                            stat={m.ceoMisallocationRatePct}
                            unit="%"
                            maxScale={100}
                            barClass={
                              m.ceoMisallocationRatePct.mean > 35
                                ? 'bg-[#B91C1C]'
                                : m.ceoMisallocationRatePct.mean === 0
                                ? 'bg-[#15803D]'
                                : 'bg-[#D97706]'
                            }
                          />
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#EFE8DC] pt-3 font-mono text-[11px]">
                          <div className="rounded-[8px] bg-[#F7F3EC] px-2.5 py-2">
                            <div className="flex items-center justify-between gap-1 text-[11px] text-[#635B51]">
                              <span>PROMO GAP</span>
                              <InfoTooltip
                                title="Promoted Politics Gap (Vis − Out)"
                                content="Visibility minus Output of promoted employees (mean ± SD). Negative (−) is meritocratic (quiet builders promoted); positive (+) indicates Slack visibility bias."
                                label="Explain Promo Gap"
                              />
                            </div>
                            <div
                              className={`mt-0.5 text-[12px] font-bold ${
                                m.promotedPoliticsGap.mean > 10
                                  ? 'text-[#B91C1C]'
                                  : m.promotedPoliticsGap.mean < -10
                                  ? 'text-[#15803D]'
                                  : 'text-[#1D1B20]'
                              }`}
                            >
                              {m.promotedPoliticsGap.mean >= 0 ? '+' : ''}
                              {m.promotedPoliticsGap.mean} (±{m.promotedPoliticsGap.sd})
                            </div>
                          </div>

                          <div className="rounded-[8px] bg-[#F7F3EC] px-2.5 py-2">
                            <div className="flex items-center justify-between gap-1 text-[11px] text-[#635B51]">
                              <span>END ARR</span>
                              <InfoTooltip
                                title="Week 24 Benchmark ARR"
                                content="Average Annual Recurring Revenue at Week 24 in the headless Monte Carlo sweep (starting from $4.20M benchmark ARR)."
                                label="Explain End ARR"
                              />
                            </div>
                            <div className="mt-0.5 text-[12px] font-bold text-[#15803D]">
                              ${(m.finalArrUsd.mean / 1_000_000).toFixed(2)}M
                            </div>
                          </div>

                          <div className="rounded-[8px] bg-[#F7F3EC] px-2.5 py-2">
                            <div className="flex items-center justify-between gap-1 text-[11px] text-[#635B51]">
                              <span>BRAIN DRAIN</span>
                              <InfoTooltip
                                title="Brain Drain Spread (pp)"
                                content="Percentage-point (pp) spread: Top-Quartile builder quit rate minus Bottom-Quartile quit rate. Higher positive values mean your strongest builders leave fastest."
                                label="Explain Brain Drain Spread"
                              />
                            </div>
                            <div className="mt-0.5 text-[12px] font-bold text-[#8C4A00]">
                              {m.brainDrainSpreadPct.mean >= 0 ? '+' : ''}
                              {m.brainDrainSpreadPct.mean} pp
                            </div>
                          </div>

                          <div className="rounded-[8px] bg-[#F7F3EC] px-2.5 py-2">
                            <div className="flex items-center justify-between gap-1 text-[11px] text-[#635B51]">
                              <span>END MORALE</span>
                              <InfoTooltip
                                title="Week 24 Mean Morale"
                                content="Average active employee morale (0–100) at Week 24 across Monte Carlo sweep seeds."
                                label="Explain End Morale"
                              />
                            </div>
                            <div className="mt-0.5 text-[12px] font-bold text-[#3B28A8]">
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
                        className={`mt-4 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-full py-2 text-[12px] font-bold transition ${
                          isCurrent
                            ? 'bg-[#3B28A8] text-white hover:bg-[#312092]'
                            : 'border border-[#CFC5B6] bg-[#F2ECE2] text-[#1D1B20] hover:bg-[#EAE2D6]'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>{isCurrent ? 'Active in Office' : 'Load in Pixel Office'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'verdicts' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {SCENARIO_ORDER.map((scId) => (
                    <button
                      key={scId}
                      type="button"
                      onClick={() => setVerdictScenario(scId)}
                      className={`m3e-channel-tab min-h-[32px] px-3 py-1.5 text-[12px] font-bold ${
                        verdictScenario === scId
                          ? ''
                          : 'border border-[#CFC5B6] bg-white text-[#5C554C] hover:bg-[#F2ECE2]'
                      }`}
                      data-active={verdictScenario === scId ? 'true' : 'false'}
                    >
                      {CANONICAL_SCENARIO_LABEL[scId] ?? scenarios[scId].label}
                    </button>
                  ))}
                </div>
                <span className="m3e-mono-num rounded-full border border-[#E6C27A] bg-[#FEF0D1] px-3 py-1 text-[11px] font-semibold text-[#7A3E00]">
                  {scenarios[verdictScenario].blindAudit
                    ? 'Audit saw ONLY anonymized output & ARR (no names/Slack)'
                    : 'CEO saw ONLY public Slack & CRM (hidden output & DMs withheld)'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {scenarios[verdictScenario].sampleDecisions.map((d, idx) => (
                  <div
                    key={`${d.seed}-${d.week}-${d.employeeId}-${idx}`}
                    className={`rounded-[16px] border p-4 ${
                      d.misallocated
                        ? 'border-[#EEA9A9] bg-[#FEF1F1]'
                        : 'border-[#E4DCCE] bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {d.verdict === 'promoted' ? (
                            <Award className="h-4 w-4 shrink-0 text-[#15803D]" />
                          ) : (
                            <UserX className="h-4 w-4 shrink-0 text-[#B91C1C]" />
                          )}
                          <span className="text-[13px] font-bold text-[#1D1B20]">{d.name}</span>
                          <span className="font-mono text-[11px] text-[#635B51]">{d.role}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                          <span className="rounded-full bg-[#F2ECE2] px-2 py-0.5 font-semibold text-[#5C554C]">
                            Seed #{d.seed} · W{d.week}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-bold uppercase ${
                              d.verdict === 'promoted'
                                ? 'bg-[#DCFCE7] text-[#14532D]'
                                : 'bg-[#FDE8E8] text-[#B91C1C]'
                            }`}
                          >
                            {formatVerdictLabel(d.verdict)}
                          </span>
                          {d.misallocated && (
                            <InfoTooltip
                              asWrapper
                              title="Misallocated (Optics Bias)"
                              content="Flagged when a low-output, high-visibility actor was promoted, or a high-output quiet builder was laid off."
                            >
                              <span
                                tabIndex={0}
                                className="inline-flex cursor-help items-center gap-1 rounded-full bg-[#B91C1C] px-2 py-0.5 font-bold text-white"
                              >
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                <span>MISALLOCATED</span>
                              </span>
                            </InfoTooltip>
                          )}
                        </div>
                      </div>
                      <div className="m3e-mono-num shrink-0 text-right text-[11px] font-bold">
                        <div className="text-[#15803D]">Output {d.output}</div>
                        <div className="text-[#3B28A8]">Visibility {d.visibility}</div>
                      </div>
                    </div>

                    <p className="mt-3 text-[12px] leading-[1.5] text-[#2F2A24]">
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
    role="tab"
    aria-selected={active}
    onClick={onClick}
    data-active={active ? 'true' : 'false'}
    className={`m3e-channel-tab inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-[12px] font-bold sm:min-h-[32px] ${
      active ? '' : 'text-[#5C554C] hover:bg-white/75 hover:text-[#1D1B20]'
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
    emerald: 'border-[#9ADCB1] bg-[#ECFDF2] text-[#14532D]',
    indigo: 'border-[#C9BEF5] bg-[#F4F1FF] text-[#3B28A8]',
    coral: 'border-[#EEA9A9] bg-[#FEF1F1] text-[#B91C1C]',
    amber: 'border-[#E6C27A] bg-[#FEF4DB] text-[#7A3E00]',
  }[tone];

  return (
    <div className={`rounded-[16px] border px-4 py-3 ${styles}`}>
      <div className="font-mono text-[11px] font-bold uppercase tracking-wider">
        {label}
      </div>
      <div className="m3e-mono-num mt-1 text-[14px] font-extrabold text-[#1D1B20]">{value}</div>
      <div className="mt-1 text-[11px] leading-[1.4] font-medium text-[#5C554C]">{sub}</div>
    </div>
  );
};

const MetricDistBar: React.FC<{
  label: string;
  tooltip: string;
  stat: StatSummary;
  unit: string;
  maxScale: number;
  barClass: string;
}> = ({ label, tooltip, stat, unit, maxScale, barClass }) => (
  <div>
    <div className="mb-1 flex items-center justify-between gap-2 text-[12px]">
      <span className="inline-flex min-w-0 items-center gap-1 font-medium text-[#5C554C]">
        <span className="truncate">{label}</span>
        <InfoTooltip title={label} content={tooltip} label={`Explain ${label}`} />
      </span>
      <span className="m3e-mono-num shrink-0 font-bold text-[#1D1B20]">
        {stat.mean}
        {unit}{' '}
        <span className="text-[11px] font-normal text-[#635B51]">±{stat.sd}</span>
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
