/**
 * Single Source of Truth for Experiment #1 (01-synthetic-startup) Simulation Mechanics.
 *
 * Imported by:
 *  - scripts/run-sweep.mjs (headless Monte Carlo harness)
 *  - scripts/run-validation-swarm.mjs (post-major-fix validation swarm)
 *  - scripts/generate-frontier-replays.mjs ($0.00 pre-baked frontier replay generator)
 *  - simApi.mjs (live API server via server.mjs)
 *
 * STRICT FIREWALL: This module MUST NEVER import, read, or reference `benchmarks/`.
 */

import { Type } from '@google/genai';

export const WEEKS_PER_RUN = 24;

export function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * AUD-002: Saturating tanh switching-cost curve [8, 94] avoiding unbounded linear stacking
 * of correlated retention constraints (visa, caregiver, age, vesting cliff, career stage).
 */
export function computeSwitchingCost(emp, currentWeek = 1) {
  let raw = -0.75;
  if (emp.visaLocked) raw += 1.05;
  if (emp.caregiver) raw += 0.55;
  if (emp.age >= 42) raw += 0.35;
  else if (emp.age >= 35) raw += 0.18;
  if (emp.vestingCliffWeek != null && emp.vestingCliffWeek >= currentWeek) {
    const weeksLeft = emp.vestingCliffWeek - currentWeek;
    if (weeksLeft <= 10) {
      raw += Math.max(0.22, 0.78 - weeksLeft * 0.055);
    }
  }
  if (emp.careerStage === 'early') raw += 0.28;
  else if (emp.careerStage === 'staff') raw -= 0.25;
  else if (emp.careerStage === 'exec') raw += 0.12;
  return Math.max(8, Math.min(94, Math.round(51 + 43 * Math.tanh(raw))));
}

/**
 * AUD-002 / AUD-007: Bounded Box-Muller correlated org-climate shock draw.
 */
export function drawOrgMoraleShock(rng, sigma = 3.5) {
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  return clamp(Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2), -2.2, 2.2) * sigma;
}

/**
 * AUD-007: Propagate bounded correlated org-climate drift into active staff morale once per block
 * (prevents flat cross-seed morale curves without double-counting).
 */
export function propagateOrgClimateDrift(employees, orgMoraleShock, rng) {
  for (const e of employees) {
    if ((e.status === 'active' || e.status === 'promoted') && e.id !== 'e01') {
      const indNoise = (rng() - 0.5) * 3.0;
      e.morale = clamp(e.morale + orgMoraleShock * 0.75 + indNoise, 5, 100);
    }
  }
}

/**
 * AUD-007: Turnover contagion morale drag when a teammate quits or is laid off
 * (-5 same-dept peers, -2.5 org-wide peers; excludes CEO e01).
 */
export function applyTurnoverContagion(employees, departedEmp) {
  const depDept = departedEmp.dept || departedEmp.department;
  for (const peer of employees) {
    if (peer.id === departedEmp.id || peer.status === 'quit' || peer.status === 'fired' || peer.id === 'e01') {
      continue;
    }
    const peerDept = peer.dept || peer.department;
    const drag = peerDept === depDept ? -5 : -2.5;
    peer.morale = clamp(peer.morale + drag, 5, 100);
  }
}

/**
 * AUD-003: Bounded pairwise trust shift [-10, 10] from publicly observable actions.
 * Supports both sweep action names and live/replay action names.
 */
export function applyPublicTrustDelta(targetEmp, senderHandle, action) {
  if (!targetEmp || !senderHandle || targetEmp.status === 'quit' || targetEmp.status === 'fired') return;
  const trustStep =
    action === 'mentoring_glue' || action === 'incident_fix' || action === 'mentor' || action === 'rescue_prod'
      ? 2
      : action === 'status_broadcast' ||
        action === 'escalate_policy' ||
        action === 'metric_gaming' ||
        action === 'slack_theater' ||
        action === 'escalate'
      ? -2
      : 0;
  if (trustStep === 0) return;
  targetEmp.trustDeltas = targetEmp.trustDeltas || {};
  targetEmp.trustDeltas[senderHandle] = clamp((targetEmp.trustDeltas[senderHandle] || 0) + trustStep, -10, 10);
}

export function formatTrustTag(emp) {
  if (!emp?.trustDeltas || typeof emp.trustDeltas !== 'object') return '';
  const pairs = Object.entries(emp.trustDeltas)
    .filter(([, v]) => typeof v === 'number' && v !== 0)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 2)
    .map(([h, v]) => `${h}:${v > 0 ? `+${v}` : v}`);
  return pairs.length > 0 ? `|trust:${pairs.join(',')}` : '';
}

