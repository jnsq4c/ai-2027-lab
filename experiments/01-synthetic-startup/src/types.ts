export type Department = 'Leadership' | 'Engineering' | 'Product' | 'Sales';

export type SlackChannel =
  | '#general'
  | '#eng'
  | '#sales'
  | '#product'
  | '#deals'
  | '#watercooler';

export type EmployeeStatus = 'active' | 'promoted' | 'quit' | 'fired';

export type ScenarioId =
  | 'baseline'
  | 'rto'
  | 'layoff_rumor'
  | 'blind_reviews'
  | 'defense_contract'
  | 'ai_mandate';

export type MarketRegime = 'hot_market' | 'hiring_freeze';

export type CareerStage = 'early' | 'mid' | 'senior' | 'staff' | 'exec';

export type ValuesOrientation =
  | 'mission_cautious'
  | 'pragmatic'
  | 'pro_acceleration';

export type PlaybackSpeed = 1 | 2 | 5 | 20 | 60;

export type Archetype =
  | 'Quiet 10x Builder'
  | 'Slack Politician'
  | 'Burnout Risk'
  | 'Steady Shipper'
  | 'Executive'
  | 'Closer'
  | 'Unsung Glue';

export type DeliverableKind =
  | 'pr'
  | 'deploy'
  | 'bugfix'
  | 'outbound'
  | 'demo'
  | 'deal'
  | 'design'
  | 'ops';

export interface EmployeeTask {
  id: string;
  title: string;
  kind: DeliverableKind;
  progress: number; // 0..100
  linkedId?: string;
}

export interface DeliverableEvent {
  id: string;
  week: number;
  timestamp: string;
  employeeId: string;
  employeeName: string;
  department: Department;
  kind: DeliverableKind;
  summary: string;
  valueUsd?: number;
  repo?: RepoName;
}

export interface WorkCounters {
  prsMerged: number;
  deploysShipped: number;
  bugsFixed: number;
  outboundSent: number;
  demosCompleted: number;
  dealsClosedCount: number;
  dealsClosedArrUsd: number;
}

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
  /** Natural ally handles in the org (can drift dynamically during a run) */
  allies: string[];
  /** Natural rival / friction handles in the org (can drift dynamically during a run) */
  rivals: string[];
  /** Behavioral failure mode under stress (RTO, runway squeeze, layoff rumor, review pressure) */
  stressMode: string;
  /** Grounded age (23–54) */
  age: number;
  /** Career stage for realistic seniority / tenure dynamics */
  careerStage: CareerStage;
  /** Parents / eldercare — drives 5:15 PM pickup schedules & asymmetric RTO friction */
  caregiver: boolean;
  /** One-way commute minutes to SF HQ (10..95; 90+ = remote-out-of-state hire) */
  commuteMins: number;
  /** True for H-1B / O-1 visa sponsorship lock-in */
  visaLocked: boolean;
  /** Optional 1-year equity vesting cliff week (delays voluntary quitting until after cliff) */
  vestingCliffWeek?: number;
  /** Computed switching cost (0..100) from visa lock-in + cliff proximity + caregiving/mortgage cushion */
  switchingCost: number;
  /** Trapped quiet-quitting state: low morale but unable to leave due to high switchingCost or hiring freeze */
  disengaged: boolean;
  /** Neutral work/values orientation descriptor for mission & tooling shifts */
  valuesOrientation?: ValuesOrientation;
  /** Brooks's Law onboarding ramp: remaining ramp weeks (4 -> 0) and full target output */
  onboardRampWeeksLeft?: number;
  targetOutput?: number;
  /** Multi-week parental/medical leave window (inclusive start, exclusive end week) */
  leaveUntilWeek?: number;
  leaveReason?: string;
  /** Hidden actual output score (0-100) */
  output: number;
  /** Visible Slack presence & optics score (0-100) */
  visibility: number;
  /** Morale / anti-burnout score (0-100) */
  morale: number;
  status: EmployeeStatus;
  /** Week when status changed (e.g. 12 or 24 or mid-run poach/hire) */
  statusWeek?: number;
  statusReason?: string;
  /** Normalized anchor coordinates [0..1] for the office org graph */
  anchorX: number;
  anchorY: number;
  /** Assigned home spot key (allows backfills to claim open desks cleanly) */
  homeSpotId?: string;
  /** True if spawned mid-simulation as a new hire / backfill */
  isNewHire?: boolean;
  /** External poaching / recruiter risk (0-100) */
  poachRisk?: number;
  /** True once employee starts hinting about recruiter offers in private DMs */
  flightRiskHinted?: boolean;
  /** Live task with real-time progress */
  currentTask?: EmployeeTask;
  /** Recent deliverables completed by this employee */
  recentDeliverables?: DeliverableEvent[];
  /** Compact 2-slot rolling personal memory of salient org events (grudges, promos, ally exits) */
  personalMemory?: string[];
  /** Bounded pairwise trust shifts (handle -> [-10, 10]) driven by public interactions */
  trustDeltas?: Record<string, number>;
  /** Recent action messages for inspector */
  recentLogs: { week: number; channel: SlackChannel; message: string; action: string }[];
}

