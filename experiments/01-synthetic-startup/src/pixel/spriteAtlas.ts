/**
 * Loads /assets/office-bg.png and /assets/sprites.png and slices the transparent
 * 6x6 sprite sheet into tightly trimmed offscreen canvases so character feet
 * align cleanly on the ground with zero padding or grid artifacts.
 */

export type EmoteKey = '!' | '?' | '$$' | 'coffee' | 'lightbulb' | 'lunch';

export interface CharacterSpriteSet {
  frontIdle: HTMLCanvasElement;
  walk1: HTMLCanvasElement;
  walk2: HTMLCanvasElement;
  back: HTMLCanvasElement;
  sideRight: HTMLCanvasElement;
  sideLeft: HTMLCanvasElement;
}

export interface CourierSpriteSet {
  front: HTMLCanvasElement;
  walkLeft: HTMLCanvasElement;
  walkRight: HTMLCanvasElement;
  back: HTMLCanvasElement;
}

export interface SpriteAtlas {
  officeBg: HTMLImageElement;
  /** Role rows from sprites.png: 0 = Founder/CEO, 1 = Engineer, 2 = Sales Rep, 3 = Product Manager */
  roles: CharacterSpriteSet[];
  /** Subtle offscreen tinted variants per role so 25 agents are visually distinguishable */
  roleVariants: CharacterSpriteSet[][];
  /** Additive role rows from sprites-2.png: 0 = Female Founder, 1 = Female Eng, 2 = Bearded Sales, 3 = Female PM */
  roles2: CharacterSpriteSet[];
  courier: CourierSpriteSet;
  courier2: CourierSpriteSet;
  dog: {
    standLeft: HTMLCanvasElement;
    standRight: HTMLCanvasElement;
    sleep: HTMLCanvasElement;
  };
  cat: {
    standLeft: HTMLCanvasElement;
    standRight: HTMLCanvasElement;
    sleep: HTMLCanvasElement;
  };
  emotes: Record<EmoteKey, HTMLCanvasElement>;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Automatically detects the 6 alpha-separated horizontal row bands and 6 columns
 * within each row, then trims transparent padding around every individual sprite.
 */
function sliceSpritesByAlpha(img: HTMLImageElement): HTMLCanvasElement[][] {
  const w = img.naturalWidth;
  const h = img.naturalHeight;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sctx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(img, 0, 0);

  const imgData = sctx.getImageData(0, 0, w, h).data;
  const alphaAt = (x: number, y: number) => imgData[(y * w + x) * 4 + 3];

  // 1. Find horizontal row bands
  const rowBands: Array<[number, number]> = [];
  let inRow = false;
  let rowStart = 0;
  for (let y = 0; y < h; y++) {
    let hasPixel = false;
    for (let x = 0; x < w; x += 2) {
      if (alphaAt(x, y) > 20) {
        hasPixel = true;
        break;
      }
    }
    if (hasPixel && !inRow) {
      rowStart = y;
      inRow = true;
    } else if (!hasPixel && inRow) {
      if (y - rowStart > 20) rowBands.push([rowStart, y]);
      inRow = false;
    }
  }
  if (inRow && h - rowStart > 20) rowBands.push([rowStart, h]);

  // Fallback to equal 6 rows if detection ever differs
  const finalRows: Array<[number, number]> =
    rowBands.length === 6
      ? rowBands
      : Array.from({ length: 6 }, (_, r) => [
          Math.floor((r * h) / 6),
          Math.floor(((r + 1) * h) / 6),
        ]);

  // 2. Within each row band, find the 6 column sprite clusters and tighten vertically
  const grid: HTMLCanvasElement[][] = [];

  for (const [y0, y1] of finalRows) {
    const colBands: Array<[number, number]> = [];
    let inCol = false;
    let colStart = 0;
    for (let x = 0; x < w; x++) {
      let hasPixel = false;
      for (let y = y0; y < y1; y += 2) {
        if (alphaAt(x, y) > 20) {
          hasPixel = true;
          break;
        }
      }
      if (hasPixel && !inCol) {
        colStart = x;
        inCol = true;
      } else if (!hasPixel && inCol) {
        if (x - colStart > 20) colBands.push([colStart, x]);
        inCol = false;
      }
    }
    if (inCol && w - colStart > 20) colBands.push([colStart, w]);

    const finalCols: Array<[number, number]> =
      colBands.length === 6
        ? colBands
        : Array.from({ length: 6 }, (_, c) => [
            Math.floor((c * w) / 6),
            Math.floor(((c + 1) * w) / 6),
          ]);

    const rowCanvases: HTMLCanvasElement[] = [];
    for (const [x0, x1] of finalCols) {
      // Tighten exact non-transparent bounding box inside [x0..x1, y0..y1]
      let minX = x1;
      let maxX = x0;
      let minY = y1;
      let maxY = y0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (alphaAt(x, y) > 20) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const bw = Math.max(1, maxX - minX + 1);
      const bh = Math.max(1, maxY - minY + 1);
      const cell = document.createElement('canvas');
      cell.width = bw;
      cell.height = bh;
      const cctx = cell.getContext('2d')!;
      cctx.imageSmoothingEnabled = false;
      cctx.drawImage(srcCanvas, minX, minY, bw, bh, 0, 0, bw, bh);
      rowCanvases.push(cell);
    }
    grid.push(rowCanvases);
  }

  return grid;
}

function flipHorizontal(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(src.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(src, 0, 0);
  return out;
}

/**
 * Applies a subtle, clean offscreen hue/brightness shift ONLY to mid-tone pixels
 * (preserving dark pixel outlines and warm skin tones) so 25 employees look distinct
 * without adding stray neon artifacts.
 */
function createSubtleVariant(
  src: HTMLCanvasElement,
  hueDeg: number,
  satScale = 1.0,
  brightScale = 1.0
): HTMLCanvasElement {
  if (hueDeg === 0 && satScale === 1 && brightScale === 1) return src;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.filter = `hue-rotate(${hueDeg}deg) saturate(${satScale}) brightness(${brightScale})`;
  ctx.drawImage(src, 0, 0);
  ctx.filter = 'none';

  // Restore original face/head region (top ~42% of sprite) so skin & hair stay natural!
  const headH = Math.round(src.height * 0.43);
  ctx.clearRect(0, 0, src.width, headH);
  ctx.drawImage(src, 0, 0, src.width, headH, 0, 0, src.width, headH);
  return out;
}

function buildRoleVariants(base: CharacterSpriteSet): CharacterSpriteSet[] {
  const presets: Array<[number, number, number]> = [
    [0, 1.0, 1.0],
    [28, 0.95, 1.02],
    [-32, 0.95, 0.98],
    [155, 0.88, 1.02],
    [215, 0.9, 1.0],
  ];
  return presets.map(([h, s, b]) => ({
    frontIdle: createSubtleVariant(base.frontIdle, h, s, b),
    walk1: createSubtleVariant(base.walk1, h, s, b),
    walk2: createSubtleVariant(base.walk2, h, s, b),
    back: createSubtleVariant(base.back, h, s, b),
    sideRight: createSubtleVariant(base.sideRight, h, s, b),
    sideLeft: createSubtleVariant(base.sideLeft, h, s, b),
  }));
}

let cachedAtlasPromise: Promise<SpriteAtlas> | null = null;

export function loadSpriteAtlas(): Promise<SpriteAtlas> {
  if (cachedAtlasPromise) return cachedAtlasPromise;

  cachedAtlasPromise = Promise.all([
    loadImage('/assets/office-bg.png'),
    loadImage('/assets/sprites.png'),
    loadImage('/assets/sprites-2.png'),
  ]).then(([officeBg, spritesImg, sprites2Img]) => {
    const grid = sliceSpritesByAlpha(spritesImg);
    const grid2 = sliceSpritesByAlpha(sprites2Img);

    // Rows 0..3 from sprites.png (cols 0..4; skip col 5 desk)
    const roles: CharacterSpriteSet[] = [0, 1, 2, 3].map((r) => ({
      frontIdle: grid[r][0],
      walk1: grid[r][1],
      walk2: grid[r][2],
      back: grid[r][3],
      sideRight: grid[r][4],
      sideLeft: flipHorizontal(grid[r][4]),
    }));

    const roleVariants = roles.map((base) => buildRoleVariants(base));

    // Rows 0..3 from sprites-2.png (cols 0..4; skip col 5 desk)
    const roles2: CharacterSpriteSet[] = [0, 1, 2, 3].map((r) => ({
      frontIdle: grid2[r][0],
      walk1: grid2[r][1],
      walk2: grid2[r][2],
      back: grid2[r][3],
      sideRight: grid2[r][4],
      sideLeft: flipHorizontal(grid2[r][4]),
    }));

    // Row 4 from sprites.png: DoorDash Courier (cols 0..3) + Golden Retriever Dog (cols 4..5)
    const courier: CourierSpriteSet = {
      front: grid[4][0],
      walkLeft: grid[4][1],
      walkRight: grid[4][2],
      back: grid[4][3],
    };

    const dog = {
      standLeft: grid[4][4],
      standRight: flipHorizontal(grid[4][4]),
      sleep: grid[4][5],
    };

    // Row 4 from sprites-2.png: Female DoorDash Courier (col 0 front, col 1 walk left -> flip right, col 2 back)
    // + Orange Tabby Office Cat (col 3 stand/walk right -> flip left, col 4 curled sleeping)
    const courier2: CourierSpriteSet = {
      front: grid2[4][0],
      walkLeft: grid2[4][1],
      walkRight: flipHorizontal(grid2[4][1]),
      back: grid2[4][2],
    };

    const cat = {
      standRight: grid2[4][3],
      standLeft: flipHorizontal(grid2[4][3]),
      sleep: grid2[4][4],
    };

    // Row 5: Pixel Emote Bubbles (!, ?, $$, coffee, lightbulb, takeout lunch bag)
    const emotes: Record<EmoteKey, HTMLCanvasElement> = {
      '!': grid[5][0],
      '?': grid[5][1],
      '$$': grid[5][2],
      coffee: grid[5][3],
      lightbulb: grid[5][4],
      lunch: grid[5][5],
    };

    return {
      officeBg,
      roles,
      roleVariants,
      roles2,
      courier,
      courier2,
      dog,
      cat,
      emotes,
    };
  });

  return cachedAtlasPromise;
}
