import React, { useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

interface RotateOverlayProps {
  onDismiss: () => void;
}

/**
 * Shown on narrow mobile portrait viewports to encourage (and attempt to lock)
 * landscape orientation for the 16:9 pixel-art office sim, with a 1-tap fallback
 * to continue in responsive portrait mode.
 */
export const RotateOverlay: React.FC<RotateOverlayProps> = ({ onDismiss }) => {
  const [lockHint, setLockHint] = useState<string | null>(null);

  const handleForceLandscape = async () => {
    try {
      const rootEl = document.documentElement;
      if (rootEl.requestFullscreen && !document.fullscreenElement) {
        await rootEl.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
        return;
      }
      setLockHint('Rotate your phone sideways to enter Landscape view.');
    } catch {
      setLockHint('Rotate your phone sideways (orientation lock not allowed by browser).');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090b10]/96 px-6 text-center backdrop-blur-md">
      {/* Stardew-inspired warm oak & slate card */}
      <div className="w-full max-w-xs rounded-xl border-2 border-[#1F252F] bg-[#D4A373] p-1 shadow-2xl">
        <div className="rounded-lg border border-[#8F6037] bg-[#0e131e] px-5 py-6 text-slate-100">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/10">
            <Smartphone className="h-7 w-7 -rotate-90 text-sky-400 transition-transform duration-700" />
          </div>

          <div className="font-mono text-[10px] font-bold tracking-widest text-[#D4A373] uppercase">
            16:9 Pixel Office Sim
          </div>
          <h2 className="mt-1 text-base font-bold text-white">
            Rotate to Landscape
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Turn your phone sideways to watch all 25 agents, the live Slack feed,
            and CRM pipeline side by side.
          </p>

          <button
            onClick={handleForceLandscape}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400 active:scale-[0.98]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Enter Landscape Fullscreen</span>
          </button>

          {lockHint && (
            <p className="mt-2 font-mono text-[10px] leading-snug text-amber-300">
              {lockHint}
            </p>
          )}

          <button
            onClick={onDismiss}
            className="mt-3 w-full rounded-lg border border-slate-700/80 bg-slate-800/70 px-3 py-2 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            Continue in Portrait instead
          </button>
        </div>
      </div>
    </div>
  );
};
