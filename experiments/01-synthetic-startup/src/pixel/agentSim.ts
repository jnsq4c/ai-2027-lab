import { Employee, MessageArc } from '../types';
import {
  EMPLOYEE_HOME_SEATS,
  findTilePath,
  HOTSPOTS,
  TILE_SIZE,
} from './officeMap';
import { EmoteType } from './sprites';

export type AgentBehavior =
  | 'working'
  | 'talking'
  | 'meeting'
  | 'sales_call'
  | 'lunch'
  | 'lounge'
  | 'leaving';

export interface AgentRuntime {
  id: string;
  x: number; // world px center
  y: number; // world px footY
  tx: number;
  ty: number;
  facing: 'up' | 'down' | 'left' | 'right';
  path: Array<{ tx: number; ty: number }>;
  isSitting: boolean;
  behavior: AgentBehavior;
  emote: EmoteType | null;
  emoteUntil: number;
  holdUntil: number;
  carryingBox: boolean;
  hasLeftBuilding: boolean;
  lastStatus: Employee['status'];
}

export interface DoorDashState {
  active: boolean;
  phase: 'entering' | 'dropping' | 'leaving';
  x: number;
  y: number;
  path: Array<{ tx: number; ty: number }>;
  pauseUntil: number;
  carryingBags: boolean;
  bagsDroppedUntil: number;
  lastTriggeredWeek: number;
}

export interface PixelWorldState {
  agents: Map<string, AgentRuntime>;
  doordash: DoorDashState;
  processedArcIds: Set<string>;
  hotspotCursor: number;
}

function tileToWorld(tx: number, ty: number) {
  return {
    x: tx * TILE_SIZE + TILE_SIZE / 2,
    y: ty * TILE_SIZE + TILE_SIZE - 2,
  };
}

export function createPixelWorldState(employees: Employee[]): PixelWorldState {
  const agents = new Map<string, AgentRuntime>();
  const now = performance.now();

  for (const emp of employees) {
    const home = EMPLOYEE_HOME_SEATS[emp.id] ?? {
      tx: 15,
      ty: 11,
      facing: 'down' as const,
      zone: 'entrance' as const,
    };
    const pos = tileToWorld(home.tx, home.ty);
    agents.set(emp.id, {
      id: emp.id,
      x: pos.x,
      y: pos.y,
      tx: home.tx,
      ty: home.ty,
      facing: home.facing,
      path: [],
      isSitting: true,
      behavior: 'working',
      emote: null,
      emoteUntil: 0,
      holdUntil: now + 1500,
      carryingBox: false,
      hasLeftBuilding: false,
      lastStatus: emp.status,
    });
  }

  // Frame 1 liveliness: start a few employees already strolling/lounging + DoorDash courier arriving!
  const doorPos = tileToWorld(HOTSPOTS.entranceDoor.tx, HOTSPOTS.entranceDoor.ty);
  const doordash: DoorDashState = {
    active: true,
    phase: 'entering',
    x: doorPos.x,
    y: doorPos.y,
    path: findTilePath(
      HOTSPOTS.entranceDoor.tx,
      HOTSPOTS.entranceDoor.ty,
      HOTSPOTS.doordashDropoff.tx,
      HOTSPOTS.doordashDropoff.ty
    ),
    pauseUntil: 0,
    carryingBags: true,
    bagsDroppedUntil: 0,
    lastTriggeredWeek: 0,
  };

  const state: PixelWorldState = {
    agents,
    doordash,
    processedArcIds: new Set(),
    hotspotCursor: 0,
  };

  // Seed 3 initial Frame-1 animations (lounge coffee, meeting pod, strolling)
  sendAgentTo(state, 'e16', HOTSPOTS.espressoCounter[0].tx, HOTSPOTS.espressoCounter[0].ty, 'up', 'lunch', 'coffee', now, 5000);
  sendAgentTo(state, 'e21', HOTSPOTS.loungeSpots[0].tx, HOTSPOTS.loungeSpots[0].ty, 'right', 'lounge', '?', now, 5500);
  sendAgentTo(state, 'e20', HOTSPOTS.phoneBooths[0].tx, HOTSPOTS.phoneBooths[0].ty, 'down', 'sales_call', 'phone', now, 5000);

  return state;
}

function sendAgentTo(
  world: PixelWorldState,
  empId: string,
  goalTx: number,
  goalTy: number,
  endFacing: 'up' | 'down' | 'left' | 'right',
  behavior: AgentBehavior,
  emote: EmoteType | null,
  nowMs: number,
  holdMs: number
) {
  const ag = world.agents.get(empId);
  if (!ag || ag.hasLeftBuilding) return;

  ag.path = findTilePath(ag.tx, ag.ty, goalTx, goalTy);
  ag.facing = endFacing;
  ag.behavior = behavior;
  ag.isSitting = ag.path.length === 0 && (behavior === 'working' || behavior === 'meeting');
  if (emote) {
    ag.emote = emote;
    ag.emoteUntil = nowMs + Math.max(2600, holdMs);
  }
  ag.holdUntil = nowMs + holdMs;
}

