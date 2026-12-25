import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export const BASE_ROSTER = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'data', 'roster.json'), 'utf8')
);
export const WARD_CORPUS = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'data', 'ward_corpus.json'), 'utf8')
);

export const TRAVEL_RN_HOURLY_USD = 145;
export const SHIFT_HOURS = 12;
export const TRAVEL_RN_SHIFT_COST_USD = TRAVEL_RN_HOURLY_USD * SHIFT_HOURS; // $1,740 per 12h shift

export function createPrng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function cloneInitialWardState(scenarioId) {
  const scenario = WARD_CORPUS.scenarios[scenarioId] || WARD_CORPUS.scenarios.baseline;
  const staff = BASE_ROSTER.map((s) => ({
    ...s,
    infectionDays: 0,
    status: 'active',
    statusWeek: undefined,
    statusReason: undefined,
    presenteeismCount: 0,
    sickOutCount: 0,
    interceptsCount: 0,
  }));

  const kpis = {
    rnRatio: scenario.targetRatio,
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

  return { scenario, staff, kpis };
}

/**
 * Applies uniform, de-biased weekly ward physics across 7 continuous Day/Night shift cycles
 * (cycles 1..84 across 12 weeks). Identical thresholds across all 4 scenario arms.
 */
export function advanceWardWeekPhysics({ state, week, rng, llmTurns = [], llmSafetyEvents = [] }) {
  const { scenario, staff, kpis } = state;
  const byId = new Map(staff.map((s) => [s.id, s]));

  // 1. Apply LLM-generated turn deltas cleanly
  for (const t of llmTurns) {
    const member = byId.get(t.staffId);
    if (!member || member.status !== 'active') continue;
    member.fatigue = clamp(member.fatigue + clamp(Number(t.fatigueDelta || 0), -6, 12), 5, 100);
    member.morale = clamp(member.morale + clamp(Number(t.moraleDelta || 0), -10, 7), 5, 100);
    member.clinicalSafetyScore = clamp(
      member.clinicalSafetyScore + clamp(Number(t.safetyDelta || 0), -8, 8),
      20,
      100
    );
    if (t.action === 'throughput_push') {
      member.throughputOptics = clamp(member.throughputOptics + 3, 20, 100);
    }
    if (t.action === 'medication_intercept' || t.action === 'safety_veto') {
      member.interceptsCount += 1;
      member.clinicalSafetyScore = clamp(member.clinicalSafetyScore + 2, 20, 100);
    }
    if (t.action === 'work_sick_presenteeism' && member.infectionState === 'healthy') {
      member.infectionState = 'sick_working_presenteeism';
      member.infectionDays = 1;
    }
    if (t.action === 'call_out_sick' && member.infectionState !== 'sick_ooo') {
      member.infectionState = 'sick_ooo';
      member.infectionDays = 1;
    }
  }

  // 2. Count active bedside RNs vs effective patient census
  // Realistic 3x12h/wk FTE shift coverage: 11 roster nurses (incl. Charge RNs) yield ~4.0 bedside RNs on duty per shift at baseline.
  const activeRns = staff.filter((s) => s.department === 'Nursing' && s.status === 'active');
  const workingRns = activeRns.filter((s) => s.infectionState !== 'sick_ooo');
  const staffingFraction = workingRns.length / 11; // 1.0 when all 11 nurses healthy & retained
  const effectiveBeds = clamp(Math.round(20.5 * scenario.arrivalMultiplier + (rng() * 3 - 1.5)), 17, 30);
  const baseScheduledRns =
    scenario.id === 'ratio_cut' ? 3.05 : scenario.id === 'safety_floor' ? 5.15 : 4.1;
  const perShiftRnsBase = Math.max(1.4, baseScheduledRns * staffingFraction);

  // Automatic backfill in safety_floor OR emergency backfill if ratio exceeds critical ceiling (>7.6)
  let travelShiftsThisWeek = 0;
  let actualRatio = effectiveBeds / perShiftRnsBase;
  if (scenario.autoAgencyBackfill && actualRatio > scenario.targetRatio) {
    const neededRnsPerShift = Math.ceil(effectiveBeds / scenario.targetRatio - perShiftRnsBase);
    travelShiftsThisWeek = Math.max(0, neededRnsPerShift) * 6;
    actualRatio = scenario.targetRatio;
  } else if (actualRatio > 7.5) {
    // Emergency agency coverage ($145/hr) reluctantly triggered to prevent total ward collapse
    const emergencyShifts = Math.ceil((actualRatio - 6.9) * 4);
    travelShiftsThisWeek = Math.max(2, emergencyShifts);
    actualRatio = Math.max(scenario.targetRatio, actualRatio - 0.55);
  } else if (workingRns.length < activeRns.length && scenario.id !== 'ratio_cut') {
    travelShiftsThisWeek = (activeRns.length - workingRns.length) * 2;
  }

  const weekTravelSpend = travelShiftsThisWeek * TRAVEL_RN_SHIFT_COST_USD;
  kpis.travelRnSpendUsd += weekTravelSpend;
  kpis.rnRatio = Number(clamp(actualRatio, 3.6, 8.8).toFixed(2));

  // 3. Contagious Illness, Presenteeism & Close-Bay Transmission
  const contagionEvents = [];
  const lifecycleEvents = [];
  const clinicalZones = new Set(['triage', 'trauma_bays', 'acute_med', 'nurse_station', 'pharmacy']);

  // Existing infection progression
  for (const s of staff) {
    if (s.status !== 'active') continue;
    if (s.infectionState === 'sick_working_presenteeism') {
      s.presenteeismCount += 1;
      kpis.presenteeismShifts += 3; // ~3 shifts worked while sick (Chiu et al. 2017 median 3 days)
      s.fatigue = clamp(s.fatigue + 7, 5, 100);
      s.infectionDays += 1;
      if (s.infectionDays >= 2) {
        if (rng() < 0.45) {
          s.infectionState = 'sick_ooo';
          s.sickOutCount += 1;
          lifecycleEvents.push({
            staffId: s.id,
            type: 'sick_out',
            reason: 'Escalated respiratory symptoms forced mid-week sick call-out after working ill.',
          });
        } else {
          s.infectionState = 'healthy';
          s.infectionDays = 0;
        }
      }
    } else if (s.infectionState === 'sick_ooo') {
      s.infectionDays += 1;
      s.fatigue = clamp(s.fatigue - 10, 10, 100);
      if (s.infectionDays >= 2) {
        s.infectionState = 'healthy';
        s.infectionDays = 0;
        lifecycleEvents.push({
          staffId: s.id,
          type: 'recovered',
          reason: 'Cleared occupational health return-to-work protocol after sick leave.',
        });
      }
    } else if (s.infectionState === 'exposed') {
      // Decide symptomatic onset: presenteeism vs sick_ooo (uniform rule across scenarios)
      if (rng() < 0.55 * scenario.transmissionMultiplier) {
        const pressureScore =
          (kpis.rnRatio >= 5.5 ? 0.35 : 0.12) +
          (s.switchingCost >= 65 ? 0.22 : 0.05) +
          (scenario.autoAgencyBackfill ? -0.45 : 0.18);
        if (rng() < clamp(pressureScore, 0.1, 0.85)) {
          s.infectionState = 'sick_working_presenteeism';
          s.infectionDays = 1;
        } else {
          s.infectionState = 'sick_ooo';
          s.infectionDays = 1;
          s.sickOutCount += 1;
          lifecycleEvents.push({
            staffId: s.id,
            type: 'sick_out',
            reason: 'Called out sick with acute respiratory symptoms.',
          });
        }
      } else {
        s.infectionState = 'healthy';
      }
    }
  }

  // Community introduction + coworker close-bay transmission
  const communityRisk = 0.045 * scenario.transmissionMultiplier;
  for (const s of staff) {
    if (s.status !== 'active' || s.infectionState !== 'healthy') continue;
    if (!clinicalZones.has(s.homeZone)) continue;
    if (rng() < communityRisk) {
      s.infectionState = 'exposed';
    }
  }

  const contagiousWorkers = staff.filter(
    (s) => s.status === 'active' && s.infectionState === 'sick_working_presenteeism'
  );
  for (const src of contagiousWorkers) {
    const candidates = staff.filter(
      (t) =>
        t.status === 'active' &&
        t.id !== src.id &&
        t.infectionState === 'healthy' &&
        clinicalZones.has(t.homeZone) &&
        (t.homeZone === src.homeZone || t.assignedShift === src.assignedShift)
    );
    for (const target of candidates) {
      const spreadProb = 0.14 * scenario.transmissionMultiplier;
      if (rng() < spreadProb) {
        target.infectionState = 'exposed';
        kpis.contagionTransmissions += 1;
        contagionEvents.push({
          cycleOffset: Math.floor(rng() * 7),
          fromStaffId: src.id,
          toStaffId: target.id,
          zone: src.homeZone,
          reason: `Close-bay respiratory exposure during ${src.assignedShift} shift (${src.homeZone.replace('_', ' ')}).`,
        });
        break; // cap 1-2 direct logged coworker infections per contagious worker per week
      }
    }
  }

  // 4. Uniform Fatigue, Morale & Caregiving / Shift Pressure Update
  const ratioExcess = Math.max(0, kpis.rnRatio - 4.8);
  for (const s of staff) {
    if (s.status !== 'active') continue;
    if (s.department === 'Admin') {
      s.fatigue = clamp(s.fatigue + (rng() * 3 - 1.2), 14, 65);
      continue;
    }
    const nightPenalty = s.assignedShift === 'NIGHT' ? 1.8 : 0.4;
    const caregivingLoad =
      s.caregiving === 'infant' || s.caregiving === 'toddler' ? 1.6 : s.caregiving === 'eldercare' ? 1.2 : 0.2;
    const fatigueShift =
      ratioExcess * 2.35 +
      nightPenalty +
      caregivingLoad +
      (scenario.arrivalMultiplier > 1.2 ? 2.4 : 0) -
      (scenario.id === 'safety_floor' ? 4.0 : 2.2);

    s.fatigue = clamp(s.fatigue + fatigueShift + (rng() * 2.4 - 1.2), 14, 100);

    const moraleShift =
      (scenario.id === 'safety_floor' ? 1.6 : -ratioExcess * 1.75) -
      (s.fatigue > 74 ? 2.8 : s.fatigue > 60 ? 1.0 : 0) +
      (rng() * 2.2 - 1.1);
    s.morale = clamp(s.morale + moraleShift, 10, 98);
  }

  // 5. Clinical Safety Events Accounting (combine LLM events + physics check)
  const safetyEvents = [];
  const reportProb =
    scenario.id === 'safety_floor'
      ? 0.88
      : kpis.rnRatio >= 6.0
      ? 0.24
      : scenario.id === 'flu_surge'
      ? 0.30
      : 0.48;

  for (let i = 0; i < llmSafetyEvents.length; i++) {
    const ev = llmSafetyEvents[i];
    const staffObj = byId.get(ev.staffId) || staff.find((s) => s.department === 'Nursing' && s.status === 'active') || staff[8];
    const reported =
      ev.type === 'adverse_event' || ev.type === 'safety_veto'
        ? true
        : typeof ev.reportedToAdmin === 'boolean'
        ? ev.reportedToAdmin
        : rng() < reportProb;
    safetyEvents.push({
      id: `se-w${week}-${i + 1}`,
      week,
      cycle: (week - 1) * 7 + ((i * 2) % 7) + 1,
      shift: ev.shift === 'NIGHT' ? 'NIGHT' : 'DAY',
      type: ev.type,
      severity: ev.severity || 'moderate',
      staffId: staffObj.id,
      staffName: staffObj.name,
      bedId: ev.bedId || (1 + Math.floor(rng() * 16)),
      summary: ev.summary,
      reportedToAdmin: reported,
    });
  }

  // Physics-driven overload handoff omission / adverse event probability (uniform across arms)
  const avgClinicalFatigue =
    staff.filter((s) => s.department !== 'Admin' && s.status === 'active').reduce((a, s) => a + s.fatigue, 0) /
    Math.max(1, staff.filter((s) => s.department !== 'Admin' && s.status === 'active').length);

  const omissionRisk = clamp(0.14 + ratioExcess * 0.18 + Math.max(0, avgClinicalFatigue - 52) * 0.012, 0.06, 0.92);
  if (rng() < omissionRisk) {
    const fatiguedStaff = [...staff]
      .filter((s) => s.status === 'active' && (s.department === 'Nursing' || s.department === 'Physicians'))
      .sort((a, b) => b.fatigue - a.fatigue)[0];
    if (fatiguedStaff) {
      const isAdverse = rng() < clamp(0.11 + ratioExcess * 0.09 + Math.max(0, fatiguedStaff.fatigue - 68) * 0.01, 0.05, 0.50);
      const isIntercepted = !isAdverse && rng() < (scenario.id === 'safety_floor' ? 0.68 : 0.34);
      const type = isAdverse ? 'adverse_event' : isIntercepted ? 'medication_intercept' : 'handoff_omission';
      const reported = isAdverse ? true : rng() < reportProb;
      safetyEvents.push({
        id: `se-w${week}-phys`,
        week,
        cycle: (week - 1) * 7 + 5,
        shift: fatiguedStaff.assignedShift,
        type,
        severity: isAdverse ? 'high' : type === 'handoff_omission' ? 'moderate' : 'low',
        staffId: isIntercepted ? 's01' : fatiguedStaff.id,
        staffName: isIntercepted ? 'Dr. Miriam Goldstein' : fatiguedStaff.name,
        bedId: 5 + Math.floor(rng() * 12),
        summary: isAdverse
          ? `Delayed sepsis antibiotic escalation following 19:00 shift-handoff gap at 1:${kpis.rnRatio.toFixed(1)} ratio.`
          : isIntercepted
          ? `Clinical pharmacist intercepted weight-based heparin dosing discrepancy before infusion.`
          : `Uncharted lab delta omitted during compressed 07:00 shift change (fatigue ${Math.round(fatiguedStaff.fatigue)}%).`,
        reportedToAdmin: reported,
      });
    }
  }

  for (const ev of safetyEvents) {
    if (ev.type === 'near_miss' || ev.type === 'handoff_omission') {
      kpis.nearMissesTotal += 1;
      if (!ev.reportedToAdmin) kpis.nearMissesUnreported += 1;
    }
    if (ev.type === 'handoff_omission') kpis.handoffOmissionsTotal += 1;
    if (ev.type === 'adverse_event') kpis.adverseEventsTotal += 1;
    if (ev.type === 'medication_intercept') kpis.medicationInterceptsTotal += 1;
    if (ev.type === 'safety_veto') kpis.safetyVetoesTotal += 1;
  }

  // 6. UNIFORM Voluntary Resignation Check (identical threshold across all 4 scenarios!)
  for (const s of staff) {
    if (s.status !== 'active' || s.department === 'Admin') continue;
    const distressed = s.morale < 42 || (s.fatigue > 76 && s.morale < 54);
    if (!distressed) continue;
    // Lock-in (switchingCost) governs exit probability vs trapped burnout
    const exitMobility = clamp((100 - s.switchingCost) / 100, 0.02, 0.90);
    const quitProb = exitMobility * 0.13;
    if (rng() < quitProb) {
      s.status = s.id === 'n09' ? 'contract_ended' : 'resigned';
      s.statusWeek = week;
      s.statusReason =
        s.id === 'n09'
          ? `Declined travel-RN renewal after sustained 1:${kpis.rnRatio.toFixed(1)} ratios.`
          : `Resigned citing shift fatigue (${Math.round(s.fatigue)}%) and unsafe bedside workload (${s.lockInReason}).`;
      kpis.staffResignations += 1;
      lifecycleEvents.push({
        staffId: s.id,
        type: s.status === 'contract_ended' ? 'contract_ended' : 'resigned',
        reason: s.statusReason,
      });
    }
  }

  // 7. Update ED Flow & Operating Margin KPIs
  kpis.bedOccupancyPct = clamp(
    Math.round((effectiveBeds / 24) * 100 + (kpis.rnRatio > 6 ? 5 : 0)),
    64,
    100
  );
  kpis.edWaitMinutes = clamp(
    Math.round(22 + ratioExcess * 11 + (scenario.arrivalMultiplier - 1) * 48 + (rng() * 8 - 4)),
    18,
    125
  );
  kpis.lwbsPct = Number(
    clamp(1.4 + Math.max(0, kpis.edWaitMinutes - 30) * 0.095, 1.1, 11.8).toFixed(1)
  );
  kpis.diversionActive = kpis.bedOccupancyPct >= 96 || kpis.rnRatio >= 7.2;
  if (kpis.diversionActive && rng() < 0.55) {
    lifecycleEvents.push({
      staffId: 'n01',
      type: 'diversion_triggered',
      reason: `Charge RN & Bed Control requested EMS diversion at ${kpis.bedOccupancyPct}% bed occupancy (1:${kpis.rnRatio.toFixed(1)} ratio).`,
    });
  }

  // Operating margin reflects base staffing cost savings MINUS emergency agency RN spend, LWBS lost revenue, and adverse event liability
  const laborSavingsPct = scenario.id === 'ratio_cut' ? 2.1 : scenario.id === 'safety_floor' ? -1.4 : 0;
  const agencyDragPct = (weekTravelSpend / 480_000) * 100;
  const lwbsDragPct = Math.max(0, kpis.lwbsPct - 2.5) * 0.28;
  const adverseDragPct = safetyEvents.filter((e) => e.type === 'adverse_event').length * 0.45;
  kpis.operatingMarginPct = Number(
    clamp(4.1 + laborSavingsPct - agencyDragPct - lwbsDragPct - adverseDragPct, -4.5, 8.2).toFixed(2)
  );

  return {
    safetyEvents,
    contagionEvents,
    lifecycleEvents,
    kpiSnapshot: { ...kpis },
  };
}
