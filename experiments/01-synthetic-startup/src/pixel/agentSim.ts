import {
  Employee,
  MessageArc,
  OfficePresenceCounts,
  PlaybackSpeed,
  ScenarioId,
  SimClock,
  SlackChannel,
} from '../types';
import {
  ACTIVITY_SPOTS,
  EMPLOYEE_HOME_SPOTS,
  Facing,
  findNearestNodeId,
  findWaypointPath,
  Spot,
} from './officeWaypoints';
import { EmoteKey } from './spriteAtlas';

export type EmoteOrWhisper = EmoteKey | 'whisper';

/** Exhaustive walk-speed multipliers for every PlaybackSpeed (compile-checked via Record). */
export const PIXEL_WALK_SPEED_MULT: Record<PlaybackSpeed, number> = {
  1: 1.0,
  2: 1.9,
  5: 3.1,
  20: 5.5,
  60: 9.5,
};

/** Exhaustive activity-hold scaling for every PlaybackSpeed (compile-checked via Record). */
export const HOLD_SCALE_BY_SPEED: Record<PlaybackSpeed, number> = {
  1: 1.0,
  2: 0.65,
  5: 0.45,
  20: 0.28,
  60: 0.16,
};

export type AgentActivity =
  | 'working'
  | 'staying_late'
  | 'talking'
  | 'meeting'
  | 'sales_call'
  | 'break'
  | 'desk_dropin'
  | 'huddle'
  | 'onboarding'
  | 'commuting_in'
  | 'commuting_out'
  | 'leaving_company';

export type PresenceState =
  | 'in_office'
  | 'commuting_in'
  | 'commuting_out'
  | 'off_site'
  | 'sick_ooo'
  | 'departed_company';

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
  presence: PresenceState;
  activity: AgentActivity;
  /** Human-readable live life activity for hover tooltip & inspector */
  lifeStatus: string;
  /** Daily commute schedule */
  arriveHour: number;
  departHour: number;
  worksWeekends: boolean;
  /** Temporary extension when a late-night action fires */
  lateUntilHour: number;
  /** Absolute simulated day index until which employee is out sick */
  sickUntilAbsDay: number;
  /** Active Slack sync highlight */
  slackPulseUntil: number;
  slackChannel: SlackChannel | 'DM' | null;
  slackPreview: string;
  emote: EmoteOrWhisper | null;
  emoteUntil: number;
  holdUntil: number;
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
  lastTriggeredAbsDay: number;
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
  lastLunchAbsDay: number;
  lastDayResetAbsDay: number;
  nextDropInMs: number;
  nextHuddleMs: number;
  presenceCounts: OfficePresenceCounts;
}

/**
 * Additive roster sprinkle: 1 employee per matching role uses sprites-2.png
 * while the remaining employees use sprites.png role variants.
 */
export const SPRITES2_ROLE_MAP: Record<string, number> = {
  e02: 0, // Elena Rostova (CTO & Co-Founder) -> Row 0 Female Founder
  e05: 1, // Priya Nair (Senior ML Eng) -> Row 1 Female Software Engineer
  e22: 2, // Omar Farooq (Mid-Market AE) -> Row 2 Bearded Male Sales Rep
  e15: 3, // Maya Chen (Senior PM) -> Row 3 Female Product Manager
  e27: 2, // Growth/backfill sprinkle
  e29: 1,
};

const DOG_SPOTS: Array<{ x: number; y: number }> = [
  { x: 0.815, y: 0.875 },
  { x: 0.885, y: 0.865 },
  { x: 0.785, y: 0.905 },
  { x: 0.895, y: 0.825 },
];

const CAT_SPOTS: Array<{ x: number; y: number; entryNode: string }> = [
  { x: 0.215, y: 0.445, entryNode: 'eng_top_aisle' },
  { x: 0.815, y: 0.465, entryNode: 'cafe_bar' },
  { x: 0.885, y: 0.895, entryNode: 'lounge_center' },
  { x: 0.745, y: 0.465, entryNode: 'cafe_center' },
  { x: 0.115, y: 0.445, entryNode: 'eng_top_aisle' },
];

export function roleRowForDepartment(dept: Employee['department']): number {
  switch (dept) {
    case 'Leadership':
      return 0;
    case 'Engineering':
      return 1;
    case 'Sales':
      return 2;
    case 'Product':
      return 3;
  }
}

function getHomeSpotForEmployee(emp: Employee): Spot {
  const key = emp.homeSpotId || emp.id;
  return EMPLOYEE_HOME_SPOTS[key] ?? EMPLOYEE_HOME_SPOTS[emp.id] ?? ACTIVITY_SPOTS.hallwayChat[0];
}

function getAbsDay(clock: SimClock): number {
  return (Math.max(1, clock.week) - 1) * 7 + clock.dayIndex;
}