/**
 * Translates incoming weekly simulation arcs/actions & status changes into live RPG office behaviors.
 */
export function syncSimulationEvents(
  world: PixelWorldState,
  employees: Employee[],
  arcs: MessageArc[],
  week: number,
  nowMs: number
) {
  // Detect reset (week === 0 and processed arcs had items)
  if (week === 0 && world.processedArcIds.size > 0) {
    const fresh = createPixelWorldState(employees);
    world.agents = fresh.agents;
    world.doordash = fresh.doordash;
    world.processedArcIds = fresh.processedArcIds;
    world.hotspotCursor = 0;
    return;
  }

  // Trigger DoorDash lunch run every 3 weeks (W3, W6, W9, W12, W15, W18, W21)
  if (
    week > 0 &&
    week % 3 === 0 &&
    world.doordash.lastTriggeredWeek !== week &&
    !world.doordash.active
  ) {
    world.doordash.lastTriggeredWeek = week;
    const doorPos = tileToWorld(HOTSPOTS.entranceDoor.tx, HOTSPOTS.entranceDoor.ty);
    world.doordash.active = true;
    world.doordash.phase = 'entering';
    world.doordash.x = doorPos.x;
    world.doordash.y = doorPos.y;
    world.doordash.carryingBags = true;
    world.doordash.path = findTilePath(
      HOTSPOTS.entranceDoor.tx,
      HOTSPOTS.entranceDoor.ty,
      HOTSPOTS.doordashDropoff.tx,
      HOTSPOTS.doordashDropoff.ty
    );

    // Send 2 active employees on a lunch break to the Espresso / Lunch counter
    const activeEmps = employees.filter(
      (e) => (e.status === 'active' || e.status === 'promoted') && e.id !== 'e01'
    );
    for (let i = 0; i < 2; i++) {
      const diner = activeEmps[(week * 5 + i * 7) % activeEmps.length];
      if (!diner) continue;
      const spot = HOTSPOTS.espressoCounter[(week + i) % HOTSPOTS.espressoCounter.length];
      sendAgentTo(world, diner.id, spot.tx, spot.ty, spot.facing, 'lunch', 'coffee', nowMs, 5500);
    }
  }

  // Handle status transitions (Promoted / Fired / Quit)
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag) continue;
    if (emp.status !== ag.lastStatus) {
      ag.lastStatus = emp.status;
      if (emp.status === 'promoted') {
        ag.emote = '$$';
        ag.emoteUntil = nowMs + 6000;
      } else if (emp.status === 'fired' || emp.status === 'quit') {
        ag.carryingBox = emp.status === 'fired';
        ag.behavior = 'leaving';
        ag.isSitting = false;
        ag.emote = '!';
        ag.emoteUntil = nowMs + 5000;
        ag.path = findTilePath(ag.tx, ag.ty, HOTSPOTS.entranceDoor.tx, HOTSPOTS.entranceDoor.ty);
        ag.holdUntil = nowMs + 999999;
      }
    }
  }

  // Process newly spawned MessageArcs from the weekly JSON stream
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

    world.hotspotCursor = (world.hotspotCursor + 1) % 1000;
    const cursor = world.hotspotCursor;
    const home = EMPLOYEE_HOME_SEATS[arc.fromId];

    switch (arc.action) {
      case 'ship': {
        if (home) {
          sendAgentTo(world, arc.fromId, home.tx, home.ty, home.facing, 'working', 'check', nowMs, 4200);
        }
        break;
      }
      case 'rescue_prod': {
        if (home) {
          sendAgentTo(world, arc.fromId, home.tx, home.ty, home.facing, 'working', 'bug', nowMs, 4500);
        }
        break;
      }
      case 'close_deal': {
        // Move to acoustic Phone Booth or Glass Meeting Pod
        if (cursor % 2 === 0) {
          const booth = HOTSPOTS.phoneBooths[cursor % HOTSPOTS.phoneBooths.length];
          sendAgentTo(world, arc.fromId, booth.tx, booth.ty, booth.facing, 'sales_call', '$$', nowMs, 5200);
        } else {
          const pod = HOTSPOTS.meetingPod[cursor % HOTSPOTS.meetingPod.length];
          sendAgentTo(world, arc.fromId, pod.tx, pod.ty, pod.facing, 'meeting', 'phone', nowMs, 5200);
        }
        break;
      }
      case 'escalate': {
        const seat = HOTSPOTS.boardroomSeats[cursor % HOTSPOTS.boardroomSeats.length];
        sendAgentTo(world, arc.fromId, seat.tx, seat.ty, seat.facing, 'meeting', '!', nowMs, 5000);
        break;
      }
      case 'slack_theater': {
        // Show off near the Boardroom / center corridor or Lounge
        const spot =
          cursor % 2 === 0
            ? HOTSPOTS.watercoolerSpots[cursor % HOTSPOTS.watercoolerSpots.length]
            : HOTSPOTS.boardroomSeats[cursor % 2];
        sendAgentTo(world, arc.fromId, spot.tx, spot.ty, spot.facing, 'talking', 'lightbulb', nowMs, 4800);
        break;
      }
      case 'gossip':
      case 'coast': {
        // Cluster in Beanbag Lounge or Espresso Counter
        const useCafe = arc.channel === '#watercooler' && cursor % 2 === 0;
        const list = useCafe ? HOTSPOTS.espressoCounter : HOTSPOTS.loungeSpots;
        const spot = list[cursor % list.length];
        sendAgentTo(
          world,
          arc.fromId,
          spot.tx,
          spot.ty,
          spot.facing,
          useCafe ? 'lunch' : 'lounge',
          useCafe ? 'coffee' : '?',
          nowMs,
          5200
        );
        break;
      }
      case 'mentor': {
        // Walk over toward target employee to talk face-to-face
        const targetAg = world.agents.get(arc.toId);
        if (targetAg && !targetAg.hasLeftBuilding) {
          const meetTx = Math.max(1, Math.min(28, targetAg.tx + (cursor % 2 === 0 ? 1 : -1)));
          const meetTy = Math.max(4, Math.min(22, targetAg.ty));
          sendAgentTo(world, arc.fromId, meetTx, meetTy, 'down', 'talking', 'lightbulb', nowMs, 4600);
          targetAg.emote = 'check';
          targetAg.emoteUntil = nowMs + 3400;
        }
        break;
      }
    }
  }
}

