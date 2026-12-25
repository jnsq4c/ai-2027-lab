/**
 * Exact normalized (0.0 - 1.0) coordinates and hallway-routed waypoint graph
 * mapped 1:1 to public/assets/office-bg.png (2000 x 1125).
 *
 * Ensures characters ALWAYS route along the main concrete hallways and through
 * real glass doorways — never walking straight through glass walls or planters.
 */

export type Facing = 'front' | 'back' | 'left' | 'right';

export type OfficeZone =
  | 'eng_top_left'
  | 'dev_bottom_left'
  | 'boardroom'
  | 'meeting_pod'
  | 'phone_booths'
  | 'espresso_lunch'
  | 'lounge'
  | 'hallway'
  | 'reception'
  | 'entrance';

export interface Spot {
  x: number;
  y: number;
  facing: Facing;
  zone: OfficeZone;
  /** Nearest hallway/doorway graph node ID to enter/exit this spot cleanly */
  entryNode: string;
  /** If true, clip lower legs cleanly when idle so character sits naturally behind monitors/table */
  seatedBehindFurniture?: boolean;
}

export interface WaypointNode {
  id: string;
  x: number;
  y: number;
  neighbors: string[];
}

/**
 * Walkable concrete spine + zone doorway graph.
 * Horizontal concrete corridor: y = 0.535
 * Vertical entrance concrete aisle: x = 0.505, y = 0.535..0.96
 */
export const WAYPOINT_NODES: Record<string, WaypointNode> = {
  // Main horizontal concrete corridor (left to right)
  h_west: { id: 'h_west', x: 0.19, y: 0.535, neighbors: ['h_eng_top', 'h_eng_south_entry', 'pod_door'] },
  h_eng_top: { id: 'h_eng_top', x: 0.23, y: 0.525, neighbors: ['h_west', 'eng_top_aisle', 'h_mid_left'] },
  h_mid_left: { id: 'h_mid_left', x: 0.36, y: 0.535, neighbors: ['h_eng_top', 'h_center'] },
  h_center: { id: 'h_center', x: 0.505, y: 0.535, neighbors: ['h_mid_left', 'h_board_door', 'v_mid'] },
  h_board_door: { id: 'h_board_door', x: 0.555, y: 0.525, neighbors: ['h_center', 'board_door', 'h_east_mid'] },
  h_east_mid: { id: 'h_east_mid', x: 0.635, y: 0.535, neighbors: ['h_board_door', 'h_cafe_entry', 'booth_approach'] },
  h_cafe_entry: { id: 'h_cafe_entry', x: 0.77, y: 0.53, neighbors: ['h_east_mid', 'cafe_center', 'h_far_east'] },
  h_far_east: { id: 'h_far_east', x: 0.87, y: 0.535, neighbors: ['h_cafe_entry', 'cafe_bar'] },

  // Vertical concrete entrance aisle (top to bottom)
  v_mid: { id: 'v_mid', x: 0.505, y: 0.69, neighbors: ['h_center', 'reception_front', 'v_south', 'dev_bl_entry'] },
  v_south: { id: 'v_south', x: 0.505, y: 0.84, neighbors: ['v_mid', 'entrance', 'lounge_entry'] },
  entrance: { id: 'entrance', x: 0.505, y: 0.96, neighbors: ['v_south'] },

  // Top-Left Engineering Desks entrance
  eng_top_aisle: { id: 'eng_top_aisle', x: 0.22, y: 0.43, neighbors: ['h_eng_top'] },

  // Top-Center Moss-Wall Boardroom (strictly through bottom-right glass door x:0.555, y:0.48!)
  board_door: { id: 'board_door', x: 0.555, y: 0.465, neighbors: ['h_board_door', 'board_inside'] },
  board_inside: { id: 'board_inside', x: 0.52, y: 0.39, neighbors: ['board_door'] },

  // Middle-Left Glass Meeting Pod (via doorway on east glass face)
  pod_door: { id: 'pod_door', x: 0.17, y: 0.675, neighbors: ['h_west', 'pod_inside', 'h_eng_south_entry'] },
  pod_inside: { id: 'pod_inside', x: 0.11, y: 0.685, neighbors: ['pod_door'] },

  // Bottom-Left Dev/Sales Desks
  h_eng_south_entry: { id: 'h_eng_south_entry', x: 0.21, y: 0.72, neighbors: ['h_west', 'pod_door', 'dev_bl_entry'] },
  dev_bl_entry: { id: 'dev_bl_entry', x: 0.36, y: 0.74, neighbors: ['h_eng_south_entry', 'v_mid'] },

  // Reception Desk front (for DoorDash drop-off)
  reception_front: { id: 'reception_front', x: 0.555, y: 0.72, neighbors: ['v_mid'] },

  // Middle-Right Phone Booths (entered from concrete corridor / aisle just south of booths)
  booth_approach: { id: 'booth_approach', x: 0.64, y: 0.715, neighbors: ['h_east_mid', 'booth_corridor', 'lounge_entry'] },
  booth_corridor: { id: 'booth_corridor', x: 0.71, y: 0.73, neighbors: ['booth_approach', 'lounge_north'] },

  // Top-Right Espresso Bar & Picnic Lunch Tables
  cafe_center: { id: 'cafe_center', x: 0.785, y: 0.42, neighbors: ['h_cafe_entry', 'cafe_bar'] },
  cafe_bar: { id: 'cafe_bar', x: 0.875, y: 0.455, neighbors: ['h_far_east', 'cafe_center'] },

  // Bottom-Right Beanbag Lounge
  lounge_entry: { id: 'lounge_entry', x: 0.65, y: 0.76, neighbors: ['v_south', 'booth_approach', 'lounge_north'] },
  lounge_north: { id: 'lounge_north', x: 0.79, y: 0.76, neighbors: ['lounge_entry', 'booth_corridor', 'lounge_center'] },
  lounge_center: { id: 'lounge_center', x: 0.83, y: 0.85, neighbors: ['lounge_north'] },
};

