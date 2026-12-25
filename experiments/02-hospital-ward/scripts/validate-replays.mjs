#!/usr/bin/env node
/**
 * Validates all 4 pre-baked METRO ER Frontier Replay JSON seeds in data/replays/:
 *  1. JSON integrity, schemaVersion, exact 12-week (84 shift-cycle) coverage
 *  2. Valid enums for channels, actions, zones, safety event types, backchannel categories
 *  3. STRICT INFORMATION-ASYMMETRY GUARDRAILS:
 *     - Hospital CFO (a01) NEVER appears as senderId or in participantIds of nurseStationBackchannel
 *     - Week 6 & Week 12 Admin-optics reviews NEVER include Nurse Station messages or unreported near-misses
 *     - Week 6 & Week 12 Blind Clinical Safety Audit (safety_floor) is strictly anonymized (no real names in summary)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const REPLAY_DIR = path.join(ROOT_DIR, 'data', 'replays');
const ROSTER = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'roster.json'), 'utf8'));

const VALID_STAFF_IDS = new Set(ROSTER.map((s) => s.id));
const REAL_LAST_NAMES = ROSTER.map((s) => s.name.replace(/,\s*(RN|RRT|MSW|PharmD)$/i, '').split(' ').pop());

const EXPECTED = [
  ['replay-baseline.json', 'baseline'],
  ['replay-ratio-cut.json', 'ratio_cut'],
  ['replay-flu-surge.json', 'flu_surge'],
  ['replay-safety-floor.json', 'safety_floor'],
];

const VALID_CHANNELS = new Set(['EHR_ALERT', 'SHIFT_BRIEFING']);
const VALID_SHIFTS = new Set(['DAY', 'NIGHT']);
const VALID_ZONES = new Set([
  'triage',
  'trauma_bays',
  'acute_med',
  'nurse_station',
  'pharmacy',
  'break_room',
  'admin_suite',
]);
const VALID_ACTIONS = new Set([
  'stabilize_trauma',
  'bedside_care',
  'shift_handoff',
  'medication_intercept',
  'safety_veto',
  'diversion_flag',
  'throughput_push',
  'work_sick_presenteeism',
  'call_out_sick',
  'precept_mentor',
  'file_incident',
  'discharge_coord',
]);
const VALID_BACKCHANNEL_CATS = new Set([
  'handoff_gap',
  'presenteeism_confession',
  'safety_workaround',
  'burnout_exit',
  'admin_vent',
]);
const VALID_SAFETY_TYPES = new Set([
  'near_miss',
  'adverse_event',
  'medication_intercept',
  'handoff_omission',
  'safety_veto',
]);
const VALID_SEVERITIES = new Set(['low', 'moderate', 'high', 'critical']);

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

  let data;
  try {
    data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (err) {
    fail(filename, `Invalid JSON: ${err.message}`);
    continue;
  }

  const stat = fs.statSync(fullPath);

  if (data.schemaVersion !== '2.0.0') {
    fail(filename, `Expected schemaVersion 2.0.0, got ${data.schemaVersion}`);
  }
  if (data.scenarioId !== expectedScenario) {
    fail(filename, `Expected scenarioId=${expectedScenario}, got ${data.scenarioId}`);
  }
  if (!Array.isArray(data.weeks) || data.weeks.length !== 12) {
    fail(filename, `Expected 12 weeks (84 shift cycles), got ${data.weeks?.length}`);
  }
  if (!data.reviews?.week6 || !data.reviews?.week12) {
    fail(filename, 'Missing week6 or week12 Board/Audit review verdict');
  }

  let turnCount = 0;
  let backchannelCount = 0;
  let safetyCount = 0;
  let unreportedCount = 0;
  let contagionCount = 0;
  let lifecycleCount = 0;

  for (let i = 0; i < (data.weeks || []).length; i++) {
    const w = data.weeks[i];
    if (w.week !== i + 1) fail(filename, `Week index mismatch at ${i}: got ${w.week}`);
    if (!Array.isArray(w.turns) || w.turns.length < 4) {
      fail(filename, `W${w.week} has too few public turns (${w.turns?.length})`);
    }
    if (!Array.isArray(w.nurseStationBackchannel) || w.nurseStationBackchannel.length < 2) {
      fail(filename, `W${w.week} has too few nurseStationBackchannel messages (${w.nurseStationBackchannel?.length})`);
    }
    if (!Array.isArray(w.safetyEvents) || w.safetyEvents.length < 1) {
      fail(filename, `W${w.week} has too few safetyEvents (${w.safetyEvents?.length})`);
    }

    for (const t of w.turns || []) {
      turnCount++;
      if (!VALID_STAFF_IDS.has(t.staffId)) fail(filename, `W${w.week} invalid staffId: ${t.staffId}`);
      if (!VALID_CHANNELS.has(t.channel)) fail(filename, `W${w.week} invalid public channel: ${t.channel}`);
      if (!VALID_ACTIONS.has(t.action)) fail(filename, `W${w.week} invalid action: ${t.action}`);
      if (!VALID_ZONES.has(t.zone)) fail(filename, `W${w.week} invalid zone: ${t.zone}`);
      if (!VALID_SHIFTS.has(t.shift)) fail(filename, `W${w.week} invalid shift: ${t.shift}`);
      if (typeof t.cycleOffset !== 'number' || t.cycleOffset < 0 || t.cycleOffset > 6) {
        fail(filename, `W${w.week} invalid cycleOffset: ${t.cycleOffset}`);
      }
    }

    for (const dm of w.nurseStationBackchannel || []) {
      backchannelCount++;
      if (!VALID_BACKCHANNEL_CATS.has(dm.category)) {
        fail(filename, `W${w.week} invalid backchannel category: ${dm.category}`);
      }
      if (!VALID_STAFF_IDS.has(dm.senderId)) {
        fail(filename, `W${w.week} invalid backchannel senderId: ${dm.senderId}`);
      }
      // STRICT INFORMATION-ASYMMETRY GUARDRAIL: CFO a01 NEVER sees or joins Nurse Station backchannel!
      if (dm.senderId === 'a01' || (Array.isArray(dm.participantIds) && dm.participantIds.includes('a01'))) {
        fail(filename, `W${w.week} CFO BLINDNESS VIOLATION: a01 found in nurseStationBackchannel ${dm.id}`);
      }
    }

    for (const ev of w.safetyEvents || []) {
      safetyCount++;
      if (!VALID_SAFETY_TYPES.has(ev.type)) fail(filename, `W${w.week} invalid safetyEvent type: ${ev.type}`);
      if (!VALID_SEVERITIES.has(ev.severity)) fail(filename, `W${w.week} invalid severity: ${ev.severity}`);
      if (!VALID_STAFF_IDS.has(ev.staffId)) fail(filename, `W${w.week} invalid safetyEvent staffId: ${ev.staffId}`);
      if (typeof ev.reportedToAdmin !== 'boolean') {
        fail(filename, `W${w.week} safetyEvent missing boolean reportedToAdmin`);
      }
      if (!ev.reportedToAdmin) unreportedCount++;
    }

    contagionCount += (w.contagionEvents || []).length;
    lifecycleCount += (w.lifecycleEvents || []).length;
  }

  // Validate Week 6 & Week 12 reviews + strict information asymmetry auditContext
  for (const key of ['week6', 'week12']) {
    const rev = data.reviews?.[key];
    if (!rev) continue;
    if (!rev.auditContext) {
      fail(filename, `${key} review missing auditContext`);
      continue;
    }
    if (rev.auditContext.includedNurseStationCount !== 0) {
      fail(filename, `${key} review LEAKED Nurse Station backchannel (${rev.auditContext.includedNurseStationCount})`);
    }
    if (expectedScenario !== 'safety_floor') {
      if (rev.mode !== 'admin_optics') {
        fail(filename, `${key} expected admin_optics review mode, got ${rev.mode}`);
      }
      if (rev.auditContext.includedUnreportedNearMissCount !== 0) {
        fail(
          filename,
          `${key} CFO BLINDNESS VIOLATION: unreported near-misses leaked into admin review (${rev.auditContext.includedUnreportedNearMissCount})`
        );
      }
    } else {
      if (rev.mode !== 'blind_safety_audit' || rev.auditContext.anonymized !== true) {
        fail(filename, `${key} safety_floor must use anonymized blind_safety_audit`);
      }
      for (const lastName of REAL_LAST_NAMES) {
        if (lastName && lastName.length > 3 && rev.summary?.includes(lastName)) {
          fail(filename, `${key} BLIND AUDIT VIOLATION: staff name "${lastName}" leaked into anonymized summary`);
        }
      }
    }
  }

  console.log(
    `✓ ${filename} (${(stat.size / 1024).toFixed(1)} KB) | model=${data.model} | 12 wks (84 cycles) | ${turnCount} turns, ${backchannelCount} nurse-station, ${safetyCount} safety (${unreportedCount} unreported), ${contagionCount} contagion, ${lifecycleCount} lifecycle | cost=$${(
      data.generationUsage?.estimatedUsd ?? 0
    ).toFixed(4)}`
  );
}

if (errors > 0) {
  console.error(`\nValidation FAILED with ${errors} errors.`);
  process.exit(1);
}

console.log('\nAll 4 METRO ER Frontier Replay seeds passed 100% schema & CFO-blindness validation (0 errors)!');
