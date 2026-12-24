import {
  Employee,
  MessageArc,
  OfficePresenceCounts,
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

export type AgentActivity =
  | 'working'
  | 'staying_late'
  | 'talking'
  | 'meeting'
  | 'sales_call'
  | 'break'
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
  slackChannel: SlackChannel | null;
  slackPreview: string;
  emote: EmoteKey | null;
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
  presenceCounts: OfficePresenceCounts;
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

function getAbsDay(clock: SimClock): number {
  return (Math.max(1, clock.week) - 1) * 7 + clock.dayIndex;
}

function computeSchedule(emp: Employee): {
  arriveHour: number;
  departHour: number;
  worksWeekends: boolean;
} {
  const num = parseInt(emp.id.slice(1), 10) || 1;
  const jitter = ((num * 37) % 10) * 0.08; // 0..0.72h spread so commutes look organic

  switch (emp.archetype) {
    case 'Quiet 10x Builder':
      return {
        arriveHour: 8.2 + jitter * 0.7,
        departHour: 21.2 + jitter * 1.4, // Stays late shipping!
        worksWeekends: num % 2 === 0,
      };
    case 'Burnout Risk':
      return {
        arriveHour: 8.1 + jitter * 0.6,
        departHour: 22.0 + jitter * 1.2, // Chronically overworked late nights
        worksWeekends: true,
      };
    case 'Executive':
      return {
        arriveHour: 8.2 + jitter * 0.5,
        departHour: 20.5 + jitter * 1.3,
        worksWeekends: true,
      };
    case 'Closer':
      return {
        arriveHour: 8.6 + jitter * 0.7,
        departHour: 19.6 + jitter * 1.1,
        worksWeekends: false,
      };
    case 'Slack Politician':
      return {
        arriveHour: 9.2 + jitter * 0.8,
        departHour: 17.5 + jitter * 0.9, // Leaves promptly after afternoon Looms
        worksWeekends: false,
      };
    case 'Unsung Glue':
      return {
        arriveHour: 8.5 + jitter * 0.6,
        departHour: 19.8 + jitter * 1.0,
        worksWeekends: num % 3 === 0,
      };
    case 'Steady Shipper':
    default:
      return {
        arriveHour: 8.7 + jitter * 0.7,
        departHour: 18.0 + jitter * 0.9,
        worksWeekends: false,
      };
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
  lifeStatus: string,
  emote: EmoteKey | null,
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
    ag.emoteUntil = nowMs + Math.max(2600, holdMs);
  }
  ag.holdUntil = nowMs + holdMs;
}

function startCommuteIn(world: OfficeWorldState, empId: string, nowMs: number) {
  const ag = world.agents.get(empId);
  if (!ag) return;
  const home = EMPLOYEE_HOME_SPOTS[empId] ?? ACTIVITY_SPOTS.hallwayChat[0];
  const spawn = ACTIVITY_SPOTS.entranceSpawn;
  ag.x = spawn.x + ((parseInt(empId.slice(1), 10) % 3) - 1) * 0.012;
  ag.y = spawn.y;
  ag.currentNodeId = spawn.entryNode;
  ag.presence = 'commuting_in';
  ag.seatedBehindFurniture = false;
  dispatchAgent(world, empId, home, 'commuting_in', 'Commuting to Office', null, nowMs, 2000);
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
    const home = EMPLOYEE_HOME_SPOTS[emp.id] ?? ACTIVITY_SPOTS.hallwayChat[0];
    const sched = computeSchedule(emp);

    // On Frame 1 (MON 9:15 AM), late-arriving folks are actively commuting in while others are at desks!
    const isCommutingFrame1 = sched.arriveHour >= 9.2;
    const spawn = ACTIVITY_SPOTS.entranceSpawn;

    agents.set(emp.id, {
      id: emp.id,
      x: isCommutingFrame1 ? spawn.x : home.x,
      y: isCommutingFrame1 ? spawn.y - ((parseInt(emp.id.slice(1), 10) % 4) * 0.04) : home.y,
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
    lastLunchAbsDay: -1,
    lastDayResetAbsDay: 0,
    presenceCounts: { inOffice: 25, workingLate: 0, sick: 0, atHome: 0 },
  };

  // Start Frame 1 commuters walking up the concrete aisle to their desks!
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (ag && ag.presence === 'commuting_in') {
      const home = EMPLOYEE_HOME_SPOTS[emp.id] ?? ACTIVITY_SPOTS.hallwayChat[0];
      dispatchAgent(world, emp.id, home, 'commuting_in', 'Commuting to Office', 'coffee', now, 2500);
    }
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
  nowMs: number
) {
  const absDay = getAbsDay(simClock);
  const hour = simClock.hour;
  const isWeekend = simClock.dayIndex >= 5;

  // Detect scenario reset
  if (simClock.week === 1 && simClock.dayIndex === 0 && hour < 9.35 && world.processedArcIds.size > 0) {
    const fresh = createOfficeWorldState(employees);
    Object.assign(world, fresh);
    return;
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

  // 1. Exec Review status transitions (Promoted / Fired / Quit)
  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag) continue;
    if (emp.status !== ag.lastStatus) {
      ag.lastStatus = emp.status;
      if (emp.status === 'promoted') {
        ag.emote = '$$';
        ag.emoteUntil = nowMs + 6000;
        ag.lifeStatus = 'Promoted! 🎉';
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
            emp.status === 'fired' ? 'Packing Desk (Laid Off)' : 'Walking Out (Quit)',
            '!',
            nowMs,
            999999
          );
        }
      }
    }
  }

  // 2. Wire incoming Slack/Simulation Actions 1:1 to exact sprite movements & emotes!
  for (const arc of arcs) {
    if (world.processedArcIds.has(arc.id)) continue;
    world.processedArcIds.add(arc.id);
    if (world.processedArcIds.size > 240) {
      const first = world.processedArcIds.values().next().value;
      if (first) world.processedArcIds.delete(first);
    }

    const fromEmp = employees.find((e) => e.id === arc.fromId);
    const ag = world.agents.get(arc.fromId);
    if (!fromEmp || !ag || fromEmp.status === 'fired' || fromEmp.status === 'quit') continue;

    // Trigger live Slack sync indicator on this sprite!
    ag.slackPulseUntil = nowMs + 3400;
    ag.slackChannel = arc.channel;
    ag.slackPreview =
      arc.message.length > 34 ? `${arc.message.slice(0, 32)}…` : arc.message;

    // Handle Sick Day / OOO action directly
    if (arc.action === 'sick_ooo') {
      ag.sickUntilAbsDay = absDay + 1;
      if (ag.presence === 'in_office' || ag.presence === 'commuting_in') {
        startCommuteOut(world, arc.fromId, 'Heading Home (Sick)', nowMs, true);
      } else {
        ag.presence = 'sick_ooo';
        ag.lifeStatus = 'Sick Day (OOO)';
      }
      continue;
    }

    // If they're active in a work/Slack action during evening or daytime and happened to be off_site, bring them into the office!
    if (ag.presence === 'off_site' || ag.presence === 'commuting_out') {
      if (hour >= 7.5 && hour <= 23.0) {
        startCommuteIn(world, arc.fromId, nowMs);
      } else {
        continue;
      }
    }
    if (ag.presence === 'sick_ooo') continue;

    world.cursor = (world.cursor + 1) % 1000;
    const c = world.cursor;
    const home = EMPLOYEE_HOME_SPOTS[arc.fromId];

    switch (arc.action) {
      case 'stay_late': {
        ag.lateUntilHour = Math.max(ag.lateUntilHour, Math.min(23.5, Math.max(hour + 1.8, 22.5)));
        if (home) {
          dispatchAgent(
            world,
            arc.fromId,
            home,
            'staying_late',
            'Staying Late · Overtime',
            'coffee',
            nowMs,
            5200
          );
        }
        break;
      }
      case 'ship': {
        if (home) {
          dispatchAgent(
            world,
            arc.fromId,
            home,
            'working',
            `Shipping Code (${arc.channel})`,
            'lightbulb',
            nowMs,
            4500
          );
        }
        break;
      }
      case 'rescue_prod': {
        if (hour >= 18) {
          ag.lateUntilHour = Math.max(ag.lateUntilHour, Math.min(23.5, hour + 1.8));
        }
        if (home) {
          dispatchAgent(
            world,
            arc.fromId,
            home,
            hour >= 18 ? 'staying_late' : 'working',
            'Rescuing Prod Incident',
            '!',
            nowMs,
            4800
          );
        }
        break;
      }
      case 'close_deal': {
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
          5200
        );
        break;
      }
      case 'escalate': {
        const spot = ACTIVITY_SPOTS.boardroom[c % ACTIVITY_SPOTS.boardroom.length];
        dispatchAgent(
          world,
          arc.fromId,
          spot,
          'meeting',
          'Exec Sync · Moss Boardroom',
          '!',
          nowMs,
          5000
        );
        break;
      }
      case 'slack_theater': {
        // Politician leaves desk to perform in hallway or boardroom!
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
          4800
        );
        break;
      }
      case 'gossip':
      case 'coast': {
        const useCafe = arc.channel === '#watercooler' && c % 2 === 0;
        const list = useCafe ? ACTIVITY_SPOTS.espressoLunch : ACTIVITY_SPOTS.lounge;
        const spot = list[c % list.length];
        const emote: EmoteKey = useCafe ? (c % 4 === 0 ? 'lunch' : 'coffee') : '?';
        dispatchAgent(
          world,
          arc.fromId,
          spot,
          'break',
          useCafe ? 'Coffee Chat · Espresso Bar' : 'Watercooler Chat · Lounge',
          emote,
          nowMs,
          5000
        );
        break;
      }
      case 'mentor': {
        // Physically walk over to target employee's spot to pair / talk face-to-face!
        const targetAg = world.agents.get(arc.toId);
        if (targetAg && targetAg.presence === 'in_office') {
          const offsetX = targetAg.x > 0.5 ? -0.032 : 0.032;
          const meetSpot: Spot = {
            x: Math.max(0.06, Math.min(0.94, targetAg.x + offsetX)),
            y: Math.max(0.28, Math.min(0.92, targetAg.y + 0.01)),
            facing: offsetX > 0 ? 'left' : 'right',
            zone: 'hallway',
            entryNode: targetAg.currentNodeId,
          };
          dispatchAgent(
            world,
            arc.fromId,
            meetSpot,
            'talking',
            'Pairing / Mentoring',
            'lightbulb',
            nowMs,
            4600
          );
          targetAg.emote = '?';
          targetAg.emoteUntil = nowMs + 3200;
        } else {
          const spot = ACTIVITY_SPOTS.meetingPod[c % ACTIVITY_SPOTS.meetingPod.length];
          dispatchAgent(world, arc.fromId, spot, 'talking', '1:1 Sync · Meeting Pod', 'lightbulb', nowMs, 4600);
        }
        break;
      }
    }
  }

  // 3. Real Human Daily Rhythm: Commute In -> Lunch Rush + DoorDash -> Go Home / Stay Late
  // Lunch Rush + DoorDash delivery at 12:00 PM on weekdays!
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
      const spot = ACTIVITY_SPOTS.espressoLunch[(absDay + i) % ACTIVITY_SPOTS.espressoLunch.length];
      dispatchAgent(
        world,
        diner.id,
        spot,
        'break',
        'Lunch Break · Espresso Bar',
        i % 2 === 0 ? 'lunch' : 'coffee',
        nowMs,
        4200
      );
    }
  }

  // Commute In & Commute Out lifecycle checks for all 25 employees
  let inOffice = 0;
  let workingLate = 0;
  let sick = 0;
  let atHome = 0;

  for (const emp of employees) {
    const ag = world.agents.get(emp.id);
    if (!ag || emp.status === 'fired' || emp.status === 'quit') continue;
    if (ag.presence === 'departed_company') continue;

    // Check sick recovery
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

    // Should this human be in the office right now?
    const rtoWeekendSelfie =
      isWeekend && scenarioId === 'rto' && emp.archetype === 'Slack Politician';
    const worksToday = !isWeekend || ag.worksWeekends || rtoWeekendSelfie;
    const dayArrive = isWeekend ? 10.6 + (ag.arriveHour - 8.0) * 0.5 : ag.arriveHour;
    const baseDepart = isWeekend ? 16.2 : ag.departHour;
    const effectiveDepart = Math.max(baseDepart, ag.lateUntilHour);

    const shouldBeAtWork = worksToday && hour >= dayArrive && hour < effectiveDepart;

    if (shouldBeAtWork && ag.presence === 'off_site') {
      startCommuteIn(world, emp.id, nowMs);
    } else if (!shouldBeAtWork && (ag.presence === 'in_office' || ag.presence === 'commuting_in')) {
      const label =
        hour >= 20 ? 'Heading Home (Late Shift)' : isWeekend ? 'Leaving Weekend Crunch' : 'Heading Home';
      startCommuteOut(world, emp.id, label, nowMs, false);
    }

    // Update live label when staying late after 6:30 PM
    if (ag.presence === 'in_office' && hour >= 18.5 && ag.activity === 'working') {
      ag.activity = 'staying_late';
      ag.lifeStatus = 'Staying Late · Startup Crunch';
    } else if (ag.presence === 'in_office' && hour < 18.5 && ag.activity === 'staying_late') {
      ag.activity = 'working';
      ag.lifeStatus = 'Working at Desk';
    }

    // Presence tallies for HUD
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
          : 'At Home · Off Duty';
      }
    }
  }

  world.presenceCounts = { inOffice, workingLate, sick, atHome };
}

