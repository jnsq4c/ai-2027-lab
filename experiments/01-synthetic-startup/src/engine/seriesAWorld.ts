import {
  CareerStage,
  CompanyMetrics,
  CrmDeal,
  DealSegment,
  DealStage,
  DealType,
  DeliverableKind,
  DirectMessage,
  Employee,
  EmployeeTask,
  PullRequest,
  RepoCommit,
  RepoDeploy,
  RepoIncident,
  RepoName,
  RepoState,
  ValuesOrientation,
  WorkCounters,
} from '../types';

export const STAGE_WEIGHTS: Record<DealStage, number> = {
  'Outbound/Lead': 0.1,
  Discovery: 0.2,
  Demo: 0.35,
  'Pilot/POC': 0.55,
  'Security & Legal': 0.75,
  Negotiation: 0.88,
  'Closed-Won': 1.0,
  'Closed-Lost': 0.0,
};

export const ACTIVE_STAGES: DealStage[] = [
  'Outbound/Lead',
  'Discovery',
  'Demo',
  'Pilot/POC',
  'Security & Legal',
  'Negotiation',
];

export const REPO_NAMES: RepoName[] = [
  'core-api',
  'web-app',
  'billing-service',
  'agent-runtime',
  'infra',
];

export const INITIAL_COMPANY_METRICS: CompanyMetrics = {
  arrUsd: 2_040_000,
  targetArrUsd: 5_000_000,
  cashUsd: 4_150_000,
  monthlyBurnUsd: 312_000,
  runwayMonths: 20.0,
  activeCustomers: 56,
  nrrPct: 118.4,
  logoChurnPct: 4.2,
  openTickets: 14,
  uptimePct: 99.94,
  engVelocity: 74,
  pipelineVelocity: 68,
  knowledgeLossWeeks: 0,
  outbreakCount: 0,
};

export function createEmptyWorkCounters(): WorkCounters {
  return {
    prsMerged: 0,
    deploysShipped: 0,
    bugsFixed: 0,
    outboundSent: 0,
    demosCompleted: 0,
    dealsClosedCount: 0,
    dealsClosedArrUsd: 0,
  };
}

function seededRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ACCOUNT_PREFIXES = [
  'Apex', 'Helios', 'Northstar', 'Kestrel', 'Meridian', 'Stratos', 'Vanguard', 'Cobalt',
  'Redwood', 'Solstice', 'Aether', 'Boreal', 'Catalyst', 'Drifter', 'Evergreen', 'Foundry',
  'Granite', 'Harbor', 'Ironclad', 'Juniper', 'Keystone', 'Lattice', 'Monolith', 'Nimbus',
  'Obsidian', 'Pinnacle', 'Quartz', 'Ridgeline', 'Sentinel', 'Tectonic', 'Uplink', 'Vertex',
  'Waypoint', 'Zenith', 'Alder', 'Beacon', 'Cinder', 'Delta', 'Ember', 'Falcon',
  'Glacier', 'Horizon', 'Indigo', 'Jetstream', 'Kinetix', 'Lumen', 'Mariner', 'Nexa',
  'Orion', 'Prism', 'Quiver', 'Rivet', 'Sable', 'Trident', 'Umbra', 'Valence',
  'Warden', 'Xylo', 'Yarrow', 'Zephyr', 'Arcadia', 'Bridgeway', 'Clearpath', 'Dovetail',
  'Equinox', 'Fieldwork', 'Gridline', 'Highmark', 'Incline', 'Kodiak', 'Lockstep', 'Mayflower',
  'Novus', 'Outpost', 'Palisade', 'Runway', 'Signal', 'Timberline', 'Unison', 'Veridian',
  'Whitecap', 'Atlas', 'Broadleaf', 'Canopy', 'Deepwater', 'Eastgate', 'Fairway', 'Goldleaf',
  'Headwater', 'Interlock', 'Landmark', 'Mainstay', 'Northwind', 'Overland', 'Pathfinder', 'Riverbend',
  'Sequoia', 'Trailhead', 'Uptown', 'Vantage', 'Westgate', 'Arbor', 'Bluecrest', 'Crosswind',
  'Daybreak', 'Edgewater', 'Firstlight', 'Greenbelt', 'Hearth', 'Ironwood', 'Lakelands', 'Meadow',
  'Oakridge', 'Parkway', 'Redrock', 'Silverline', 'Stonebridge', 'Suncrest', 'Tallgrass', 'Windward',
];