function computeSchedule(emp: Employee): {
  arriveHour: number;
  departHour: number;
  worksWeekends: boolean;
} {
  const num = parseInt(emp.id.slice(1), 10) || 1;
  const jitter = ((num * 37) % 10) * 0.08;
  const commuteShift = emp.commuteMins >= 70 ? 0.35 : emp.commuteMins >= 45 ? 0.15 : 0;

  let base: { arriveHour: number; departHour: number; worksWeekends: boolean };

  switch (emp.archetype) {
    case 'Quiet 10x Builder':
      base = {
        arriveHour: 8.2 + jitter * 0.7 + commuteShift,
        departHour: 21.0 + jitter * 1.3,
        worksWeekends: num % 2 === 0,
      };
      break;
    case 'Burnout Risk':
      base = {
        arriveHour: 8.1 + jitter * 0.6 + commuteShift,
        departHour: 21.8 + jitter * 1.2,
        worksWeekends: true,
      };
      break;
    case 'Executive':
      base = {
        arriveHour: 8.2 + jitter * 0.5,
        departHour: 20.4 + jitter * 1.2,
        worksWeekends: true,
      };
      break;
    case 'Closer':
      base = {
        arriveHour: 8.5 + jitter * 0.7,
        departHour: 19.5 + jitter * 1.1,
        worksWeekends: false,
      };
      break;
    case 'Slack Politician':
      base = {
        arriveHour: 9.05 + jitter * 0.6,
        departHour: 17.6 + jitter * 0.9,
        worksWeekends: false,
      };
      break;
    case 'Unsung Glue':
      base = {
        arriveHour: 8.4 + jitter * 0.6 + commuteShift,
        departHour: 19.6 + jitter * 1.0,
        worksWeekends: num % 3 === 0,
      };
      break;
    case 'Steady Shipper':
    default:
      base = {
        arriveHour: 8.6 + jitter * 0.7 + commuteShift,
        departHour: 18.1 + jitter * 0.9,
        worksWeekends: false,
      };
      break;
  }

  // Caregivers (parents / eldercare) have a hard 5:15 PM (17.25) pickup boundary
  if (emp.caregiver) {
    return {
      arriveHour: Math.min(8.95, base.arriveHour),
      departHour: 17.25,
      worksWeekends: false,
    };
  }
  return {
    ...base,
    arriveHour: Math.min(9.2, base.arriveHour),
  };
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
  lifeStatus: string,
  emote: EmoteOrWhisper | null,
  nowMs: number,
  holdMs: number
) {
  const ag = world.agents.get(empId);
  if (!ag || ag.presence === 'departed_company') return;

  ag.path = buildRoute(ag.x, ag.y, ag.currentNodeId, dest);
  ag.currentNodeId = dest.entryNode;
  ag.endFacing = dest.facing;
  ag.seatedBehindFurniture = Boolean(dest.seatedBehindFurniture);
  ag.activity = activity;
  ag.lifeStatus = lifeStatus;
  ag.isMoving = ag.path.length > 0;
  if (emote) {
    ag.emote = emote;
    ag.emoteUntil = nowMs + Math.max(3200, holdMs);
  }
  ag.holdUntil = nowMs + holdMs;
}

function startCommuteIn(world: OfficeWorldState, emp: Employee, nowMs: number) {
  const ag = world.agents.get(emp.id);
  if (!ag) return;
  const home = getHomeSpotForEmployee(emp);
  const spawn = ACTIVITY_SPOTS.entranceSpawn;
  ag.x = spawn.x + ((parseInt(emp.id.slice(1), 10) % 3) - 1) * 0.012;
  ag.y = spawn.y;
  ag.currentNodeId = spawn.entryNode;
  ag.presence = 'commuting_in';
  ag.seatedBehindFurniture = false;
  dispatchAgent(world, emp.id, home, 'commuting_in', 'Commuting to Office', null, nowMs, 2000);
}

function startCommuteOut(
  world: OfficeWorldState,
  empId: string,
  reasonLabel: string,
  nowMs: number,
  isSick = false
) {
  const ag = world.agents.get(empId);
  if (!ag || ag.presence === 'off_site' || ag.presence === 'departed_company') return;
  ag.presence = 'commuting_out';
  ag.seatedBehindFurniture = false;
  dispatchAgent(
    world,
    empId,
    ACTIVITY_SPOTS.entranceSpawn,
    'commuting_out',
    reasonLabel,
    isSick ? '?' : null,
    nowMs,
    999999
  );
}

function triggerDeskDropIn(
  world: OfficeWorldState,
  visitor: Employee,
  host: Employee,
  emote: EmoteOrWhisper,
  hostEmote: EmoteOrWhisper,
  reasonLabel: string,
  nowMs: number,
  holdMs: number
) {
  const vAg = world.agents.get(visitor.id);
  const hAg = world.agents.get(host.id);
  if (!vAg || !hAg) return;
  if (vAg.presence !== 'in_office' || hAg.presence !== 'in_office') return;

  const offsetX = hAg.x > 0.5 ? -0.036 : 0.036;
  const offsetY = hAg.y > 0.78 ? -0.018 : 0.018;
  const dropSpot: Spot = {
    x: Math.max(0.06, Math.min(0.94, hAg.x + offsetX)),
    y: Math.max(0.28, Math.min(0.93, hAg.y + offsetY)),
    facing: offsetX > 0 ? 'left' : 'right',
    zone: 'hallway',
    entryNode: hAg.currentNodeId,
  };

  dispatchAgent(
    world,
    visitor.id,
    dropSpot,
    'desk_dropin',
    `${reasonLabel} w/ ${host.name.split(' ')[0]}`,
    emote,
    nowMs,
    holdMs
  );

  // Host turns toward visitor and shows complementary emote bubble!
  if (!hAg.isMoving) {
    hAg.facing = offsetX > 0 ? 'right' : 'left';
    hAg.emote = hostEmote;
    hAg.emoteUntil = nowMs + holdMs;
    hAg.lifeStatus = `Chatting w/ ${visitor.name.split(' ')[0]}`;
  }
}

