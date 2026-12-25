import rosterJson from '../../data/roster.json';
import corpusJson from '../../data/ward_corpus.json';
import type { BedState, ScenarioId, StaffMember, WardZoneId } from '../types';
import { getZoneAnchor } from '../engine/floorplan';

export interface ScenarioMeta {
  id: ScenarioId;
  label: string;
  shortLabel: string;
  targetRatio: number;
  arrivalMultiplier: number;
  transmissionMultiplier: number;
  blindAudit: boolean;
  autoAgencyBackfill: boolean;
  factualMemo: string;
}

export const SCENARIOS: Record<ScenarioId, ScenarioMeta> = corpusJson.scenarios as Record<
  ScenarioId,
  ScenarioMeta
>;

export const SCENARIO_LIST: ScenarioMeta[] = [
  SCENARIOS.baseline,
  SCENARIOS.ratio_cut,
  SCENARIOS.flu_surge,
  SCENARIOS.safety_floor,
];

export const WEEKLY_CATALYSTS = corpusJson.weeklyCatalysts as Array<{
  week: number;
  title: string;
  zone: WardZoneId;
  summary: string;
}>;

export const PROCEDURAL_AMBIENT = corpusJson.proceduralAmbient as {
  EHR_ALERT: string[];
  SHIFT_BRIEFING: string[];
  NURSE_STATION: string[];
};

export function createInitialStaff(): StaffMember[] {
  return (rosterJson as Array<Omit<StaffMember, 'zone' | 'x' | 'y' | 'targetX' | 'targetY' | 'infectionDays' | 'status'>>).map(
    (raw, idx) => {
      const pos = getZoneAnchor(raw.homeZone, idx);
      return {
        ...raw,
        infectionDays: 0,
        status: 'active',
        zone: raw.homeZone,
        x: pos.x,
        y: pos.y,
        targetX: pos.x,
        targetY: pos.y,
      };
    }
  );
}

export function createInitialBeds(scenarioId: ScenarioId): BedState[] {
  const occupiedCount = scenarioId === 'flu_surge' ? 23 : scenarioId === 'ratio_cut' ? 21 : scenarioId === 'safety_floor' ? 19 : 20;
  const beds: BedState[] = [];
  for (let i = 1; i <= 16; i++) {
    const isTrauma = i <= 4;
    const occupied = i <= Math.min(16, occupiedCount - 4);
    const acuity: 1 | 2 | 3 | 4 | 5 = isTrauma
      ? i <= 2
        ? 1
        : 2
      : i <= 9
      ? 2
      : i <= 13
      ? 3
      : 4;
    beds.push({
      id: i,
      label: isTrauma ? `T-${i}` : `B-${i}`,
      zone: isTrauma ? 'trauma_bays' : 'acute_med',
      occupied,
      acuity,
      boarding: !isTrauma && i >= 11 && occupied,
      respiratoryContagion: scenarioId === 'flu_surge' && (i % 3 === 0 || i === 2),
      waitMinutes: isTrauma ? 4 : 18 + (i % 5) * 9,
      hasNearMissAlert: false,
    });
  }
  return beds;
}

export interface ClinicalBenchmarkRef {
  id: string;
  domain: string;
  finding: string;
  citation: string;
}