/**
 * Computes the shortest concrete-hallway waypoint sequence from one entryNode
 * to another, returning normalized (x, y) points.
 */
export function findWaypointPath(
  fromNodeId: string,
  toNodeId: string
): Array<{ x: number; y: number }> {
  if (fromNodeId === toNodeId) {
    const n = WAYPOINT_NODES[toNodeId];
    return n ? [{ x: n.x, y: n.y }] : [];
  }

  const visited = new Set<string>([fromNodeId]);
  const parent = new Map<string, string>();
  const queue: string[] = [fromNodeId];

  let found = false;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === toNodeId) {
      found = true;
      break;
    }
    const node = WAYPOINT_NODES[curr];
    if (!node) continue;
    for (const next of node.neighbors) {
      if (visited.has(next)) continue;
      visited.add(next);
      parent.set(next, curr);
      queue.push(next);
    }
  }

  if (!found) {
    const target = WAYPOINT_NODES[toNodeId];
    return target ? [{ x: target.x, y: target.y }] : [];
  }

  const ids: string[] = [];
  let cur: string | undefined = toNodeId;
  while (cur) {
    ids.push(cur);
    if (cur === fromNodeId) break;
    cur = parent.get(cur);
  }
  ids.reverse();

  return ids
    .map((id) => WAYPOINT_NODES[id])
    .filter(Boolean)
    .map((n) => ({ x: n.x, y: n.y }));
}

export function findNearestNodeId(x: number, y: number): string {
  let bestId = 'h_center';
  let bestDist = Infinity;
  for (const node of Object.values(WAYPOINT_NODES)) {
    const d = Math.hypot(x - node.x, y - node.y);
    if (d < bestDist) {
      bestDist = d;
      bestId = node.id;
    }
  }
  return bestId;
}

/**
 * Assigned home seats for all 25 employees (e01..e25) aligned cleanly to the
 * pre-drawn desks, chairs, boardroom, lunch tables, and lounge in office-bg.png.
 */