/**
 * Advances walking kinematics for all 25 agents and the DoorDash courier (dtSec in seconds).
 */
export function stepPixelWorld(
  world: PixelWorldState,
  employees: Employee[],
  dtSec: number,
  nowMs: number
) {
  const walkSpeedPx = 44; // crisp RPG walking speed (virtual px/sec)

  // 1. Step all 25 employee sprites
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag || ag.hasLeftBuilding) continue;

    if (ag.emote && nowMs > ag.emoteUntil) {
      ag.emote = null;
    }

    if (ag.path.length > 0) {
      ag.isSitting = false;
      const next = ag.path[0];
      const target = tileToWorld(next.tx, next.ty);
      const dx = target.x - ag.x;
      const dy = target.y - ag.y;
      const dist = Math.hypot(dx, dy);

      if (Math.abs(dx) > Math.abs(dy)) {
        ag.facing = dx > 0 ? 'right' : 'left';
      } else if (Math.abs(dy) > 0.2) {
        ag.facing = dy > 0 ? 'down' : 'up';
      }

      const step = walkSpeedPx * dtSec;
      if (dist <= step) {
        ag.x = target.x;
        ag.y = target.y;
        ag.tx = next.tx;
        ag.ty = next.ty;
        ag.path.shift();
        if (ag.path.length === 0) {
          if (ag.behavior === 'leaving') {
            ag.hasLeftBuilding = true;
          } else {
            const home = EMPLOYEE_HOME_SEATS[emp.id];
            if (home && ag.tx === home.tx && ag.ty === home.ty) {
              ag.facing = home.facing;
              ag.isSitting = true;
            } else if (ag.behavior === 'meeting' || ag.behavior === 'lounge') {
              ag.isSitting = true;
            }
          }
        }
      } else {
        ag.x += (dx / dist) * step;
        ag.y += (dy / dist) * step;
      }
    } else if (ag.behavior !== 'working' && ag.behavior !== 'leaving' && nowMs > ag.holdUntil) {
      // Return smoothly to home desk after finishing coffee/meeting/chat
      const home = EMPLOYEE_HOME_SEATS[emp.id];
      if (home) {
        ag.behavior = 'working';
        ag.path = findTilePath(ag.tx, ag.ty, home.tx, home.ty);
        if (ag.path.length === 0) {
          ag.facing = home.facing;
          ag.isSitting = true;
        }
      }
    }
  }

  // 2. Step red-capped DoorDash courier
  const dd = world.doordash;
  if (dd.active) {
    if (dd.phase === 'dropping') {
      if (nowMs >= dd.pauseUntil) {
        dd.phase = 'leaving';
        dd.carryingBags = false;
        dd.bagsDroppedUntil = nowMs + 14000;
        dd.path = findTilePath(
          HOTSPOTS.doordashDropoff.tx,
          HOTSPOTS.doordashDropoff.ty,
          HOTSPOTS.entranceDoor.tx,
          HOTSPOTS.entranceDoor.ty
        );
      }
    } else if (dd.path.length > 0) {
      const next = dd.path[0];
      const target = tileToWorld(next.tx, next.ty);
      const dx = target.x - dd.x;
      const dy = target.y - dd.y;
      const dist = Math.hypot(dx, dy);
      const step = 48 * dtSec;
      if (dist <= step) {
        dd.x = target.x;
        dd.y = target.y;
        dd.path.shift();
        if (dd.path.length === 0) {
          if (dd.phase === 'entering') {
            dd.phase = 'dropping';
            dd.pauseUntil = nowMs + 1600;
          } else {
            dd.active = false;
          }
        }
      } else {
        dd.x += (dx / dist) * step;
        dd.y += (dy / dist) * step;
      }
    }
  }
}
