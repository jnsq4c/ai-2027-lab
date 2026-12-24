import { Employee, MessageArc } from '../types';
import {
  ACTIVITY_SPOTS,
  EMPLOYEE_HOME_SPOTS,
  Facing,
  findNearestNodeId,
  findWaypointPath,
  Spot,
} from './officeWaypoints';
import { EmoteKey } from './spriteAtlas';

export type AgentActivity =
  | 'working'
  | 'talking'
  | 'meeting'
  | 'sales_call'
  | 'break'
  | 'leaving';

export interface AgentEntity {
  id: string;
  /** Normalized 0.0 - 1.0 coordinates of character feet on office-bg.png */
  x: number;
  y: number;
  facing: Facing;
  endFacing: Facing;
  currentNodeId: string;
  path: Array<{ x: number; y: number }>;
  isMoving: boolean;
  seatedBehindFurniture: boolean;
  activity: AgentActivity;
  emote: EmoteKey | null;
  emoteUntil: number;
  holdUntil: number;
  hasLeftBuilding: boolean;
  lastStatus: Employee['status'];
}

export interface DoorDashEntity {
  active: boolean;
  phase: 'entering' | 'dropping' | 'leaving';
  x: number;
  y: number;
  facing: Facing;
  path: Array<{ x: number; y: number }>;
  pauseUntil: number;
  destination: 'reception' | 'lunch';
  lastTriggeredWeek: number;
  /** Alternates 0 (sprites.png courier) and 1 (sprites-2.png female courier) */
  variant: 0 | 1;
}

export interface OfficeDogEntity {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: 'left' | 'right';
  sleeping: boolean;
  nextStateChangeMs: number;
}

export interface OfficeCatEntity {
  x: number;
  y: number;
  currentNodeId: string;
  path: Array<{ x: number; y: number }>;
  facing: 'left' | 'right';
  sleeping: boolean;
  nextStateChangeMs: number;
  spotIndex: number;
}

export interface OfficeWorldState {
  agents: Map<string, AgentEntity>;
  courier: DoorDashEntity;
  deliveryCount: number;
  dog: OfficeDogEntity;
  cat: OfficeCatEntity;
  processedArcIds: Set<string>;
  cursor: number;
}

/**
 * Additive roster sprinkle: 1 employee per matching role uses sprites-2.png
 * while the remaining 21 employees stay on their existing sprites.png appearances.
 */
export const SPRITES2_ROLE_MAP: Record<string, number> = {
  e02: 0, // Elena Rostova (CTO & Co-Founder) -> Row 0 Female Founder
  e05: 1, // Priya Nair (Senior ML Eng) -> Row 1 Female Software Engineer
  e22: 2, // Omar Farooq (Mid-Market AE) -> Row 2 Bearded Male Sales Rep
  e15: 3, // Maya Chen (Senior PM) -> Row 3 Female Product Manager
};

const DOG_SPOTS: Array<{ x: number; y: number }> = [
  { x: 0.815, y: 0.875 },
  { x: 0.885, y: 0.865 },
  { x: 0.785, y: 0.905 },
  { x: 0.895, y: 0.825 },
];

/** Scenic spots for the Orange Tabby Office Cat: sunlit window desks, espresso bar, beanbag lounge */
const CAT_SPOTS: Array<{ x: number; y: number; entryNode: string }> = [
  { x: 0.215, y: 0.445, entryNode: 'eng_top_aisle' }, // Sunlit top-left window desks
  { x: 0.815, y: 0.465, entryNode: 'cafe_bar' }, // Espresso bar sunny floor
  { x: 0.885, y: 0.895, entryNode: 'lounge_center' }, // Beanbag lounge teal rug
  { x: 0.745, y: 0.465, entryNode: 'cafe_center' }, // Picnic lunch tables
  { x: 0.115, y: 0.445, entryNode: 'eng_top_aisle' }, // Warm sunbeam by left window
];

export function roleRowForDepartment(dept: Employee['department']): number {
  switch (dept) {
    case 'Leadership':
      return 0; // Founder / CEO
    case 'Engineering':
      return 1; // Software Engineer
    case 'Sales':
      return 2; // Sales Rep w/ headset
    case 'Product':
      return 3; // Product Manager
  }
}