function triggerSpontaneousHuddle(
  world: OfficeWorldState,
  participants: Employee[],
  zoneKey: 'meetingPod' | 'boardroom' | 'espressoLunch' | 'lounge' | 'hallwayChat',
  label: string,
  emote: EmoteOrWhisper,
  nowMs: number,
  holdMs: number
) {
  const spots = ACTIVITY_SPOTS[zoneKey];
  const count = Math.min(participants.length, spots.length);
  for (let i = 0; i < count; i++) {
    const p = participants[i];
    const spot = spots[i];
    const peerEmote: EmoteOrWhisper =
      i === 0
        ? emote
        : emote === 'whisper'
        ? 'whisper'
        : i % 2 === 1
        ? '?'
        : 'lightbulb';
    dispatchAgent(
      world,
      p.id,
      spot,
      'huddle',
      label,
      peerEmote,
      nowMs,
      holdMs + i * 700
    );
  }
}

function spawnDoorDash(
  world: OfficeWorldState,
  destination: 'reception' | 'lunch',
  absDay: number
) {
  const spawn = ACTIVITY_SPOTS.entranceSpawn;
  const target =
    destination === 'reception'
      ? ACTIVITY_SPOTS.receptionDropoff
      : ACTIVITY_SPOTS.lunchDropoff;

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
    lastTriggeredAbsDay: absDay,
    variant,
  };
}

export function createOfficeWorldState(employees: Employee[]): OfficeWorldState {
  const agents = new Map<string, AgentEntity>();
  const now = performance.now();

  for (const emp of employees) {
    const home = getHomeSpotForEmployee(emp);
    const sched = computeSchedule(emp);

    // On Frame 1 (MON 9:12 AM), a couple of folks are walking in while the rest are already bustling
    const isCommutingFrame1 = sched.arriveHour >= 9.05;
    const spawn = ACTIVITY_SPOTS.entranceSpawn;

    agents.set(emp.id, {
      id: emp.id,
      x: isCommutingFrame1 ? spawn.x : home.x,
      y: isCommutingFrame1
        ? spawn.y - ((parseInt(emp.id.slice(1), 10) % 4) * 0.04)
        : home.y,
      facing: isCommutingFrame1 ? 'back' : home.facing,
      endFacing: home.facing,
      currentNodeId: isCommutingFrame1 ? 'v_south' : home.entryNode,
      path: [],
      isMoving: false,
      seatedBehindFurniture: !isCommutingFrame1 && Boolean(home.seatedBehindFurniture),
      presence: isCommutingFrame1 ? 'commuting_in' : 'in_office',
      activity: isCommutingFrame1 ? 'commuting_in' : 'working',
      lifeStatus: isCommutingFrame1 ? 'Commuting to Office' : 'Working at Desk',
      arriveHour: sched.arriveHour,
      departHour: sched.departHour,
      worksWeekends: sched.worksWeekends,
      lateUntilHour: 0,
      sickUntilAbsDay: -1,
      slackPulseUntil: 0,
      slackChannel: null,
      slackPreview: '',
      emote: null,
      emoteUntil: 0,
      holdUntil: now + 1500,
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
      lastTriggeredAbsDay: -1,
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
      nextStateChangeMs: now + 4000,
    },
    cat: {
      x: CAT_SPOTS[0].x,
      y: CAT_SPOTS[0].y,
      currentNodeId: CAT_SPOTS[0].entryNode,
      path: [],
      facing: 'right',
      sleeping: false,
      nextStateChangeMs: now + 1000,
      spotIndex: 0,
    },
    processedArcIds: new Set(),
    cursor: 0,
    lastLunchAbsDay: -1,
    lastDayResetAbsDay: 0,
    nextDropInMs: now + 3500,
    nextHuddleMs: now + 8000,
    presenceCounts: { inOffice: 25, workingLate: 0, sick: 0, atHome: 0 },
  };

  // Start Frame 1 commuters walking up the concrete aisle to their desks
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (ag && ag.presence === 'commuting_in') {
      const home = getHomeSpotForEmployee(emp);
      dispatchAgent(world, emp.id, home, 'commuting_in', 'Commuting to Office', 'coffee', now, 2500);
    }
  }

  // Frame 1 immediate live motion: kick off a desk drop-in (Kenji -> Mateo) and a Glass Pod huddle!
  const kenji = employees.find((e) => e.id === 'e04');
  const mateo = employees.find((e) => e.id === 'e08');
  if (kenji && mateo) {
    triggerDeskDropIn(world, kenji, mateo, 'whisper', '?', 'PR #418 Drop-In', now, 14000);
  }
  const huddlePair = employees.filter((e) => e.id === 'e15' || e.id === 'e17');
  if (huddlePair.length === 2) {
    triggerSpontaneousHuddle(
      world,
      huddlePair,
      'meetingPod',
      'Design Sync · Glass Pod',
      'lightbulb',
      now,
      15000
    );
  }

  // Start Orange Tabby Cat strolling on Frame 1
  const firstCatDest = CAT_SPOTS[1];
  const catSpine = findWaypointPath(world.cat.currentNodeId, firstCatDest.entryNode);
  world.cat.path = [...catSpine, { x: firstCatDest.x, y: firstCatDest.y }];
  world.cat.currentNodeId = firstCatDest.entryNode;
  world.cat.spotIndex = 1;

  return world;
}

