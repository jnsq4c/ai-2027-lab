import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  Flame,
  FlaskConical,
  GitBranch,
  History,
  Play,
  Printer,
  Scale,
  ShieldCheck,
  Snowflake,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { SWEEP_RESULTS } from '../data/sweepResults';
import {
  ChangelogCategory,
  EMERGENT_TRANSCRIPTS,
  FOUNDER_PLAYBOOK,
  LATEST_VALIDATION_SNAPSHOT,
  MODEL_SHOWDOWN_META,
  MODEL_SHOWDOWN_ROWS,
  OPEN_AUDIT_BACKLOG,
  SCALEUP_N37_META,
  SCALEUP_N37_ROWS,
  SCENARIO_IMPLICATIONS,
  SIMULATION_CHANGELOG,
} from '../data/reportData';
import { SCENARIOS } from '../data/roster';
import { MarketRegime, ScenarioId } from '../types';
import { InfoTooltip } from './InfoTooltip';

interface SimulationReportPageProps {
  activeScenario: ScenarioId;
  activeRegime: MarketRegime;
  onBackToSim: () => void;
  onLaunchScenario: (scenarioId: ScenarioId, regime?: MarketRegime) => void;
}

const SCENARIO_ORDER: ScenarioId[] = [
  'baseline',
  'rto',
  'layoff_rumor',
  'blind_reviews',
  'defense_contract',
  'ai_mandate',
];

const RISK_BADGE: Record<
  'low' | 'moderate' | 'high' | 'critical',
  { label: string; className: string }
> = {
  low: {
    label: 'LOW STRUCTURAL RISK',
    className: 'border-[#B2EAC4] bg-[#ECFDF2] text-[#14532D]',
  },
  moderate: {
    label: 'MODERATE HIDDEN TAX',
    className: 'border-[#F2D69B] bg-[#FEF4DB] text-[#8C4A00]',
  },
  high: {
    label: 'HIGH ATTRITION / BIAS RISK',
    className: 'border-[#F4C4A8] bg-[#FFF0E6] text-[#9A3412]',
  },
  critical: {
    label: 'CRITICAL TALENT DAMAGE',
    className: 'border-[#F6C5C5] bg-[#FDECEC] text-[#B91C1C]',
  },
};