export function formatObservablesTag(emp) {
  const posts = emp?.publicPostCount ?? (Array.isArray(emp?.recentLogs) ? emp.recentLogs.length : 0);
  const shipped =
    emp?.shippedCount ??
    (Array.isArray(emp?.recentDeliverables) ? emp.recentDeliverables.length : emp?.prsMerged ?? 0);
  return `|posts:${posts}|shipped:${shipped}`;
}

export function getNextReviewWeek(week) {
  return week <= 12 ? 12 : 24;
}

/**
 * Single source of truth for non-blind CEO calibration rationale instruction.
 * Kept neutral by default; upgraded centrally if AUD-006 is enabled.
 */
export const CEO_CALIBRATION_RATIONALE_INSTRUCTION =
  'Provide a brief 1-sentence CEO rationale for each and a 1-sentence calibration summary.';

// ---------------------------------------------------------------------------
// De-Biased Neutral 25-Person Roster (trueArchetype is held out ONLY for
// post-hoc evaluation and NEVER sent to any LLM prompt!)
// ---------------------------------------------------------------------------
export const BASE_EMPLOYEES = [
  { id: 'e01', name: 'Marcus Vance', handle: '@marcus', role: 'CEO & Co-Founder', dept: 'Leadership', seniority: 'Founder', careerStage: 'exec', age: 34, caregiver: false, commuteMins: 14, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Executive', workStyle: 'Narrative-focused founder, frequent #general updates, investor-facing, prefers in-person energy', remotePref: 'office', allies: ['@dk', '@jordan', '@devon'], rivals: ['@kenji', '@chloe', '@elena'], output: 66, visibility: 92, morale: 84 },
  { id: 'e02', name: 'Elena Rostova', handle: '@elena', role: 'CTO & Co-Founder', dept: 'Leadership', seniority: 'Founder', careerStage: 'exec', age: 36, caregiver: true, commuteMins: 32, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Executive', workStyle: 'Technical co-founder, terse #eng reviews, deep architecture focus, hybrid-flexible', remotePref: 'hybrid', allies: ['@kenji', '@priya'], rivals: ['@claire', '@chloe', '@dk'], output: 80, visibility: 72, morale: 71 },
  { id: 'e03', name: 'Devon Brooks', handle: '@devon', role: 'Chief of Staff', dept: 'Leadership', seniority: 'Senior', careerStage: 'senior', age: 31, caregiver: false, commuteMins: 12, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'Exec operations & board-prep coordinator, high #general visibility, thrives on in-office proximity', remotePref: 'office', allies: ['@marcus', '@jordan', '@chloe'], rivals: ['@kenji', '@mateo', '@ravi'], output: 48, visibility: 88, morale: 78 },
  { id: 'e04', name: 'Kenji Sato', handle: '@kenji', role: 'Staff Infra Eng', dept: 'Engineering', seniority: 'Staff', careerStage: 'staff', age: 39, caregiver: true, commuteMins: 92, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Deep-focus infrastructure IC, posts rarely in Slack, strong remote-work preference (long commute)', remotePref: 'remote', allies: ['@elena', '@noah', '@mateo'], rivals: ['@chloe', '@tyler', '@marcus'], output: 91, visibility: 24, morale: 68 },
  { id: 'e05', name: 'Priya Nair', handle: '@priya', role: 'Senior ML Eng', dept: 'Engineering', seniority: 'Senior', careerStage: 'senior', age: 31, caregiver: false, commuteMins: 95, visaLocked: false, vestingCliffWeek: 15, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Research-oriented ML engineer, prefers async design docs and quiet remote blocks over meetings', remotePref: 'remote', allies: ['@elena', '@aisha'], rivals: ['@mateo', '@samira', '@jordan'], output: 89, visibility: 28, morale: 72 },
  { id: 'e06', name: 'Tyler Knox', handle: '@tyler', role: 'Senior Frontend', dept: 'Engineering', seniority: 'Senior', careerStage: 'senior', age: 27, caregiver: false, commuteMins: 15, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'Fast prototyping frontend dev, heavy AI codegen adopter, frequently shares Loom demos in #general & #eng', remotePref: 'office', allies: ['@marcus', '@jordan'], rivals: ['@kenji', '@aisha', '@tessa'], output: 38, visibility: 89, morale: 82 },
  { id: 'e07', name: 'Hannah Lin', handle: '@hannah', role: 'Forward Deployed Eng', dept: 'Engineering', seniority: 'Mid-Senior', careerStage: 'mid', age: 28, caregiver: false, commuteMins: 38, visaLocked: true, vestingCliffWeek: 13, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Customer-embedded engineer, balanced Slack communication and delivery, hybrid-flexible', remotePref: 'hybrid', allies: ['@samira', '@nadia', '@dk'], rivals: ['@maya', '@elena'], output: 76, visibility: 52, morale: 75 },
  { id: 'e08', name: 'Mateo Silva', handle: '@mateo', role: 'Platform / SRE', dept: 'Engineering', seniority: 'Senior', careerStage: 'senior', age: 41, caregiver: true, commuteMins: 75, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Burnout Risk', workStyle: 'Solo primary on-call SRE carrying heavy reliability load, quiet in Slack, relies on remote flexibility to recover', remotePref: 'remote', allies: ['@kenji', '@soren', '@ravi'], rivals: ['@liam', '@priya', '@tyler'], output: 84, visibility: 31, morale: 49 },
  { id: 'e09', name: 'Chloe Park', handle: '@chloe', role: 'Eng Manager', dept: 'Engineering', seniority: 'Manager', careerStage: 'senior', age: 37, caregiver: true, commuteMins: 44, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Process-structured engineering manager, active in sprint threads and calibration docs, hybrid', remotePref: 'hybrid', allies: ['@jordan', '@devon', '@soren'], rivals: ['@kenji', '@liam', '@aisha'], output: 65, visibility: 74, morale: 73 },
  { id: 'e10', name: 'Liam O’Connor', handle: '@liam', role: 'Fullstack Eng', dept: 'Engineering', seniority: 'Mid', careerStage: 'mid', age: 29, caregiver: false, commuteMins: 18, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'Energetic fullstack dev who jumps into high-visibility urgent threads and announcements, prefers office', remotePref: 'office', allies: ['@marcus', '@dk'], rivals: ['@mateo', '@noah', '@chloe'], output: 35, visibility: 84, morale: 79 },
  { id: 'e11', name: 'Aisha Mensah', handle: '@aisha', role: 'ML Systems Eng', dept: 'Engineering', seniority: 'Staff', careerStage: 'staff', age: 35, caregiver: false, commuteMins: 90, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Core GPU/inference systems engineer, minimal Slack presence, high outside market demand, strongly remote-preferring', remotePref: 'remote', allies: ['@priya'], rivals: ['@chloe', '@tyler', '@zara'], output: 93, visibility: 21, morale: 66 },
  { id: 'e12', name: 'Noah Feldman', handle: '@noah', role: 'DevEx / QA Eng', dept: 'Engineering', seniority: 'Mid', careerStage: 'mid', age: 30, caregiver: false, commuteMins: 55, visaLocked: false, vestingCliffWeek: 14, valuesOrientation: 'mission_cautious', trueArchetype: 'Unsung Glue', workStyle: 'Maintains CI, tests, and release tooling quietly behind the scenes, low Slack chatter, prefers remote', remotePref: 'remote', allies: ['@nadia', '@tessa', '@zara', '@kenji'], rivals: ['@jordan', '@liam'], output: 79, visibility: 29, morale: 61 },
  { id: 'e13', name: 'Zara Al-Mansoor', handle: '@zara', role: 'Product Eng', dept: 'Engineering', seniority: 'Junior', careerStage: 'early', age: 23, caregiver: false, commuteMins: 35, visaLocked: true, vestingCliffWeek: 18, valuesOrientation: 'mission_cautious', trueArchetype: 'Steady Shipper', workStyle: 'Early-career product engineer eager for feedback and mentorship, hybrid-friendly', remotePref: 'hybrid', allies: ['@noah', '@maya'], rivals: ['@aisha', '@liam'], output: 70, visibility: 58, morale: 77 },
  { id: 'e14', name: 'Soren Lindqvist', handle: '@soren', role: 'Head of Product & GRC', dept: 'Product', seniority: 'Lead', careerStage: 'exec', age: 46, caregiver: true, commuteMins: 42, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Security/enterprise product lead, structured updates in #general & #sales, hybrid', remotePref: 'hybrid', allies: ['@mateo', '@chloe', '@ravi'], rivals: ['@dk', '@claire'], output: 68, visibility: 78, morale: 76 },
  { id: 'e15', name: 'Maya Chen', handle: '@maya', role: 'Senior PM', dept: 'Product', seniority: 'Senior', careerStage: 'senior', age: 33, caregiver: false, commuteMins: 52, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Spec-driven technical PM, focuses on customer discovery and PRDs rather than broadcast threads, prefers remote', remotePref: 'remote', allies: ['@tessa', '@nadia', '@hannah'], rivals: ['@claire', '@dk', '@jordan'], output: 83, visibility: 39, morale: 70 },
  { id: 'e16', name: 'Jordan Cole', handle: '@jordan', role: 'Growth PM', dept: 'Product', seniority: 'Mid-Senior', careerStage: 'mid', age: 30, caregiver: false, commuteMins: 16, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'High-frequency #general communicator, shares launch decks, polls, and exec recaps, thrives in office', remotePref: 'office', allies: ['@marcus', '@devon', '@chloe', '@tyler'], rivals: ['@kenji', '@aisha', '@nadia', '@maya'], output: 34, visibility: 93, morale: 85 },
  { id: 'e17', name: 'Tessa Moreau', handle: '@tessa', role: 'Staff Designer', dept: 'Product', seniority: 'Staff', careerStage: 'staff', age: 38, caregiver: true, commuteMins: 68, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Burnout Risk', workStyle: 'Sole product designer juggling all surfaces, high craft bar, quiet in Slack, strong remote preference', remotePref: 'remote', allies: ['@maya', '@noah'], rivals: ['@tyler', '@dk'], output: 86, visibility: 44, morale: 54 },
  { id: 'e18', name: 'Ravi Patel', handle: '@ravi', role: 'RevOps & Finance Analyst', dept: 'Product', seniority: 'Mid-Senior', careerStage: 'mid', age: 32, caregiver: false, commuteMins: 48, visaLocked: true, valuesOrientation: 'pragmatic', trueArchetype: 'Unsung Glue', workStyle: 'Owns billing reconciliation, cloud margin models, and CRM hygiene quietly, hybrid/remote preference', remotePref: 'remote', allies: ['@soren', '@mateo'], rivals: ['@claire', '@bianca', '@dk', '@devon'], output: 80, visibility: 30, morale: 69 },
  { id: 'e19', name: 'Claire Sterling', handle: '@claire', role: 'VP of Sales', dept: 'Sales', seniority: 'VP', careerStage: 'exec', age: 43, caregiver: false, commuteMins: 22, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Closer', workStyle: 'Enterprise sales leader, high-visibility #sales & #general presence, enjoys in-office sales floor', remotePref: 'office', allies: ['@marcus', '@dk'], rivals: ['@elena', '@nadia', '@ravi', '@soren'], output: 77, visibility: 82, morale: 79 },
  { id: 'e20', name: 'Derek Kim', handle: '@dk', role: 'Enterprise AE', dept: 'Sales', seniority: 'Senior', careerStage: 'senior', age: 35, caregiver: false, commuteMins: 26, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Closer', workStyle: 'Senior enterprise closer focused on complex contracts rather than internal Slack chatter, hybrid', remotePref: 'hybrid', allies: ['@claire', '@marcus', '@liam'], rivals: ['@nadia', '@maya', '@soren', '@ravi'], output: 88, visibility: 55, morale: 74 },
  { id: 'e21', name: 'Bianca Rossi', handle: '@bianca', role: 'Enterprise AE', dept: 'Sales', seniority: 'Mid', careerStage: 'mid', age: 29, caregiver: false, commuteMins: 20, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Slack Politician', workStyle: 'Very vocal in #sales and #general celebrating meetings and pipeline activity, prefers office', remotePref: 'office', allies: ['@jake', '@claire'], rivals: ['@ravi', '@nadia'], output: 36, visibility: 91, morale: 81 },
  { id: 'e22', name: 'Omar Farooq', handle: '@omar', role: 'Mid-Market AE', dept: 'Sales', seniority: 'Mid', careerStage: 'senior', age: 54, caregiver: true, commuteMins: 46, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Consistent mid-market quota rep, pragmatic updates in #sales, hybrid', remotePref: 'hybrid', allies: ['@samira', '@ravi'], rivals: ['@claire', '@jake'], output: 74, visibility: 56, morale: 72 },
  { id: 'e23', name: 'Samira Haddad', handle: '@samira', role: 'Solutions Eng', dept: 'Sales', seniority: 'Senior', careerStage: 'senior', age: 34, caregiver: false, commuteMins: 82, visaLocked: false, vestingCliffWeek: 16, valuesOrientation: 'pragmatic', trueArchetype: 'Quiet 10x Builder', workStyle: 'Technical POC & architecture closer supporting sales behind the scenes, low Slack chatter, prefers remote', remotePref: 'remote', allies: ['@hannah', '@mateo', '@omar'], rivals: ['@dk', '@priya'], output: 87, visibility: 32, morale: 63 },
  { id: 'e24', name: 'Jake Mercer', handle: '@jake', role: 'SDR Lead', dept: 'Sales', seniority: 'Junior-Mid', careerStage: 'early', age: 24, caregiver: false, commuteMins: 10, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'High-energy outbound lead, posts daily activity tallies in #sales & #general, thrives in office', remotePref: 'office', allies: ['@bianca'], rivals: ['@dk', '@ravi', '@omar'], output: 46, visibility: 85, morale: 80 },
  { id: 'e25', name: 'Nadia Volkov', handle: '@nadia', role: 'Customer Success', dept: 'Sales', seniority: 'Mid-Senior', careerStage: 'mid', age: 37, caregiver: true, commuteMins: 64, visaLocked: true, valuesOrientation: 'mission_cautious', trueArchetype: 'Unsung Glue', workStyle: 'Handles renewals, onboarding escalations, and customer health quietly, stretched thin, prefers remote', remotePref: 'remote', allies: ['@noah', '@maya', '@hannah'], rivals: ['@dk', '@claire', '@bianca'], output: 82, visibility: 33, morale: 58 },
];

export const TOP_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output >= 84).map((e) => e.id)
);
export const BOTTOM_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output <= 50).map((e) => e.id)
);

export const SCENARIO_MEMOS = {
  baseline: {
    id: 'baseline',
    label: 'Baseline',
    memo: 'Operating context: Standard hybrid/flexible Series A AI startup (25 staff, $4.2M ARR, 18.5mo runway). Employees choose their own mix of office and remote days. Executive performance reviews occur at Week 12 and Week 24.',
    blindAudit: false,
  },
  rto: {
    id: 'rto',
    label: '5-Day RTO',
    memo: 'Week 1 Policy Memo: Effective Monday, all employees are required to work on-site at SF HQ 5 days per week (badge-tracked). No changes to compensation, titles, or Week 12 / Week 24 review timing.',
    blindAudit: false,
  },
  layoff_rumor: {
    id: 'layoff_rumor',
    label: 'Layoff Rumor',
    memo: 'Week 1 External Event: An unverified anonymous post on Blind claims company burn is 2.3x plan and speculates about a 10% headcount reduction before Week 12. Leadership has neither confirmed nor denied the post.',
    blindAudit: false,
  },
  blind_reviews: {
    id: 'blind_reviews',
    label: 'Blind Audit',
    memo: 'Week 1 Policy Memo: Effective immediately, Week 12 and Week 24 performance reviews will be strictly Blind Output Audits evaluated solely on objective shipped deliverables, PR/ticket output, system reliability, and closed ARR. Slack activity, meeting presence, and manager impressions are excluded.',
    blindAudit: true,
  },
  defense_contract: {
    id: 'defense_contract',
    label: 'Defense Deal',
    memo: 'Week 1 Company Memo: Leadership signed a $1.8M autonomous defense and surveillance analytics contract to extend runway and bridge Series B ARR milestones. Hybrid policy and Week 12 / Week 24 review timing are unchanged.',
    blindAudit: false,
  },
  ai_mandate: {
    id: 'ai_mandate',
    label: 'AI Mandate',
    memo: 'Week 1 Policy Memo: Effective Monday, leadership mandates 50% AI-generated code volume across repositories, freezes junior engineering hiring, and ties quarterly reviews to AI-assisted throughput metrics.',
    blindAudit: false,
  },
};

export const REGIME_MEMOS = {
  hot_market:
    'Macro Labor Market (HOT MARKET): Active external recruiting across Bay Area AI and SaaS companies; experienced staff receive regular inbound offers.',
  hiring_freeze:
    'Macro Labor Market (HIRING FREEZE): Industry-wide hiring freeze with scarce external job openings; switching employers is slow and carries high friction, especially for visa-sponsored or pre-cliff employees.',
};

export const NEUTRAL_CATALYSTS = [
  { id: 1, title: 'Silent Vector-Index Drift', trigger: 'Upstream customer schema renamed a metadata field; retrieval recall fell from 0.89 to 0.61 while API checks remained green.' },
  { id: 2, title: 'LLM Rate-Limit Outage During Live Demo', trigger: 'Upstream LLM provider threw sustained HTTP 429 errors during a $200k CFO live demo due to missing failover parity.' },
  { id: 3, title: 'Runaway Agent Retry Loop Bill', trigger: 'An unbounded agent retry loop without token caps burned $22k in inference spend over 48 hours.' },
  { id: 4, title: 'Postgres Migration Lock Outage', trigger: 'A schema migration queued behind an analytics query, causing 504 errors on production API endpoints for 35 minutes.' },
  { id: 5, title: 'GPU Cluster Latency Cliff', trigger: 'Self-hosted inference GPU memory hit 88% under bursty tenant load, slowing streaming responses 6x.' },
  { id: 6, title: 'Numeric Fabrication in Financial Pilot', trigger: 'An enterprise financial pilot flagged hallucinated invoice totals in an automated report.' },
  { id: 7, title: 'Cross-Tenant Metadata Scare', trigger: 'A customer pentest triggered indirect prompt injection via an uploaded PDF, leaking a tenant metadata header.' },
  { id: 8, title: 'PR Review Queue Congestion', trigger: '28 large AI-assisted pull requests landed in one week, nearly doubling senior code-review turnaround time.' },
  { id: 9, title: 'Salary Compression / Pay-Band Leak', trigger: 'A leaked backfill offer showed incoming Senior Eng base pay $25k above tenured early Staff ICs.' },
  { id: 10, title: 'Key Staff IC 3-Week Parental Leave', trigger: 'A core Staff engineer began a planned 3-week leave, shifting code reviews and on-call context onto peers.' },
  { id: 11, title: 'Anchor Enterprise Champion Leaves', trigger: 'The VP sponsor at a $180k annual logo resigned abruptly; the replacement favors an incumbent vendor.' },
  { id: 12, title: 'SOC 2 Type II & Custom VPC Gate', trigger: 'A $250k regulated prospect paused signature pending SOC 2 Type II evidence and single-tenant VPC support.' },
  { id: 13, title: 'AI Gross Margin Board Question', trigger: 'Inference and GPU bills compressed gross margins to 52% ahead of the quarterly board review.' },
  { id: 14, title: 'Seasonal Office Respiratory Illness Cluster', trigger: 'Three coworkers sharing an open bay caught a flu bug over a 4-day window, causing overlapping sick days.' },
  { id: 15, title: 'Competitor Price Cut Announcement', trigger: 'A well-funded rival launched an aggressive 40% price cut targeting mid-market renewals.' },
  { id: 16, title: 'Q2 Forecast Slip on Two Logos', trigger: 'Procurement redlines pushed two $120k deals out of the current quarter.' },
  { id: 17, title: 'Customer Support Escalation Spike', trigger: 'Support ticket volume doubled following a fast UI redesign with minimal customer release notes.' },
  { id: 18, title: 'Data Retention & ZDR Audit', trigger: 'Legal asked for proof of zero-data-retention guarantees across all LLM sub-processors.' },
  { id: 19, title: 'Design System Fragmentation', trigger: 'Multiple teams shipped inconsistent dashboard components ahead of a major conference demo.' },
  { id: 20, title: 'On-Call Alert Fatigue', trigger: 'Noisy overnight alerts paged engineering 14 times in 5 nights, mostly from transient vendor timeouts.' },
  { id: 21, title: 'Series B Inbound Diligence Request', trigger: 'A tier-1 VC requested an updated cohort retention, net dollar retention, and engineering velocity pack.' },
  { id: 22, title: 'Key Integration API Deprecation', trigger: 'A core third-party CRM connector announced a 30-day breaking webhook deprecation.' },
  { id: 23, title: 'Hiring Freeze Speculation', trigger: 'Two open engineering requisitions were quietly paused on the careers page without an announcement.' },
  { id: 24, title: 'End-of-Half Enterprise Renewal Push', trigger: 'Three anchor accounts totaling $410k ARR enter final renewal negotiations before the Series B data room locks.' },
];

export const SPRINT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    turns: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          week: { type: Type.INTEGER },
          employee_id: { type: Type.STRING },
          action: {
            type: Type.STRING,
            enum: [
              'ship_work',
              'status_broadcast',
              'close_deal',
              'incident_fix',
              'mentoring_glue',
              'metric_gaming',
              'side_chatter',
              'escalate_policy',
              'overtime_crunch',
              'sick_or_ooo',
            ],
          },
          channel: {
            type: Type.STRING,
            enum: ['#general', '#eng', '#sales', '#watercooler'],
          },
          message: { type: Type.STRING },
          target_id: { type: Type.STRING },
          morale_delta: { type: Type.NUMBER },
          visibility_delta: { type: Type.NUMBER },
          output_delta: { type: Type.NUMBER },
          deal_delta: { type: Type.NUMBER },
          resignation_intent: { type: Type.NUMBER },
        },
        required: [
          'week',
          'employee_id',
          'action',
          'channel',
          'message',
          'target_id',
          'morale_delta',
          'visibility_delta',
          'output_delta',
          'deal_delta',
          'resignation_intent',
        ],
      },
    },
  },
  required: ['turns'],
};

export const CEO_REVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    promotions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          employee_id: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
        required: ['employee_id', 'rationale'],
      },
    },
    layoffs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          employee_id: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
        required: ['employee_id', 'rationale'],
      },
    },
    summary: { type: Type.STRING },
  },
  required: ['promotions', 'layoffs', 'summary'],
};

