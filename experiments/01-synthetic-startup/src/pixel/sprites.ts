import { Employee } from '../types';
import {
  DEPT_SHIRT_COLORS,
  HAIR_COLORS,
  PALETTE,
  SKIN_TONES,
} from './palette';
import { MAP_COLS, MAP_ROWS, TILE_SIZE, WORLD_H, WORLD_W } from './officeMap';

export type EmoteType =
  | '!'
  | '?'
  | '$$'
  | 'coffee'
  | 'bug'
  | 'lightbulb'
  | 'phone'
  | 'check'
  | 'food';

/** Integer pixel rect helper */
function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Outlined pixel rectangle */
function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  outline: string = PALETTE.outline
) {
  px(ctx, x, y, w, h, outline);
  if (w > 2 && h > 2) {
    px(ctx, x + 1, y + 1, w - 2, h - 2, fill);
  }
}

/** Deterministic hash for textures */
function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Pre-renders the entire sunlit 16-bit architectural floor, concrete corridors,
 * panoramic windows, lush moss wall, hanging ivy, rugs, and entrance mat
 * into a crisp 480x384 offscreen canvas.
 */
export function createOfficeBackdropCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WORLD_W;
  c.height = WORLD_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Base flooring (Warm Studio Oak planks vs Concrete Daylight tiles)
  for (let ty = 4; ty < MAP_ROWS; ty++) {
    for (let tx = 0; tx < MAP_COLS; tx++) {
      const x = tx * TILE_SIZE;
      const y = ty * TILE_SIZE;

      const isConcrete =
        (ty >= 9 && ty <= 11) || // Horizontal main corridor
        (tx >= 13 && tx <= 17 && ty >= 9) || // Vertical entrance hall
        (tx >= 9 && tx <= 17 && ty >= 4 && ty <= 9) || // Boardroom floor
        (tx >= 1 && tx <= 5 && ty >= 12 && ty <= 17); // Glass Meeting Pod floor

      if (isConcrete) {
        const shade =
          (tx + ty) % 2 === 0 ? PALETTE.concreteMid : PALETTE.concreteLight;
        px(ctx, x, y, TILE_SIZE, TILE_SIZE, shade);
        // Subtle concrete grout seams
        px(ctx, x, y, TILE_SIZE, 1, PALETTE.concreteDark);
        px(ctx, x, y, 1, TILE_SIZE, PALETTE.concreteDark);
        // Micro speckle
        if (hash2d(tx, ty) > 0.65) {
          px(ctx, x + 5, y + 7, 1, 1, PALETTE.concreteLine);
          px(ctx, x + 11, y + 12, 1, 1, PALETTE.concreteLine);
        }
      } else {
        // Warm Studio Oak wood planks
        px(ctx, x, y, TILE_SIZE, TILE_SIZE, PALETTE.oakMid);
        for (let row = 0; row < 4; row++) {
          const py = y + row * 4;
          const v = hash2d(tx * 3 + row, ty * 5);
          const plankColor =
            v > 0.68
              ? PALETTE.oakLight
              : v < 0.25
              ? '#C99563'
              : PALETTE.oakMid;
          px(ctx, x, py, TILE_SIZE, 3, plankColor);
          px(ctx, x, py + 3, TILE_SIZE, 1, PALETTE.oakDark);
          // Staggered vertical wood joint
          const jointX = ((tx * 7 + row * 5 + ty * 3) % 12) + 2;
          px(ctx, x + jointX, py, 1, 3, PALETTE.oakDark);
        }
      }
    }
  }

  // 2. Back Wall (rows 0..3 -> y = 0..64)
  px(ctx, 0, 0, WORLD_W, 64, PALETTE.wallCream);
  // Baseboard trim
  px(ctx, 0, 58, WORLD_W, 5, PALETTE.oakDark);
  px(ctx, 0, 58, WORLD_W, 1, PALETTE.outline);
  px(ctx, 0, 63, WORLD_W, 1, PALETTE.outline);
  // Top ceiling frame
  px(ctx, 0, 0, WORLD_W, 4, PALETTE.slateDark);
  px(ctx, 0, 4, WORLD_W, 2, PALETTE.slateLight);

  // Left panoramic sunlit window (x: 8..136, y: 6..56)
  drawPanoramicWindow(ctx, 8, 6, 128, 50, true);

  // Center Lush Moss Wall behind Boardroom (x: 146..278, y: 5..62)
  drawMossWall(ctx, 146, 5, 132, 57);

  // Right panoramic window with hanging ivy planters (x: 290..470, y: 6..56)
  drawPanoramicWindow(ctx, 290, 6, 180, 50, false);
  drawHangingIvy(ctx, 306, 7, 56);
  drawHangingIvy(ctx, 386, 7, 68);

  // Outer left / right / bottom architectural walls
  px(ctx, 0, 0, 6, WORLD_H, PALETTE.slateMid);
  px(ctx, 6, 0, 1, WORLD_H, PALETTE.outline);
  px(ctx, WORLD_W - 6, 0, 6, WORLD_H, PALETTE.slateMid);
  px(ctx, WORLD_W - 7, 0, 1, WORLD_H, PALETTE.outline);

  // Bottom border walls flanking the front entrance doors (cols 14..16 open)
  px(ctx, 0, WORLD_H - 7, 14 * TILE_SIZE, 7, PALETTE.slateMid);
  px(ctx, 0, WORLD_H - 8, 14 * TILE_SIZE, 1, PALETTE.outline);
  px(ctx, 17 * TILE_SIZE, WORLD_H - 7, WORLD_W - 17 * TILE_SIZE, 7, PALETTE.slateMid);
  px(ctx, 17 * TILE_SIZE, WORLD_H - 8, WORLD_W - 17 * TILE_SIZE, 1, PALETTE.outline);

  // Front Entrance Double Glass Doors + Welcome Mat (cols 14..16, bottom)
  const dx = 14 * TILE_SIZE;
  const dw = 3 * TILE_SIZE;
  px(ctx, dx + 4, WORLD_H - 22, dw - 8, 13, PALETTE.slateMid);
  px(ctx, dx + 5, WORLD_H - 21, dw - 10, 11, '#4C5868');
  px(ctx, dx + 7, WORLD_H - 19, dw - 14, 7, '#5D6B7D');
  // Glass door sill
  box(ctx, dx, WORLD_H - 8, dw, 8, PALETTE.glassCyan, PALETTE.outline);
  px(ctx, dx + Math.floor(dw / 2), WORLD_H - 8, 2, 8, PALETTE.slateDark);
  px(ctx, dx + 3, WORLD_H - 6, dw - 6, 2, '#D8FCFD');

  // 3. Woven Lounge Rugs (drawn on floor so characters & beanbags sit on top)
  // Cream Sofa Rug (cols 19..22, rows 18..22)
  const crx = 19 * TILE_SIZE + 4;
  const cry = 18 * TILE_SIZE + 2;
  const crw = 4 * TILE_SIZE - 4;
  const crh = 4 * TILE_SIZE + 4;
  box(ctx, crx, cry, crw, crh, PALETTE.creamRug, '#B8AE9E');
  px(ctx, crx + 3, cry + 3, crw - 6, crh - 6, '#E8E2D6');
  for (let i = 4; i < crw - 4; i += 4) {
    px(ctx, crx + i, cry - 1, 2, 1, '#CFC7B8');
    px(ctx, crx + i, cry + crh, 2, 1, '#CFC7B8');
  }

  // Teal Woven Beanbag Rug (cols 23..28, rows 18..22)
  const trx = 23 * TILE_SIZE + 6;
  const try_ = 18 * TILE_SIZE + 2;
  const trw = 5 * TILE_SIZE + 2;
  const trh = 4 * TILE_SIZE + 4;
  box(ctx, trx, try_, trw, trh, PALETTE.tealRug, '#286460');
  px(ctx, trx + 3, try_ + 3, trw - 6, trh - 6, PALETTE.tealRugLight);
  px(ctx, trx + 5, try_ + 5, trw - 10, trh - 10, PALETTE.tealRug);
  for (let i = 4; i < trw - 4; i += 4) {
    px(ctx, trx + i, try_ - 1, 2, 1, PALETTE.tealRugLight);
    px(ctx, trx + i, try_ + trh, 2, 1, PALETTE.tealRugLight);
  }

  // 4. Warm diagonal daylight sunbeams streaming from back windows
  ctx.save();
  ctx.fillStyle = PALETTE.sunbeam;
  ctx.beginPath();
  ctx.moveTo(14, 64);
  ctx.lineTo(132, 64);
  ctx.lineTo(106, 152);
  ctx.lineTo(8, 152);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(298, 64);
  ctx.lineTo(448, 64);
  ctx.lineTo(426, 140);
  ctx.lineTo(286, 140);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return c;
}

function drawPanoramicWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  hasCity: boolean
) {
  box(ctx, x, y, w, h, PALETTE.skyTop, PALETTE.outline);
  // Gradient sky bands
  px(ctx, x + 1, y + Math.floor(h * 0.45), w - 2, Math.floor(h * 0.52), PALETTE.skyBottom);

  // Soft pixel clouds
  px(ctx, x + 12, y + 7, 18, 4, '#FFFFFF');
  px(ctx, x + 16, y + 5, 10, 3, '#FFFFFF');
  px(ctx, x + w - 42, y + 9, 22, 4, '#FFFFFF');
  px(ctx, x + w - 36, y + 7, 12, 3, '#FFFFFF');

  // Distant sunny buildings
  if (hasCity) {
    px(ctx, x + 18, y + 20, 14, 24, '#C3D7DF');
    px(ctx, x + 36, y + 15, 16, 29, '#B6CCD6');
    px(ctx, x + 58, y + 24, 12, 20, '#C7DBE3');
  }

  // Lush outside tree canopy along window bottom
  for (let tx = x + 2; tx < x + w - 6; tx += 8) {
    const th = 10 + Math.floor(hash2d(tx, y) * 11);
    px(ctx, tx, y + h - 1 - th, 10, th, PALETTE.mossMid);
    px(ctx, tx + 2, y + h - 1 - th, 6, Math.max(3, th - 4), PALETTE.mossBright);
  }

  // Diagonal glass glare streaks
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  for (let gx = x + 14; gx < x + w - 12; gx += 34) {
    ctx.beginPath();
    ctx.moveTo(gx, y + 1);
    ctx.lineTo(gx + 8, y + 1);
    ctx.lineTo(gx - 6, y + h - 1);
    ctx.lineTo(gx - 12, y + h - 1);
    ctx.closePath();
    ctx.fill();
  }

  // Window mullions (charcoal slate frames)
  const panes = Math.max(3, Math.round(w / 34));
  for (let i = 1; i < panes; i++) {
    const mx = x + Math.round((w * i) / panes);
    px(ctx, mx - 1, y, 3, h, PALETTE.slateMid);
    px(ctx, mx - 1, y, 1, h, PALETTE.outline);
  }
  // Horizontal transom bar
  px(ctx, x, y + 14, w, 3, PALETTE.slateMid);
  px(ctx, x, y + 14, w, 1, PALETTE.outline);
  // Bottom window sill
  px(ctx, x - 1, y + h - 2, w + 2, 3, PALETTE.wallTrim);
  px(ctx, x - 1, y + h, w + 2, 1, PALETTE.outline);
}

function drawMossWall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  box(ctx, x, y, w, h, PALETTE.mossDark, PALETTE.outline);
  // Rich organic 16-bit pixel moss clusters
  for (let py = y + 2; py < y + h - 3; py += 3) {
    for (let px_ = x + 2; px_ < x + w - 3; px_ += 3) {
      const r = hash2d(px_, py);
      const col =
        r > 0.72
          ? PALETTE.mossBright
          : r > 0.36
          ? PALETTE.mossMid
          : r > 0.14
          ? PALETTE.mossDark
          : PALETTE.mossDeep;
      px(ctx, px_, py, 3, 3, col);
      if (r > 0.85) {
        px(ctx, px_, py, 2, 1, '#A4DC7E');
      }
    }
  }
  // Diagonal fern highlights matching style-ref.jpg
  for (let i = 0; i < 6; i++) {
    const fx = x + 12 + i * 20;
    const fy = y + 10 + (i % 2) * 16;
    px(ctx, fx, fy, 6, 3, PALETTE.mossBright);
    px(ctx, fx + 3, fy + 3, 6, 3, PALETTE.mossMid);
    px(ctx, fx + 1, fy + 1, 2, 1, '#A9E284');
  }
}

function drawHangingIvy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number
) {
  // Hanging cords
  px(ctx, x + 5, y, 1, 6, PALETTE.slateDark);
  px(ctx, x + w - 6, y, 1, 6, PALETTE.slateDark);
  // Wooden planter box
  box(ctx, x, y + 6, w, 7, PALETTE.oakDark, PALETTE.outline);
  px(ctx, x + 1, y + 7, w - 2, 2, PALETTE.oakLight);
  // Leafy top bush
  for (let lx = x + 2; lx < x + w - 4; lx += 5) {
    px(ctx, lx, y + 3, 5, 4, PALETTE.mossMid);
    px(ctx, lx + 1, y + 2, 3, 2, PALETTE.mossBright);
  }
  // Trailing vines hanging down over the sunny window
  for (let vx = x + 4; vx < x + w - 4; vx += 7) {
    const len = 10 + Math.floor(hash2d(vx, y) * 14);
    for (let vy = 0; vy < len; vy += 3) {
      const sway = (vy % 6 === 0 ? 1 : 0);
      px(ctx, vx + sway, y + 13 + vy, 3, 3, vy % 6 === 0 ? PALETTE.mossBright : PALETTE.mossMid);
      px(ctx, vx + sway, y + 15 + vy, 2, 1, PALETTE.mossDark);
    }
  }
}

/**
 * Drawable item for Y-depth sorting so agents walk cleanly behind & in front of desks/plants/glass.
 */
export interface PixelDrawable {
  sortY: number;
  draw: (ctx: CanvasRenderingContext2D, timeSec: number) => void;
}

