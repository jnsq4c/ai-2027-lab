import React, { useEffect, useRef, useState } from 'react';

interface PixelCalendarClockProps {
  week: number;
  isPlaying: boolean;
  speed: 1 | 2 | 4;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN'] as const;
const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI'] as const;

/**
 * Stardew-style 16-bit pixel calendar & workday clock tucked in the top-right
 * corner of the office canvas. Maps the 24-week simulation onto JAN–JUN,
 * smoothly ticking Mon–Fri (9:00 AM → 6:00 PM) with Lunch/DoorDash callouts
 * and a live countdown to the Week 12 & Week 24 Exec Reviews.
 */
export const PixelCalendarClock: React.FC<PixelCalendarClockProps> = ({
  week,
  isPlaying,
  speed,
}) => {
  // Progress through the current workweek [0 .. 1) -> 5 days * 9 hours (9am..6pm)
  const [weekProgress, setWeekProgress] = useState(0.06);
  const lastWeekRef = useRef(week);

  useEffect(() => {
    if (week !== lastWeekRef.current) {
      lastWeekRef.current = week;
      setWeekProgress(0.04);
    }
  }, [week]);

  useEffect(() => {
    if (!isPlaying) return;
    let lastMs = performance.now();
    let rafId = 0;

    // Advance smoothly across a 5-day workweek (~3.6s at 1x speed, matching weekly tick cadence)
    const tick = (nowMs: number) => {
      const dt = Math.min(0.1, (nowMs - lastMs) / 1000);
      lastMs = nowMs;
      setWeekProgress((prev) => {
        const next = prev + (dt * speed) / 3.8;
        return next >= 0.99 ? 0.99 : next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed]);

  const effectiveWeek = Math.max(1, Math.min(24, week || 1));
  const monthIdx = Math.min(5, Math.floor((effectiveWeek - 1) / 4));
  const weekOfMonth = ((effectiveWeek - 1) % 4) + 1;
  const monthName = MONTHS[monthIdx];

  // Map weekProgress [0..1) -> Day 0..4 (Mon..Fri) & Minute 9:00 AM..6:00 PM
  const totalDaySlots = weekProgress * 5;
  const dayIdx = Math.min(4, Math.floor(totalDaySlots));
  const dayFrac = totalDaySlots - dayIdx;
  const dayName = DAYS[dayIdx];

  // Calendar day number (approx 1..28 within each month)
  const dayOfMonth = (weekOfMonth - 1) * 7 + dayIdx + 1;

  // Workday minutes: 9:00 AM (540) to 6:00 PM (1080), quantized to 15-min increments
  const rawMinutes = 9 * 60 + dayFrac * (9 * 60);
  const snappedMinutes = Math.floor(rawMinutes / 15) * 15;
  const hour24 = Math.floor(snappedMinutes / 60);
  const minute = snappedMinutes % 60;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const timeStr = `${hour12}:${minute.toString().padStart(2, '0')} ${ampm}`;

  const isLunch = hour24 === 12 || (hour24 === 11 && minute >= 45);
  const isLate = hour24 >= 16;

  // Exec Review countdown
  let reviewLabel = '';
  let reviewUrgent = false;
  if (week === 12) {
    reviewLabel = '★ Q2 EXEC REVIEW ★';
    reviewUrgent = true;
  } else if (week === 24) {
    reviewLabel = '★ 6-MO VERDICT ★';
    reviewUrgent = true;
  } else if (week < 12) {
    const left = 12 - effectiveWeek;
    reviewLabel = `REVIEW IN ${left} WK${left === 1 ? '' : 'S'}`;
    reviewUrgent = left <= 2;
  } else {
    const left = 24 - effectiveWeek;
    reviewLabel = `FINAL IN ${left} WK${left === 1 ? '' : 'S'}`;
    reviewUrgent = left <= 2;
  }

  return (
    <div
      className="pointer-events-none absolute top-1.5 right-2 z-10 origin-top-right scale-[0.70] select-none sm:top-2 sm:right-2.5 sm:scale-[0.82] lg:top-2.5 lg:right-3 lg:scale-100"
      style={{ imageRendering: 'pixelated' }}
    >
      {/* Stardew-inspired Warm Studio Oak outer pixel frame */}
      <div className="w-[172px] rounded-[4px] border-2 border-[#1F252F] bg-[#D4A373] p-[3px] shadow-[0_4px_0_rgba(15,23,42,0.55)]">
        {/* Inner warm parchment readout */}
        <div className="rounded-[2px] border border-[#8F6037] bg-[#FBF3E1] px-2 py-1.5 text-[#1F252F]">
          {/* Row 1: Day / Month / Date + Pixel Sun/Lunch Icon */}
          <div className="flex items-center justify-between border-b border-[#D4A373]/70 pb-1">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-extrabold tracking-tight text-[#272F3A]">
              <span>{dayName}.</span>
              <span className="text-[#4E8A47]">
                {monthName} {dayOfMonth}
              </span>
            </div>
            {/* Crisp 16-bit pixel time-of-day icon */}
            <PixelTimeIcon isLunch={isLunch} isLate={isLate} />
          </div>

          {/* Row 2: Live Workday Clock + Week Badge */}
          <div className="mt-1 flex items-center justify-between">
            <span className="font-mono text-[12.5px] font-black tracking-tight text-[#1F252F]">
              {timeStr}
            </span>
            <span className="rounded-[2px] border border-[#1F252F]/70 bg-[#3C4654] px-1.5 py-[1px] font-mono text-[9.5px] font-bold text-[#F8FAFC]">
              WK {week}/24
            </span>
          </div>

          {/* Row 3: Lunch Rush / Exec Review Countdown Pill */}
          <div
            className={`mt-1.5 flex items-center justify-center rounded-[2px] border px-1.5 py-[2px] font-mono text-[9px] font-extrabold tracking-wide ${
              isLunch && !reviewUrgent
                ? 'border-[#B84839] bg-[#E86A58]/15 text-[#A8202C]'
                : reviewUrgent
                ? 'border-[#B84839] bg-[#E11D48] text-white'
                : 'border-[#B78352] bg-[#EBD9B7] text-[#5C3D21]'
            }`}
          >
            {isLunch && !reviewUrgent ? 'LUNCH / DOORDASH' : reviewLabel}
          </div>
        </div>
      </div>
    </div>
  );
};

const PixelTimeIcon: React.FC<{ isLunch: boolean; isLate: boolean }> = ({
  isLunch,
  isLate,
}) => {
  if (isLunch) {
    // Crisp 10x10 pixel takeout/coffee lunch icon
    return (
      <svg width="14" height="14" viewBox="0 0 10 10" shapeRendering="crispEdges">
        <rect x="2" y="2" width="6" height="7" fill="#1F252F" />
        <rect x="3" y="3" width="4" height="5" fill="#C99765" />
        <rect x="3" y="3" width="4" height="1" fill="#E5BC8E" />
        <rect x="4" y="5" width="2" height="2" fill="#E63946" />
        <rect x="3" y="1" width="4" height="1" fill="#1F252F" />
      </svg>
    );
  }
  if (isLate) {
    // Warm golden sunset sun
    return (
      <svg width="14" height="14" viewBox="0 0 10 10" shapeRendering="crispEdges">
        <rect x="3" y="3" width="4" height="4" fill="#F97316" />
        <rect x="4" y="4" width="2" height="2" fill="#FDE047" />
        <rect x="4" y="1" width="2" height="1" fill="#EA580C" />
        <rect x="1" y="4" width="1" height="2" fill="#EA580C" />
        <rect x="8" y="4" width="1" height="2" fill="#EA580C" />
        <rect x="1" y="8" width="8" height="1" fill="#3C4654" />
      </svg>
    );
  }
  // Crisp bright morning/daytime sun
  return (
    <svg width="14" height="14" viewBox="0 0 10 10" shapeRendering="crispEdges">
      <rect x="3" y="3" width="4" height="4" fill="#F59E0B" />
      <rect x="4" y="4" width="2" height="2" fill="#FEF08A" />
      <rect x="4" y="1" width="2" height="1" fill="#F59E0B" />
      <rect x="4" y="8" width="2" height="1" fill="#F59E0B" />
      <rect x="1" y="4" width="1" height="2" fill="#F59E0B" />
      <rect x="8" y="4" width="1" height="2" fill="#F59E0B" />
    </svg>
  );
};
