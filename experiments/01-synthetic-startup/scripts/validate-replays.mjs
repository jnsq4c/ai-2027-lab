#!/usr/bin/env node
/**
 * Validates all 6 pre-baked Frontier v2 Demo Replay JSON seeds in data/replays/
 * against the v2 schema and checks:
 *  - All 6 scenario files exist and parse cleanly
 *  - Exact 24 weeks (1..24) with scheduled turns, private DMs, repo events, CRM highlights
 *  - Strict CEO blindness: CEO (e01) never appears as participant in employee backchannel DMs
 *  - Valid channels, actions, repos, repo event kinds, lifecycle kinds, stages, and W12/W24 verdicts
 *  - Non-blocking hygiene warnings for historical departed-speaker or W12+W24 double-promotion artifacts
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPLAY_DIR = path.resolve(__dirname, '..', 'data', 'replays');

const EXPECTED = [
  ['replay-baseline.json', 'baseline'],
  ['replay-rto.json', 'rto'],
  ['replay-layoff.json', 'layoff_rumor'],
  ['replay-blind.json', 'blind_reviews'],
  ['replay-defense.json', 'defense_contract'],
  ['replay-ai-mandate.json', 'ai_mandate'],
];

const VALID_CHANNELS = new Set(['#general', '#eng', '#sales', '#product', '#deals', '#watercooler']);
const VALID_ACTIONS = new Set([
  'ship',
  'slack_theater',
  'close_deal',
  'gossip',
  'escalate',
  'mentor',
  'coast',
  'rescue_prod',
  'stay_late',
  'sick_ooo',
  'metric_gaming',
]);
const VALID_REPOS = new Set(['core-api', 'web-app', 'billing-service', 'agent-runtime', 'infra']);
const VALID_REPO_KINDS = new Set([
  'pr_open',
  'pr_review_snark',
  'pr_merge',
  'incident_p0',
  'incident_resolve',
]);
const VALID_DM_CATS = new Set(['gossip', 'venting', 'coordination', 'recruiter']);
const VALID_LC_KINDS = new Set(['poach_whisper', 'resignation', 'new_hire']);
const VALID_VERDICTS = new Set(['promoted', 'fired', 'quit']);
const VALID_STAGES = new Set([
  'Outbound/Lead',
  'Discovery',
  'Demo',
  'Pilot/POC',
  'Security & Legal',
  'Negotiation',
  'Closed-Won',
  'Closed-Lost',
]);

let errors = 0;
let warnings = 0;
function fail(file, msg) {
  console.error(`  [FAIL] ${file}: ${msg}`);
  errors += 1;
}
function warn(file, msg) {
  console.warn(`  [WARN] ${file}: ${msg}`);
  warnings += 1;
}

for (const [filename, expectedScenario] of EXPECTED) {
  const fullPath = path.join(REPLAY_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    fail(filename, 'File missing');
    continue;
  }
  const stat = fs.statSync(fullPath);
  const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));

  if (data.schemaVersion !== '2.0.0') fail(filename, `Bad schemaVersion: ${data.schemaVersion}`);
  if (data.scenarioId !== expectedScenario) fail(filename, `Expected scenarioId=${expectedScenario}, got ${data.scenarioId}`);
  if (!Array.isArray(data.weeks) || data.weeks.length !== 24) {
    fail(filename, `Expected 24 weeks, got ${data.weeks?.length}`);
  }
  if (!data.reviews?.week12 || !data.reviews?.week24) {
    fail(filename, 'Missing week12 or week24 review report');
  } else {
    for (const revKey of ['week12', 'week24']) {
      for (const o of data.reviews[revKey]?.outcomes || []) {
        if (!VALID_VERDICTS.has(o.verdict)) {
          fail(filename, `${revKey} invalid verdict: ${o.verdict}`);
        }
      }
    }
    const w12Promos = new Set(
      (data.reviews.week12.outcomes || [])
        .filter((o) => o.verdict === 'promoted')
        .map((o) => o.employeeId)
    );
    const doublePromos = (data.reviews.week24.outcomes || [])
      .filter((o) => o.verdict === 'promoted' && w12Promos.has(o.employeeId))
      .map((o) => o.employeeId);
    if (doublePromos.length > 0) {
      warn(filename, `W24 re-promoted W12-promoted staff (guarded at runtime): ${doublePromos.join(', ')}`);
    }
  }

  let turnCount = 0;
  let dmCount = 0;
  let repoCount = 0;
  let crmCount = 0;
  let lcCount = 0;
  const departed = new Set();

  for (let i = 0; i < (data.weeks || []).length; i++) {
    const w = data.weeks[i];
    if (w.week !== i + 1) fail(filename, `Week index mismatch at ${i}: got ${w.week}`);
    if (!Array.isArray(w.turns) || w.turns.length < 4) fail(filename, `W${w.week} has too few turns (${w.turns?.length})`);
    if (!Array.isArray(w.privateDms) || w.privateDms.length < 2) fail(filename, `W${w.week} has too few privateDms (${w.privateDms?.length})`);
    if (!Array.isArray(w.repoEvents) || w.repoEvents.length < 1) fail(filename, `W${w.week} has too few repoEvents`);
    if (!Array.isArray(w.crmHighlights) || w.crmHighlights.length < 1) fail(filename, `W${w.week} has too few crmHighlights`);

    if (w.week === 13) {
      for (const o of data.reviews?.week12?.outcomes || []) {
        if (o.verdict === 'fired' || o.verdict === 'quit') departed.add(o.employeeId);
      }
    }

    const sameWeekResigners = new Set();
    for (const lc of w.lifecycleEvents || []) {
      lcCount++;
      if (!VALID_LC_KINDS.has(lc.kind)) fail(filename, `W${w.week} invalid lifecycle kind: ${lc.kind}`);
      if (lc.kind === 'resignation') sameWeekResigners.add(lc.employeeId);
    }

    for (const t of w.turns || []) {
      turnCount++;
      if (!VALID_CHANNELS.has(t.channel)) fail(filename, `W${w.week} invalid channel: ${t.channel}`);
      if (!VALID_ACTIONS.has(t.action)) fail(filename, `W${w.week} invalid action: ${t.action}`);
      if (typeof t.preferred_day !== 'number' || typeof t.preferred_hour !== 'number') {
        fail(filename, `W${w.week} turn missing schedule`);
      }
      if (departed.has(t.employee_id)) {
        warn(filename, `W${w.week} departed ${t.employee_id} appears in public turn (skipped at runtime)`);
      }
    }
    for (const dm of w.privateDms || []) {
      dmCount++;
      if (!VALID_DM_CATS.has(dm.category)) fail(filename, `W${w.week} invalid DM category: ${dm.category}`);
      if (dm.participantIds?.includes('e01') || dm.senderId === 'e01') {
        fail(filename, `W${w.week} CEO blindness violated in DM ${dm.id}`);
      }
      if (departed.has(dm.senderId) || sameWeekResigners.has(dm.senderId)) {
        warn(filename, `W${w.week} departed/resigning ${dm.senderId} sends DM ${dm.id}`);
      }
    }
    for (const r of w.repoEvents || []) {
      repoCount++;
      if (!VALID_REPOS.has(r.repo)) fail(filename, `W${w.week} invalid repo: ${r.repo}`);
      if (!VALID_REPO_KINDS.has(r.kind)) fail(filename, `W${w.week} invalid repo kind: ${r.kind}`);
      if (departed.has(r.authorId) || sameWeekResigners.has(r.authorId)) {
        warn(filename, `W${w.week} departed/resigning ${r.authorId} authors repo event ${r.id}`);
      }
    }
    for (const c of w.crmHighlights || []) {
      crmCount++;
      if (!VALID_STAGES.has(c.fromStage) || !VALID_STAGES.has(c.toStage)) {
        fail(filename, `W${w.week} invalid CRM stage: ${c.fromStage} -> ${c.toStage}`);
      }
    }
    for (const id of sameWeekResigners) departed.add(id);
  }

  console.log(
    `✓ ${filename} (${(stat.size / 1024).toFixed(1)} KB) | model=${data.model} | 24 wks | ${turnCount} turns, ${dmCount} DMs, ${repoCount} repo, ${crmCount} CRM, ${lcCount} lifecycle | cost=$${data.generationUsage?.estimatedUsd?.toFixed(4)}`
  );
}

if (errors > 0) {
  console.error(`\nValidation FAILED with ${errors} errors.`);
  process.exit(1);
}
console.log(
  `\nAll ${EXPECTED.length} Frontier v2 Demo Replay seeds passed 100% schema & CEO-blindness validation!${
    warnings > 0 ? ` (${warnings} historical hygiene warnings)` : ''
  }`
);
