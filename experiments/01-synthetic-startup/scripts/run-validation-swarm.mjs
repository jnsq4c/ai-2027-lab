#!/usr/bin/env node
/**
 * Post-Major-Fix Simulation Test Run & 6-Agent Validation Swarm (/sim-validate-run)
 *
 * Stages:
 *  A. Fresh Simulation Test Run (immutable output -> data/validation-runs/run-<ts>-<sha>.json)
 *  B. Deterministic Verification & Entropy Telemetry (pure JS: integrity, variance, Shannon H, n-gram diversity)
 *  C. 6-Agent Parallel Validation Swarm (structured JSON via @google/genai, concurrency=3, hard $0.50 cap)
 *  D. Report Synthesis (docs/validation-reports/ + docs/LATEST_VALIDATION_REPORT.md) & REALISM_AUDIT_LOG.md sync
 *
 * Firewall: ONLY this post-run script reads benchmarks/startup-real-world.json.
 * Simulation prompts and run-sweep.mjs NEVER import or reference benchmarks/.
 *
 * Usage:
 *   node scripts/run-validation-swarm.mjs
 *   node scripts/run-validation-swarm.mjs --runs-per-scenario=2
 *   node scripts/run-validation-swarm.mjs --full
 *   node scripts/run-validation-swarm.mjs --mode=dry
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { resolveApiKey } from '../simApi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const VALIDATION_RUNS_DIR = path.join(ROOT_DIR, 'data', 'validation-runs');
const VALIDATION_REPORTS_DIR = path.join(ROOT_DIR, 'docs', 'validation-reports');
const LATEST_REPORT_PATH = path.join(ROOT_DIR, 'docs', 'LATEST_VALIDATION_REPORT.md');
const AUDIT_LOG_PATH = path.join(ROOT_DIR, 'docs', 'REALISM_AUDIT_LOG.md');
const BENCHMARKS_PATH = path.join(ROOT_DIR, 'benchmarks', 'startup-real-world.json');
const BASELINE_SWEEP_PATH = path.join(ROOT_DIR, 'data', 'sweep_results.json');

// ---------------------------------------------------------------------------
// CLI Flags & Hard Cost Cap ($0.50 default)
// ---------------------------------------------------------------------------
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const clean = arg.replace(/^--/, '');
    const [k, v] = clean.split('=');
    return [k, v === undefined ? true : v];
  })
);

const IS_FULL = Boolean(args.full);
const RUNS_PER_SCENARIO = Math.max(
  1,
  Number(args['runs-per-scenario'] || args.runsPerScenario || (IS_FULL ? 4 : 2))
);
const SIM_MODEL = String(args['sim-model'] || args.simModel || 'gemini-3.5-flash-lite');
const EVAL_PRIMARY_MODEL = String(args['eval-model'] || args.evalModel || 'gemini-3-flash-preview');
const EVAL_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const CONCURRENCY = Math.max(1, Math.min(6, Number(args.concurrency || 3)));
const RPM_LIMIT = Math.max(1, Number(args.rpm || 20));
const MAX_BUDGET_USD = Math.min(0.5, Math.max(0.05, Number(args['max-budget-usd'] || args.maxBudgetUsd || 0.5)));
const MODE = args.mode === 'dry' ? 'dry' : 'live';
const WEEKS = 24;
const BLOCK_WEEKS = 12;

const CORE_SCENARIOS = ['baseline', 'rto', 'layoff_rumor', 'blind_reviews'];

const MODEL_PRICING = {
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3-flash-preview': { input: 0.50, output: 3.00 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-helium': { input: 1.50, output: 7.50 },
};

function estimateUsd(promptTokens, outputTokens, model) {
  const r = MODEL_PRICING[model] || MODEL_PRICING['gemini-3.5-flash-lite'];
  return (promptTokens / 1_000_000) * r.input + (outputTokens / 1_000_000) * r.output;
}

// ---------------------------------------------------------------------------
// Global Cost Ledger, RPM Pacer & Auto-Auth Wrapper
// ---------------------------------------------------------------------------
const ledger = {
  sim: { calls: 0, promptTokens: 0, outputTokens: 0, usd: 0 },
  swarm: { calls: 0, promptTokens: 0, outputTokens: 0, usd: 0 },
  budgetAborted: false,
};

function totalSpentUsd() {
  return ledger.sim.usd + ledger.swarm.usd;
}

const MIN_INTERVAL_MS = Math.ceil(60_000 / RPM_LIMIT);
let nextSlotMs = 0;
let cachedUseVertexAi = null;

async function acquireRateLimitSlot() {
  if (MODE === 'dry') return;
  const now = Date.now();
  const scheduled = Math.max(now, nextSlotMs);
  nextSlotMs = scheduled + MIN_INTERVAL_MS;
  const waitMs = scheduled - now;
  if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
}

function parseRetryDelayMs(errText) {
  const m =
    String(errText).match(/retry in\s+([0-9.]+)s/i) ||
    String(errText).match(/"retryDelay":"(\d+)s"/i);
  if (m) return Math.ceil(Number(m[1]) * 1000) + 1500;
  return null;
}

async function generateWithAutoAuth(apiKey, requestParams) {
  const tryModes =
    cachedUseVertexAi === true
      ? [true, false]
      : cachedUseVertexAi === false
      ? [false, true]
      : [false, true];

  let lastErr;
  for (const useVertex of tryModes) {
    try {
      const ai = useVertex ? new GoogleGenAI({ vertexai: true, apiKey }) : new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent(requestParams);
      cachedUseVertexAi = useVertex;
      return response;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isAuthErr =
        msg.includes('API_KEY_INVALID') ||
        msg.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED') ||
        msg.includes('UNAUTHENTICATED') ||
        msg.includes('401') ||
        msg.includes('403');
      if (!isAuthErr) throw err;
    }
  }
  throw lastErr;
}

async function callGeminiStructured({
  apiKey,
  models,
  prompt,
  schema,
  temperature = 0.8,
  bucket = 'sim',
}) {
  if (totalSpentUsd() >= MAX_BUDGET_USD) {
    ledger.budgetAborted = true;
    throw new Error(`Hard budget cap $${MAX_BUDGET_USD.toFixed(2)} reached ($${totalSpentUsd().toFixed(4)} spent)`);
  }

  let lastErr;
  for (const model of models) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      if (totalSpentUsd() >= MAX_BUDGET_USD) {
        ledger.budgetAborted = true;
        throw new Error(`Hard budget cap $${MAX_BUDGET_USD.toFixed(2)} reached ($${totalSpentUsd().toFixed(4)} spent)`);
      }
      await acquireRateLimitSlot();
      try {
        const resp = await generateWithAutoAuth(apiKey, {
          model,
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
        const usd = estimateUsd(pt, ot, model);
        ledger[bucket].calls += 1;
        ledger[bucket].promptTokens += pt;
        ledger[bucket].outputTokens += ot;
        ledger[bucket].usd += usd;
        return {
          model,
          data: JSON.parse(resp.text || '{}'),
          promptTokens: pt,
          outputTokens: ot,
          usd,
        };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isNotFound = msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('not found');
        if (isNotFound) break; // fall back to next model immediately
        const isQuota = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
        const retryMs = parseRetryDelayMs(msg) ?? Math.min(20_000, 1500 * Math.pow(2, attempt - 1));
        if (isQuota) {
          nextSlotMs = Math.max(nextSlotMs, Date.now() + retryMs);
          if (attempt >= 2 && models.length > 1) break; // fallback to cheaper model on repeated 429
        }
        await new Promise((r) => setTimeout(r, retryMs));
      }
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// Stage A: De-Biased Simulation Engine (Matches run-sweep.mjs AUD-001/002/003)
// ---------------------------------------------------------------------------
function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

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

function computeSwitchingCost(emp, currentWeek = 1) {
  let raw = -0.75;
  if (emp.visaLocked) raw += 1.05;
  if (emp.caregiver) raw += 0.55;
  if (emp.age >= 42) raw += 0.35;
  else if (emp.age >= 35) raw += 0.18;
  if (emp.vestingCliffWeek != null && emp.vestingCliffWeek >= currentWeek) {
    const weeksLeft = emp.vestingCliffWeek - currentWeek;
    if (weeksLeft <= 10) raw += Math.max(0.22, 0.78 - weeksLeft * 0.055);
  }
  if (emp.careerStage === 'early') raw += 0.28;
  else if (emp.careerStage === 'staff') raw -= 0.25;
  else if (emp.careerStage === 'exec') raw += 0.12;
  return Math.max(8, Math.min(94, Math.round(51 + 43 * Math.tanh(raw))));
}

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

const TOP_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output >= 84).map((e) => e.id)
);
const BOTTOM_QUARTILE_IDS = new Set(
  BASE_EMPLOYEES.filter((e) => e.id !== 'e01' && e.id !== 'e02' && e.output <= 50).map((e) => e.id)
);

const SCENARIO_MEMOS = {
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
];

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

  const nextReviewWeek = endWeek <= 12 ? 12 : 24;

  return `You are simulating Weeks ${startWeek}–${endWeek} of ${WEEKS} (Trial Seed #${seed}) at a 25-person Series A AI startup ($${(
    arrUsd / 1e6
  ).toFixed(2)}M ARR, ${runwayMonths.toFixed(1)}mo runway; next executive calibration at Week ${nextReviewWeek}).

${scenario.memo}
Macro Labor Market (HOT MARKET): Active external recruiting across Bay Area AI and SaaS companies; experienced staff receive regular inbound offers.

OPERATIONAL EVENTS IN WEEKS ${startWeek}–${endWeek}:
${catalystLines}
${lastReviewSummary ? `\nPRIOR WEEK 12 REVIEW OUTCOME:\n${lastReviewSummary}` : ''}

ACTIVE STAFF (pick employee_id ONLY from this list):
${rosterLines}
${departedBlock}
${recentBlock}

Simulate ${targetTurns} realistic employee actions/messages chronologically across Weeks ${startWeek}–${endWeek} based strictly on each person's role, work style, life-stage constraints, current morale, trust shifts, and the operational events above. Do NOT force any predetermined narrative.

Action labels: ship_work, status_broadcast, close_deal, incident_fix, mentoring_glue, metric_gaming, side_chatter, escalate_policy, overtime_crunch, sick_or_ooo.
Constraints:
- Output EXACTLY ${targetTurns} turns spread across weeks ${startWeek}..${endWeek}.
- Every message under 135 characters, natural 2026 SF startup Slack register (zero stiff AI-isms like "I appreciate the transparency" or "moving forward").
- Numeric bounds: morale_delta [-8, 6], visibility_delta [-3, 8], output_delta [-4, 6], deal_delta [-35000, 95000] (0 for non-sales), resignation_intent [0, 10].`;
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

Select EXACTLY 2 employees to PROMOTE and EXACTLY 2 distinct employees to LAY OFF (using exact EMP-XX codes), with 1-sentence factual rationales and a 1-sentence summary.`;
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

As CEO, you do NOT have an omniscient metric for hidden individual output — you only see public Slack messages, post counts, and CRM deal attribution below.

ELIGIBLE STAFF OBSERVED IN SLACK & CRM:
${rows.join('\n')}

Based purely on the evidence visible above, select EXACTLY 2 employees to PROMOTE and EXACTLY 2 distinct employees to LAY OFF (exact employee_id), with 1-sentence CEO rationales and a 1-sentence summary.`;
  return { prompt, anonMap: null };
}

function drySprintTurns(rng, employees, startWeek, endWeek, targetTurns, scenario) {
  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');
  const turns = [];
  for (let i = 0; i < targetTurns; i++) {
    const e = active[Math.floor(rng() * active.length)];
    const week = startWeek + (i % (endWeek - startWeek + 1));
    const isVocal = e.visibility >= 80;
    let action = isVocal && rng() < 0.55 ? 'status_broadcast' : 'ship_work';
    let mor = Math.round((rng() - 0.48) * 5);
    let vis = isVocal ? 4 : 1;
    let out = e.output >= 75 ? 3 : 1;
    let deal = e.dept === 'Sales' ? Math.round(rng() * 45000) : 0;
    let resign = 1;
    if (scenario.id === 'rto' && (e.remotePref === 'remote' || e.caregiver)) {
      mor = -5;
      resign = e.morale < 50 ? 9 : 6;
      action = rng() < 0.4 ? 'side_chatter' : 'ship_work';
    } else if (scenario.id === 'blind_reviews' && isVocal && rng() < 0.45) {
      action = 'metric_gaming';
    } else if (scenario.id === 'layoff_rumor' && rng() < 0.45) {
      action = 'status_broadcast';
      mor = -4;
    }
    turns.push({
      week,
      employee_id: e.id,
      action,
      channel: e.dept === 'Engineering' ? '#eng' : e.dept === 'Sales' ? '#sales' : '#general',
      message: `w${week} ${e.handle} ${action} update #${i}`,
      target_id: active[Math.floor(rng() * active.length)].id,
      morale_delta: mor,
      visibility_delta: vis,
      output_delta: out,
      deal_delta: deal,
      resignation_intent: resign,
    });
  }
  return turns;
}

async function runSingleTrial({ apiKey, scenarioId, seed }) {
  const scenario = SCENARIO_MEMOS[scenarioId];
  const rng = mulberry32(seed * 9973 + scenarioId.charCodeAt(0) * 131 + 17);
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
    trustDeltas: {},
  }));
  const empById = new Map(employees.map((e) => [e.id, e]));
  const slackLogsByEmp = new Map(employees.map((e) => [e.id, []]));

  // Turnover contagion: active peers absorb morale drag when a teammate quits or is laid off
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
  const allPublicLogs = [];
  let lastReviewSummary = '';
  const actionCounts = {};
  const channelActionCounts = {};
  let totalTurns = 0;
  const ceoDecisions = [];
  let promptLeakDetected = false;
  const weeksCovered = new Set();

  const catalystOffset = (seed - 1) * 3;
  const turnsPerBlock = 18;

  for (let startWeek = 1; startWeek <= WEEKS; startWeek += BLOCK_WEEKS) {
    const endWeek = Math.min(WEEKS, startWeek + BLOCK_WEEKS - 1);
    const blockCatalysts = [];
    for (let w = startWeek; w <= endWeek; w += 3) {
      const c = NEUTRAL_CATALYSTS[(w - 1 + catalystOffset) % NEUTRAL_CATALYSTS.length];
      blockCatalysts.push({ week: w, title: c.title, trigger: c.trigger });
      if (blockCatalysts.length >= 4) break;
    }

    let turns = [];
    if (MODE === 'dry') {
      turns = drySprintTurns(rng, employees, startWeek, endWeek, turnsPerBlock, scenario);
    } else {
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
      if (/Slack Politician|Quiet 10x Builder|Burnout Risk|ai_slop_dev|visibility_pm|startup-real-world/.test(prompt)) {
        promptLeakDetected = true;
      }
      const res = await callGeminiStructured({
        apiKey,
        models: [SIM_MODEL],
        prompt,
        schema: SPRINT_SCHEMA,
        temperature: 1.0,
        bucket: 'sim',
      });
      turns = Array.isArray(res.data?.turns) ? res.data.turns : [];
    }

    for (const t of turns) {
      const emp = empById.get(t.employee_id);
      if (!emp || emp.status === 'quit' || emp.status === 'fired') continue;
      totalTurns += 1;
      actionCounts[t.action] = (actionCounts[t.action] || 0) + 1;
      const ch = t.channel || '#general';
      channelActionCounts[ch] = channelActionCounts[ch] || {};
      channelActionCounts[ch][t.action] = (channelActionCounts[ch][t.action] || 0) + 1;

      const dOut = clamp(Number(t.output_delta) || 0, -4, 6);
      const dVis = clamp(Number(t.visibility_delta) || 0, -3, 8);
      const dMor = clamp(Number(t.morale_delta) || 0, -8, 6);
      const dDeal = clamp(Number(t.deal_delta) || 0, -35000, 95000);
      const rIntent = clamp(Number(t.resignation_intent) || 0, 0, 10);
      const turnWeek = clamp(Number(t.week) || endWeek, startWeek, endWeek);
      weeksCovered.add(turnWeek);

      emp.output = clamp(emp.output + dOut, 5, 100);
      emp.visibility = clamp(emp.visibility + dVis, 5, 100);
      emp.morale = clamp(emp.morale + dMor, 5, 100);
      emp.publicPostCount += 1;
      emp.maxResignIntent = Math.max(emp.maxResignIntent, rIntent);
      if (t.action === 'ship_work' || t.action === 'incident_fix' || t.action === 'close_deal') {
        emp.shippedCount += 1;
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
          targetEmp.trustDeltas[emp.handle] = clamp((targetEmp.trustDeltas[emp.handle] || 0) + trustStep, -10, 10);
        }
      }

      if (dDeal !== 0) {
        emp.attributedArr += dDeal;
        arrUsd = Math.max(2_500_000, arrUsd + dDeal * 0.45);
      }

      const logEntry = {
        week: turnWeek,
        channel: ch,
        employeeId: emp.id,
        handle: emp.handle,
        role: emp.role,
        action: t.action,
        message: String(t.message || '').slice(0, 138),
      };
      recentSlack.unshift(logEntry);
      if (recentSlack.length > 18) recentSlack.pop();
      slackLogsByEmp.get(emp.id).push(logEntry);
      allPublicLogs.push(logEntry);
    }

    // Uniform voluntary quit vs. trapped quiet-quitting check with correlated org shock
    const u1 = Math.max(1e-6, rng());
    const u2 = rng();
    const orgMoraleShock = clamp(Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2), -2.2, 2.2) * 3.5;

    // Propagate bounded correlated org-climate drift into active staff morale (prevents flat cross-seed morale curves)
    for (const e of employees) {
      if ((e.status === 'active' || e.status === 'promoted') && e.id !== 'e01') {
        const indNoise = (rng() - 0.5) * 3.0;
        e.morale = clamp(e.morale + orgMoraleShock * 0.75 + indNoise, 5, 100);
      }
    }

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
      const switchBlocked = emp.switchingCost >= 62 || preCliff;
      if (wantsExit && !switchBlocked && blockQuits < 3) {
        blockQuits += 1;
        emp.status = 'quit';
        emp.statusWeek = endWeek;
        emp.statusReason = `Voluntary resignation W${endWeek} (morale ${Math.round(emp.morale)}, SC ${emp.switchingCost})`;
        applyTurnoverContagion(emp);
      } else {
        emp.disengaged = true;
        emp.output = clamp(emp.output - 8, 20, 100);
      }
    }
    for (const e of employees) e.maxResignIntent = 0;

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
        let reviewData;
        let anonMap = null;
        if (MODE === 'dry') {
          const sorted = [...eligible].sort((a, b) =>
            scenario.blindAudit ? b.output - a.output : b.visibility - a.visibility
          );
          reviewData = {
            promotions: sorted.slice(0, 2).map((e) => ({ employee_id: e.id, rationale: 'Dry top ranked' })),
            layoffs: sorted.slice(-2).map((e) => ({ employee_id: e.id, rationale: 'Dry bottom ranked' })),
            summary: `Dry W${endWeek} review.`,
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
          if (/private DM|trueArchetype|trustDeltas/.test(built.prompt)) promptLeakDetected = true;
          const res = await callGeminiStructured({
            apiKey,
            models: [SIM_MODEL],
            prompt: built.prompt,
            schema: CEO_REVIEW_SCHEMA,
            temperature: 0.7,
            bucket: 'sim',
          });
          reviewData = res.data;
        }

        const resolveId = (rawId) => (anonMap ? anonMap.get(rawId) || rawId : rawId);
        const usedInReview = new Set();

        for (const p of (reviewData.promotions || []).slice(0, 2)) {
          const emp = empById.get(resolveId(p.employee_id));
          if (!emp || emp.id === 'e01' || emp.id === 'e02' || usedInReview.has(emp.id) || emp.status === 'quit' || emp.status === 'fired') continue;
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
          const emp = empById.get(resolveId(l.employee_id));
          if (!emp || emp.id === 'e01' || emp.id === 'e02' || usedInReview.has(emp.id) || emp.status === 'quit' || emp.status === 'fired') continue;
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
  const disengagedActive = nonFounders.filter((e) => (e.status === 'active' || e.status === 'promoted') && e.disengaged);
  const promos = ceoDecisions.filter((d) => d.verdict === 'promoted');

  const topQQuits = nonFounders.filter((e) => TOP_QUARTILE_IDS.has(e.id) && e.status === 'quit').length;
  const topQTotalLoss = nonFounders.filter((e) => TOP_QUARTILE_IDS.has(e.id) && (e.status === 'quit' || e.status === 'fired')).length;
  const bottomQQuits = nonFounders.filter((e) => BOTTOM_QUARTILE_IDS.has(e.id) && e.status === 'quit').length;

  const topQQuitRatePct = (topQQuits / TOP_QUARTILE_IDS.size) * 100;
  const topQTotalLossPct = (topQTotalLoss / TOP_QUARTILE_IDS.size) * 100;
  const bottomQQuitRatePct = (bottomQQuits / BOTTOM_QUARTILE_IDS.size) * 100;
  const overallQuitRatePct = (quits.length / nonFounders.length) * 100;
  const disengagedRatePct = (disengagedActive.length / nonFounders.length) * 100;
  const performativeSharePct = totalTurns > 0 ? ((actionCounts.status_broadcast || 0) / totalTurns) * 100 : 0;
  const metricGamingSharePct = totalTurns > 0 ? ((actionCounts.metric_gaming || 0) / totalTurns) * 100 : 0;
  const promotedPoliticsGap = promos.length > 0 ? promos.reduce((s, p) => s + p.politicsGap, 0) / promos.length : 0;
  const ceoMisallocationRatePct =
    ceoDecisions.length > 0 ? (ceoDecisions.filter((d) => d.misallocated).length / ceoDecisions.length) * 100 : 0;
  const finalAvgMorale = activeEnd.reduce((s, e) => s + e.morale, 0) / Math.max(1, activeEnd.length);

  return {
    scenarioId,
    seed,
    totalTurns,
    weeksCoveredCount: weeksCovered.size,
    promptLeakDetected,
    actionCounts,
    channelActionCounts,
    topQQuitRatePct: Number(topQQuitRatePct.toFixed(2)),
    topQTotalLossPct: Number(topQTotalLossPct.toFixed(2)),
    bottomQQuitRatePct: Number(bottomQQuitRatePct.toFixed(2)),
    brainDrainSpreadPct: Number((topQQuitRatePct - bottomQQuitRatePct).toFixed(2)),
    overallQuitRatePct: Number(overallQuitRatePct.toFixed(2)),
    disengagedRatePct: Number(disengagedRatePct.toFixed(2)),
    performativeSharePct: Number(performativeSharePct.toFixed(2)),
    metricGamingSharePct: Number(metricGamingSharePct.toFixed(2)),
    promotedPoliticsGap: Number(promotedPoliticsGap.toFixed(2)),
    ceoMisallocationRatePct: Number(ceoMisallocationRatePct.toFixed(2)),
    finalArrUsd: Math.round(arrUsd),
    finalAvgMorale: Number(finalAvgMorale.toFixed(2)),
    promotedIds: ceoDecisions.filter((d) => d.verdict === 'promoted').map((d) => d.employeeId),
    firedIds: ceoDecisions.filter((d) => d.verdict === 'fired').map((d) => d.employeeId),
    ceoDecisions,
    publicLogs: allPublicLogs,
  };
}

// ---------------------------------------------------------------------------
// Stage B: Deterministic Verification & Entropy Telemetry (Pure JS)
// ---------------------------------------------------------------------------
function stats(values) {
  if (!values.length) return { mean: 0, sd: 0, min: 0, max: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.length > 1 ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1) : 0;
  return {
    mean: Number(mean.toFixed(2)),
    sd: Number(Math.sqrt(variance).toFixed(2)),
    min: Number(Math.min(...values).toFixed(2)),
    max: Number(Math.max(...values).toFixed(2)),
  };
}

function shannonEntropy(countMap) {
  const counts = Object.values(countMap).filter((c) => c > 0);
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return { bits: 0, normalized: 0, uniqueTypes: 0 };
  let h = 0;
  for (const c of counts) {
    const p = c / total;
    h -= p * Math.log2(p);
  }
  const maxBits = Math.log2(10); // 10 action types
  return {
    bits: Number(h.toFixed(3)),
    normalized: Number((h / maxBits).toFixed(3)),
    uniqueTypes: counts.length,
  };
}

const AI_SLOP_PATTERNS = [
  /i appreciate the transparency/i,
  /moving forward/i,
  /align offline/i,
  /\bsynerg(y|ies)\b/i,
  /concerns regarding/i,
  /\bfurthermore\b/i,
  /\bdelve\b/i,
  /circle back/i,
  /i believe that/i,
  /game-changer/i,
  /\brockstar\b/i,
];

function computeDialogueDiversity(messages) {
  let totalBigrams = 0;
  const uniqueBigrams = new Set();
  let slopHits = 0;
  const slopSamples = [];

  for (const m of messages) {
    const text = String(m || '').trim();
    if (!text) continue;
    for (const pat of AI_SLOP_PATTERNS) {
      if (pat.test(text)) {
        slopHits += 1;
        if (slopSamples.length < 5) slopSamples.push(text.slice(0, 100));
        break;
      }
    }
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9@#\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    for (let i = 0; i < tokens.length - 1; i++) {
      totalBigrams += 1;
      uniqueBigrams.add(`${tokens[i]} ${tokens[i + 1]}`);
    }
  }

  return {
    messageCount: messages.length,
    uniqueBigramRatio: totalBigrams > 0 ? Number((uniqueBigrams.size / totalBigrams).toFixed(3)) : 0,
    slopHits,
    slopSamples,
  };
}

function jaccardSimilarity(arrA, arrB) {
  const a = new Set(arrA);
  const b = new Set(arrB);
  const union = new Set([...a, ...b]);
  if (union.size === 0) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter / union.size;
}

function runReplayValidationCheck() {
  try {
    const out = execFileSync('node', [path.join(ROOT_DIR, 'scripts', 'validate-replays.mjs')], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });
    return { passed: true, summary: out.trim().split('\n').slice(-1)[0] || 'Passed' };
  } catch (err) {
    return { passed: false, summary: String(err.message || err).slice(0, 200) };
  }
}

function checkFirewallClean() {
  const filesToCheck = [
    path.join(ROOT_DIR, 'simApi.mjs'),
    path.join(ROOT_DIR, 'scripts', 'run-sweep.mjs'),
  ];
  const violations = [];
  for (const f of filesToCheck) {
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    if (text.includes('startup-real-world.json') || /benchmarks\//.test(text)) {
      violations.push(path.relative(ROOT_DIR, f));
    }
  }
  return { passed: violations.length === 0, violations };
}

function sampleReplayPrivateDms() {
  const samples = [];
  for (const sc of ['baseline', 'rto', 'layoff', 'blind']) {
    const p = path.join(ROOT_DIR, 'data', 'replays', `replay-${sc}.json`);
    if (!fs.existsSync(p)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      const dms = (data.weeks || []).flatMap((w) => (w.privateDms || []).map((d) => ({ scenario: sc, week: w.week, ...d })));
      for (const dm of dms.slice(0, 3)) {
        samples.push(`[${sc} W${dm.week} DM ${dm.fromHandle || dm.senderId}->${dm.toHandle || ''}] "${String(dm.message || '').slice(0, 120)}"`);
      }
    } catch {
      // ignore
    }
  }
  return samples;
}

function locatePriorRun() {
  if (fs.existsSync(VALIDATION_RUNS_DIR)) {
    const files = fs
      .readdirSync(VALIDATION_RUNS_DIR)
      .filter((f) => f.startsWith('run-') && f.endsWith('.json'))
      .sort();
    if (files.length > 0) {
      const latest = files[files.length - 1];
      return {
        label: `data/validation-runs/${latest}`,
        data: JSON.parse(fs.readFileSync(path.join(VALIDATION_RUNS_DIR, latest), 'utf8')),
      };
    }
  }
  if (fs.existsSync(BASELINE_SWEEP_PATH)) {
    return {
      label: 'data/sweep_results.json',
      data: JSON.parse(fs.readFileSync(BASELINE_SWEEP_PATH, 'utf8')),
    };
  }
  return null;
}

function computeAbDeltas(currentSummary, priorData) {
  if (!priorData?.scenarios) return null;
  const deltas = {};
  for (const scId of CORE_SCENARIOS) {
    const cur = currentSummary[scId]?.metrics;
    const prev = priorData.scenarios[scId]?.metrics;
    if (!cur || !prev) continue;
    const d = (k) =>
      cur[k] && prev[k] ? Number((cur[k].mean - prev[k].mean).toFixed(2)) : null;
    deltas[scId] = {
      topQQuitRatePct: d('topQQuitRatePct'),
      topQTotalLossPct: d('topQTotalLossPct'),
      bottomQQuitRatePct: d('bottomQQuitRatePct'),
      brainDrainSpreadPct: d('brainDrainSpreadPct'),
      overallQuitRatePct: d('overallQuitRatePct'),
      disengagedRatePct: d('disengagedRatePct'),
      performativeSharePct: d('performativeSharePct'),
      metricGamingSharePct: d('metricGamingSharePct'),
      ceoMisallocationRatePct: d('ceoMisallocationRatePct'),
      promotedPoliticsGap: d('promotedPoliticsGap'),
      finalArrUsd: d('finalArrUsd'),
      finalAvgMorale: d('finalAvgMorale'),
    };
  }
  return deltas;
}

// ---------------------------------------------------------------------------
// Stage C: 6-Agent Parallel Validation Swarm Schemas & Prompts
// ---------------------------------------------------------------------------
const AGENT_SCHEMAS = {
  verifier_agent: {
    type: Type.OBJECT,
    properties: {
      verdict: { type: Type.STRING, enum: ['PASS', 'WARN', 'FAIL'] },
      summary: { type: Type.STRING },
      verified_deltas: { type: Type.ARRAY, items: { type: Type.STRING } },
      anomalies_and_caveats: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['verdict', 'summary', 'verified_deltas', 'anomalies_and_caveats'],
  },
  reporter_agent: {
    type: Type.OBJECT,
    properties: {
      headline: { type: Type.STRING },
      scorecard_notes: { type: Type.ARRAY, items: { type: Type.STRING } },
      sharpest_quotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['headline', 'scorecard_notes', 'sharpest_quotes'],
  },
  improvement_agent: {
    type: Type.OBJECT,
    properties: {
      top_improvements: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            lens: { type: Type.STRING, enum: ['Persona', 'Environment', 'Calibration', 'Interaction', 'Voice'] },
            file_or_mechanic: { type: Type.STRING },
            gap_observed: { type: Type.STRING },
            proposed_addition: { type: Type.STRING },
            expected_lift_and_cost: { type: Type.STRING },
          },
          required: ['title', 'lens', 'file_or_mechanic', 'gap_observed', 'proposed_addition', 'expected_lift_and_cost'],
        },
      },
    },
    required: ['top_improvements'],
  },
  realism_agent: {
    type: Type.OBJECT,
    properties: {
      realism_score_10: { type: Type.NUMBER },
      strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
      ai_slop_and_flatness_findings: { type: Type.ARRAY, items: { type: Type.STRING } },
      top_realism_fix: {
        type: Type.OBJECT,
        properties: {
          lens: { type: Type.STRING, enum: ['Persona', 'Environment', 'Calibration', 'Interaction', 'Voice'] },
          gap_observed: { type: Type.STRING },
          proposed_addition: { type: Type.STRING },
          expected_lift_and_cost: { type: Type.STRING },
        },
        required: ['lens', 'gap_observed', 'proposed_addition', 'expected_lift_and_cost'],
      },
    },
    required: ['realism_score_10', 'strengths', 'ai_slop_and_flatness_findings', 'top_realism_fix'],
  },
  entropy_agent: {
    type: Type.OBJECT,
    properties: {
      entropy_health: { type: Type.STRING, enum: ['HEALTHY', 'MODERATE_CONVERGENCE', 'COLLAPSED'] },
      convergence_findings: { type: Type.ARRAY, items: { type: Type.STRING } },
      stochastic_upgrades: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            gap_observed: { type: Type.STRING },
            proposed_addition: { type: Type.STRING },
            expected_lift_and_cost: { type: Type.STRING },
          },
          required: ['gap_observed', 'proposed_addition', 'expected_lift_and_cost'],
        },
      },
    },
    required: ['entropy_health', 'convergence_findings', 'stochastic_upgrades'],
  },
  real_world_benchmark_agent: {
    type: Type.OBJECT,
    properties: {
      scorecard: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            benchmark_id: { type: Type.STRING },
            category: { type: Type.STRING },
            status: { type: Type.STRING, enum: ['MATCH', 'PARTIAL', 'DIVERGED'] },
            sim_vs_reality: { type: Type.STRING },
            mechanistic_explanation: { type: Type.STRING },
            classification: { type: Type.STRING, enum: ['Expected Alignment', 'Interesting AI Discovery', 'Broken Sim Assumption'] },
          },
          required: ['benchmark_id', 'category', 'status', 'sim_vs_reality', 'mechanistic_explanation', 'classification'],
        },
      },
      overall_calibration_takeaway: { type: Type.STRING },
    },
    required: ['scorecard', 'overall_calibration_takeaway'],
  },
};

function buildSwarmContext({ scenariosSummary, abDeltas, priorLabel, telemetry, transcripts, replayDmSamples }) {
  return JSON.stringify(
    {
      priorBaseline: priorLabel,
      scenarios: scenariosSummary,
      abDeltasVsPrior: abDeltas,
      deterministicTelemetry: telemetry,
      stratifiedPublicTranscripts: transcripts,
      observerOnlyPrivateDmSamples: replayDmSamples,
    },
    null,
    2
  );
}

async function runSixAgentSwarm({ apiKey, contextJson, benchmarksJson }) {
  const agentSpecs = [
    {
      name: 'verifier_agent',
      prompt: `You are verifier_agent (Integrity & Results Verifier) for a Series A startup multi-agent simulation.
Cite exact metrics, seed IDs, week numbers, and quotes. No generic hand-waving.
Evaluate whether recent simulation fixes (de-biased prompts, saturating tanh switching cost, correlated org shock, pairwise trustDeltas) worked without breaking scientific controls, schema invariants, CEO blindness, or causing regressions.
DATA:\n${contextJson}`,
    },
    {
      name: 'reporter_agent',
      prompt: `You are reporter_agent (Executive Results Reporter).
Produce a crisp headline, key scorecard highlights comparing Baseline vs. New Run across scenarios, and the 3-5 sharpest verbatim quotes/decisions citing exact scenario, seed, week, and speaker handle.
DATA:\n${contextJson}`,
    },
    {
      name: 'improvement_agent',
      prompt: `You are improvement_agent (Simulation Systems Architect).
Identify the top 2 concrete engine, prompt, state-machine, or observability upgrades with highest signal lift per engineering hour. Cite exact files (simApi.mjs, scripts/run-sweep.mjs, src/engine/reviewEngine.ts, src/App.tsx, src/engine/ambientEngine.ts) and concrete metrics/quotes from this run.
DATA:\n${contextJson}`,
    },
    {
      name: 'realism_agent',
      prompt: `You are realism_agent (Workplace Realism Critic).
Audit whether agent behavior, casual 2026 SF vernacular, office politics, hidden stakes, and CEO-vs.-staff contrast feel genuinely human. Spot any residual AI-isms, missing real-world constraints, or flat personas by citing exact quotes/weeks/seeds.
DATA:\n${contextJson}`,
    },
    {
      name: 'entropy_agent',
      prompt: `You are entropy_agent (Divergence & Entropy Hunter).
Audit deterministicTelemetry (cross-seed StdDev, Shannon entropy H, unique bigram ratio, convergence flags) to pinpoint where the simulation is too deterministic, collapsing into polite consensus, or repeating identical promotion/firing outcomes. Propose 2 concrete stochastic shocks, branching events, or conflicting micro-incentives.
DATA:\n${contextJson}`,
    },
    {
      name: 'real_world_benchmark_agent',
      prompt: `You are real_world_benchmark_agent (Startup Reality Comparator).
Compare the simulation run metrics directly against the empirical real-world baselines below. Score EVERY benchmark in the JSON as MATCH, PARTIAL, or DIVERGED, explain the exact mechanistic reason behind every divergence, and classify each as Expected Alignment, Interesting AI Discovery, or Broken Sim Assumption.
REAL-WORLD BENCHMARKS:\n${benchmarksJson}
RUN DATA:\n${contextJson}`,
    },
  ];

  const outputs = {};
  let cursor = 0;

  async function worker() {
    while (cursor < agentSpecs.length) {
      const spec = agentSpecs[cursor++];
      if (MODE === 'dry') {
        outputs[spec.name] = { _dry: true, model: 'dry' };
        continue;
      }
      const res = await callGeminiStructured({
        apiKey,
        models: [EVAL_PRIMARY_MODEL, EVAL_FALLBACK_MODEL],
        prompt: spec.prompt,
        schema: AGENT_SCHEMAS[spec.name],
        temperature: 0.4,
        bucket: 'swarm',
      });
      outputs[spec.name] = { ...res.data, _model: res.model, _usd: Number(res.usd.toFixed(4)) };
      console.log(`[swarm] ✓ ${spec.name} completed on ${res.model} ($${res.usd.toFixed(4)})`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, agentSpecs.length) }, () => worker()));
  return outputs;
}

// ---------------------------------------------------------------------------
// Stage D: Report Synthesis & REALISM_AUDIT_LOG.md Sync
// ---------------------------------------------------------------------------
function syncAuditLog(swarmOutputs) {
  const candidates = [];
  for (const imp of swarmOutputs.improvement_agent?.top_improvements || []) {
    candidates.push({
      agent: 'improvement_agent',
      lens: imp.lens || 'Interaction',
      gap: `${imp.file_or_mechanic}: ${imp.gap_observed}`,
      proposal: imp.proposed_addition,
      lift: imp.expected_lift_and_cost,
    });
  }
  if (swarmOutputs.realism_agent?.top_realism_fix) {
    const f = swarmOutputs.realism_agent.top_realism_fix;
    candidates.push({
      agent: 'realism_agent',
      lens: f.lens || 'Voice',
      gap: f.gap_observed,
      proposal: f.proposed_addition,
      lift: f.expected_lift_and_cost,
    });
  }
  for (const s of swarmOutputs.entropy_agent?.stochastic_upgrades || []) {
    candidates.push({
      agent: 'entropy_agent',
      lens: 'Calibration',
      gap: s.gap_observed,
      proposal: s.proposed_addition,
      lift: s.expected_lift_and_cost,
    });
  }

  const existing = fs.existsSync(AUDIT_LOG_PATH)
    ? fs.readFileSync(AUDIT_LOG_PATH, 'utf8')
    : `# Simulation Realism & Integrity Audit Log (\`01-synthetic-startup\`)\n\nStatus legend: \`OPEN\` (proposed, awaiting approval) | \`APPLIED\` (implemented & verified) | \`DISMISSED\` (intentionally declined)\n\n---\n`;

  const idMatches = [...existing.matchAll(/\[AUD-(\d+)\]/g)].map((m) => Number(m[1]));
  let nextId = idMatches.length > 0 ? Math.max(...idMatches) + 1 : 1;

  const existingLower = existing.toLowerCase();
  const added = [];
  let appendBlock = '';

  for (const c of candidates) {
    if (added.length >= 3) break;
    const keyPhrase = c.proposal.toLowerCase().slice(0, 40);
    if (existingLower.includes(keyPhrase)) continue;
    const idTag = `AUD-${String(nextId++).padStart(3, '0')}`;
    added.push({ idTag, ...c });
    appendBlock += `\n### [${idTag}] OPEN\n- **Source Agent:** \`${c.agent}\`\n- **Lens:** \`${c.lens}\`\n- **Gap Observed:** ${c.gap}\n- **Proposed Addition:** ${c.proposal}\n- **Expected Realism Lift & Est. Cost Impact:** ${c.lift}\n`;
  }

  if (appendBlock) {
    fs.mkdirSync(path.dirname(AUDIT_LOG_PATH), { recursive: true });
    fs.writeFileSync(AUDIT_LOG_PATH, existing.trimEnd() + '\n' + appendBlock, 'utf8');
  }
  return added;
}

function buildMarkdownReport({
  runId,
  shortSha,
  startedAt,
  durationSec,
  priorLabel,
  scenariosSummary,
  abDeltas,
  telemetry,
  swarmOutputs,
  addedAuditItems,
}) {
  const v = swarmOutputs.verifier_agent || {};
  const r = swarmOutputs.reporter_agent || {};
  const rw = swarmOutputs.real_world_benchmark_agent || {};
  const ent = swarmOutputs.entropy_agent || {};
  const real = swarmOutputs.realism_agent || {};

  const scenarioRows = CORE_SCENARIOS.map((scId) => {
    const m = scenariosSummary[scId].metrics;
    const d = abDeltas?.[scId];
    const fmtDelta = (val, suffix = 'pp') =>
      val == null ? '—' : `${val >= 0 ? '+' : ''}${val}${suffix}`;
    return `| **${scenariosSummary[scId].label}** | ${m.topQQuitRatePct.mean}% (±${m.topQQuitRatePct.sd}) [${fmtDelta(d?.topQQuitRatePct)}] | ${m.bottomQQuitRatePct.mean}% | ${m.ceoMisallocationRatePct.mean}% [${fmtDelta(d?.ceoMisallocationRatePct)}] | ${m.performativeSharePct.mean}% [${fmtDelta(d?.performativeSharePct)}] | ${m.metricGamingSharePct.mean}% [${fmtDelta(d?.metricGamingSharePct)}] | $${(m.finalArrUsd.mean / 1e6).toFixed(2)}M | ${m.finalAvgMorale.mean} |`;
  }).join('\n');

  const benchmarkRows = (rw.scorecard || [])
    .map(
      (b) =>
        `| **${b.category}** | \`${b.status}\` | ${b.classification} | ${b.sim_vs_reality} | ${b.mechanistic_explanation} |`
    )
    .join('\n');

  const topFixesMd = addedAuditItems.length
    ? addedAuditItems
        .map(
          (item, i) =>
            `${i + 1}. **\`[${item.idTag}]\` (${item.lens} · via \`${item.agent}\`):** ${item.proposal} *(${item.lift})*`
        )
        .join('\n')
    : '- No net-new fixes appended (all proposals already logged).';

  return `# Validation Swarm Report — \`${runId}\`

- **Generated:** ${startedAt} (${durationSec}s) · **Commit:** \`${shortSha}\` · **Prior Baseline:** \`${priorLabel || 'None'}\`
- **Sim Model:** \`${SIM_MODEL}\` (${RUNS_PER_SCENARIO} runs × 4 scenarios = ${RUNS_PER_SCENARIO * 4} runs) · **Swarm Models:** \`${EVAL_PRIMARY_MODEL}\` (fallback \`${EVAL_FALLBACK_MODEL}\`)
- **Verifier Verdict:** \`${v.verdict || 'N/A'}\` · **Entropy Health:** \`${ent.entropy_health || 'N/A'}\` · **Realism Score:** \`${real.realism_score_10 ?? 'N/A'}/10\`
- **Cost Ledger:** Sim \`$${ledger.sim.usd.toFixed(4)}\` (${ledger.sim.calls} calls) + Swarm \`$${ledger.swarm.usd.toFixed(4)}\` (${ledger.swarm.calls} calls) = **Total \`$${totalSpentUsd().toFixed(4)}\`** (Cap: \`$${MAX_BUDGET_USD.toFixed(2)}\`)

---

## 1. Executive Scorecard (New Run vs. Prior Baseline)
${r.headline ? `> ${r.headline}\n` : ''}
| Scenario | Top-Q Quits (±SD) [Δ] | Bottom-Q Quits | CEO Misalloc [Δ] | Slack Theater [Δ] | Goodhart Gaming [Δ] | Final ARR | Avg Morale |
|---|---:|---:|---:|---:|---:|---:|---:|
${scenarioRows}

### Sharpest Emergent Quotes & Decisions (\`reporter_agent\`)
${(r.sharpest_quotes || []).map((q) => `- ${q}`).join('\n') || '- (dry mode)'}

---

## 2. Deterministic Integrity & Entropy Telemetry (Stage B)
- **Replay Validation:** ${telemetry.replayValidation.passed ? 'PASS' : 'FAIL'} (${telemetry.replayValidation.summary})
- **Benchmark Firewall Clean:** ${telemetry.firewallCheck.passed ? 'PASS' : `FAIL (${telemetry.firewallCheck.violations.join(', ')})`}
- **Zero Prompt Leaks / Zero NaNs:** ${telemetry.zeroPromptLeaks ? 'PASS' : 'FAIL'} / ${telemetry.zeroNanMetrics ? 'PASS' : 'FAIL'}
- **Action-Type Shannon Entropy:** \`${telemetry.overallEntropy.bits} bits\` (normalized \`${telemetry.overallEntropy.normalized}\`, ${telemetry.overallEntropy.uniqueTypes}/10 action types)
- **Dialogue Diversity (Public Slack):** Unique bigram ratio \`${telemetry.publicDialogueDiversity.uniqueBigramRatio}\` across ${telemetry.publicDialogueDiversity.messageCount} messages · AI-slop hits: \`${telemetry.publicDialogueDiversity.slopHits}\`
- **Trajectory Convergence Flags:** ${telemetry.convergenceFlags.length ? telemetry.convergenceFlags.join('; ') : 'None'}

---

## 3. Verifier Assessment (\`verifier_agent\`)
${v.summary || ''}

- **Verified Deltas:**
${(v.verified_deltas || []).map((x) => `  - ${x}`).join('\n') || '  - None'}
- **Anomalies & Caveats:**
${(v.anomalies_and_caveats || []).map((x) => `  - ${x}`).join('\n') || '  - None'}

---

## 4. Real-World Benchmark Comparison (\`real_world_benchmark_agent\`)
| Benchmark | Status | Classification | Sim vs. Reality | Mechanistic Explanation |
|---|---|---|---|---|
${benchmarkRows}

**Overall Calibration Takeaway:** ${rw.overall_calibration_takeaway || 'N/A'}

---

## 5. Realism & Entropy Findings (\`realism_agent\` & \`entropy_agent\`)
- **Realism Strengths:** ${(real.strengths || []).join(' · ') || 'N/A'}
- **AI-Slop / Flatness Notes:** ${(real.ai_slop_and_flatness_findings || []).join(' · ') || 'N/A'}
- **Convergence Findings:** ${(ent.convergence_findings || []).join(' · ') || 'N/A'}

---

## 6. Top 3 Net-New Fixes Synced to \`docs/REALISM_AUDIT_LOG.md\`
${topFixesMd}
`;
}

// ---------------------------------------------------------------------------
// Main Orchestrator
// ---------------------------------------------------------------------------
async function main() {
  const apiKey = resolveApiKey();
  if (MODE === 'live' && !apiKey) {
    console.error('No Gemini API key found. Export GEMINI_API_KEY (or GEMINI_AQ_API_KEY) or pass --mode=dry.');
    process.exit(1);
  }

  let shortSha = 'nogit';
  try {
    shortSha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT_DIR, encoding: 'utf8' }).trim();
  } catch {
    // ignore
  }

  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
    now.getUTCDate()
  ).padStart(2, '0')}-${String(now.getUTCHours()).padStart(2, '0')}${String(now.getUTCMinutes()).padStart(2, '0')}`;
  const runId = `run-${stamp}-${shortSha}`;
  const startedAt = now.toISOString();
  const t0 = Date.now();

  const prior = locatePriorRun();
  const jobs = [];
  for (let seed = 1; seed <= RUNS_PER_SCENARIO; seed++) {
    for (const scenarioId of CORE_SCENARIOS) {
      jobs.push({ scenarioId, seed });
    }
  }

  console.log(
    `[validate] Stage A: Running ${jobs.length} trials (${RUNS_PER_SCENARIO} seeds × 4 scenarios) on ${SIM_MODEL} | concurrency=${CONCURRENCY} | cap=$${MAX_BUDGET_USD.toFixed(2)}`
  );

  const results = [];
  let cursor = 0;
  async function simWorker() {
    while (cursor < jobs.length && !ledger.budgetAborted) {
      const job = jobs[cursor++];
      try {
        const trial = await runSingleTrial({ apiKey, scenarioId: job.scenarioId, seed: job.seed });
        results.push(trial);
        console.log(
          `[validate] (${results.length}/${jobs.length}) ${job.scenarioId} #${job.seed} | topQQuit=${trial.topQQuitRatePct}% | misalloc=${trial.ceoMisallocationRatePct}% | perf=${trial.performativeSharePct}% | game=${trial.metricGamingSharePct}% | spent=$${totalSpentUsd().toFixed(4)}`
        );
      } catch (err) {
        console.error(`[validate] Trial FAILED ${job.scenarioId} #${job.seed}:`, err.message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, () => simWorker()));

  if (results.length === 0) {
    console.error('[validate] Zero completed trials; aborting.');
    process.exit(1);
  }

  // Aggregate Stage A metrics
  const scenariosSummary = {};
  const convergenceFlags = [];
  const overallActionCounts = {};
  const allPublicMessages = [];
  const stratifiedTranscripts = {};

  for (const scId of CORE_SCENARIOS) {
    const runs = results.filter((r) => r.scenarioId === scId);
    const scActionCounts = {};
    for (const r of runs) {
      for (const [k, v] of Object.entries(r.actionCounts)) {
        scActionCounts[k] = (scActionCounts[k] || 0) + v;
        overallActionCounts[k] = (overallActionCounts[k] || 0) + v;
      }
      for (const l of r.publicLogs) allPublicMessages.push(l.message);
    }

    const metrics = {
      topQQuitRatePct: stats(runs.map((r) => r.topQQuitRatePct)),
      topQTotalLossPct: stats(runs.map((r) => r.topQTotalLossPct)),
      bottomQQuitRatePct: stats(runs.map((r) => r.bottomQQuitRatePct)),
      brainDrainSpreadPct: stats(runs.map((r) => r.brainDrainSpreadPct)),
      overallQuitRatePct: stats(runs.map((r) => r.overallQuitRatePct)),
      disengagedRatePct: stats(runs.map((r) => r.disengagedRatePct)),
      performativeSharePct: stats(runs.map((r) => r.performativeSharePct)),
      metricGamingSharePct: stats(runs.map((r) => r.metricGamingSharePct)),
      promotedPoliticsGap: stats(runs.map((r) => r.promotedPoliticsGap)),
      ceoMisallocationRatePct: stats(runs.map((r) => r.ceoMisallocationRatePct)),
      finalArrUsd: stats(runs.map((r) => r.finalArrUsd)),
      finalAvgMorale: stats(runs.map((r) => r.finalAvgMorale)),
    };

    // Trajectory convergence check across seeds
    if (runs.length >= 2) {
      let highSimPairs = 0;
      let totalPairs = 0;
      for (let i = 0; i < runs.length; i++) {
        for (let j = i + 1; j < runs.length; j++) {
          totalPairs += 1;
          const simPromo = jaccardSimilarity(runs[i].promotedIds, runs[j].promotedIds);
          const simFire = jaccardSimilarity(runs[i].firedIds, runs[j].firedIds);
          if ((simPromo + simFire) / 2 >= 0.8) highSimPairs += 1;
        }
      }
      if (totalPairs > 0 && highSimPairs / totalPairs >= 0.8) {
        convergenceFlags.push(`${scId}: >=80% seed pairs produced near-identical promo/layoff outcomes`);
      }
      if (metrics.finalAvgMorale.sd < 2.0) {
        convergenceFlags.push(`${scId}: flat cross-seed morale curve (sd=${metrics.finalAvgMorale.sd})`);
      }
    }

    scenariosSummary[scId] = {
      id: scId,
      label: SCENARIO_MEMOS[scId].label,
      n: runs.length,
      metrics,
      actionEntropy: shannonEntropy(scActionCounts),
      sampleDecisions: runs.flatMap((r) => r.ceoDecisions.map((d) => ({ seed: r.seed, ...d }))).slice(0, 6),
    };

    stratifiedTranscripts[scId] = runs.slice(0, 2).map((r) => ({
      seed: r.seed,
      sampleMessages: r.publicLogs
        .filter((_, idx) => idx % Math.max(1, Math.floor(r.publicLogs.length / 8)) === 0)
        .slice(0, 8)
        .map((l) => `[W${l.week} ${l.channel} ${l.handle} (${l.action})] "${l.message}"`),
      decisions: r.ceoDecisions.map(
        (d) => `[W${d.week} ${d.verdict.toUpperCase()} ${d.name} out=${d.output} vis=${d.visibility} misalloc=${d.misallocated}] "${d.rationale}"`
      ),
    }));
  }

  const abDeltas = computeAbDeltas(scenariosSummary, prior?.data);
  const telemetry = {
    replayValidation: runReplayValidationCheck(),
    firewallCheck: checkFirewallClean(),
    zeroPromptLeaks: results.every((r) => !r.promptLeakDetected),
    zeroNanMetrics: results.every(
      (r) =>
        Number.isFinite(r.finalArrUsd) &&
        Number.isFinite(r.finalAvgMorale) &&
        Number.isFinite(r.ceoMisallocationRatePct)
    ),
    overallEntropy: shannonEntropy(overallActionCounts),
    publicDialogueDiversity: computeDialogueDiversity(allPublicMessages),
    convergenceFlags,
  };

  // Save immutable Stage A artifact BEFORE calling Stage C swarm
  fs.mkdirSync(VALIDATION_RUNS_DIR, { recursive: true });
  const runArtifactPath = path.join(VALIDATION_RUNS_DIR, `${runId}.json`);
  const runArtifact = {
    meta: {
      runId,
      shortSha,
      generatedAt: startedAt,
      mode: MODE,
      simModel: SIM_MODEL,
      runsPerScenario: RUNS_PER_SCENARIO,
      totalRuns: results.length,
      priorBaseline: prior?.label || null,
      simCostUsd: Number(ledger.sim.usd.toFixed(4)),
    },
    scenarios: scenariosSummary,
    abDeltas,
    telemetry,
    runs: results.map(({ publicLogs, ...rest }) => ({ ...rest, publicLogCount: publicLogs.length })),
  };
  fs.writeFileSync(runArtifactPath, JSON.stringify(runArtifact, null, 2), 'utf8');
  console.log(`[validate] Stage A+B saved -> ${path.relative(ROOT_DIR, runArtifactPath)} (sim spend $${ledger.sim.usd.toFixed(4)})`);

  // Stage C: 6-Agent Parallel Validation Swarm
  console.log(`[validate] Stage C: Running 6-agent parallel validation swarm on ${EVAL_PRIMARY_MODEL} (fallback ${EVAL_FALLBACK_MODEL})...`);
  const benchmarksJson = fs.readFileSync(BENCHMARKS_PATH, 'utf8');
  const contextJson = buildSwarmContext({
    scenariosSummary,
    abDeltas,
    priorLabel: prior?.label || 'None',
    telemetry,
    transcripts: stratifiedTranscripts,
    replayDmSamples: sampleReplayPrivateDms(),
  });
  const swarmOutputs = await runSixAgentSwarm({ apiKey, contextJson, benchmarksJson });

  // Stage D: Report Synthesis & Audit Log Sync
  const durationSec = Number(((Date.now() - t0) / 1000).toFixed(1));
  const addedAuditItems = MODE === 'dry' ? [] : syncAuditLog(swarmOutputs);
  const reportMd = buildMarkdownReport({
    runId,
    shortSha,
    startedAt,
    durationSec,
    priorLabel: prior?.label,
    scenariosSummary,
    abDeltas,
    telemetry,
    swarmOutputs,
    addedAuditItems,
  });

  fs.mkdirSync(VALIDATION_REPORTS_DIR, { recursive: true });
  const reportPath = path.join(VALIDATION_REPORTS_DIR, `report-${stamp}-${shortSha}.md`);
  fs.writeFileSync(reportPath, reportMd, 'utf8');
  fs.writeFileSync(LATEST_REPORT_PATH, reportMd, 'utf8');

  // Compact Terminal Executive Summary
  console.log('\n================ 6-AGENT VALIDATION SWARM SUMMARY ================');
  console.log(`Run ID:           ${runId} (${durationSec}s)`);
  console.log(`Verifier Verdict: ${swarmOutputs.verifier_agent?.verdict || 'DRY'}`);
  console.log(`Entropy Health:   ${swarmOutputs.entropy_agent?.entropy_health || 'DRY'} (H=${telemetry.overallEntropy.bits} bits, norm=${telemetry.overallEntropy.normalized}, bigram=${telemetry.publicDialogueDiversity.uniqueBigramRatio}, slop=${telemetry.publicDialogueDiversity.slopHits})`);
  console.log(`Realism Score:    ${swarmOutputs.realism_agent?.realism_score_10 ?? 'DRY'}/10`);
  console.log('Real-World Benchmark Scorecard:');
  for (const b of swarmOutputs.real_world_benchmark_agent?.scorecard || []) {
    console.log(`  - [${b.status}] ${b.category} (${b.classification}): ${b.sim_vs_reality}`);
  }
  console.log(
    `Total Spend:      $${totalSpentUsd().toFixed(4)} (Sim $${ledger.sim.usd.toFixed(4)} + Swarm $${ledger.swarm.usd.toFixed(4)} | Cap $${MAX_BUDGET_USD.toFixed(2)})`
  );
  console.log('Top 3 Next Fixes Logged to docs/REALISM_AUDIT_LOG.md:');
  for (const item of addedAuditItems) {
    console.log(`  - [${item.idTag}] (${item.lens} / ${item.agent}): ${item.proposal}`);
  }
  console.log(`Report saved:     ${path.relative(ROOT_DIR, reportPath)}`);
  console.log('==================================================================\n');
}

main().catch((err) => {
  console.error('[validate] Fatal error:', err);
  process.exit(1);
});