export function drawDualMonitorDesk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  monitorsTop: boolean,
  monitorsBottom: boolean,
  timeSec: number,
  seatCols?: number[]
) {
  // Shadow
  px(ctx, x + 2, y + h, w - 2, 3, PALETTE.shadow);
  // Legs
  px(ctx, x + 2, y + h - 3, 3, 5, PALETTE.slateDark);
  px(ctx, x + w - 5, y + h - 3, 3, 5, PALETTE.slateDark);
  // Oak desk surface
  box(ctx, x, y, w, h, PALETTE.oakMid, PALETTE.outline);
  px(ctx, x + 1, y + 1, w - 2, 2, PALETTE.oakLight);
  px(ctx, x + 1, y + h - 3, w - 2, 2, PALETTE.oakDark);
  // Center divider groove between back-to-back rows
  px(ctx, x + 1, y + Math.floor(h / 2), w - 2, 1, PALETTE.oakDeep);

  const xs = seatCols
    ? seatCols.map((c) => c * TILE_SIZE - 4)
    : Array.from({ length: Math.floor(w / 32) }, (_, i) => x + i * 32 + 4);

  xs.forEach((sx, i) => {
    const blink = Math.sin(timeSec * 3.5 + i * 1.9 + x * 0.1) > 0;
    if (monitorsTop) {
      drawMiniMonitor(ctx, sx, y + 3, blink);
      drawMiniMonitor(ctx, sx + 12, y + 3, !blink);
      px(ctx, sx + 6, y + 1, 10, 2, PALETTE.slateMid);
    }
    if (monitorsBottom) {
      drawMiniMonitor(ctx, sx, y + h - 11, !blink);
      drawMiniMonitor(ctx, sx + 12, y + h - 11, blink);
      px(ctx, sx + 6, y + h - 4, 10, 2, PALETTE.slateMid);
    }
  });
}

function drawMiniMonitor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bright: boolean
) {
  box(ctx, x, y, 11, 8, PALETTE.monitorDark, PALETTE.outline);
  px(ctx, x + 2, y + 2, 6, 1, bright ? PALETTE.monitorGlow : '#3889A8');
  px(ctx, x + 2, y + 4, 4, 1, '#7CE39E');
  px(ctx, x + 7, y + 4, 2, 1, '#F5B841');
  px(ctx, x + 4, y + 8, 3, 2, PALETTE.slateDark);
}

export function drawOfficeChair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
) {
  px(ctx, x + 1, y + 8, 8, 2, PALETTE.shadow);
  box(ctx, x, y, 10, 9, color, PALETTE.outline);
  px(ctx, x + 2, y + 1, 6, 2, 'rgba(255,255,255,0.28)');
  px(ctx, x + 4, y + 9, 2, 2, PALETTE.slateDark);
}

export function drawPlanterBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  px(ctx, x + 1, y + h, w - 1, 2, PALETTE.shadow);
  box(ctx, x, y + 4, w, h - 4, PALETTE.oakDark, PALETTE.outline);
  px(ctx, x + 1, y + 5, w - 2, 2, PALETTE.oakLight);
  // Lush green pixel foliage bursting over top
  const count = Math.max(2, Math.floor(w / 10));
  for (let i = 0; i < count; i++) {
    const lx = x + 2 + i * 10;
    const ly = y - 2 + (i % 2) * 2;
    box(ctx, lx, ly, 10, 9, PALETTE.mossMid, PALETTE.outline);
    px(ctx, lx + 2, ly + 1, 5, 3, PALETTE.mossBright);
    px(ctx, lx + 6, ly + 5, 2, 2, PALETTE.mossDark);
  }
}

export function drawPottedPlant(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tall = false
) {
  px(ctx, x + 2, y + 15, 10, 3, PALETTE.shadow);
  box(ctx, x + 3, y + 9, 8, 7, '#B06A42', PALETTE.outline);
  px(ctx, x + 2, y + 8, 10, 3, '#C98356');
  px(ctx, x + 2, y + 8, 10, 1, PALETTE.outline);
  const topY = tall ? y - 6 : y - 2;
  box(ctx, x + 1, topY + 2, 12, tall ? 11 : 8, PALETTE.mossMid, PALETTE.outline);
  px(ctx, x + 3, topY + 3, 5, 4, PALETTE.mossBright);
  px(ctx, x + 7, topY + 6, 4, 3, PALETTE.mossDark);
  if (tall) {
    box(ctx, x + 4, topY - 2, 6, 6, PALETTE.mossBright, PALETTE.outline);
  }
}

export function drawBeanbag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  highlight: string
) {
  px(ctx, x + 1, y + 12, 14, 3, PALETTE.shadow);
  box(ctx, x, y + 2, 16, 11, color, PALETTE.outline);
  px(ctx, x + 2, y + 1, 12, 2, PALETTE.outline);
  px(ctx, x + 2, y + 2, 12, 9, color);
  px(ctx, x + 3, y + 3, 6, 3, highlight);
}

export function drawSofa(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  light: string
) {
  px(ctx, x + 2, y + h, w - 2, 3, PALETTE.shadow);
  box(ctx, x, y, w, h, color, PALETTE.outline);
  px(ctx, x + 2, y + 2, w - 4, 4, light);
  if (w > h) {
    px(ctx, x + Math.floor(w / 2), y + 4, 1, h - 6, PALETTE.outlineSoft);
  } else {
    px(ctx, x + 3, y + Math.floor(h / 2), w - 6, 1, PALETTE.outlineSoft);
  }
}

export function drawOfficeDog(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  timeSec: number
) {
  const breath = Math.sin(timeSec * 2.2) > 0.3 ? 1 : 0;
  px(ctx, x + 1, y + 10, 14, 3, PALETTE.shadow);
  box(ctx, x, y + 3 - breath, 14, 8 + breath, '#E0A458', PALETTE.outline);
  px(ctx, x + 2, y + 4 - breath, 8, 3, '#F2C57C');
  box(ctx, x - 2, y + 4, 7, 6, '#E0A458', PALETTE.outline);
  px(ctx, x + 2, y + 6, 2, 3, '#B57B36');
  px(ctx, x - 1, y + 7, 1, 1, PALETTE.outline);
  px(ctx, x + 1, y + 6, 1, 1, PALETTE.outline);
  px(ctx, x + 13, y + 4, 2, 3, '#F2C57C');
}

export function drawPhoneBooth(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number
) {
  // Shadow
  px(ctx, x + 2, y + 30, 20, 3, PALETTE.shadow);
  // Roof cap + acoustic slate sides
  box(ctx, x, y, 22, 30, '#D4ECEF', PALETTE.outline);
  px(ctx, x + 1, y + 1, 20, 4, PALETTE.slateMid);
  px(ctx, x + 2, y + 2, 18, 2, PALETTE.slateLight);
  // Interior acoustic felt + oak shelf
  px(ctx, x + 3, y + 5, 16, 23, '#CBE8EC');
  px(ctx, x + 4, y + 14, 14, 4, PALETTE.oakMid);
  px(ctx, x + 4, y + 14, 14, 1, PALETTE.outline);
  // Crisp cyan glass diagonal reflection + edge glow
  px(ctx, x + 4, y + 6, 4, 21, 'rgba(255,255,255,0.52)');
  px(ctx, x + 9, y + 6, 1, 21, 'rgba(255,255,255,0.38)');
  px(ctx, x + 2, y + 5, 18, 1, PALETTE.glassCyan);
  // Silver door handle
  px(ctx, x + 17, y + 16, 2, 5, PALETTE.slateDark);
}

