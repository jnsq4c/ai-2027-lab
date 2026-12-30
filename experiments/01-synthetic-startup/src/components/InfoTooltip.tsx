import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

export interface InfoTooltipProps {
  content: React.ReactNode;
  title?: string;
  children?: React.ReactNode;
  label?: string;
  preferredSide?: 'top' | 'bottom';
  maxWidthClass?: string;
  className?: string;
  asWrapper?: boolean;
}

const VIEWPORT_MARGIN = 8;
const GAP = 8;

export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  content,
  title,
  children,
  label = 'More information',
  preferredSide = 'top',
  maxWidthClass = 'max-w-[272px]',
  className = '',
  asWrapper = false,
}) => {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });

  const isOpen = isPinned || isHovered || isFocused;

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeAll = useCallback(() => {
    clearCloseTimer();
    setIsPinned(false);
    setIsHovered(false);
    setIsFocused(false);
  }, [clearCloseTimer]);

  const scheduleHoverClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setIsHovered(false);
    }, 90);
  }, [clearCloseTimer]);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    const tipEl = tooltipRef.current;
    if (!triggerEl || !tipEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const spaceAbove = triggerRect.top - VIEWPORT_MARGIN;
    const spaceBelow = vh - triggerRect.bottom - VIEWPORT_MARGIN;

    let side = preferredSide;
    if (preferredSide === 'top' && spaceAbove < tipRect.height + GAP && spaceBelow > spaceAbove) {
      side = 'bottom';
    } else if (
      preferredSide === 'bottom' &&
      spaceBelow < tipRect.height + GAP &&
      spaceAbove > spaceBelow
    ) {
      side = 'top';
    }

    let top =
      side === 'top'
        ? triggerRect.top - tipRect.height - GAP
        : triggerRect.bottom + GAP;
    top = Math.max(VIEWPORT_MARGIN, Math.min(vh - tipRect.height - VIEWPORT_MARGIN, top));

    const idealLeft = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vw - tipRect.width - VIEWPORT_MARGIN, idealLeft)
    );

    setCoords({ top, left, ready: true });
  }, [preferredSide]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
  }, [isOpen, content, title, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleScrollOrResize = () => updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAll();
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        triggerRef.current?.contains(target) ||
        tooltipRef.current?.contains(target)
      ) {
        return;
      }
      closeAll();
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);

    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen, updatePosition, closeAll]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  const handleMouseEnter = () => {
    clearCloseTimer();
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    scheduleHoverClose();
  };

  const handleFocus = () => {
    clearCloseTimer();
    setIsFocused(true);
  };

  const handleBlur = (e: React.FocusEvent) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (
      nextTarget &&
      (triggerRef.current?.contains(nextTarget) || tooltipRef.current?.contains(nextTarget))
    ) {
      return;
    }
    setIsFocused(false);
  };

  const handleButtonClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearCloseTimer();
    // Clicking after hovering pins open rather than immediately collapsing; second click closes.
    if (isPinned) {
      closeAll();
    } else {
      setIsPinned(true);
    }
  };

  const handleWrapperClick = (e: React.MouseEvent<HTMLSpanElement>) => {
    const target = e.target as HTMLElement | null;
    // Never hijack clicks on nested interactive buttons/links inside asWrapper
    if (target?.closest('button, a, input, select, textarea')) {
      return;
    }
    clearCloseTimer();
    if (isPinned) {
      closeAll();
    } else {
      setIsPinned(true);
    }
  };

  const tooltipPortal =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              opacity: coords.ready ? 1 : 0,
            }}
            className={`pointer-events-auto z-[80] w-max select-text rounded-2xl border border-[#CFC5B6] bg-[#FFFDF8] p-3 text-left text-[12px] leading-[1.45] font-normal text-[#2F2A24] shadow-[var(--md-sys-elevation-floating)] transition-opacity duration-150 ${maxWidthClass}`}
          >
            {title && (
              <div className="mb-1 text-[12px] leading-[1.3] font-bold text-[#1D1B20]">
                {title}
              </div>
            )}
            <div>{content}</div>
          </div>,
          document.body
        )
      : null;

  if (children && asWrapper) {
    return (
      <>
        <span
          ref={(el) => {
            triggerRef.current = el;
          }}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onClick={handleWrapperClick}
          aria-describedby={isOpen ? tooltipId : undefined}
          className={`inline-flex min-w-0 max-w-full items-center ${className}`}
        >
          {children}
        </span>
        {tooltipPortal}
      </>
    );
  }

  if (children) {
    return (
      <>
        <button
          ref={(el) => {
            triggerRef.current = el;
          }}
          type="button"
          aria-label={label}
          aria-expanded={isPinned}
          aria-describedby={isOpen ? tooltipId : undefined}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onClick={handleButtonClick}
          className={`inline-flex items-center ${className}`}
        >
          {children}
        </button>
        {tooltipPortal}
      </>
    );
  }

  return (
    <>
      <button
        ref={(el) => {
          triggerRef.current = el;
        }}
        type="button"
        aria-label={label}
        aria-expanded={isPinned}
        aria-describedby={isOpen ? tooltipId : undefined}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={handleButtonClick}
        className={`relative inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#635B51] transition-colors before:absolute before:-inset-2 before:content-[''] hover:bg-[#EAE2D6] hover:text-[#1D1B20] ${className}`}
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {tooltipPortal}
    </>
  );
};