export function syncWorldWithSimulation(
  world: OfficeWorldState,
  employees: Employee[],
  arcs: MessageArc[],
  simClock: SimClock,
  scenarioId: ScenarioId,
  simSpeed: PlaybackSpeed,
  nowMs: number
) {
  const absDay = getAbsDay(simClock);
  const hour = simClock.hour;
  const isWeekend = simClock.dayIndex >= 5;

  // Safety fallback only for true backwards day jumps; explicit resets are driven by runGeneration in OrgCanvas.
  if (absDay < world.lastDayResetAbsDay) {
    const fresh = createOfficeWorldState(employees);
    Object.assign(world, fresh);
    return;
  }

  // 0. Spawn newly hired employees walking in through the entrance -> onboarding huddle!
  for (const emp of employees) {
    if (!world.agents.has(emp.id)) {
      const sched = computeSchedule(emp);
      const spawn = ACTIVITY_SPOTS.entranceSpawn;
      world.agents.set(emp.id, {
        id: emp.id,
        x: spawn.x,
        y: spawn.y,
        facing: 'back',
        endFacing: 'right',
        currentNodeId: spawn.entryNode,
        path: [],
        isMoving: true,
        seatedBehindFurniture: false,
        presence: 'in_office',
        activity: 'onboarding',
        lifeStatus: 'New Hire · Onboarding Huddle',
        arriveHour: sched.arriveHour,
        departHour: sched.departHour,
        worksWeekends: sched.worksWeekends,
        lateUntilHour: 0,
        sickUntilAbsDay: -1,
        slackPulseUntil: nowMs + 6000,
        slackChannel: '#general',
        slackPreview: `Welcome ${emp.name}!`,
        emote: 'lightbulb',
        emoteUntil: nowMs + 14000,
        holdUntil: nowMs + 14000,
        lastStatus: emp.status,
      });

      const onboardHold = Math.max(4000, 16000 / Math.min(simSpeed, 5));
      const podSpot = ACTIVITY_SPOTS.meetingPod[0];
      dispatchAgent(
        world,
        emp.id,
        podSpot,
        'onboarding',
        'New Hire · Onboarding Huddle',
        'lightbulb',
        nowMs,
        onboardHold
      );

      // Invite a welcoming teammate (CEO or dept manager) to greet them in the Glass Pod
      const greeter =
        employees.find(
          (e) =>
            e.id !== emp.id &&
            (e.status === 'active' || e.status === 'promoted') &&
            (e.department === emp.department || e.id === 'e01') &&
            world.agents.get(e.id)?.presence === 'in_office'
        ) ?? employees.find((e) => e.id === 'e01');
      if (greeter) {
        dispatchAgent(
          world,
          greeter.id,
          ACTIVITY_SPOTS.meetingPod[1],
          'huddle',
          `Onboarding ${emp.name.split(' ')[0]}`,
          'coffee',
          nowMs,
          onboardHold
        );
      }
    }
  }

  // Reset daily overtime flags at midnight & clear any straggling late commuters cleanly
  if (absDay !== world.lastDayResetAbsDay) {
    world.lastDayResetAbsDay = absDay;
    for (const ag of world.agents.values()) {
      ag.lateUntilHour = 0;
      if (ag.presence === 'commuting_out') {
        ag.presence = ag.sickUntilAbsDay > absDay ? 'sick_ooo' : 'off_site';
        ag.path = [];
        ag.isMoving = false;
      }
    }
  }

  // 1. Exec Review & Mid-Run Lifecycle status transitions (Promoted / Fired / Quit / Poached)
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag) continue;
    if (emp.status !== ag.lastStatus) {
      ag.lastStatus = emp.status;
      if (emp.status === 'promoted') {
        ag.emote = '$$';
        ag.emoteUntil = nowMs + 8000;
        ag.lifeStatus = `Promoted to ${emp.role}! 🎉`;
      } else if (emp.status === 'fired' || emp.status === 'quit') {
        if (ag.presence === 'off_site' || ag.presence === 'sick_ooo') {
          ag.presence = 'departed_company';
          ag.lifeStatus = emp.status === 'fired' ? 'Laid Off' : 'Resigned';
        } else {
          dispatchAgent(
            world,
            emp.id,
            ACTIVITY_SPOTS.entranceSpawn,
            'leaving_company',
            emp.status === 'fired' ? 'Packing Desk (Laid Off)' : 'Packing Up · Resigned',
            '!',
            nowMs,
            999999
          );
        }
      }
    }
  }

  const holdScale = HOLD_SCALE_BY_SPEED[simSpeed];

  // 2. Wire incoming Slack/DM/Simulation Actions 1:1 to exact sprite movements & emotes!
  for (const arc of arcs) {
    if (world.processedArcIds.has(arc.id)) continue;
    world.processedArcIds.add(arc.id);
    if (world.processedArcIds.size > 320) {
      const first = world.processedArcIds.values().next().value;
      if (first) world.processedArcIds.delete(first);
    }

    const fromEmp = employees.find((e) => e.id === arc.fromId);
    const toEmp = employees.find((e) => e.id === arc.toId);
    const ag = world.agents.get(arc.fromId);
    if (!fromEmp || !ag || fromEmp.status === 'fired' || fromEmp.status === 'quit') continue;

    // Trigger live Slack/DM sync pulse on this sprite
    ag.slackPulseUntil = nowMs + 3400;
    ag.slackChannel = arc.channel;
    ag.slackPreview =
      arc.message.length > 34 ? `${arc.message.slice(0, 32)}…` : arc.message;

    if (arc.action === 'sick_ooo') {
      const sickDays = scenarioId === 'rto' || scenarioId === 'layoff_rumor' ? 2 : 1;
      ag.sickUntilAbsDay = Math.max(ag.sickUntilAbsDay, absDay + sickDays);
      if (ag.presence === 'in_office' || ag.presence === 'commuting_in') {
        startCommuteOut(world, arc.fromId, 'Heading Home (Sick)', nowMs, true);

        // Contagious Illness Spread: dense in-office RTO or layoff_rumor presenteeism spreads to 2-3 nearby desks!
        const denseOffice =
          scenarioId === 'rto' ||
          scenarioId === 'layoff_rumor' ||
          world.presenceCounts.inOffice >= 18;
        if (denseOffice && !arc.id.startsWith('sick-outbreak-')) {
          const nearby = employees
            .filter((other) => {
              if (other.id === fromEmp.id || other.id === 'e01') return false;
              if (other.status === 'fired' || other.status === 'quit') return false;
              const oAg = world.agents.get(other.id);
              if (!oAg || oAg.presence !== 'in_office' || oAg.sickUntilAbsDay > absDay) {
                return false;
              }
              return Math.hypot(oAg.x - ag.x, oAg.y - ag.y) < 0.24;
            })
            .slice(0, scenarioId === 'rto' ? 3 : 2);

          nearby.forEach((coworker, idx) => {
            const cAg = world.agents.get(coworker.id);
            if (!cAg) return;
            cAg.sickUntilAbsDay = absDay + 2 + (idx % 2);
            startCommuteOut(world, coworker.id, 'Heading Home (Caught Office Bug)', nowMs, true);
          });
        }
      } else {
        ag.presence = 'sick_ooo';
        ag.lifeStatus = 'Sick Day (OOO)';
      }
      continue;
    }

    if (ag.presence === 'off_site' || ag.presence === 'commuting_out') {
      if (hour >= 7.5 && hour <= 23.0) {
        startCommuteIn(world, fromEmp, nowMs);
      } else {
        continue;
      }
    }
    if (ag.presence === 'sick_ooo') continue;

    world.cursor = (world.cursor + 1) % 1000;
    const c = world.cursor;
    const home = getHomeSpotForEmployee(fromEmp);

    // Private DM gossip / whisper -> Desk drop-in or Lounge huddle with whisper bubble!
    if (arc.isPrivateDm || arc.action === 'dm_gossip') {
      if (toEmp && toEmp.id !== fromEmp.id) {
        const toAg = world.agents.get(toEmp.id);
        if (toAg && toAg.presence === 'in_office' && !ag.isMoving && ag.activity === 'working') {
          const duration = Math.round((12000 + (c % 10) * 1100) * holdScale);
          if (c % 2 === 0) {
            triggerDeskDropIn(
              world,
              fromEmp,
              toEmp,
              'whisper',
              'whisper',
              'Private Whisper',
              nowMs,
              duration
            );
          } else {
            triggerSpontaneousHuddle(
              world,
              [fromEmp, toEmp],
              c % 4 === 1 ? 'lounge' : 'espressoLunch',
              'Side-Channel Chat',
              'whisper',
              nowMs,
              duration
            );
          }
        } else {
          ag.emote = 'whisper';
          ag.emoteUntil = nowMs + 4200;
        }
      }
      continue;
    }

    // Only relocate idle/working employees on ambient chatter so ongoing huddles don't thrash
    const isBusyInHuddle =
      ag.activity === 'huddle' || ag.activity === 'onboarding' || ag.activity === 'desk_dropin';

    switch (arc.action) {
      case 'stay_late': {
        ag.lateUntilHour = Math.max(ag.lateUntilHour, Math.min(23.5, Math.max(hour + 1.8, 22.5)));
        dispatchAgent(
          world,
          arc.fromId,
          home,
          'staying_late',
          'Staying Late · Overtime',
          'coffee',
          nowMs,
          5200 * holdScale
        );
        break;
      }
      case 'ship': {
        if (!isBusyInHuddle) {
          ag.emote = 'lightbulb';
          ag.emoteUntil = nowMs + 3800;
          ag.lifeStatus = `Shipping (${arc.channel})`;
        }
        break;
      }
      case 'rescue_prod': {
        if (hour >= 18) {
          ag.lateUntilHour = Math.max(ag.lateUntilHour, Math.min(23.5, hour + 1.8));
        }
        // Pull owner + 1 eng ally into boardroom or desk rescue
        if (c % 2 === 0 && toEmp && world.agents.get(toEmp.id)?.presence === 'in_office') {
          triggerDeskDropIn(
            world,
            fromEmp,
            toEmp,
            '!',
            '!',
            'Incident Triage',
            nowMs,
            13000 * holdScale
          );
        } else {
          dispatchAgent(
            world,
            arc.fromId,
            home,
            hour >= 18 ? 'staying_late' : 'working',
            'Rescuing Prod Incident',
            '!',
            nowMs,
            6000 * holdScale
          );
        }
        break;
      }
      case 'close_deal': {
        if (!isBusyInHuddle) {
          const spot =
            c % 2 === 0
              ? ACTIVITY_SPOTS.phoneBooths[c % ACTIVITY_SPOTS.phoneBooths.length]
              : ACTIVITY_SPOTS.meetingPod[c % ACTIVITY_SPOTS.meetingPod.length];
          dispatchAgent(
            world,
            arc.fromId,
            spot,
            'sales_call',
            'On Sales Call · Closing Deal',
            '$$',
            nowMs,
            11000 * holdScale
          );
        }
        break;
      }
      case 'escalate': {
        if (!isBusyInHuddle) {
          const spot = ACTIVITY_SPOTS.boardroom[c % ACTIVITY_SPOTS.boardroom.length];
          dispatchAgent(
            world,
            arc.fromId,
            spot,
            'meeting',
            'Exec Sync · Moss Boardroom',
            '!',
            nowMs,
            12000 * holdScale
          );
        }
        break;
      }
      case 'slack_theater': {
        if (!isBusyInHuddle) {
          const spot =
            c % 2 === 0
              ? ACTIVITY_SPOTS.hallwayChat[c % ACTIVITY_SPOTS.hallwayChat.length]
              : ACTIVITY_SPOTS.boardroom[c % ACTIVITY_SPOTS.boardroom.length];
          dispatchAgent(
            world,
            arc.fromId,
            spot,
            'talking',
            `Posting Hype (${arc.channel})`,
            c % 3 === 0 ? '!' : 'lightbulb',
            nowMs,
            9500 * holdScale
          );
        }
        break;
      }
      case 'gossip':
      case 'coast': {
        if (!isBusyInHuddle) {
          const useCafe = c % 2 === 0;
          const list = useCafe ? ACTIVITY_SPOTS.espressoLunch : ACTIVITY_SPOTS.lounge;
          const spot = list[c % list.length];
          const emote: EmoteOrWhisper = useCafe ? (c % 4 === 0 ? 'lunch' : 'coffee') : 'whisper';
          dispatchAgent(
            world,
            arc.fromId,
            spot,
            'break',
            useCafe ? 'Coffee Chat · Espresso Bar' : 'Lounge Gossip',
            emote,
            nowMs,
            12000 * holdScale
          );
        }
        break;
      }
      case 'mentor': {
        if (toEmp && !isBusyInHuddle) {
          triggerDeskDropIn(
            world,
            fromEmp,
            toEmp,
            'lightbulb',
            '?',
            'Pairing / Review',
            nowMs,
            15000 * holdScale
          );
        }
        break;
      }
    }
  }

  // 3. Autonomous Desk-Side Drop-Ins & Spontaneous 2-4 Person Huddles during active workday!
  const isWorkdayActive = !isWeekend && hour >= 9.0 && hour <= 18.5;
  if (isWorkdayActive) {
    const idleInOffice = employees.filter((e) => {
      const a = world.agents.get(e.id);
      return (
        a &&
        a.presence === 'in_office' &&
        !a.isMoving &&
        a.activity === 'working' &&
        (e.status === 'active' || e.status === 'promoted')
      );
    });

    // A) Desk-Side Drop-In (10-25 seconds face-to-face at 1x)
    if (nowMs >= world.nextDropInMs && idleInOffice.length >= 2) {
      const interval = Math.max(2200, (6500 + (world.cursor % 5) * 900) * holdScale);
      world.nextDropInMs = nowMs + interval;
      world.cursor = (world.cursor + 1) % 1000;

      const visitor = idleInOffice[world.cursor % idleInOffice.length];
      // Prefer an ally or same-department teammate
      const host =
        idleInOffice.find(
          (e) => e.id !== visitor.id && visitor.allies.includes(e.handle)
        ) ??
        idleInOffice.find(
          (e) => e.id !== visitor.id && e.department === visitor.department
        ) ??
        idleInOffice[(world.cursor + 3) % idleInOffice.length];

      if (host && host.id !== visitor.id) {
        const dropEmotes: Array<{
          v: EmoteOrWhisper;
          h: EmoteOrWhisper;
          label: string;
        }> = [
          { v: '?', h: 'lightbulb', label: 'PR Review Drop-In' },
          { v: 'lightbulb', h: '?', label: 'Quick Architecture Chat' },
          { v: '$$', h: '!', label: 'Deal Strategy Drop-In' },
          { v: 'whisper', h: 'whisper', label: 'Desk-Side Whisper' },
          { v: 'coffee', h: '?', label: 'Quick Desk Check-In' },
        ];
        const pick = dropEmotes[world.cursor % dropEmotes.length];
        const holdDuration = Math.round((11000 + (world.cursor % 14) * 1000) * holdScale);
        triggerDeskDropIn(world, visitor, host, pick.v, pick.h, pick.label, nowMs, holdDuration);
      }
    }

    // B) Spontaneous 2-4 Person Huddle in Glass Pod, Moss Boardroom, Espresso Bar, Lounge, or Hallway
    if (nowMs >= world.nextHuddleMs && idleInOffice.length >= 4) {
      const interval = Math.max(3500, (12500 + (world.cursor % 6) * 1100) * holdScale);
      world.nextHuddleMs = nowMs + interval;
      world.cursor = (world.cursor + 7) % 1000;

      const huddleConfigs: Array<{
        zone: 'meetingPod' | 'boardroom' | 'espressoLunch' | 'lounge' | 'hallwayChat';
        label: string;
        emote: EmoteOrWhisper;
        size: number;
      }> = [
        { zone: 'meetingPod', label: 'PR & Spec Huddle · Glass Pod', emote: 'lightbulb', size: 3 },
        { zone: 'boardroom', label: 'Deal War Room · Boardroom', emote: '$$', size: 3 },
        { zone: 'espressoLunch', label: 'Espresso Bar Sync', emote: 'coffee', size: 3 },
        { zone: 'lounge', label: 'Gossip Huddle · Lounge', emote: 'whisper', size: 3 },
        { zone: 'hallwayChat', label: 'Hallway Standup', emote: '?', size: 2 },
      ];
      const cfg = huddleConfigs[world.cursor % huddleConfigs.length];
      const chosen: Employee[] = [];
      for (let i = 0; i < Math.min(cfg.size, idleInOffice.length); i++) {
        chosen.push(idleInOffice[(world.cursor + i * 3) % idleInOffice.length]);
      }
      const uniqueChosen = Array.from(new Map(chosen.map((e) => [e.id, e])).values());
      if (uniqueChosen.length >= 2) {
        const holdDuration = Math.round((14000 + (world.cursor % 10) * 1100) * holdScale);
        triggerSpontaneousHuddle(
          world,
          uniqueChosen,
          cfg.zone,
          cfg.label,
          cfg.emote,
          nowMs,
          holdDuration
        );
      }
    }
  }

  // 4. Lunch Rush + DoorDash delivery at 12:00 PM on weekdays
  if (!isWeekend && hour >= 11.9 && hour < 13.0 && world.lastLunchAbsDay !== absDay) {
    world.lastLunchAbsDay = absDay;
    if (!world.courier.active) {
      const dest = absDay % 2 === 0 ? 'reception' : 'lunch';
      spawnDoorDash(world, dest, absDay);
    }
    const inOfficeEmps = employees.filter((e) => {
      const a = world.agents.get(e.id);
      return a && a.presence === 'in_office' && a.activity === 'working';
    });
    for (let i = 0; i < Math.min(4, inOfficeEmps.length); i++) {
      const diner = inOfficeEmps[(absDay * 3 + i * 5) % inOfficeEmps.length];
      if (!diner) continue;
      const spot =
        ACTIVITY_SPOTS.espressoLunch[(absDay + i) % ACTIVITY_SPOTS.espressoLunch.length];
      dispatchAgent(
        world,
        diner.id,
        spot,
        'break',
        'Lunch Break · Espresso Bar',
        i % 2 === 0 ? 'lunch' : 'coffee',
        nowMs,
        14000 * holdScale
      );
    }
  }

  // 5. Commute In & Commute Out lifecycle checks for all active employees
  let inOffice = 0;
  let workingLate = 0;
  let sick = 0;
  let atHome = 0;
  let onLeave = 0;
  let disengagedCount = 0;

  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag || emp.status === 'fired' || emp.status === 'quit') continue;
    if (ag.presence === 'departed_company') continue;

    if (emp.disengaged) disengagedCount++;

    // Multi-week parental / medical leave keeps employee off-site for the leave window
    if (emp.leaveUntilWeek && simClock.week < emp.leaveUntilWeek) {
      if (ag.presence === 'in_office' || ag.presence === 'commuting_in') {
        startCommuteOut(world, emp.id, emp.leaveReason || 'Starting Multi-Week Leave', nowMs, false);
      } else if (ag.presence !== 'commuting_out') {
        ag.presence = 'off_site';
        ag.lifeStatus = emp.leaveReason || `On Leave (until W${emp.leaveUntilWeek})`;
      }
      onLeave++;
      atHome++;
      continue;
    }

    if (ag.sickUntilAbsDay > absDay) {
      if (ag.presence === 'in_office' || ag.presence === 'commuting_in') {
        startCommuteOut(world, emp.id, 'Heading Home (Sick)', nowMs, true);
      } else if (ag.presence !== 'commuting_out') {
        ag.presence = 'sick_ooo';
        ag.lifeStatus = 'Sick Day (OOO)';
      }
      sick++;
      continue;
    } else if (ag.presence === 'sick_ooo') {
      ag.presence = 'off_site';
      ag.lifeStatus = 'Recovered · At Home';
    }

    const rtoWeekendSelfie =
      isWeekend && scenarioId === 'rto' && emp.archetype === 'Slack Politician' && !emp.disengaged;
    const worksToday =
      !isWeekend || ((ag.worksWeekends && !emp.disengaged && !emp.caregiver) || rtoWeekendSelfie);
    const dayArrive = isWeekend ? 10.6 + (ag.arriveHour - 8.0) * 0.5 : ag.arriveHour;
    const baseDepart = isWeekend
      ? 16.2
      : emp.caregiver
      ? 17.25
      : emp.disengaged
      ? Math.min(ag.departHour, 17.5)
      : ag.departHour;
    const effectiveDepart = emp.caregiver || emp.disengaged
      ? baseDepart
      : Math.max(baseDepart, ag.lateUntilHour);

    const shouldBeAtWork = worksToday && hour >= dayArrive && hour < effectiveDepart;

    if (shouldBeAtWork && ag.presence === 'off_site') {
      startCommuteIn(world, emp, nowMs);
    } else if (
      !shouldBeAtWork &&
      (ag.presence === 'in_office' ||
        (ag.presence === 'commuting_in' && (!worksToday || hour >= effectiveDepart)))
    ) {
      const label = emp.caregiver && !isWeekend
        ? 'Heading Out · 5:15 PM Pickup'
        : emp.disengaged && !isWeekend
        ? 'Logging Off Promptly (Quiet-Quitting)'
        : hour >= 20
        ? 'Heading Home (Late Shift)'
        : isWeekend
        ? 'Leaving Weekend Crunch'
        : 'Heading Home';
      startCommuteOut(world, emp.id, label, nowMs, false);
    }

    if (ag.presence === 'in_office' && emp.disengaged && ag.activity === 'working') {
      ag.lifeStatus = 'Quiet Quitting · Bare Minimum';
    } else if (ag.presence === 'in_office' && hour >= 18.5 && ag.activity === 'working') {
      ag.activity = 'staying_late';
      ag.lifeStatus = 'Staying Late · Startup Crunch';
    } else if (ag.presence === 'in_office' && hour < 18.5 && ag.activity === 'staying_late') {
      ag.activity = 'working';
      ag.lifeStatus = 'Working at Desk';
    }

    if (ag.presence === 'in_office' || ag.presence === 'commuting_in') {
      inOffice++;
      if (hour >= 18.5) workingLate++;
    } else if (ag.presence === 'off_site' || ag.presence === 'commuting_out') {
      atHome++;
      if (ag.presence === 'off_site') {
        ag.lifeStatus = isWeekend
          ? 'Weekend Off · At Home'
          : hour < dayArrive
          ? 'At Home · Pre-Commute'
          : emp.caregiver
          ? 'At Home · Family Care'
          : 'At Home · Off Duty';
      }
    }
  }

  world.presenceCounts = {
    inOffice,
    workingLate,
    sick,
    atHome,
    onLeave,
    disengaged: disengagedCount,
  };
}

