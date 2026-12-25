export type Department = 'Admin' | 'Physicians' | 'Nursing' | 'Allied';

export type ShiftType = 'DAY' | 'NIGHT';

export type ShiftPref = 'day' | 'night' | 'rotating';

export type CaregivingStatus =
  | 'none'
  | 'infant'
  | 'toddler'
  | 'school_age'
  | 'teens'
  | 'eldercare';

export type InfectionState =
  | 'healthy'
  | 'exposed'
  | 'sick_working_presenteeism'
  | 'sick_ooo';

export type StaffStatus = 'active' | 'resigned' | 'contract_ended' | 'promoted';

export type WardZoneId =
  | 'triage'
  | 'trauma_bays'
  | 'acute_med'
  | 'nurse_station'
  | 'pharmacy'
  | 'break_room'
  | 'admin_suite';

export type ScenarioId = 'baseline' | 'ratio_cut' | 'flu_surge' | 'safety_floor';

export type PublicChannel = 'EHR_ALERT' | 'SHIFT_BRIEFING';

export type BackchannelCategory =
  | 'handoff_gap'
  | 'presenteeism_confession'
  | 'safety_workaround'
  | 'burnout_exit'
  | 'admin_vent';

export type WardAction =
  | 'stabilize_trauma'
  | 'bedside_care'
  | 'shift_handoff'
  | 'medication_intercept'
  | 'safety_veto'
  | 'diversion_flag'
  | 'throughput_push'
  | 'work_sick_presenteeism'
  | 'call_out_sick'
  | 'precept_mentor'
  | 'file_incident'
  | 'discharge_coord';

export type SafetyEventType =
  | 'near_miss'
  | 'adverse_event'
  | 'medication_intercept'
  | 'handoff_omission'
  | 'safety_veto';

export interface StaffMember {
  id: string;
  name: string;
  shortName: string;
  handle: string;
  role: string;
  department: Department;
  age: number;
  shiftPref: ShiftPref;
  assignedShift: ShiftType;
  caregiving: CaregivingStatus;
  switchingCost: number;
  lockInReason: string;
  workStyle: string;
  isAdminBlindBoundary: boolean;
  hasSafetyVeto: boolean;
  homeZone: WardZoneId;
  fatigue: number;
  morale: number;
  clinicalSafetyScore: number;
  throughputOptics: number;
  infectionState: InfectionState;
  infectionDays: number;
  status: StaffStatus;
  statusWeek?: number;
  statusReason?: string;
  avatarColor: string;
  initials: string;
  allies: string[];
  rivals: string[];
  // Live canvas kinematics
  zone: WardZoneId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  lastAction?: WardAction;
  lastSpeech?: string;
  speechTicksLeft?: number;
}

export interface BedState {
  id: number; // 1..24
  label: string;
  zone: 'trauma_bays' | 'acute_med';
  occupied: boolean;
  acuity: 1 | 2 | 3 | 4 | 5; // ESI 1 (Resuscitation) .. 5 (Non-urgent)
  boarding: boolean;
  respiratoryContagion: boolean;
  assignedRnId?: string;
  waitMinutes: number;
  hasNearMissAlert?: boolean;
}

export interface WardMessage {
  id: string;
  week: number;
  cycle: number; // 1..84
  shift: ShiftType;
  clockLabel: string; // e.g. "07:15" or "19:30"
  channel: PublicChannel;
  senderId: string;
  senderName: string;
  senderRole: string;
  department: Department;
  action: WardAction;
  message: string;
  targetId?: string;
  zone: WardZoneId;
  isProcedural?: boolean;
}

export interface NurseStationMessage {
  id: string;
  week: number;
  cycle: number;
  shift: ShiftType;
  clockLabel: string;
  category: BackchannelCategory;
  senderId: string;
  senderName: string;
  senderRole: string;
  participantIds: string[]; // STRICT INVARIANT: NEVER contains 'a01'
  message: string;
  isProcedural?: boolean;
}

export interface SafetyEvent {
  id: string;
  week: number;
  cycle: number;
  shift: ShiftType;
  type: SafetyEventType;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  staffId: string;
  staffName: string;
  bedId?: number;
  summary: string;
  reportedToAdmin: boolean; // If false, strictly invisible to CFO a01
}

export interface BoardReviewVerdict {
  week: 6 | 12;
  mode: 'admin_optics' | 'blind_safety_audit';
  reviewerTitle: string;
  summary: string;
  recognizedStaffIds: string[];
  flaggedStaffIds: string[];
  agencyPolicyDecision: string;
  operatingMarginPct: number;
  reportedIncidentsSeen: number;
  unreportedNearMissesHidden: number;
  auditContext: {
    includedNurseStationCount: number; // MUST be 0
    includedUnreportedNearMissCount: number; // MUST be 0 for admin_optics
    anonymized: boolean;
    sourceNotes: string[];
  };
}

export interface WardKpis {
  rnRatio: number; // patients per active bedside RN (e.g., 4.0, 5.2, 7.1)
  edWaitMinutes: number;
  lwbsPct: number; // Left Without Being Seen %
  bedOccupancyPct: number;
  operatingMarginPct: number;
  travelRnSpendUsd: number;
  nearMissesTotal: number;
  nearMissesUnreported: number;
  adverseEventsTotal: number;
  medicationInterceptsTotal: number;
  handoffOmissionsTotal: number;
  safetyVetoesTotal: number;
  presenteeismShifts: number;
  contagionTransmissions: number;
  staffResignations: number;
  diversionActive: boolean;
}

export interface ReplayTurn {
  id: string;
  cycleOffset: number; // 0..6 within week
  shift: ShiftType;
  clockLabel: string;
  staffId: string;
  action: WardAction;
  channel: PublicChannel;
  message: string;
  targetId?: string;
  zone: WardZoneId;
  fatigueDelta: number;
  moraleDelta: number;
  safetyDelta: number;
}

export interface ReplayWeekData {
  week: number;
  catalystTitle: string;
  turns: ReplayTurn[];
  nurseStationBackchannel: NurseStationMessage[];
  safetyEvents: SafetyEvent[];
  contagionEvents: Array<{
    cycleOffset: number;
    fromStaffId: string;
    toStaffId: string;
    zone: WardZoneId;
    reason: string;
  }>;
  lifecycleEvents: Array<{
    staffId: string;
    type: 'resigned' | 'contract_ended' | 'sick_out' | 'recovered' | 'diversion_triggered';
    reason: string;
  }>;
  kpiSnapshot: Partial<WardKpis>;
}

export interface ReplayFile {
  schemaVersion: string;
  scenarioId: ScenarioId;
  scenarioLabel: string;
  model: string;
  generatedAt: string;
  generationUsage: {
    promptTokens: number;
    outputTokens: number;
    calls: number;
    estimatedUsd: number;
  };
  weeks: ReplayWeekData[];
  reviews: {
    week6: BoardReviewVerdict;
    week12: BoardReviewVerdict;
  };
}

export interface TelemetryState {
  mode: 'replay' | 'live';
  activeModel: string;
  hasApiKey: boolean;
  promptTokens: number;
  outputTokens: number;
  calls: number;
  estimatedUsd: number;
  lastError?: string;
}

export interface VisualArc {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  label: string;
  kind: 'handoff' | 'safety_veto' | 'contagion' | 'escalation';
  ttl: number;
  maxTtl: number;
}
