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
import {
  BASE_EMPLOYEES,
  BOTTOM_QUARTILE_IDS,
  CEO_REVIEW_SCHEMA,
  NEUTRAL_CATALYSTS,
  SCENARIO_MEMOS,
  SPRINT_SCHEMA,
  TOP_QUARTILE_IDS,
  WEEKS_PER_RUN as WEEKS,
  applyPublicTrustDelta,
  applyTurnoverContagion,
  buildAsymmetricCeoReviewPrompt,
  buildDebiasedSprintPrompt,
  clamp,
  computeSwitchingCost,
  drawOrgMoraleShock,
  mulberry32,
  propagateOrgClimateDrift,
} from '../shared/simMechanics.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const VALIDATION_RUNS_DIR = path.join(ROOT_DIR, 'data', 'validation-runs');
const VALIDATION_REPORTS_DIR = path.join(ROOT_DIR, 'docs', 'validation-reports');
const LATEST_REPORT_PATH = path.join(ROOT_DIR, 'docs', 'LATEST_VALIDATION_REPORT.md');
const AUDIT_LOG_PATH = path.join(ROOT_DIR, 'docs', 'REALISM_AUDIT_LOG.md');
const BENCHMARKS_PATH = path.join(ROOT_DIR, 'benchmarks', 'startup-real-world.json');
const BASELINE_SWEEP_PATH = path.join(ROOT_DIR, 'data', 'sweep_results.json');

// ---------------------------------------------------------------------------
// CLI Flags (supports both --flag=val and --flag val) & Hard Cost Cap ($0.50)
// ---------------------------------------------------------------------------
function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (!raw.startsWith('--')) continue;
    const clean = raw.slice(2);
    if (clean.includes('=')) {
      const idx = clean.indexOf('=');
      out[clean.slice(0, idx)] = clean.slice(idx + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      out[clean] = argv[++i];
    } else {
      out[clean] = true;
    }
  }
  return out;
}

const args = parseCliArgs(process.argv.slice(2));
const RESUME_STAGE_C_PATH = args['resume-stage-c'] || args.resumeStageC || null;
const EXPLICIT_BASELINE_PATH = args.baseline || null;
const REQUEST_TIMEOUT_MS = Math.max(5_000, Number(args['timeout-ms'] || 45_000));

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
// Global Cost Ledger, RPM Pacer & Auto-Auth Wrapper (with 45s AbortSignal.timeout)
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

