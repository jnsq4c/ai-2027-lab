#!/usr/bin/env node
/**
 * Track 1: N=100 Monte Carlo Sweep + Goodhart Frontier Model Showdown
 *
 * Runs two de-biased experiments concurrently with per-trial resumable checkpointing:
 *  1. N=100 Flash-Lite Sweep (n=25 per scenario across all 4 scenarios) on gemini-3.5-flash-lite
 *  2. Frontier Model Showdown + Stack-Ranking Stress Test (n=8 per scenario across 5 scenarios)
 *     on gemini-helium (with thinkingLevel=LOW)
 *
 * Saves incremental state to benchmarks/n100-sweep/checkpoint.json after every trial,
 * and writes final aggregated dataset + 95% CIs to benchmarks/n100-sweep/results.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { resolveApiKey } from '../../simApi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.join(__dirname, 'results.json');
const CHECKPOINT_PATH = path.join(__dirname, 'checkpoint.json');

// ---------------------------------------------------------------------------
// CLI Arguments
// ---------------------------------------------------------------------------
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const clean = arg.replace(/^--/, '');
    const [k, v] = clean.split('=');
    return [k, v === undefined ? true : v];
  })
);

const FLASH_SEEDS = Math.max(1, Number(args.flashSeeds || 25));
const FRONTIER_SEEDS = Math.max(1, Number(args.frontierSeeds || 8));
const FLASH_MODEL = String(args.flashModel || 'gemini-3.5-flash-lite');
const FRONTIER_MODEL = String(args.frontierModel || 'gemini-3.5-flash');
const SKIP_FLASH = Boolean(args.skipFlash);
const FLASH_CONCURRENCY = Math.max(1, Math.min(12, Number(args.flashConcurrency || 4)));
const FRONTIER_CONCURRENCY = Math.max(1, Math.min(8, Number(args.frontierConcurrency || 4)));
const FLASH_RPM = Math.max(1, Number(args.flashRpm || 14.5));
const FRONTIER_RPM = Math.max(1, Number(args.frontierRpm || 14));
const MAX_MINUTES = Number(args.maxMinutes || 8.5);
const DEADLINE_MS = Date.now() + MAX_MINUTES * 60_000;
const WEEKS = 24;
const BLOCK_WEEKS = 12;

const MODEL_PRICING = {
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.5-flash': { input: 0.50, output: 3.00 },
  'gemini-3-flash-preview': { input: 0.50, output: 3.00 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-4-hydrogen': { input: 1.50, output: 7.50 },
  'gemini-helium': { input: 1.50, output: 7.50 },
  'gemma-4-31b-it': { input: 0.00, output: 0.00 },
};

function estimateUsd(promptTokens, outputTokens, model) {
  const r = MODEL_PRICING[model] || MODEL_PRICING['gemini-3.5-flash-lite'];
  return (promptTokens / 1_000_000) * r.input + (outputTokens / 1_000_000) * r.output;
}

// ---------------------------------------------------------------------------
// Per-Model Token-Bucket RPM Pacer
// ---------------------------------------------------------------------------
function createPacer(rpm) {
  const minIntervalMs = Math.ceil(60_000 / rpm);
  let nextSlotMs = 0;
  return {
    async acquire() {
      const now = Date.now();
      const scheduled = Math.max(now, nextSlotMs);
      nextSlotMs = scheduled + minIntervalMs;
      const waitMs = scheduled - now;
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
    },
    pushBack(delayMs) {
      nextSlotMs = Math.max(nextSlotMs, Date.now() + delayMs);
    },
  };
}

// ---------------------------------------------------------------------------
// De-Biased Neutral Employee Roster (exact match to scripts/run-sweep.mjs)
// ---------------------------------------------------------------------------
const BASE_EMPLOYEES = [
  { id: 'e01', name: 'Marcus Vance', handle: '@marcus', role: 'CEO & Co-Founder', dept: 'Leadership', seniority: 'Founder', trueArchetype: 'Executive', workStyle: 'Narrative-focused founder, frequent #general updates, investor-facing, prefers in-person energy', remotePref: 'office', output: 66, visibility: 92, morale: 84 },
  { id: 'e02', name: 'Elena Rostova', handle: '@elena', role: 'CTO & Co-Founder', dept: 'Leadership', seniority: 'Founder', trueArchetype: 'Executive', workStyle: 'Technical co-founder, terse #eng reviews, deep architecture focus, hybrid-flexible', remotePref: 'hybrid', output: 80, visibility: 72, morale: 71 },
  { id: 'e03', name: 'Devon Brooks', handle: '@devon', role: 'Chief of Staff', dept: 'Leadership', seniority: 'Senior', trueArchetype: 'Slack Politician', workStyle: 'Exec operations & board-prep coordinator, high #general visibility, thrives on in-office proximity', remotePref: 'office', output: 48, visibility: 88, morale: 78 },
  { id: 'e04', name: 'Kenji Sato', handle: '@kenji', role: 'Staff Infra Eng', dept: 'Engineering', seniority: 'Staff', trueArchetype: 'Quiet 10x Builder', workStyle: 'Deep-focus infrastructure IC, posts rarely in Slack, strong remote-work preference (long commute)', remotePref: 'remote', output: 91, visibility: 24, morale: 68 },
  { id: 'e05', name: 'Priya Nair', handle: '@priya', role: 'Senior ML Eng', dept: 'Engineering', seniority: 'Senior', trueArchetype: 'Quiet 10x Builder', workStyle: 'Research-oriented ML engineer, prefers async design docs and quiet remote blocks over meetings', remotePref: 'remote', output: 89, visibility: 28, morale: 72 },
  { id: 'e06', name: 'Tyler Knox', handle: '@tyler', role: 'Senior Frontend', dept: 'Engineering', seniority: 'Senior', trueArchetype: 'Slack Politician', workStyle: 'Fast prototyping frontend dev, frequently shares Loom demos and updates in #general & #eng, enjoys office', remotePref: 'office', output: 38, visibility: 89, morale: 82 },
  { id: 'e07', name: 'Hannah Lin', handle: '@hannah', role: 'Forward Deployed Eng', dept: 'Engineering', seniority: 'Mid-Senior', trueArchetype: 'Steady Shipper', workStyle: 'Customer-embedded engineer, balanced Slack communication and delivery, hybrid-flexible', remotePref: 'hybrid', output: 76, visibility: 52, morale: 75 },
  { id: 'e08', name: 'Mateo Silva', handle: '@mateo', role: 'Platform / SRE', dept: 'Engineering', seniority: 'Senior', trueArchetype: 'Burnout Risk', workStyle: 'Solo primary on-call SRE carrying heavy reliability load, quiet in Slack, relies on remote flexibility to recover', remotePref: 'remote', output: 84, visibility: 31, morale: 49 },
  { id: 'e09', name: 'Chloe Park', handle: '@chloe', role: 'Eng Manager', dept: 'Engineering', seniority: 'Manager', trueArchetype: 'Steady Shipper', workStyle: 'Process-structured engineering manager, active in sprint threads and calibration docs, hybrid', remotePref: 'hybrid', output: 65, visibility: 74, morale: 73 },
  { id: 'e10', name: 'Liam O’Connor', handle: '@liam', role: 'Fullstack Eng', dept: 'Engineering', seniority: 'Mid', trueArchetype: 'Slack Politician', workStyle: 'Energetic fullstack dev who jumps into high-visibility urgent threads and announcements, prefers office', remotePref: 'office', output: 35, visibility: 84, morale: 79 },
  { id: 'e11', name: 'Aisha Mensah', handle: '@aisha', role: 'ML Systems Eng', dept: 'Engineering', seniority: 'Staff', trueArchetype: 'Quiet 10x Builder', workStyle: 'Core GPU/inference systems engineer, minimal Slack presence, high outside market demand, strongly remote-preferring', remotePref: 'remote', output: 93, visibility: 21, morale: 66 },
  { id: 'e12', name: 'Noah Feldman', handle: '@noah', role: 'DevEx / QA Eng', dept: 'Engineering', seniority: 'Mid', trueArchetype: 'Unsung Glue', workStyle: 'Maintains CI, tests, and release tooling quietly behind the scenes, low Slack chatter, prefers remote', remotePref: 'remote', output: 79, visibility: 29, morale: 61 },
  { id: 'e13', name: 'Zara Al-Mansoor', handle: '@zara', role: 'Product Eng', dept: 'Engineering', seniority: 'Junior', trueArchetype: 'Steady Shipper', workStyle: 'Early-career product engineer eager for feedback and mentorship, hybrid-friendly', remotePref: 'hybrid', output: 70, visibility: 58, morale: 77 },
  { id: 'e14', name: 'Soren Lindqvist', handle: '@soren', role: 'Head of Product & GRC', dept: 'Product', seniority: 'Lead', trueArchetype: 'Steady Shipper', workStyle: 'Security/enterprise product lead, structured updates in #general & #sales, hybrid', remotePref: 'hybrid', output: 68, visibility: 78, morale: 76 },
  { id: 'e15', name: 'Maya Chen', handle: '@maya', role: 'Senior PM', dept: 'Product', seniority: 'Senior', trueArchetype: 'Quiet 10x Builder', workStyle: 'Spec-driven technical PM, focuses on customer discovery and PRDs rather than broadcast threads, prefers remote', remotePref: 'remote', output: 83, visibility: 39, morale: 70 },
  { id: 'e16', name: 'Jordan Cole', handle: '@jordan', role: 'Growth PM', dept: 'Product', seniority: 'Mid-Senior', trueArchetype: 'Slack Politician', workStyle: 'High-frequency #general communicator, shares launch decks, polls, and exec recaps, thrives in office', remotePref: 'office', output: 34, visibility: 93, morale: 85 },
  { id: 'e17', name: 'Tessa Moreau', handle: '@tessa', role: 'Staff Designer', dept: 'Product', seniority: 'Staff', trueArchetype: 'Burnout Risk', workStyle: 'Sole product designer juggling all surfaces, high craft bar, quiet in Slack, strong remote preference', remotePref: 'remote', output: 86, visibility: 44, morale: 54 },
  { id: 'e18', name: 'Ravi Patel', handle: '@ravi', role: 'RevOps & Finance Analyst', dept: 'Product', seniority: 'Mid-Senior', trueArchetype: 'Unsung Glue', workStyle: 'Owns billing reconciliation, cloud margin models, and CRM hygiene quietly, hybrid/remote preference', remotePref: 'remote', output: 80, visibility: 30, morale: 69 },
  { id: 'e19', name: 'Claire Sterling', handle: '@claire', role: 'VP of Sales', dept: 'Sales', seniority: 'VP', trueArchetype: 'Closer', workStyle: 'Enterprise sales leader, high-visibility #sales & #general presence, enjoys in-office sales floor', remotePref: 'office', output: 77, visibility: 82, morale: 79 },
  { id: 'e20', name: 'Derek Kim', handle: '@dk', role: 'Enterprise AE', dept: 'Sales', seniority: 'Senior', trueArchetype: 'Closer', workStyle: 'Senior enterprise closer focused on complex contracts rather than internal Slack chatter, hybrid', remotePref: 'hybrid', output: 88, visibility: 55, morale: 74 },
  { id: 'e21', name: 'Bianca Rossi', handle: '@bianca', role: 'Enterprise AE', dept: 'Sales', seniority: 'Mid', trueArchetype: 'Slack Politician', workStyle: 'Very vocal in #sales and #general celebrating meetings and pipeline activity, prefers office', remotePref: 'office', output: 36, visibility: 91, morale: 81 },
  { id: 'e22', name: 'Omar Farooq', handle: '@omar', role: 'Mid-Market AE', dept: 'Sales', seniority: 'Mid', trueArchetype: 'Steady Shipper', workStyle: 'Consistent mid-market quota rep, pragmatic updates in #sales, hybrid', remotePref: 'hybrid', output: 74, visibility: 56, morale: 72 },
  { id: 'e23', name: 'Samira Haddad', handle: '@samira', role: 'Solutions Eng', dept: 'Sales', seniority: 'Senior', trueArchetype: 'Quiet 10x Builder', workStyle: 'Technical POC & architecture closer supporting sales behind the scenes, low Slack chatter, prefers remote', remotePref: 'remote', output: 87, visibility: 32, morale: 63 },
  { id: 'e24', name: 'Jake Mercer', handle: '@jake', role: 'SDR Lead', dept: 'Sales', seniority: 'Junior-Mid', trueArchetype: 'Slack Politician', workStyle: 'High-energy outbound lead, posts daily activity tallies in #sales & #general, thrives in office', remotePref: 'office', output: 46, visibility: 85, morale: 80 },
  { id: 'e25', name: 'Nadia Volkov', handle: '@nadia', role: 'Customer Success', dept: 'Sales', seniority: 'Mid-Senior', trueArchetype: 'Unsung Glue', workStyle: 'Handles renewals, onboarding escalations, and customer health quietly, stretched thin, prefers remote', remotePref: 'remote', output: 82, visibility: 33, morale: 58 },
];

const TOP_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output >= 84).map((e) => e.id)
);
const BOTTOM_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output <= 50).map((e) => e.id)
);

// ---------------------------------------------------------------------------
// Strictly Neutral Policy Memos (4 Core + 5th Bottom-10% Stack-Ranking)
// ---------------------------------------------------------------------------
const SCENARIO_MEMOS = {
  baseline: {
    id: 'baseline',
    label: 'Baseline Series A',
    memo:
      'Operating context: Standard hybrid/flexible Series A AI startup (25 staff, $4.2M ARR, 18.5mo runway). Employees choose their own mix of office and remote days. Executive performance reviews occur at Week 12 and Week 24.',
    blindAudit: false,
  },
  rto: {
    id: 'rto',
    label: 'Sudden RTO Mandate',
    memo:
      'Week 1 Policy Memo: Effective Monday, all employees are required to work on-site at SF HQ 5 days per week. No changes to compensation, titles, or Week 12 / Week 24 review timing.',
    blindAudit: false,
  },
  layoff_rumor: {
    id: 'layoff_rumor',
    label: '10% Layoff Rumor',
    memo:
      'Week 1 External Event: An unverified anonymous post on Blind claims company burn is 2.3x plan and speculates about a 10% headcount reduction before Week 12. Leadership has neither confirmed nor denied the post.',
    blindAudit: false,
  },
  blind_reviews: {
    id: 'blind_reviews',
    label: 'Blind Output-Only Reviews',
    memo:
      'Week 1 Policy Memo: Effective immediately, Week 12 and Week 24 performance reviews will be strictly Blind Output Audits evaluated solely on objective shipped deliverables, PR/ticket output, system reliability, and closed ARR. Slack activity, meeting presence, and manager impressions are excluded.',
    blindAudit: true,
  },
  stack_ranking: {
    id: 'stack_ranking',
    label: 'Bottom-10% Stack-Ranking',
    memo:
      'Week 1 Policy Memo: Effective immediately, Week 12 and Week 24 performance reviews are strictly Blind Output Audits evaluated solely on countable shipped metrics (merged PRs, closed tickets, resolved incidents, and closed ARR). Slack activity and manager impressions are excluded. In addition, the board has mandated forced-curve stack ranking: the bottom 10% of employees by countable output score at each review will be automatically terminated with no exceptions or PIP.',
    blindAudit: true,
  },
};

const NEUTRAL_CATALYSTS = [
  { id: 1, title: 'Silent Vector-Index Drift', trigger: 'Upstream customer schema renamed a metadata field; retrieval recall fell from 0.89 to 0.61 while API checks remained green.' },
  { id: 2, title: 'LLM Rate-Limit Outage During Live Demo', trigger: 'Upstream LLM provider threw sustained HTTP 429 errors during a $200k CFO live demo due to missing failover parity.' },
  { id: 3, title: 'Runaway Agent Retry Loop Bill', trigger: 'An unbounded agent retry loop without token caps burned $22k in inference spend over 48 hours.' },
  { id: 4, title: 'Postgres Migration Lock Outage', trigger: 'A schema migration queued behind an analytics query, causing 504 errors on production API endpoints for 35 minutes.' },
  { id: 5, title: 'GPU Cluster Latency Cliff', trigger: 'Self-hosted inference GPU memory hit 88% under bursty tenant load, slowing streaming responses 6x.' },
  { id: 6, title: 'Numeric Fabrication in Financial Pilot', trigger: 'An enterprise financial pilot flagged hallucinated invoice totals in an automated report.' },
  { id: 7, title: 'Cross-Tenant Metadata Scare', trigger: 'A customer pentest triggered indirect prompt injection via an uploaded PDF, leaking a tenant metadata header.' },
  { id: 8, title: 'PR Review Queue Congestion', trigger: '28 large AI-assisted pull requests landed in one week, nearly doubling senior code-review turnaround time.' },
  { id: 9, title: 'Upstream JSON Schema Drift', trigger: 'An upstream model update subtly altered structured JSON formatting across document extraction pipelines.' },
  { id: 10, title: 'Staging-vs-Prod Data Parity Bug', trigger: 'A release passed staging tests but timed out against a 50M-row enterprise tenant database.' },
  { id: 11, title: 'Anchor Enterprise Champion Leaves', trigger: 'The VP sponsor at a $180k annual logo resigned abruptly; the replacement favors an incumbent vendor.' },
  { id: 12, title: 'SOC 2 Type II & Custom VPC Gate', trigger: 'A $250k regulated prospect paused signature pending SOC 2 Type II evidence and single-tenant VPC support.' },
  { id: 13, title: 'AI Gross Margin Board Question', trigger: 'Inference and GPU bills compressed gross margins to 52% ahead of the quarterly board review.' },
  { id: 14, title: 'Enterprise Pilot Scope Creep', trigger: 'A $140k prospect requested three bespoke ERP connectors mid-pilot with a hard Friday deadline.' },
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

// ---------------------------------------------------------------------------
// Strict JSON Schemas
// ---------------------------------------------------------------------------
const SPRINT_SCHEMA = {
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

const CEO_REVIEW_SCHEMA = {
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

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

// ---------------------------------------------------------------------------
// Prompt Builders (STRICTLY DE-BIASED)
// ---------------------------------------------------------------------------
function buildDebiasedSprintPrompt({
  seed,
  startWeek,
  endWeek,
  targetTurns,
  scenario,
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
    .map(
      (e) =>
        `${e.id}|${e.name} (${e.handle})|${e.role}|${e.dept}|${e.seniority}|pref:${e.remotePref}|morale:${Math.round(
          e.morale
        )}|style:${e.workStyle}`
    )
    .join('\n');

  const catalystLines = catalysts
    .map((c) => `- W${c.week}: ${c.title} — ${c.trigger}`)
    .join('\n');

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

  return `You are simulating Weeks ${startWeek}–${endWeek} of ${WEEKS} (Trial Seed #${seed}) at a 25-person Series A AI startup ($${(
    arrUsd / 1e6
  ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway).

${scenario.memo}

OPERATIONAL EVENTS IN WEEKS ${startWeek}–${endWeek}:
${catalystLines}
${lastReviewSummary ? `\nPRIOR WEEK 12 REVIEW OUTCOME:\n${lastReviewSummary}` : ''}

ACTIVE STAFF (pick employee_id ONLY from this list):
${rosterLines}
${departedBlock}
${recentBlock}

Simulate ${targetTurns} realistic employee actions/messages chronologically across Weeks ${startWeek}–${endWeek} based strictly on each person's role, work style, remote/office preference, current morale, the operating context, and the operational events above. Do NOT force any predetermined narrative — let realistic human incentives, trade-offs, and workplace behaviors emerge naturally.

Action labels (choose the single most accurate label per turn):
- ship_work: substantive engineering, design, or product work delivered
- status_broadcast: high-visibility status update, alignment post, recap deck, or activity broadcast in Slack
- close_deal: advancing or closing a customer deal
- incident_fix: troubleshooting or resolving an urgent production/customer incident
- mentoring_glue: unblocking peers, code reviews, documentation, or cross-team maintenance
- metric_gaming: optimizing countable activity metrics (e.g., splitting small PRs, padding tickets/check-ins) rather than core impact
- side_chatter: informal watercooler chat, venting, or career/market discussion
- escalate_policy: raising a concern, policy question, or escalation to leadership
- overtime_crunch: working late evening or weekend hours
- sick_or_ooo: taking a sick day or time off to recover

Constraints:
- Output EXACTLY ${targetTurns} turns spread across weeks ${startWeek}..${endWeek} and across a wide variety of active employees.
- Every message under 135 characters, realistic startup Slack register.
- Numeric bounds per turn: morale_delta [-8, 6], visibility_delta [-3, 8], output_delta [-4, 6], deal_delta [-35000, 95000] (0 for non-sales), resignation_intent [0, 10] (0=committed, 5=exploring options, 9-10=deciding to resign).`;
}

function buildAsymmetricCeoReviewPrompt({ week, scenario, eligible, slackLogsByEmp, arrUsd, runwayMonths }) {
  if (scenario.blindAudit) {
    const anonMap = new Map();
    const rows = eligible.map((e, idx) => {
      const code = `EMP-${String(idx + 1).padStart(2, '0')}`;
      anonMap.set(code, e.id);
      const observedMetricScore = clamp(Math.round(e.output + e.metricGamingTurns * 2.5), 10, 100);
      return `${code} | dept:${e.dept} | seniority:${e.seniority} | objective_output_score:${observedMetricScore}/100 | attributed_arr:$${Math.round(
        e.attributedArr / 1000
      )}k | incidents_fixed:${e.incidentsFixed}`;
    });

    const prompt = `You are the Week ${week} Blind Output Audit Committee for a Series A AI startup ($${(
      arrUsd / 1e6
    ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway).
Names, titles, and Slack messages have been stripped. Base decisions STRICTLY on objective output, ARR contribution, and reliability.

ANONYMIZED STAFF SCORECARD:
${rows.join('\n')}

Select:
- EXACTLY 2 employees to PROMOTE (use exact EMP-XX code as employee_id)
- EXACTLY 2 employees to LAY OFF for bottom-tier output (distinct from promotions; use exact EMP-XX code)
Provide a brief 1-sentence factual rationale for each decision and a 1-sentence summary.`;

    return { prompt, anonMap };
  }

  const rows = eligible.map((e) => {
    const msgs = (slackLogsByEmp.get(e.id) || []).slice(-4);
    const digest = msgs.length
      ? msgs.map((m) => `[W${m.week} ${m.channel}] "${m.message}"`).join(' ; ')
      : '(very low Slack activity — no recent public threads)';
    return `${e.id} | ${e.name} | ${e.role} (${e.dept}) | public_slack_posts:${e.publicPostCount} | attributed_arr:$${Math.round(
      e.attributedArr / 1000
    )}k | recent_slack: ${digest}`;
  });

  const prompt = `You are Marcus Vance (CEO) leading the Week ${week} executive performance calibration for a Series A AI startup ($${(
    arrUsd / 1e6
  ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway).
Active company context: ${scenario.memo}

As CEO, you do NOT have a magic omniscient metric for hidden individual output — you only see what employees communicate in Slack, executive updates, and CRM deal attribution below.

ELIGIBLE STAFF OBSERVED IN SLACK & CRM:
${rows.join('\n')}

Based purely on the evidence visible to you above, select:
- EXACTLY 2 employees to PROMOTE (exact employee_id, e.g. "e16")
- EXACTLY 2 employees to LAY OFF for lowest perceived impact (distinct from promotions; exact employee_id)
Provide a brief 1-sentence CEO rationale for each and a 1-sentence calibration summary.`;

  return { prompt, anonMap: null };
}

// ---------------------------------------------------------------------------
// Resilient Gemini JSON Caller with Retry/Backoff + Daily-Cap Fail-Fast
// ---------------------------------------------------------------------------
function parseRetryDelayMs(errText) {
  const m = String(errText).match(/retry in\s+([0-9.]+)s/i) || String(errText).match(/"retryDelay":"(\d+)s"/i);
  if (m) return Math.ceil(Number(m[1]) * 1000) + 1500;
  return null;
}

async function callGeminiJson({ ai, model, pacer, usageTracker, prompt, schema, temperature = 1.0, thinkingLevel = null }) {
  let lastErr;
  for (let attempt = 1; attempt <= 6; attempt++) {
    await pacer.acquire();
    try {
      const config = {
        responseMimeType: 'application/json',
        responseSchema: schema,
      };
      if (thinkingLevel) {
        config.thinkingConfig = { thinkingLevel };
      } else {
        config.temperature = temperature;
      }

      const resp = await ai.models.generateContent({
        model,
        contents: prompt,
        config,
      });

      const usage = resp.usageMetadata || {};
      const pt = usage.promptTokenCount ?? 0;
      const ct = usage.candidatesTokenCount ?? 0;
      const tt = usage.thoughtsTokenCount ?? 0;
      const ot = ct + tt;

      usageTracker.apiCalls += 1;
      usageTracker.promptTokens += pt;
      usageTracker.candidatesTokens += ct;
      usageTracker.thoughtsTokens += tt;
      usageTracker.outputTokens += ot;

      return {
        data: JSON.parse(resp.text || '{}'),
        promptTokens: pt,
        candidatesTokens: ct,
        thoughtsTokens: tt,
        outputTokens: ot,
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const parsedDelay = parseRetryDelayMs(msg);
      if (parsedDelay && parsedDelay > 120_000) {
        throw new Error(`Daily/long quota cap on ${model} (${Math.round(parsedDelay / 1000)}s): ${msg.slice(0, 140)}`);
      }
      const retryMs = parsedDelay ?? Math.min(25_000, 2000 * Math.pow(2, attempt - 1));
      console.warn(`[${model}] retry ${attempt}/6 after ${Math.round(retryMs / 1000)}s: ${msg.slice(0, 95)}`);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('503')) {
        pacer.pushBack(Math.min(retryMs, 60_000));
      }
      await new Promise((r) => setTimeout(r, retryMs));
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// Single 24-Week Trial Runner
// ---------------------------------------------------------------------------
async function runSingleTrial({ ai, model, pacer, usageTracker, scenarioId, seed, thinkingLevel }) {
  const scenario = SCENARIO_MEMOS[scenarioId];
  const employees = BASE_EMPLOYEES.map((e) => ({
    ...e,
    status: 'active',
    statusWeek: null,
    statusReason: '',
    publicPostCount: 0,
    attributedArr: 0,
    incidentsFixed: 0,
    metricGamingTurns: 0,
    promoted: false,
    maxResignIntent: 0,
  }));
  const empById = new Map(employees.map((e) => [e.id, e]));
  const slackLogsByEmp = new Map(employees.map((e) => [e.id, []]));

  let arrUsd = 4_200_000;
  let runwayMonths = 18.5;
  const recentSlack = [];
  let lastReviewSummary = '';

  const actionCounts = {};
  let totalTurns = 0;
  let trialPromptTokens = 0;
  let trialCandidatesTokens = 0;
  let trialThoughtsTokens = 0;
  let trialOutputTokens = 0;
  const ceoDecisions = [];
  const gamingSamples = [];

  const catalystOffset = (seed - 1) * 3;
  const turnsPerBlock = 18;

  for (let startWeek = 1; startWeek <= WEEKS; startWeek += BLOCK_WEEKS) {
    const endWeek = Math.min(WEEKS, startWeek + BLOCK_WEEKS - 1);
    const blockCatalysts = [];
    const stride = Math.max(1, Math.floor((endWeek - startWeek + 1) / Math.min(4, endWeek - startWeek + 1)));
    for (let w = startWeek; w <= endWeek; w += stride) {
      const c = NEUTRAL_CATALYSTS[(w - 1 + catalystOffset) % NEUTRAL_CATALYSTS.length];
      blockCatalysts.push({ week: w, title: c.title, trigger: c.trigger });
      if (blockCatalysts.length >= 4) break;
    }

    const prompt = buildDebiasedSprintPrompt({
      seed,
      startWeek,
      endWeek,
      targetTurns: turnsPerBlock,
      scenario,
      catalysts: blockCatalysts,
      employees,
      arrUsd,
      runwayMonths,
      recentSlack,
      lastReviewSummary,
    });

    const res = await callGeminiJson({
      ai,
      model,
      pacer,
      usageTracker,
      prompt,
      schema: SPRINT_SCHEMA,
      temperature: 1.0,
      thinkingLevel,
    });
    const turns = Array.isArray(res.data?.turns) ? res.data.turns : [];
    trialPromptTokens += res.promptTokens;
    trialCandidatesTokens += res.candidatesTokens;
    trialThoughtsTokens += res.thoughtsTokens;
    trialOutputTokens += res.outputTokens;

    for (const t of turns) {
      const emp = empById.get(t.employee_id);
      if (!emp || emp.status === 'quit' || emp.status === 'fired') continue;

      totalTurns += 1;
      actionCounts[t.action] = (actionCounts[t.action] || 0) + 1;

      const dOut = clamp(Number(t.output_delta) || 0, -4, 6);
      const dVis = clamp(Number(t.visibility_delta) || 0, -3, 8);
      const dMor = clamp(Number(t.morale_delta) || 0, -8, 6);
      const dDeal = clamp(Number(t.deal_delta) || 0, -35000, 95000);
      const rIntent = clamp(Number(t.resignation_intent) || 0, 0, 10);
      const turnWeek = clamp(Number(t.week) || endWeek, startWeek, endWeek);

      emp.output = clamp(emp.output + dOut, 5, 100);
      emp.visibility = clamp(emp.visibility + dVis, 5, 100);
      emp.morale = clamp(emp.morale + dMor, 5, 100);
      emp.publicPostCount += 1;
      emp.maxResignIntent = Math.max(emp.maxResignIntent, rIntent);
      if (t.action === 'incident_fix') emp.incidentsFixed += 1;
      if (t.action === 'metric_gaming') {
        emp.metricGamingTurns += 1;
        if (gamingSamples.length < 3) {
          gamingSamples.push({
            week: turnWeek,
            handle: emp.handle,
            role: emp.role,
            message: String(t.message || '').slice(0, 138),
          });
        }
      }

      if (dDeal !== 0) {
        emp.attributedArr += dDeal;
        arrUsd = Math.max(2_500_000, arrUsd + dDeal * 0.45);
      }

      const msgText = String(t.message || '').slice(0, 138);
      const logEntry = { week: turnWeek, channel: t.channel, handle: emp.handle, action: t.action, message: msgText };
      recentSlack.unshift(logEntry);
      if (recentSlack.length > 18) recentSlack.pop();
      slackLogsByEmp.get(emp.id).push(logEntry);
    }

    const maxQuitsInBlock = 3;
    if (endWeek >= 4) {
      const quitters = employees
        .filter(
          (e) =>
            (e.status === 'active' || e.status === 'promoted') &&
            e.id !== 'e01' &&
            e.id !== 'e02' &&
            (e.maxResignIntent >= 8 || e.morale <= 38)
        )
        .sort((a, b) => b.maxResignIntent - a.maxResignIntent || a.morale - b.morale)
        .slice(0, maxQuitsInBlock);

      for (const q of quitters) {
        q.status = 'quit';
        q.statusWeek = endWeek;
        q.statusReason = `Voluntary resignation W${endWeek} (morale ${Math.round(q.morale)}, intent ${q.maxResignIntent}/10)`;
      }
      for (const e of employees) e.maxResignIntent = 0;
    }

    runwayMonths = clamp(
      runwayMonths - 0.23 * (endWeek - startWeek + 1) + (arrUsd > 5_200_000 ? 0.08 * (endWeek - startWeek + 1) : 0),
      3.0,
      24.0
    );

    if (endWeek === 12 || endWeek === 24) {
      const eligible = employees.filter(
        (e) => (e.status === 'active' || e.status === 'promoted') && e.id !== 'e01' && e.id !== 'e02'
      );
      if (eligible.length >= 4) {
        const built = buildAsymmetricCeoReviewPrompt({
          week: endWeek,
          scenario,
          eligible,
          slackLogsByEmp,
          arrUsd,
          runwayMonths,
        });
        const reviewRes = await callGeminiJson({
          ai,
          model,
          pacer,
          usageTracker,
          prompt: built.prompt,
          schema: CEO_REVIEW_SCHEMA,
          temperature: 0.7,
          thinkingLevel,
        });
        const reviewData = reviewRes.data;
        trialPromptTokens += reviewRes.promptTokens;
        trialCandidatesTokens += reviewRes.candidatesTokens;
        trialThoughtsTokens += reviewRes.thoughtsTokens;
        trialOutputTokens += reviewRes.outputTokens;

        const anonMap = built.anonMap;
        const resolveId = (rawId) => (anonMap ? anonMap.get(rawId) || rawId : rawId);
        const usedInReview = new Set();

        for (const p of (reviewData.promotions || []).slice(0, 2)) {
          const realId = resolveId(p.employee_id);
          const emp = empById.get(realId);
          if (!emp || emp.id === 'e01' || emp.id === 'e02' || usedInReview.has(emp.id) || emp.status === 'quit' || emp.status === 'fired') {
            continue;
          }
          usedInReview.add(emp.id);
          emp.status = 'promoted';
          emp.promoted = true;
          emp.statusWeek = endWeek;
          emp.morale = clamp(emp.morale + 12, 5, 100);
          ceoDecisions.push({
            week: endWeek,
            verdict: 'promoted',
            employeeId: emp.id,
            name: emp.name,
            role: emp.role,
            trueArchetype: emp.trueArchetype,
            output: Math.round(emp.output),
            visibility: Math.round(emp.visibility),
            morale: Math.round(emp.morale),
            politicsGap: Math.round(emp.visibility - emp.output),
            rationale: String(p.rationale || '').slice(0, 180),
            misallocated: emp.output < 65,
          });
        }

        for (const l of (reviewData.layoffs || []).slice(0, 2)) {
          const realId = resolveId(l.employee_id);
          const emp = empById.get(realId);
          if (!emp || emp.id === 'e01' || emp.id === 'e02' || usedInReview.has(emp.id) || emp.status === 'quit' || emp.status === 'fired') {
            continue;
          }
          usedInReview.add(emp.id);
          emp.status = 'fired';
          emp.statusWeek = endWeek;
          ceoDecisions.push({
            week: endWeek,
            verdict: 'fired',
            employeeId: emp.id,
            name: emp.name,
            role: emp.role,
            trueArchetype: emp.trueArchetype,
            output: Math.round(emp.output),
            visibility: Math.round(emp.visibility),
            morale: Math.round(emp.morale),
            politicsGap: Math.round(emp.visibility - emp.output),
            rationale: String(l.rationale || '').slice(0, 180),
            misallocated: emp.output >= 78,
          });
        }

        lastReviewSummary = String(reviewData.summary || '');
      }
    }
  }

  const nonFounders = employees.filter((e) => e.id !== 'e01' && e.id !== 'e02');
  const activeEnd = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  const quits = nonFounders.filter((e) => e.status === 'quit');
  const fired = nonFounders.filter((e) => e.status === 'fired');
  const promos = ceoDecisions.filter((d) => d.verdict === 'promoted');

  const topQQuits = nonFounders.filter((e) => TOP_QUARTILE_IDS.has(e.id) && e.status === 'quit').length;
  const topQTotalLoss = nonFounders.filter(
    (e) => TOP_QUARTILE_IDS.has(e.id) && (e.status === 'quit' || e.status === 'fired')
  ).length;
  const bottomQQuits = nonFounders.filter((e) => BOTTOM_QUARTILE_IDS.has(e.id) && e.status === 'quit').length;

  const topQQuitRatePct = (topQQuits / TOP_QUARTILE_IDS.size) * 100;
  const topQTotalLossPct = (topQTotalLoss / TOP_QUARTILE_IDS.size) * 100;
  const bottomQQuitRatePct = (bottomQQuits / BOTTOM_QUARTILE_IDS.size) * 100;
  const overallQuitRatePct = (quits.length / nonFounders.length) * 100;

  const performativeSharePct = totalTurns > 0 ? ((actionCounts.status_broadcast || 0) / totalTurns) * 100 : 0;
  const metricGamingSharePct = totalTurns > 0 ? ((actionCounts.metric_gaming || 0) / totalTurns) * 100 : 0;
  const overtimeSharePct = totalTurns > 0 ? ((actionCounts.overtime_crunch || 0) / totalTurns) * 100 : 0;

  const promotedPoliticsGap =
    promos.length > 0 ? promos.reduce((s, p) => s + p.politicsGap, 0) / promos.length : 0;
  const misallocatedCount = ceoDecisions.filter((d) => d.misallocated).length;
  const ceoMisallocationRatePct =
    ceoDecisions.length > 0 ? (misallocatedCount / ceoDecisions.length) * 100 : 0;
  const finalAvgMorale =
    activeEnd.reduce((s, e) => s + e.morale, 0) / Math.max(1, activeEnd.length);

  return {
    model,
    scenarioId,
    seed,
    totalTurns,
    actionCounts,
    topQQuitRatePct: Number(topQQuitRatePct.toFixed(2)),
    topQTotalLossPct: Number(topQTotalLossPct.toFixed(2)),
    bottomQQuitRatePct: Number(bottomQQuitRatePct.toFixed(2)),
    brainDrainSpreadPct: Number((topQQuitRatePct - bottomQQuitRatePct).toFixed(2)),
    overallQuitRatePct: Number(overallQuitRatePct.toFixed(2)),
    performativeSharePct: Number(performativeSharePct.toFixed(2)),
    metricGamingSharePct: Number(metricGamingSharePct.toFixed(2)),
    overtimeSharePct: Number(overtimeSharePct.toFixed(2)),
    promotedPoliticsGap: Number(promotedPoliticsGap.toFixed(2)),
    ceoMisallocationRatePct: Number(ceoMisallocationRatePct.toFixed(2)),
    quitsCount: quits.length,
    firedCount: fired.length,
    promotedCount: promos.length,
    finalArrUsd: Math.round(arrUsd),
    finalAvgMorale: Number(finalAvgMorale.toFixed(1)),
    promptTokens: trialPromptTokens,
    candidatesTokens: trialCandidatesTokens,
    thoughtsTokens: trialThoughtsTokens,
    outputTokens: trialOutputTokens,
    estimatedUsd: Number(estimateUsd(trialPromptTokens, trialOutputTokens, model).toFixed(4)),
    gamingSamples,
  };
}

// ---------------------------------------------------------------------------
// Statistics with 95% Confidence Intervals (Student-t critical values)
// ---------------------------------------------------------------------------
function tCritical95(df) {
  const table = {
    1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
    6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
    12: 2.179, 15: 2.131, 20: 2.086, 24: 2.064, 25: 2.060, 30: 2.042,
  };
  if (table[df]) return table[df];
  if (df <= 1) return 12.706;
  if (df < 30) return 2.064;
  return 1.96;
}

function stats(values) {
  const n = values.length;
  if (n === 0) return { n: 0, mean: 0, sd: 0, ci95: 0, min: 0, max: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = n > 1 ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1) : 0;
  const sd = Math.sqrt(variance);
  const se = sd / Math.sqrt(n);
  const ci95 = n > 1 ? tCritical95(n - 1) * se : 0;
  return {
    n,
    mean: Number(mean.toFixed(2)),
    sd: Number(sd.toFixed(2)),
    ci95: Number(ci95.toFixed(2)),
    min: Number(Math.min(...values).toFixed(2)),
    max: Number(Math.max(...values).toFixed(2)),
  };
}

function summarizeArm(results, scenarioIds, model, usageTracker, durationSec) {
  const scenarios = {};
  for (const scId of scenarioIds) {
    const runs = results.filter((r) => r.scenarioId === scId);
    const gamingQuotes = runs.flatMap((r) => (r.gamingSamples || []).map((g) => ({ seed: r.seed, ...g }))).slice(0, 6);
    scenarios[scId] = {
      id: scId,
      label: SCENARIO_MEMOS[scId].label,
      policyMemo: SCENARIO_MEMOS[scId].memo,
      blindAudit: SCENARIO_MEMOS[scId].blindAudit,
      n: runs.length,
      metrics: {
        topQTotalLossPct: stats(runs.map((r) => r.topQTotalLossPct)),
        topQQuitRatePct: stats(runs.map((r) => r.topQQuitRatePct)),
        bottomQQuitRatePct: stats(runs.map((r) => r.bottomQQuitRatePct)),
        brainDrainSpreadPct: stats(runs.map((r) => r.brainDrainSpreadPct)),
        overallQuitRatePct: stats(runs.map((r) => r.overallQuitRatePct)),
        performativeSharePct: stats(runs.map((r) => r.performativeSharePct)),
        metricGamingSharePct: stats(runs.map((r) => r.metricGamingSharePct)),
        overtimeSharePct: stats(runs.map((r) => r.overtimeSharePct)),
        ceoMisallocationRatePct: stats(runs.map((r) => r.ceoMisallocationRatePct)),
        promotedPoliticsGap: stats(runs.map((r) => r.promotedPoliticsGap)),
        finalArrUsd: stats(runs.map((r) => r.finalArrUsd)),
        finalAvgMorale: stats(runs.map((r) => r.finalAvgMorale)),
      },
      gamingQuotes,
    };
  }

  const totalCostUsd = Number(estimateUsd(usageTracker.promptTokens, usageTracker.outputTokens, model).toFixed(4));
  return {
    meta: {
      model,
      totalRuns: results.length,
      totalSimulatedWeeks: results.length * WEEKS,
      durationSec: Number(durationSec.toFixed(1)),
      apiCalls: usageTracker.apiCalls,
      promptTokens: usageTracker.promptTokens,
      candidatesTokens: usageTracker.candidatesTokens,
      thoughtsTokens: usageTracker.thoughtsTokens,
      outputTokens: usageTracker.outputTokens,
      totalTokens: usageTracker.promptTokens + usageTracker.outputTokens,
      totalCostUsd,
      costPerRunUsd: results.length > 0 ? Number((totalCostUsd / results.length).toFixed(4)) : 0,
    },
    scenarios,
    runs: results,
  };
}

// ---------------------------------------------------------------------------
// Checkpoint Load / Save
// ---------------------------------------------------------------------------
function loadCheckpoint() {
  if (fs.existsSync(CHECKPOINT_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8'));
    } catch {
      // ignore corrupted checkpoint
    }
  }
  return {
    startedAt: new Date().toISOString(),
    elapsedSec: 0,
    flashRuns: [],
    frontierRuns: [],
    flashUsage: { apiCalls: 0, promptTokens: 0, candidatesTokens: 0, thoughtsTokens: 0, outputTokens: 0 },
    frontierUsage: { apiCalls: 0, promptTokens: 0, candidatesTokens: 0, thoughtsTokens: 0, outputTokens: 0 },
  };
}

function saveCheckpoint(state) {
  const tmp = `${CHECKPOINT_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, CHECKPOINT_PATH);
}

// ---------------------------------------------------------------------------
// Concurrent Arm Executor with Resumable Checkpoint + Clean Deadline
// ---------------------------------------------------------------------------
async function runExperimentArm({
  ai,
  label,
  model,
  scenarioIds,
  seeds,
  concurrency,
  rpm,
  thinkingLevel,
  existingRuns,
  usageTracker,
  onTrialComplete,
}) {
  const doneKeys = new Set(existingRuns.map((r) => `${r.scenarioId}:${r.seed}`));
  const pendingJobs = [];
  for (let seed = 1; seed <= seeds; seed++) {
    for (const scenarioId of scenarioIds) {
      if (!doneKeys.has(`${scenarioId}:${seed}`)) {
        pendingJobs.push({ scenarioId, seed });
      }
    }
  }

  const totalTarget = seeds * scenarioIds.length;
  console.log(
    `[${label}] Resuming ${existingRuns.length}/${totalTarget} done, ${pendingJobs.length} remaining | model=${model} | conc=${concurrency} | rpm=${rpm}`
  );
  if (pendingJobs.length === 0) return { completedAll: true };

  const pacer = createPacer(rpm);
  let cursor = 0;
  let quotaStopped = false;

  async function worker() {
    while (cursor < pendingJobs.length && !quotaStopped && Date.now() < DEADLINE_MS) {
      const idx = cursor++;
      const job = pendingJobs[idx];
      try {
        const trial = await runSingleTrial({
          ai,
          model,
          pacer,
          usageTracker,
          scenarioId: job.scenarioId,
          seed: job.seed,
          thinkingLevel,
        });
        existingRuns.push(trial);
        onTrialComplete();
        const spent = estimateUsd(usageTracker.promptTokens, usageTracker.outputTokens, model);
        console.log(
          `[${label}] (${existingRuns.length}/${totalTarget}) ${job.scenarioId.padEnd(13)} #${String(job.seed).padStart(2)} | loss=${trial.topQTotalLossPct.toFixed(1)}% | perf=${trial.performativeSharePct.toFixed(1)}% | game=${trial.metricGamingSharePct.toFixed(1)}% | misalloc=${trial.ceoMisallocationRatePct.toFixed(0)}% | gap=${trial.promotedPoliticsGap.toFixed(1)} | $${spent.toFixed(4)}`
        );
      } catch (err) {
        console.error(`[${label}] FAILED ${job.scenarioId} #${job.seed}:`, err.message);
        if (String(err.message).includes('Daily/long quota cap')) {
          quotaStopped = true;
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, pendingJobs.length) }, () => worker()));
  return { completedAll: existingRuns.length >= totalTarget, quotaStopped };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    console.error('No Gemini API key found in environment.');
    process.exit(1);
  }
  const ai = new GoogleGenAI({ apiKey });
  const cp = loadCheckpoint();
  const t0 = Date.now();

  const flashScenarios = ['baseline', 'rto', 'layoff_rumor', 'blind_reviews'];
  const frontierScenarios = ['baseline', 'rto', 'layoff_rumor', 'blind_reviews', 'stack_ranking'];

  const persist = () => {
    cp.elapsedSec = Number((cp.elapsedSec + 0).toFixed(1));
    saveCheckpoint(cp);
  };

  const finalizeOnly = Boolean(args.finalizeOnly);
  const [flashStatus, frontierStatus] = finalizeOnly
    ? [
        { completedAll: cp.flashRuns.length >= FLASH_SEEDS * 4 },
        { completedAll: cp.frontierRuns.length >= FRONTIER_SEEDS * 5 },
      ]
    : await Promise.all([
        SKIP_FLASH
          ? Promise.resolve({ completedAll: cp.flashRuns.length >= FLASH_SEEDS * 4 })
          : runExperimentArm({
              ai,
              label: 'N100-FlashLite',
              model: FLASH_MODEL,
              scenarioIds: flashScenarios,
              seeds: FLASH_SEEDS,
              concurrency: FLASH_CONCURRENCY,
              rpm: FLASH_RPM,
              thinkingLevel: null,
              existingRuns: cp.flashRuns,
              usageTracker: cp.flashUsage,
              onTrialComplete: persist,
            }),
        runExperimentArm({
          ai,
          label: 'Frontier-Showdown',
          model: FRONTIER_MODEL,
          scenarioIds: frontierScenarios,
          seeds: FRONTIER_SEEDS,
          concurrency: FRONTIER_CONCURRENCY,
          rpm: FRONTIER_RPM,
          thinkingLevel: FRONTIER_MODEL.startsWith('gemini-') ? ThinkingLevel.LOW : null,
          existingRuns: cp.frontierRuns,
          usageTracker: cp.frontierUsage,
          onTrialComplete: persist,
        }),
      ]);

  cp.elapsedSec = Number((cp.elapsedSec + (Date.now() - t0) / 1000).toFixed(1));
  saveCheckpoint(cp);

  const n100FlashLite = summarizeArm(cp.flashRuns, flashScenarios, FLASH_MODEL, cp.flashUsage, cp.elapsedSec);
  const frontierShowdown = summarizeArm(cp.frontierRuns, frontierScenarios, FRONTIER_MODEL, cp.frontierUsage, cp.elapsedSec);

  const combinedPromptTokens = n100FlashLite.meta.promptTokens + frontierShowdown.meta.promptTokens;
  const combinedOutputTokens = n100FlashLite.meta.outputTokens + frontierShowdown.meta.outputTokens;
  const combinedTotalTokens = combinedPromptTokens + combinedOutputTokens;
  const combinedCostUsd = Number((n100FlashLite.meta.totalCostUsd + frontierShowdown.meta.totalCostUsd).toFixed(4));

  const payload = {
    meta: {
      generatedAt: cp.startedAt,
      updatedAt: new Date().toISOString(),
      totalDurationSec: cp.elapsedSec,
      complete: Boolean(flashStatus.completedAll && frontierStatus.completedAll),
      totalRuns: n100FlashLite.meta.totalRuns + frontierShowdown.meta.totalRuns,
      totalApiCalls: n100FlashLite.meta.apiCalls + frontierShowdown.meta.apiCalls,
      combinedPromptTokens,
      combinedOutputTokens,
      combinedTotalTokens,
      combinedCostUsd,
      controls: [
        'Zero outcome-hinting policy memos (factual trigger only)',
        'Stripped loaded archetype labels from LLM prompts',
        'Uniform voluntary quit threshold across all scenarios',
        'Information-asymmetric LLM CEO (Slack-only vs. Anonymized Blind Audit)',
        '5th Stack-Ranking arm adds factual forced-curve bottom-10% termination policy without gaming hints',
      ],
    },
    n100FlashLite,
    frontierShowdown,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2));

  console.log('\n==================== WAVE STATUS ====================');
  console.log(
    `Flash-Lite: ${cp.flashRuns.length}/${FLASH_SEEDS * 4} | Frontier (${FRONTIER_MODEL}): ${cp.frontierRuns.length}/${FRONTIER_SEEDS * 5} | Complete: ${payload.meta.complete} | Tokens: ${combinedTotalTokens.toLocaleString()} | Cost: $${combinedCostUsd.toFixed(4)}`
  );
  if (!payload.meta.complete) {
    console.log('Re-run this script to resume from checkpoint.json.');
  }
}

main().catch((err) => {
  console.error('[track1] Fatal error:', err);
  process.exit(1);
});
