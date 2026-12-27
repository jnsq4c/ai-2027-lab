import React, { useEffect, useRef, useState } from 'react';
import { CompanyMetrics, ExecReviewReport, ScenarioId } from '../types';
import { SWEEP_RESULTS } from '../data/sweepResults';
import { AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';

/**
 * Clean geometric multi-tone brand mark matching startup-ui-m3e.png
 */
export const BrandGeometricMark: React.FC<{ className?: string }> = ({
  className = 'h-7 w-7',
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="4" width="13" height="8.5" rx="2.5" fill="#E04F5F" />
    <rect x="18" y="4" width="11" height="8.5" rx="2.5" fill="#3B28A8" />
    <rect x="3" y="13.5" width="9" height="8" rx="2.2" fill="#3B28A8" />
    <rect x="13.5" y="13.5" width="15.5" height="8" rx="2.5" fill="#EAA01C" />
    <rect x="3" y="22.5" width="15" height="5.5" rx="2" fill="#38BDF8" />
    <rect x="19.5" y="22.5" width="9.5" height="5.5" rx="2" fill="#15803D" />
  </svg>
);

/**
 * Generates an authentic Material 3 Expressive 12-point scalloped burst (SoftBurst / Cookie12)
 * SVG path centered at (cx, cy).
 */
function buildScalloped12Path(cx: number, cy: number, outerR: number, innerR: number): string {
  const lobes = 12;
  const step = (Math.PI * 2) / lobes;
  const pts: string[] = [];

  for (let i = 0; i < lobes; i++) {
    const a0 = i * step - Math.PI / 2;
    const aMid = a0 + step / 2;
    const a1 = (i + 1) * step - Math.PI / 2;

    const x0 = cx + Math.cos(a0) * innerR;
    const y0 = cy + Math.sin(a0) * innerR;
    const xCtrl = cx + Math.cos(aMid) * outerR;
    const yCtrl = cy + Math.sin(aMid) * outerR;
    const x1 = cx + Math.cos(a1) * innerR;
    const y1 = cy + Math.sin(a1) * innerR;

    if (i === 0) {
      pts.push(`M ${x0.toFixed(2)} ${y0.toFixed(2)}`);
    }
    pts.push(`Q ${xCtrl.toFixed(2)} ${yCtrl.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`);
  }
  pts.push('Z');
  return pts.join(' ');
}

const SCALLOPED_OUTER_PATH = buildScalloped12Path(28, 28, 26.5, 21.4);
const SCALLOPED_INNER_PATH = buildScalloped12Path(28, 28, 23.2, 19.0);

/**
 * Material 3 Expressive 12-point scalloped ARR burst badge that spring-pulses on closed deals.
 */
export const ScallopedArrBurst: React.FC<{ pulseKey: number }> = ({ pulseKey }) => {
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    if (pulseKey === 0) return;
    setAnimating(true);
    const t = window.setTimeout(() => setAnimating(false), 700);
    return () => window.clearTimeout(t);
  }, [pulseKey]);

  return (
    <div
      className={`relative flex h-14 w-14 shrink-0 items-center justify-center ${
        animating ? 'm3e-burst-pulse' : ''
      }`}
    >
      <svg
        viewBox="0 0 56 56"
        className="h-14 w-14 drop-shadow-[0_3px_6px_rgba(217,119,6,0.22)]"
        aria-hidden="true"
      >
        <path
          d={SCALLOPED_OUTER_PATH}
          fill="#F5B82E"
          stroke="#D97706"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d={SCALLOPED_INNER_PATH}
          fill="#FAD165"
          opacity="0.55"
        />
      </svg>
      <TrendingUp
        className="absolute h-5 w-5 text-[#7C3E00]"
        strokeWidth={2.75}
        aria-hidden="true"
      />
    </div>
  );
};

/**
 * Material 3 Expressive Wavy Linear Progress Indicator (LinearWavyProgressIndicator style).
 * Smoothly shifts fill width and stroke color as average agent morale moves.
 */
