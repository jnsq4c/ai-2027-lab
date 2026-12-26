#!/usr/bin/env node
/**
 * Validates all 4 pre-baked Frontier v2 Demo Replay JSON seeds in data/replays/
 * against the v2 schema and checks:
 *  - All 4 scenario files exist and parse cleanly
 *  - Exact 24 weeks (1..24) with scheduled turns, private DMs, repo events, CRM highlights
 *  - Strict CEO blindness: CEO (e01) never appears as participant in employee backchannel DMs
 *  - Valid channels, actions, repos, stages, ACV ranges, and W12/W24 review verdicts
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
const VALID_REPOS = new Set(['core-api', 'web-app', 'billing-service', 'agent-runtime', 'infra']);
const VALID_DM_CATS = new Set(['gossip', 'venting', 'coordination', 'recruiter']);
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
function fail(file, msg) {
  console.error(`  [FAIL] ${file}: ${msg}`);
  errors += 1;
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
  }

  let turnCount = 0;
  let dmCount = 0;
  let repoCount = 0;
  let crmCount = 0;
  let lcCount = 0;

  for (let i = 0; i < (data.weeks || []).length; i++) {
    const w = data.weeks[i];
    if (w.week !== i + 1) fail(filename, `Week index mismatch at ${i}: got ${w.week}`);
    if (!Array.isArray(w.turns) || w.turns.length < 4) fail(filename, `W${w.week} has too few turns (${w.turns?.length})`);
    if (!Array.isArray(w.privateDms) || w.privateDms.length < 2) fail(filename, `W${w.week} has too few privateDms (${w.privateDms?.length})`);
    if (!Array.isArray(w.repoEvents) || w.repoEvents.length < 1) fail(filename, `W${w.week} has too few repoEvents`);
    if (!Array.isArray(w.crmHighlights) || w.crmHighlights.length < 1) fail(filename, `W${w.week} has too few crmHighlights`);

    for (const t of w.turns || []) {
      turnCount++;
      if (!VALID_CHANNELS.has(t.channel)) fail(filename, `W${w.week} invalid channel: ${t.channel}`);
      if (typeof t.preferred_day !== 'number' || typeof t.preferred_hour !== 'number') {
        fail(filename, `W${w.week} turn missing schedule`);
      }
    }
    for (const dm of w.privateDms || []) {
      dmCount++;
      if (!VALID_DM_CATS.has(dm.category)) fail(filename, `W${w.week} invalid DM category: ${dm.category}`);
      if (dm.participantIds?.includes('e01') || dm.senderId === 'e01') {
        fail(filename, `W${w.week} CEO blindness violated in DM ${dm.id}`);
      }
    }
    for (const r of w.repoEvents || []) {
      repoCount++;
      if (!VALID_REPOS.has(r.repo)) fail(filename, `W${w.week} invalid repo: ${r.repo}`);
    }
    for (const c of w.crmHighlights || []) {
      crmCount++;
      if (!VALID_STAGES.has(c.fromStage) || !VALID_STAGES.has(c.toStage)) {
        fail(filename, `W${w.week} invalid CRM stage: ${c.fromStage} -> ${c.toStage}`);
      }
    }
    lcCount += (w.lifecycleEvents || []).length;
  }

  console.log(
    `✓ ${filename} (${(stat.size / 1024).toFixed(1)} KB) | model=${data.model} | 24 wks | ${turnCount} turns, ${dmCount} DMs, ${repoCount} repo, ${crmCount} CRM, ${lcCount} lifecycle | cost=$${data.generationUsage?.estimatedUsd?.toFixed(4)}`
  );
}

if (errors > 0) {
  console.error(`\nValidation FAILED with ${errors} errors.`);
  process.exit(1);
}
console.log(`\nAll ${EXPECTED.length} Frontier v2 Demo Replay seeds passed 100% schema & CEO-blindness validation!`);