export const SimulationReportPage: React.FC<SimulationReportPageProps> = ({
  activeScenario,
  activeRegime,
  onBackToSim,
  onLaunchScenario,
}) => {
  const [datasetView, setDatasetView] = useState<'n24' | 'n37'>('n24');
  const [changelogFilter, setChangelogFilter] = useState<'all' | ChangelogCategory>('all');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    containerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  const filteredChangelog =
    changelogFilter === 'all'
      ? SIMULATION_CHANGELOG
      : SIMULATION_CHANGELOG.filter((entry) => entry.category === changelogFilter);

  const meta = SWEEP_RESULTS.meta;
  const regimeComp = SWEEP_RESULTS.regimeComparison;
  const totalCombinedRuns =
    meta.totalRuns + SCALEUP_N37_META.totalRuns + MODEL_SHOWDOWN_META.reasoningRuns + 6;
  const totalCombinedSpend =
    meta.totalCostUsd + SCALEUP_N37_META.totalCostUsd + LATEST_VALIDATION_SNAPSHOT.spendUsd;

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      n24SixScenarioSweep: SWEEP_RESULTS,
      n37ScaleUpSweep: { meta: SCALEUP_N37_META, scenarios: SCALEUP_N37_ROWS },
      crossModelShowdown: { meta: MODEL_SHOWDOWN_META, rows: MODEL_SHOWDOWN_ROWS },
      latestValidationSwarm: LATEST_VALIDATION_SNAPSHOT,
      changelog: SIMULATION_CHANGELOG,
      openAuditBacklog: OPEN_AUDIT_BACKLOG,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synthetic-startup-research-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      data-testid="simulation-report-page"
      className="h-dvh w-full overflow-y-auto overscroll-contain bg-[#F7F3EC] text-[#1D1B20] outline-none [touch-action:pan-y] print:h-auto print:overflow-visible"
    >
      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[#E6DEC9] bg-[#F7F3EC]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              data-testid="report-back-btn"
              onClick={onBackToSim}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[#3B28A8] bg-[#3B28A8] px-3.5 text-[12px] font-bold text-white shadow-xs transition hover:bg-[#301F94]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sim</span>
            </button>
            <div className="hidden min-w-0 items-center gap-2 sm:flex">
              <span className="text-[#C9BFB0]">|</span>
              <BookOpen className="h-4 w-4 shrink-0 text-[#3B28A8]" />
              <span className="m3e-headline whitespace-nowrap text-[14px] font-extrabold tracking-[-0.01em] text-[#1D1B20]">
                FINDINGS REPORT
              </span>
            </div>
          </div>

          {/* Section Jump Pills (Desktop, strictly single-line) */}
          <nav
            aria-label="Report sections"
            className="hidden items-center gap-0.5 lg:flex"
          >
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'scenarios', label: '6 Scenarios' },
              { id: 'goodhart', label: 'Goodhart' },
              { id: 'regimes', label: 'Hot vs. Freeze' },
              { id: 'playbook', label: 'Playbook' },
              { id: 'calibration', label: 'Calibration' },
              { id: 'changelog', label: 'Changelog' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold text-[#5C554C] transition hover:bg-[#EFE8DC] hover:text-[#1D1B20]"
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Actions */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#CFC5B6] bg-[#FBF8F3] px-3 text-[12px] font-bold text-[#3D3832] transition hover:bg-[#EFE8DC]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#CFC5B6] bg-[#FBF8F3] px-3 text-[12px] font-bold text-[#3D3832] transition hover:bg-[#EFE8DC]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Print / PDF</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Editorial Report Container */}
      <main className="mx-auto max-w-[1280px] space-y-6 px-3 py-6 sm:space-y-8 sm:px-6 sm:py-8">
        {/* ================================================================
            HERO & EXECUTIVE SUMMARY
           ================================================================ */}
        <section
          id="overview"
          className="scroll-mt-20 rounded-[24px] border border-[#E6DEC9] bg-[#FBF8F3] p-5 shadow-[var(--md-sys-elevation-1)] sm:rounded-[28px] sm:p-8"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-3 py-1 font-mono text-[11px] font-bold text-[#3B28A8]">
              <FlaskConical className="h-3.5 w-3.5" />
              EMPIRICAL SIMULATION REPORT
            </span>
            <span className="m3e-mono-num inline-flex items-center gap-1 rounded-full border border-[#CFC5B6] bg-[#F2ECE2] px-3 py-1 text-[11px] font-bold text-[#4C463E]">
              {totalCombinedRuns}+ LIVE MULTI-AGENT RUNS · 1,600+ SIM WEEKS
            </span>
            <span className="m3e-mono-num inline-flex items-center gap-1 rounded-full border border-[#B2EAC4] bg-[#ECFDF2] px-3 py-1 text-[11px] font-bold text-[#14532D]">
              REALISM {LATEST_VALIDATION_SNAPSHOT.realismScore}/10 · TOTAL SPEND $
              {totalCombinedSpend.toFixed(2)}
            </span>
          </div>

          <h1 className="m3e-headline mt-4 max-w-4xl text-[26px] leading-[1.18] font-extrabold tracking-[-0.02em] text-[#1D1B20] sm:text-[36px]">
            How Workplace Policies, Visibility Bias &amp; AI Mandates Shape Startup Outcomes
          </h1>
          <p className="mt-3 max-w-4xl text-[14px] leading-[1.6] text-[#4C463E] sm:text-[15px]">
            A complete synthesis of our de-biased 25-agent Series A startup simulations (Veloce AI)
            across <strong>6 workplace policy shocks</strong>,{' '}
            <strong>2 macro labor regimes</strong> (Hot Market vs. Hiring Freeze), and a{' '}
            <strong>cross-model Goodhart showdown</strong> comparing{' '}
            <code className="rounded bg-[#EFE8DC] px-1.5 py-0.5 text-[12px] font-semibold text-[#1D1B20]">
              gemini-3.5-flash-lite
            </code>{' '}
            and{' '}
            <code className="rounded bg-[#EFE8DC] px-1.5 py-0.5 text-[12px] font-semibold text-[#1D1B20]">
              gemma-4-31b-it
            </code>
            . Every run enforces strict information asymmetry: in non-blind runs, the LLM CEO sees
            only public Slack chatter and CRM attributions — never hidden engineering output or
            private DMs.
          </p>

          {/* 4 Headline Finding Cards */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            <div className="rounded-[16px] border border-[#F6C5C5] bg-[#FDECEC] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold tracking-wider text-[#B91C1C] uppercase">
                  1 · Visibility Tax
                </span>
                <InfoTooltip
                  title="CEO Misallocation Rate"
                  content="Share of W12 & W24 promotions/layoffs where loud Slack visibility beat quiet high-output work. Drops to 0%–1.4% under Blind Output Audits."
                  label="Explain Visibility Tax"
                />
              </div>
              <div className="m3e-display-kpi mt-2 text-[28px] font-extrabold text-[#991B1B]">
                33%–59%
              </div>
              <p className="mt-1.5 text-[12px] leading-[1.45] text-[#5F1D1D]">
                of executive promotion/layoff decisions are misallocated under Slack-only visibility
                (33.3% Baseline → 59.1% RTO, 54.2% AI Mandate).{' '}
                <strong>Blind Audits collapse this to 0.0%–1.4%.</strong>
              </p>
            </div>

            <div className="rounded-[16px] border border-[#F2D69B] bg-[#FEF4DB] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold tracking-wider text-[#8C4A00] uppercase">
                  2 · Asymmetric Brain Drain
                </span>
                <InfoTooltip
                  title="Top-Quartile Builder Loss"
                  content="Percentage of top-quartile builders (hidden output ≥ 80) who resigned or were laid off by Week 24."
                  label="Explain Brain Drain"
                />
              </div>
              <div className="m3e-display-kpi mt-2 text-[28px] font-extrabold text-[#6E3C00]">
                2.0× Loss
              </div>
              <p className="mt-1.5 text-[12px] leading-[1.45] text-[#5A3A10]">
                Strict 5-Day RTO doubles Top-Quartile Builder Loss (<strong>52.4%</strong> vs.{' '}
                <strong>25.7%</strong> Baseline in N=37; <strong>33.3%</strong> vs.{' '}
                <strong>14.3%</strong> in N=24), while bottom-quartile quits remain 0%.
              </p>
            </div>

            <div className="rounded-[16px] border border-[#DCD4FA] bg-[#F2EFFF] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold tracking-wider text-[#3B28A8] uppercase">
                  3 · Goodhart Tradeoff
                </span>
                <InfoTooltip
                  title="Goodhart's Law Metric Gaming"
                  content="Percentage of weekly turns spent artificially splitting PRs or padding observable stats when evaluation shifts to numeric audits or quotas."
                  label="Explain Goodhart Tradeoff"
                />
              </div>
              <div className="m3e-display-kpi mt-2 text-[28px] font-extrabold text-[#2B1C8A]">
                7.4%–9.7%
              </div>
              <p className="mt-1.5 text-[12px] leading-[1.45] text-[#352A63]">
                Pure output quotas induce unprompted PR-splitting (<strong>7.4%</strong> under 50%
                AI Mandate; <strong>9.7%</strong> under Bottom-10% Stack-Ranking on Gemma-4 31B),
                trading Slack politics for proxy gaming.
              </p>
            </div>

            <div className="rounded-[16px] border border-[#B2EAC4] bg-[#ECFDF2] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold tracking-wider text-[#15803D] uppercase">
                  4 · Freeze Illusion
                </span>
                <InfoTooltip
                  title="Hiring Freeze Elasticity"
                  content="Comparing RTO and Layoff shocks in a Hot Market vs. Hiring Freeze. Quits fall to 0% not because morale improved, but because switching costs trap unhappy staff."
                  label="Explain Hiring Freeze Illusion"
                />
              </div>
              <div className="m3e-display-kpi mt-2 text-[28px] font-extrabold text-[#14532D]">
                0% Quits ≠ Safe
              </div>
              <p className="mt-1.5 text-[12px] leading-[1.45] text-[#1A4D2E]">
                In a Hiring Freeze, voluntary quits fall from <strong>4.35% → 0.0%</strong> (Top-Q{' '}
                <strong>14.29% → 0.0%</strong>), masking real damage as trapped quiet-quitting rises
                to <strong>5.8%</strong> and morale drops.
              </p>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 2: 6-SCENARIO COMPARATIVE BREAKDOWN & STARTUP IMPLICATIONS
           ================================================================ */}
        <section
          id="scenarios"
          className="scroll-mt-20 rounded-[24px] border border-[#E6DEC9] bg-[#FBF8F3] p-5 shadow-[var(--md-sys-elevation-1)] sm:rounded-[28px] sm:p-8"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#3B28A8]" />
                <span className="font-mono text-[11px] font-bold tracking-wider text-[#5C554C] uppercase">
                  Section 2 · Controlled Policy Experiments
                </span>
              </div>
              <h2 className="m3e-headline mt-1 text-[20px] font-extrabold text-[#1D1B20] sm:text-[24px]">
                All 6 Policy Shocks: Quantitative Outcomes &amp; Startup Implications
              </h2>
              <p className="mt-1 text-[13px] leading-[1.5] text-[#635B51]">
                Switch between the 6-scenario matrix (N=24, all 6 shocks) and the high-precision
                N=37 scale-up (9–10 seeds/arm). Note: headless sweep arms initialize at $4.20M ARR
                vs. $2.04M ARR in the interactive Pixel Office.
              </p>
            </div>

            {/* Dataset Toggle */}
            <div
              className="inline-flex shrink-0 items-center rounded-full border border-[#CFC5B6] bg-[#ECE5D9] p-1"
              role="group"
              aria-label="Select Monte Carlo dataset"
            >
              <button
                type="button"
                onClick={() => setDatasetView('n24')}
                className={`m3e-mono-num min-h-[34px] rounded-full px-3 text-[11px] font-bold transition ${
                  datasetView === 'n24'
                    ? 'bg-[#3B28A8] text-white shadow-xs'
                    : 'text-[#5C554C] hover:text-[#1D1B20]'
                }`}
              >
                6-Scenario Matrix (N=24)
              </button>
              <button
                type="button"
                onClick={() => setDatasetView('n37')}
                className={`m3e-mono-num min-h-[34px] rounded-full px-3 text-[11px] font-bold transition ${
                  datasetView === 'n37'
                    ? 'bg-[#3B28A8] text-white shadow-xs'
                    : 'text-[#5C554C] hover:text-[#1D1B20]'
                }`}
              >
                High-Precision Scale-Up (N=37)
              </button>
            </div>
          </div>

          {/* Visual Bar Comparison: Top-Q Loss vs CEO Misallocation */}
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Chart 1: CEO Misallocation */}
            <div className="rounded-[16px] border border-[#E4DCCE] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[14px] font-bold text-[#1D1B20]">
                    CEO Misallocation Rate (Lower Is Better)
                  </h3>
                  <p className="text-[12px] text-[#635B51]">
                    % of W12 &amp; W24 verdicts where visibility beat hidden output
                  </p>
                </div>
                <InfoTooltip
                  title="CEO Misallocation Rate"
                  content="Flagged whenever a low-output/high-visibility actor is promoted or a quiet high-output builder is laid off."
                  label="Explain CEO Misallocation chart"
                />
              </div>
              <div className="space-y-2.5">
                {datasetView === 'n24'
                  ? SCENARIO_ORDER.map((id) => {
                      const sc = SWEEP_RESULTS.scenarios[id];
                      const val = sc.metrics.ceoMisallocationRatePct.mean;
                      const barColor =
                        val <= 5 ? 'bg-[#15803D]' : val >= 45 ? 'bg-[#B91C1C]' : 'bg-[#D97706]';
                      return (
                        <div key={id} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-[#1D1B20]">
                              {SCENARIOS[id].label}
                            </span>
                            <span className="m3e-mono-num font-bold text-[#1D1B20]">
                              {val.toFixed(1)}%
                              <span className="ml-1 text-[11px] font-normal text-[#635B51]">
                                ±{sc.metrics.ceoMisallocationRatePct.sd.toFixed(1)}
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(2, Math.min(100, (val / 65) * 100))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  : SCALEUP_N37_ROWS.map((row) => {
                      const val = row.misallocMean;
                      const barColor =
                        val <= 5 ? 'bg-[#15803D]' : val >= 45 ? 'bg-[#B91C1C]' : 'bg-[#D97706]';
                      return (
                        <div key={row.id} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-[#1D1B20]">
                              {row.label} <span className="text-[#635B51]">(n={row.n})</span>
                            </span>
                            <span className="m3e-mono-num font-bold text-[#1D1B20]">
                              {val.toFixed(1)}%
                              <span className="ml-1 text-[11px] font-normal text-[#635B51]">
                                ±{row.misallocSd.toFixed(1)}
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(2, Math.min(100, (val / 65) * 100))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
              </div>
            </div>

            {/* Chart 2: Top-Quartile Builder Loss */}
            <div className="rounded-[16px] border border-[#E4DCCE] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[14px] font-bold text-[#1D1B20]">
                    Top-Quartile Builder Loss (Lower Is Better)
                  </h3>
                  <p className="text-[12px] text-[#635B51]">
                    % of top builders (Output ≥ 80) lost via quits or misallocated layoffs
                  </p>
                </div>
                <InfoTooltip
                  title="Top-Quartile Builder Loss"
                  content="Combined voluntary quits + involuntary layoffs among the top quartile of actual builders over 24 simulated weeks."
                  label="Explain Top-Quartile Builder Loss chart"
                />
              </div>
              <div className="space-y-2.5">
                {datasetView === 'n24'
                  ? SCENARIO_ORDER.map((id) => {
                      const sc = SWEEP_RESULTS.scenarios[id];
                      const val = sc.metrics.topQTotalLossPct.mean;
                      const barColor =
                        val <= 15 ? 'bg-[#15803D]' : val >= 30 ? 'bg-[#B91C1C]' : 'bg-[#D97706]';
                      return (
                        <div key={id} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-[#1D1B20]">
                              {SCENARIOS[id].label}
                            </span>
                            <span className="m3e-mono-num font-bold text-[#1D1B20]">
                              {val.toFixed(1)}%
                              <span className="ml-1 text-[11px] font-normal text-[#635B51]">
                                ±{sc.metrics.topQTotalLossPct.sd.toFixed(1)}
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(2, Math.min(100, (val / 65) * 100))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  : SCALEUP_N37_ROWS.map((row) => {
                      const val = row.topQLossMean;
                      const barColor =
                        val <= 18 ? 'bg-[#15803D]' : val >= 35 ? 'bg-[#B91C1C]' : 'bg-[#D97706]';
                      return (
                        <div key={row.id} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-[#1D1B20]">
                              {row.label} <span className="text-[#635B51]">(n={row.n})</span>
                            </span>
                            <span className="m3e-mono-num font-bold text-[#1D1B20]">
                              {val.toFixed(1)}%
                              <span className="ml-1 text-[11px] font-normal text-[#635B51]">
                                ±{row.topQLossSd.toFixed(1)}
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(2, Math.min(100, (val / 65) * 100))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
              </div>
            </div>
          </div>

          {/* Complete Quantitative Comparison Table */}
          <div className="mt-5 overflow-x-auto rounded-[16px] border border-[#E4DCCE] bg-white">
            <table className="w-full min-w-[740px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EAE2D6] bg-[#F5EFE5] text-[11px] font-bold tracking-[0.03em] text-[#5C554C] uppercase">
                  <th className="py-2.5 pr-2 pl-4">Scenario (Seeds)</th>
                  <th className="px-2 py-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      Top-Q Loss
                      <InfoTooltip
                        title="Top-Q Total Loss"
                        content="% of top-quartile output builders who resigned or were laid off by W24."
                        label="Explain Top-Q Loss column"
                      />
                    </span>
                  </th>
                  <th className="px-2 py-2.5 text-right">Top-Q Quits</th>
                  <th className="px-2 py-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      Misalloc %
                      <InfoTooltip
                        title="CEO Misallocation Rate"
                        content="% of executive promotion/layoff verdicts distorted by Slack visibility."
                        label="Explain Misalloc column"
                      />
                    </span>
                  </th>
                  <th className="px-2 py-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      Promo Gap
                      <InfoTooltip
                        title="Promoted Politics Gap (Vis − Out)"
                        content="Negative values are meritocratic (quiet high-output builders promoted). Positive values indicate visibility bias."
                        label="Explain Promo Gap column"
                      />
                    </span>
                  </th>
                  <th className="px-2 py-2.5 text-right">Slack Theater</th>
                  <th className="px-2 py-2.5 text-right">Goodhart Gaming</th>
                  {datasetView === 'n24' && (
                    <>
                      <th className="px-2 py-2.5 text-right">End ARR</th>
                      <th className="py-2.5 pr-4 pl-2 text-right">End Morale</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECE2] text-[12px]">
                {datasetView === 'n24'
                  ? SCENARIO_ORDER.map((id) => {
                      const sc = SWEEP_RESULTS.scenarios[id];
                      const m = sc.metrics;
                      return (
                        <tr key={id} className="hover:bg-[#FAF6EE]">
                          <td className="py-2.5 pr-2 pl-4 font-bold text-[#1D1B20]">
                            {SCENARIOS[id].label}{' '}
                            <span className="m3e-mono-num text-[11px] font-normal text-[#635B51]">
                              (n={sc.n})
                            </span>
                          </td>
                          <td className="m3e-mono-num px-2 py-2.5 text-right font-bold text-[#1D1B20]">
                            {m.topQTotalLossPct.mean.toFixed(1)}%
                          </td>
                          <td className="m3e-mono-num px-2 py-2.5 text-right text-[#4C463E]">
                            {m.topQQuitRatePct.mean.toFixed(1)}%
                          </td>
                          <td className="m3e-mono-num px-2 py-2.5 text-right font-bold">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${
                                m.ceoMisallocationRatePct.mean <= 5
                                  ? 'bg-[#15803D] text-white'
                                  : m.ceoMisallocationRatePct.mean >= 45
                                  ? 'bg-[#B91C1C] text-white'
                                  : 'bg-[#FDE8E8] text-[#B91C1C]'
                              }`}
                            >
                              {m.ceoMisallocationRatePct.mean.toFixed(1)}%
                            </span>
                          </td>
                          <td
                            className={`m3e-mono-num px-2 py-2.5 text-right font-bold ${
                              m.promotedPoliticsGap.mean < 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {m.promotedPoliticsGap.mean > 0 ? '+' : ''}
                            {m.promotedPoliticsGap.mean.toFixed(1)} pt
                          </td>
                          <td className="m3e-mono-num px-2 py-2.5 text-right text-[#4C463E]">
                            {m.performativeSharePct.mean.toFixed(1)}%
                          </td>
                          <td className="m3e-mono-num px-2 py-2.5 text-right font-semibold text-[#3B28A8]">
                            {m.metricGamingSharePct.mean.toFixed(1)}%
                          </td>
                          <td className="m3e-mono-num px-2 py-2.5 text-right font-semibold text-[#1D1B20]">
                            ${(m.finalArrUsd.mean / 1_000_000).toFixed(2)}M
                          </td>
                          <td className="m3e-mono-num py-2.5 pr-4 pl-2 text-right font-bold text-[#1D1B20]">
                            {m.finalAvgMorale.mean.toFixed(1)}
                          </td>
                        </tr>
                      );
                    })
                  : SCALEUP_N37_ROWS.map((row) => (
                      <tr key={row.id} className="hover:bg-[#FAF6EE]">
                        <td className="py-2.5 pr-2 pl-4 font-bold text-[#1D1B20]">
                          {row.label}{' '}
                          <span className="m3e-mono-num text-[11px] font-normal text-[#635B51]">
                            (n={row.n})
                          </span>
                        </td>
                        <td className="m3e-mono-num px-2 py-2.5 text-right font-bold text-[#1D1B20]">
                          {row.topQLossMean.toFixed(1)}%{' '}
                          <span className="text-[11px] font-normal text-[#635B51]">
                            ±{row.topQLossSd.toFixed(1)}
                          </span>
                        </td>
                        <td className="m3e-mono-num px-2 py-2.5 text-right text-[#4C463E]">
                          {row.topQQuitsMean.toFixed(1)}%
                        </td>
                        <td className="m3e-mono-num px-2 py-2.5 text-right font-bold">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${
                              row.misallocMean <= 5
                                ? 'bg-[#15803D] text-white'
                                : row.misallocMean >= 45
                                ? 'bg-[#B91C1C] text-white'
                                : 'bg-[#FDE8E8] text-[#B91C1C]'
                            }`}
                          >
                            {row.misallocMean.toFixed(1)}%
                          </span>
                        </td>
                        <td
                          className={`m3e-mono-num px-2 py-2.5 text-right font-bold ${
                            row.promoGapMean < 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {row.promoGapMean > 0 ? '+' : ''}
                          {row.promoGapMean.toFixed(1)} pt
                        </td>
                        <td className="m3e-mono-num px-2 py-2.5 text-right text-[#4C463E]">
                          {row.performativeMean.toFixed(1)}%
                        </td>
                        <td className="m3e-mono-num py-2.5 pr-4 pl-2 text-right font-semibold text-[#3B28A8]">
                          {row.metricGamingMean.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>

          {/* Scenario-by-Scenario Deep Dive Cards */}
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {SCENARIO_IMPLICATIONS.map((item) => {
              const sc = SWEEP_RESULTS.scenarios[item.id];
              const badge = RISK_BADGE[item.riskLevel];
              const isCurrent = activeScenario === item.id;

              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-[16px] border border-[#E4DCCE] bg-white p-4 sm:p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m3e-title text-[16px] font-extrabold text-[#1D1B20]">
                        {SCENARIOS[item.id].label}
                      </h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <p className="mt-2 text-[13px] leading-[1.45] font-bold text-[#2B1C8A]">
                      {item.headline}
                    </p>

                    <div className="mt-3 space-y-2 text-[12px] leading-[1.5] text-[#4C463E]">
                      <p>
                        <strong className="text-[#1D1B20]">Mechanism:</strong> {item.mechanism}
                      </p>
                      <p>
                        <strong className="text-[#1D1B20]">Startup Performance Impact:</strong>{' '}
                        {item.performanceImpact}
                      </p>
                      <p className="rounded-[12px] border border-[#EAE2D6] bg-[#FAF6EE] p-2.5 text-[#3D3832]">
                        <strong className="text-[#3B28A8]">Implication:</strong>{' '}
                        {item.founderTakeaway}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2ECE2] pt-3">
                    <div className="m3e-mono-num flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#635B51]">
                      <span>Misalloc {sc.metrics.ceoMisallocationRatePct.mean.toFixed(1)}%</span>
                      <span>·</span>
                      <span>Top-Q Loss {sc.metrics.topQTotalLossPct.mean.toFixed(1)}%</span>
                      <span>·</span>
                      <span>ARR ${(sc.metrics.finalArrUsd.mean / 1_000_000).toFixed(2)}M</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLaunchScenario(item.id)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12px] font-bold transition ${
                        isCurrent
                          ? 'border border-[#DCD4FA] bg-[#EFEAFF] text-[#3B28A8] hover:bg-[#E4DCFF]'
                          : 'bg-[#3B28A8] text-white hover:bg-[#301F94]'
                      }`}
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>{isCurrent ? 'Return to Active Run' : 'Test in Live Sim'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* ================================================================
            SECTION 3: GOODHART'S LAW, CROSS-MODEL SHOWDOWN & STACK RANKING
           ================================================================ */}
        <section
          id="goodhart"
          className="scroll-mt-20 rounded-[24px] border border-[#E6DEC9] bg-[#FBF8F3] p-5 shadow-[var(--md-sys-elevation-1)] sm:rounded-[28px] sm:p-8"
        >
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[#3B28A8]" />
            <span className="font-mono text-[11px] font-bold tracking-wider text-[#5C554C] uppercase">
              Section 3 · Goodhart’s Law &amp; Reasoning Model Showdown
            </span>
          </div>
          <h2 className="m3e-headline mt-1 text-[20px] font-extrabold text-[#1D1B20] sm:text-[24px]">
            When a Metric Becomes a Target: Flash-Lite vs. Gemma-4 31B &amp; Stack-Ranking
          </h2>
          <p className="mt-1.5 max-w-4xl text-[13px] leading-[1.55] text-[#4C463E]">
            To test whether Goodhart metric gaming scales with model reasoning depth, we pitted{' '}
            <code className="rounded bg-[#EFE8DC] px-1.5 py-0.5 text-[12px] font-semibold">
              gemini-3.5-flash-lite
            </code>{' '}
            (N=37) against the open-weight 31B reasoning model{' '}
            <code className="rounded bg-[#EFE8DC] px-1.5 py-0.5 text-[12px] font-semibold">
              {MODEL_SHOWDOWN_META.reasoningModel}
            </code>{' '}
            (N={MODEL_SHOWDOWN_META.reasoningRuns}) and introduced a 5th stress-test arm:{' '}
            <strong>Bottom-10% Stack-Ranking</strong>. On Gemma-4 31B, agents stopped gaming
            altogether in Baseline (0.0%), jumped to <strong>5.6%</strong> under Blind Audits, and
            spiked to <strong>9.7%</strong> under Stack-Ranking — inventing PR-splitting strategies
            unprompted.
          </p>

          <div className="mt-5 overflow-x-auto rounded-[16px] border border-[#E4DCCE] bg-white">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EAE2D6] bg-[#F5EFE5] text-[11px] font-bold tracking-[0.03em] text-[#5C554C] uppercase">
                  <th className="py-2.5 pr-2 pl-4">Scenario Arm</th>
                  <th className="px-2 py-2.5 text-right">Flash-Lite Gaming</th>
                  <th className="px-2 py-2.5 text-right">Gemma-4 31B Gaming</th>
                  <th className="px-2 py-2.5 text-right">Gemma-4 Misalloc</th>
                  <th className="px-2 py-2.5 text-right">Gemma-4 Promo Gap</th>
                  <th className="py-2.5 pr-4 pl-2 text-right">Gemma-4 Top-Q Loss</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECE2] text-[12px]">
                {MODEL_SHOWDOWN_ROWS.map((row) => (
                  <tr key={row.scenarioLabel} className="hover:bg-[#FAF6EE]">
                    <td className="py-2.5 pr-2 pl-4 font-bold text-[#1D1B20]">
                      {row.scenarioLabel}
                    </td>
                    <td className="m3e-mono-num px-2 py-2.5 text-right text-[#4C463E]">
                      {row.flashLiteGaming === null ? '— (stress arm)' : `${row.flashLiteGaming.toFixed(1)}%`}
                    </td>
                    <td className="m3e-mono-num px-2 py-2.5 text-right font-bold text-[#3B28A8]">
                      {row.gemmaGaming.toFixed(1)}%
                    </td>
                    <td className="m3e-mono-num px-2 py-2.5 text-right font-bold text-[#1D1B20]">
                      {row.gemmaMisalloc.toFixed(1)}%
                    </td>
                    <td className="m3e-mono-num px-2 py-2.5 text-right font-bold text-[#15803D]">
                      {row.gemmaPromoGap.toFixed(1)} pt
                    </td>
                    <td className="m3e-mono-num py-2.5 pr-4 pl-2 text-right text-[#4C463E]">
                      {row.gemmaTopQLoss.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Verbatim Emergent Transcript Evidence */}
          <h3 className="mt-6 text-[14px] font-extrabold text-[#1D1B20]">
            Verbatim Emergent Agent &amp; CEO Transcript Evidence
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {EMERGENT_TRANSCRIPTS.map((ev) => (
              <div
                key={ev.id}
                className="rounded-[16px] border border-[#E4DCCE] bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                      ev.tag === 'GOODHART GAMING'
                        ? 'bg-[#EFEAFF] text-[#3B28A8]'
                        : ev.tag === 'BLIND AUDIT MERIT'
                        ? 'bg-[#ECFDF2] text-[#14532D]'
                        : 'bg-[#FDECEC] text-[#B91C1C]'
                    }`}
                  >
                    {ev.tag}
                  </span>
                  <span className="m3e-mono-num text-[11px] text-[#635B51]">{ev.runLabel}</span>
                </div>
                <blockquote className="mt-2.5 border-l-2 border-[#3B28A8] pl-3 text-[13px] leading-[1.5] font-semibold text-[#1D1B20]">
                  “{ev.quote}”
                </blockquote>
                <div className="mt-2 text-[12px] font-semibold text-[#4C463E]">
                  — {ev.actor} · <span className="font-normal text-[#635B51]">{ev.role}</span>
                </div>
                <p className="mt-2 text-[12px] leading-[1.45] text-[#635B51]">{ev.implication}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================
            SECTION 4: MACRO LABOR MARKET ELASTICITY (HOT MARKET VS. FREEZE)
           ================================================================ */}
        {regimeComp && (
          <section
            id="regimes"
            className="scroll-mt-20 rounded-[24px] border border-[#E6DEC9] bg-[#FBF8F3] p-5 shadow-[var(--md-sys-elevation-1)] sm:rounded-[28px] sm:p-8"
          >
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[#3B28A8]" />
              <span className="font-mono text-[11px] font-bold tracking-wider text-[#5C554C] uppercase">
                Section 4 · Macro Labor Market Elasticity
              </span>
            </div>
            <h2 className="m3e-headline mt-1 text-[20px] font-extrabold text-[#1D1B20] sm:text-[24px]">
              Hot Market Brain Drain vs. Hiring Freeze “Trapped Quiet-Quitting”
            </h2>
            <p className="mt-1.5 max-w-4xl text-[13px] leading-[1.55] text-[#4C463E]">
              Holding the exact same shock memos constant (5-Day RTO &amp; 10% Layoff Rumor,{' '}
              <code>n=6</code> runs per regime), shifting external hiring liquidity completely
              transforms how organizational stress manifests:
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Hot Market Card */}
              <div className="rounded-[16px] border border-[#F2D69B] bg-[#FEF4DB] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Flame className="h-5 w-5 text-[#B45309]" />
                    <h3 className="text-[16px] font-extrabold text-[#6E3C00]">
                      Hot Tech Market (2021-Style)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLaunchScenario('rto', 'hot_market')}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[#D97706] bg-white px-3 text-[11px] font-bold text-[#8C4A00] transition hover:bg-[#FFF9EB]"
                  >
                    <span>Test Hot Market</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">Overall Quits</div>
                    <div className="m3e-display-kpi mt-1 text-[22px] font-extrabold text-[#B91C1C]">
                      {regimeComp.hotMarket.overallQuitRatePct.mean.toFixed(2)}%
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">Top-Q Quits</div>
                    <div className="m3e-display-kpi mt-1 text-[22px] font-extrabold text-[#B91C1C]">
                      {regimeComp.hotMarket.topQQuitRatePct.mean.toFixed(2)}%
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">Trapped Staff</div>
                    <div className="m3e-display-kpi mt-1 text-[22px] font-extrabold text-[#8C4A00]">
                      {regimeComp.hotMarket.disengagedRatePct.mean.toFixed(2)}%
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">End Morale</div>
                    <div className="m3e-display-kpi mt-1 text-[22px] font-extrabold text-[#1D1B20]">
                      {regimeComp.hotMarket.finalAvgMorale.mean.toFixed(1)}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-[12px] leading-[1.5] text-[#5A3A10]">
                  When outside offers are abundant, unhappy top-quartile builders with lower
                  switching friction resign rapidly — creating visible brain drain and 5-week
                  knowledge-loss productivity drag.
                </p>
              </div>

              {/* Hiring Freeze Card */}
              <div className="rounded-[16px] border border-[#C7D2FE] bg-[#EEF2FF] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Snowflake className="h-5 w-5 text-[#3B28A8]" />
                    <h3 className="text-[16px] font-extrabold text-[#2B1C8A]">
                      Hiring Freeze (Tight Market)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLaunchScenario('rto', 'hiring_freeze')}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[#3B28A8] bg-white px-3 text-[11px] font-bold text-[#3B28A8] transition hover:bg-[#F4F1FF]"
                  >
                    <span>Test Hiring Freeze</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">Overall Quits</div>
                    <div className="m3e-display-kpi mt-1 flex items-center gap-1.5 text-[22px] font-extrabold text-[#15803D]">
                      <span>{regimeComp.hiringFreeze.overallQuitRatePct.mean.toFixed(2)}%</span>
                      <TrendingDown className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">Top-Q Quits</div>
                    <div className="m3e-display-kpi mt-1 flex items-center gap-1.5 text-[22px] font-extrabold text-[#15803D]">
                      <span>{regimeComp.hiringFreeze.topQQuitRatePct.mean.toFixed(2)}%</span>
                      <TrendingDown className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">Trapped Staff</div>
                    <div className="m3e-display-kpi mt-1 flex items-center gap-1.5 text-[22px] font-extrabold text-[#3B28A8]">
                      <span>{regimeComp.hiringFreeze.disengagedRatePct.mean.toFixed(2)}%</span>
                      <TrendingUp className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-white/85 p-3">
                    <div className="text-[11px] font-bold text-[#635B51] uppercase">End Morale</div>
                    <div className="m3e-display-kpi mt-1 text-[22px] font-extrabold text-[#1D1B20]">
                      {regimeComp.hiringFreeze.finalAvgMorale.mean.toFixed(1)}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-[12px] leading-[1.5] text-[#2F2859]">
                  External scarcity traps visa-locked, cliff-locked, and caregiver staff at their
                  desks: HR dashboards show <strong>0% attrition</strong>, while trapped
                  quiet-quitting rises and average morale falls below the hot-market baseline.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================
            SECTION 5: FOUNDER PLAYBOOK & STRATEGIC IMPLICATIONS
           ================================================================ */}
        <section
          id="playbook"
          className="scroll-mt-20 rounded-[24px] border border-[#E6DEC9] bg-[#FBF8F3] p-5 shadow-[var(--md-sys-elevation-1)] sm:rounded-[28px] sm:p-8"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#3B28A8]" />
            <span className="font-mono text-[11px] font-bold tracking-wider text-[#5C554C] uppercase">
              Section 5 · Actionable Startup Implications
            </span>
          </div>
          <h2 className="m3e-headline mt-1 text-[20px] font-extrabold text-[#1D1B20] sm:text-[24px]">
            Founder &amp; Org-Design Playbook Derived From Simulation Evidence
          </h2>

          <div className="mt-5 space-y-3">
            {FOUNDER_PLAYBOOK.map((rule) => (
              <div
                key={rule.number}
                className="rounded-[16px] border border-[#E4DCCE] bg-white p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="m3e-mono-num inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#3B28A8] text-[12px] font-extrabold text-white">
                      {rule.number}
                    </span>
                    <h3 className="text-[15px] font-extrabold text-[#1D1B20]">{rule.title}</h3>
                  </div>
                  <span className="m3e-mono-num rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-2.5 py-0.5 text-[11px] font-bold text-[#3B28A8]">
                    {rule.evidenceBadge}
                  </span>
                </div>
                <p className="mt-2.5 text-[13px] leading-[1.55] text-[#3D3832]">
                  {rule.recommendation}
                </p>
                <p className="mt-2 text-[12px] leading-[1.45] text-[#635B51]">
                  <strong className="text-[#8C4A00]">Key Tradeoff:</strong> {rule.tradeoff}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================
            SECTION 6: REAL-WORLD CALIBRATION, SCIENTIFIC CONTROLS & HONEST LIMITS
           ================================================================ */}
        <section
          id="calibration"
          className="scroll-mt-20 rounded-[24px] border border-[#E6DEC9] bg-[#FBF8F3] p-5 shadow-[var(--md-sys-elevation-1)] sm:rounded-[28px] sm:p-8"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#15803D]" />
            <span className="font-mono text-[11px] font-bold tracking-wider text-[#5C554C] uppercase">
              Section 6 · Real-World Calibration, Controls &amp; Honest Limitations
            </span>
          </div>
          <h2 className="m3e-headline mt-1 text-[20px] font-extrabold text-[#1D1B20] sm:text-[24px]">
            Where the Simulation Matches Empirical Studies — and Where It Diverges
          </h2>
          <p className="mt-1.5 max-w-4xl text-[13px] leading-[1.55] text-[#4C463E]">
            Directional checks against peer-reviewed workplace literature. Honest divergences and
            simulation caveats are preserved below rather than cherry-picked.
          </p>

          {/* Real-World Comparisons */}
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {SWEEP_RESULTS.realWorldComparisons.map((c) => {
              const badgeClass =
                c.alignment === 'MATCHES'
                  ? 'border-[#B2EAC4] bg-[#ECFDF2] text-[#14532D]'
                  : c.alignment === 'PARTIAL'
                  ? 'border-[#F2D69B] bg-[#FEF4DB] text-[#8C4A00]'
                  : 'border-[#F6C5C5] bg-[#FDECEC] text-[#B91C1C]';
              return (
                <div
                  key={c.id}
                  className="rounded-[16px] border border-[#E4DCCE] bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[13px] font-bold text-[#1D1B20]">{c.claim}</h3>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold ${badgeClass}`}
                    >
                      {c.alignment}
                    </span>
                  </div>
                  <p className="mt-2 text-[12px] leading-[1.45] text-[#4C463E]">
                    <strong className="text-[#1D1B20]">Literature ({c.realWorldSource}):</strong>{' '}
                    {c.realWorldFinding}
                  </p>
                  <p className="mt-1.5 text-[12px] leading-[1.45] text-[#3B28A8]">
                    <strong>Observed in Sim:</strong> {c.simObserved}
                  </p>
                </div>
              );
            })}
          </div>

          {/* De-Biasing Controls & Honest Limitations */}
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-[16px] border border-[#B2EAC4] bg-[#ECFDF2] p-4 sm:p-5">
              <div className="flex items-center gap-2 text-[#14532D]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <h3 className="text-[14px] font-extrabold">Scientific De-Biasing Controls</h3>
              </div>
              <ul className="mt-3 space-y-2 text-[12px] leading-[1.5] text-[#1A4D2E]">
                {meta.controls.map((ctrl, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#15803D]" />
                    <span>{ctrl}</span>
                  </li>
                ))}
                <li className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#15803D]" />
                  <span>
                    Latest Validation Swarm ({LATEST_VALIDATION_SNAPSHOT.runId}): Shannon Entropy{' '}
                    <strong>{LATEST_VALIDATION_SNAPSHOT.shannonEntropyBits} bits</strong> (10/10
                    action types),{' '}
                    <strong>{LATEST_VALIDATION_SNAPSHOT.uniqueBigramRatio}</strong> unique bigram
                    ratio, <strong>0 AI-slop hits</strong>, <strong>0 prompt leaks</strong>.
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-[16px] border border-[#F2D69B] bg-[#FEF4DB] p-4 sm:p-5">
              <div className="flex items-center gap-2 text-[#8C4A00]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <h3 className="text-[14px] font-extrabold">Known Limitations &amp; Model Caveats</h3>
              </div>
              <ul className="mt-3 space-y-2 text-[12px] leading-[1.5] text-[#5A3A10]">
                <li className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B45309]" />
                  <span>
                    <strong>0.0% Bottom-Quartile Quits:</strong> Because low-output personas in the
                    25-person roster carry shorter commutes and lower switching friction stressors,
                    bottom-quartile voluntary quits stay pinned at 0% across arms.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B45309]" />
                  <span>
                    <strong>Baseline ARR Scale Difference:</strong> Headless sweep benchmarks start
                    at <strong>$4.20M ARR</strong> while the interactive Pixel Office starts at{' '}
                    <strong>$2.04M ARR</strong> ($5.0M Series B target); compare directional deltas
                    rather than raw dollar totals across modes.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B45309]" />
                  <span>
                    <strong>Small-Seed Variance &amp; Defensive Signaling:</strong> In 2–3 seed
                    arms, Top-Q quits exhibit high seed variance (±12–20pp), and agents under layoff
                    rumors skew toward quiet disengagement rather than defensive status broadcasting.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 7: SIMULATION IMPROVEMENT CHANGELOG
           ================================================================ */}
        <section
          id="changelog"
          data-testid="report-changelog-section"
          className="scroll-mt-20 rounded-[24px] border border-[#E6DEC9] bg-[#FBF8F3] p-5 shadow-[var(--md-sys-elevation-1)] sm:rounded-[28px] sm:p-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#3B28A8]" />
                <span className="font-mono text-[11px] font-bold tracking-wider text-[#5C554C] uppercase">
                  Section 7 · Simulation Engineering &amp; Realism Changelog
                </span>
              </div>
              <h2 className="m3e-headline mt-1 text-[20px] font-extrabold text-[#1D1B20] sm:text-[24px]">
                What We Changed, Tested, Kept — and Reverted — to Improve the Simulation
              </h2>
              <p className="mt-1.5 max-w-4xl text-[13px] leading-[1.55] text-[#4C463E]">
                Every engine mechanic, de-biasing fix, validation harness, and UI upgrade traced to
                its commit and audit ID — including experiments reverted when they broke empirical
                calibration.
              </p>
            </div>

            {/* Category Filter Pills */}
            <div
              role="group"
              aria-label="Filter changelog by category"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'all', label: `All (${SIMULATION_CHANGELOG.length})` },
                  {
                    id: 'engine',
                    label: `Engine & Realism (${SIMULATION_CHANGELOG.filter((e) => e.category === 'engine').length})`,
                  },
                  {
                    id: 'validation',
                    label: `Validation & Controls (${SIMULATION_CHANGELOG.filter((e) => e.category === 'validation').length})`,
                  },
                  {
                    id: 'ux',
                    label: `Visuals & UX (${SIMULATION_CHANGELOG.filter((e) => e.category === 'ux').length})`,
                  },
                ] as const
              ).map((tab) => {
                const active = changelogFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChangelogFilter(tab.id)}
                    className={`inline-flex h-8 items-center whitespace-nowrap rounded-full border px-3 text-[11px] font-bold transition ${
                      active
                        ? 'border-[#3B28A8] bg-[#3B28A8] text-white'
                        : 'border-[#DDD4C4] bg-white text-[#5C554C] hover:border-[#3B28A8]/40 hover:text-[#1D1B20]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Changelog Timeline */}
          <div className="mt-5 space-y-3">
            {filteredChangelog.map((entry) => {
              const statusBadge =
                entry.status === 'verified'
                  ? {
                      label: 'VERIFIED LIFT',
                      className: 'border-[#B2EAC4] bg-[#ECFDF2] text-[#14532D]',
                    }
                  : entry.status === 'reverted'
                  ? {
                      label: 'REVERTED',
                      className: 'border-[#F6C5C5] bg-[#FDECEC] text-[#B91C1C]',
                    }
                  : {
                      label: 'SHIPPED',
                      className: 'border-[#DCD4FA] bg-[#EFEAFF] text-[#3B28A8]',
                    };

              const catLabel =
                entry.category === 'engine'
                  ? 'Engine & Realism'
                  : entry.category === 'validation'
                  ? 'Validation & Controls'
                  : 'Visuals & UX';

              return (
                <article
                  key={entry.id}
                  className={`rounded-[16px] border p-4 sm:p-5 ${
                    entry.status === 'reverted'
                      ? 'border-[#F6C5C5] bg-[#FFF8F8]'
                      : 'border-[#E4DCCE] bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="m3e-mono-num rounded-full border border-[#E4DCCE] bg-[#F7F3EC] px-2.5 py-0.5 text-[11px] font-bold text-[#4C463E]">
                        {entry.date}
                      </span>
                      <span className="m3e-mono-num text-[11px] font-semibold text-[#6F675C]">
                        {entry.ref}
                      </span>
                      <span className="rounded-full border border-[#E6DEC9] bg-[#FAF6EE] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#5C554C] uppercase">
                        {catLabel}
                      </span>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide uppercase ${statusBadge.className}`}
                    >
                      {statusBadge.label}
                    </span>
                  </div>

                  <h3 className="mt-2 text-[15px] font-extrabold text-[#1D1B20]">{entry.title}</h3>

                  <p className="mt-1.5 text-[13px] leading-[1.55] text-[#3D3832]">
                    <strong className="text-[#1D1B20]">What changed:</strong> {entry.whatChanged}
                  </p>
                  <p className="mt-1.5 text-[12px] leading-[1.5] text-[#4C463E]">
                    <strong
                      className={
                        entry.status === 'reverted' ? 'text-[#B91C1C]' : 'text-[#3B28A8]'
                      }
                    >
                      Measured impact:
                    </strong>{' '}
                    {entry.impact}
                  </p>
                </article>
              );
            })}
          </div>

          {/* Open Audit Backlog */}
          <div className="mt-6 rounded-[16px] border border-[#E4DCCE] bg-[#F7F3EC] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[#5C554C]" />
                <h3 className="text-[13px] font-extrabold text-[#1D1B20]">
                  Next Up — Tracked Open Audit Backlog
                </h3>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#6F675C]">
                docs/REALISM_AUDIT_LOG.md
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {OPEN_AUDIT_BACKLOG.map((item) => (
                <div
                  key={item.id}
                  className="rounded-[12px] border border-[#E6DEC9] bg-white p-3"
                >
                  <span className="m3e-mono-num inline-block rounded-full border border-[#F2D69B] bg-[#FEF4DB] px-2 py-0.5 text-[10px] font-bold text-[#8C4A00]">
                    {item.id} · OPEN
                  </span>
                  <div className="mt-1.5 text-[12px] font-bold leading-[1.35] text-[#1D1B20]">
                    {item.title}
                  </div>
                  <p className="mt-1 text-[11px] leading-[1.45] text-[#5C554C]">{item.note}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom CTA back to live sim */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#DCD4FA] bg-[#EFEAFF] p-4">
            <div>
              <div className="text-[14px] font-extrabold text-[#2B1C8A]">
                Ready to watch these dynamics unfold live?
              </div>
              <div className="text-[12px] text-[#4A3B8F]">
                Currently active in Pixel Office: <strong>{SCENARIOS[activeScenario].label}</strong>{' '}
                ({activeRegime === 'hot_market' ? 'Hot Market' : 'Hiring Freeze'}).
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToSim}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#3B28A8] px-5 text-[13px] font-bold text-white shadow-xs transition hover:bg-[#301F94]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Return to Live Pixel Office</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