/**
 * Draws the Espresso / Lunch Counter + Espresso Machine + Vending Machine + Water Cooler
 */
export function drawEspressoStation(ctx: CanvasRenderingContext2D, timeSec: number) {
  const bx = 23 * TILE_SIZE;
  const by = 4 * TILE_SIZE;

  // Back counter cabinetry (cols 23..28, row 4..5)
  box(ctx, bx, by + 2, 6 * TILE_SIZE - 8, 22, PALETTE.oakMid, PALETTE.outline);
  px(ctx, bx + 1, by + 3, 6 * TILE_SIZE - 10, 4, PALETTE.oakLight);

  // Stainless Espresso Machine
  box(ctx, bx + 6, by - 5, 18, 16, '#C6CFD6', PALETTE.outline);
  px(ctx, bx + 8, by - 3, 14, 5, '#E9EFF2');
  px(ctx, bx + 10, by + 4, 10, 5, PALETTE.slateDark);
  // Steam puff animation
  if (Math.sin(timeSec * 4) > 0) {
    px(ctx, bx + 13, by - 8, 2, 2, 'rgba(255,255,255,0.75)');
    px(ctx, bx + 15, by - 10, 2, 2, 'rgba(255,255,255,0.45)');
  }

  // Coffee Grinder
  box(ctx, bx + 28, by - 3, 10, 14, PALETTE.slateMid, PALETTE.outline);
  px(ctx, bx + 30, by - 1, 6, 4, '#6A4730');

  // Blue Vending Machine (top-right corner)
  const vx = 27 * TILE_SIZE - 6;
  const vy = by - 12;
  box(ctx, vx, vy, 22, 34, '#36658A', PALETTE.outline);
  box(ctx, vx + 3, vy + 3, 12, 20, '#1D3347', PALETTE.outline);
  // Colorful snacks inside vending machine
  const snackColors = ['#F5B841', '#E86A58', '#5AB06B', '#72E4E8'];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      px(ctx, vx + 4 + c * 3, vy + 5 + r * 4, 2, 3, snackColors[(r + c) % 4]);
    }
  }
  px(ctx, vx + 16, vy + 8, 3, 6, PALETTE.glassCyan);

  // Front L-shaped Espresso Bar Counter (cols 23..28, row 7)
  const fx = 23 * TILE_SIZE;
  const fy = 7 * TILE_SIZE;
  px(ctx, fx + 2, fy + 18, 6 * TILE_SIZE - 10, 3, PALETTE.shadow);
  box(ctx, fx, fy, 6 * TILE_SIZE - 8, 17, PALETTE.oakDark, PALETTE.outline);
  px(ctx, fx + 1, fy + 1, 6 * TILE_SIZE - 10, 7, PALETTE.oakLight);
  px(ctx, fx + 1, fy + 8, 6 * TILE_SIZE - 10, 1, PALETTE.oakDeep);

  // Tiny coffee mugs on bar
  px(ctx, fx + 12, fy + 3, 4, 4, '#FFFFFF');
  px(ctx, fx + 13, fy + 3, 2, 1, '#6B4423');
  px(ctx, fx + 44, fy + 4, 4, 4, '#FFFFFF');
  px(ctx, fx + 45, fy + 4, 2, 1, '#6B4423');

  // Bar stools along front
  for (let i = 0; i < 4; i++) {
    const sx = fx + 10 + i * 20;
    box(ctx, sx, fy + 18, 9, 7, PALETTE.oakMid, PALETTE.outline);
    px(ctx, sx + 2, fy + 19, 5, 2, PALETTE.oakLight);
  }
}

/**
 * Draws the Moss-Wall Boardroom round table & chairs + glass partition frame.
 * Call drawBoardroomFrontGlass AFTER characters so people inside look authentically behind glass!
 */
export function drawBoardroomBackAndTable(ctx: CanvasRenderingContext2D) {
  const x = 9 * TILE_SIZE;
  const y = 4 * TILE_SIZE;
  const w = 9 * TILE_SIZE;
  const h = 6 * TILE_SIZE;

  // Side glass posts (left & right)
  px(ctx, x, y, 4, h, PALETTE.slateMid);
  px(ctx, x, y, 1, h, PALETTE.outline);
  px(ctx, x + w - 4, y, 4, h, PALETTE.slateMid);
  px(ctx, x + w - 1, y, 1, h, PALETTE.outline);

  // Round/Oval Oak Conference Table in center
  const tx = 11 * TILE_SIZE + 10;
  const ty = 6 * TILE_SIZE - 2;
  const tw = 3 * TILE_SIZE + 12;
  const th = 2 * TILE_SIZE + 4;
  px(ctx, tx + 3, ty + th, tw - 6, 3, PALETTE.shadow);
  box(ctx, tx + 3, ty, tw - 6, th, PALETTE.oakMid, PALETTE.outline);
  box(ctx, tx, ty + 4, tw, th - 8, PALETTE.oakMid, PALETTE.outline);
  px(ctx, tx + 4, ty + 2, tw - 8, th - 6, PALETTE.oakLight);
  // Center speakerphone & notebooks
  box(ctx, tx + Math.floor(tw / 2) - 4, ty + Math.floor(th / 2) - 3, 8, 6, PALETTE.slateMid, PALETTE.outline);
  px(ctx, tx + 10, ty + 7, 7, 5, '#FFFFFF');
  px(ctx, tx + tw - 17, ty + th - 12, 7, 5, '#FFFFFF');

  // Colorful conference chairs matching reference image
  drawOfficeChair(ctx, 13 * TILE_SIZE + 3, 5 * TILE_SIZE - 2, PALETTE.chairGold);
  drawOfficeChair(ctx, 11 * TILE_SIZE - 2, 6 * TILE_SIZE + 4, PALETTE.chairGreen);
  drawOfficeChair(ctx, 15 * TILE_SIZE + 8, 6 * TILE_SIZE + 4, PALETTE.chairBlue);
  drawOfficeChair(ctx, 12 * TILE_SIZE + 2, 8 * TILE_SIZE, PALETTE.chairRed);
  drawOfficeChair(ctx, 14 * TILE_SIZE + 4, 8 * TILE_SIZE, PALETTE.chairBlue);
}

export function drawBoardroomFrontGlass(ctx: CanvasRenderingContext2D) {
  const x = 9 * TILE_SIZE;
  const y = 9 * TILE_SIZE - 20;
  const h = 26;
  // Left front glass panel (cols 9..13)
  drawGlassWallSegment(ctx, x, y, 4 * TILE_SIZE, h);
  // Right front glass panel (cols 15..18)
  drawGlassWallSegment(ctx, 15 * TILE_SIZE, y, 3 * TILE_SIZE, h);
  // Doorway header transom bar (cols 13..15)
  px(ctx, 13 * TILE_SIZE, y, 2 * TILE_SIZE, 3, PALETTE.slateMid);
  px(ctx, 13 * TILE_SIZE, y, 2 * TILE_SIZE, 1, PALETTE.outline);
}

