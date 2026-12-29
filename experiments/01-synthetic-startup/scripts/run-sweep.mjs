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
import { GoogleGenAI } from '@google/genai';
import { resolveApiKey } from '../simApi.mjs';
import {
  BASE_EMPLOYEES,
  BOTTOM_QUARTILE_IDS,
  CEO_REVIEW_SCHEMA,
  NEUTRAL_CATALYSTS,
  REGIME_MEMOS,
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

      const rawOut = clamp(Number(t.output_delta) || 0, -4, 6);
      const dOut = t.action === 'metric_gaming' ? Math.min(0, rawOut) : rawOut;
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
      if (targetEmp && targetEmp.id !== emp.id) {
        applyPublicTrustDelta(targetEmp, emp.handle, t.action);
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
    const orgMoraleShock = drawOrgMoraleShock(rng, 3.5);
    propagateOrgClimateDrift(employees, orgMoraleShock, rng);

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
          applyTurnoverContagion(employees, emp);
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
          const promoEligible = sorted.filter((e) => e.status === 'active');
          reviewData = {
            promotions: promoEligible.slice(0, 2).map((e) => ({ employee_id: e.id, rationale: 'Dry mode top ranked' })),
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
          if (
            !emp ||
            emp.id === 'e01' ||
            emp.id === 'e02' ||
            usedInReview.has(emp.id) ||
            emp.status !== 'active'
          ) {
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