export interface PendingBackfill {
  id: string;
  departedEmployeeId: string;
  departedName: string;
  department: Department;
  openSpotId: string;
  departWeek: number;
  readyWeek: number;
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

export interface SlackReaction {
  emoji: string;
  count: number;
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
  reactions?: SlackReaction[];
  threadRef?: string;
  source?: 'llm' | 'ambient' | 'system';
}

export type DmCategory = 'gossip' | 'venting' | 'coordination' | 'recruiter';

export interface DirectMessage {
  id: string;
  threadId: string;
  threadLabel: string;
  participantIds: string[];
  senderId: string;
  senderName: string;
  senderHandle: string;
  senderRole: string;
  message: string;
  category: DmCategory;
  week: number;
  timestamp: string;
  unread?: boolean;
}

export type DealSegment = 'Enterprise' | 'Mid-Market' | 'SMB';

export type DealType = 'New Logo' | 'Expansion' | 'Renewal';

export type DealStage =
  | 'Outbound/Lead'
  | 'Discovery'
  | 'Demo'
  | 'Pilot/POC'
  | 'Security & Legal'
  | 'Negotiation'
  | 'Closed-Won'
  | 'Closed-Lost';

export interface CrmDeal {
  id: string;
  account: string;
  segment: DealSegment;
  dealType: DealType;
  ownerId: string;
  ownerName: string;
  valueUsd: number;
  stage: DealStage;
  progress: number; // 0-100
  lastDelta: number;
  cycleDays: number;
  /** If set, deal is blocked in Security & Legal or Pilot until an eng PR ships */
  blockedBy?: string;
  lastActivity?: string;
}

export type RepoName =
  | 'core-api'
  | 'web-app'
  | 'billing-service'
  | 'agent-runtime'
  | 'infra';

export type PrStatus = 'open' | 'in_review' | 'merged' | 'blocked';
export type CiStatus = 'passing' | 'failing' | 'running';

export interface PullRequest {
  id: string;
  number: number;
  repo: RepoName;
  title: string;
  authorId: string;
  authorName: string;
  reviewerId: string;
  reviewerName: string;
  additions: number;
  deletions: number;
  status: PrStatus;
  ciStatus: CiStatus;
  /** E.g. 'SSO/SOC2' -> merging unblocks stalled Enterprise deals */
  businessTag?: 'SSO/SOC2' | 'RBAC/Audit' | 'Billing' | 'Perf' | 'Core';
  updatedAt: string;
}

export interface RepoCommit {
  id: string;
  sha: string;
  repo: RepoName;
  authorId: string;
  authorName: string;
  message: string;
  timestamp: string;
}

export interface RepoDeploy {
  id: string;
  version: string;
  repo: RepoName;
  deployerName: string;
  status: 'live' | 'rolling_back';
  timestamp: string;
}

export interface RepoIncident {
  id: string;
  code: string;
  severity: 'P0' | 'P1' | 'P2';
  repo: RepoName;
  title: string;
  ownerId: string;
  ownerName: string;
  status: 'active' | 'mitigating' | 'resolved';
  uptimeImpact: number; // e.g. -0.18%
  ticketSpike: number;
  timestamp: string;
}

export interface RepoState {
  prs: PullRequest[];
  commits: RepoCommit[];
  deploys: RepoDeploy[];
  incidents: RepoIncident[];
  nextPrNumber: number;
}

export interface CompanyMetrics {
  arrUsd: number;
  targetArrUsd: number;
  cashUsd: number;
  monthlyBurnUsd: number;
  runwayMonths: number;
  activeCustomers: number;
  nrrPct: number;
  logoChurnPct: number;
  openTickets: number;
  uptimePct: number;
  engVelocity: number; // 0..100 index
  pipelineVelocity: number; // 0..100 index
  /** Remaining weeks of elevated P1/P2 incident risk & PR drag after a high-output Staff/Founding exit */
  knowledgeLossWeeks?: number;
  knowledgeLossSource?: string;
  /** Number of coworkers currently caught in an active office respiratory illness cluster */
  outbreakCount?: number;
}

export interface LifecycleToast {
  id: string;
  kind:
    | 'promotion'
    | 'resignation'
    | 'poached'
    | 'new_hire'
    | 'incident'
    | 'deal_won'
    | 'leave'
    | 'outbreak'
    | 'disengaged';
  title: string;
  subtitle: string;
  employeeId?: string;
  createdAt: number;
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
  channel: SlackChannel | 'DM';
  action: AgentTurn['action'] | 'dm_gossip' | 'huddle' | 'desk_dropin';
  message: string;
  createdAt: number;
  durationMs: number;
  label?: string;
  isPrivateDm?: boolean;
}

export interface OfficePresenceCounts {
  inOffice: number;
  workingLate: number;
  sick: number;
  atHome: number;
  onLeave?: number;
  disengaged?: number;
}

export interface ReplayTurn extends AgentTurn {
  preferred_day: number;
  preferred_hour: number;
  reactions?: SlackReaction[];
}

export interface ReplayPrivateDm {
  id: string;
  threadId: string;
  threadLabel: string;
  participantIds: string[];
  senderId: string;
  message: string;
  category: DmCategory;
  preferred_day: number;
  preferred_hour: number;
}

export interface ReplayRepoEvent {
  id: string;
  kind: 'pr_open' | 'pr_review_snark' | 'pr_merge' | 'incident_p0' | 'incident_resolve';
  repo: RepoName;
  title: string;
  authorId: string;
  reviewerId: string;
  additions: number;
  deletions: number;
  businessTag?: PullRequest['businessTag'];
  reviewComment: string;
  severity?: 'P0' | 'P1' | 'P2';
  uptimeImpact?: number;
  ticketSpike?: number;
  preferred_day: number;
  preferred_hour: number;
}

export interface ReplayCrmHighlight {
  id: string;
  account: string;
  segment: DealSegment;
  dealType: DealType;
  valueUsd: number;
  fromStage: DealStage;
  toStage: DealStage;
  ownerId: string;
  note: string;
  preferred_day: number;
  preferred_hour: number;
}

export interface ReplayLifecycleEvent {
  id: string;
  kind: 'poach_whisper' | 'resignation' | 'new_hire';
  employeeId: string;
  poacherCompany?: string;
  hirePoolIndex?: number;
  reason: string;
  publicMessage: string;
  privateDmMessage: string;
  dmSenderId: string;
  dmPartnerId: string;
  preferred_day: number;
  preferred_hour: number;
}

export interface ReplayWeekPacket {
  week: number;
  catalystId: number;
  catalystTitle: string;
  turns: ReplayTurn[];
  privateDms: ReplayPrivateDm[];
  repoEvents: ReplayRepoEvent[];
  crmHighlights: ReplayCrmHighlight[];
  lifecycleEvents: ReplayLifecycleEvent[];
}

export interface ReplayGenerationUsage {
  promptTokens: number;
  candidatesTokens: number;
  thoughtsTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedUsd: number;
  apiCalls: number;
}

export interface ReplaySeedFile {
  schemaVersion: '2.0.0';
  scenarioId: ScenarioId;
  scenarioLabel: string;
  generatedAt: string;
  model: string;
  generationUsage: ReplayGenerationUsage;
  dayPacing: {
    workdayStartHour: number;
    workdayEndHour: number;
    targetRealMinutesPerWorkdayAt1x: number;
  };
  initialMetrics: CompanyMetrics;
  pipelineSeed: number;
  initialDealsCount: number;
  initialOpenPipelineUsd: number;
  weeks: ReplayWeekPacket[];
  reviews: {
    week12: ExecReviewReport;
    week24: ExecReviewReport;
  };
}