const ACCOUNT_SUFFIXES = [
  'Logistics', 'BioLabs', 'FinTech', 'Robotics', 'Health', 'Cloud', 'Systems', 'Capital',
  'Energy', 'Freight', 'Dynamics', 'Therapeutics', 'Payments', 'Security', 'Networks', 'Holdings',
  'Supply', 'Commerce', 'Aero', 'Labs', 'Bank', 'Insurance', 'Retail', 'Manufacturing',
  'Telecom', 'Diagnostics', 'Analytics', 'Mobility', 'Ventures', 'Foods',
];

const SALES_OWNERS: Array<{ id: string; name: string; segs: DealSegment[] }> = [
  { id: 'e20', name: 'Derek Kim', segs: ['Enterprise'] },
  { id: 'e21', name: 'Bianca Rossi', segs: ['Enterprise', 'Mid-Market'] },
  { id: 'e19', name: 'Claire Sterling', segs: ['Enterprise'] },
  { id: 'e22', name: 'Omar Farooq', segs: ['Mid-Market', 'SMB'] },
  { id: 'e23', name: 'Samira Haddad', segs: ['Enterprise', 'Mid-Market'] },
  { id: 'e24', name: 'Jake Mercer', segs: ['Mid-Market', 'SMB'] },
  { id: 'e25', name: 'Nadia Volkov', segs: ['Enterprise', 'Mid-Market', 'SMB'] },
];