export const EMPLOYEE_HOME_SPOTS: Record<string, Spot> = {
  // Leadership (3) — Top-Center Moss-Wall Boardroom (0.38–0.58, 0.28–0.44)
  e01: { x: 0.480, y: 0.305, facing: 'front', zone: 'boardroom', entryNode: 'board_inside', seatedBehindFurniture: true },
  e02: { x: 0.432, y: 0.312, facing: 'front', zone: 'boardroom', entryNode: 'board_inside', seatedBehindFurniture: true },
  e03: { x: 0.526, y: 0.312, facing: 'front', zone: 'boardroom', entryNode: 'board_inside', seatedBehindFurniture: true },

  // Engineering (10) — Top-Left Eng Desks (4) + Bottom-Left Dev Desks (6)
  e04: { x: 0.162, y: 0.295, facing: 'right', zone: 'eng_top_left', entryNode: 'eng_top_aisle' },
  e05: { x: 0.148, y: 0.362, facing: 'right', zone: 'eng_top_left', entryNode: 'eng_top_aisle' },
  e06: { x: 0.292, y: 0.308, facing: 'left', zone: 'eng_top_left', entryNode: 'eng_top_aisle' },
  e07: { x: 0.278, y: 0.375, facing: 'left', zone: 'eng_top_left', entryNode: 'eng_top_aisle' },

  e08: { x: 0.240, y: 0.805, facing: 'front', zone: 'dev_bottom_left', entryNode: 'h_eng_south_entry', seatedBehindFurniture: true },
  e09: { x: 0.325, y: 0.805, facing: 'front', zone: 'dev_bottom_left', entryNode: 'dev_bl_entry', seatedBehindFurniture: true },
  e10: { x: 0.232, y: 0.930, facing: 'back', zone: 'dev_bottom_left', entryNode: 'h_eng_south_entry' },
  e11: { x: 0.318, y: 0.930, facing: 'back', zone: 'dev_bottom_left', entryNode: 'dev_bl_entry' },
  e12: { x: 0.192, y: 0.865, facing: 'right', zone: 'dev_bottom_left', entryNode: 'h_eng_south_entry' },
  e13: { x: 0.365, y: 0.865, facing: 'left', zone: 'dev_bottom_left', entryNode: 'dev_bl_entry' },

  // Product (5) — Middle-Left Glass Meeting Pod (2) + Top-Right Collab/Picnic Tables (3)
  e14: { x: 0.048, y: 0.665, facing: 'right', zone: 'meeting_pod', entryNode: 'pod_inside', seatedBehindFurniture: true },
  e15: { x: 0.102, y: 0.748, facing: 'back', zone: 'meeting_pod', entryNode: 'pod_inside' },
  e16: { x: 0.705, y: 0.305, facing: 'front', zone: 'espresso_lunch', entryNode: 'cafe_center', seatedBehindFurniture: true },
  e17: { x: 0.748, y: 0.305, facing: 'front', zone: 'espresso_lunch', entryNode: 'cafe_center', seatedBehindFurniture: true },
  e18: { x: 0.725, y: 0.435, facing: 'back', zone: 'espresso_lunch', entryNode: 'cafe_center' },

  // Sales & CS (7) — Boardroom (1) + Phone Booths (2) + Reception (1) + Lounge (3)
  e19: { x: 0.435, y: 0.425, facing: 'back', zone: 'boardroom', entryNode: 'board_inside' },
  e20: { x: 0.678, y: 0.678, facing: 'front', zone: 'phone_booths', entryNode: 'booth_corridor' },
  e21: { x: 0.746, y: 0.678, facing: 'front', zone: 'phone_booths', entryNode: 'booth_corridor' },
  e22: { x: 0.692, y: 0.840, facing: 'right', zone: 'lounge', entryNode: 'lounge_entry' },
  e23: { x: 0.770, y: 0.828, facing: 'left', zone: 'lounge', entryNode: 'lounge_north' },
  e24: { x: 0.945, y: 0.855, facing: 'left', zone: 'lounge', entryNode: 'lounge_center' },
  e25: { x: 0.602, y: 0.735, facing: 'left', zone: 'reception', entryNode: 'reception_front', seatedBehindFurniture: true },

  // Extra hot-desk spots for mid-run growth hires above 25 headcount
  hot_1: { x: 0.220, y: 0.340, facing: 'front', zone: 'eng_top_left', entryNode: 'eng_top_aisle' },
  hot_2: { x: 0.768, y: 0.432, facing: 'back', zone: 'espresso_lunch', entryNode: 'cafe_center' },
  hot_3: { x: 0.280, y: 0.865, facing: 'front', zone: 'dev_bottom_left', entryNode: 'dev_bl_entry' },
  hot_4: { x: 0.820, y: 0.835, facing: 'left', zone: 'lounge', entryNode: 'lounge_north' },
};