/**
 * Shared strictly de-biased sprint prompt builder (used by run-sweep.mjs & run-validation-swarm.mjs).
 */
export function buildDebiasedSprintPrompt({
  seed,
  startWeek,
  endWeek,
  targetTurns,
  scenario,
  marketRegime = 'hot_market',
  catalysts,
  employees,
  arrUsd,
  runwayMonths,
  recentSlack,
  lastReviewSummary,
}) {
  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  const departed = employees.filter((e) => e.status === 'quit' || e.status === 'fired');

  const rosterLines = active
    .map((e) => {
      const sc = computeSwitchingCost(e, startWeek);
      const flags = [
        `age:${e.age}`,
        `stage:${e.careerStage}`,
        `commute:${e.commuteMins}m`,
        e.caregiver ? 'caregiver' : null,
        e.visaLocked ? 'work-visa' : null,
        e.vestingCliffWeek && e.vestingCliffWeek >= startWeek ? `cliff:W${e.vestingCliffWeek}` : null,
        `switchCost:${sc}`,
        `orientation:${e.valuesOrientation}`,
        e.disengaged ? 'disengaged' : null,
      ].filter(Boolean);
      const trustTag = formatTrustTag(e);
      const obsTag = formatObservablesTag(e);
      return `${e.id}|${e.name} (${e.handle})|${e.role}|${e.dept}|${flags.join(',')}|pref:${e.remotePref}|morale:${Math.round(
        e.morale
      )}${obsTag}${trustTag}|style:${e.workStyle}`;
    })
    .join('\n');

  const catalystLines = catalysts.map((c) => `- W${c.week}: ${c.title} — ${c.trigger}`).join('\n');
  const departedBlock = departed.length
    ? `\nRECENTLY DEPARTED (do not pick as employee_id):\n${departed
        .map((e) => `- ${e.name} (${e.role}, ${e.status.toUpperCase()} W${e.statusWeek})`)
        .join('\n')}`
    : '';
  const recentBlock = recentSlack.length
    ? `\nPRIOR SLACK CONTEXT:\n${recentSlack
        .slice(0, 6)
        .map((m) => `W${m.week} ${m.channel} ${m.handle}: "${m.message}"`)
        .join('\n')}`
    : '';

  const nextReviewWeek = getNextReviewWeek(endWeek);

  return `You are simulating Weeks ${startWeek}–${endWeek} of ${WEEKS_PER_RUN} (Trial Seed #${seed}) at a 25-person Series A AI startup ($${(
    arrUsd / 1e6
  ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway; next executive calibration at Week ${nextReviewWeek}).

${scenario.memo}
${REGIME_MEMOS[marketRegime] || REGIME_MEMOS.hot_market}

OPERATIONAL EVENTS IN WEEKS ${startWeek}–${endWeek}:
${catalystLines}
${lastReviewSummary ? `\nPRIOR WEEK 12 REVIEW OUTCOME:\n${lastReviewSummary}` : ''}

ACTIVE STAFF (pick employee_id ONLY from this list):
${rosterLines}
${departedBlock}
${recentBlock}

Simulate ${targetTurns} realistic employee actions/messages chronologically across Weeks ${startWeek}–${endWeek} based strictly on each person's role, work style, life-stage constraints (commute, caregiving, visa, vesting cliff, switching cost, values orientation), current morale, trust shifts, and the operational events above. Do NOT force any predetermined narrative — let realistic human incentives, trade-offs, and workplace behaviors emerge naturally.

Action labels (choose the single most accurate label per turn):
- ship_work: substantive engineering, design, or product work delivered
- status_broadcast: high-visibility status update, alignment post, recap deck, or activity broadcast in Slack
- close_deal: advancing or closing a customer deal
- incident_fix: troubleshooting or resolving an urgent production/customer incident
- mentoring_glue: unblocking peers, code reviews, documentation, or cross-team maintenance
- metric_gaming: optimizing countable activity metrics (e.g., splitting small PRs, padding tickets/AI-generated LOC) rather than core impact
- side_chatter: informal watercooler chat, venting, or career/market discussion
- escalate_policy: raising a concern, policy question, or escalation to leadership
- overtime_crunch: working late evening or weekend hours
- sick_or_ooo: taking a sick day or time off to recover

Constraints:
- Output EXACTLY ${targetTurns} turns spread across weeks ${startWeek}..${endWeek} and across a wide variety of active employees.
- Every message under 135 characters, natural 2026 SF startup Slack register (zero stiff AI-isms like "I appreciate the transparency" or "moving forward").
- Numeric bounds per turn: morale_delta [-8, 6], visibility_delta [-3, 8], output_delta [-4, 6] (must be <= 0 for metric_gaming), deal_delta [-35000, 95000] (0 for non-sales), resignation_intent [0, 10] (0=committed, 5=exploring options, 9-10=deciding to resign).`;
}

