import React, { useEffect, useRef, useState } from 'react';
import { CatalystCard, Employee, MessageArc } from '../types';
import { Eye, EyeOff, Flame, MapPin, X } from 'lucide-react';
import {
  CharacterSpriteSet,
  loadSpriteAtlas,
  SpriteAtlas,
} from '../pixel/spriteAtlas';
import {
  createOfficeWorldState,
  OfficeWorldState,
  roleRowForDepartment,
  SPRITES2_ROLE_MAP,
  stepOfficeWorld,
  syncWorldWithSimulation,
} from '../pixel/agentSim';
import { Facing, ZONE_OVERLAY_LABELS } from '../pixel/officeWaypoints';
import { PixelCalendarClock } from './PixelCalendarClock';

interface OrgCanvasProps {
  employees: Employee[];
  arcs: MessageArc[];
  selectedId: string | null;
  onSelectEmployee: (id: string | null) => void;
  week: number;
  isPlaying: boolean;
  speed: 1 | 2 | 4;
  scenarioLabel: string;
  activeCatalyst?: CatalystCard | null;
}

interface DrawRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function pickCharacterSprite(
  set: CharacterSpriteSet,
  facing: Facing,
  isMoving: boolean,
  timeSec: number,
  seed: number
): HTMLCanvasElement {
  if (facing === 'back') return set.back;
  if (facing === 'left') return set.sideLeft;
  if (facing === 'right') return set.sideRight;
  if (isMoving) {
    return Math.floor(timeSec * 6.5 + seed) % 2 === 0 ? set.walk1 : set.walk2;
  }
  return set.frontIdle;
}