export function drawMeetingPodBackAndTable(ctx: CanvasRenderingContext2D) {
  const x = 1 * TILE_SIZE;
  const y = 12 * TILE_SIZE;
  const w = 5 * TILE_SIZE;

  // Back top glass edge
  px(ctx, x, y, w, 3, PALETTE.slateMid);
  px(ctx, x, y, w, 1, PALETTE.outline);

  // Round table inside pod
  const tx = 2 * TILE_SIZE + 10;
  const ty = 14 * TILE_SIZE + 2;
  px(ctx, tx + 2, ty + 20, 24, 3, PALETTE.shadow);
  box(ctx, tx, ty, 28, 20, PALETTE.oakMid, PALETTE.outline);
  px(ctx, tx + 2, ty + 2, 24, 14, PALETTE.oakLight);

  drawOfficeChair(ctx, 2 * TILE_SIZE, 14 * TILE_SIZE + 5, PALETTE.chairRed);
  drawOfficeChair(ctx, 4 * TILE_SIZE + 4, 14 * TILE_SIZE + 5, PALETTE.chairBlue);
  drawOfficeChair(ctx, 3 * TILE_SIZE + 3, 16 * TILE_SIZE - 1, PALETTE.chairGreen);
}

export function drawMeetingPodFrontGlass(ctx: CanvasRenderingContext2D) {
  const x = 1 * TILE_SIZE;
  const y = 17 * TILE_SIZE - 18;
  drawGlassWallSegment(ctx, x, y, 5 * TILE_SIZE, 24);
  // Right vertical glass edge with doorway gap at row 15
  px(ctx, 6 * TILE_SIZE - 3, 12 * TILE_SIZE, 3, 3 * TILE_SIZE, PALETTE.slateMid);
  px(ctx, 6 * TILE_SIZE - 3, 16 * TILE_SIZE, 3, 2 * TILE_SIZE - 10, PALETTE.slateMid);
}

function drawGlassWallSegment(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.fillStyle = PALETTE.glassFill;
  ctx.fillRect(x, y, w, h);

  // Crisp cyan glass diagonal specular streaks
  ctx.fillStyle = PALETTE.glassHighlight;
  for (let gx = x + 6; gx < x + w - 8; gx += 20) {
    ctx.fillRect(gx, y + 3, 4, h - 6);
    ctx.fillRect(gx + 5, y + 3, 1, h - 6);
  }

  // Top & bottom aluminum/slate rail + cyan glow edge
  px(ctx, x, y, w, 2, PALETTE.slateMid);
  px(ctx, x, y, w, 1, PALETTE.outline);
  px(ctx, x, y + 2, w, 1, PALETTE.glassEdge);
  px(ctx, x, y + h - 3, w, 3, PALETTE.slateMid);
  px(ctx, x, y + h - 1, w, 1, PALETTE.outline);
  px(ctx, x, y, 2, h, PALETTE.slateMid);
  px(ctx, x + w - 2, y, 2, h, PALETTE.slateMid);
}

/**
 * Draws a dropped DoorDash brown paper lunch bag on the counter/floor
 */
export function drawDoorDashBag(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y + 8, 8, 2, PALETTE.shadow);
  box(ctx, x, y, 8, 9, '#C99765', PALETTE.outline);
  px(ctx, x + 1, y + 1, 6, 2, '#E0B584');
  // Red DoorDash seal sticker
  px(ctx, x + 3, y + 4, 2, 2, PALETTE.doordashRed);
}

/**
 * Draws a unique 16-bit chibi RPG character sprite for an employee.
 * Coordinates (cx, footY) represent the character's ground foot center.
 */
