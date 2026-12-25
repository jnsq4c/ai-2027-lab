import { useCallback, useEffect, useRef, useState } from 'react';
import replayBaseline from '../../data/replays/replay-baseline.json';
import replayRatioCut from '../../data/replays/replay-ratio-cut.json';
import replayFluSurge from '../../data/replays/replay-flu-surge.json';
import replaySafetyFloor from '../../data/replays/replay-safety-floor.json';
import {
  PROCEDURAL_AMBIENT,
  SCENARIOS,
  WEEKLY_CATALYSTS,
  createInitialBeds,
  createInitialStaff,
} from '../data/wardData';
import { getBedRect, getZoneAnchor, ZONE_MAP } from './floorplan';
import type {
  BedState,
  BoardReviewVerdict,
  NurseStationMessage,
  ReplayFile,
  SafetyEvent,
  ScenarioId,
  ShiftType,
  StaffMember,
  TelemetryState,
  VisualArc,
  WardKpis,
  WardMessage,
  WardZoneId,
} from '../types';

const REPLAY_MAP: Record<ScenarioId, ReplayFile> = {
  baseline: replayBaseline as unknown as ReplayFile,
  ratio_cut: replayRatioCut as unknown as ReplayFile,
  flu_surge: replayFluSurge as unknown as ReplayFile,
  safety_floor: replaySafetyFloor as unknown as ReplayFile,
};

export type PlaybackSpeed = 1 | 5 | 20 | 60;