export function stepOfficeWorld(
  world: OfficeWorldState,
  employees: Employee[],
  simClock: SimClock,
  simSpeed: 1 | 2 | 4,
  dtSec: number,
  nowMs: number
) {
  // Scale character walking speed proportionally with playback speed so commutes clear cleanly even at 4x
  const speedMult = simSpeed === 4 ? 3.8 : simSpeed === 2 ? 2.0 : 1.0;
  const walkSpeed = 0.21 * speedMult;
  const isNight = simClock.hour >= 21 || simClock.hour < 7.5;

  // 1. Step all 25 employees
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
      const home = EMPLOYEE_HOME_SPOTS[emp.id];
      if (home) {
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
            dd.pauseUntil = nowMs + 1800 / speedMult;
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

  // 3. Step Office Dog (sleeps peacefully at night; roams & naps in lounge by day)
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
    const step = 0.05 * speedMult * dtSec;
    if (dist <= step || dist < 0.003) {
      dog.x = dog.targetX;
      dog.y = dog.targetY;
      dog.sleeping = true;
      dog.nextStateChangeMs = nowMs + 6000;
    } else {
      const ratio = step / dist;
      dog.x += dx * ratio;
      dog.y += dy * ratio;
    }
  }

  // 4. Step Orange Tabby Office Cat (curls up to sleep at night; wanders sunny spots by day)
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
    const step = 0.075 * speedMult * dtSec;
    if (dist <= step || dist < 0.003) {
      cat.x = next.x;
      cat.y = next.y;
      cat.path.shift();
      if (cat.path.length === 0) {
        cat.sleeping = true;
        cat.nextStateChangeMs = nowMs + 5500;
      }
    } else {
      const ratio = step / dist;
      cat.x += dx * ratio;
      cat.y += dy * ratio;
    }
  }
}