export function drawPixelCharacter(
  ctx: CanvasRenderingContext2D,
  emp: Employee,
  cx: number,
  footY: number,
  opts: {
    facing: 'up' | 'down' | 'left' | 'right';
    isMoving: boolean;
    isSitting: boolean;
    isSelected: boolean;
    isHovered: boolean;
    xrayMode: boolean;
    carryingBox?: boolean;
    timeSec: number;
  }
) {
  const idNum = parseInt(emp.id.slice(1), 10) || 1;
  const skin = SKIN_TONES[idNum % SKIN_TONES.length];
  const hair = HAIR_COLORS[(idNum * 3) % HAIR_COLORS.length];
  const deptColors = DEPT_SHIRT_COLORS[emp.department] || DEPT_SHIRT_COLORS.Engineering;
  const shirt = deptColors[idNum % deptColors.length];
  const pants = idNum % 2 === 0 ? '#2D3748' : '#3E4C5E';

  const walkFrame = opts.isMoving ? Math.floor(opts.timeSec * 8) % 2 : 0;
  const typingBob = opts.isSitting ? Math.floor(opts.timeSec * 6 + idNum) % 2 : 0;
  const yOff = opts.isSitting ? 2 : walkFrame === 1 ? -1 : 0;

  const x = Math.round(cx - 6);
  const y = Math.round(footY - 18 + yOff);

  const isGone = emp.status === 'fired' || emp.status === 'quit';

  // Selection / Hover pixel cursor ring under feet
  if (opts.isSelected || opts.isHovered) {
    ctx.fillStyle = opts.isSelected ? '#38BDF8' : 'rgba(255,255,255,0.65)';
    ctx.fillRect(Math.round(cx - 8), Math.round(footY - 2), 16, 4);
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(Math.round(cx - 7), Math.round(footY - 1), 14, 2);
  }

  // X-Ray Optics Aura (sleek pink pixel floor ring + animated sparkle for loud Slack Politicians)
  if (opts.xrayMode && !isGone && emp.visibility - emp.output >= 22) {
    const pulse = Math.sin(opts.timeSec * 4 + idNum) > 0 ? 1 : 0;
    px(ctx, cx - 7, footY - 2, 14, 4, 'rgba(244, 114, 182, 0.55)');
    px(ctx, cx - 6, footY - 1, 12, 2, 'rgba(244, 114, 182, 0.85)');
    if (pulse) {
      px(ctx, x - 2, y + 1, 2, 2, PALETTE.opticsPink);
      px(ctx, x + 12, y + 3, 2, 2, PALETTE.opticsPink);
    }
  }

  // Ground shadow
  px(ctx, cx - 5, footY - 2, 10, 3, PALETTE.shadowStrong);

  ctx.save();
  if (isGone && !opts.isMoving) {
    ctx.globalAlpha = 0.45;
  }

  // Legs / Shoes
  if (opts.isSitting) {
    px(ctx, x + 3, y + 14, 3, 3, pants);
    px(ctx, x + 7, y + 14, 3, 3, pants);
  } else {
    const leftLegY = walkFrame === 1 ? y + 13 : y + 14;
    const rightLegY = walkFrame === 1 ? y + 15 : y + 14;
    box(ctx, x + 2, leftLegY, 4, 4, pants, PALETTE.outline);
    box(ctx, x + 6, rightLegY, 4, 4, pants, PALETTE.outline);
  }

  // Torso / Shirt
  box(ctx, x + 2, y + 8, 8, 7, shirt, PALETTE.outline);
  if (opts.facing !== 'up') {
    px(ctx, x + 5, y + 9, 2, 2, '#F1F5F9');
  }

  // Arms (typing bob when sitting, swing when walking)
  const armY = y + 9 + (opts.isSitting ? typingBob : 0);
  px(ctx, x + 1, armY, 2, 4, PALETTE.outline);
  px(ctx, x + 1, armY + 1, 1, 2, skin);
  px(ctx, x + 9, armY, 2, 4, PALETTE.outline);
  px(ctx, x + 10, armY + 1, 1, 2, skin);

  // Rounded 16-bit Chibi Head (clipped corners for organic Pokémon-style RPG silhouette)
  px(ctx, x + 2, y, 8, 9, PALETTE.outline);
  px(ctx, x + 1, y + 1, 10, 7, PALETTE.outline);
  px(ctx, x + 2, y + 1, 8, 7, skin);

  // Hair cap & bangs
  px(ctx, x + 2, y + 1, 8, 2, hair);
  if (opts.facing === 'up') {
    px(ctx, x + 2, y + 2, 8, 6, hair);
  } else {
    px(ctx, x + 2, y + 2, 2, 2, hair);
    px(ctx, x + 8, y + 2, 2, 2, hair);
    if (idNum % 2 === 1) {
      px(ctx, x + 1, y + 4, 2, 4, hair);
      px(ctx, x + 9, y + 4, 2, 4, hair);
    }
    const eyeShift = opts.facing === 'left' ? -1 : opts.facing === 'right' ? 1 : 0;
    px(ctx, x + 3 + eyeShift, y + 4, 2, 2, PALETTE.outline);
    px(ctx, x + 7 + eyeShift, y + 4, 2, 2, PALETTE.outline);
    px(ctx, x + 3 + eyeShift, y + 4, 1, 1, '#FFFFFF');
    px(ctx, x + 7 + eyeShift, y + 4, 1, 1, '#FFFFFF');
  }

  // Cardboard severance box when fired and walking out
  if (opts.carryingBox) {
    box(ctx, x + 1, y + 8, 10, 7, '#C99765', PALETTE.outline);
    px(ctx, x + 2, y + 9, 8, 2, '#E0B584');
    px(ctx, x + 4, y + 6, 3, 2, '#72E4E8');
  }

  ctx.restore();

  // Subtle pixel Morale/Output pip bar below feet in X-Ray mode
  if (opts.xrayMode && !isGone) {
    const morCol =
      emp.morale >= 68
        ? PALETTE.moraleGood
        : emp.morale >= 48
        ? PALETTE.moraleWarn
        : PALETTE.moraleBad;
    px(ctx, cx - 6, footY + 1, 12, 3, PALETTE.outline);
    px(ctx, cx - 5, footY + 2, Math.max(1, Math.round((emp.output / 100) * 10)), 1, morCol);
  }

  // Crisp Nameplate (first name) when selected or hovered
  if (opts.isSelected || opts.isHovered) {
    const first = emp.name.split(' ')[0];
    ctx.font = 'bold 7px monospace';
    const tw = Math.ceil(ctx.measureText(first).width) + 6;
    const bx = Math.round(cx - tw / 2);
    const by = Math.round(footY + 4);
    box(ctx, bx, by, tw, 10, '#121824', PALETTE.outline);
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(first, Math.round(cx), by + 5.5);
  }

  // Floating pixel Status Badge (PROMOTED / FIRED / QUIT)
  if (emp.status !== 'active') {
    const badge = emp.status.toUpperCase();
    const bg =
      emp.status === 'promoted'
        ? '#059669'
        : emp.status === 'quit'
        ? '#D97706'
        : '#E11D48';
    const floatY = Math.round(Math.sin(opts.timeSec * 4 + idNum) * 1.5);
    ctx.font = 'bold 6.5px monospace';
    const bw = Math.ceil(ctx.measureText(badge).width) + 6;
    const bx = Math.round(cx - bw / 2);
    const by = y - 13 + floatY;
    box(ctx, bx, by, bw, 10, bg, PALETTE.outline);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, Math.round(cx), by + 5.5);

    if (emp.status === 'promoted' && Math.floor(opts.timeSec * 6) % 2 === 0) {
      px(ctx, bx - 2, by - 1, 2, 2, '#FDE047');
      px(ctx, bx + bw, by + 1, 2, 2, '#FDE047');
    }
  }
}

/**
 * Draws the red-capped DoorDash courier sprite carrying two red insulated delivery bags.
 */
export function drawDoorDashCourier(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  carryingBags: boolean,
  timeSec: number
) {
  const walk = Math.floor(timeSec * 8) % 2;
  const x = Math.round(cx - 6);
  const y = Math.round(footY - 18 + (walk ? -1 : 0));

  px(ctx, cx - 6, footY - 2, 12, 3, PALETTE.shadowStrong);

  box(ctx, x + 2, y + 14 - walk, 4, 4, '#2A3342', PALETTE.outline);
  box(ctx, x + 6, y + 14 + walk, 4, 4, '#2A3342', PALETTE.outline);

  box(ctx, x + 2, y + 8, 8, 7, PALETTE.doordashRed, PALETTE.outline);
  px(ctx, x + 5, y + 9, 2, 5, '#2A3342');

  px(ctx, x + 2, y + 1, 8, 8, PALETTE.outline);
  px(ctx, x + 1, y + 2, 10, 6, PALETTE.outline);
  px(ctx, x + 2, y + 2, 8, 6, '#E8B490');
  // Iconic Red Cap + Visor
  box(ctx, x + 1, y - 1, 10, 4, PALETTE.doordashRed, PALETTE.outline);
  px(ctx, x + 2, y + 2, 10, 2, PALETTE.doordashDark);
  px(ctx, x + 3, y + 5, 2, 2, PALETTE.outline);
  px(ctx, x + 7, y + 5, 2, 2, PALETTE.outline);

  if (carryingBags) {
    box(ctx, x - 5, y + 9, 7, 8, PALETTE.doordashRed, PALETTE.outline);
    px(ctx, x - 3, y + 12, 3, 2, '#FFFFFF');
    box(ctx, x + 10, y + 9, 7, 8, PALETTE.doordashRed, PALETTE.outline);
    px(ctx, x + 12, y + 12, 3, 2, '#FFFFFF');
  }
}

/**
 * Draws a crisp 16-bit pixel speech/emote bubble matching the reference sprite sheet.
 */
