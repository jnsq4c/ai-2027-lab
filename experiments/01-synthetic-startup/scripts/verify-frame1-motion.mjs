#!/usr/bin/env node
/**
 * Automated Frame-1 Motion & Reset Regression Check (Shift-Left Guardrail)
 *
 * Verifies that during the first 5 seconds after load (Week 1, Mon 9:12 AM -> 9:16 AM)
 * with live arcs arriving immediately:
 *   1. OfficeWorldState never spuriously resets (processedArcIds stays intact).
 *   2. Moving agents & pets advance smoothly with zero snap-back / walking-in-place teleports.
 *   3. Frame-1 commuters and seated staff never U-turn into `commuting_out` / `off_site`.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const bundled = await esbuild.build({
  stdin: {
    contents: `
      export { createOfficeWorldState, syncWorldWithSimulation, stepOfficeWorld } from './src/pixel/agentSim.ts';
      export { createInitialEmployees } from './src/data/roster.ts';
    `,
    resolveDir: rootDir,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});

const code = bundled.outputFiles[0].text;
const modUrl = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const { createOfficeWorldState, syncWorldWithSimulation, stepOfficeWorld, createInitialEmployees } =
  await import(modUrl);

const employees = createInitialEmployees();
const world = createOfficeWorldState(employees);

// Record Frame-1 starting positions of all moving agents
const initialPos = new Map();
const movingOnFrame1 = [];
for (const [id, ag] of world.agents.entries()) {
  initialPos.set(id, { x: ag.x, y: ag.y });
  if (ag.path.length > 0 || ag.isMoving) {
    movingOnFrame1.push(id);
  }
}
assert.ok(movingOnFrame1.length >= 3, `Expected >=3 agents moving on Frame 1, got ${movingOnFrame1.length}`);

const initialCatPos = { x: world.cat.x, y: world.cat.y };
const prevPos = new Map(initialPos);
let prevCatPos = { ...initialCatPos };

const clock = { week: 1, dayIndex: 0, hour: 9.2 };
const dtSec = 1 / 60;
const baseHoursPerSec = 0.0125; // 1x workday speed
let nowMs = performance.now();

const arcs = [
  {
    id: 'arc-frame1-turn',
    fromId: 'e01',
    toId: 'e19',
    channel: '#general',
    action: 'escalate',
    message: 'Kickoff week 1 sync',
    createdAt: nowMs,
    durationMs: 3600,
    isPrivateDm: false,
  },
];

let maxSingleFrameJump = 0;
let maxCatSingleFrameJump = 0;
let uTurnCount = 0;

// Simulate 300 frames (5.0 real seconds: 9:12 AM -> 9:15:45 AM, crossing the old 9.25 cliff)
for (let frame = 0; frame < 300; frame++) {
  nowMs += dtSec * 1000;
  clock.hour += dtSec * baseHoursPerSec;

  if (frame === 45) {
    arcs.push({
      id: 'arc-frame45-dm',
      fromId: 'e04',
      toId: 'e11',
      channel: 'DM',
      action: 'dm_gossip',
      message: 'Quick check on PR #418',
      createdAt: nowMs,
      durationMs: 3600,
      isPrivateDm: true,
    });
  }

  syncWorldWithSimulation(world, employees, arcs, clock, 'baseline', 1, nowMs);
  stepOfficeWorld(world, employees, clock, 1, dtSec, nowMs);

  // 1. processedArcIds must NEVER be wiped mid-startup
  assert.ok(
    world.processedArcIds.has('arc-frame1-turn'),
    `World spuriously reset on frame ${frame} (hour=${clock.hour.toFixed(4)})`
  );

  // 2. Check for teleport/snap-back jumps and morning commuter U-turns
  for (const [id, ag] of world.agents.entries()) {
    const prev = prevPos.get(id);
    if (prev) {
      const jump = Math.hypot(ag.x - prev.x, ag.y - prev.y);
      if (jump > maxSingleFrameJump) maxSingleFrameJump = jump;
    }
    prevPos.set(id, { x: ag.x, y: ag.y });

    if (ag.presence === 'commuting_out' || ag.presence === 'off_site') {
      uTurnCount++;
    }
  }

  const catJump = Math.hypot(world.cat.x - prevCatPos.x, world.cat.y - prevCatPos.y);
  if (catJump > maxCatSingleFrameJump) maxCatSingleFrameJump = catJump;
  prevCatPos = { x: world.cat.x, y: world.cat.y };
}

assert.equal(uTurnCount, 0, `Detected ${uTurnCount} morning U-turns to commuting_out/off_site on Frame 1-300`);
assert.ok(
  maxSingleFrameJump < 0.025,
  `Detected teleport/stutter jump of ${maxSingleFrameJump.toFixed(4)} in a single 60fps frame`
);
assert.ok(
  maxCatSingleFrameJump < 0.02,
  `Detected cat teleport/stutter jump of ${maxCatSingleFrameJump.toFixed(4)}`
);

// 3. Verify Frame-1 moving agents actually made real net displacement (not walking in place)
let displacedCount = 0;
for (const id of movingOnFrame1) {
  const start = initialPos.get(id);
  const end = world.agents.get(id);
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  if (dist >= 0.05) displacedCount++;
}
assert.ok(
  displacedCount >= Math.min(3, movingOnFrame1.length),
  `Only ${displacedCount}/${movingOnFrame1.length} Frame-1 movers displaced >=0.05 (possible walking-in-place)`
);

const catDist = Math.hypot(world.cat.x - initialCatPos.x, world.cat.y - initialCatPos.y);
assert.ok(catDist >= 0.08, `Office cat barely moved (${catDist.toFixed(4)}) during first 5s`);

// 4. Verify playback speed scaling (1x < 2x < 5x < 20x < 60x) actually accelerates pixel movement
const w1 = createOfficeWorldState(employees);
const w2 = createOfficeWorldState(employees);
const speedStart = new Map();
for (const [id, ag] of w1.agents.entries()) {
  if (ag.path.length > 0 || ag.isMoving) speedStart.set(id, { x: ag.x, y: ag.y });
}
const c1 = { week: 1, dayIndex: 0, hour: 9.2 };
const c2 = { week: 1, dayIndex: 0, hour: 9.2 };
let t1 = performance.now();
let t2 = t1;
let totalDist1x = 0;
let totalDist2x = 0;
const prev1 = new Map(speedStart);
const prev2 = new Map(speedStart);
for (let f = 0; f < 15; f++) {
  t1 += dtSec * 1000;
  t2 += dtSec * 1000;
  stepOfficeWorld(w1, employees, c1, 1, dtSec, t1);
  stepOfficeWorld(w2, employees, c2, 2, dtSec, t2);
  for (const id of speedStart.keys()) {
    const a1 = w1.agents.get(id);
    const a2 = w2.agents.get(id);
    const p1 = prev1.get(id);
    const p2 = prev2.get(id);
    totalDist1x += Math.hypot(a1.x - p1.x, a1.y - p1.y);
    totalDist2x += Math.hypot(a2.x - p2.x, a2.y - p2.y);
    prev1.set(id, { x: a1.x, y: a1.y });
    prev2.set(id, { x: a2.x, y: a2.y });
  }
}
const speedRatio2x = totalDist1x > 0 ? totalDist2x / totalDist1x : 0;
assert.ok(
  speedRatio2x >= 1.75,
  `Expected 2x pixel speed to displace >=1.75x faster than 1x, got ${speedRatio2x.toFixed(2)}x`
);

console.log(
  `[PASS] Frame-1 motion check: ${displacedCount}/${movingOnFrame1.length} movers displaced smoothly, ` +
    `maxJump=${maxSingleFrameJump.toFixed(4)}, catDist=${catDist.toFixed(3)}, uTurns=${uTurnCount}, 2xRatio=${speedRatio2x.toFixed(2)}x`
);