export const OrgCanvas: React.FC<OrgCanvasProps> = ({
  employees,
  arcs,
  selectedId,
  onSelectEmployee,
  week,
  isPlaying,
  speed,
  activeCatalyst,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [xrayMode, setXrayMode] = useState(true);
  const [showZoneLabels, setShowZoneLabels] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [atlasLoaded, setAtlasLoaded] = useState(false);

  const employeesRef = useRef(employees);
  const arcsRef = useRef(arcs);
  const weekRef = useRef(week);
  const selectedRef = useRef(selectedId);
  const hoveredRef = useRef(hoveredId);
  const xrayRef = useRef(xrayMode);
  const labelsRef = useRef(showZoneLabels);

  const atlasRef = useRef<SpriteAtlas | null>(null);
  const worldRef = useRef<OfficeWorldState | null>(null);
  const drawRectCssRef = useRef<DrawRect>({ x: 0, y: 0, w: 960, h: 540 });

  employeesRef.current = employees;
  arcsRef.current = arcs;
  weekRef.current = week;
  selectedRef.current = selectedId;
  hoveredRef.current = hoveredId;
  xrayRef.current = xrayMode;
  labelsRef.current = showZoneLabels;

  useEffect(() => {
    let mounted = true;
    loadSpriteAtlas()
      .then((atlas) => {
        if (!mounted) return;
        atlasRef.current = atlas;
        setAtlasLoaded(true);
      })
      .catch((err) => {
        console.error('Failed to load pixel-art office assets:', err);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    if (!worldRef.current) {
      worldRef.current = createOfficeWorldState(employeesRef.current);
    }

    let animId = 0;
    let lastMs = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const render = (nowMs: number) => {
      const ctx = canvas.getContext('2d');
      const world = worldRef.current;
      const atlas = atlasRef.current;
      if (!ctx || !world) return;

      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const timeSec = nowMs / 1000;

      const emps = employeesRef.current;
      const activeArcs = arcsRef.current;

      syncWorldWithSimulation(world, emps, activeArcs, weekRef.current, nowMs);
      stepOfficeWorld(world, emps, dtSec, nowMs);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.width;
      const ch = canvas.height;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#121720';
      ctx.fillRect(0, 0, cw, ch);

      if (!atlas) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(12 * dpr)}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Loading 16-bit office artwork...', cw / 2, ch / 2);
        ctx.restore();
        animId = requestAnimationFrame(render);
        return;
      }

      // Fit 16:9 office-bg.png cleanly inside canvas (preserve aspect ratio, zero distortion)
      const bgW = atlas.officeBg.naturalWidth || 2000;
      const bgH = atlas.officeBg.naturalHeight || 1125;
      const scale = Math.min(cw / bgW, ch / bgH);
      const drawW = Math.floor(bgW * scale);
      const drawH = Math.floor(bgH * scale);
      const ox = Math.floor((cw - drawW) / 2);
      const oy = Math.floor((ch - drawH) / 2);

      drawRectCssRef.current = {
        x: ox / dpr,
        y: oy / dpr,
        w: drawW / dpr,
        h: drawH / dpr,
      };

      // 1. Draw office-bg.png directly (no procedural floor/wall/furniture drawing)
      ctx.drawImage(atlas.officeBg, ox, oy, drawW, drawH);

      // Build Y-sorted entity list (25 employees + DoorDash Courier + Office Dog)
      type Renderable = { sortY: number; draw: () => void };
      const entities: Renderable[] = [];
      const emotesToDraw: Array<{
        x: number;
        topY: number;
        sprite: HTMLCanvasElement;
        seed: number;
      }> = [];

      // Character visual height ~10.8% of map height (proportioned 1:1 to office-bg chairs & desks)
      const charTargetH = drawH * 0.108;

      const drawSoftShadow = (sx: number, sy: number, rx: number, ry: number) => {
        ctx.save();
        ctx.fillStyle = 'rgba(30, 38, 46, 0.25)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      // 2. Employees
      for (const emp of emps) {
        const ag = world.agents.get(emp.id);
        if (!ag || ag.hasLeftBuilding) continue;

        const idNum = parseInt(emp.id.slice(1), 10) || 1;
        const sprites2Row = SPRITES2_ROLE_MAP[emp.id];
        let spriteSet: CharacterSpriteSet;
        if (sprites2Row !== undefined) {
          spriteSet = atlas.roles2[sprites2Row];
        } else {
          const roleRow = roleRowForDepartment(emp.department);
          const variants = atlas.roleVariants[roleRow];
          spriteSet = variants[idNum % variants.length];
        }
        const sprite = pickCharacterSprite(
          spriteSet,
          ag.facing,
          ag.isMoving,
          timeSec,
          idNum
        );

        const sx = ox + ag.x * drawW;
        const sy = oy + ag.y * drawH;
        const aspect = sprite.width / Math.max(1, sprite.height);
        const sh = charTargetH;
        const sw = sh * aspect;
        const walkBob = ag.isMoving
          ? Math.abs(Math.sin(timeSec * 11 + idNum)) * (drawH * 0.006)
          : 0;
        const drawX = Math.round(sx - sw / 2);
        const drawY = Math.round(sy - sh - walkBob);

        const isSelected = selectedRef.current === emp.id;
        const isHovered = hoveredRef.current === emp.id;
        const behindDesk = !ag.isMoving && ag.seatedBehindFurniture;

        entities.push({
          sortY: sy,
          draw: () => {
            // Soft ground shadow under feet (skip when legs are tucked behind a desk/table)
            if (!behindDesk) {
              drawSoftShadow(sx, sy - drawH * 0.003, sw * 0.36, drawH * 0.012);
            }

            // Subtle selection / hover foot ring
            if (isSelected || isHovered) {
              ctx.save();
              ctx.strokeStyle = isSelected ? '#38BDF8' : 'rgba(255, 255, 255, 0.85)';
              ctx.lineWidth = Math.max(1.5, 2 * dpr);
              const ringY = behindDesk ? drawY + sh * 0.65 : sy - drawH * 0.002;
              ctx.beginPath();
              ctx.ellipse(sx, ringY, sw * 0.44, drawH * 0.015, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            if ((emp.status === 'fired' || emp.status === 'quit') && !ag.isMoving) {
              ctx.globalAlpha = 0.5;
            }
            ctx.imageSmoothingEnabled = false;
            if (behindDesk) {
              // Draw upper body cleanly tucked behind monitor/table edge
              const clipRatio = 0.66;
              const srcH = Math.round(sprite.height * clipRatio);
              const dstH = Math.round(sh * clipRatio);
              const deskYOffset = Math.round(sh * 0.08);
              ctx.drawImage(
                sprite,
                0,
                0,
                sprite.width,
                srcH,
                drawX,
                drawY + deskYOffset,
                Math.round(sw),
                dstH
              );
            } else {
              ctx.drawImage(sprite, drawX, drawY, Math.round(sw), Math.round(sh));
            }
            ctx.restore();

            // Subtle X-Ray Output/Morale micro-bar beneath feet (or neatly under chest if seated behind desk)
            if (xrayRef.current && emp.status !== 'fired' && emp.status !== 'quit') {
              const barW = Math.max(18, Math.round(sw * 0.72));
              const barH = Math.max(3, Math.round(3 * dpr));
              const bx = Math.round(sx - barW / 2);
              const by = behindDesk
                ? Math.round(drawY + sh * 0.74)
                : Math.round(sy + 2 * dpr);
              const morCol =
                emp.morale >= 68
                  ? '#10B981'
                  : emp.morale >= 48
                  ? '#F59E0B'
                  : '#F43F5E';
              ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
              ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
              ctx.fillStyle = morCol;
              ctx.fillRect(
                bx,
                by,
                Math.max(2, Math.round((emp.output / 100) * barW)),
                barH
              );
              // Tiny pink dot on right end when Slack Visibility >> Actual Output
              if (emp.visibility - emp.output >= 22) {
                ctx.fillStyle = '#F472B6';
                ctx.fillRect(bx + barW - barH, by, barH, barH);
              }
            }

            // Floating Status Badge (PROMOTED / FIRED / QUIT)
            if (emp.status !== 'active') {
              const label = emp.status.toUpperCase();
              const bg =
                emp.status === 'promoted'
                  ? '#059669'
                  : emp.status === 'quit'
                  ? '#D97706'
                  : '#E11D48';
              const floatOff = Math.sin(timeSec * 4 + idNum) * (2 * dpr);
              ctx.font = `700 ${Math.round(9 * dpr)}px ui-monospace, monospace`;
              const tw = Math.ceil(ctx.measureText(label).width) + Math.round(8 * dpr);
              const th = Math.round(14 * dpr);
              const bx = Math.round(sx - tw / 2);
              const by = Math.round(drawY - th - 4 * dpr + floatOff);
              ctx.fillStyle = '#0F172A';
              ctx.fillRect(bx - 1, by - 1, tw + 2, th + 2);
              ctx.fillStyle = bg;
              ctx.fillRect(bx, by, tw, th);
              ctx.fillStyle = '#FFFFFF';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, sx, by + th / 2);
            }

            // Clean Name/Role tooltip on hover or selection
            if (isHovered || isSelected) {
              const tag = `${emp.name.split(' ')[0]} · ${emp.role}`;
              ctx.font = `600 ${Math.round(9.5 * dpr)}px Inter, system-ui, sans-serif`;
              const tw = Math.ceil(ctx.measureText(tag).width) + Math.round(10 * dpr);
              const th = Math.round(16 * dpr);
              const bx = Math.round(sx - tw / 2);
              const by = Math.round(sy + 7 * dpr);
              ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
              ctx.fillRect(bx, by, tw, th);
              ctx.strokeStyle = isSelected ? '#38BDF8' : 'rgba(148, 163, 184, 0.5)';
              ctx.lineWidth = Math.max(1, dpr * 0.75);
              ctx.strokeRect(bx, by, tw, th);
              ctx.fillStyle = '#F8FAFC';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(tag, sx, by + th / 2);
            }
          },
        });

        if (ag.emote) {
          emotesToDraw.push({
            x: sx,
            topY: drawY,
            sprite: atlas.emotes[ag.emote],
            seed: idNum,
          });
        }
      }

      // 3. DoorDash Courier (alternates sprites.png and sprites-2.png couriers)
      if (world.courier.active) {
        const dd = world.courier;
        const courierSet = dd.variant === 1 ? atlas.courier2 : atlas.courier;
        const ddSprite =
          dd.facing === 'left'
            ? courierSet.walkLeft
            : dd.facing === 'right'
            ? courierSet.walkRight
            : dd.facing === 'back'
            ? courierSet.back
            : courierSet.front;

        const sx = ox + dd.x * drawW;
        const sy = oy + dd.y * drawH;
        const sh = charTargetH * 1.03;
        const sw = sh * (ddSprite.width / Math.max(1, ddSprite.height));
        const bob =
          dd.phase !== 'dropping'
            ? Math.abs(Math.sin(timeSec * 11)) * (drawH * 0.006)
            : 0;
        const drawX = Math.round(sx - sw / 2);
        const drawY = Math.round(sy - sh - bob);

        entities.push({
          sortY: sy,
          draw: () => {
            drawSoftShadow(sx, sy - drawH * 0.003, sw * 0.34, drawH * 0.012);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(ddSprite, drawX, drawY, Math.round(sw), Math.round(sh));
          },
        });

        if (dd.phase === 'dropping') {
          emotesToDraw.push({
            x: sx,
            topY: drawY,
            sprite: atlas.emotes.lunch,
            seed: 99,
          });
        }
      }

      // 4. Office Dog (sprites.png Row 4 col 4 standing, col 5 sleeping) in Bottom-Right Lounge
      {
        const dog = world.dog;
        const dogSprite = dog.sleeping
          ? atlas.dog.sleep
          : dog.facing === 'right'
          ? atlas.dog.standRight
          : atlas.dog.standLeft;

        const sx = ox + dog.x * drawW;
        const sy = oy + dog.y * drawH;
        const sh = dog.sleeping ? drawH * 0.048 : drawH * 0.068;
        const sw = sh * (dogSprite.width / Math.max(1, dogSprite.height));
        const bob = dog.sleeping
          ? 0
          : Math.abs(Math.sin(timeSec * 10)) * (drawH * 0.004);

        entities.push({
          sortY: sy,
          draw: () => {
            drawSoftShadow(sx, sy - drawH * 0.002, sw * 0.42, drawH * 0.011);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(
              dogSprite,
              Math.round(sx - sw / 2),
              Math.round(sy - sh - bob),
              Math.round(sw),
              Math.round(sh)
            );
          },
        });
      }

      // 5. Orange Tabby Office Cat (sprites-2.png Row 4 col 3 standing/walking, col 4 curled sleeping)
      {
        const cat = world.cat;
        const catSprite = cat.sleeping
          ? atlas.cat.sleep
          : cat.facing === 'right'
          ? atlas.cat.standRight
          : atlas.cat.standLeft;

        const sx = ox + cat.x * drawW;
        const sy = oy + cat.y * drawH;
        const sh = cat.sleeping ? drawH * 0.042 : drawH * 0.058;
        const sw = sh * (catSprite.width / Math.max(1, catSprite.height));
        const bob = cat.sleeping
          ? 0
          : Math.abs(Math.sin(timeSec * 10.5 + 1.4)) * (drawH * 0.004);

        entities.push({
          sortY: sy,
          draw: () => {
            drawSoftShadow(sx, sy - drawH * 0.002, sw * 0.4, drawH * 0.01);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(
              catSprite,
              Math.round(sx - sw / 2),
              Math.round(sy - sh - bob),
              Math.round(sw),
              Math.round(sh)
            );
          },
        });
      }

      // Y-sort all sprites by their bottom ground foot coordinate
      entities.sort((a, b) => a.sortY - b.sortY);
      for (const ent of entities) {
        ent.draw();
      }

      // 5. Draw Row 5 Pixel Emote Bubbles cleanly above character heads
      const emoteH = drawH * 0.056;
      for (const em of emotesToDraw) {
        const ew = emoteH * (em.sprite.width / Math.max(1, em.sprite.height));
        const floatY = Math.sin(timeSec * 5 + em.seed) * (2.2 * dpr);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          em.sprite,
          Math.round(em.x - ew / 2),
          Math.round(em.topY - emoteH - 2 * dpr + floatY),
          Math.round(ew),
          Math.round(emoteH)
        );
      }

      // 6. Optional high-DPI zone overlay pills when Zones toggle is active
      if (labelsRef.current) {
        ctx.font = `700 ${Math.round(9.5 * dpr)}px ui-monospace, SFMono-Regular, monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const zl of ZONE_OVERLAY_LABELS) {
          const sx = ox + Math.round(zl.x * drawW);
          const sy = oy + Math.round(zl.y * drawH);
          const tw = Math.ceil(ctx.measureText(zl.label).width) + Math.round(10 * dpr);
          const th = Math.round(16 * dpr);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(sx, sy, tw, th);
          ctx.strokeStyle = 'rgba(114, 228, 232, 0.48)';
          ctx.lineWidth = Math.max(1, dpr * 0.75);
          ctx.strokeRect(sx, sy, tw, th);
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(zl.label, sx + Math.round(5 * dpr), sy + th / 2);
        }
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  const findHitEmployee = (clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    if (!canvas || !world) return null;

    const rect = canvas.getBoundingClientRect();
    const { x: ox, y: oy, w: dw, h: dh } = drawRectCssRef.current;
    const mx = clientX - rect.left;
    const my = clientY - rect.top;

    const hitRadius = Math.max(18, dh * 0.055);
    let closest: { id: string; dist: number } | null = null;

    for (const emp of employees) {
      const ag = world.agents.get(emp.id);
      if (!ag || ag.hasLeftBuilding) continue;
      const sx = ox + ag.x * dw;
      const sy = oy + ag.y * dh - dh * 0.052;
      const dist = Math.hypot(mx - sx, my - sy);
      if (dist <= hitRadius && (!closest || dist < closest.dist)) {
        closest = { id: emp.id, dist };
      }
    }
    return closest ? closest.id : null;
  };

  const selectedEmployee = employees.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#121720]">
      {/* Slim Docked Weekly Catalyst Ticker (Zero overlap with 16-bit office art) */}
      {activeCatalyst && (
        <div
          title={`${activeCatalyst.title}: ${activeCatalyst.trigger}`}
          className="flex h-7 shrink-0 items-center justify-between gap-3 border-b border-slate-800/90 bg-[#0b0f17] px-3 text-[11px]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Flame className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="shrink-0 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-amber-300">
              W{week} · {activeCatalyst.deck}
            </span>
            <span className="truncate font-medium text-slate-100">{activeCatalyst.title}</span>
          </div>
          <span className="hidden truncate text-[10.5px] text-slate-400 xl:inline">
            {activeCatalyst.trigger}
          </span>
        </div>
      )}

      {/* Unobstructed 16:9 Artwork Pixel-Art Office Canvas */}
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ imageRendering: 'pixelated' }}
          className={`block h-full w-full ${hoveredId ? 'cursor-pointer' : 'cursor-default'}`}
          onMouseMove={(e) => setHoveredId(findHitEmployee(e.clientX, e.clientY))}
          onMouseLeave={() => setHoveredId(null)}
          onClick={(e) => {
            const hit = findHitEmployee(e.clientX, e.clientY);
            onSelectEmployee(hit === selectedId ? null : hit);
          }}
        />
        <PixelCalendarClock week={week} isPlaying={isPlaying} speed={speed} />
        {!atlasLoaded && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-xs text-slate-400">
            Loading office-bg.png &amp; sprites.png...
          </div>
        )}
      </div>

      {/* Clean Docked Bottom Pixel Legend & Controls Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 overflow-x-auto border-t border-slate-800/90 bg-[#0b0f17] px-2 no-scrollbar lg:h-9 lg:px-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={() => setXrayMode((v) => !v)}
            className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition lg:gap-1.5 lg:px-2 lg:text-[11px] ${
              xrayMode
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle subtle X-Ray Output & Morale foot bars"
          >
            {xrayMode ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>X-Ray</span>
          </button>

          <button
            onClick={() => setShowZoneLabels((v) => !v)}
            className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition lg:px-2 lg:text-[11px] ${
              showZoneLabels
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35'
                : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle office zone labels"
          >
            <MapPin className="h-3 w-3" />
            <span>Zones</span>
          </button>

          <div className="mx-1 hidden h-3.5 w-px bg-slate-800 xl:block" />

          <div className="hidden items-center gap-2 font-mono text-[10px] text-slate-300 xl:flex">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-emerald-400" />
              Output Bar
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-pink-400" />
              Optics Pip
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 font-mono text-[9.5px] text-slate-300 lg:gap-2.5 lg:text-[10px]">
          <span className="text-amber-300">$$ Deal</span>
          <span className="text-rose-400">! Alert</span>
          <span className="hidden text-sky-300 sm:inline">? Ask</span>
          <span className="text-yellow-300">💡 Ship</span>
          <span className="hidden text-orange-300 md:inline">☕ Break</span>
          <span className="hidden text-slate-400 xl:inline">· Click sprite</span>
        </div>
      </div>

      {/* Floating Employee X-Ray Inspector Card */}
      {selectedEmployee && (
        <div className="pointer-events-auto absolute bottom-9 left-2 z-20 max-h-[calc(100%-3rem)] w-[calc(100%-1rem)] max-w-80 overflow-y-auto rounded-xl border border-slate-700/90 bg-[#0e131f]/95 p-3 shadow-2xl backdrop-blur-xl lg:bottom-12 lg:left-3 lg:p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white">{selectedEmployee.name}</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {selectedEmployee.handle}
                </span>
              </div>
              <div className="text-xs text-slate-400">
                {selectedEmployee.role} · {selectedEmployee.department}
              </div>
            </div>
            <button
              onClick={() => onSelectEmployee(null)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              {selectedEmployee.archetype}
            </span>
            {selectedEmployee.status !== 'active' && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  selectedEmployee.status === 'promoted'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : selectedEmployee.status === 'quit'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {selectedEmployee.status} W{selectedEmployee.statusWeek}
              </span>
            )}
          </div>
          {selectedEmployee.personaTitle && (
            <div className="mt-1.5 text-[11px] font-medium text-sky-300/90">
              {selectedEmployee.personaTitle}
            </div>
          )}
          {selectedEmployee.incentive && (
            <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-slate-400">
              {selectedEmployee.incentive}
            </p>
          )}
          {(selectedEmployee.allies?.length > 0 || selectedEmployee.rivals?.length > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[9.5px]">
              {selectedEmployee.allies?.length > 0 && (
                <span className="text-emerald-400/90">
                  Allies: {selectedEmployee.allies.join(' ')}
                </span>
              )}
              {selectedEmployee.rivals?.length > 0 && (
                <span className="text-rose-400/90">
                  Friction: {selectedEmployee.rivals.join(' ')}
                </span>
              )}
            </div>
          )}

          <div className="mt-3 space-y-2">
            <MetricRow
              label="Hidden Actual Output"
              value={Math.round(selectedEmployee.output)}
              barClass="bg-emerald-400"
            />
            <MetricRow
              label="Slack Visibility"
              value={Math.round(selectedEmployee.visibility)}
              barClass="bg-pink-400"
            />
            <MetricRow
              label="Morale / Energy"
              value={Math.round(selectedEmployee.morale)}
              barClass={
                selectedEmployee.morale >= 68
                  ? 'bg-sky-400'
                  : selectedEmployee.morale >= 48
                  ? 'bg-amber-400'
                  : 'bg-rose-500'
              }
            />
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded bg-slate-900/90 px-2 py-1 font-mono text-[10px]">
            <span className="text-slate-400">Politics Gap (Vis − Out)</span>
            <span
              className={
                selectedEmployee.visibility - selectedEmployee.output > 15
                  ? 'font-semibold text-pink-400'
                  : selectedEmployee.output - selectedEmployee.visibility > 15
                  ? 'font-semibold text-emerald-400'
                  : 'text-slate-300'
              }
            >
              {selectedEmployee.visibility - selectedEmployee.output > 0 ? '+' : ''}
              {Math.round(selectedEmployee.visibility - selectedEmployee.output)}
            </span>
          </div>

          {selectedEmployee.statusReason && (
            <div className="mt-2 rounded border border-slate-800 bg-slate-900/70 p-2 text-[11px] leading-snug text-slate-300">
              {selectedEmployee.statusReason}
            </div>
          )}

          {selectedEmployee.recentLogs.length > 0 && (
            <div className="mt-2.5 border-t border-slate-800 pt-2">
              <div className="mb-1 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                Recent Activity (W{week})
              </div>
              <div className="space-y-1">
                {selectedEmployee.recentLogs.slice(0, 2).map((log, i) => (
                  <div key={i} className="truncate text-[11px] text-slate-300">
                    <span className="font-mono text-[10px] text-sky-400">
                      W{log.week} {log.channel}
                    </span>{' '}
                    {log.message}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const MetricRow: React.FC<{ label: string; value: number; barClass: string }> = ({
  label,
  value,
  barClass,
}) => (
  <div>
    <div className="mb-0.5 flex justify-between text-[11px]">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono font-semibold text-slate-100">{value}</span>
    </div>
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
      <div
        className={`h-full rounded-full transition-all duration-300 ${barClass}`}
        style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
      />
    </div>
  </div>
);
