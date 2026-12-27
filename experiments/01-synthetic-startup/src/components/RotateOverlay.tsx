import React, { useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

interface RotateOverlayProps {
  onDismiss: () => void;
}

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
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F7F3EC]/95 px-6 text-center backdrop-blur-md">
      <div className="w-full max-w-xs rounded-[28px] border border-[#E4DCCE] bg-[#FBF8F3] p-6 text-[#1D1B20] shadow-[var(--md-sys-elevation-modal)]">
        <div className="mx-auto mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DCD4FA] bg-[#EFEAFF]">
          <Smartphone className="h-7 w-7 -rotate-90 text-[#3B28A8] transition-transform duration-700" />
        </div>

        <div className="m3e-eyebrow text-[10px] font-bold text-[#8C4A00]">
          16:9 Pixel Office Sim
        </div>
        <h2 className="m3e-headline mt-1 text-lg font-extrabold text-[#1D1B20]">
          Rotate to Landscape
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#5C554C]">
          Turn your device sideways to watch all 25 agents, the live comms feed,
          and scenario scorecard side by side.
        </p>

        <button
          type="button"
          onClick={handleForceLandscape}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#3B28A8] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#312092] active:scale-[0.98]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>Enter Landscape Fullscreen</span>
        </button>

        {lockHint && (
          <p className="mt-2 font-mono text-[10px] leading-snug text-[#B45309]">
            {lockHint}
          </p>
        )}

        <button
          type="button"
          onClick={onDismiss}
          className="mt-2.5 w-full rounded-full border border-[#E4DCCE] bg-[#F2ECE2] px-3 py-2 text-[11px] font-semibold text-[#4A443C] transition hover:bg-[#EAE2D6]"
        >
          Continue in Portrait instead
        </button>
      </div>
    </div>
  );
};