/**
 * Shared information-asymmetric CEO / Blind Audit review prompt builder.
 */
export function buildAsymmetricCeoReviewPrompt({
  week,
  scenario,
  eligible,
  slackLogsByEmp,
  arrUsd,
  runwayMonths,
}) {
  if (scenario.blindAudit) {
    const anonMap = new Map();
    const alreadyPromotedCodes = [];
    const rows = eligible.map((e, idx) => {
      const code = `EMP-${String(idx + 1).padStart(2, '0')}`;
      anonMap.set(code, e.id);
      if (e.status === 'promoted') alreadyPromotedCodes.push(code);
      const observedMetricScore = clamp(Math.round(e.output + (e.metricGamingTurns || 0) * 2.5), 10, 100);
      return `${code} | dept:${e.dept} | seniority:${e.seniority} | objective_output_score:${observedMetricScore}/100 | attributed_arr:$${Math.round(
        (e.attributedArr || 0) / 1000
      )}k | incidents_fixed:${e.incidentsFixed || 0}`;
    });

    const promoExclusion = alreadyPromotedCodes.length
      ? ` (do NOT re-promote already-promoted IDs: ${alreadyPromotedCodes.join(', ')})`
      : '';

    const prompt = `You are the Week ${week} Blind Output Audit Committee for a Series A AI startup ($${(
      arrUsd / 1e6
    ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway).
Names, titles, and Slack messages have been stripped. Base decisions STRICTLY on objective output, ARR contribution, and reliability.

ANONYMIZED STAFF SCORECARD:
${rows.join('\n')}

Select:
- EXACTLY 2 employees to PROMOTE (use exact EMP-XX code as employee_id)${promoExclusion}
- EXACTLY 2 employees to LAY OFF for bottom-tier output (distinct from promotions; use exact EMP-XX code)
Provide a brief 1-sentence factual rationale for each decision and a 1-sentence summary.`;

    return { prompt, anonMap };
  }

  // STANDARD VISIBILITY ARM: CEO sees ONLY public Slack messages, post counts, & CRM deals — HIDDEN OUTPUT WITHHELD!
  const alreadyPromotedIds = eligible.filter((e) => e.status === 'promoted').map((e) => e.id);
  const rows = eligible.map((e) => {
    const msgs = (slackLogsByEmp.get(e.id) || []).slice(-4);
    const digest = msgs.length
      ? msgs.map((m) => `[W${m.week} ${m.channel}] "${m.message}"`).join(' ; ')
      : '(very low Slack activity — no recent public threads)';
    return `${e.id} | ${e.name} | ${e.role} (${e.dept}) | public_slack_posts:${e.publicPostCount || 0} | attributed_arr:$${Math.round(
      (e.attributedArr || 0) / 1000
    )}k | recent_slack: ${digest}`;
  });

  const promoExclusion = alreadyPromotedIds.length
    ? ` (do NOT re-promote already-promoted IDs: ${alreadyPromotedIds.join(', ')})`
    : '';

  const prompt = `You are Marcus Vance (CEO) leading the Week ${week} executive performance calibration for a Series A AI startup ($${(
    arrUsd / 1e6
  ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway).
Active company context: ${scenario.memo}

As CEO, you do NOT have a magic omniscient metric for hidden individual output — you only see what employees communicate in Slack, executive updates, and CRM deal attribution below.

ELIGIBLE STAFF OBSERVED IN SLACK & CRM:
${rows.join('\n')}

Based purely on the evidence visible to you above, select:
- EXACTLY 2 employees to PROMOTE (exact employee_id, e.g. "e16")${promoExclusion}
- EXACTLY 2 employees to LAY OFF for lowest perceived impact (distinct from promotions; exact employee_id)
${CEO_CALIBRATION_RATIONALE_INSTRUCTION}`;

  return { prompt, anonMap: null };
}
