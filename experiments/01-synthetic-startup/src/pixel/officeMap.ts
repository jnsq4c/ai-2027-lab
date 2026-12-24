/**
 * Tile-based 16-bit office layout (30 x 24 tiles @ 16px = 480 x 384 virtual pixels).
 * Mirrors docs/style-ref.jpg: sunlit back windows, moss-wall glass boardroom,
 * glass meeting pod, phone booths, engineering & sales desk clusters with planter dividers,
 * espresso/lunch counter, beanbag lounge, and front entrance for DoorDash drop-off.
 */

export const TILE_SIZE = 16;
export const MAP_COLS = 30;
export const MAP_ROWS = 24;
export const WORLD_W = MAP_COLS * TILE_SIZE; // 480
export const WORLD_H = MAP_ROWS * TILE_SIZE; // 384

export type ZoneId =
  | 'boardroom'
  | 'eng_north'
  | 'eng_south'
  | 'meeting_pod'
  | 'phone_booths'
  | 'sales_floor'
  | 'espresso'
  | 'lounge'
  | 'entrance';

export interface SeatSlot {
  id: string;
  tx: number;
  ty: number;
  facing: 'up' | 'down' | 'left' | 'right';
  zone: ZoneId;
  hasMonitor?: boolean;
}

export interface ZoneLabel {
  id: ZoneId;
  label: string;
  x: number;
  y: number;
}

export const ZONE_LABELS: ZoneLabel[] = [
  { id: 'eng_north', label: 'ENG & PRODUCT', x: 18, y: 50 },
  { id: 'boardroom', label: 'MOSS BOARDROOM', x: 162, y: 50 },
  { id: 'espresso', label: 'ESPRESSO / LUNCH', x: 356, y: 50 },
  { id: 'meeting_pod', label: 'MEETING POD', x: 14, y: 196 },
  { id: 'eng_south', label: 'ENG DESKS', x: 112, y: 230 },
  { id: 'sales_floor', label: 'SALES & BOOTHS', x: 280, y: 164 },
  { id: 'lounge', label: 'BEANBAG LOUNGE', x: 344, y: 274 },
  { id: 'entrance', label: 'ENTRANCE', x: 222, y: 368 },
];

/**
 * Assigned home desks/seats for all 25 employees (e01..e25).
 * Carefully positioned so each person sits visibly at a desk, boardroom chair, or pod.
 */
