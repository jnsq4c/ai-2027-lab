import React from 'react';
import { ExecReviewReport } from '../types';
import { AlertTriangle, Award, LogOut, Play, UserX, X } from 'lucide-react';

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

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#1D1B20]/45 p-3 backdrop-blur-sm sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Week ${report.week} Executive Review`}
        className="m3e-scroll max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-[28px] border border-[#E4DCCE] bg-[#FBF8F3] p-5 text-[#1D1B20] shadow-[var(--md-sys-elevation-modal)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EAE1D3] pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="m3e-mono-num rounded-full border border-[#DCD4FA] bg-[#EFEAFF] px-2.5 py-0.5 text-[10.5px] font-bold text-[#3B28A8]">
                WEEK {report.week} EXEC REVIEW
              </span>
              {report.week === 24 && (
                <span className="m3e-mono-num rounded-full border border-[#B2EAC4] bg-[#DCFCE7] px-2.5 py-0.5 text-[10.5px] font-bold text-[#15803D]">
                  6-MONTH FINAL VERDICT
                </span>
              )}
            </div>
            <h2 className="m3e-headline mt-2 text-lg font-extrabold text-[#1D1B20]">
              Slack Politics vs. Hidden Actual Output
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#6B6257]">{report.summary}</p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-full p-1.5 text-[#6B6257] transition hover:bg-[#EAE2D6] hover:text-[#1D1B20]"
            aria-label="Close review overlay"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <VerdictColumn
            title="PROMOTED"
            icon={<Award className="h-3.5 w-3.5 text-[#15803D]" />}
            accent="border-[#B2EAC4] bg-[#ECFDF2]"
            titleClass="text-[#15803D]"
            items={promoted}
          />
          <VerdictColumn
            title="LAID OFF"
            icon={<UserX className="h-3.5 w-3.5 text-[#DC2626]" />}
            accent="border-[#F6C5C5] bg-[#FEF1F1]"
            titleClass="text-[#DC2626]"
            items={fired}
          />
          <VerdictColumn
            title="QUIT (BURNOUT)"
            icon={<LogOut className="h-3.5 w-3.5 text-[#B45309]" />}
            accent="border-[#F2D69B] bg-[#FEF4DB]"
            titleClass="text-[#8C4A00]"
            items={quit}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EAE1D3] pt-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#DC2626]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Coral flag = Optics Bias (loud Slack visibility beat quiet shipping)
            </span>
          </div>
          <div className="flex items-center gap-2">
            {report.week === 24 && onRestart && (
              <button
                type="button"
                onClick={onRestart}
                className="rounded-full border border-[#E4DCCE] bg-white px-3.5 py-1.5 text-xs font-bold text-[#3D3832] transition hover:bg-[#F2ECE2]"
              >
                Run Again
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="flex items-center gap-1.5 rounded-full bg-[#3B28A8] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#312092]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {report.week === 12 ? 'Continue to Week 24' : 'Inspect Pixel Office'}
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
  <div className={`rounded-[20px] border p-3 ${accent}`}>
    <div className={`mb-2.5 flex items-center gap-1.5 font-mono text-[10.5px] font-bold ${titleClass}`}>
      {icon}
      <span>
        {title} ({items.length})
      </span>
    </div>
    <div className="space-y-2">
      {items.length === 0 ? (
        <div className="font-mono text-[10.5px] text-[#7A7165]">None this cycle</div>
      ) : (
        items.map((item) => (
          <div
            key={item.employeeId}
            className={`rounded-2xl border p-2.5 text-xs ${
              item.politicsBiasFlag
                ? 'border-[#F6C5C5] bg-[#FFF5F5]'
                : 'border-[#EAE1D3] bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-bold text-[#1D1B20]">{item.employeeName}</span>
              {item.politicsBiasFlag && (
                <span className="m3e-mono-num rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[8.5px] font-bold text-white">
                  OPTICS BIAS
                </span>
              )}
            </div>
            <div className="text-[10.5px] font-medium text-[#6B6257]">
              {item.role} · {item.archetype}
            </div>
            <div className="m3e-mono-num mt-1.5 flex items-center gap-2 text-[10px] font-bold">
              <span className="text-[#15803D]">OUT {item.output}</span>
              <span className="text-[#3B28A8]">VIS {item.visibility}</span>
              <span className="text-[#B45309]">MOR {item.morale}</span>
            </div>
            <p className="mt-1 text-[10.5px] leading-snug text-[#4A443C]">{item.reason}</p>
          </div>
        ))
      )}
    </div>
  </div>
);