export function createSeriesAPipeline(seed = 202701): CrmDeal[] {
  const rng = seededRng(seed);
  const deals: CrmDeal[] = [];

  // Target: ~106 active open opportunities totaling ~$9.8M–$11.2M open pipeline
  // Enterprise ($60k-$150k): 66 open deals (~$7.4M)
  // Mid-Market ($18k-$45k): 30 open deals (~$0.98M)
  // SMB ($6k-$12k): 14 open deals (~$0.13M)
  // Plus 12 historical Closed-Won and 6 Closed-Lost for realistic Win Rate & Avg Cycle
  const plan: Array<{
    segment: DealSegment;
    count: number;
    minAcv: number;
    maxAcv: number;
    stageBias?: DealStage;
  }> = [
    { segment: 'Enterprise', count: 74, minAcv: 72000, maxAcv: 150000 },
    { segment: 'Mid-Market', count: 30, minAcv: 18000, maxAcv: 45000 },
    { segment: 'SMB', count: 14, minAcv: 6000, maxAcv: 12000 },
  ];

  let idx = 0;

  const pickStageAndProgress = (segment: DealSegment): { stage: DealStage; progress: number } => {
    const r = rng();
    if (r < 0.22) return { stage: 'Outbound/Lead', progress: Math.round(10 + rng() * 14) };
    if (r < 0.42) return { stage: 'Discovery', progress: Math.round(24 + rng() * 14) };
    if (r < 0.62) return { stage: 'Demo', progress: Math.round(38 + rng() * 16) };
    if (r < 0.78) return { stage: 'Pilot/POC', progress: Math.round(54 + rng() * 16) };
    if (r < 0.90) {
      return {
        stage: segment === 'SMB' ? 'Negotiation' : 'Security & Legal',
        progress: Math.round(70 + rng() * 14),
      };
    }
    return { stage: 'Negotiation', progress: Math.round(84 + rng() * 12) };
  };

  for (const bucket of plan) {
    for (let i = 0; i < bucket.count; i++) {
      idx += 1;
      const prefix = ACCOUNT_PREFIXES[(idx * 7 + i * 3) % ACCOUNT_PREFIXES.length];
      const suffix = ACCOUNT_SUFFIXES[(idx * 11 + i * 5) % ACCOUNT_SUFFIXES.length];
      const account = `${prefix} ${suffix}`;

      const rawAcv = bucket.minAcv + rng() * (bucket.maxAcv - bucket.minAcv);
      const valueUsd = Math.round(rawAcv / 1000) * 1000;
      const { stage, progress } = pickStageAndProgress(bucket.segment);

      const typeRoll = rng();
      const dealType: DealType =
        typeRoll < 0.74 ? 'New Logo' : typeRoll < 0.9 ? 'Expansion' : 'Renewal';

      const ownerPool =
        dealType === 'Renewal'
          ? [SALES_OWNERS[6], SALES_OWNERS[3]]
          : SALES_OWNERS.filter((o) => o.segs.includes(bucket.segment));
      const owner = ownerPool[Math.floor(rng() * ownerPool.length)] ?? SALES_OWNERS[0];

      // Block ~45% of Enterprise Security & Legal deals on SSO/SOC2 or RBAC/Audit PRs!
      let blockedBy: string | undefined;
      if (bucket.segment === 'Enterprise' && stage === 'Security & Legal' && rng() < 0.55) {
        blockedBy = rng() < 0.6 ? 'SSO/SOC2' : 'RBAC/Audit';
      }

      const baseCycle =
        bucket.segment === 'Enterprise' ? 58 : bucket.segment === 'Mid-Market' ? 31 : 14;
      const cycleDays = Math.max(5, Math.round(baseCycle * (0.6 + rng() * 0.85)));

      deals.push({
        id: `d${idx}`,
        account,
        segment: bucket.segment,
        dealType,
        ownerId: owner.id,
        ownerName: owner.name,
        valueUsd,
        stage,
        progress,
        lastDelta: 0,
        cycleDays,
        blockedBy,
        lastActivity: blockedBy
          ? `Waiting on ${blockedBy} PR merge`
          : stage === 'Negotiation'
          ? 'Redlines with procurement'
          : stage === 'Pilot/POC'
          ? 'Sandbox eval running'
          : 'Active sequence',
      });
    }
  }

  // Add 10 recent Closed-Won and 18 Closed-Lost so initial Win Rate (~36%) & Avg Cycle are grounded
  for (let w = 0; w < 10; w++) {
    idx += 1;
    const seg: DealSegment = w < 3 ? 'Enterprise' : w < 7 ? 'Mid-Market' : 'SMB';
    const val = seg === 'Enterprise' ? 92000 : seg === 'Mid-Market' ? 32000 : 9000;
    const owner = seg === 'Enterprise' ? SALES_OWNERS[0] : SALES_OWNERS[3];
    deals.push({
      id: `d${idx}`,
      account: `${ACCOUNT_PREFIXES[(w * 13 + 5) % ACCOUNT_PREFIXES.length]} ${ACCOUNT_SUFFIXES[(w * 7 + 2) % ACCOUNT_SUFFIXES.length]}`,
      segment: seg,
      dealType: w % 4 === 0 ? 'Expansion' : 'New Logo',
      ownerId: owner.id,
      ownerName: owner.name,
      valueUsd: val,
      stage: 'Closed-Won',
      progress: 100,
      lastDelta: val,
      cycleDays: seg === 'Enterprise' ? 62 : seg === 'Mid-Market' ? 34 : 15,
      lastActivity: 'Signed order form',
    });
  }

  for (let l = 0; l < 18; l++) {
    idx += 1;
    const seg: DealSegment = l < 5 ? 'Enterprise' : l < 12 ? 'Mid-Market' : 'SMB';
    const val = seg === 'Enterprise' ? 85000 : seg === 'Mid-Market' ? 28000 : 8000;
    const owner = SALES_OWNERS[l % 4];
    deals.push({
      id: `d${idx}`,
      account: `${ACCOUNT_PREFIXES[(l * 9 + 19) % ACCOUNT_PREFIXES.length]} ${ACCOUNT_SUFFIXES[(l * 5 + 9) % ACCOUNT_SUFFIXES.length]}`,
      segment: seg,
      dealType: 'New Logo',
      ownerId: owner.id,
      ownerName: owner.name,
      valueUsd: val,
      stage: 'Closed-Lost',
      progress: 0,
      lastDelta: -val,
      cycleDays: seg === 'Enterprise' ? 54 : 29,
      lastActivity: 'Lost to competitor / no decision',
    });
  }

  return deals;
}

export interface PipelineSummary {
  openCount: number;
  openUsd: number;
  weightedUsd: number;
  wonCount: number;
  wonUsd: number;
  lostCount: number;
  winRatePct: number;
  avgCycleDays: number;
  blockedCount: number;
  blockedUsd: number;
  byStage: Record<DealStage, { count: number; usd: number }>;
  bySegment: Record<DealSegment, { count: number; usd: number }>;
}

