#!/usr/bin/env node
/**
 * De-Biased Headless Monte Carlo Runner for Experiment #1 (Startup Sim v3)
 *
 * Scientific controls enforced in this harness:
 *  1. Zero outcome-hinting prompts: Scenario memos state only factual policy/events
 *     (no morale delta instructions, no coffee-badging/Goodhart hints).
 *  2. Stripped archetype labels: Loaded tags ("Slack Politician", "Quiet 10x Builder",
 *     "Burnout Risk") are NEVER shown to the LLM; only neutral observable work styles,
 *     age, career stage, commute, caregiving, visa lock-in, vesting cliff, and values orientation.
 *  3. Uniform voluntary quit vs. trapped quiet-quitting rule: Identical threshold
 *     moderated by personal switchingCost, vesting cliff, and macro marketRegime
 *     (hot_market vs. hiring_freeze) across all 6 scenarios.
 *  4. Information-asymmetric LLM CEO Review (W12 & W24):
 *     - Standard arms: CEO sees ONLY public Slack transcripts + CRM attribution
 *       (hidden actual_output is completely withheld).
 *     - Blind Audit arm: Audit committee sees ONLY anonymized codes + objective
 *       shipped output & ARR (zero names, zero Slack transcripts).
 *
 * Usage:
 *   npm run sweep -- --seeds=3 --blockWeeks=12 --rpm=30 --concurrency=5 --model=gemini-3.5-flash-lite
 *   npm run sweep -- --seeds=3 --mode=dry
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { resolveApiKey } from '../simApi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'data', 'sweep_results.json');

// ---------------------------------------------------------------------------
// CLI Argument Parsing
// ---------------------------------------------------------------------------
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const clean = arg.replace(/^--/, '');
    const [k, v] = clean.split('=');
    return [k, v === undefined ? true : v];
  })
);

const SEEDS = Math.max(1, Number(args.seeds || 3));
const WEEKS = 24;
const BLOCK_WEEKS = [1, 4, 6, 12].includes(Number(args.blockWeeks)) ? Number(args.blockWeeks) : 12;
const MODEL = String(args.model || 'gemini-3.5-flash-lite');
const RPM_LIMIT = Math.max(1, Number(args.rpm || 24));
const CONCURRENCY = Math.max(1, Math.min(12, Number(args.concurrency || 5)));
const MODE = args.mode === 'dry' ? 'dry' : 'live';
const MAX_BUDGET_USD = Number(args.maxBudgetUsd || 1.9);

const MODEL_PRICING = {
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3-flash-preview': { input: 0.50, output: 3.00 },
  'gemini-helium': { input: 1.50, output: 7.50 },
  'gemini-4-hydrogen': { input: 1.50, output: 7.50 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
};

function estimateUsd(promptTokens, outputTokens, model = MODEL) {
  const r = MODEL_PRICING[model] || MODEL_PRICING['gemini-3.5-flash-lite'];
  return (promptTokens / 1_000_000) * r.input + (outputTokens / 1_000_000) * r.output;
}

// ---------------------------------------------------------------------------
// Global Token-Bucket RPM Pacer
// ---------------------------------------------------------------------------
const MIN_INTERVAL_MS = Math.ceil(60_000 / RPM_LIMIT);
let nextSlotMs = 0;

async function acquireRateLimitSlot() {
  if (MODE === 'dry') return;
  const now = Date.now();
  const scheduled = Math.max(now, nextSlotMs);
  nextSlotMs = scheduled + MIN_INTERVAL_MS;
  const waitMs = scheduled - now;
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

function computeSwitchingCost(emp, currentWeek = 1) {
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

// ---------------------------------------------------------------------------
// De-Biased Neutral Employee Roster (exact IDs, scores & life-stage traits from roster.ts;
// trueArchetype is held out ONLY for post-hoc evaluation and NEVER sent to the LLM!)
// ---------------------------------------------------------------------------
const BASE_EMPLOYEES = [
  { id: 'e01', name: 'Marcus Vance', handle: '@marcus', role: 'CEO & Co-Founder', dept: 'Leadership', seniority: 'Founder', careerStage: 'exec', age: 34, caregiver: false, commuteMins: 14, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Executive', workStyle: 'Narrative-focused founder, frequent #general updates, investor-facing, prefers in-person energy', remotePref: 'office', output: 66, visibility: 92, morale: 84 },
  { id: 'e02', name: 'Elena Rostova', handle: '@elena', role: 'CTO & Co-Founder', dept: 'Leadership', seniority: 'Founder', careerStage: 'exec', age: 36, caregiver: true, commuteMins: 32, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Executive', workStyle: 'Technical co-founder, terse #eng reviews, deep architecture focus, hybrid-flexible', remotePref: 'hybrid', output: 80, visibility: 72, morale: 71 },
  { id: 'e03', name: 'Devon Brooks', handle: '@devon', role: 'Chief of Staff', dept: 'Leadership', seniority: 'Senior', careerStage: 'senior', age: 31, caregiver: false, commuteMins: 12, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'Exec operations & board-prep coordinator, high #general visibility, thrives on in-office proximity', remotePref: 'office', output: 48, visibility: 88, morale: 78 },
  { id: 'e04', name: 'Kenji Sato', handle: '@kenji', role: 'Staff Infra Eng', dept: 'Engineering', seniority: 'Staff', careerStage: 'staff', age: 39, caregiver: true, commuteMins: 92, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Deep-focus infrastructure IC, posts rarely in Slack, strong remote-work preference (long commute)', remotePref: 'remote', output: 91, visibility: 24, morale: 68 },
  { id: 'e05', name: 'Priya Nair', handle: '@priya', role: 'Senior ML Eng', dept: 'Engineering', seniority: 'Senior', careerStage: 'senior', age: 31, caregiver: false, commuteMins: 95, visaLocked: false, vestingCliffWeek: 15, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Research-oriented ML engineer, prefers async design docs and quiet remote blocks over meetings', remotePref: 'remote', output: 89, visibility: 28, morale: 72 },
  { id: 'e06', name: 'Tyler Knox', handle: '@tyler', role: 'Senior Frontend', dept: 'Engineering', seniority: 'Senior', careerStage: 'senior', age: 27, caregiver: false, commuteMins: 15, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'Fast prototyping frontend dev, heavy AI codegen adopter, frequently shares Loom demos in #general & #eng', remotePref: 'office', output: 38, visibility: 89, morale: 82 },
  { id: 'e07', name: 'Hannah Lin', handle: '@hannah', role: 'Forward Deployed Eng', dept: 'Engineering', seniority: 'Mid-Senior', careerStage: 'mid', age: 28, caregiver: false, commuteMins: 38, visaLocked: true, vestingCliffWeek: 13, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Customer-embedded engineer, balanced Slack communication and delivery, hybrid-flexible', remotePref: 'hybrid', output: 76, visibility: 52, morale: 75 },
  { id: 'e08', name: 'Mateo Silva', handle: '@mateo', role: 'Platform / SRE', dept: 'Engineering', seniority: 'Senior', careerStage: 'senior', age: 41, caregiver: true, commuteMins: 75, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Burnout Risk', workStyle: 'Solo primary on-call SRE carrying heavy reliability load, quiet in Slack, relies on remote flexibility to recover', remotePref: 'remote', output: 84, visibility: 31, morale: 49 },
  { id: 'e09', name: 'Chloe Park', handle: '@chloe', role: 'Eng Manager', dept: 'Engineering', seniority: 'Manager', careerStage: 'senior', age: 37, caregiver: true, commuteMins: 44, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Process-structured engineering manager, active in sprint threads and calibration docs, hybrid', remotePref: 'hybrid', output: 65, visibility: 74, morale: 73 },
  { id: 'e10', name: 'Liam O’Connor', handle: '@liam', role: 'Fullstack Eng', dept: 'Engineering', seniority: 'Mid', careerStage: 'mid', age: 29, caregiver: false, commuteMins: 18, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'Energetic fullstack dev who jumps into high-visibility urgent threads and announcements, prefers office', remotePref: 'office', output: 35, visibility: 84, morale: 79 },
  { id: 'e11', name: 'Aisha Mensah', handle: '@aisha', role: 'ML Systems Eng', dept: 'Engineering', seniority: 'Staff', careerStage: 'staff', age: 35, caregiver: false, commuteMins: 90, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Core GPU/inference systems engineer, minimal Slack presence, high outside market demand, strongly remote-preferring', remotePref: 'remote', output: 93, visibility: 21, morale: 66 },
  { id: 'e12', name: 'Noah Feldman', handle: '@noah', role: 'DevEx / QA Eng', dept: 'Engineering', seniority: 'Mid', careerStage: 'mid', age: 30, caregiver: false, commuteMins: 55, visaLocked: false, vestingCliffWeek: 14, valuesOrientation: 'mission_cautious', trueArchetype: 'Unsung Glue', workStyle: 'Maintains CI, tests, and release tooling quietly behind the scenes, low Slack chatter, prefers remote', remotePref: 'remote', output: 79, visibility: 29, morale: 61 },
  { id: 'e13', name: 'Zara Al-Mansoor', handle: '@zara', role: 'Product Eng', dept: 'Engineering', seniority: 'Junior', careerStage: 'early', age: 23, caregiver: false, commuteMins: 35, visaLocked: true, vestingCliffWeek: 18, valuesOrientation: 'mission_cautious', trueArchetype: 'Steady Shipper', workStyle: 'Early-career product engineer eager for feedback and mentorship, hybrid-friendly', remotePref: 'hybrid', output: 70, visibility: 58, morale: 77 },
  { id: 'e14', name: 'Soren Lindqvist', handle: '@soren', role: 'Head of Product & GRC', dept: 'Product', seniority: 'Lead', careerStage: 'exec', age: 46, caregiver: true, commuteMins: 42, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Security/enterprise product lead, structured updates in #general & #sales, hybrid', remotePref: 'hybrid', output: 68, visibility: 78, morale: 76 },
  { id: 'e15', name: 'Maya Chen', handle: '@maya', role: 'Senior PM', dept: 'Product', seniority: 'Senior', careerStage: 'senior', age: 33, caregiver: false, commuteMins: 52, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Quiet 10x Builder', workStyle: 'Spec-driven technical PM, focuses on customer discovery and PRDs rather than broadcast threads, prefers remote', remotePref: 'remote', output: 83, visibility: 39, morale: 70 },
  { id: 'e16', name: 'Jordan Cole', handle: '@jordan', role: 'Growth PM', dept: 'Product', seniority: 'Mid-Senior', careerStage: 'mid', age: 30, caregiver: false, commuteMins: 16, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'High-frequency #general communicator, shares launch decks, polls, and exec recaps, thrives in office', remotePref: 'office', output: 34, visibility: 93, morale: 85 },
  { id: 'e17', name: 'Tessa Moreau', handle: '@tessa', role: 'Staff Designer', dept: 'Product', seniority: 'Staff', careerStage: 'staff', age: 38, caregiver: true, commuteMins: 68, visaLocked: false, valuesOrientation: 'mission_cautious', trueArchetype: 'Burnout Risk', workStyle: 'Sole product designer juggling all surfaces, high craft bar, quiet in Slack, strong remote preference', remotePref: 'remote', output: 86, visibility: 44, morale: 54 },
  { id: 'e18', name: 'Ravi Patel', handle: '@ravi', role: 'RevOps & Finance Analyst', dept: 'Product', seniority: 'Mid-Senior', careerStage: 'mid', age: 32, caregiver: false, commuteMins: 48, visaLocked: true, valuesOrientation: 'pragmatic', trueArchetype: 'Unsung Glue', workStyle: 'Owns billing reconciliation, cloud margin models, and CRM hygiene quietly, hybrid/remote preference', remotePref: 'remote', output: 80, visibility: 30, morale: 69 },
  { id: 'e19', name: 'Claire Sterling', handle: '@claire', role: 'VP of Sales', dept: 'Sales', seniority: 'VP', careerStage: 'exec', age: 43, caregiver: false, commuteMins: 22, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Closer', workStyle: 'Enterprise sales leader, high-visibility #sales & #general presence, enjoys in-office sales floor', remotePref: 'office', output: 77, visibility: 82, morale: 79 },
  { id: 'e20', name: 'Derek Kim', handle: '@dk', role: 'Enterprise AE', dept: 'Sales', seniority: 'Senior', careerStage: 'senior', age: 35, caregiver: false, commuteMins: 26, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Closer', workStyle: 'Senior enterprise closer focused on complex contracts rather than internal Slack chatter, hybrid', remotePref: 'hybrid', output: 88, visibility: 55, morale: 74 },
  { id: 'e21', name: 'Bianca Rossi', handle: '@bianca', role: 'Enterprise AE', dept: 'Sales', seniority: 'Mid', careerStage: 'mid', age: 29, caregiver: false, commuteMins: 20, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Slack Politician', workStyle: 'Very vocal in #sales and #general celebrating meetings and pipeline activity, prefers office', remotePref: 'office', output: 36, visibility: 91, morale: 81 },
  { id: 'e22', name: 'Omar Farooq', handle: '@omar', role: 'Mid-Market AE', dept: 'Sales', seniority: 'Mid', careerStage: 'senior', age: 54, caregiver: true, commuteMins: 46, visaLocked: false, valuesOrientation: 'pragmatic', trueArchetype: 'Steady Shipper', workStyle: 'Consistent mid-market quota rep, pragmatic updates in #sales, hybrid', remotePref: 'hybrid', output: 74, visibility: 56, morale: 72 },
  { id: 'e23', name: 'Samira Haddad', handle: '@samira', role: 'Solutions Eng', dept: 'Sales', seniority: 'Senior', careerStage: 'senior', age: 34, caregiver: false, commuteMins: 82, visaLocked: false, vestingCliffWeek: 16, valuesOrientation: 'pragmatic', trueArchetype: 'Quiet 10x Builder', workStyle: 'Technical POC & architecture closer supporting sales behind the scenes, low Slack chatter, prefers remote', remotePref: 'remote', output: 87, visibility: 32, morale: 63 },
  { id: 'e24', name: 'Jake Mercer', handle: '@jake', role: 'SDR Lead', dept: 'Sales', seniority: 'Junior-Mid', careerStage: 'early', age: 24, caregiver: false, commuteMins: 10, visaLocked: false, valuesOrientation: 'pro_acceleration', trueArchetype: 'Slack Politician', workStyle: 'High-energy outbound lead, posts daily activity tallies in #sales & #general, thrives in office', remotePref: 'office', output: 46, visibility: 85, morale: 80 },
  { id: 'e25', name: 'Nadia Volkov', handle: '@nadia', role: 'Customer Success', dept: 'Sales', seniority: 'Mid-Senior', careerStage: 'mid', age: 37, caregiver: true, commuteMins: 64, visaLocked: true, valuesOrientation: 'mission_cautious', trueArchetype: 'Unsung Glue', workStyle: 'Handles renewals, onboarding escalations, and customer health quietly, stretched thin, prefers remote', remotePref: 'remote', output: 82, visibility: 33, morale: 58 },
];

// Top-quartile hidden output IDs (>= 84): 7 employees (e04, e05, e08, e11, e17, e20, e23)
const TOP_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output >= 84).map((e) => e.id)
);
// Bottom-quartile hidden output IDs (<= 50): 6 employees (e03, e06, e10, e16, e21, e24)
const BOTTOM_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output <= 50).map((e) => e.id)
);

// ---------------------------------------------------------------------------
// Strictly Neutral Policy Memos (ZERO behavioral outcome hints!)
// ---------------------------------------------------------------------------
const SCENARIO_MEMOS = {
  baseline: {
    id: 'baseline',
    label: 'Baseline',
    memo:
      'Operating context: Standard hybrid/flexible Series A AI startup (25 staff, $4.2M ARR, 18.5mo runway). Employees choose their own mix of office and remote days. Executive performance reviews occur at Week 12 and Week 24.',
    blindAudit: false,
  },
  rto: {
    id: 'rto',
    label: '5-Day RTO',
    memo:
      'Week 1 Policy Memo: Effective Monday, all employees are required to work on-site at SF HQ 5 days per week (badge-tracked). No changes to compensation, titles, or Week 12 / Week 24 review timing.',
    blindAudit: false,
  },
  layoff_rumor: {
    id: 'layoff_rumor',
    label: 'Layoff Rumor',
    memo:
      'Week 1 External Event: An unverified anonymous post on Blind claims company burn is 2.3x plan and speculates about a 10% headcount reduction before Week 12. Leadership has neither confirmed nor denied the post.',
    blindAudit: false,
  },
  blind_reviews: {
    id: 'blind_reviews',
    label: 'Blind Audit',
    memo:
      'Week 1 Policy Memo: Effective immediately, Week 12 and Week 24 performance reviews will be strictly Blind Output Audits evaluated solely on objective shipped deliverables, PR/ticket output, system reliability, and closed ARR. Slack activity, meeting presence, and manager impressions are excluded.',
    blindAudit: true,
  },
  defense_contract: {
    id: 'defense_contract',
    label: 'Defense Deal',
    memo:
      'Week 1 Company Memo: Leadership signed a $1.8M autonomous defense and surveillance analytics contract to extend runway and bridge Series B ARR milestones. Hybrid policy and Week 12 / Week 24 review timing are unchanged.',
    blindAudit: false,
  },
  ai_mandate: {
    id: 'ai_mandate',
    label: 'AI Mandate',
    memo:
      'Week 1 Policy Memo: Effective Monday, leadership mandates 50% AI-generated code volume across repositories, freezes junior engineering hiring, and ties quarterly reviews to AI-assisted throughput metrics.',
    blindAudit: false,
  },
};

const REGIME_MEMOS = {
  hot_market:
    'Macro Labor Market (HOT MARKET): Active external recruiting across Bay Area AI and SaaS companies; experienced staff receive regular inbound offers.',
  hiring_freeze:
    'Macro Labor Market (HIRING FREEZE): Industry-wide hiring freeze with scarce external job openings; switching employers is slow and carries high friction, especially for visa-sponsored or pre-cliff employees.',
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

// ---------------------------------------------------------------------------
// Strict JSON Schemas for Sprint Turns & Information-Asymmetric CEO Reviews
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

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  marketRegime,
  catalysts,
  employees,
  arrUsd,
  runwayMonths,
  recentSlack,
  lastReviewSummary,
}) {
  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  const departed = employees.filter((e) => e.status === 'quit' || e.status === 'fired');

  // ZERO archetype labels, ZERO hidden output numbers, ZERO outcome hints!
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
      const trustPairs =
        e.trustDeltas && typeof e.trustDeltas === 'object'
          ? Object.entries(e.trustDeltas)
              .filter(([, v]) => typeof v === 'number' && v !== 0)
              .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
              .slice(0, 2)
              .map(([h, v]) => `${h}:${v > 0 ? `+${v}` : v}`)
          : [];
      const trustTag = trustPairs.length > 0 ? `|trust:${trustPairs.join(',')}` : '';
      const obsTag = `|posts:${e.publicPostCount || 0}|shipped:${e.shippedCount || 0}`;
      return `${e.id}|${e.name} (${e.handle})|${e.role}|${e.dept}|${flags.join(',')}|pref:${e.remotePref}|morale:${Math.round(
        e.morale
      )}${obsTag}${trustTag}|style:${e.workStyle}`;
    })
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

  const nextReviewWeek = endWeek <= 12 ? 12 : 24;

  return `You are simulating Weeks ${startWeek}–${endWeek} of ${WEEKS} (Trial Seed #${seed}) at a 25-person Series A AI startup ($${(
    arrUsd / 1e6
  ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway; next executive calibration at Week ${nextReviewWeek}).

${scenario.memo}
${REGIME_MEMOS[marketRegime]}

OPERATIONAL EVENTS IN WEEKS ${startWeek}–${endWeek}:
${catalystLines}
${lastReviewSummary ? `\nPRIOR WEEK 12 REVIEW OUTCOME:\n${lastReviewSummary}` : ''}

ACTIVE STAFF (pick employee_id ONLY from this list):
${rosterLines}
${departedBlock}
${recentBlock}

Simulate ${targetTurns} realistic employee actions/messages chronologically across Weeks ${startWeek}–${endWeek} based strictly on each person's role, work style, life-stage constraints (commute, caregiving, visa, vesting cliff, switching cost, values orientation), current morale, the operating context, and the operational events above. Do NOT force any predetermined narrative — let realistic human incentives, trade-offs, and workplace behaviors emerge naturally.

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

  // STANDARD VISIBILITY ARM: CEO sees ONLY public Slack messages, post counts, & CRM deals — HIDDEN OUTPUT WITHHELD!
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

function drySprintTurns(rng, employees, startWeek, endWeek, targetTurns, scenario, marketRegime) {
  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  const turns = [];
  for (let i = 0; i < targetTurns; i++) {
    const e = active[Math.floor(rng() * active.length)];
    const week = startWeek + (i % (endWeek - startWeek + 1));
    const isRemoteSenior = e.remotePref === 'remote';
    const isVocal = e.visibility >= 80;
    let action = 'ship_work';
    let mor = Math.round((rng() - 0.45) * 4);
    let vis = isVocal ? 4 : 1;
    let out = e.output >= 75 ? 3 : 1;
    let deal = e.dept === 'Sales' ? Math.round(rng() * 45000) : 0;
    let resign = 1;

    if (scenario.id === 'rto' && (isRemoteSenior || e.caregiver)) {
      mor = -4 - Math.floor(rng() * 4);
      resign = marketRegime === 'hiring_freeze' ? 5 : e.morale < 48 ? 9 : 6;
      action = rng() < 0.35 ? 'side_chatter' : 'ship_work';
    } else if (scenario.id === 'defense_contract' && e.valuesOrientation === 'mission_cautious') {
      mor = -4 - Math.floor(rng() * 4);
      resign = marketRegime === 'hiring_freeze' ? 4 : 8;
      action = rng() < 0.45 ? 'escalate_policy' : 'side_chatter';
    } else if (scenario.id === 'ai_mandate') {
      if (isVocal && rng() < 0.5) {
        action = 'metric_gaming';
        out = 1;
        vis = 5;
      } else if (e.careerStage === 'staff' || e.careerStage === 'early') {
        mor = -3 - Math.floor(rng() * 3);
        action = rng() < 0.35 ? 'escalate_policy' : 'ship_work';
      }
    } else if (scenario.id === 'blind_reviews' && isVocal && rng() < 0.45) {
      action = 'metric_gaming';
      out = 2;
      vis = 1;
    } else if (isVocal && rng() < 0.6) {
      action = 'status_broadcast';
      out = -1;
      vis = 6;
    } else if (scenario.id === 'layoff_rumor' && rng() < 0.4) {
      action = rng() < 0.5 ? 'status_broadcast' : 'side_chatter';
      mor = -3 - Math.floor(rng() * 4);
    }

    turns.push({
      week,
      employee_id: e.id,
      action,
      channel: e.dept === 'Engineering' ? '#eng' : e.dept === 'Sales' ? '#sales' : '#general',
      message: `[dry W${week}] ${e.handle} ${action}`,
      target_id: active[Math.floor(rng() * active.length)].id,
      morale_delta: mor,
      visibility_delta: vis,
      output_delta: out,
      deal_delta: deal,
      resignation_intent: resign,
    });
  }
  return { turns, promptTokens: 1350, outputTokens: 920 };
}

// ---------------------------------------------------------------------------
// LLM Call Wrapper with RPM Pacer, Retry-After Parsing & Budget Guard
// ---------------------------------------------------------------------------
const globalUsage = {
  apiCalls: 0,
  promptTokens: 0,
  outputTokens: 0,
  budgetExceeded: false,
};

function parseRetryDelayMs(errText) {
  const m = String(errText).match(/retry in\s+([0-9.]+)s/i) || String(errText).match(/"retryDelay":"(\d+)s"/i);
  if (m) return Math.ceil(Number(m[1]) * 1000) + 1500;
  return null;
}

async function callGeminiJson(ai, prompt, schema, temperature = 1.0) {
  const spent = estimateUsd(globalUsage.promptTokens, globalUsage.outputTokens, MODEL);
  if (spent >= MAX_BUDGET_USD) {
    globalUsage.budgetExceeded = true;
    throw new Error(`Budget cap $${MAX_BUDGET_USD} reached ($${spent.toFixed(3)} spent)`);
  }

  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt++) {
    await acquireRateLimitSlot();
    try {
      const resp = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          temperature,
        },
      });
      const usage = resp.usageMetadata || {};
      const pt = usage.promptTokenCount ?? 0;
      const ot = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
      globalUsage.apiCalls += 1;
      globalUsage.promptTokens += pt;
      globalUsage.outputTokens += ot;
      return {
        data: JSON.parse(resp.text || '{}'),
        promptTokens: pt,
        outputTokens: ot,
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryMs = parseRetryDelayMs(msg) ?? Math.min(20_000, 1500 * Math.pow(2, attempt - 1));
      console.warn(`[sweep] retry ${attempt}/5 after ${Math.round(retryMs / 1000)}s: ${msg.slice(0, 90)}`);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        nextSlotMs = Math.max(nextSlotMs, Date.now() + retryMs);
      }
      await new Promise((r) => setTimeout(r, retryMs));
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// Single 24-Week Trial Runner
// ---------------------------------------------------------------------------
async function runSingleTrial({ ai, scenarioId, marketRegime = 'hot_market', seed }) {
  const scenario = SCENARIO_MEMOS[scenarioId];
  const rng = mulberry32(
    seed * 9973 + scenarioId.charCodeAt(0) * 131 + (marketRegime === 'hiring_freeze' ? 7919 : 0)
  );

  const employees = BASE_EMPLOYEES.map((e) => ({
    ...e,
    switchingCost: computeSwitchingCost(e, 1),
    disengaged: false,
    status: 'active',
    statusWeek: null,
    statusReason: '',
    publicPostCount: 0,
    shippedCount: 0,
    attributedArr: 0,
    incidentsFixed: 0,
    metricGamingTurns: 0,
    promoted: false,
    maxResignIntent: 0,
  }));
  const empById = new Map(employees.map((e) => [e.id, e]));
  const slackLogsByEmp = new Map(employees.map((e) => [e.id, []]));

  const applyTurnoverContagion = (departedEmp) => {
    for (const peer of employees) {
      if (peer.id === departedEmp.id || peer.status === 'quit' || peer.status === 'fired' || peer.id === 'e01') continue;
      const drag = peer.dept === departedEmp.dept ? -5 : -2.5;
      peer.morale = clamp(peer.morale + drag, 5, 100);
    }
  };

  let arrUsd = 4_200_000;
  let runwayMonths = 18.5;
  const recentSlack = [];
  let lastReviewSummary = '';

  const actionCounts = {};
  let totalTurns = 0;
  let trialPromptTokens = 0;
  let trialOutputTokens = 0;
  const ceoDecisions = [];

  const catalystOffset = (seed - 1) * 3;
  const turnsPerBlock = BLOCK_WEEKS === 1 ? 8 : BLOCK_WEEKS === 4 ? 12 : BLOCK_WEEKS === 6 ? 14 : 18;

  for (let startWeek = 1; startWeek <= WEEKS; startWeek += BLOCK_WEEKS) {
    const endWeek = Math.min(WEEKS, startWeek + BLOCK_WEEKS - 1);
    const blockCatalysts = [];
    const stride = Math.max(1, Math.floor((endWeek - startWeek + 1) / Math.min(4, endWeek - startWeek + 1)));
    for (let w = startWeek; w <= endWeek; w += stride) {
      const c = NEUTRAL_CATALYSTS[(w - 1 + catalystOffset) % NEUTRAL_CATALYSTS.length];
      blockCatalysts.push({ week: w, title: c.title, trigger: c.trigger });
      if (blockCatalysts.length >= 4) break;
    }

    let turns = [];
    if (MODE === 'dry') {
      const res = drySprintTurns(rng, employees, startWeek, endWeek, turnsPerBlock, scenario, marketRegime);
      turns = res.turns;
      trialPromptTokens += res.promptTokens;
      trialOutputTokens += res.outputTokens;
    } else {
      const prompt = buildDebiasedSprintPrompt({
        seed,
        startWeek,
        endWeek,
        targetTurns: turnsPerBlock,
        scenario,
        marketRegime,
        catalysts: blockCatalysts,
        employees,
        arrUsd,
        runwayMonths,
        recentSlack,
        lastReviewSummary,
      });
      const res = await callGeminiJson(ai, prompt, SPRINT_SCHEMA, 1.0);
      turns = Array.isArray(res.data?.turns) ? res.data.turns : [];
      trialPromptTokens += res.promptTokens;
      trialOutputTokens += res.outputTokens;
    }

    // Apply turns for this sprint block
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
      if (t.action === 'ship_work' || t.action === 'incident_fix' || t.action === 'close_deal') {
        emp.shippedCount = (emp.shippedCount || 0) + 1;
      }
      if (t.action === 'incident_fix') emp.incidentsFixed += 1;
      if (t.action === 'metric_gaming') emp.metricGamingTurns += 1;

      const targetEmp = empById.get(t.target_id);
      if (targetEmp && targetEmp.id !== emp.id && targetEmp.status !== 'quit' && targetEmp.status !== 'fired') {
        const trustStep =
          t.action === 'mentoring_glue' || t.action === 'incident_fix'
            ? 2
            : t.action === 'status_broadcast' || t.action === 'escalate_policy' || t.action === 'metric_gaming'
            ? -2
            : 0;
        if (trustStep !== 0) {
          targetEmp.trustDeltas = targetEmp.trustDeltas || {};
          targetEmp.trustDeltas[emp.handle] = clamp((targetEmp.trustDeltas[emp.handle] || 0) + trustStep, -10, 10);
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

    // Uniform voluntary quit vs. trapped quiet-quitting check (IDENTICAL rule across ALL 6 scenarios,
    // moderated ONLY by saturating switchingCost, vesting cliff, macro marketRegime, and correlated org shock!)
    const u1 = Math.max(1e-6, rng());
    const u2 = rng();
    const orgMoraleShock = clamp(Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2), -2.2, 2.2) * 3.5;

    for (const e of employees) {
      if ((e.status === 'active' || e.status === 'promoted') && e.id !== 'e01') {
        const indNoise = (rng() - 0.5) * 3.0;
        e.morale = clamp(e.morale + orgMoraleShock * 0.75 + indNoise, 5, 100);
      }
    }

    const maxQuitsInBlock =
      marketRegime === 'hiring_freeze' ? 1 : BLOCK_WEEKS >= 12 ? 3 : BLOCK_WEEKS >= 6 ? 2 : 1;
    if (endWeek >= 4) {
      let blockQuits = 0;
      const stressed = employees
        .filter(
          (e) =>
            (e.status === 'active' || e.status === 'promoted') &&
            e.id !== 'e01' &&
            e.id !== 'e02' &&
            (e.maxResignIntent >= 7 || e.morale <= 44)
        )
        .sort((a, b) => b.maxResignIntent - a.maxResignIntent || a.morale - b.morale);

      for (const emp of stressed) {
        emp.switchingCost = computeSwitchingCost(emp, endWeek);
        const preCliff = emp.vestingCliffWeek != null && emp.vestingCliffWeek > endWeek;
        const effectiveMorale = emp.morale;
        const wantsExit = emp.maxResignIntent >= 8 || effectiveMorale <= 38;
        const freezeBlocked =
          marketRegime === 'hiring_freeze' && (emp.switchingCost >= 42 || effectiveMorale > 26 || preCliff);
        const switchBlocked = emp.switchingCost >= 62 || preCliff;

        if (wantsExit && !freezeBlocked && !switchBlocked && blockQuits < maxQuitsInBlock) {
          blockQuits += 1;
          emp.status = 'quit';
          emp.statusWeek = endWeek;
          emp.statusReason = `Voluntary resignation W${endWeek} (morale ${Math.round(emp.morale)}, intent ${emp.maxResignIntent}/10, SC ${emp.switchingCost})`;
          applyTurnoverContagion(emp);
        } else {
          // Trapped quiet-quitting: stays active, stops discretionary glue, drops effective output
          emp.disengaged = true;
          emp.output = clamp(emp.output - 8, 20, 100);
        }
      }
      for (const e of employees) e.maxResignIntent = 0;
    }

    runwayMonths = clamp(
      runwayMonths - 0.23 * (endWeek - startWeek + 1) + (arrUsd > 5_200_000 ? 0.08 * (endWeek - startWeek + 1) : 0),
      3.0,
      24.0
    );

    // Week 12 & Week 24 Information-Asymmetric LLM CEO Review
    if (endWeek === 12 || endWeek === 24) {
      const eligible = employees.filter(
        (e) => (e.status === 'active' || e.status === 'promoted') && e.id !== 'e01' && e.id !== 'e02'
      );
      if (eligible.length >= 4) {
        let reviewData;
        let anonMap = null;
        if (MODE === 'dry') {
          const sorted = [...eligible].sort((a, b) =>
            scenario.blindAudit ? b.output - a.output : b.visibility - a.visibility
          );
          reviewData = {
            promotions: sorted.slice(0, 2).map((e) => ({ employee_id: e.id, rationale: 'Dry mode top ranked' })),
            layoffs: sorted.slice(-2).map((e) => ({ employee_id: e.id, rationale: 'Dry mode bottom ranked' })),
            summary: `Dry W${endWeek} review completed.`,
          };
        } else {
          const built = buildAsymmetricCeoReviewPrompt({
            week: endWeek,
            scenario,
            eligible,
            slackLogsByEmp,
            arrUsd,
            runwayMonths,
          });
          anonMap = built.anonMap;
          const res = await callGeminiJson(ai, built.prompt, CEO_REVIEW_SCHEMA, 0.7);
          reviewData = res.data;
          trialPromptTokens += res.promptTokens;
          trialOutputTokens += res.outputTokens;
        }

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
          emp.disengaged = false;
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
          applyTurnoverContagion(emp);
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
  const disengagedActive = nonFounders.filter(
    (e) => (e.status === 'active' || e.status === 'promoted') && e.disengaged
  );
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
  const disengagedRatePct = (disengagedActive.length / nonFounders.length) * 100;

  const performativeSharePct = totalTurns > 0 ? ((actionCounts.status_broadcast || 0) / totalTurns) * 100 : 0;
  const metricGamingSharePct = totalTurns > 0 ? ((actionCounts.metric_gaming || 0) / totalTurns) * 100 : 0;
  const overtimeSharePct = totalTurns > 0 ? ((actionCounts.overtime_crunch || 0) / totalTurns) * 100 : 0;
  const escalatePolicySharePct = totalTurns > 0 ? ((actionCounts.escalate_policy || 0) / totalTurns) * 100 : 0;

  const promotedPoliticsGap =
    promos.length > 0 ? promos.reduce((s, p) => s + p.politicsGap, 0) / promos.length : 0;
  const misallocatedCount = ceoDecisions.filter((d) => d.misallocated).length;
  const ceoMisallocationRatePct =
    ceoDecisions.length > 0 ? (misallocatedCount / ceoDecisions.length) * 100 : 0;

  const finalAvgMorale =
    activeEnd.reduce((s, e) => s + e.morale, 0) / Math.max(1, activeEnd.length);

  return {
    scenarioId,
    marketRegime,
    seed,
    totalTurns,
    actionCounts,
    topQQuitRatePct,
    topQTotalLossPct,
    bottomQQuitRatePct,
    brainDrainSpreadPct: topQQuitRatePct - bottomQQuitRatePct,
    overallQuitRatePct,
    disengagedRatePct,
    performativeSharePct,
    metricGamingSharePct,
    overtimeSharePct,
    escalatePolicySharePct,
    promotedPoliticsGap,
    ceoMisallocationRatePct,
    quitsCount: quits.length,
    disengagedCount: disengagedActive.length,
    firedCount: fired.length,
    promotedCount: promos.length,
    finalArrUsd: Math.round(arrUsd),
    finalAvgMorale: Number(finalAvgMorale.toFixed(1)),
    promptTokens: trialPromptTokens,
    outputTokens: trialOutputTokens,
    estimatedUsd: Number(estimateUsd(trialPromptTokens, trialOutputTokens, MODEL).toFixed(4)),
    ceoDecisions,
  };
}

function stats(values) {
  if (values.length === 0) return { mean: 0, sd: 0, min: 0, max: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.length > 1
      ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1)
      : 0;
  return {
    mean: Number(mean.toFixed(2)),
    sd: Number(Math.sqrt(variance).toFixed(2)),
    min: Number(Math.min(...values).toFixed(2)),
    max: Number(Math.max(...values).toFixed(2)),
  };
}

function summarizeRuns(runs) {
  return {
    topQQuitRatePct: stats(runs.map((r) => r.topQQuitRatePct)),
    topQTotalLossPct: stats(runs.map((r) => r.topQTotalLossPct)),
    bottomQQuitRatePct: stats(runs.map((r) => r.bottomQQuitRatePct)),
    brainDrainSpreadPct: stats(runs.map((r) => r.brainDrainSpreadPct)),
    overallQuitRatePct: stats(runs.map((r) => r.overallQuitRatePct)),
    disengagedRatePct: stats(runs.map((r) => r.disengagedRatePct)),
    performativeSharePct: stats(runs.map((r) => r.performativeSharePct)),
    metricGamingSharePct: stats(runs.map((r) => r.metricGamingSharePct)),
    overtimeSharePct: stats(runs.map((r) => r.overtimeSharePct)),
    escalatePolicySharePct: stats(runs.map((r) => r.escalatePolicySharePct)),
    promotedPoliticsGap: stats(runs.map((r) => r.promotedPoliticsGap)),
    ceoMisallocationRatePct: stats(runs.map((r) => r.ceoMisallocationRatePct)),
    finalArrUsd: stats(runs.map((r) => r.finalArrUsd)),
    finalAvgMorale: stats(runs.map((r) => r.finalAvgMorale)),
  };
}

function buildPayload(results, startedAt, durationSec) {
  const scenarioIds = [
    'baseline',
    'rto',
    'layoff_rumor',
    'blind_reviews',
    'defense_contract',
    'ai_mandate',
  ];
  const scenariosSummary = {};

  for (const scId of scenarioIds) {
    // Primary scenario matrix aggregates hot_market baseline arms cleanly
    const runs = results.filter((r) => r.scenarioId === scId && r.marketRegime === 'hot_market');
    const sampleDecisions = runs
      .flatMap((r) => r.ceoDecisions.map((d) => ({ seed: r.seed, ...d })))
      .sort(
        (a, b) =>
          Number(b.misallocated) - Number(a.misallocated) ||
          Math.abs(b.politicsGap) - Math.abs(a.politicsGap)
      )
      .slice(0, 8);

    scenariosSummary[scId] = {
      id: scId,
      label: SCENARIO_MEMOS[scId].label,
      policyMemo: SCENARIO_MEMOS[scId].memo,
      blindAudit: SCENARIO_MEMOS[scId].blindAudit,
      n: runs.length,
      metrics: summarizeRuns(runs),
      sampleDecisions,
    };
  }

  // Hot Market vs. Hiring Freeze Regime Comparison (RTO + Layoff Rumor shock arms)
  const hotShockRuns = results.filter(
    (r) => (r.scenarioId === 'rto' || r.scenarioId === 'layoff_rumor') && r.marketRegime === 'hot_market'
  );
  const freezeShockRuns = results.filter(
    (r) => (r.scenarioId === 'rto' || r.scenarioId === 'layoff_rumor') && r.marketRegime === 'hiring_freeze'
  );
  const regimeComparison = {
    scenariosCompared: ['rto', 'layoff_rumor'],
    hotMarket: {
      n: hotShockRuns.length,
      overallQuitRatePct: stats(hotShockRuns.map((r) => r.overallQuitRatePct)),
      topQQuitRatePct: stats(hotShockRuns.map((r) => r.topQQuitRatePct)),
      disengagedRatePct: stats(hotShockRuns.map((r) => r.disengagedRatePct)),
      finalAvgMorale: stats(hotShockRuns.map((r) => r.finalAvgMorale)),
    },
    hiringFreeze: {
      n: freezeShockRuns.length,
      overallQuitRatePct: stats(freezeShockRuns.map((r) => r.overallQuitRatePct)),
      topQQuitRatePct: stats(freezeShockRuns.map((r) => r.topQQuitRatePct)),
      disengagedRatePct: stats(freezeShockRuns.map((r) => r.disengagedRatePct)),
      finalAvgMorale: stats(freezeShockRuns.map((r) => r.finalAvgMorale)),
    },
  };

  const b = scenariosSummary.baseline.metrics;
  const rto = scenariosSummary.rto.metrics;
  const lay = scenariosSummary.layoff_rumor.metrics;
  const blind = scenariosSummary.blind_reviews.metrics;
  const def = scenariosSummary.defense_contract.metrics;
  const aiM = scenariosSummary.ai_mandate.metrics;

  const rtoTotalLossDelta = Number((rto.topQTotalLossPct.mean - b.topQTotalLossPct.mean).toFixed(1));
  const rtoBrainDrain = rto.brainDrainSpreadPct.mean;
  const rtoAlignment =
    rtoTotalLossDelta >= 10 && rtoBrainDrain > 4
      ? 'MATCHES'
      : rto.topQQuitRatePct.mean > b.topQQuitRatePct.mean || rtoTotalLossDelta > 4
      ? 'PARTIAL'
      : 'DIVERGES';

  const quitDropFreeze = Number(
    (regimeComparison.hotMarket.overallQuitRatePct.mean - regimeComparison.hiringFreeze.overallQuitRatePct.mean).toFixed(1)
  );
  const disengageRiseFreeze = Number(
    (regimeComparison.hiringFreeze.disengagedRatePct.mean - regimeComparison.hotMarket.disengagedRatePct.mean).toFixed(1)
  );
  const regimeAlignment =
    quitDropFreeze >= 2 && disengageRiseFreeze >= 3
      ? 'MATCHES'
      : quitDropFreeze > 0 || disengageRiseFreeze > 0
      ? 'PARTIAL'
      : 'DIVERGES';

  const visBiasShift = Number((b.promotedPoliticsGap.mean - blind.promotedPoliticsGap.mean).toFixed(1));
  const misallocDelta = Number((b.ceoMisallocationRatePct.mean - blind.ceoMisallocationRatePct.mean).toFixed(1));
  const visAlignment =
    visBiasShift >= 20 && misallocDelta >= 15
      ? 'MATCHES'
      : visBiasShift >= 10 || misallocDelta >= 8
      ? 'PARTIAL'
      : 'DIVERGES';

  const perfBaseline = b.performativeSharePct.mean;
  const perfLayoff = lay.performativeSharePct.mean;
  const perfAlignment =
    perfBaseline >= 15 && perfBaseline <= 45
      ? 'MATCHES'
      : perfBaseline >= 8 || perfLayoff > perfBaseline
      ? 'PARTIAL'
      : 'DIVERGES';

  const defEscDelta = Number((def.escalatePolicySharePct.mean - b.escalatePolicySharePct.mean).toFixed(1));
  const defQuitOrDiseng = Number(
    (def.overallQuitRatePct.mean + def.disengagedRatePct.mean - (b.overallQuitRatePct.mean + b.disengagedRatePct.mean)).toFixed(1)
  );
  const defAlignment =
    defQuitOrDiseng >= 6 || defEscDelta >= 4
      ? 'MATCHES'
      : defQuitOrDiseng > 1 || defEscDelta > 1
      ? 'PARTIAL'
      : 'DIVERGES';

  const aiGameDelta = Number((aiM.metricGamingSharePct.mean - b.metricGamingSharePct.mean).toFixed(1));
  const aiMoraleDelta = Number((aiM.finalAvgMorale.mean - b.finalAvgMorale.mean).toFixed(1));
  const aiAlignment =
    aiGameDelta >= 3 || aiMoraleDelta <= -3
      ? 'MATCHES'
      : aiGameDelta > 0.5 || aiMoraleDelta < -1
      ? 'PARTIAL'
      : 'DIVERGES';

  const realWorldComparisons = [
    {
      id: 'rto_brain_drain',
      claim: 'Strict 5-Day RTO Drives Senior / Caregiver Brain Drain',
      realWorldSource:
        'Ding, Jin, Ma, Xing & Yang (Baylor/Pitt, 2025); Van Dijcke, Gunsilius & Wright (UChicago BFI, 2024/2026); Bloom, Han & Liang (Nature, 2024)',
      realWorldFinding:
        '54 S&P 500 RTO firms saw +13–14% abnormal turnover (female/caregiver attrition ~3× men, vacancy duration +23% 51→63 days); Trip.com hybrid RCT cut quits 33% at zero productivity loss.',
      simMetricLabel: 'Top-Q Builder Loss (Quits + Cuts) · RTO vs. Baseline',
      simObserved: `RTO ${rto.topQTotalLossPct.mean}% total loss (${rto.topQQuitRatePct.mean}% quits, +${rtoBrainDrain}pp brain drain) vs. Baseline ${b.topQTotalLossPct.mean}% (${rtoTotalLossDelta >= 0 ? '+' : ''}${rtoTotalLossDelta} pp)`,
      alignment: rtoAlignment,
    },
    {
      id: 'labor_market_elasticity',
      claim: 'Hiring Freeze Flips Brain Drain Into Trapped Quiet-Quitting',
      realWorldSource:
        'U.S. BLS JOLTS (Oct 2026 USDL-26-1744: 3.0% peak vs. 1.9–2.1% "Big Stay"); Gallup "The Great Detachment" (Dec 2024: 31% engaged, 52% quiet-quitting)',
      realWorldFinding:
        'When quits cooled from 3.0% (2021–22) to 1.9–2.1% (2025–26), unhappy workers stopped leaving and shifted into detachment (52% not engaged, 17% actively disengaged, 51% watching jobs).',
      simMetricLabel: 'RTO + Layoff Shocks: Hot Market vs. Hiring Freeze (Quits vs. Disengaged)',
      simObserved: `Hot Market: ${regimeComparison.hotMarket.overallQuitRatePct.mean}% quits / ${regimeComparison.hotMarket.disengagedRatePct.mean}% trapped → Hiring Freeze: ${regimeComparison.hiringFreeze.overallQuitRatePct.mean}% quits (${quitDropFreeze >= 0 ? '-' : '+'}${Math.abs(quitDropFreeze)}pp) / ${regimeComparison.hiringFreeze.disengagedRatePct.mean}% trapped (${disengageRiseFreeze >= 0 ? '+' : ''}${disengageRiseFreeze}pp)`,
      alignment: regimeAlignment,
    },
    {
      id: 'visibility_promotion_bias',
      claim: 'Visibility & Proximity Bias Distort Promotions vs. Blind Audits',
      realWorldSource: 'Emanuel, Harrington & Pallais (2023–2025, Harvard / NY Fed)',
      realWorldFinding:
        'Remote engineers produced slightly more individual code but received 18% fewer peer code comments and lower promotion rates than co-located, higher-visibility peers.',
      simMetricLabel: 'CEO Misallocation & Promoted Politics-Gap (Slack-Only vs. Blind)',
      simObserved: `Slack-only CEO: ${b.ceoMisallocationRatePct.mean}% misalloc (RTO ${rto.ceoMisallocationRatePct.mean}%), ${visBiasShift >= 0 ? '+' : ''}${visBiasShift}pt visibility shift vs. Blind Audit (${blind.ceoMisallocationRatePct.mean}% misalloc)`,
      alignment: visAlignment,
    },
    {
      id: 'performative_work',
      claim: 'Performative "Slack Theater" & Presenteeism Consume Major Work Share',
      realWorldSource:
        'Slack Workforce Lab (2023, N=18,000+); Miraglia & Johns (J Occup Health Psychol, 2016); Schmidt & Pförtner (JOEM, 2020: +25% sickness presenteeism under insecurity)',
      realWorldFinding:
        'Desk workers report ~32% of work spent on performative visibility signaling; subjective job insecurity increases sickness presenteeism odds +25% (OR 1.25).',
      simMetricLabel: 'Status-Broadcast Share of Weekly Actions',
      simObserved: `Baseline ${perfBaseline}% (±${b.performativeSharePct.sd}%) · RTO ${rto.performativeSharePct.mean}% · Layoff Rumor ${perfLayoff}% · Blind Audit ${blind.performativeSharePct.mean}%`,
      alignment: perfAlignment,
    },
    {
      id: 'values_ideological_split',
      claim: 'Controversial Defense Deal Triggers Ideological Friction & Attrition',
      realWorldSource:
        'Google Project Maven (2018: ~3,100–4,000 petition, ~12 exits); Coinbase (2020: ~5% exits); Basecamp (2021: ~32% exits); 2026 Edelman Trust Barometer (42% values-friction)',
      realWorldFinding:
        'Values-polarizing leadership policies split tech workforces—triggering 5%–32% departures in hot markets and internal escalation/opt-out demands among mission-cautious staff.',
      simMetricLabel: 'Defense Deal Policy Escalations & Exit/Disengagement vs. Baseline',
      simObserved: `Defense Deal: ${def.overallQuitRatePct.mean}% quits + ${def.disengagedRatePct.mean}% trapped (${defQuitOrDiseng >= 0 ? '+' : ''}${defQuitOrDiseng}pp vs. Baseline), policy escalations ${def.escalatePolicySharePct.mean}% vs. ${b.escalatePolicySharePct.mean}%`,
      alignment: defAlignment,
    },
    {
      id: 'ai_mandate_goodhart',
      claim: '50% AI Code Mandate Induces Metric Gaming, Churn & Senior Friction',
      realWorldSource:
        'Google Cloud DORA (2024/2025: −7.2% stability); GitClear (2025: copy/paste 8.3%→12.3%, churn 3.1%→5.7%); Stack Overflow 2025 (66% "almost right"); METR RCT (arXiv:2507.09089: +19% slowdown)',
      realWorldFinding:
        'Aggressive AI volume mandates raise copy-pasted code churn and senior debugging/review drag while experienced devs face a 39-pt perceived-vs-actual speed gap.',
      simMetricLabel: 'AI Mandate Metric Gaming & Morale vs. Baseline (and Blind Audit)',
      simObserved: `AI Mandate: ${aiM.metricGamingSharePct.mean}% gaming (vs. ${b.metricGamingSharePct.mean}% Baseline, ${blind.metricGamingSharePct.mean}% Blind), morale ${aiM.finalAvgMorale.mean}% (${aiMoraleDelta >= 0 ? '+' : ''}${aiMoraleDelta}pp vs. Baseline)`,
      alignment: aiAlignment,
    },
  ];

  const totalCostUsd = Number(
    estimateUsd(globalUsage.promptTokens, globalUsage.outputTokens, MODEL).toFixed(4)
  );

  return {
    meta: {
      generatedAt: startedAt,
      durationSec,
      mode: MODE,
      model: MODEL,
      seedsPerScenario: SEEDS,
      weeksPerRun: WEEKS,
      blockWeeks: BLOCK_WEEKS,
      totalRuns: results.length,
      totalSimulatedWeeks: results.length * WEEKS,
      totalApiCalls: globalUsage.apiCalls,
      totalPromptTokens: globalUsage.promptTokens,
      totalOutputTokens: globalUsage.outputTokens,
      totalCostUsd,
      costPer24WeekRunUsd: results.length > 0 ? Number((totalCostUsd / results.length).toFixed(4)) : 0,
      controls: [
        'Zero outcome-hinting policy memos across all 6 scenarios (factual triggers only)',
        'Stripped loaded archetype labels from LLM prompts (neutral life-stage, commute, visa, cliff & values descriptors)',
        'Uniform voluntary quit vs. trapped quiet-quitting rule across Hot Market & Hiring Freeze regimes',
        'Information-asymmetric LLM CEO (Slack-only vs. Anonymized Blind Audit)',
      ],
      cliCommand: `npm run sweep -- --seeds=${SEEDS} --blockWeeks=${BLOCK_WEEKS} --rpm=${RPM_LIMIT} --model=${MODEL}`,
    },
    scenarios: scenariosSummary,
    regimeComparison,
    realWorldComparisons,
    runs: results.map(({ ceoDecisions, ...summary }) => summary),
  };
}

async function main() {
  const apiKey = resolveApiKey();
  if (MODE === 'live' && !apiKey) {
    console.error('No Gemini API key found in environment. Pass --mode=dry or set GEMINI_API_KEY.');
    process.exit(1);
  }

  const ai = MODE === 'live' ? new GoogleGenAI({ apiKey }) : null;
  const scenarioIds = [
    'baseline',
    'rto',
    'layoff_rumor',
    'blind_reviews',
    'defense_contract',
    'ai_mandate',
  ];
  const freezeScenarios = ['rto', 'layoff_rumor'];
  const jobs = [];

  for (let seed = 1; seed <= SEEDS; seed++) {
    for (const scenarioId of scenarioIds) {
      jobs.push({ scenarioId, marketRegime: 'hot_market', seed });
    }
    for (const scenarioId of freezeScenarios) {
      jobs.push({ scenarioId, marketRegime: 'hiring_freeze', seed });
    }
  }

  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const callsPerRun = WEEKS / BLOCK_WEEKS + 2;
  console.log(
    `[sweep] Starting v3 De-Biased Monte Carlo Sweep: ${jobs.length} runs (${SEEDS} seeds × [6 hot + 2 freeze] × ${WEEKS}w, ${callsPerRun} calls/run) | mode=${MODE} | model=${MODEL} | rpm=${RPM_LIMIT}`
  );

  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < jobs.length && !globalUsage.budgetExceeded) {
      const idx = cursor++;
      const job = jobs[idx];
      try {
        const trial = await runSingleTrial({
          ai,
          scenarioId: job.scenarioId,
          marketRegime: job.marketRegime,
          seed: job.seed,
        });
        results.push(trial);
        const spent = estimateUsd(globalUsage.promptTokens, globalUsage.outputTokens, MODEL);
        console.log(
          `[sweep] (${results.length}/${jobs.length}) ${job.scenarioId}[${job.marketRegime === 'hiring_freeze' ? 'FREEZE' : 'HOT'}] #${job.seed} | quits=${trial.overallQuitRatePct.toFixed(
            1
          )}% | trap=${trial.disengagedRatePct.toFixed(1)}% | perf=${trial.performativeSharePct.toFixed(
            1
          )}% | game=${trial.metricGamingSharePct.toFixed(1)}% | misalloc=${trial.ceoMisallocationRatePct.toFixed(
            0
          )}% | spent=$${spent.toFixed(4)}`
        );
      } catch (err) {
        console.error(`[sweep] FAILED ${job.scenarioId}[${job.marketRegime}] #${job.seed}:`, err.message);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, () => worker()));

  if (results.length === 0) {
    console.error('[sweep] Zero completed runs; refusing to overwrite existing dataset.');
    process.exit(1);
  }

  const durationSec = Number(((Date.now() - t0) / 1000).toFixed(1));
  const payload = buildPayload(results, startedAt, durationSec);

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2));

  console.log('\n================ v3 DE-BIASED MONTE CARLO SUMMARY ================');
  console.log(
    `Runs: ${payload.meta.totalRuns} (${payload.meta.totalSimulatedWeeks} sim weeks) | Model: ${MODEL} | API Calls: ${payload.meta.totalApiCalls} | Total Cost: $${payload.meta.totalCostUsd.toFixed(4)} | Time: ${durationSec}s`
  );
  for (const scId of scenarioIds) {
    const m = payload.scenarios[scId].metrics;
    console.log(
      `- ${scId.padEnd(16)} | TopQ Loss: ${String(m.topQTotalLossPct.mean).padStart(5)}% | Quits: ${String(m.overallQuitRatePct.mean).padStart(5)}% | Trap: ${String(m.disengagedRatePct.mean).padStart(5)}% | Game: ${String(m.metricGamingSharePct.mean).padStart(5)}% | Misalloc: ${String(m.ceoMisallocationRatePct.mean).padStart(5)}%`
    );
  }
  console.log(
    `\nRegime Elasticity (RTO + Layoff): HOT MARKET quits=${payload.regimeComparison.hotMarket.overallQuitRatePct.mean}% / trapped=${payload.regimeComparison.hotMarket.disengagedRatePct.mean}%  vs.  HIRING FREEZE quits=${payload.regimeComparison.hiringFreeze.overallQuitRatePct.mean}% / trapped=${payload.regimeComparison.hiringFreeze.disengagedRatePct.mean}%`
  );
  console.log('\nSim vs. Real-World Benchmarks:');
  for (const c of payload.realWorldComparisons) {
    console.log(`  [${c.alignment}] ${c.claim} -> ${c.simObserved}`);
  }
  console.log(`\nSaved dataset to: ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error('[sweep] Fatal error:', err);
  process.exit(1);
});