function buildRoute(fromX: number, fromY: number, fromNode: string, dest: Spot) {
  const startNode = fromNode || findNearestNodeId(fromX, fromY);
  const spine = findWaypointPath(startNode, dest.entryNode);
  const pts: Array<{ x: number; y: number }> = [];
  for (const p of spine) {
    if (Math.hypot(p.x - fromX, p.y - fromY) > 0.012) {
      pts.push(p);
    }
  }
  pts.push({ x: dest.x, y: dest.y });
  return pts;
}

function dispatchAgent(
  world: OfficeWorldState,
  empId: string,
  dest: Spot,
  activity: AgentActivity,
  emote: EmoteKey | null,
  nowMs: number,
  holdMs: number
) {
  const ag = world.agents.get(empId);
  if (!ag || ag.hasLeftBuilding) return;

  ag.path = buildRoute(ag.x, ag.y, ag.currentNodeId, dest);
  ag.currentNodeId = dest.entryNode;
  ag.endFacing = dest.facing;
  ag.seatedBehindFurniture = Boolean(dest.seatedBehindFurniture);
  ag.activity = activity;
  ag.isMoving = ag.path.length > 0;
  if (emote) {
    ag.emote = emote;
    ag.emoteUntil = nowMs + Math.max(2600, holdMs);
  }
  ag.holdUntil = nowMs + holdMs;
}

function spawnDoorDash(
  world: OfficeWorldState,
  destination: 'reception' | 'lunch',
  week: number
) {
  const spawn = ACTIVITY_SPOTS.entranceSpawn;
  const target =
    destination === 'reception'
      ? ACTIVITY_SPOTS.receptionDropoff
      : ACTIVITY_SPOTS.lunchDropoff;

  // Alternate between sprites-2.png courier (1) and sprites.png courier (0)
  const variant: 0 | 1 = world.deliveryCount % 2 === 0 ? 1 : 0;
  world.deliveryCount += 1;

  world.courier = {
    active: true,
    phase: 'entering',
    x: spawn.x,
    y: spawn.y,
    facing: 'back',
    path: buildRoute(spawn.x, spawn.y, spawn.entryNode, target),
    pauseUntil: 0,
    destination,
    lastTriggeredWeek: week,
    variant,
  };
}

export function createOfficeWorldState(employees: Employee[]): OfficeWorldState {
  const agents = new Map<string, AgentEntity>();
  const now = performance.now();

  for (const emp of employees) {
    const home = EMPLOYEE_HOME_SPOTS[emp.id] ?? ACTIVITY_SPOTS.hallwayChat[0];
    agents.set(emp.id, {
      id: emp.id,
      x: home.x,
      y: home.y,
      facing: home.facing,
      endFacing: home.facing,
      currentNodeId: home.entryNode,
      path: [],
      isMoving: false,
      seatedBehindFurniture: Boolean(home.seatedBehindFurniture),
      activity: 'working',
      emote: null,
      emoteUntil: 0,
      holdUntil: now + 1500,
      hasLeftBuilding: false,
      lastStatus: emp.status,
    });
  }

  const world: OfficeWorldState = {
    agents,
    courier: {
      active: false,
      phase: 'entering',
      x: ACTIVITY_SPOTS.entranceSpawn.x,
      y: ACTIVITY_SPOTS.entranceSpawn.y,
      facing: 'back',
      path: [],
      pauseUntil: 0,
      destination: 'reception',
      lastTriggeredWeek: -1,
      variant: 1,
    },
    deliveryCount: 0,
    dog: {
      x: DOG_SPOTS[0].x,
      y: DOG_SPOTS[0].y,
      targetX: DOG_SPOTS[0].x,
      targetY: DOG_SPOTS[0].y,
      facing: 'left',
      sleeping: true,
      nextStateChangeMs: now + 4500,
    },
    cat: {
      x: CAT_SPOTS[0].x,
      y: CAT_SPOTS[0].y,
      currentNodeId: CAT_SPOTS[0].entryNode,
      path: [],
      facing: 'right',
      sleeping: false,
      nextStateChangeMs: now + 1200,
      spotIndex: 0,
    },
    processedArcIds: new Set(),
    cursor: 0,
  };

  // Start the Orange Tabby Cat strolling from the sunlit window desks toward the Espresso Bar on Frame 1
  const firstCatDest = CAT_SPOTS[1];
  const catSpine = findWaypointPath(world.cat.currentNodeId, firstCatDest.entryNode);
  world.cat.path = [...catSpine, { x: firstCatDest.x, y: firstCatDest.y }];
  world.cat.currentNodeId = firstCatDest.entryNode;
  world.cat.spotIndex = 1;

  // Frame 1 immediate life: alternating DoorDash courier walking in to reception + 3 employees in motion
  spawnDoorDash(world, 'reception', 0);
  dispatchAgent(world, 'e16', ACTIVITY_SPOTS.espressoLunch[0], 'break', 'coffee', now, 5200);
  dispatchAgent(world, 'e22', ACTIVITY_SPOTS.hallwayChat[0], 'talking', '?', now, 4800);
  dispatchAgent(world, 'e06', ACTIVITY_SPOTS.boardroom[0], 'meeting', 'lightbulb', now, 5400);

  return world;
}