export function computePipelineSummary(deals: CrmDeal[]): PipelineSummary {
  const byStage: Record<DealStage, { count: number; usd: number }> = {
    'Outbound/Lead': { count: 0, usd: 0 },
    Discovery: { count: 0, usd: 0 },
    Demo: { count: 0, usd: 0 },
    'Pilot/POC': { count: 0, usd: 0 },
    'Security & Legal': { count: 0, usd: 0 },
    Negotiation: { count: 0, usd: 0 },
    'Closed-Won': { count: 0, usd: 0 },
    'Closed-Lost': { count: 0, usd: 0 },
  };
  const bySegment: Record<DealSegment, { count: number; usd: number }> = {
    Enterprise: { count: 0, usd: 0 },
    'Mid-Market': { count: 0, usd: 0 },
    SMB: { count: 0, usd: 0 },
  };

  let openCount = 0;
  let openUsd = 0;
  let weightedUsd = 0;
  let wonCount = 0;
  let wonUsd = 0;
  let lostCount = 0;
  let cycleSum = 0;
  let cycleCount = 0;
  let blockedCount = 0;
  let blockedUsd = 0;

  for (const d of deals) {
    byStage[d.stage].count += 1;
    byStage[d.stage].usd += d.valueUsd;
    if (d.stage === 'Closed-Won') {
      wonCount += 1;
      wonUsd += d.valueUsd;
      cycleSum += d.cycleDays;
      cycleCount += 1;
    } else if (d.stage === 'Closed-Lost') {
      lostCount += 1;
    } else {
      openCount += 1;
      openUsd += d.valueUsd;
      weightedUsd += d.valueUsd * STAGE_WEIGHTS[d.stage];
      bySegment[d.segment].count += 1;
      bySegment[d.segment].usd += d.valueUsd;
      if (d.blockedBy) {
        blockedCount += 1;
        blockedUsd += d.valueUsd;
      }
    }
  }

  const closedTotal = wonCount + lostCount;
  const winRatePct = closedTotal > 0 ? (wonCount / closedTotal) * 100 : 35;
  const avgCycleDays = cycleCount > 0 ? Math.round(cycleSum / cycleCount) : 39;

  return {
    openCount,
    openUsd,
    weightedUsd,
    wonCount,
    wonUsd,
    lostCount,
    winRatePct,
    avgCycleDays,
    blockedCount,
    blockedUsd,
    byStage,
    bySegment,
  };
}

export function createInitialRepoState(): RepoState {
  const prs: PullRequest[] = [
    {
      id: 'pr-418',
      number: 418,
      repo: 'core-api',
      title: 'feat(auth): SAML SSO + SOC2 audit log middleware',
      authorId: 'e04',
      authorName: 'Kenji Sato',
      reviewerId: 'e11',
      reviewerName: 'Aisha Mensah',
      additions: 482,
      deletions: 94,
      status: 'in_review',
      ciStatus: 'passing',
      businessTag: 'SSO/SOC2',
      updatedAt: 'W1 · MON 9:05 AM',
    },
    {
      id: 'pr-419',
      number: 419,
      repo: 'agent-runtime',
      title: 'perf(router): cache prompt prefix & trim p99 latency 22%',
      authorId: 'e05',
      authorName: 'Priya Nair',
      reviewerId: 'e02',
      reviewerName: 'Elena Rostova',
      additions: 318,
      deletions: 141,
      status: 'in_review',
      ciStatus: 'passing',
      businessTag: 'Perf',
      updatedAt: 'W1 · MON 9:08 AM',
    },
    {
      id: 'pr-420',
      number: 420,
      repo: 'web-app',
      title: 'feat(rbac): enterprise role matrix & CSV audit export',
      authorId: 'e06',
      authorName: 'Tyler Knox',
      reviewerId: 'e11',
      reviewerName: 'Aisha Mensah',
      additions: 1140,
      deletions: 28,
      status: 'blocked',
      ciStatus: 'failing',
      businessTag: 'RBAC/Audit',
      updatedAt: 'W1 · MON 8:55 AM',
    },
    {
      id: 'pr-421',
      number: 421,
      repo: 'billing-service',
      title: 'fix(stripe): idempotency key on metered token overage',
      authorId: 'e08',
      authorName: 'Mateo Silva',
      reviewerId: 'e04',
      reviewerName: 'Kenji Sato',
      additions: 116,
      deletions: 44,
      status: 'open',
      ciStatus: 'passing',
      businessTag: 'Billing',
      updatedAt: 'W1 · MON 9:01 AM',
    },
    {
      id: 'pr-422',
      number: 422,
      repo: 'infra',
      title: 'chore(k8s): add pgvector WAL lock_timeout & autoscaler floor',
      authorId: 'e08',
      authorName: 'Mateo Silva',
      reviewerId: 'e12',
      reviewerName: 'Noah Feldman',
      additions: 88,
      deletions: 19,
      status: 'merged',
      ciStatus: 'passing',
      businessTag: 'Core',
      updatedAt: 'W1 · MON 8:42 AM',
    },
    {
      id: 'pr-423',
      number: 423,
      repo: 'web-app',
      title: 'fix(onboarding): workspace invite redirect loop on Okta',
      authorId: 'e13',
      authorName: 'Zara Al-Mansoor',
      reviewerId: 'e12',
      reviewerName: 'Noah Feldman',
      additions: 64,
      deletions: 21,
      status: 'open',
      ciStatus: 'running',
      businessTag: 'SSO/SOC2',
      updatedAt: 'W1 · MON 9:10 AM',
    },
  ];

  const commits: RepoCommit[] = [
    {
      id: 'c-1',
      sha: '8f2a1c9',
      repo: 'infra',
      authorId: 'e08',
      authorName: 'Mateo Silva',
      message: 'chore(k8s): cap worker-3 retry backoff & add WAL alerts',
      timestamp: 'W1 · MON 8:42 AM',
    },
    {
      id: 'c-2',
      sha: '3d91b4e',
      repo: 'core-api',
      authorId: 'e04',
      authorName: 'Kenji Sato',
      message: 'feat(auth): emit immutable SOC2 JSONL audit trail',
      timestamp: 'W1 · MON 8:58 AM',
    },
    {
      id: 'c-3',
      sha: 'a44c720',
      repo: 'agent-runtime',
      authorId: 'e05',
      authorName: 'Priya Nair',
      message: 'bench: add 500-doc noisy PDF retrieval eval fixture',
      timestamp: 'W1 · MON 9:04 AM',
    },
  ];

  const deploys: RepoDeploy[] = [
    {
      id: 'dep-1',
      version: 'v2.14.0',
      repo: 'infra',
      deployerName: 'Mateo Silva',
      status: 'live',
      timestamp: 'W1 · MON 8:45 AM',
    },
    {
      id: 'dep-2',
      version: 'v1.42.8',
      repo: 'core-api',
      deployerName: 'Kenji Sato',
      status: 'live',
      timestamp: 'W1 · MON 8:20 AM',
    },
  ];

  const incidents: RepoIncident[] = [
    {
      id: 'inc-101',
      code: 'INC-101',
      severity: 'P2',
      repo: 'billing-service',
      title: 'Delayed Stripe usage sync for 3 Mid-Market workspaces',
      ownerId: 'e08',
      ownerName: 'Mateo Silva',
      status: 'mitigating',
      uptimeImpact: -0.02,
      ticketSpike: 3,
      timestamp: 'W1 · MON 8:50 AM',
    },
  ];

  return {
    prs,
    commits,
    deploys,
    incidents,
    nextPrNumber: 424,
  };
}