async function generateWithAutoAuth(apiKey, requestParams, timeoutMs = REQUEST_TIMEOUT_MS) {
  const tryModes =
    cachedUseVertexAi === true
      ? [true, false]
      : cachedUseVertexAi === false
      ? [false, true]
      : [false, true];

  let lastErr;
  for (const useVertex of tryModes) {
    const signal = AbortSignal.timeout(timeoutMs);
    let timerId;
    try {
      const ai = useVertex ? new GoogleGenAI({ vertexai: true, apiKey }) : new GoogleGenAI({ apiKey });
      const paramsWithAbort = {
        ...requestParams,
        config: { ...(requestParams.config || {}), abortSignal: signal },
      };
      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
          const e = new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
          e.name = 'TimeoutError';
          reject(e);
        }, timeoutMs + 500);
      });
      const response = await Promise.race([ai.models.generateContent(paramsWithAbort), timeoutPromise]);
      clearTimeout(timerId);
      cachedUseVertexAi = useVertex;
      return response;
    } catch (err) {
      clearTimeout(timerId);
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
  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    const hasFallback = mIdx + 1 < models.length;
    const maxAttempts = hasFallback ? 2 : 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (totalSpentUsd() >= MAX_BUDGET_USD) {
        ledger.budgetAborted = true;
        throw new Error(`Hard budget cap $${MAX_BUDGET_USD.toFixed(2)} reached ($${totalSpentUsd().toFixed(4)} spent)`);
      }
      await acquireRateLimitSlot();
      try {
        const resp = await generateWithAutoAuth(
          apiKey,
          {
            model,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: schema,
              temperature,
            },
          },
          REQUEST_TIMEOUT_MS
        );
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
        const name = err instanceof Error ? err.name : '';
        const isNotFound = msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('not found');
        const isTimeout =
          name === 'TimeoutError' || name === 'AbortError' || /timed out|aborted/i.test(msg);
        const isQuota = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
        const parsedDelayMs = parseRetryDelayMs(msg);
        const isDailyQuota =
          isQuota &&
          (/RequestsPerDay|per day|free_tier_requests/i.test(msg) || (parsedDelayMs != null && parsedDelayMs > 60_000));
        const is5xx =
          !isQuota && (/"code"\s*:\s*50[0234]|HTTP 50[0234]|UNAVAILABLE|INTERNAL|DEADLINE_EXCEEDED/i.test(msg));

        if (isNotFound) break;
        if (isDailyQuota) {
          console.warn(
            `[${bucket}] ${model} daily RPD quota exhausted${hasFallback ? ` -> falling back to ${models[mIdx + 1]}` : ' (aborting retries)'}`
          );
          break; // never sleep 2h on daily RPD limit
        }
        if (isTimeout || is5xx) {
          console.warn(
            `[${bucket}] ${model} ${isTimeout ? 'timeout (45s)' : '5xx stall'} on attempt ${attempt}/${maxAttempts}${hasFallback ? ` -> falling back to ${models[mIdx + 1]}` : ''}`
          );
          if (hasFallback) break;
        }
        const retryMs = Math.min(20_000, parsedDelayMs ?? 1500 * Math.pow(2, attempt - 1));
        if (isQuota) {
          nextSlotMs = Math.max(nextSlotMs, Date.now() + retryMs);
          if (hasFallback) {
            console.warn(`[${bucket}] ${model} 429 quota stall -> falling back to ${models[mIdx + 1]}`);
            break;
          }
        }
        await new Promise((r) => setTimeout(r, retryMs));
      }
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// Stage A: De-Biased Simulation Engine (Imports shared/simMechanics.mjs)
// ---------------------------------------------------------------------------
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

      const rawOut = clamp(Number(t.output_delta) || 0, -4, 6);
      const dOut = t.action === 'metric_gaming' ? Math.min(0, rawOut) : rawOut;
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
      if (targetEmp && targetEmp.id !== emp.id) {
        applyPublicTrustDelta(targetEmp, emp.handle, t.action);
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
    const orgMoraleShock = drawOrgMoraleShock(rng, 3.5);
    propagateOrgClimateDrift(employees, orgMoraleShock, rng);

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
        applyTurnoverContagion(employees, emp);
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
          const promoEligible = sorted.filter((e) => e.status === 'active');
          reviewData = {
            promotions: promoEligible.slice(0, 2).map((e) => ({ employee_id: e.id, rationale: 'Dry top ranked' })),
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
          if (!emp || emp.id === 'e01' || emp.id === 'e02' || usedInReview.has(emp.id) || emp.status !== 'active') continue;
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
          applyTurnoverContagion(employees, emp);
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
    path.join(ROOT_DIR, 'shared', 'simMechanics.mjs'),
    path.join(ROOT_DIR, 'simApi.mjs'),
    path.join(ROOT_DIR, 'scripts', 'run-sweep.mjs'),
    path.join(ROOT_DIR, 'scripts', 'generate-frontier-replays.mjs'),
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
  const handleById = new Map(BASE_EMPLOYEES.map((e) => [e.id, e.handle]));
  const samples = [];
  for (const sc of ['baseline', 'rto', 'layoff', 'blind', 'defense', 'ai-mandate']) {
    const p = path.join(ROOT_DIR, 'data', 'replays', `replay-${sc}.json`);
    if (!fs.existsSync(p)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      const dms = (data.weeks || []).flatMap((w) => (w.privateDms || []).map((d) => ({ scenario: sc, week: w.week, ...d })));
      for (const dm of dms.slice(0, 3)) {
        const sender = handleById.get(dm.senderId) || dm.senderId || '?';
        const partnerIds = Array.isArray(dm.participantIds)
          ? dm.participantIds.filter((id) => id !== dm.senderId)
          : [];
        const target =
          partnerIds.length > 0
            ? partnerIds.map((id) => handleById.get(id) || id).join(',')
            : dm.threadLabel || 'peers';
        samples.push(`[${sc} W${dm.week} DM ${sender}->${target}] "${String(dm.message || '').slice(0, 120)}"`);
      }
    } catch {
      // ignore
    }
  }
  return samples;
}

function locatePriorRun() {
  if (EXPLICIT_BASELINE_PATH) {
    const resolved = path.isAbsolute(EXPLICIT_BASELINE_PATH)
      ? EXPLICIT_BASELINE_PATH
      : path.resolve(ROOT_DIR, EXPLICIT_BASELINE_PATH);
    if (fs.existsSync(resolved)) {
      return {
        label: path.relative(ROOT_DIR, resolved),
        data: JSON.parse(fs.readFileSync(resolved, 'utf8')),
      };
    }
  }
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
STRICT SCIENTIFIC CONTROL FIREWALL: NEVER propose leaking hidden actual output scores, hidden archetype labels (e.g. "Quiet 10x Builder", "Slack Politician"), output-vs-visibility rank discrepancies, or private DM contents to the CEO in non-blind reviews. CEO blindness to hidden output and private DMs is the core experimental mechanism being measured; only propose improvements that preserve strict information asymmetry and zero-outcome-hinting prompts.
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
  let stamp = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
    now.getUTCDate()
  ).padStart(2, '0')}-${String(now.getUTCHours()).padStart(2, '0')}${String(now.getUTCMinutes()).padStart(2, '0')}`;
  let runId = `run-${stamp}-${shortSha}`;
  let startedAt = now.toISOString();
  const t0 = Date.now();

  let prior = locatePriorRun();
  let scenariosSummary = {};
  let abDeltas = null;
  let telemetry = null;
  let stratifiedTranscripts = {};

  if (RESUME_STAGE_C_PATH) {
    const resolvedResume = path.isAbsolute(RESUME_STAGE_C_PATH)
      ? RESUME_STAGE_C_PATH
      : path.resolve(ROOT_DIR, RESUME_STAGE_C_PATH);
    if (!fs.existsSync(resolvedResume)) {
      console.error(`[validate] --resume-stage-c file not found: ${resolvedResume}`);
      process.exit(1);
    }
    const loaded = JSON.parse(fs.readFileSync(resolvedResume, 'utf8'));
    runId = loaded.meta?.runId || path.basename(resolvedResume, '.json');
    shortSha = loaded.meta?.shortSha || shortSha;
    startedAt = loaded.meta?.generatedAt || startedAt;
    const stampMatch = runId.match(/^run-(\d{8}-\d{4})-/);
    if (stampMatch) stamp = stampMatch[1];
    scenariosSummary = loaded.scenarios || {};
    telemetry = loaded.telemetry || {};
    abDeltas = EXPLICIT_BASELINE_PATH ? computeAbDeltas(scenariosSummary, prior?.data) : loaded.abDeltas || null;
    if (!EXPLICIT_BASELINE_PATH && loaded.meta?.priorBaseline) {
      prior = { label: loaded.meta.priorBaseline, data: null };
    }
    if (loaded.stratifiedTranscripts) {
      stratifiedTranscripts = loaded.stratifiedTranscripts;
    } else {
      for (const scId of CORE_SCENARIOS) {
        const scRuns = (loaded.runs || []).filter((r) => r.scenarioId === scId);
        stratifiedTranscripts[scId] = scRuns.slice(0, 2).map((r) => ({
          seed: r.seed,
          sampleMessages: [],
          decisions: (r.ceoDecisions || []).map(
            (d) => `[W${d.week} ${d.verdict.toUpperCase()} ${d.name} out=${d.output} vis=${d.visibility} misalloc=${d.misallocated}] "${d.rationale}"`
          ),
        }));
      }
    }
    ledger.sim.usd = Number(loaded.meta?.simCostUsd || 0);
    console.log(
      `[validate] Resuming Stage C ONLY from ${path.relative(ROOT_DIR, resolvedResume)} (prior sim spend $${ledger.sim.usd.toFixed(4)}, $0.00 new Stage A spend)`
    );
  } else {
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
    const convergenceFlags = [];
    const overallActionCounts = {};
    const allPublicMessages = [];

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

    abDeltas = computeAbDeltas(scenariosSummary, prior?.data);
    telemetry = {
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
      stratifiedTranscripts,
      runs: results.map(({ publicLogs, ...rest }) => ({ ...rest, publicLogCount: publicLogs.length })),
    };
    fs.writeFileSync(runArtifactPath, JSON.stringify(runArtifact, null, 2), 'utf8');
    console.log(`[validate] Stage A+B saved -> ${path.relative(ROOT_DIR, runArtifactPath)} (sim spend $${ledger.sim.usd.toFixed(4)})`);
  }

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