export const EMPLOYEE_HOME_SEATS: Record<string, SeatSlot> = {
  // Leadership (3) — Moss-Wall Boardroom & corner
  e01: { id: 'seat_e01', tx: 13, ty: 5, facing: 'down', zone: 'boardroom' },
  e02: { id: 'seat_e02', tx: 11, ty: 6, facing: 'right', zone: 'boardroom' },
  e03: { id: 'seat_e03', tx: 15, ty: 6, facing: 'left', zone: 'boardroom' },

  // Engineering (10) — Top-Left pod (4) + Bottom-Left 6-desk cluster
  e04: { id: 'seat_e04', tx: 3, ty: 5, facing: 'down', zone: 'eng_north', hasMonitor: true },
  e05: { id: 'seat_e05', tx: 5, ty: 5, facing: 'down', zone: 'eng_north', hasMonitor: true },
  e06: { id: 'seat_e06', tx: 3, ty: 8, facing: 'up', zone: 'eng_north', hasMonitor: true },
  e07: { id: 'seat_e07', tx: 5, ty: 8, facing: 'up', zone: 'eng_north', hasMonitor: true },

  e08: { id: 'seat_e08', tx: 7, ty: 16, facing: 'down', zone: 'eng_south', hasMonitor: true },
  e09: { id: 'seat_e09', tx: 9, ty: 16, facing: 'down', zone: 'eng_south', hasMonitor: true },
  e10: { id: 'seat_e10', tx: 11, ty: 16, facing: 'down', zone: 'eng_south', hasMonitor: true },
  e11: { id: 'seat_e11', tx: 7, ty: 19, facing: 'up', zone: 'eng_south', hasMonitor: true },
  e12: { id: 'seat_e12', tx: 9, ty: 19, facing: 'up', zone: 'eng_south', hasMonitor: true },
  e13: { id: 'seat_e13', tx: 11, ty: 19, facing: 'up', zone: 'eng_south', hasMonitor: true },

  // Product (5) — Top-Left East bank (2) + Collab Table near Espresso (3)
  e14: { id: 'seat_e14', tx: 7, ty: 5, facing: 'down', zone: 'eng_north', hasMonitor: true },
  e15: { id: 'seat_e15', tx: 7, ty: 8, facing: 'up', zone: 'eng_north', hasMonitor: true },
  e16: { id: 'seat_e16', tx: 19, ty: 5, facing: 'down', zone: 'espresso' },
  e17: { id: 'seat_e17', tx: 19, ty: 8, facing: 'up', zone: 'espresso' },
  e18: { id: 'seat_e18', tx: 21, ty: 5, facing: 'down', zone: 'espresso' },

  // Sales & CS (7) — Sales desk cluster (mid-right)
  e19: { id: 'seat_e19', tx: 18, ty: 12, facing: 'down', zone: 'sales_floor', hasMonitor: true },
  e20: { id: 'seat_e20', tx: 20, ty: 12, facing: 'down', zone: 'sales_floor', hasMonitor: true },
  e21: { id: 'seat_e21', tx: 22, ty: 12, facing: 'down', zone: 'sales_floor', hasMonitor: true },
  e22: { id: 'seat_e22', tx: 18, ty: 15, facing: 'up', zone: 'sales_floor', hasMonitor: true },
  e23: { id: 'seat_e23', tx: 20, ty: 15, facing: 'up', zone: 'sales_floor', hasMonitor: true },
  e24: { id: 'seat_e24', tx: 22, ty: 15, facing: 'up', zone: 'sales_floor', hasMonitor: true },
  e25: { id: 'seat_e25', tx: 24, ty: 12, facing: 'down', zone: 'sales_floor', hasMonitor: true },
};

/** Interactive shared hotspots for dynamic agent behaviors */
export const HOTSPOTS = {
  meetingPod: [
    { tx: 2, ty: 14, facing: 'right' as const },
    { tx: 4, ty: 14, facing: 'left' as const },
    { tx: 3, ty: 16, facing: 'up' as const },
  ],
  phoneBooths: [
    { tx: 26, ty: 12, facing: 'down' as const },
    { tx: 28, ty: 12, facing: 'down' as const },
  ],
  boardroomSeats: [
    { tx: 12, ty: 8, facing: 'up' as const },
    { tx: 14, ty: 8, facing: 'up' as const },
    { tx: 13, ty: 5, facing: 'down' as const },
    { tx: 11, ty: 6, facing: 'right' as const },
    { tx: 15, ty: 6, facing: 'left' as const },
  ],
  espressoCounter: [
    { tx: 23, ty: 9, facing: 'up' as const },
    { tx: 25, ty: 9, facing: 'up' as const },
    { tx: 27, ty: 9, facing: 'up' as const },
    { tx: 21, ty: 8, facing: 'up' as const },
  ],
  loungeSpots: [
    { tx: 20, ty: 19, facing: 'right' as const },
    { tx: 22, ty: 19, facing: 'left' as const },
    { tx: 25, ty: 18, facing: 'down' as const },
    { tx: 27, ty: 20, facing: 'left' as const },
    { tx: 24, ty: 21, facing: 'up' as const },
  ],
  watercoolerSpots: [
    { tx: 14, ty: 11, facing: 'right' as const },
    { tx: 16, ty: 11, facing: 'left' as const },
    { tx: 15, ty: 13, facing: 'up' as const },
  ],
  entranceDoor: { tx: 15, ty: 23 },
  doordashDropoff: { tx: 23, ty: 10 },
};

/**
 * Walkability matrix (true = walkable).
 * Solid tiles: back wall (rows 0-2), desk surfaces, planter dividers, glass walls (except doorways).
 */