export function buildTaskForEmployee(
  emp: Employee,
  deals: CrmDeal[],
  repo: RepoState,
  seed: number
): EmployeeTask {
  const r = seededRng(seed + emp.id.charCodeAt(1) * 97 + emp.id.charCodeAt(2) * 31);
  const pct = Math.round(18 + r() * 58);

  const openPr = repo.prs.find(
    (p) => (p.authorId === emp.id || p.reviewerId === emp.id) && p.status !== 'merged'
  );
  const ownedDeal = deals.find(
    (d) =>
      d.ownerId === emp.id &&
      d.stage !== 'Closed-Won' &&
      d.stage !== 'Closed-Lost'
  );

  if (emp.department === 'Engineering') {
    if (openPr) {
      return {
        id: `task-${emp.id}-${seed}`,
        title: `PR #${openPr.number} (${openPr.repo}): ${openPr.title.replace(/^[a-z()]+:\s*/i, '')}`,
        kind: 'pr',
        progress: pct,
        linkedId: openPr.id,
      };
    }
    const engTasks: Array<{ title: string; kind: DeliverableKind }> = [
      { title: 'Refactoring core-api auth middleware', kind: 'pr' },
      { title: 'Fixing pgvector query lock contention', kind: 'bugfix' },
      { title: 'Cutting canary deploy for agent-runtime', kind: 'deploy' },
      { title: 'Hardening billing-service webhook retries', kind: 'bugfix' },
      { title: 'Optimizing web-app table virtualization', kind: 'pr' },
      { title: 'Updating SOC2 audit log retention policy', kind: 'pr' },
    ];
    const pick = engTasks[Math.floor(r() * engTasks.length)];
    return { id: `task-${emp.id}-${seed}`, title: pick.title, kind: pick.kind, progress: pct };
  }

  if (emp.department === 'Sales') {
    if (emp.role.includes('SDR')) {
      const seq = 35 + Math.floor(r() * 35);
      return {
        id: `task-${emp.id}-${seed}`,
        title: `Sending ${seq} Enterprise outbound sequences`,
        kind: 'outbound',
        progress: pct,
      };
    }
    if (emp.role.includes('Success')) {
      return {
        id: `task-${emp.id}-${seed}`,
        title: ownedDeal
          ? `Running QBR & renewal prep for ${ownedDeal.account}`
          : 'Triaging 5 Enterprise customer support tickets',
        kind: 'ops',
        progress: pct,
        linkedId: ownedDeal?.id,
      };
    }
    if (ownedDeal) {
      const actionVerb =
        ownedDeal.stage === 'Security & Legal'
          ? 'Unblocking security review for'
          : ownedDeal.stage === 'Negotiation'
          ? 'Finalizing redlines with'
          : ownedDeal.stage === 'Pilot/POC'
          ? 'Running live POC check-in with'
          : 'Prepping discovery demo for';
      return {
        id: `task-${emp.id}-${seed}`,
        title: `${actionVerb} ${ownedDeal.account} ($${Math.round(ownedDeal.valueUsd / 1000)}k)`,
        kind: ownedDeal.stage === 'Demo' ? 'demo' : 'deal',
        progress: pct,
        linkedId: ownedDeal.id,
      };
    }
    return {
      id: `task-${emp.id}-${seed}`,
      title: 'Running Mid-Market discovery demos',
      kind: 'demo',
      progress: pct,
    };
  }

  if (emp.department === 'Product') {
    const prodTasks: Array<{ title: string; kind: DeliverableKind }> = [
      { title: 'Reviewing 280-row Enterprise SIG questionnaire', kind: 'ops' },
      { title: 'Auditing Series B ARR & NRR waterfall', kind: 'ops' },
      { title: 'Iterating Figma prototype for RBAC console', kind: 'design' },
      { title: 'Synthesizing 6 churned admin interviews', kind: 'design' },
      { title: 'Drafting Q3 roadmap alignment memo', kind: 'ops' },
    ];
    const pick = prodTasks[Math.floor(r() * prodTasks.length)];
    return { id: `task-${emp.id}-${seed}`, title: pick.title, kind: pick.kind, progress: pct };
  }

  const execTasks: Array<{ title: string; kind: DeliverableKind }> = [
    { title: 'Prepping Series B narrative & investor data room', kind: 'ops' },
    { title: 'Joining executive sponsor call on $135k logo', kind: 'deal' },
    { title: 'Reviewing agent-runtime latency architecture', kind: 'pr' },
    { title: 'Reconciling headcount plan & monthly burn', kind: 'ops' },
  ];
  const pick = execTasks[Math.floor(r() * execTasks.length)];
  return { id: `task-${emp.id}-${seed}`, title: pick.title, kind: pick.kind, progress: pct };
}