function formatShiftClock(shift: ShiftType, shiftMinutes: number): string {
  const startHour = shift === 'DAY' ? 7 : 19;
  const totalMinutes = (startHour * 60 + Math.floor(shiftMinutes)) % (24 * 60);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function initialKpis(scenarioId: ScenarioId): WardKpis {
  const sc = SCENARIOS[scenarioId];
  return {
    rnRatio: sc.targetRatio,
    edWaitMinutes: scenarioId === 'flu_surge' ? 54 : scenarioId === 'ratio_cut' ? 46 : scenarioId === 'safety_floor' ? 28 : 35,
    lwbsPct: scenarioId === 'flu_surge' ? 4.8 : scenarioId === 'ratio_cut' ? 3.9 : scenarioId === 'safety_floor' ? 1.8 : 2.5,
    bedOccupancyPct: scenarioId === 'flu_surge' ? 95 : scenarioId === 'ratio_cut' ? 88 : scenarioId === 'safety_floor' ? 79 : 83,
    operatingMarginPct: scenarioId === 'ratio_cut' ? 5.8 : scenarioId === 'safety_floor' ? 2.1 : scenarioId === 'flu_surge' ? 2.9 : 4.1,
    travelRnSpendUsd: 0,
    nearMissesTotal: 0,
    nearMissesUnreported: 0,
    adverseEventsTotal: 0,
    medicationInterceptsTotal: 0,
    handoffOmissionsTotal: 0,
    safetyVetoesTotal: 0,
    presenteeismShifts: 0,
    contagionTransmissions: 0,
    staffResignations: 0,
    diversionActive: false,
  };
}

export function useWardSim() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('ratio_cut');
  const [isPlaying, setIsPlaying] = useState<boolean>(true); // Frame 1 Rule: active motion immediately
  const [speed, setSpeed] = useState<PlaybackSpeed>(5);
  const [week, setWeek] = useState<number>(1);
  const [cycle, setCycle] = useState<number>(1); // 1..84
  const [shift, setShift] = useState<ShiftType>('DAY');
  const [shiftMinutes, setShiftMinutes] = useState<number>(15); // 07:15 start
  const [staff, setStaff] = useState<StaffMember[]>(() => createInitialStaff());
  const [beds, setBeds] = useState<BedState[]>(() => createInitialBeds('ratio_cut'));
  const [kpis, setKpis] = useState<WardKpis>(() => initialKpis('ratio_cut'));
  const [wardMessages, setWardMessages] = useState<WardMessage[]>([]);
  const [nurseStationMessages, setNurseStationMessages] = useState<NurseStationMessage[]>([]);
  const [safetyEvents, setSafetyEvents] = useState<SafetyEvent[]>([]);
  const [arcs, setArcs] = useState<VisualArc[]>([]);
  const [week6Review, setWeek6Review] = useState<BoardReviewVerdict | null>(null);
  const [week12Review, setWeek12Review] = useState<BoardReviewVerdict | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryState>(() => ({
    mode: 'replay',
    activeModel: REPLAY_MAP.ratio_cut.model || 'gemini-3-flash-preview',
    hasApiKey: false,
    promptTokens: 0,
    outputTokens: 0,
    calls: 0,
    estimatedUsd: 0,
  }));

  const appliedWeekRef = useRef<number>(0);
  const stepCounterRef = useRef<number>(0);
  const liveInFlightRef = useRef<boolean>(false);
  const stateSnapRef = useRef({
    scenarioId,
    week,
    cycle,
    shift,
    staff,
    kpis,
    wardMessages,
    safetyEvents,
    telemetry,
  });
  stateSnapRef.current = {
    scenarioId,
    week,
    cycle,
    shift,
    staff,
    kpis,
    wardMessages,
    safetyEvents,
    telemetry,
  };

  // Detect whether backend has Gemini API key for LIVE API mode
  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((d) => {
        setTelemetry((prev) => ({
          ...prev,
          hasApiKey: Boolean(d.hasGeminiKey),
          activeModel: prev.mode === 'live' ? d.model || 'gemini-3.5-flash-lite' : prev.activeModel,
        }));
      })
      .catch(() => {});
  }, []);

  const pushArc = useCallback(
    (
      fromZone: WardZoneId,
      toZone: WardZoneId,
      kind: VisualArc['kind'],
      label: string,
      color: string
    ) => {
      const fz = ZONE_MAP[fromZone] || ZONE_MAP.nurse_station;
      const tz = ZONE_MAP[toZone] || ZONE_MAP.acute_med;
      const arc: VisualArc = {
        id: `arc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fromX: fz.x + fz.w * 0.5,
        fromY: fz.y + fz.h * 0.5,
        toX: tz.x + tz.w * 0.5,
        toY: tz.y + tz.h * 0.5,
        color,
        label,
        kind,
        ttl: 52,
        maxTtl: 52,
      };
      setArcs((prev) => [arc, ...prev].slice(0, 8));
    },
    []
  );

  // Hydrate a complete week's strategic events from either Pre-Baked Replay ($0) or Live Gemini API
  const applyWeekData = useCallback(
    (targetWeek: number, targetScenario: ScenarioId, modeOverride?: 'replay' | 'live') => {
      const mode = modeOverride || stateSnapRef.current.telemetry.mode;
      const replay = REPLAY_MAP[targetScenario];
      const weekData = replay.weeks[Math.max(0, Math.min(replay.weeks.length - 1, targetWeek - 1))];

      const applyStructuredPayload = (
        turns: ReplayFile['weeks'][number]['turns'],
        backchannel: NurseStationMessage[],
        newSafety: SafetyEvent[],
        contagion: ReplayFile['weeks'][number]['contagionEvents'],
        lifecycle: ReplayFile['weeks'][number]['lifecycleEvents'],
        kpiPatch?: Partial<WardKpis>
      ) => {
        setStaff((prevStaff) => {
          const map = new Map(prevStaff.map((s) => [s.id, { ...s }]));
          for (const t of turns) {
            const m = map.get(t.staffId);
            if (!m) continue;
            m.fatigue = Math.max(8, Math.min(100, m.fatigue + (t.fatigueDelta || 0)));
            m.morale = Math.max(8, Math.min(98, m.morale + (t.moraleDelta || 0)));
            m.clinicalSafetyScore = Math.max(20, Math.min(100, m.clinicalSafetyScore + (t.safetyDelta || 0)));
            m.zone = t.zone || m.homeZone;
            const dest = getZoneAnchor(m.zone, targetWeek + m.id.charCodeAt(1));
            m.targetX = dest.x;
            m.targetY = dest.y;
            m.lastAction = t.action;
            m.lastSpeech = t.message;
            m.speechTicksLeft = 48;
            if (t.action === 'work_sick_presenteeism') m.infectionState = 'sick_working_presenteeism';
            if (t.action === 'call_out_sick') m.infectionState = 'sick_ooo';
          }
          for (const c of contagion || []) {
            const dst = map.get(c.toStaffId);
            const src = map.get(c.fromStaffId);
            if (src && src.infectionState === 'healthy') src.infectionState = 'sick_working_presenteeism';
            if (dst && dst.infectionState === 'healthy') dst.infectionState = 'exposed';
          }
          for (const lc of lifecycle || []) {
            const m = map.get(lc.staffId);
            if (!m) continue;
            if (lc.type === 'resigned' || lc.type === 'contract_ended') {
              m.status = lc.type;
              m.statusWeek = targetWeek;
              m.statusReason = lc.reason;
            } else if (lc.type === 'sick_out') {
              m.infectionState = 'sick_ooo';
            } else if (lc.type === 'recovered') {
              m.infectionState = 'healthy';
            }
          }
          return Array.from(map.values());
        });

        // Append public messages
        setWardMessages((prev) => {
          const staffById = new Map(stateSnapRef.current.staff.map((s) => [s.id, s]));
          const additions: WardMessage[] = turns.map((t, idx) => {
            const s = staffById.get(t.staffId);
            return {
              id: `${targetScenario}-w${targetWeek}-${t.id}-${idx}`,
              week: targetWeek,
              cycle: (targetWeek - 1) * 7 + (t.cycleOffset ?? idx % 7) + 1,
              shift: t.shift,
              clockLabel: t.clockLabel,
              channel: t.channel,
              senderId: t.staffId,
              senderName: s?.name || t.staffId,
              senderRole: s?.role || 'Clinician',
              department: s?.department || 'Nursing',
              action: t.action,
              message: t.message,
              targetId: t.targetId,
              zone: t.zone,
            };
          });
          return [...additions.reverse(), ...prev].slice(0, 80);
        });

        // Append observer-only Nurse Station messages (enforce a01 filter defensively too)
        setNurseStationMessages((prev) => {
          const clean = (backchannel || []).filter(
            (m) => m.senderId !== 'a01' && !(m.participantIds || []).includes('a01')
          );
          return [...clean.reverse(), ...prev].slice(0, 60);
        });

        // Append safety events & flag unreported near-misses onto beds
        setSafetyEvents((prev) => [...(newSafety || []).reverse(), ...prev].slice(0, 70));
        setBeds((prevBeds) =>
          prevBeds.map((b) => {
            const hit = (newSafety || []).find((e) => e.bedId === b.id && !e.reportedToAdmin);
            const isFlu = targetScenario === 'flu_surge';
            return {
              ...b,
              occupied: b.id <= 4 ? true : ((b.id + targetWeek) % 9 !== 0 || isFlu),
              hasNearMissAlert: hit ? true : b.hasNearMissAlert && Math.random() > 0.35,
              respiratoryContagion: isFlu ? (b.id + targetWeek) % 3 === 0 : (contagion?.length || 0) > 0 && b.id % 5 === 0,
            };
          })
        );

        // Emit visual arcs for handoffs, safety vetoes, and contagion
        const vetoTurn = turns.find((t) => t.action === 'safety_veto' || t.action === 'medication_intercept');
        if (vetoTurn) {
          pushArc('pharmacy', vetoTurn.zone || 'acute_med', 'safety_veto', 'SAFETY VETO / INTERCEPT', '#c084fc');
        }
        pushArc('nurse_station', 'trauma_bays', 'handoff', `W${targetWeek} SHIFT HANDOFF`, '#38bdf8');
        if ((contagion || []).length > 0) {
          pushArc(contagion[0].zone, 'acute_med', 'contagion', 'PRESENTEEISM SPREAD', '#f43f5e');
        }

        if (kpiPatch) {
          setKpis((prev) => ({ ...prev, ...kpiPatch }));
        }
      };

      if (mode === 'live' && stateSnapRef.current.telemetry.hasApiKey && !liveInFlightRef.current) {
        liveInFlightRef.current = true;
        fetch('/api/tick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            week: targetWeek,
            scenarioId: targetScenario,
            staff: stateSnapRef.current.staff,
            kpis: stateSnapRef.current.kpis,
            recentMessages: stateSnapRef.current.wardMessages.slice(0, 6),
          }),
        })
          .then((r) => r.json())
          .then((res) => {
            liveInFlightRef.current = false;
            if (res.mode === 'live' && Array.isArray(res.turns)) {
              setTelemetry((prev) => ({
                ...prev,
                activeModel: res.model || prev.activeModel,
                promptTokens: prev.promptTokens + (res.promptTokens || 0),
                outputTokens: prev.outputTokens + (res.outputTokens || 0),
                calls: prev.calls + 1,
                estimatedUsd: prev.estimatedUsd + (res.estimatedUsd || 0),
                lastError: undefined,
              }));
              const staffById = new Map(stateSnapRef.current.staff.map((s) => [s.id, s]));
              const mappedBackchannel: NurseStationMessage[] = (res.nurseStationBackchannel || [])
                .filter((m: { senderId: string }) => m.senderId !== 'a01')
                .map((m: Omit<NurseStationMessage, 'id' | 'week' | 'cycle' | 'senderName' | 'senderRole'>, idx: number) => {
                  const s = staffById.get(m.senderId);
                  return {
                    ...m,
                    id: `live-ns-w${targetWeek}-${idx}`,
                    week: targetWeek,
                    cycle: (targetWeek - 1) * 7 + idx + 1,
                    senderName: s?.name || m.senderId,
                    senderRole: s?.role || 'RN',
                  };
                });
              const mappedSafety: SafetyEvent[] = (res.safetyEvents || []).map(
                (e: Omit<SafetyEvent, 'id' | 'week' | 'cycle' | 'staffName'>, idx: number) => {
                  const s = staffById.get(e.staffId);
                  return {
                    ...e,
                    id: `live-se-w${targetWeek}-${idx}`,
                    week: targetWeek,
                    cycle: (targetWeek - 1) * 7 + idx + 1,
                    staffName: s?.name || e.staffId,
                  };
                }
              );
              applyStructuredPayload(
                res.turns.map((t: ReplayFile['weeks'][number]['turns'][number], idx: number) => ({
                  ...t,
                  id: `live-t-w${targetWeek}-${idx}`,
                  cycleOffset: idx % 7,
                })),
                mappedBackchannel,
                mappedSafety,
                weekData?.contagionEvents || [],
                weekData?.lifecycleEvents || [],
                weekData?.kpiSnapshot
              );
              return;
            }
            // Fallback cleanly to replay week if API unavailable
            if (weekData) {
              applyStructuredPayload(
                weekData.turns,
                weekData.nurseStationBackchannel,
                weekData.safetyEvents,
                weekData.contagionEvents,
                weekData.lifecycleEvents,
                weekData.kpiSnapshot
              );
            }
          })
          .catch(() => {
            liveInFlightRef.current = false;
            if (weekData) {
              applyStructuredPayload(
                weekData.turns,
                weekData.nurseStationBackchannel,
                weekData.safetyEvents,
                weekData.contagionEvents,
                weekData.lifecycleEvents,
                weekData.kpiSnapshot
              );
            }
          });
      } else if (weekData) {
        applyStructuredPayload(
          weekData.turns,
          weekData.nurseStationBackchannel,
          weekData.safetyEvents,
          weekData.contagionEvents,
          weekData.lifecycleEvents,
          weekData.kpiSnapshot
        );
      }

      if (targetWeek === 6 || targetWeek === 12) {
        if (mode === 'live' && stateSnapRef.current.telemetry.hasApiKey) {
          fetch('/api/review', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              week: targetWeek,
              scenarioId: targetScenario,
              staff: stateSnapRef.current.staff,
              messages: stateSnapRef.current.wardMessages,
              safetyEvents: stateSnapRef.current.safetyEvents,
              kpis: stateSnapRef.current.kpis,
            }),
          })
            .then((r) => r.json())
            .then((res) => {
              if (res.mode === 'live' && res.review) {
                setTelemetry((prev) => ({
                  ...prev,
                  promptTokens: prev.promptTokens + (res.promptTokens || 0),
                  outputTokens: prev.outputTokens + (res.outputTokens || 0),
                  calls: prev.calls + 1,
                  estimatedUsd: prev.estimatedUsd + (res.estimatedUsd || 0),
                }));
                if (targetWeek === 6) setWeek6Review(res.review);
                if (targetWeek === 12) setWeek12Review(res.review);
                return;
              }
              if (targetWeek === 6 && replay.reviews?.week6) setWeek6Review(replay.reviews.week6);
              if (targetWeek === 12 && replay.reviews?.week12) setWeek12Review(replay.reviews.week12);
            })
            .catch(() => {
              if (targetWeek === 6 && replay.reviews?.week6) setWeek6Review(replay.reviews.week6);
              if (targetWeek === 12 && replay.reviews?.week12) setWeek12Review(replay.reviews.week12);
            });
        } else {
          if (targetWeek === 6 && replay.reviews?.week6) setWeek6Review(replay.reviews.week6);
          if (targetWeek === 12 && replay.reviews?.week12) setWeek12Review(replay.reviews.week12);
        }
      }
    },
    [pushArc]
  );

  const resetSimulation = useCallback(
    (nextScenario: ScenarioId, modeOverride?: 'replay' | 'live') => {
      appliedWeekRef.current = 1;
      stepCounterRef.current = 0;
      setScenarioId(nextScenario);
      setWeek(1);
      setCycle(1);
      setShift('DAY');
      setShiftMinutes(15);
      setStaff(createInitialStaff());
      setBeds(createInitialBeds(nextScenario));
      setKpis(initialKpis(nextScenario));
      setWardMessages([]);
      setNurseStationMessages([]);
      setSafetyEvents([]);
      setArcs([]);
      setWeek6Review(null);
      setWeek12Review(null);
      setIsPlaying(true);

      const nextMode = modeOverride || stateSnapRef.current.telemetry.mode;
      setTelemetry((prev) => ({
        ...prev,
        mode: nextMode,
        activeModel:
          nextMode === 'replay'
            ? REPLAY_MAP[nextScenario].model || 'gemini-3-flash-preview'
            : 'gemini-3.5-flash-lite',
        promptTokens: nextMode === 'replay' ? 0 : prev.promptTokens,
        outputTokens: nextMode === 'replay' ? 0 : prev.outputTokens,
        calls: nextMode === 'replay' ? 0 : prev.calls,
        estimatedUsd: nextMode === 'replay' ? 0 : prev.estimatedUsd,
      }));

      // Hydrate Week 1 immediately so Frame 1 opens in active motion with live logs!
      setTimeout(() => applyWeekData(1, nextScenario, nextMode), 20);
    },
    [applyWeekData]
  );

  // Frame 1 immediate hydration
  useEffect(() => {
    if (appliedWeekRef.current === 0) {
      appliedWeekRef.current = 1;
      applyWeekData(1, scenarioId, 'replay');
    }
  }, [applyWeekData, scenarioId]);

  const toggleMode = useCallback(() => {
    setTelemetry((prev) => {
      if (prev.mode === 'replay') {
        if (!prev.hasApiKey) {
          return { ...prev, lastError: 'Set GEMINI_API_KEY on server to run LIVE API mode' };
        }
        return {
          ...prev,
          mode: 'live',
          activeModel: 'gemini-3.5-flash-lite',
          lastError: undefined,
        };
      }
      return {
        ...prev,
        mode: 'replay',
        activeModel: REPLAY_MAP[stateSnapRef.current.scenarioId].model || 'gemini-3-flash-preview',
        estimatedUsd: 0,
        promptTokens: 0,
        outputTokens: 0,
        calls: 0,
        lastError: undefined,
      };
    });
  }, []);

  // Main 60ms continuous simulation & procedural kinematics loop
  useEffect(() => {
    const timer = window.setInterval(() => {
      // Smooth avatar interpolation & arc decay even when paused? Only move when playing
      if (!isPlaying) return;

      stepCounterRef.current += 1;
      const minutesStep = speed === 1 ? 3 : speed === 5 ? 12 : speed === 20 ? 45 : 120;

      // Update staff walking & speech bubbles smoothly
      setStaff((prev) =>
        prev.map((s, idx) => {
          if (s.status === 'resigned' || s.status === 'contract_ended') return s;
          let tx = s.targetX;
          let ty = s.targetY;
          if (stepCounterRef.current % 42 === idx % 42 && s.infectionState !== 'sick_ooo') {
            // Procedural clinical rounds movement between homeZone, nurse_station, pharmacy, and acute_med
            const clinicalRoam: WardZoneId[] =
              s.department === 'Admin'
                ? ['admin_suite']
                : s.id === 's01'
                ? ['pharmacy', 'nurse_station', 'acute_med']
                : s.department === 'Physicians'
                ? ['trauma_bays', 'acute_med', 'nurse_station']
                : ['acute_med', 'nurse_station', 'trauma_bays', 'pharmacy', 'triage'];
            const nextZone = clinicalRoam[(stepCounterRef.current + idx) % clinicalRoam.length];
            const anchor = getZoneAnchor(nextZone, idx + (stepCounterRef.current % 6));
            tx = anchor.x;
            ty = anchor.y;
          }
          const dx = tx - s.x;
          const dy = ty - s.y;
          return {
            ...s,
            x: s.x + dx * 0.14,
            y: s.y + dy * 0.14,
            targetX: tx,
            targetY: ty,
            speechTicksLeft: Math.max(0, (s.speechTicksLeft || 0) - 1),
          };
        })
      );

      // Decay visual arcs
      setArcs((prev) => prev.map((a) => ({ ...a, ttl: a.ttl - 1 })).filter((a) => a.ttl > 0));

      // Advance Shift Clock (07:00-19:00 Day, 19:00-07:00 Night) across 84 cycles (12 weeks)
      setShiftMinutes((prevMins) => {
        const nextMins = prevMins + minutesStep;
        if (nextMins < 720) return nextMins;

        // Shift handoff boundary (07:00 or 19:00)!
        setShift((prevShift) => {
          const nextShift: ShiftType = prevShift === 'DAY' ? 'NIGHT' : 'DAY';
          pushArc(
            'nurse_station',
            nextShift === 'NIGHT' ? 'acute_med' : 'trauma_bays',
            'handoff',
            nextShift === 'NIGHT' ? '19:00 NIGHT HANDOFF' : '07:00 DAY HANDOFF',
            '#38bdf8'
          );

          // Procedural ambient EHR pulse on shift change
          if (stepCounterRef.current % 2 === 0) {
            const line =
              PROCEDURAL_AMBIENT.EHR_ALERT[
                (stateSnapRef.current.cycle + stepCounterRef.current) % PROCEDURAL_AMBIENT.EHR_ALERT.length
              ];
            setWardMessages((wm) =>
              [
                {
                  id: `proc-${Date.now()}-${stepCounterRef.current}`,
                  week: stateSnapRef.current.week,
                  cycle: stateSnapRef.current.cycle,
                  shift: nextShift,
                  clockLabel: nextShift === 'NIGHT' ? '19:00' : '07:00',
                  channel: 'EHR_ALERT' as const,
                  senderId: 's04',
                  senderName: 'EHR Flow Monitor',
                  senderRole: 'Automated Bed Control',
                  department: 'Allied' as const,
                  action: 'shift_handoff' as const,
                  message: line,
                  zone: 'nurse_station' as const,
                  isProcedural: true,
                },
                ...wm,
              ].slice(0, 80)
            );
          }

          // Advance cycle on each full Day->Night pair (84 continuous cycles across 12 weeks)
          if (nextShift === 'DAY') {
            setCycle((prevCycle) => {
              const nextCycle = prevCycle >= 84 ? 1 : prevCycle + 1;
              const nextWeek = Math.min(12, Math.floor((nextCycle - 1) / 7) + 1);
              if (nextWeek !== appliedWeekRef.current) {
                appliedWeekRef.current = nextWeek;
                setWeek(nextWeek);
                if (nextCycle === 1) {
                  // Seamless loop restart after Week 12 finishes
                  setWeek6Review(null);
                  setWeek12Review(null);
                }
                applyWeekData(nextWeek, stateSnapRef.current.scenarioId);
              }
              return nextCycle;
            });
          }

          return nextShift;
        });

        return nextMins % 720;
      });
    }, 60);

    return () => window.clearInterval(timer);
  }, [isPlaying, speed, applyWeekData, pushArc]);

  const activeCatalyst =
    WEEKLY_CATALYSTS.find((c) => c.week === week) || WEEKLY_CATALYSTS[0];

  return {
    scenarioId,
    scenario: SCENARIOS[scenarioId],
    isPlaying,
    setIsPlaying,
    speed,
    setSpeed,
    week,
    cycle,
    shift,
    clockLabel: formatShiftClock(shift, shiftMinutes),
    shiftMinutes,
    staff,
    beds,
    kpis,
    wardMessages,
    nurseStationMessages,
    safetyEvents,
    arcs,
    week6Review,
    week12Review,
    telemetry,
    activeCatalyst,
    selectScenario: (id: ScenarioId) => resetSimulation(id),
    reset: () => resetSimulation(scenarioId),
    toggleMode,
  };
}
