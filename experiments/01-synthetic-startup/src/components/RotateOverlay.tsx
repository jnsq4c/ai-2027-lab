import React, { useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

interface RotateOverlayProps {
  onDismiss: () => void;
  activeAgentCount?: number;
}

export const RotateOverlay: React.FC<RotateOverlayProps> = ({
  onDismiss,
  activeAgentCount = 25,
}) => {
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
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#1F1B16]/55 px-6 text-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Rotate to Landscape"
        className="w-full max-w-xs rounded-[28px] border border-[#CFC5B6] bg-[#FBF8F3] p-6 text-[#1D1B20] shadow-[var(--md-sys-elevation-modal)]"
      >
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DCD4FA] bg-[#EFEAFF]">
          <Smartphone className="h-7 w-7 -rotate-90 text-[#3B28A8] transition-transform duration-700" />
        </div>

        <div className="m3e-eyebrow text-[11px] font-bold text-[#8C4A00]">
          16:9 Pixel Office Sim
        </div>
        <h2 className="m3e-headline mt-2 text-[18px] font-extrabold text-[#1D1B20]">
          Rotate to Landscape
        </h2>
        <p className="mt-2 text-[13px] leading-[1.5] text-[#5C554C]">
          Turn your device sideways to watch all {activeAgentCount} agents, the live comms feed,
          and scenario scorecard side by side.
        </p>

        <button
          type="button"
          onClick={handleForceLandscape}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#3B28A8] px-4 py-3 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#312092] active:scale-[0.98]"
        >
          <Maximize2 className="h-4 w-4" />
          <span>Enter Landscape Fullscreen</span>
        </button>

        {lockHint && (
          <p className="mt-2 font-mono text-[11px] leading-[1.45] text-[#8C4A00]">
            {lockHint}
          </p>
        )}

        <button
          type="button"
          onClick={onDismiss}
          className="mt-3 flex min-h-[44px] w-full items-center justify-center rounded-full border border-[#CFC5B6] bg-[#F2ECE2] px-4 py-2.5 text-[12px] font-semibold text-[#3D3832] transition hover:bg-[#EAE2D6]"
        >
          Continue in Portrait
        </button>
      </div>
    </div>
  );
};