export function createInitialDms(): DirectMessage[] {
  return [
    {
      id: 'dm-init-1',
      threadId: 'dm-kenji-mateo',
      threadLabel: 'Kenji ↔ Mateo',
      participantIds: ['e04', 'e08'],
      senderId: 'e04',
      senderName: 'Kenji Sato',
      senderHandle: '@kenji',
      senderRole: 'Staff Infra Eng',
      message: 'heads up — tyler pushed another 1,100-line vibe-coded PR to web-app w/ zero tests. ci is already cooked 💀',
      category: 'coordination',
      week: 1,
      timestamp: 'W1 · MON 9:04 AM',
      unread: true,
    },
    {
      id: 'dm-init-2',
      threadId: 'dm-kenji-mateo',
      threadLabel: 'Kenji ↔ Mateo',
      participantIds: ['e04', 'e08'],
      senderId: 'e08',
      senderName: 'Mateo Silva',
      senderHandle: '@mateo',
      senderRole: 'Platform / SRE',
      message: 'saw that 😭 also billing-service stripe sync is lagging rn, fixing before claire asks why the arr sheet is stale',
      category: 'venting',
      week: 1,
      timestamp: 'W1 · MON 9:07 AM',
      unread: true,
    },
    {
      id: 'dm-init-3',
      threadId: 'dm-maya-tessa',
      threadLabel: 'Maya ↔ Tessa',
      participantIds: ['e15', 'e17'],
      senderId: 'e15',
      senderName: 'Maya Chen',
      senderHandle: '@maya',
      senderRole: 'Senior PM',
      message: 'did you see jordan add himself as co-owner on our onboarding doc right before board sync 💀 actually insane',
      category: 'gossip',
      week: 1,
      timestamp: 'W1 · MON 9:09 AM',
      unread: true,
    },
  ];
}