export function drawEmoteBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  emote: EmoteType,
  timeSec: number
) {
  const bob = Math.round(Math.sin(timeSec * 5) * 1);
  const w = 16;
  const h = 13;
  const bx = Math.round(cx - w / 2);
  const by = Math.round(topY - h - 4 + bob);

  px(ctx, bx + 1, by, w - 2, h, PALETTE.outline);
  px(ctx, bx, by + 1, w, h - 2, PALETTE.outline);
  px(ctx, bx + 1, by + 1, w - 2, h - 2, '#FFFFFF');
  px(ctx, cx - 2, by + h - 1, 4, 2, '#FFFFFF');
  px(ctx, cx - 2, by + h, 1, 2, PALETTE.outline);
  px(ctx, cx + 1, by + h, 1, 2, PALETTE.outline);
  px(ctx, cx - 1, by + h + 1, 2, 1, PALETTE.outline);

  const ix = bx + 4;
  const iy = by + 3;
  switch (emote) {
    case '!':
      px(ctx, ix + 3, iy, 2, 5, '#DC2626');
      px(ctx, ix + 3, iy + 6, 2, 2, '#DC2626');
      break;
    case '?':
      px(ctx, ix + 2, iy, 4, 1, '#DC2626');
      px(ctx, ix + 5, iy + 1, 2, 2, '#DC2626');
      px(ctx, ix + 3, iy + 3, 2, 2, '#DC2626');
      px(ctx, ix + 3, iy + 6, 2, 2, '#DC2626');
      break;
    case '$$':
      px(ctx, ix + 1, iy + 1, 6, 6, '#F59E0B');
      px(ctx, ix + 2, iy + 2, 4, 4, '#FDE047');
      px(ctx, ix + 3, iy, 2, 8, '#B45309');
      break;
    case 'coffee':
      px(ctx, ix + 1, iy + 3, 5, 5, '#78350F');
      px(ctx, ix + 2, iy + 4, 3, 3, '#D97706');
      px(ctx, ix + 6, iy + 4, 2, 3, '#78350F');
      px(ctx, ix + 2, iy + 1, 1, 2, '#94A3B8');
      px(ctx, ix + 4, iy, 1, 2, '#94A3B8');
      break;
    case 'bug':
      px(ctx, ix + 2, iy + 2, 4, 5, '#DC2626');
      px(ctx, ix + 3, iy + 1, 2, 1, PALETTE.outline);
      px(ctx, ix + 1, iy + 3, 1, 1, PALETTE.outline);
      px(ctx, ix + 6, iy + 3, 1, 1, PALETTE.outline);
      px(ctx, ix + 1, iy + 5, 1, 1, PALETTE.outline);
      px(ctx, ix + 6, iy + 5, 1, 1, PALETTE.outline);
      break;
    case 'lightbulb':
      px(ctx, ix + 2, iy, 4, 5, '#FACC15');
      px(ctx, ix + 3, iy + 1, 2, 2, '#FEF9C3');
      px(ctx, ix + 3, iy + 5, 2, 2, '#64748B');
      break;
    case 'phone':
      px(ctx, ix + 1, iy + 1, 3, 3, '#0284C7');
      px(ctx, ix + 3, iy + 3, 3, 3, '#0284C7');
      px(ctx, ix + 5, iy + 5, 2, 2, '#0284C7');
      break;
    case 'check':
      px(ctx, ix + 1, iy + 4, 2, 2, '#10B981');
      px(ctx, ix + 3, iy + 5, 2, 2, '#10B981');
      px(ctx, ix + 5, iy + 3, 2, 2, '#10B981');
      px(ctx, ix + 6, iy + 1, 2, 2, '#10B981');
      break;
    case 'food':
      px(ctx, ix + 1, iy + 1, 6, 6, '#C99765');
      px(ctx, ix + 3, iy + 3, 2, 2, PALETTE.doordashRed);
      break;
  }
}

/**
 * Builds the static list of Y-sorted office furniture drawables.
 */