export const WavyMoraleIndicator: React.FC<{
  value: number; // 0..100
  isPlaying?: boolean;
}> = ({ value, isPlaying = true }) => {
  const clamped = Math.max(4, Math.min(100, value));
  const strokeColor =
    value >= 68 ? '#15803D' : value >= 48 ? '#D97706' : '#DC2626';
  const trackColor =
    value >= 68 ? '#D8D0F7' : value >= 48 ? '#DCD3F8' : '#F3C7C7';

  // Generate a smooth continuous sinusoidal wave path wider than viewBox so horizontal drift loops seamlessly
  const wavePath = React.useMemo(() => {
    const segments: string[] = [];
    const totalW = 192;
    const wavelength = 24;
    const midY = 11;
    const amp = 4.4;
    for (let x = 0; x <= totalW; x += 2) {
      const y = midY + Math.sin((x / wavelength) * Math.PI * 2) * amp;
      segments.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(2)}`);
    }
    return segments.join(' ');
  }, []);

  const clipId = React.useId();

  return (
    <svg
      viewBox="0 0 132 22"
      className="h-[24px] w-[132px] shrink-0 overflow-visible sm:w-[146px]"
      role="progressbar"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Average agent morale wavy progress"
    >
      <defs>
        <clipPath id={clipId}>
          <rect
            x="0"
            y="0"
            width={Math.round((clamped / 100) * 132)}
            height="22"
            style={{
              transition:
                'width 480ms var(--md-sys-motion-spring-default-spatial)',
            }}
          />
        </clipPath>
      </defs>

      {/* Unfilled tonal track */}
      <path
        d="M 4 11 L 128 11"
        fill="none"
        stroke={trackColor}
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.72"
      />

      {/* Active expressive wavy stroke */}
      <g clipPath={`url(#${clipId})`}>
        <path
          d={wavePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={isPlaying ? 'm3e-wave-motion' : ''}
          style={{
            transition: 'stroke 320ms ease',
          }}
        />
      </g>
    </svg>
  );
};

interface ExpressiveKpiStripProps {
  metrics: CompanyMetrics;
  avgMorale: number;
  scenarioId: ScenarioId;
  lastReview: ExecReviewReport | null;
  isPlaying: boolean;
  onOpenScorecard: () => void;
}

const SCENARIO_MISALLOC_CONTEXT: Record<ScenarioId, string> = {
  baseline: 'Slack visibility skews hybrid evaluations',
  rto: 'Active friction under RTO mandate',
  layoff_rumor: 'Performative theater spike on layoff rumor',
  blind_reviews: '0.0% — Blind output audit active',
  defense_contract: 'Values split driving visible alignment optics',
  ai_mandate: 'AI code-volume gaming distorts signal',
};

export const ExpressiveKpiStrip: React.FC<ExpressiveKpiStripProps> = ({
  metrics,
  avgMorale,
  scenarioId,
  lastReview,
  isPlaying,
  onOpenScorecard,
}) => {
  const prevArrRef = useRef(metrics.arrUsd);
  const [arrPulseKey, setArrPulseKey] = useState(0);

  useEffect(() => {
    if (metrics.arrUsd > prevArrRef.current + 100) {
      setArrPulseKey((k) => k + 1);
    }
    prevArrRef.current = metrics.arrUsd;
  }, [metrics.arrUsd]);

  const sweepScenario = SWEEP_RESULTS.scenarios[scenarioId] ?? SWEEP_RESULTS.scenarios.baseline;

  // Compute live review misallocation if a W12/W24 review has already occurred, else show empirical sweep rate
  const liveMisallocPct = React.useMemo(() => {
    if (scenarioId === 'blind_reviews') return 0;
    if (lastReview && lastReview.scenario === scenarioId) {
      const decisions = lastReview.outcomes.filter(
        (o) => o.verdict === 'promoted' || o.verdict === 'fired'
      );
      if (decisions.length > 0) {
        const mis = decisions.filter((d) => d.politicsBiasFlag).length;
        return (mis / decisions.length) * 100;
      }
    }
    return sweepScenario.metrics.ceoMisallocationRatePct.mean;
  }, [lastReview, scenarioId, sweepScenario]);

  const isBlindAudit = scenarioId === 'blind_reviews';
  const arrGrowthPct = Math.max(
    0,
    ((metrics.arrUsd - 2_040_000) / 2_040_000) * 100
  );

  const moraleState =
    avgMorale >= 68
      ? {
          label: 'Healthy',
          pillClass:
            'bg-[#DCFCE7] text-[#15803D] border-[#B2EAC4]',
          icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
        }
      : avgMorale >= 48
      ? {
          label: 'Strained',
          pillClass:
            'bg-[#FEF0D1] text-[#A15600] border-[#F2D69B]',
          icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0" />,
        }
      : {
          label: 'Critical',
          pillClass:
            'bg-[#FDE8E8] text-[#DC2626] border-[#F6C5C5]',
          icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0" />,
        };

  return (
    <div
      className="shrink-0 rounded-[28px] border border-[#E6DEC9] bg-[#FBF8F3] p-4 shadow-[var(--md-sys-elevation-1)]"
      aria-label="Live Startup Key Performance Indicators"
    >
      <div className="grid grid-cols-3 gap-3.5">
        {/* 1. ARR Hero Card — Warm Gold Tint + 12-Point Scalloped Burst */}
        <div className="flex min-h-[118px] items-center gap-3.5 rounded-[24px] border border-[#F3DA9E] bg-[#FEF4DB] px-4 py-4 transition-colors">
          <ScallopedArrBurst pulseKey={arrPulseKey} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="m3e-display-kpi text-[32px] font-extrabold text-[#2B1C8A] xl:text-[36px]">
                ${(metrics.arrUsd / 1_000_000).toFixed(2)}M
              </span>
              <span className="m3e-title text-[16px] font-bold text-[#3B28A8]">
                ARR
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1 truncate text-[12px] font-medium text-[#6B5A3E]">
              <span>Current ARR</span>
              <span>·</span>
              <span className="m3e-mono-num font-bold text-[#15803D]">
                {arrGrowthPct > 0.1
                  ? `+${arrGrowthPct.toFixed(1)}% run ↗`
                  : `${metrics.nrrPct.toFixed(0)}% NRR ↗`}
              </span>
            </div>
          </div>
        </div>

        {/* 2. Avg Agent Morale Card — Soft Lavender Tint + Wavy SVG Progress Indicator */}
        <div className="flex min-h-[118px] flex-col justify-between rounded-[24px] border border-[#DDD5FA] bg-[#F2EFFF] px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="m3e-display-kpi text-[32px] font-extrabold text-[#3B28A8] xl:text-[36px]">
                {avgMorale.toFixed(1)}
              </span>
              <span className="m3e-mono-num text-[14px] font-semibold text-[#6F668A]">
                / 100
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold ${moraleState.pillClass}`}
            >
              {moraleState.icon}
              {moraleState.label}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="truncate text-[13.5px] font-bold text-[#2E2744]">
              Avg Agent Morale
            </span>
            <WavyMoraleIndicator value={avgMorale} isPlaying={isPlaying} />
          </div>
        </div>

        {/* 3. CEO Misallocation Alert Card — Coral Tint (Elevated) / Emerald Tint (Blind Audit) */}
        <button
          type="button"
          onClick={onOpenScorecard}
          title="Click to inspect full empirical CEO misallocation scorecard"
          className={`group flex min-h-[118px] flex-col justify-between rounded-[24px] border px-4 py-4 text-left transition ${
            isBlindAudit
              ? 'border-[#B2EAC4] bg-[#ECFDF2] hover:border-[#86DFAC]'
              : 'border-[#F6C5C5] bg-[#FDECEC] hover:border-[#EEA9A9]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`m3e-mono-num inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-bold text-white shadow-xs ${
                isBlindAudit ? 'bg-[#15803D]' : 'bg-[#DC2626]'
              }`}
            >
              {isBlindAudit ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{liveMisallocPct.toFixed(1)}% Misalloc</span>
            </span>
            <span
              className={`m3e-mono-num text-[10.5px] font-semibold opacity-75 group-hover:opacity-100 ${
                isBlindAudit ? 'text-[#15803D]' : 'text-[#991B1B]'
              }`}
            >
              {lastReview && lastReview.scenario === scenarioId
                ? `W${lastReview.week} live`
                : `N=${sweepScenario.n} sweep`}
            </span>
          </div>
          <div className="mt-2">
            <div className="truncate text-[14.5px] font-bold text-[#1D1B20]">
              CEO Misallocation of Talent
            </div>
            <div
              className={`mt-0.5 truncate text-[12px] font-medium ${
                isBlindAudit ? 'text-[#166534]' : 'text-[#8B3A3A]'
              }`}
            >
              {SCENARIO_MISALLOC_CONTEXT[scenarioId]}
            </div>
          </div>
        </button>
      </div>
    </div>
  );
};
