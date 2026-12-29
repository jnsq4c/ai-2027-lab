import React, { useEffect } from 'react';
import { ExecReviewReport } from '../types';
import { InfoTooltip } from './InfoTooltip';
import { AlertTriangle, Award, CheckCircle2, LogOut, Play, UserX, X } from 'lucide-react';

interface ReviewOverlayProps {
  report: ExecReviewReport;
  onDismiss: () => void;
  onRestart?: () => void;
}

export const ReviewOverlay: React.FC<ReviewOverlayProps> = ({
  report,
  onDismiss,
  onRestart,
}) => {
  const promoted = report.outcomes.filter((o) => o.verdict === 'promoted');
  const fired = report.outcomes.filter((o) => o.verdict === 'fired');
  const quit = report.outcomes.filter((o) => o.verdict === 'quit');
  const isBlindAudit = report.scenario === 'blind_reviews';
  const hasOpticsBias = report.outcomes.some((o) => o.politicsBiasFlag);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#1F1B16]/55 p-3 sm:p-6 [@media(max-height:480px)]:p-2"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Week ${report.week} Executive Review`}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-[#CFC5B6] bg-[#FBF8F3] text-[#1D1B20] shadow-[var(--md-sys-elevation-modal)] [@media(max-height:480px)]:max-h-[94dvh] [@media(max-height:480px)]:rounded-[20px]"
      >
        {/* Header (compact on short mobile landscape) */}
        <div className="shrink-0 border-b border-[#E4DCCE] bg-[#F7F3EC] px-4 py-3 sm:px-5 sm:py-4 [@media(max-height:480px)]:px-3 [@media(max-height:480px)]:py-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="m3e-mono-num rounded-full border border-[#C9BEF5] bg-[#EFEAFF] px-2.5 py-0.5 text-[11px] font-bold text-[#3B28A8]">
                  WEEK {report.week} EXEC REVIEW
                </span>
                {report.week === 24 && (
                  <span className="m3e-mono-num rounded-full border border-[#9ADCB1] bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#14532D]">
                    6-MONTH FINAL VERDICT
                  </span>
                )}
              </div>
              <h2 className="m3e-headline mt-2 text-[16px] font-extrabold text-[#1D1B20] sm:text-[18px] [@media(max-height:480px)]:mt-1 [@media(max-height:480px)]:text-[15px]">
                {isBlindAudit
                  ? 'Blind Output-Only Audit Results'
                  : 'Slack Politics vs. Hidden Actual Output'}
              </h2>
              <p className="mt-1 text-[12px] leading-[1.45] font-medium text-[#635B51] [@media(max-height:480px)]:hidden">
                {report.summary}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#5C554C] transition hover:bg-[#EAE2D6] hover:text-[#1D1B20]"
              aria-label="Close review overlay"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Verdict Columns */}
        <div className="m3e-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 [@media(max-height:480px)]:p-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <VerdictColumn
              title="PROMOTED"
              icon={<Award className="h-4 w-4 shrink-0 text-[#15803D]" />}
              accent="border-[#9ADCB1] bg-[#ECFDF2]"
              titleClass="text-[#14532D]"
              items={promoted}
            />
            <VerdictColumn
              title="LAID OFF"
              icon={<UserX className="h-4 w-4 shrink-0 text-[#B91C1C]" />}
              accent="border-[#EEA9A9] bg-[#FEF1F1]"
              titleClass="text-[#B91C1C]"
              items={fired}
            />
            <VerdictColumn
              title="RESIGNED / POACHED"
              icon={<LogOut className="h-4 w-4 shrink-0 text-[#9A4E00]" />}
              accent="border-[#E6C27A] bg-[#FEF4DB]"
              titleClass="text-[#7A3E00]"
              items={quit}
            />
          </div>
        </div>

        {/* Footer Legend & Actions */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E4DCCE] bg-[#F7F3EC] px-4 py-3 sm:px-5 [@media(max-height:480px)]:px-3 [@media(max-height:480px)]:py-2">
          {isBlindAudit && !hasOpticsBias ? (
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#14532D]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Blind Output Audit active — names &amp; Slack visibility were excluded from scoring
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#B91C1C]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Coral flag = Misallocated (Optics Bias: loud Slack visibility beat quiet shipping)
              </span>
              <InfoTooltip
                title="Misallocated (Optics Bias)"
                content="Triggered when CEO Marcus Vance — who only sees public Slack & CRM activity — promoted a low-output loud actor or laid off a quiet high-output builder."
                label="Explain Misallocated Optics Bias"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            {report.week === 24 && onRestart && (
              <button
                type="button"
                onClick={onRestart}
                className="min-h-[36px] rounded-full border border-[#CFC5B6] bg-white px-4 py-1.5 text-[12px] font-bold text-[#2F2A24] transition hover:bg-[#F2ECE2] sm:min-h-[32px]"
              >
                Run Again
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#3B28A8] px-4 py-1.5 text-[12px] font-bold text-white shadow-xs transition hover:bg-[#312092] sm:min-h-[32px]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{report.week === 12 ? 'Continue to Week 24' : 'Inspect Pixel Office'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const VerdictColumn: React.FC<{
  title: string;
  icon: React.ReactNode;
  accent: string;
  titleClass: string;
  items: ExecReviewReport['outcomes'];
}> = ({ title, icon, accent, titleClass, items }) => (
  <div className={`rounded-[16px] border p-3 ${accent}`}>
    <div className={`mb-3 flex items-center gap-1.5 font-mono text-[11px] font-bold ${titleClass}`}>
      {icon}
      <span>
        {title} ({items.length})
      </span>
    </div>
    <div className="space-y-2">
      {items.length === 0 ? (
        <div className="font-mono text-[11px] text-[#635B51]">None this cycle</div>
      ) : (
        items.map((item) => (
          <div
            key={item.employeeId}
            className={`rounded-[8px] border p-3 text-[12px] ${
              item.politicsBiasFlag
                ? 'border-[#EEA9A9] bg-[#FFF5F5]'
                : 'border-[#E4DCCE] bg-white'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-bold text-[#1D1B20]">{item.employeeName}</span>
              {item.politicsBiasFlag && (
                <InfoTooltip
                  asWrapper
                  title="Misallocated (Optics Bias)"
                  content="CEO Marcus Vance saw only public Slack & CRM optics, rewarding visibility over actual shipped output or cutting a quiet high-output builder."
                >
                  <span
                    tabIndex={0}
                    className="m3e-mono-num inline-flex cursor-help items-center gap-1 rounded-full bg-[#B91C1C] px-2 py-0.5 text-[11px] font-bold text-white"
                  >
                    MISALLOCATED (OPTICS)
                  </span>
                </InfoTooltip>
              )}
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-[#635B51]">
              {item.role} · {item.archetype}
            </div>
            <div className="m3e-mono-num mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-bold">
              <InfoTooltip
                asWrapper
                title="Hidden Actual Output"
                content="True shipped work & engineering/sales impact (0–100). Hidden from CEO Marcus Vance unless Blind Output Audit is active."
              >
                <span tabIndex={0} className="cursor-help text-[#15803D]">
                  Output {item.output}
                </span>
              </InfoTooltip>
              <InfoTooltip
                asWrapper
                title="Slack Visibility"
                content="Public Slack presence, broadcasts & executive optics (0–100) visible to CEO Marcus Vance."
              >
                <span tabIndex={0} className="cursor-help text-[#3B28A8]">
                  Visibility {item.visibility}
                </span>
              </InfoTooltip>
              <InfoTooltip
                asWrapper
                title="Employee Morale"
                content="Current employee energy & satisfaction (0–100) at review time."
              >
                <span tabIndex={0} className="cursor-help text-[#8C4A00]">
                  Morale {item.morale}
                </span>
              </InfoTooltip>
            </div>
            <p className="mt-1.5 text-[12px] leading-[1.45] text-[#2F2A24]">{item.reason}</p>
          </div>
        ))
      )}
    </div>
  </div>
);