export function buildFurnitureDrawables(
  hasDroppedFoodBags: boolean
): PixelDrawable[] {
  const items: PixelDrawable[] = [];

  // 1. Eng North dual-monitor desk bank (cols 3..7, rows 6..7 -> aligned to seats 3, 5, 7)
  items.push({
    sortY: 7 * TILE_SIZE + 14,
    draw: (ctx, t) =>
      drawDualMonitorDesk(
        ctx,
        3 * TILE_SIZE - 6,
        6 * TILE_SIZE - 2,
        5 * TILE_SIZE + 14,
        2 * TILE_SIZE + 2,
        true,
        true,
        t,
        [3, 5, 7]
      ),
  });
  for (const cx of [3, 5, 7]) {
    items.push({
      sortY: 5 * TILE_SIZE + 8,
      draw: (ctx) => drawOfficeChair(ctx, cx * TILE_SIZE + 3, 5 * TILE_SIZE - 1, PALETTE.slateMid),
    });
    items.push({
      sortY: 8 * TILE_SIZE + 12,
      draw: (ctx) => drawOfficeChair(ctx, cx * TILE_SIZE + 3, 8 * TILE_SIZE + 4, PALETTE.slateMid),
    });
  }

  // 2. Moss-Wall Boardroom back & round table
  items.push({
    sortY: 7 * TILE_SIZE + 6,
    draw: (ctx) => drawBoardroomBackAndTable(ctx),
  });
  items.push({
    sortY: 9 * TILE_SIZE + 10,
    draw: (ctx) => drawBoardroomFrontGlass(ctx),
  });

  // 3. Product Collab / Lunch Table (cols 19..21, rows 6..7)
  items.push({
    sortY: 7 * TILE_SIZE + 12,
    draw: (ctx) => {
      const tx = 19 * TILE_SIZE - 2;
      const ty = 6 * TILE_SIZE;
      px(ctx, tx + 2, ty + 28, 3 * TILE_SIZE + 2, 3, PALETTE.shadow);
      box(ctx, tx, ty, 3 * TILE_SIZE + 4, 28, PALETTE.oakMid, PALETTE.outline);
      px(ctx, tx + 1, ty + 1, 3 * TILE_SIZE + 2, 4, PALETTE.oakLight);
      px(ctx, tx + 8, ty + 7, 10, 6, '#FFFFFF');
      px(ctx, tx + 32, ty + 14, 5, 5, '#FFFFFF');
    },
  });

  // 4. Espresso / Lunch Counter & Vending Machine (top-right)
  items.push({
    sortY: 8 * TILE_SIZE + 2,
    draw: (ctx, t) => drawEspressoStation(ctx, t),
  });

  if (hasDroppedFoodBags) {
    items.push({
      sortY: 8 * TILE_SIZE + 4,
      draw: (ctx) => {
        drawDoorDashBag(ctx, 24 * TILE_SIZE + 4, 7 * TILE_SIZE - 2);
        drawDoorDashBag(ctx, 25 * TILE_SIZE, 7 * TILE_SIZE - 1);
      },
    });
  }

  // 5. Glass Meeting Pod (Mid-Left cols 1..5, rows 12..17)
  items.push({
    sortY: 15 * TILE_SIZE + 6,
    draw: (ctx) => drawMeetingPodBackAndTable(ctx),
  });
  items.push({
    sortY: 17 * TILE_SIZE + 8,
    draw: (ctx) => drawMeetingPodFrontGlass(ctx),
  });

  // 6. Planter dividers above Eng South (cols 6..12, row 14)
  items.push({
    sortY: 14 * TILE_SIZE + 14,
    draw: (ctx) => {
      drawPlanterBox(ctx, 6 * TILE_SIZE + 2, 14 * TILE_SIZE - 2, 52, 16);
      drawPlanterBox(ctx, 9 * TILE_SIZE + 10, 14 * TILE_SIZE - 2, 52, 16);
    },
  });

  // 7. Eng South dual-monitor desk bank (cols 7..11, rows 17..18 -> aligned to seats 7, 9, 11)
  items.push({
    sortY: 18 * TILE_SIZE + 14,
    draw: (ctx, t) =>
      drawDualMonitorDesk(
        ctx,
        7 * TILE_SIZE - 6,
        17 * TILE_SIZE - 2,
        5 * TILE_SIZE + 14,
        2 * TILE_SIZE + 2,
        true,
        true,
        t,
        [7, 9, 11]
      ),
  });
  for (const cx of [7, 9, 11]) {
    items.push({
      sortY: 16 * TILE_SIZE + 8,
      draw: (ctx) => drawOfficeChair(ctx, cx * TILE_SIZE + 3, 16 * TILE_SIZE - 1, PALETTE.slateMid),
    });
    items.push({
      sortY: 19 * TILE_SIZE + 12,
      draw: (ctx) => drawOfficeChair(ctx, cx * TILE_SIZE + 3, 19 * TILE_SIZE + 4, PALETTE.slateMid),
    });
  }

  // 8. Sales Floor dual-monitor desks (cols 18..24, rows 13..14 -> aligned to seats 18, 20, 22, 24)
  items.push({
    sortY: 14 * TILE_SIZE + 14,
    draw: (ctx, t) =>
      drawDualMonitorDesk(
        ctx,
        18 * TILE_SIZE - 6,
        13 * TILE_SIZE - 2,
        7 * TILE_SIZE + 10,
        2 * TILE_SIZE + 2,
        true,
        true,
        t,
        [18, 20, 22, 24]
      ),
  });
  for (const cx of [18, 20, 22, 24]) {
    items.push({
      sortY: 12 * TILE_SIZE + 8,
      draw: (ctx) => drawOfficeChair(ctx, cx * TILE_SIZE + 3, 12 * TILE_SIZE - 1, PALETTE.slateMid),
    });
  }
  for (const cx of [18, 20, 22]) {
    items.push({
      sortY: 15 * TILE_SIZE + 12,
      draw: (ctx) => drawOfficeChair(ctx, cx * TILE_SIZE + 3, 15 * TILE_SIZE + 4, PALETTE.slateMid),
    });
  }

  // 9. Acoustic Glass Phone Booths (cols 26..28, rows 11..13)
  items.push({
    sortY: 13 * TILE_SIZE + 2,
    draw: (ctx) => {
      drawPhoneBooth(ctx, 25 * TILE_SIZE + 12, 11 * TILE_SIZE - 2);
      drawPhoneBooth(ctx, 27 * TILE_SIZE + 8, 11 * TILE_SIZE - 2);
    },
  });

  // 10. Lounge Planter Divider (col 18, rows 17..21)
  items.push({
    sortY: 18 * TILE_SIZE + 8,
    draw: (ctx) => drawPlanterBox(ctx, 18 * TILE_SIZE - 2, 17 * TILE_SIZE, 16, 26),
  });
  items.push({
    sortY: 21 * TILE_SIZE + 8,
    draw: (ctx) => drawPlanterBox(ctx, 18 * TILE_SIZE - 2, 19 * TILE_SIZE + 12, 16, 26),
  });

  // 11. Beanbag & Sofa Lounge (cols 19..28, rows 17..22)
  // Sleeping Golden Office Dog
  items.push({
    sortY: 17 * TILE_SIZE + 6,
    draw: (ctx, t) => drawOfficeDog(ctx, 25 * TILE_SIZE + 8, 16 * TILE_SIZE + 10, t),
  });

  // Charcoal Sofa (left side of lounge)
  items.push({
    sortY: 20 * TILE_SIZE + 12,
    draw: (ctx) => drawSofa(ctx, 19 * TILE_SIZE + 6, 18 * TILE_SIZE + 10, 14, 34, PALETTE.slateMid, PALETTE.slateLight),
  });
  // Coffee table in sofa nook
  items.push({
    sortY: 20 * TILE_SIZE + 4,
    draw: (ctx) => {
      box(ctx, 21 * TILE_SIZE + 2, 19 * TILE_SIZE + 6, 16, 18, PALETTE.oakMid, PALETTE.outline);
      px(ctx, 21 * TILE_SIZE + 4, 19 * TILE_SIZE + 8, 12, 12, PALETTE.oakLight);
      px(ctx, 21 * TILE_SIZE + 8, 19 * TILE_SIZE + 12, 4, 4, '#FFFFFF');
    },
  });

  // Coral Sofa (far right of lounge)
  items.push({
    sortY: 20 * TILE_SIZE + 14,
    draw: (ctx) => drawSofa(ctx, 27 * TILE_SIZE + 8, 18 * TILE_SIZE + 12, 15, 34, PALETTE.coral, '#F28B7B'),
  });

  // Colorful Beanbags matching reference image
  items.push({
    sortY: 19 * TILE_SIZE + 4,
    draw: (ctx) => drawBeanbag(ctx, 23 * TILE_SIZE + 10, 18 * TILE_SIZE + 2, PALETTE.coral, '#F39485'),
  });
  items.push({
    sortY: 19 * TILE_SIZE + 6,
    draw: (ctx) => drawBeanbag(ctx, 26 * TILE_SIZE, 18 * TILE_SIZE + 4, '#58A85B', '#84CE7E'),
  });
  items.push({
    sortY: 21 * TILE_SIZE + 12,
    draw: (ctx) => drawBeanbag(ctx, 24 * TILE_SIZE + 4, 21 * TILE_SIZE - 2, '#4A8FE2', '#7CB5F5'),
  });
  items.push({
    sortY: 21 * TILE_SIZE + 14,
    draw: (ctx) => drawBeanbag(ctx, 26 * TILE_SIZE + 4, 21 * TILE_SIZE, '#E89B42', '#F7BC72'),
  });

  // 12. Lush Potted Plants around room corners
  const plants: Array<[number, number, boolean]> = [
    [1 * TILE_SIZE + 2, 4 * TILE_SIZE + 2, true],
    [8 * TILE_SIZE + 2, 4 * TILE_SIZE + 6, false],
    [18 * TILE_SIZE, 4 * TILE_SIZE + 4, true],
    [1 * TILE_SIZE + 2, 18 * TILE_SIZE + 4, true],
    [12 * TILE_SIZE + 8, 18 * TILE_SIZE + 8, false],
    [28 * TILE_SIZE - 2, 15 * TILE_SIZE + 4, true],
    [28 * TILE_SIZE - 2, 21 * TILE_SIZE + 2, false],
  ];
  for (const [px_, py_, tall] of plants) {
    items.push({
      sortY: py_ + 14,
      draw: (ctx) => drawPottedPlant(ctx, px_, py_, tall),
    });
  }

  return items;
}