export const PROMOTION_TITLE_UPGRADES: Record<string, string> = {
  'Staff Infra Eng': 'Principal Infra Eng',
  'Senior ML Eng': 'Staff ML Eng',
  'Senior Frontend': 'Staff Frontend Eng',
  'Forward Deployed Eng': 'Lead Forward Deployed Eng',
  'Platform / SRE': 'Staff Platform / SRE',
  'Eng Manager': 'Director of Engineering',
  'Fullstack Eng': 'Senior Fullstack Eng',
  'ML Systems Eng': 'Principal ML Systems Eng',
  'DevEx / QA Eng': 'Senior DevEx Eng',
  'Product Eng': 'Senior Product Eng',
  'Head of Product & GRC': 'VP of Product & Trust',
  'Senior PM': 'Principal PM',
  'Growth PM': 'Group PM, Growth',
  'Staff Designer': 'Principal Designer',
  'RevOps & Finance Analyst': 'Head of RevOps & Finance',
  'VP of Sales': 'SVP of Sales',
  'Enterprise AE': 'Principal Enterprise AE',
  'Mid-Market AE': 'Senior Enterprise AE',
  'Solutions Eng': 'Lead Solutions Eng',
  'SDR Lead': 'BDR Manager',
  'Customer Success': 'Head of Customer Success',
  'Chief of Staff': 'VP of Operations',
};

const UPGRADED_ROLE_TITLES = new Set(Object.values(PROMOTION_TITLE_UPGRADES));

export function upgradeRoleTitle(role: string): string {
  if (UPGRADED_ROLE_TITLES.has(role)) return role;
  if (PROMOTION_TITLE_UPGRADES[role]) return PROMOTION_TITLE_UPGRADES[role];
  if (/^(Lead|Principal|Director|VP|SVP|Head|Group)\b/i.test(role)) return role;
  if (role.startsWith('Senior ')) return role.replace('Senior ', 'Staff ');
  if (role.startsWith('Staff ')) return role.replace('Staff ', 'Principal ');
  return `Lead ${role}`;
}

export interface NewHireCandidate {
  name: string;
  handle: string;
  role: string;
  department: Employee['department'];
  archetype: Employee['archetype'];
  personaTitle: string;
  incentive: string;
  voice: string;
  allies: string[];
  rivals: string[];
  stressMode: string;
  age: number;
  careerStage: CareerStage;
  caregiver: boolean;
  commuteMins: number;
  visaLocked: boolean;
  vestingCliffWeek?: number;
  valuesOrientation: ValuesOrientation;
  output: number;
  visibility: number;
  morale: number;
}

