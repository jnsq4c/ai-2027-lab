export type Department = 'Leadership' | 'Engineering' | 'Product' | 'Sales';

export type SlackChannel = '#general' | '#eng' | '#sales' | '#watercooler';

export type EmployeeStatus = 'active' | 'promoted' | 'quit' | 'fired';

export type ScenarioId = 'baseline' | 'rto' | 'layoff_rumor' | 'blind_reviews';

export type Archetype =
  | 'Quiet 10x Builder'
  | 'Slack Politician'
  | 'Burnout Risk'
  | 'Steady Shipper'
  | 'Executive'
  | 'Closer'
  | 'Unsung Glue';

export interface Employee {
  id: string;
  name: string;
  handle: string;
  role: string;
  department: Department;
  archetype: Archetype;
  /** Nuanced Series A persona title from empirical org research */
  personaTitle: string;
  /** Core local incentive & blind spot */
  incentive: string;
  /** Authentic Slack writing register (syntax, hedging, emoji habits) */
  voice: string;
  /** Natural ally handles in the org */
  allies: string[];
  /** Natural rival / friction handles in the org */
  rivals: string[];
  /** Behavioral failure mode under stress (RTO, runway squeeze, layoff rumor, review pressure) */
  stressMode: string;
  /** Hidden actual output score (0-100) */
  output: number;
  /** Visible Slack presence & optics score (0-100) */
  visibility: number;
  /** Morale / anti-burnout score (0-100) */
  morale: number;
  status: EmployeeStatus;
  /** Week when status changed (e.g. 12 or 24) */
  statusWeek?: number;
  statusReason?: string;
  /** Normalized anchor coordinates [0..1] for the office org graph */
  anchorX: number;
  anchorY: number;
  /** Recent action messages for inspector */
  recentLogs: { week: number; channel: SlackChannel; message: string; action: string }[];
}

export interface CatalystCard {
  id: number;
  deck: 'Technical' | 'Revenue' | 'Org';
  title: string;
  trigger: string;
  looksGood: string;
  takesHit: string;
  ripple: string;
}

export interface SimClock {
  /** 1..24 */
  week: number;
  /** 0=MON, 1=TUE, 2=WED, 3=THU, 4=FRI, 5=SAT, 6=SUN */
  dayIndex: number;
  /** Continuous 0..24 hour of day */
  hour: number;
}

export interface AgentTurn {
  employee_id: string;
  action:
    | 'ship'
    | 'slack_theater'
    | 'close_deal'
    | 'gossip'
    | 'escalate'
    | 'mentor'
    | 'coast'
    | 'rescue_prod'
    | 'stay_late'
    | 'sick_ooo';
  channel: SlackChannel;
  message: string;
  target_id: string;
  morale_delta: number;
  visibility_delta: number;
  output_delta: number;
  deal_delta: number;
  /** Optional scheduled day (0..6) & hour (0..24) within the week so actions match time-of-day */
  preferred_day?: number;
  preferred_hour?: number;
}

export interface SlackMessage {
  id: string;
  week: number;
  channel: SlackChannel;
  senderId: string;
  senderName: string;
  senderHandle: string;
  senderRole: string;
  senderDept: Department;
  targetId: string;
  action: AgentTurn['action'];
  message: string;
  outputDelta: number;
  visibilityDelta: number;
  moraleDelta: number;
  dealDelta: number;
  timestamp: string;
}

export type DealStage = 'Prospecting' | 'Demo' | 'Negotiation' | 'Closed Won' | 'Churned';

export interface CrmDeal {
  id: string;
  account: string;
  ownerId: string;
  ownerName: string;
  valueUsd: number;
  stage: DealStage;
  progress: number; // 0-100
  lastDelta: number;
}

export interface ReviewOutcome {
  employeeId: string;
  employeeName: string;
  role: string;
  department: Department;
  archetype: Archetype;
  verdict: 'promoted' | 'fired' | 'quit';
  output: number;
  visibility: number;
  morale: number;
  reason: string;
  politicsBiasFlag: boolean; // True if promoted despite low output OR fired despite high output
}

export interface ExecReviewReport {
  week: 12 | 24;
  scenario: ScenarioId;
  summary: string;
  outcomes: ReviewOutcome[];
}

export interface ScenarioConfig {
  id: ScenarioId;
  label: string;
  shortLabel: string;
  description: string;
  visibilityWeight: number; // Weight in exec review (0..1)
  outputWeight: number; // Weight in exec review (0..1)
  moraleDrift: number;
  theaterMultiplier: number;
  accentColor: string;
}

export interface SimulationCost {
  promptTokens: number;
  outputTokens: number;
  estimatedUsd: number;
  apiCalls: number;
  mode: 'live' | 'demo';
  modelName: string;
}

export interface MessageArc {
  id: string;
  fromId: string;
  toId: string;
  channel: SlackChannel;
  action: AgentTurn['action'];
  message: string;
  createdAt: number;
  durationMs: number;
  label?: string;
}

export interface OfficePresenceCounts {
  inOffice: number;
  workingLate: number;
  sick: number;
  atHome: number;
}
