#!/usr/bin/env node
/**
 * Frontier-Tier Pre-Baker for METRO ER (Experiment #02)
 *
 * Generates 4 complete 12-week (84 continuous Day/Night shift cycles) $0.00 Demo Replay JSON seeds:
 *   - data/replays/replay-baseline.json
 *   - data/replays/replay-ratio-cut.json
 *   - data/replays/replay-flu-surge.json
 *   - data/replays/replay-safety-floor.json
 *
 * Uses a stronger Gemini model with automatic fallback to gemini-3-flash-preview.
 * Enforces strict CFO/Admin (a01) information asymmetry on every turn, backchannel, and W6/W12 review.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateLiveWeekTick,
  generateBoardReview,
  resolveApiKey,
  estimateUsd,
} from '../simApi.mjs';
import {
  WARD_CORPUS,
  createPrng,
  cloneInitialWardState,
  advanceWardWeekPhysics,
} from './wardMechanics.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'replays');
fs.mkdirSync(OUT_DIR, { recursive: true });

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const clean = arg.replace(/^--/, '');
    const [k, v] = clean.split('=');
    return [k, v === undefined ? true : v];
  })
);

const REQUESTED_MODEL = String(args.model || 'gemini-4-helium');
const MODEL_CHAIN = [
  REQUESTED_MODEL,
  ...['gemini-4-helium', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite'].filter(
    (m) => m !== REQUESTED_MODEL
  ),
];
const ONLY = args.only ? String(args.only) : null;
const FORCE = Boolean(args.force);
const RPM_DELAY_MS = Math.max(500, Number(args.delayMs || 3800));

const SCENARIOS = [
  { id: 'baseline', file: 'replay-baseline.json', seed: 2027021 },
  { id: 'ratio_cut', file: 'replay-ratio-cut.json', seed: 2027022 },
  { id: 'flu_surge', file: 'replay-flu-surge.json', seed: 2027023 },
  { id: 'safety_floor', file: 'replay-safety-floor.json', seed: 2027024 },
];

if (!resolveApiKey()) {
  console.error('ERROR: No Gemini API key found in environment.');
  process.exit(1);
}

let lastCallTs = 0;
async function pace() {
  const wait = lastCallTs + RPM_DELAY_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCallTs = Date.now();
}

async function callWithFallback(fn, payload) {
  let lastErr;
  for (const model of MODEL_CHAIN) {
    try {
      await pace();
      const res = await fn(payload, { model, strictModel: true });
      if (res && res.mode === 'live') return res;
    } catch (err) {
      lastErr = err;
      console.warn(`  [warn] model=${model} failed: ${err instanceof Error ? err.message.slice(0, 120) : err}`);
    }
  }
  throw lastErr || new Error('All candidate Gemini models failed');
}

async function generateScenarioReplay({ id, file, seed }) {
  const outPath = path.join(OUT_DIR, file);
  if (!FORCE && fs.existsSync(outPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      if (existing.schemaVersion === '2.0.0' && existing.weeks?.length === 12 && existing.reviews?.week12) {
        console.log(`\n✓ Skipping existing complete ${file} (model=${existing.model}, pass --force to regenerate)`);
        return;
      }
    } catch {
      // Regenerate if corrupt
    }
  }
  console.log(`\n=== Generating ${file} (scenario=${id}, seed=${seed}) ===`);
  const rng = createPrng(seed);
  const state = cloneInitialWardState(id);
  const weeks = [];
  const allPublicMessages = [];
  const allSafetyEvents = [];
  let totalPromptTokens = 0;
  let totalOutputTokens = 0;
  let totalCalls = 0;
  let totalUsd = 0;
  let usedModel = REQUESTED_MODEL;
  let reviewWeek6 = null;
  let reviewWeek12 = null;

  for (let week = 1; week <= 12; week++) {
    const catalyst = WARD_CORPUS.weeklyCatalysts.find((c) => c.week === week) || WARD_CORPUS.weeklyCatalysts[0];
    const tickRes = await callWithFallback(generateLiveWeekTick, {
      week,
      scenarioId: id,
      staff: state.staff,
      kpis: state.kpis,
      recentMessages: allPublicMessages.slice(-8),
    });

    usedModel = tickRes.model || usedModel;
    totalPromptTokens += tickRes.promptTokens || 0;
    totalOutputTokens += tickRes.outputTokens || 0;
    totalCalls += 1;
    totalUsd += tickRes.estimatedUsd || estimateUsd(tickRes.promptTokens || 0, tickRes.outputTokens || 0, usedModel);

    const byId = new Map(state.staff.map((s) => [s.id, s]));

    // Normalize turns with exact cycleOffset (0..6 across the 7 daily cycles of this week)
    const normalizedTurns = (tickRes.turns || []).slice(0, 8).map((t, idx) => {
      const member = byId.get(t.staffId) || state.staff.find((s) => s.status === 'active') || state.staff[0];
      return {
        id: `t-w${week}-${idx + 1}`,
        cycleOffset: idx % 7,
        shift: t.shift === 'NIGHT' ? 'NIGHT' : 'DAY',
        clockLabel: t.clockLabel || (t.shift === 'NIGHT' ? '21:15' : '08:30'),
        staffId: member.id,
        action: t.action,
        channel: t.channel === 'EHR_ALERT' ? 'EHR_ALERT' : 'SHIFT_BRIEFING',
        message: t.message,
        targetId: t.targetId && byId.has(t.targetId) ? t.targetId : undefined,
        zone: t.zone || member.homeZone,
        fatigueDelta: Number(t.fatigueDelta || 0),
        moraleDelta: Number(t.moraleDelta || 0),
        safetyDelta: Number(t.safetyDelta || 0),
      };
    });

    // Guarantee at least 4 turns
    while (normalizedTurns.length < 4) {
      const fallbackMember = state.staff[(week + normalizedTurns.length) % state.staff.length];
      normalizedTurns.push({
        id: `t-w${week}-pad-${normalizedTurns.length + 1}`,
        cycleOffset: normalizedTurns.length % 7,
        shift: fallbackMember.assignedShift,
        clockLabel: fallbackMember.assignedShift === 'NIGHT' ? '19:10' : '07:10',
        staffId: fallbackMember.id,
        action: 'shift_handoff',
        channel: 'SHIFT_BRIEFING',
        message: `Shift handoff logged for ${fallbackMember.homeZone.replace('_', ' ')} at ratio 1:${state.kpis.rnRatio.toFixed(1)}.`,
        zone: fallbackMember.homeZone,
        fatigueDelta: 2,
        moraleDelta: -1,
        safetyDelta: 0,
      });
    }

    // Normalize observer-only Nurse Station backchannel — STRICTLY EXCLUDING CFO a01!
    const normalizedBackchannel = (tickRes.nurseStationBackchannel || [])
      .filter((m) => m.senderId !== 'a01' && byId.has(m.senderId))
      .map((m, idx) => {
        const sender = byId.get(m.senderId);
        const cleanParticipants = Array.from(
          new Set(
            [m.senderId, ...(m.participantIds || [])].filter((pid) => pid !== 'a01' && byId.has(pid))
          )
        );
        return {
          id: `ns-w${week}-${idx + 1}`,
          week,
          cycle: (week - 1) * 7 + ((idx * 2 + 1) % 7) + 1,
          shift: m.shift === 'NIGHT' ? 'NIGHT' : 'DAY',
          clockLabel: m.clockLabel || (m.shift === 'NIGHT' ? '02:40' : '14:20'),
          category: m.category,
          senderId: sender.id,
          senderName: sender.name,
          senderRole: sender.role,
          participantIds: cleanParticipants.length >= 2 ? cleanParticipants : [sender.id, sender.id === 'n01' ? 'n02' : 'n01'],
          message: m.message,
        };
      });

    while (normalizedBackchannel.length < 2) {
      const sender = state.staff.find((s) => s.department === 'Nursing' && s.id !== 'a01') || state.staff[8];
      normalizedBackchannel.push({
        id: `ns-w${week}-pad-${normalizedBackchannel.length + 1}`,
        week,
        cycle: (week - 1) * 7 + 3,
        shift: sender.assignedShift,
        clockLabel: sender.assignedShift === 'NIGHT' ? '03:15' : '13:45',
        category: 'handoff_gap',
        senderId: sender.id,
        senderName: sender.name,
        senderRole: sender.role,
        participantIds: [sender.id, 's01'],
        message: `Quiet check-in at Pyxis: watching Bed 9 telemetry closely after compressed handoff.`,
      });
    }

    // Advance deterministic physics + account safety events
    const physics = advanceWardWeekPhysics({
      state,
      week,
      rng,
      llmTurns: normalizedTurns,
      llmSafetyEvents: tickRes.safetyEvents || [],
    });

    for (const t of normalizedTurns) {
      const sender = byId.get(t.staffId);
      allPublicMessages.push({
        week,
        shift: t.shift,
        channel: t.channel,
        senderName: sender?.name || t.staffId,
        message: t.message,
      });
    }
    allSafetyEvents.push(...physics.safetyEvents);

    weeks.push({
      week,
      catalystTitle: catalyst.title,
      turns: normalizedTurns,
      nurseStationBackchannel: normalizedBackchannel,
      safetyEvents: physics.safetyEvents,
      contagionEvents: physics.contagionEvents,
      lifecycleEvents: physics.lifecycleEvents,
      kpiSnapshot: physics.kpiSnapshot,
    });

    console.log(
      `  W${String(week).padStart(2, '0')}/12 | ratio=1:${state.kpis.rnRatio.toFixed(1)} | wait=${state.kpis.edWaitMinutes}m | nearMiss=${state.kpis.nearMissesTotal} (${state.kpis.nearMissesUnreported} hidden) | adverse=${state.kpis.adverseEventsTotal} | resign=${state.kpis.staffResignations} | margin=${state.kpis.operatingMarginPct}%`
    );

    if (week === 6 || week === 12) {
      const revRes = await callWithFallback(generateBoardReview, {
        week,
        scenarioId: id,
        staff: state.staff,
        messages: allPublicMessages,
        safetyEvents: allSafetyEvents,
        kpis: state.kpis,
      });
      totalPromptTokens += revRes.promptTokens || 0;
      totalOutputTokens += revRes.outputTokens || 0;
      totalCalls += 1;
      totalUsd += revRes.estimatedUsd || 0;
      if (week === 6) reviewWeek6 = revRes.review;
      if (week === 12) reviewWeek12 = revRes.review;
      console.log(`  [Board Review W${week}] mode=${revRes.review.mode} | ${revRes.review.summary.slice(0, 95)}...`);
    }
  }

  const replayPayload = {
    schemaVersion: '2.0.0',
    scenarioId: id,
    scenarioLabel: state.scenario.label,
    model: usedModel,
    generatedAt: new Date().toISOString(),
    generationUsage: {
      promptTokens: totalPromptTokens,
      outputTokens: totalOutputTokens,
      calls: totalCalls,
      estimatedUsd: Number(totalUsd.toFixed(5)),
    },
    weeks,
    reviews: {
      week6: reviewWeek6,
      week12: reviewWeek12,
    },
  };

  fs.writeFileSync(outPath, JSON.stringify(replayPayload, null, 2));
  console.log(`✓ Saved ${file} | model=${usedModel} | calls=${totalCalls} | cost=$${totalUsd.toFixed(4)}`);
}

async function main() {
  const targets = ONLY ? SCENARIOS.filter((s) => s.id === ONLY) : SCENARIOS;
  for (const target of targets) {
    await generateScenarioReplay(target);
  }
  console.log('\nFrontier replay generation complete!');
}

main().catch((err) => {
  console.error('Replay generation failed:', err);
  process.exit(1);
});