export const NEW_HIRE_POOL: NewHireCandidate[] = [
  {
    name: 'Lucas Bennett',
    handle: '@lucas',
    role: 'Backend Infra Eng',
    department: 'Engineering',
    archetype: 'Quiet 10x Builder',
    personaTitle: 'Ex-Stripe Systems Hire (High-Output Backfill)',
    incentive: 'Loves clean distributed systems and fast deploys; immediately spots tech debt.',
    voice: 'Concise, PR-linked ("cut p95 auth latency 38% in core-api, ready for review").',
    allies: ['@kenji', '@mateo'],
    rivals: ['@tyler'],
    stressMode: 'Quietly benchmarks comp bands if process overhead grows.',
    age: 33,
    careerStage: 'senior',
    caregiver: false,
    commuteMins: 38,
    visaLocked: false,
    valuesOrientation: 'pragmatic',
    output: 84,
    visibility: 36,
    morale: 86,
  },
  {
    name: 'Chloe Morales',
    handle: '@cmorales',
    role: 'Enterprise AE',
    department: 'Sales',
    archetype: 'Closer',
    personaTitle: 'Methodical MEDDPICC Enterprise Closer',
    incentive: 'Hired to carry $1.2M quota toward Series B; pairs tightly with SEs.',
    voice: 'Crisp deal notes ("multi-threaded CISO + VP Eng on Vanguard, MAP locked").',
    allies: ['@samira', '@claire'],
    rivals: ['@bianca'],
    stressMode: 'Pushes hard on SSO/SOC2 ETAs when quarter-end nears.',
    age: 36,
    careerStage: 'senior',
    caregiver: true,
    commuteMins: 30,
    visaLocked: false,
    valuesOrientation: 'pro_acceleration',
    output: 80,
    visibility: 62,
    morale: 85,
  },
  {
    name: 'Ethan Brooks',
    handle: '@ethan',
    role: 'Security & Compliance Eng',
    department: 'Engineering',
    archetype: 'Steady Shipper',
    personaTitle: 'SOC2 / Enterprise Trust Specialist',
    incentive: 'Unblocks Enterprise Security & Legal queues with zero-drama automation.',
    voice: 'Checklist-driven ("SAML group sync + audit export green on staging").',
    allies: ['@soren', '@kenji', '@noah'],
    rivals: ['@liam'],
    stressMode: 'Locks down prod permissions tightly after any P0 incident.',
    age: 40,
    careerStage: 'senior',
    caregiver: true,
    commuteMins: 46,
    visaLocked: false,
    valuesOrientation: 'pragmatic',
    output: 82,
    visibility: 44,
    morale: 84,
  },
  {
    name: 'Sofia Reyes',
    handle: '@sofia',
    role: 'Customer Success Manager',
    department: 'Sales',
    archetype: 'Unsung Glue',
    personaTitle: 'Proactive Enterprise Onboarding CSM',
    incentive: 'Takes ticket load off Nadia and drives expansion ARR from happy accounts.',
    voice: 'Warm, structured ("wrapped Helios kickoff — 0 open Sev2s, expansion seat ask in Q3").',
    allies: ['@nadia', '@hannah', '@maya'],
    rivals: ['@dk'],
    stressMode: 'Flags premature sales promises directly in #deals.',
    age: 31,
    careerStage: 'mid',
    caregiver: false,
    commuteMins: 28,
    visaLocked: false,
    valuesOrientation: 'mission_cautious',
    output: 78,
    visibility: 48,
    morale: 87,
  },
  {
    name: 'Arjun Mehta',
    handle: '@arjun',
    role: 'ML Runtime Eng',
    department: 'Engineering',
    archetype: 'Quiet 10x Builder',
    personaTitle: 'Inference Optimization Specialist',
    incentive: 'Cuts GPU inference COGS to improve Series A gross margins.',
    voice: 'Numbers-first ("quantized reranker dropped token spend 29% with flat F1").',
    allies: ['@priya', '@elena'],
    rivals: ['@jordan'],
    stressMode: 'Gets restless when pulled off runtime work for sales demos.',
    age: 29,
    careerStage: 'senior',
    caregiver: false,
    commuteMins: 40,
    visaLocked: true,
    valuesOrientation: 'pragmatic',
    output: 86,
    visibility: 33,
    morale: 85,
  },
  {
    name: 'Hannah Brooks',
    handle: '@hbrooks',
    role: 'Mid-Market AE',
    department: 'Sales',
    archetype: 'Steady Shipper',
    personaTitle: 'High-Velocity Mid-Market Closer',
    incentive: 'Converts warm demos into 25-day closes without discounting.',
    voice: 'Upbeat, crisp ("closed Redwood Dynamics $34k ACV in 19 days!").',
    allies: ['@omar', '@jake'],
    rivals: [],
    stressMode: 'Asks for cleaner SDR handoff notes.',
    age: 27,
    careerStage: 'mid',
    caregiver: false,
    commuteMins: 22,
    visaLocked: false,
    valuesOrientation: 'pro_acceleration',
    output: 76,
    visibility: 58,
    morale: 86,
  },
  {
    name: 'Caleb Wu',
    handle: '@caleb',
    role: 'Product Manager',
    department: 'Product',
    archetype: 'Steady Shipper',
    personaTitle: 'Enterprise Workflow PM',
    incentive: 'Translates field FDE feedback into clean core product features.',
    voice: 'Data-backed ("shipped webhook retry UI — cut billing support tickets 30%").',
    allies: ['@maya', '@hannah', '@tessa'],
    rivals: ['@jordan'],
    stressMode: 'Pushes back on ad-hoc CEO roadmap pivots.',
    age: 34,
    careerStage: 'senior',
    caregiver: true,
    commuteMins: 35,
    visaLocked: false,
    valuesOrientation: 'pragmatic',
    output: 79,
    visibility: 52,
    morale: 84,
  },
  {
    name: 'Mei-Ling Zhou',
    handle: '@meiling',
    role: 'Staff Frontend Eng',
    department: 'Engineering',
    archetype: 'Quiet 10x Builder',
    personaTitle: 'Design-Systems Craft Engineer',
    incentive: 'Rebuilds brittle UI components cleanly with Tessa.',
    voice: 'Clean, concise ("replaced 4 duplicated tables with shared virtual grid, -620 LOC").',
    allies: ['@tessa', '@zara', '@noah'],
    rivals: ['@tyler'],
    stressMode: 'Blocks messy AI-generated PRs that break accessibility.',
    age: 37,
    careerStage: 'staff',
    caregiver: false,
    commuteMins: 52,
    visaLocked: false,
    valuesOrientation: 'mission_cautious',
    output: 85,
    visibility: 38,
    morale: 86,
  },
];