/** Dynamic destination hotspots for simulation events */
export const ACTIVITY_SPOTS = {
  boardroom: [
    { x: 0.415, y: 0.375, facing: 'right' as Facing, zone: 'boardroom' as OfficeZone, entryNode: 'board_inside' },
    { x: 0.542, y: 0.375, facing: 'left' as Facing, zone: 'boardroom' as OfficeZone, entryNode: 'board_inside' },
    { x: 0.480, y: 0.430, facing: 'back' as Facing, zone: 'boardroom' as OfficeZone, entryNode: 'board_inside' },
    { x: 0.520, y: 0.422, facing: 'back' as Facing, zone: 'boardroom' as OfficeZone, entryNode: 'board_inside' },
  ],
  meetingPod: [
    { x: 0.052, y: 0.745, facing: 'right' as Facing, zone: 'meeting_pod' as OfficeZone, entryNode: 'pod_inside' },
    { x: 0.102, y: 0.655, facing: 'left' as Facing, zone: 'meeting_pod' as OfficeZone, entryNode: 'pod_inside', seatedBehindFurniture: true },
    { x: 0.080, y: 0.755, facing: 'back' as Facing, zone: 'meeting_pod' as OfficeZone, entryNode: 'pod_inside' },
  ],
  phoneBooths: [
    { x: 0.678, y: 0.678, facing: 'front' as Facing, zone: 'phone_booths' as OfficeZone, entryNode: 'booth_corridor' },
    { x: 0.746, y: 0.678, facing: 'front' as Facing, zone: 'phone_booths' as OfficeZone, entryNode: 'booth_corridor' },
  ],
  espressoLunch: [
    { x: 0.840, y: 0.425, facing: 'back' as Facing, zone: 'espresso_lunch' as OfficeZone, entryNode: 'cafe_bar' },
    { x: 0.905, y: 0.470, facing: 'back' as Facing, zone: 'espresso_lunch' as OfficeZone, entryNode: 'cafe_bar' },
    { x: 0.705, y: 0.425, facing: 'back' as Facing, zone: 'espresso_lunch' as OfficeZone, entryNode: 'cafe_center' },
    { x: 0.760, y: 0.410, facing: 'left' as Facing, zone: 'espresso_lunch' as OfficeZone, entryNode: 'cafe_center' },
  ],
  lounge: [
    { x: 0.700, y: 0.895, facing: 'right' as Facing, zone: 'lounge' as OfficeZone, entryNode: 'lounge_entry' },
    { x: 0.848, y: 0.915, facing: 'back' as Facing, zone: 'lounge' as OfficeZone, entryNode: 'lounge_center' },
    { x: 0.925, y: 0.910, facing: 'back' as Facing, zone: 'lounge' as OfficeZone, entryNode: 'lounge_center' },
    { x: 0.920, y: 0.790, facing: 'front' as Facing, zone: 'lounge' as OfficeZone, entryNode: 'lounge_north' },
  ],
  hallwayChat: [
    { x: 0.460, y: 0.538, facing: 'right' as Facing, zone: 'hallway' as OfficeZone, entryNode: 'h_center' },
    { x: 0.525, y: 0.538, facing: 'left' as Facing, zone: 'hallway' as OfficeZone, entryNode: 'h_center' },
    { x: 0.625, y: 0.540, facing: 'front' as Facing, zone: 'hallway' as OfficeZone, entryNode: 'h_east_mid' },
    { x: 0.355, y: 0.538, facing: 'right' as Facing, zone: 'hallway' as OfficeZone, entryNode: 'h_mid_left' },
  ],
  entranceSpawn: { x: 0.505, y: 0.96, facing: 'back' as Facing, zone: 'entrance' as OfficeZone, entryNode: 'entrance' },
  receptionDropoff: { x: 0.562, y: 0.72, facing: 'right' as Facing, zone: 'reception' as OfficeZone, entryNode: 'reception_front' },
  lunchDropoff: { x: 0.755, y: 0.435, facing: 'back' as Facing, zone: 'espresso_lunch' as OfficeZone, entryNode: 'cafe_center' },
};

/** Optional zone label positions for the Zones toggle */
export const ZONE_OVERLAY_LABELS: Array<{ label: string; x: number; y: number }> = [
  { label: 'ENG DESKS', x: 0.16, y: 0.20 },
  { label: 'MOSS BOARDROOM', x: 0.43, y: 0.22 },
  { label: 'ESPRESSO & LUNCH', x: 0.73, y: 0.22 },
  { label: 'MEETING POD', x: 0.04, y: 0.52 },
  { label: 'DEV / SALES DESKS', x: 0.21, y: 0.71 },
  { label: 'PHONE BOOTHS', x: 0.66, y: 0.51 },
  { label: 'BEANBAG LOUNGE', x: 0.77, y: 0.72 },
];
