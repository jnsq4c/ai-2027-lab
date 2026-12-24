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
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#06080d]/78 p-2.5 backdrop-blur-sm sm:p-6">
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0d121d] p-3.5 shadow-2xl sm:p-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-300">
                WEEK {report.week} EXEC REVIEW
              </span>
              {report.week === 24 && (
                <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                  6-MONTH FINAL VERDICT
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-base font-bold text-white">
              Slack Politics vs. Hidden Actual Output
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{report.summary}</p>
          </div>
          <button
            onClick={onDismiss}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* Promoted */}
          <VerdictColumn
            title="PROMOTED"
            icon={<Award className="h-3.5 w-3.5 text-emerald-400" />}
            accent="border-emerald-500/30 bg-emerald-500/5"
            titleClass="text-emerald-300"
            items={promoted}
          />
          {/* Fired */}
          <VerdictColumn
            title="LAID OFF"
            icon={<UserX className="h-3.5 w-3.5 text-rose-400" />}
            accent="border-rose-500/30 bg-rose-500/5"
            titleClass="text-rose-300"
            items={fired}
          />
          {/* Quit */}
          <VerdictColumn
            title="QUIT (BURNOUT)"
            icon={<LogOut className="h-3.5 w-3.5 text-amber-400" />}
            accent="border-amber-500/30 bg-amber-500/5"
            titleClass="text-amber-300"
            items={quit}
          />
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-pink-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>
              Pink flag = Politics Distortion (loud Slack optics beat quiet shipping)
            </span>
          </div>
          <div className="flex items-center gap-2">
            {report.week === 24 && onRestart && (
              <button
                onClick={onRestart}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Run Again
              </button>
            )}
            <button
              onClick={onDismiss}
              className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {report.week === 12 ? 'Continue to Week 24' : 'Inspect Org Graph'}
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
  <div className={`rounded-xl border p-2.5 ${accent}`}>
    <div className={`mb-2 flex items-center gap-1.5 font-mono text-[10.5px] font-bold ${titleClass}`}>
      {icon}
      <span>
        {title} ({items.length})
      </span>
    </div>
    <div className="space-y-2">
      {items.length === 0 ? (
        <div className="font-mono text-[10px] text-slate-500">None this cycle</div>
      ) : (
        items.map((item) => (
          <div
            key={item.employeeId}
            className={`rounded-lg border p-2 text-xs ${
              item.politicsBiasFlag
                ? 'border-pink-500/45 bg-pink-500/10'
                : 'border-slate-800 bg-[#0d111a]/90'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-semibold text-white">{item.employeeName}</span>
              {item.politicsBiasFlag && (
                <span className="rounded bg-pink-500/25 px-1 py-0.2 font-mono text-[8.5px] font-bold text-pink-300">
                  OPTICS BIAS
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-400">
              {item.role} · {item.archetype}
            </div>
            <div className="mt-1.5 flex items-center gap-2 font-mono text-[10px]">
              <span className="text-emerald-400">OUT {item.output}</span>
              <span className="text-pink-400">VIS {item.visibility}</span>
              <span className="text-sky-400">MOR {item.morale}</span>
            </div>
            <p className="mt-1 text-[10.5px] leading-snug text-slate-300">{item.reason}</p>
          </div>
        ))
      )}
    </div>
  </div>
);