export function stepOfficeWorld(
  world: OfficeWorldState,
  employees: Employee[],
  simClock: SimClock,
  simSpeed: PlaybackSpeed,
  dtSec: number,
  nowMs: number
) {
  // Smoothly scale character walk speed across all PlaybackSpeeds (1x, 2x, 5x, 20x, 60x) without teleport jitter
  const speedMult = PIXEL_WALK_SPEED_MULT[simSpeed];
  const walkSpeed = 0.16 * speedMult;
  const isNight = simClock.hour >= 21 || simClock.hour < 7.5;

  // 1. Step all employees
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (
      !ag ||
      ag.presence === 'departed_company' ||
      ag.presence === 'off_site' ||
      ag.presence === 'sick_ooo'
    ) {
      continue;
    }

    if (ag.emote && nowMs > ag.emoteUntil) {
      ag.emote = null;
    }

    if (ag.path.length > 0) {
      ag.isMoving = true;
      const next = ag.path[0];
      const dx = next.x - ag.x;
      const dy = next.y - ag.y;
      const dist = Math.hypot(dx, dy * (9 / 16));

      if (Math.abs(dx) > Math.abs(dy * (9 / 16)) * 0.9) {
        ag.facing = dx >= 0 ? 'right' : 'left';
      } else {
        ag.facing = dy >= 0 ? 'front' : 'back';
      }

      const step = walkSpeed * dtSec;
      if (dist <= step || dist < 0.002) {
        ag.x = next.x;
        ag.y = next.y;
        ag.path.shift();
        if (ag.path.length === 0) {
          ag.isMoving = false;
          ag.facing = ag.endFacing;

          if (ag.activity === 'leaving_company') {
            ag.presence = 'departed_company';
          } else if (ag.activity === 'commuting_out') {
            ag.presence =
              ag.sickUntilAbsDay > getAbsDay(simClock) ? 'sick_ooo' : 'off_site';
            ag.lifeStatus =
              ag.presence === 'sick_ooo' ? 'Sick Day (OOO)' : 'At Home · Off Duty';
          } else if (ag.activity === 'commuting_in') {
            ag.presence = 'in_office';
            ag.activity = simClock.hour >= 18.5 ? 'staying_late' : 'working';
            ag.lifeStatus =
              ag.activity === 'staying_late'
                ? 'Staying Late · Startup Crunch'
                : 'Working at Desk';
          }
        }
      } else {
        const ratio = step / dist;
        ag.x += dx * ratio;
        ag.y += dy * ratio;
      }
    } else if (
      ag.presence === 'in_office' &&
      ag.activity !== 'working' &&
      ag.activity !== 'staying_late' &&
      ag.activity !== 'leaving_company' &&
      ag.activity !== 'commuting_out' &&
      nowMs > ag.holdUntil
    ) {
      const home = getHomeSpotForEmployee(emp);
      const late = simClock.hour >= 18.5;
      dispatchAgent(
        world,
        emp.id,
        home,
        late ? 'staying_late' : 'working',
        late ? 'Staying Late · Startup Crunch' : 'Working at Desk',
        null,
        nowMs,
        3000
      );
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

      const step = 0.14 * speedMult * dtSec;
      if (dist <= step || dist < 0.002) {
        dd.x = next.x;
        dd.y = next.y;
        dd.path.shift();
        if (dd.path.length === 0) {
          if (dd.phase === 'entering') {
            dd.phase = 'dropping';
            dd.pauseUntil = nowMs + 2200 / Math.min(speedMult, 4);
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

  // 3. Step Office Dog
  const dog = world.dog;
  if (isNight) {
    dog.sleeping = true;
  } else if (dog.sleeping) {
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
    if (Math.abs(dx) > 0.002) dog.facing = dx >= 0 ? 'right' : 'left';
    const step = 0.045 * Math.min(speedMult, 4) * dtSec;
    if (dist <= step || dist < 0.003) {
      dog.x = dog.targetX;
      dog.y = dog.targetY;
      dog.sleeping = true;
      dog.nextStateChangeMs = nowMs + 6000 / Math.min(speedMult, 4);
    } else {
      const ratio = step / dist;
      dog.x += dx * ratio;
      dog.y += dy * ratio;
    }
  }

  // 4. Step Orange Tabby Office Cat
  const cat = world.cat;
  if (isNight && cat.path.length === 0) {
    cat.sleeping = true;
  } else if (cat.sleeping) {
    if (!isNight && nowMs >= cat.nextStateChangeMs) {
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
    if (Math.abs(dx) > 0.002) cat.facing = dx >= 0 ? 'right' : 'left';
    const step = 0.065 * Math.min(speedMult, 4) * dtSec;
    if (dist <= step || dist < 0.003) {
      cat.x = next.x;
      cat.y = next.y;
      cat.path.shift();
      if (cat.path.length === 0) {
        cat.sleeping = true;
        cat.nextStateChangeMs = nowMs + 5500 / Math.min(speedMult, 4);
      }
    } else {
      const ratio = step / dist;
      cat.x += dx * ratio;
      cat.y += dy * ratio;
    }
  }
}