export const VERIFIED_CLINICAL_BENCHMARKS: ClinicalBenchmarkRef[] = [
  {
    id: 'aiken-2002',
    domain: 'RN-to-Patient Ratio (US Surgical)',
    finding:
      'Each +1 patient/RN increases 30-day mortality +7% (OR 1.07), failure-to-rescue +7%, RN burnout +23% (OR 1.23), and job dissatisfaction +15% (10,184 RNs; 232,342 patients).',
    citation: 'Aiken et al., JAMA 2002;288(16):1987-1993 (PMID 12387650)',
  },
  {
    id: 'aiken-2014',
    domain: 'RN-to-Patient Ratio (Europe RN4CAST)',
    finding:
      'Each +1 patient/RN increases 30-day surgical mortality +7% (OR 1.068) across 422,730 patients and 300 hospitals in 9 countries.',
    citation: 'Aiken et al., The Lancet 2014;383(9931):1824-1830 (PMID 24581683)',
  },
  {
    id: 'lasater-2021',
    domain: 'Med-Surg 4:1 Staffing Floor (Medicare)',
    finding:
      'Ratios ranged 4.2-7.6 (mean 5.4); each +1 patient/RN raised 30-day mortality +16% (OR 1.16) & LOS +5%. Enforcing 4:1 across 87 IL hospitals avoids >1,595 deaths & saves >$117M/yr.',
    citation: 'Lasater et al., BMJ Open 2021;11(12):e052899 (PMID 34880022)',
  },
  {
    id: 'rogers-2004',
    domain: '12.5+ Hour Shifts & Overtime (RN Errors)',
    finding:
      'Shifts >=12.5h vs <=8.5h raise error odds 3.29x (5.0% vs 1.6% of shifts) & near-errors 1.80x; any overtime raises error odds 2.06x (393 RNs; 5,317 shifts).',
    citation: 'Rogers et al., Health Affairs 2004;23(4):202-212',
  },
  {
    id: 'landrigan-2004',
    domain: 'Extended Call Shifts (MD Interns)',
    finding:
      'Traditional >=24h call vs <=16h shifts produced +35.9% serious medical errors, +20.8% serious medication errors, and 5.6x serious diagnostic errors.',
    citation: 'Landrigan et al., NEJM 2004;351(18):1838-1848',
  },
  {
    id: 'dallora-2015',
    domain: '>=12h Shifts -> Burnout & Intent to Leave',
    finding:
      'Shifts >=12h vs <=8h linked to emotional exhaustion (aOR 1.26), job dissatisfaction (aOR 1.40), and intent to leave (aOR 1.29) across 31,627 RNs in 12 countries.',
    citation: "Dall'Ora et al., BMJ Open 2015;5(9):e008331 (PMID 26359284)",
  },
  {
    id: 'szymczak-2015',
    domain: 'Clinician Presenteeism (Working Sick)',
    finding:
      '95.3% agreed working sick endangers patients, yet 83.1% worked sick >=1x/yr (55.6% w/ acute respiratory symptoms) citing peer guilt (98.7%) & staffing (94.9%).',
    citation: 'Szymczak et al., JAMA Pediatrics 2015;169(9):815-821 (PMID 26146908)',
  },
  {
    id: 'chiu-2017',
    domain: 'US Hospital HCP Working w/ Flu-Like Illness',
    finding:
      '41.4% of US HCP with ILI worked while sick (median 3 days), peaking among hospital-based HCP (49.3%), pharmacists (67.2%), and physicians (63.2%).',
    citation: 'Chiu et al., Am J Infect Control 2017;45(11):1254-1258 (PMID 28526310)',
  },
  {
    id: 'vanhems-2011',
    domain: 'Nosocomial Respiratory Contagion',
    finding:
      'Exposure to >=1 contagious HCW carried RR 5.48 for hospital-acquired ILI (>=1 contagious patient RR 17.96; both RR 34.75 across 21,519 patients & 2,153 HCWs).',
    citation: 'Vanhems et al., Arch Intern Med 2011;171(2):151-157 (PMID 21263105)',
  },
  {
    id: 'nsi-2026',
    domain: 'Bedside RN Turnover Cost (2026)',
    finding:
      '$60,090 avg turnover cost per bedside RN; 17.6% hospital RN turnover (22.7% first-year RN); 8.6% vacancy; 78-day time-to-fill; $5.19M/yr avg hospital loss.',
    citation: 'NSI Nursing Solutions, 2026 National Health Care Retention & RN Staffing Report (Mar 2026)',
  },
];
