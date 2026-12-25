import React from 'react';
import { SimClock } from '../types';

interface PixelCalendarClockProps {
  simClock: SimClock;
  workingLateCount?: number;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN'] as const;
const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

const DAYS_TITLE = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function formatSimTimestamp(clock: SimClock): string {
  const day = DAYS[clock.dayIndex % 7];
  const totalMin = Math.floor(clock.hour * 60);
  const h24 = Math.floor(totalMin / 60) % 24;
  const min = totalMin % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${day} ${h12}:${min.toString().padStart(2, '0')} ${ampm}`;
}

export function formatTopHudClock(clock: SimClock): string {
  const day = DAYS_TITLE[clock.dayIndex % 7];
  const totalMin = Math.floor(clock.hour * 60);
  const h24 = Math.floor(totalMin / 60) % 24;
  const min = totalMin % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `Week ${clock.week} · ${day} ${h12}:${min.toString().padStart(2, '0')} ${ampm}`;
}

/**
 * Unified 24/7 Stardew-style 16-bit pixel calendar & workday clock.
 * Driven directly by the simulation's continuous SimClock (never freezes at Friday 5:30 PM),
 * adapting visually across Dawn, Daylight, Lunch Rush, Sunset, Late-Night Crunch, and Weekends.
 */
export const PixelCalendarClock: React.FC<PixelCalendarClockProps> = ({
  simClock,
  workingLateCount = 0,
}) => {
  const effectiveWeek = Math.max(1, Math.min(24, simClock.week || 1));
  const monthIdx = Math.min(5, Math.floor((effectiveWeek - 1) / 4));
  const weekOfMonth = ((effectiveWeek - 1) % 4) + 1;
  const monthName = MONTHS[monthIdx];
  const dayName = DAYS[simClock.dayIndex % 7];
  const dayOfMonth = (weekOfMonth - 1) * 7 + (simClock.dayIndex % 7) + 1;

  const totalMin = Math.floor(simClock.hour * 60);
  const h24 = Math.floor(totalMin / 60) % 24;
  const minute = totalMin % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const timeStr = `${h12}:${minute.toString().padStart(2, '0')} ${ampm}`;

  const isWeekend = simClock.dayIndex >= 5;
  const isDawn = simClock.hour >= 5.5 && simClock.hour < 8.0;
  const isCommute = !isWeekend && simClock.hour >= 8.0 && simClock.hour < 9.75;
  const isLunch = !isWeekend && simClock.hour >= 11.75 && simClock.hour < 13.25;
  const isDusk = simClock.hour >= 17.25 && simClock.hour < 19.75;
  const isNight = simClock.hour >= 19.75 || simClock.hour < 5.5;
  const isLateCrunch = simClock.hour >= 18.75 && simClock.hour < 23.5 && workingLateCount > 0;

  // Contextual bottom pill
  let pillLabel = '';
  let pillStyle = isNight
    ? 'border-[#334155] bg-[#1e293b] text-[#93c5fd]'
    : 'border-[#B78352] bg-[#EBD9B7] text-[#5C3D21]';

  if (simClock.week === 12) {
    pillLabel = '★ Q2 EXEC REVIEW ★';
    pillStyle = 'border-[#B84839] bg-[#E11D48] text-white';
  } else if (simClock.week === 24) {
    pillLabel = '★ 6-MO VERDICT ★';
    pillStyle = 'border-[#B84839] bg-[#E11D48] text-white';
  } else if (isLunch) {
    pillLabel = 'LUNCH / DOORDASH';
    pillStyle = 'border-[#B84839] bg-[#E86A58]/15 text-[#A8202C]';
  } else if (isLateCrunch) {
    pillLabel = `LATE CRUNCH (${workingLateCount})`;
    pillStyle = 'border-[#f59e0b]/60 bg-[#78350f]/60 text-[#fde68a]';
  } else if (isNight) {
    pillLabel = 'OVERNIGHT · ZZZ';
    pillStyle = 'border-[#3b82f6]/40 bg-[#1e3a5f]/70 text-[#bfdbfe]';
  } else if (isCommute) {
    pillLabel = 'MORNING COMMUTE';
    pillStyle = 'border-[#4E8A47]/60 bg-[#4E8A47]/15 text-[#275424]';
  } else if (isWeekend) {
    pillLabel = 'WEEKEND CRUNCH';
    pillStyle = 'border-[#7c3aed]/40 bg-[#ede9fe] text-[#5b21b6]';
  } else if (simClock.week < 12) {
    const left = 12 - effectiveWeek;
    pillLabel = `REVIEW IN ${left} WK${left === 1 ? '' : 'S'}`;
    if (left <= 2) pillStyle = 'border-[#B84839] bg-[#E11D48] text-white';
  } else {
    const left = 24 - effectiveWeek;
    pillLabel = `FINAL IN ${left} WK${left === 1 ? '' : 'S'}`;
    if (left <= 2) pillStyle = 'border-[#B84839] bg-[#E11D48] text-white';
  }

  return (
    <div
      className="pointer-events-none absolute top-1.5 right-2 z-10 origin-top-right scale-[0.70] select-none sm:top-2 sm:right-2.5 sm:scale-[0.82] lg:top-2.5 lg:right-3 lg:scale-100"
      style={{ imageRendering: 'pixelated' }}
    >
      {/* Stardew-inspired Warm Studio Oak / Midnight Slate outer pixel frame */}
      <div
        className={`w-[178px] rounded-[4px] border-2 border-[#1F252F] p-[3px] shadow-[0_4px_0_rgba(15,23,42,0.55)] transition-colors duration-700 ${
          isNight ? 'bg-[#3C4654]' : 'bg-[#D4A373]'
        }`}
      >
        <div
          className={`rounded-[2px] border px-2 py-1.5 transition-colors duration-700 ${
            isNight
              ? 'border-[#1e293b] bg-[#131b2e] text-slate-100'
              : 'border-[#8F6037] bg-[#FBF3E1] text-[#1F252F]'
          }`}
        >
          {/* Row 1: Day / Month / Date + Pixel Sky Icon */}
          <div
            className={`flex items-center justify-between border-b pb-1 ${
              isNight ? 'border-slate-700/70' : 'border-[#D4A373]/70'
            }`}
          >
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-extrabold tracking-tight">
              <span className={isWeekend ? 'text-amber-500' : isNight ? 'text-slate-200' : 'text-[#272F3A]'}>
                {dayName}.
              </span>
              <span className={isNight ? 'text-sky-300' : 'text-[#4E8A47]'}>
                {monthName} {dayOfMonth}
              </span>
            </div>
            <PixelTimeIcon
              phase={
                isNight
                  ? 'night'
                  : isLunch
                  ? 'lunch'
                  : isDusk
                  ? 'dusk'
                  : isDawn
                  ? 'dawn'
                  : 'day'
              }
            />
          </div>

          {/* Row 2: Live 24/7 Clock + Week Badge */}
          <div className="mt-1 flex items-center justify-between">
            <span
              className={`font-mono text-[12.5px] font-black tracking-tight ${
                isNight ? 'text-amber-200' : 'text-[#1F252F]'
              }`}
            >
              {timeStr}
            </span>
            <span className="rounded-[2px] border border-[#1F252F]/70 bg-[#3C4654] px-1.5 py-[1px] font-mono text-[9.5px] font-bold text-[#F8FAFC]">
              WK {effectiveWeek}/24
            </span>
          </div>

          {/* Row 3: Contextual Status / Review Countdown Pill */}
          <div
            className={`mt-1.5 flex items-center justify-center rounded-[2px] border px-1.5 py-[2px] font-mono text-[8.5px] font-extrabold tracking-wide ${pillStyle}`}
          >
            {pillLabel}
          </div>
        </div>
      </div>
    </div>
  );
};

const PixelTimeIcon: React.FC<{
  phase: 'dawn' | 'day' | 'lunch' | 'dusk' | 'night';
}> = ({ phase }) => {
  if (phase === 'night') {
    // Crisp 10x10 pixel crescent moon & twinkling stars
    return (
      <svg width="14" height="14" viewBox="0 0 10 10" shapeRendering="crispEdges">
        <rect x="3" y="2" width="4" height="1" fill="#FDE047" />
        <rect x="2" y="3" width="3" height="4" fill="#FDE047" />
        <rect x="3" y="7" width="4" height="1" fill="#FDE047" />
        <rect x="4" y="4" width="2" height="2" fill="#131B2E" />
        <rect x="8" y="2" width="1" height="1" fill="#93C5FD" />
        <rect x="7" y="5" width="1" height="1" fill="#E0F2FE" />
      </svg>
    );
  }
  if (phase === 'lunch') {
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
  if (phase === 'dusk' || phase === 'dawn') {
    return (
      <svg width="14" height="14" viewBox="0 0 10 10" shapeRendering="crispEdges">
        <rect x="3" y="3" width="4" height="4" fill={phase === 'dawn' ? '#FB923C' : '#F97316'} />
        <rect x="4" y="4" width="2" height="2" fill="#FDE047" />
        <rect x="4" y="1" width="2" height="1" fill="#EA580C" />
        <rect x="1" y="4" width="1" height="2" fill="#EA580C" />
        <rect x="8" y="4" width="1" height="2" fill="#EA580C" />
        <rect x="1" y="8" width="8" height="1" fill="#3C4654" />
      </svg>
    );
  }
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
