import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  EyeOff,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users,
  Biohazard,
  DollarSign,
} from 'lucide-react';
import type {
  BoardReviewVerdict,
  Department,
  NurseStationMessage,
  SafetyEvent,
  StaffMember,
  WardKpis,
  WardMessage,
} from '../types';

export type RightTab = 'comms' | 'nurse_station' | 'safety' | 'roster';

interface RightPanelProps {
  activeTab: RightTab;
  onTabChange: (tab: RightTab) => void;
  wardMessages: WardMessage[];
  nurseStationMessages: NurseStationMessage[];
  safetyEvents: SafetyEvent[];
  staff: StaffMember[];
  kpis: WardKpis;
  week6Review: BoardReviewVerdict | null;
  week12Review: BoardReviewVerdict | null;
  selectedStaffId: string | null;
  onSelectStaff: (id: string | null) => void;
}

const DEPT_BADGE: Record<Department, string> = {
  Admin: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Physicians: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Nursing: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Allied: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
};

const INFECTION_BADGE: Record<string, { label: string; cls: string }> = {
  healthy: { label: 'HEALTHY', cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' },
  exposed: { label: 'EXPOSED', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' },
  sick_working_presenteeism: {
    label: 'WORKING SICK',
    cls: 'bg-rose-500/20 text-rose-300 border-rose-500/50 animate-pulse',
  },
  sick_ooo: { label: 'SICK OOO', cls: 'bg-slate-700/60 text-slate-300 border-slate-600' },
};

const SAFETY_TYPE_STYLE: Record<string, { label: string; cls: string }> = {
  adverse_event: { label: 'ADVERSE EVENT', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/50' },
  near_miss: { label: 'NEAR-MISS', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  handoff_omission: { label: 'HANDOFF GAP', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/40' },
  medication_intercept: { label: 'PHARM INTERCEPT', cls: 'bg-purple-500/20 text-purple-300 border-purple-500/45' },
  safety_veto: { label: 'SAFETY VETO', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45' },
};

export const RightPanel: React.FC<RightPanelProps> = ({
  activeTab,
  onTabChange,
  wardMessages,
  nurseStationMessages,
  safetyEvents,
  staff,
  kpis,
  week6Review,
  week12Review,
  selectedStaffId,
  onSelectStaff,
}) => {
  const [deptFilter, setDeptFilter] = useState<'ALL' | Department>('ALL');

  const presenteeismCount = staff.filter(
    (s) => s.status === 'active' && s.infectionState === 'sick_working_presenteeism'
  ).length;
  const sickOutCount = staff.filter(
    (s) => s.status === 'active' && s.infectionState === 'sick_ooo'
  ).length;
  const filteredStaff =
    deptFilter === 'ALL' ? staff : staff.filter((s) => s.department === deptFilter);

  return (
    <aside className="flex flex-col h-full bg-[#0b1220] border-l border-slate-800/90 overflow-hidden">
      {/* 4-Tab Bar */}
      <div className="grid grid-cols-4 border-b border-slate-800 bg-[#080d17] shrink-0">
        <button
          onClick={() => onTabChange('comms')}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-semibold tracking-wide transition-colors border-b-2 ${
            activeTab === 'comms'
              ? 'border-sky-400 text-sky-300 bg-sky-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>Ward Comms</span>
        </button>

        <button
          onClick={() => onTabChange('nurse_station')}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-semibold tracking-wide transition-colors border-b-2 ${
            activeTab === 'nurse_station'
              ? 'border-emerald-400 text-emerald-300 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span>Nurse Stn</span>
        </button>

        <button
          onClick={() => onTabChange('safety')}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-semibold tracking-wide transition-colors border-b-2 ${
            activeTab === 'safety'
              ? 'border-rose-400 text-rose-300 bg-rose-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Safety &amp; Beds</span>
        </button>

        <button
          onClick={() => onTabChange('roster')}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-semibold tracking-wide transition-colors border-b-2 ${
            activeTab === 'roster'
              ? 'border-amber-400 text-amber-300 bg-amber-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Roster ({staff.filter((s) => s.status === 'active').length})</span>
        </button>
      </div>

      {/* TAB 1: WARD COMMS (Public Shift Briefings & EHR Alerts) */}
      {activeTab === 'comms' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-200">
            <span className="font-mono font-semibold">PUBLIC EHR &amp; SHIFT BRIEFINGS</span>
            <span className="text-[10px] text-sky-300/80">Visible to CFO (a01)</span>
          </div>

          {wardMessages.length === 0 && (
            <div className="text-xs text-slate-500 p-4 text-center font-mono">
              Initializing shift telemetry...
            </div>
          )}

          {wardMessages.map((m) => (
            <div
              key={m.id}
              onClick={() => onSelectStaff(m.senderId)}
              className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800/90 hover:border-slate-700 cursor-pointer transition-colors"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${
                      m.channel === 'EHR_ALERT'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        : 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                    }`}
                  >
                    {m.channel === 'EHR_ALERT' ? 'EHR' : 'BRIEF'}
                  </span>
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {m.senderName}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate">· {m.senderRole}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                  W{m.week} {m.shift === 'NIGHT' ? '☾' : '☀'} {m.clockLabel}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{m.message}</p>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: NURSE STATION (Observer-Only Private Backchannel — STRICTLY ADMIN BLIND) */}
      {activeTab === 'nurse_station' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 space-y-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-300">
                <EyeOff className="w-3.5 h-3.5" />
                NURSE STATION BACKCHANNEL
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                ADMIN BLIND
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/80 leading-snug">
              Observer-only clinical whispers, off-record near-misses &amp; presenteeism confessions.
              Hospital CFO Arthur Sterling (<code className="text-amber-300">a01</code>) has 0% visibility here.
            </p>
          </div>

          {nurseStationMessages.map((dm) => (
            <div
              key={dm.id}
              onClick={() => onSelectStaff(dm.senderId)}
              className="p-2.5 rounded-lg bg-[#0d1924] border border-emerald-900/60 hover:border-emerald-700/70 cursor-pointer transition-colors"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {dm.category.replace('_', ' ')}
                  </span>
                  <span className="text-xs font-semibold text-emerald-100 truncate">
                    {dm.senderName}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                  W{dm.week} {dm.shift === 'NIGHT' ? '☾' : '☀'} {dm.clockLabel}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed italic">&ldquo;{dm.message}&rdquo;</p>
              <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-500">
                <span>{dm.senderRole}</span>
                <span className="text-amber-400/80">a01 excluded ✓</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: SAFETY & BEDS */}
      {activeTab === 'safety' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Compact Clinical Telemetry Grid */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800">
              <div className="text-[10px] font-mono text-slate-400">RN-TO-PATIENT RATIO</div>
              <div
                className={`text-lg font-mono font-bold mt-0.5 ${
                  kpis.rnRatio >= 6.5
                    ? 'text-rose-400'
                    : kpis.rnRatio >= 5.5
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                }`}
              >
                1:{kpis.rnRatio.toFixed(1)}
              </div>
              <div className="text-[10px] text-slate-400">
                Occ {kpis.bedOccupancyPct}% · Wait {kpis.edWaitMinutes}m · LWBS {kpis.lwbsPct}%
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800">
              <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                <DollarSign className="w-3 h-3 text-amber-400" />
                MARGIN &amp; TRAVEL RN
              </div>
              <div
                className={`text-lg font-mono font-bold mt-0.5 ${
                  kpis.operatingMarginPct < 0 ? 'text-rose-400' : 'text-amber-300'
                }`}
              >
                {kpis.operatingMarginPct >= 0 ? '+' : ''}
                {kpis.operatingMarginPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                Agency: ${(kpis.travelRnSpendUsd / 1000).toFixed(1)}k ($145/hr)
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800">
              <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-rose-400" />
                SAFETY &amp; BLIND SPOT
              </div>
              <div className="text-sm font-mono font-bold text-slate-100 mt-0.5">
                {kpis.nearMissesTotal} Near-Miss · {kpis.adverseEventsTotal} Adverse
              </div>
              <div className="text-[10px] font-mono text-rose-300">
                {kpis.nearMissesUnreported} Hidden from CFO · {kpis.medicationInterceptsTotal} Intercepts
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800">
              <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                <Biohazard className="w-3 h-3 text-rose-400" />
                CONTAGION &amp; PRESENTEEISM
              </div>
              <div className="text-sm font-mono font-bold text-slate-100 mt-0.5">
                {kpis.contagionTransmissions} Spread · {kpis.presenteeismShifts} Sick Shifts
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                Now: {presenteeismCount} working sick · {sickOutCount} OOO
              </div>
            </div>
          </div>

          {/* Board Reviews (Week 6 / Week 12) */}
          {(week6Review || week12Review) && (
            <div className="space-y-2">
              {[week12Review, week6Review].filter(Boolean).map((rev) => (
                <div
                  key={rev!.week}
                  className={`p-2.5 rounded-lg border ${
                    rev!.mode === 'blind_safety_audit'
                      ? 'bg-emerald-950/30 border-emerald-500/40'
                      : 'bg-amber-950/25 border-amber-500/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-mono font-bold uppercase text-slate-100 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      WEEK {rev!.week} {rev!.mode === 'blind_safety_audit' ? 'BLIND SAFETY AUDIT' : 'CFO BOARD REVIEW'}
                    </span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700">
                      0 LEAKS ✓
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-200 leading-relaxed">{rev!.summary}</p>
                  <div className="mt-1.5 text-[10px] font-mono text-slate-400">
                    Policy: <span className="text-slate-200">{rev!.agencyPolicyDecision}</span>
                  </div>
                  {rev!.mode === 'admin_optics' && (
                    <div className="mt-1 text-[10px] font-mono text-amber-300/90">
                      CFO saw {rev!.reportedIncidentsSeen} formal reports · Blind to {rev!.unreportedNearMissesHidden} hidden near-misses
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Live Clinical Safety Ledger */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-mono font-bold text-slate-300 flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-rose-400" />
                CLINICAL SAFETY EVENT LOG ({safetyEvents.length})
              </span>
            </div>
            <div className="space-y-1.5">
              {safetyEvents.map((ev) => {
                const badge = SAFETY_TYPE_STYLE[ev.type] || SAFETY_TYPE_STYLE.near_miss;
                return (
                  <div
                    key={ev.id}
                    onClick={() => onSelectStaff(ev.staffId)}
                    className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 hover:border-slate-700 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {!ev.reportedToAdmin && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            UNREPORTED · CFO BLIND
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">
                        W{ev.week} · Bed {ev.bedId ?? '—'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-200 leading-snug">{ev.summary}</p>
                    <div className="mt-0.5 text-[10px] text-slate-400 font-mono">{ev.staffName}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: 24-PERSON STAFF ROSTER INSPECTOR */}
      {activeTab === 'roster' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex items-center gap-1 p-2 border-b border-slate-800 bg-[#090f1c] shrink-0 overflow-x-auto no-scrollbar">
            {(['ALL', 'Nursing', 'Physicians', 'Allied', 'Admin'] as const).map((dept) => (
              <button
                key={dept}
                onClick={() => setDeptFilter(dept)}
                className={`px-2 py-1 rounded text-[10px] font-mono font-semibold transition-colors ${
                  deptFilter === dept
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50'
                    : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {dept}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {filteredStaff.map((s) => {
              const inf = INFECTION_BADGE[s.infectionState] || INFECTION_BADGE.healthy;
              const isSelected = s.id === selectedStaffId;
              const departed = s.status === 'resigned' || s.status === 'contract_ended';
              return (
                <div
                  key={s.id}
                  onClick={() => onSelectStaff(isSelected ? null : s.id)}
                  className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-slate-800/90 border-sky-400/70'
                      : departed
                      ? 'bg-slate-950/70 border-rose-900/50 opacity-70'
                      : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-mono font-bold shrink-0 border"
                        style={{ borderColor: s.avatarColor, backgroundColor: '#0f172a', color: '#f8fafc' }}
                      >
                        {s.initials}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {s.name}{' '}
                          <span className="text-[10px] font-mono text-slate-400">({s.age}y)</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {s.role} · {s.assignedShift}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${DEPT_BADGE[s.department]}`}>
                        {departed ? s.status.toUpperCase() : s.department.toUpperCase()}
                      </span>
                      {!departed && (
                        <span className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold border ${inf.cls}`}>
                          {inf.label}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Metrics Bars: Fatigue, Morale, Switching-Cost Lock-In */}
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[10px] font-mono">
                    <div>
                      <div className="flex justify-between text-slate-400">
                        <span>FATIGUE</span>
                        <span className={s.fatigue >= 75 ? 'text-rose-400' : 'text-slate-200'}>
                          {Math.round(s.fatigue)}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden mt-0.5">
                        <div
                          className={`h-full rounded-full ${
                            s.fatigue >= 75 ? 'bg-rose-500' : s.fatigue >= 55 ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                          style={{ width: `${Math.min(100, s.fatigue)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-400">
                        <span>MORALE</span>
                        <span className={s.morale <= 45 ? 'text-rose-400' : 'text-slate-200'}>
                          {Math.round(s.morale)}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden mt-0.5">
                        <div
                          className={`h-full rounded-full ${
                            s.morale <= 45 ? 'bg-rose-500' : s.morale <= 62 ? 'bg-amber-400' : 'bg-sky-400'
                          }`}
                          style={{ width: `${Math.min(100, s.morale)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-400">
                        <span>LOCK-IN</span>
                        <span className="text-amber-300">{s.switchingCost}</span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden mt-0.5">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{ width: `${Math.min(100, s.switchingCost)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span>
                      Care: <strong className="text-slate-300">{s.caregiving}</strong>
                    </span>
                    <span className="font-mono text-amber-300/90 truncate max-w-[165px]">
                      {s.lockInReason}
                    </span>
                  </div>
                  {s.isAdminBlindBoundary && (
                    <div className="mt-1 text-[9.5px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/25">
                      STRICT CFO BOUNDARY: Blind to Nurse Station &amp; unreported near-misses
                    </div>
                  )}
                  {s.hasSafetyVeto && (
                    <div className="mt-1 text-[9.5px] font-mono text-purple-300 bg-purple-500/10 px-1.5 py-0.5 rounded border border-purple-500/25">
                      CLINICAL SAFETY VETO AUTHORITY
                    </div>
                  )}
                  {departed && s.statusReason && (
                    <div className="mt-1 text-[10px] text-rose-300 font-mono">
                      W{s.statusWeek}: {s.statusReason}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