export function syncWorldWithSimulation(
  world: OfficeWorldState,
  employees: Employee[],
  arcs: MessageArc[],
  week: number,
  nowMs: number
) {
  // Detect scenario reset
  if (week === 0 && world.processedArcIds.size > 0) {
    const fresh = createOfficeWorldState(employees);
    world.agents = fresh.agents;
    world.courier = fresh.courier;
    world.deliveryCount = fresh.deliveryCount;
    world.dog = fresh.dog;
    world.cat = fresh.cat;
    world.processedArcIds = fresh.processedArcIds;
    world.cursor = 0;
    return;
  }

  // Periodic DoorDash delivery every 3 weeks (alternating reception & lunch tables)
  if (
    week > 0 &&
    week % 3 === 0 &&
    world.courier.lastTriggeredWeek !== week &&
    !world.courier.active
  ) {
    const dest = week % 6 === 0 ? 'lunch' : 'reception';
    spawnDoorDash(world, dest, week);

    // Send 2 active employees on lunch/coffee break
    const active = employees.filter(
      (e) => (e.status === 'active' || e.status === 'promoted') && e.id !== 'e01'
    );
    for (let i = 0; i < 2; i++) {
      const emp = active[(week * 5 + i * 7) % active.length];
      if (!emp) continue;
      const spot = ACTIVITY_SPOTS.espressoLunch[(week + i) % ACTIVITY_SPOTS.espressoLunch.length];
      dispatchAgent(world, emp.id, spot, 'break', i === 0 ? 'lunch' : 'coffee', nowMs, 5600);
    }
  }

  // Sync Exec Review status transitions (Promoted / Fired / Quit)
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag) continue;
    if (emp.status !== ag.lastStatus) {
      ag.lastStatus = emp.status;
      if (emp.status === 'promoted') {
        ag.emote = '$$';
        ag.emoteUntil = nowMs + 6000;
      } else if (emp.status === 'fired' || emp.status === 'quit') {
        dispatchAgent(
          world,
          emp.id,
          ACTIVITY_SPOTS.entranceSpawn,
          'leaving',
          '!',
          nowMs,
          999999
        );
      }
    }
  }

  // Wire weekly simulation actions to hallway-routed movement & Row 5 pixel emotes
  for (const arc of arcs) {
    if (world.processedArcIds.has(arc.id)) continue;
    world.processedArcIds.add(arc.id);
    if (world.processedArcIds.size > 200) {
      const first = world.processedArcIds.values().next().value;
      if (first) world.processedArcIds.delete(first);
    }

    const fromEmp = employees.find((e) => e.id === arc.fromId);
    const ag = world.agents.get(arc.fromId);
    if (!fromEmp || !ag || fromEmp.status === 'fired' || fromEmp.status === 'quit') continue;

    world.cursor = (world.cursor + 1) % 1000;
    const c = world.cursor;
    const home = EMPLOYEE_HOME_SPOTS[arc.fromId];

    switch (arc.action) {
      case 'ship': {
        if (home) {
          dispatchAgent(world, arc.fromId, home, 'working', 'lightbulb', nowMs, 4200);
        }
        break;
      }
      case 'rescue_prod': {
        if (home) {
          dispatchAgent(world, arc.fromId, home, 'working', '!', nowMs, 4600);
        }
        break;
      }
      case 'close_deal': {
        // Phone Booths or Glass Meeting Pod with $$ emote
        const spot =
          c % 2 === 0
            ? ACTIVITY_SPOTS.phoneBooths[c % ACTIVITY_SPOTS.phoneBooths.length]
            : ACTIVITY_SPOTS.meetingPod[c % ACTIVITY_SPOTS.meetingPod.length];
        dispatchAgent(world, arc.fromId, spot, 'sales_call', '$$', nowMs, 5200);
        break;
      }
      case 'escalate': {
        // Walk into Moss-Wall Boardroom through glass door with ! emote
        const spot = ACTIVITY_SPOTS.boardroom[c % ACTIVITY_SPOTS.boardroom.length];
        dispatchAgent(world, arc.fromId, spot, 'meeting', '!', nowMs, 5200);
        break;
      }
      case 'slack_theater': {
        // Walk to main hallway or Boardroom showing off with lightbulb / !
        const spot =
          c % 2 === 0
            ? ACTIVITY_SPOTS.hallwayChat[c % ACTIVITY_SPOTS.hallwayChat.length]
            : ACTIVITY_SPOTS.boardroom[c % ACTIVITY_SPOTS.boardroom.length];
        dispatchAgent(
          world,
          arc.fromId,
          spot,
          'talking',
          c % 3 === 0 ? '!' : 'lightbulb',
          nowMs,
          4900
        );
        break;
      }
      case 'gossip':
      case 'coast': {
        // Espresso bar or Beanbag lounge with ? or coffee/lunch
        const useCafe = arc.channel === '#watercooler' && c % 2 === 0;
        const list = useCafe ? ACTIVITY_SPOTS.espressoLunch : ACTIVITY_SPOTS.lounge;
        const spot = list[c % list.length];
        const emote: EmoteKey = useCafe ? (c % 4 === 0 ? 'lunch' : 'coffee') : '?';
        dispatchAgent(world, arc.fromId, spot, 'break', emote, nowMs, 5200);
        break;
      }
      case 'mentor': {
        // Meet collaborator in the concrete hallway or Glass Meeting Pod
        const spot =
          c % 2 === 0
            ? ACTIVITY_SPOTS.hallwayChat[c % ACTIVITY_SPOTS.hallwayChat.length]
            : ACTIVITY_SPOTS.meetingPod[c % ACTIVITY_SPOTS.meetingPod.length];
        dispatchAgent(world, arc.fromId, spot, 'talking', 'lightbulb', nowMs, 4600);
        const targetAg = world.agents.get(arc.toId);
        if (targetAg && !targetAg.hasLeftBuilding) {
          targetAg.emote = '?';
          targetAg.emoteUntil = nowMs + 3200;
        }
        break;
      }
    }
  }
}