export function buildWalkableGrid(): boolean[][] {
  const grid: boolean[][] = Array.from({ length: MAP_ROWS }, () =>
    Array.from({ length: MAP_COLS }, () => true)
  );

  const block = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (y >= 0 && y < MAP_ROWS && x >= 0 && x < MAP_COLS) {
          grid[y][x] = false;
        }
      }
    }
  };

  // Back wall & outer perimeter
  block(0, 0, MAP_COLS - 1, 3);
  block(0, 0, 0, MAP_ROWS - 1);
  block(MAP_COLS - 1, 0, MAP_COLS - 1, MAP_ROWS - 1);
  block(0, MAP_ROWS - 1, 13, MAP_ROWS - 1);
  block(17, MAP_ROWS - 1, MAP_COLS - 1, MAP_ROWS - 1);

  // Eng North desks (rows 6-7, cols 3-7)
  block(3, 6, 7, 7);

  // Boardroom glass walls (cols 9..17, rows 4..9), doorway at col 13-14 row 9
  block(9, 4, 9, 9);
  block(17, 4, 17, 9);
  block(9, 9, 12, 9);
  block(15, 9, 17, 9);
  // Boardroom round table center
  block(12, 6, 14, 7);

  // Collab table (cols 19-21, rows 6-7)
  block(19, 6, 21, 7);

  // Espresso counter (cols 23-28, rows 4-8)
  block(23, 4, 28, 7);

  // Glass Meeting Pod (cols 1..5, rows 12..17), doorway at col 5 row 15
  block(1, 12, 5, 12);
  block(1, 17, 5, 17);
  block(5, 12, 5, 14);
  block(5, 16, 5, 17);
  block(3, 14, 3, 15); // pod table

  // Planter dividers above Eng South
  block(6, 14, 12, 14);
  // Eng South desks (cols 7-11, rows 17-18)
  block(7, 17, 11, 18);

  // Sales desks (cols 18-24, rows 13-14)
  block(18, 13, 24, 14);

  // Lounge planter divider
  block(18, 17, 18, 21);

  return grid;
}

const WALKABLE = buildWalkableGrid();

/** Lightweight BFS pathfinder on the 30x24 tile grid */
export function findTilePath(
  startTx: number,
  startTy: number,
  goalTx: number,
  goalTy: number
): Array<{ tx: number; ty: number }> {
  const sx = Math.max(1, Math.min(MAP_COLS - 2, Math.round(startTx)));
  const sy = Math.max(4, Math.min(MAP_ROWS - 1, Math.round(startTy)));
  const gx = Math.max(1, Math.min(MAP_COLS - 2, Math.round(goalTx)));
  const gy = Math.max(4, Math.min(MAP_ROWS - 1, Math.round(goalTy)));

  if (sx === gx && sy === gy) return [];

  const visited = new Uint8Array(MAP_COLS * MAP_ROWS);
  const parent = new Int16Array(MAP_COLS * MAP_ROWS).fill(-1);
  const queue: number[] = [];

  const startIdx = sy * MAP_COLS + sx;
  const goalIdx = gy * MAP_COLS + gx;
  visited[startIdx] = 1;
  queue.push(startIdx);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let head = 0;
  let found = false;
  let closestIdx = startIdx;
  let closestDist = Math.abs(gx - sx) + Math.abs(gy - sy);

  while (head < queue.length) {
    const curr = queue[head++];
    if (curr === goalIdx) {
      found = true;
      break;
    }
    const cx = curr % MAP_COLS;
    const cy = (curr - cx) / MAP_COLS;

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
      const nIdx = ny * MAP_COLS + nx;
      if (visited[nIdx]) continue;
      if (!WALKABLE[ny][nx] && nIdx !== goalIdx) continue;

      visited[nIdx] = 1;
      parent[nIdx] = curr;
      queue.push(nIdx);

      const d = Math.abs(gx - nx) + Math.abs(gy - ny);
      if (d < closestDist) {
        closestDist = d;
        closestIdx = nIdx;
      }
    }
  }

  const endIdx = found ? goalIdx : closestIdx;
  const path: Array<{ tx: number; ty: number }> = [];
  let cur = endIdx;
  while (cur !== -1 && cur !== startIdx) {
    const x = cur % MAP_COLS;
    const y = (cur - x) / MAP_COLS;
    path.push({ tx: x, ty: y });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}