export function stepOfficeWorld(
  world: OfficeWorldState,
  employees: Employee[],
  dtSec: number,
  nowMs: number
) {
  // Normalized walking speed (~0.115 map widths per second -> smooth natural RPG pace)
  const speed = 0.115;

  // 1. Step all 25 employees
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag || ag.hasLeftBuilding) continue;

    if (ag.emote && nowMs > ag.emoteUntil) {
      ag.emote = null;
    }

    if (ag.path.length > 0) {
      ag.isMoving = true;
      const next = ag.path[0];
      const dx = next.x - ag.x;
      const dy = next.y - ag.y;
      // Aspect-corrected distance (16:9 -> dy spans 9/16 of dx in pixels)
      const dist = Math.hypot(dx, dy * (9 / 16));

      if (Math.abs(dx) > Math.abs(dy * (9 / 16)) * 0.9) {
        ag.facing = dx >= 0 ? 'right' : 'left';
      } else {
        ag.facing = dy >= 0 ? 'front' : 'back';
      }

      const step = speed * dtSec;
      if (dist <= step || dist < 0.002) {
        ag.x = next.x;
        ag.y = next.y;
        ag.path.shift();
        if (ag.path.length === 0) {
          ag.isMoving = false;
          ag.facing = ag.endFacing;
          if (ag.activity === 'leaving') {
            ag.hasLeftBuilding = true;
          }
        }
      } else {
        const ratio = step / dist;
        ag.x += dx * ratio;
        ag.y += dy * ratio;
      }
    } else if (
      ag.activity !== 'working' &&
      ag.activity !== 'leaving' &&
      nowMs > ag.holdUntil
    ) {
      // Return cleanly to assigned desk via concrete hallways
      const home = EMPLOYEE_HOME_SPOTS[emp.id];
      if (home) {
        dispatchAgent(world, emp.id, home, 'working', null, nowMs, 3000);
      }
    }
  }

  // 2. Step DoorDash Courier
  const dd = world.courier;
  if (dd.active) {
    if (dd.phase === 'dropping') {
      dd.facing = 'front';
      if (nowMs >= dd.pauseUntil) {
        dd.phase = 'leaving';
        const fromNode =
          dd.destination === 'reception' ? 'reception_front' : 'cafe_center';
        dd.path = buildRoute(dd.x, dd.y, fromNode, ACTIVITY_SPOTS.entranceSpawn);
      }
    } else if (dd.path.length > 0) {
      const next = dd.path[0];
      const dx = next.x - dd.x;
      const dy = next.y - dd.y;
      const dist = Math.hypot(dx, dy * (9 / 16));

      if (Math.abs(dx) > Math.abs(dy * (9 / 16)) * 0.85) {
        dd.facing = dx >= 0 ? 'right' : 'left';
      } else {
        dd.facing = dy >= 0 ? 'front' : 'back';
      }

      const step = 0.125 * dtSec;
      if (dist <= step || dist < 0.002) {
        dd.x = next.x;
        dd.y = next.y;
        dd.path.shift();
        if (dd.path.length === 0) {
          if (dd.phase === 'entering') {
            dd.phase = 'dropping';
            dd.pauseUntil = nowMs + 2200;
          } else {
            dd.active = false;
          }
        }
      } else {
        const ratio = step / dist;
        dd.x += dx * ratio;
        dd.y += dy * ratio;
      }
    }
  }

  // 3. Step Office Dog (napping & gently roaming the Bottom-Right Beanbag Lounge)
  const dog = world.dog;
  if (dog.sleeping) {
    if (nowMs >= dog.nextStateChangeMs) {
      dog.sleeping = false;
      const pick = DOG_SPOTS[Math.floor((nowMs / 1000) % DOG_SPOTS.length)];
      dog.targetX = pick.x;
      dog.targetY = pick.y;
    }
  } else {
    const dx = dog.targetX - dog.x;
    const dy = dog.targetY - dog.y;
    const dist = Math.hypot(dx, dy * (9 / 16));
    if (Math.abs(dx) > 0.002) {
      dog.facing = dx >= 0 ? 'right' : 'left';
    }
    const step = 0.045 * dtSec;
    if (dist <= step || dist < 0.003) {
      dog.x = dog.targetX;
      dog.y = dog.targetY;
      dog.sleeping = true;
      dog.nextStateChangeMs = nowMs + 6500;
    } else {
      const ratio = step / dist;
      dog.x += dx * ratio;
      dog.y += dy * ratio;
    }
  }

  // 4. Step Orange Tabby Office Cat (wanders sunlit window desks, espresso bar, beanbag lounge + naps)
  const cat = world.cat;
  if (cat.sleeping) {
    if (nowMs >= cat.nextStateChangeMs) {
      cat.sleeping = false;
      cat.spotIndex = (cat.spotIndex + 1) % CAT_SPOTS.length;
      const dest = CAT_SPOTS[cat.spotIndex];
      const spine = findWaypointPath(cat.currentNodeId, dest.entryNode);
      cat.path = [...spine, { x: dest.x, y: dest.y }];
      cat.currentNodeId = dest.entryNode;
    }
  } else if (cat.path.length > 0) {
    const next = cat.path[0];
    const dx = next.x - cat.x;
    const dy = next.y - cat.y;
    const dist = Math.hypot(dx, dy * (9 / 16));
    if (Math.abs(dx) > 0.002) {
      cat.facing = dx >= 0 ? 'right' : 'left';
    }
    const step = 0.068 * dtSec;
    if (dist <= step || dist < 0.003) {
      cat.x = next.x;
      cat.y = next.y;
      cat.path.shift();
      if (cat.path.length === 0) {
        cat.sleeping = true;
        cat.nextStateChangeMs = nowMs + 5800;
      }
    } else {
      const ratio = step / dist;
      cat.x += dx * ratio;
      cat.y += dy * ratio;
    }
  }
}
