import React, { useEffect, useRef, useState } from 'react';
import { Employee, MessageArc } from '../types';
import { Eye, EyeOff, MapPin, X } from 'lucide-react';
import { WORLD_H, WORLD_W, ZONE_LABELS } from '../pixel/officeMap';
import {
  buildFurnitureDrawables,
  createOfficeBackdropCanvas,
  drawDoorDashCourier,
  drawEmoteBubble,
  drawPixelCharacter,
  PixelDrawable,
} from '../pixel/sprites';
import {
  createPixelWorldState,
  PixelWorldState,
  stepPixelWorld,
  syncSimulationEvents,
} from '../pixel/agentSim';
import { PALETTE } from '../pixel/palette';

interface OrgCanvasProps {
  employees: Employee[];
  arcs: MessageArc[];
  selectedId: string | null;
  onSelectEmployee: (id: string | null) => void;
  week: number;
  scenarioLabel: string;
}

interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export const OrgCanvas: React.FC<OrgCanvasProps> = ({
  employees,
  arcs,
  selectedId,
  onSelectEmployee,
  week,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [xrayMode, setXrayMode] = useState(true);
  const [showZoneLabels, setShowZoneLabels] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const employeesRef = useRef(employees);
  const arcsRef = useRef(arcs);
  const weekRef = useRef(week);
  const selectedRef = useRef(selectedId);
  const hoveredRef = useRef(hoveredId);
  const xrayRef = useRef(xrayMode);
  const labelsRef = useRef(showZoneLabels);

  const worldRef = useRef<PixelWorldState | null>(null);
  const transformRef = useRef<ViewportTransform>({ scale: 2, offsetX: 0, offsetY: 0 });

  employeesRef.current = employees;
  arcsRef.current = arcs;
  weekRef.current = week;
  selectedRef.current = selectedId;
  hoveredRef.current = hoveredId;
  xrayRef.current = xrayMode;
  labelsRef.current = showZoneLabels;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    if (!worldRef.current) {
      worldRef.current = createPixelWorldState(employeesRef.current);
    }

    const bufferCanvas = document.createElement('canvas');
    bufferCanvas.width = WORLD_W;
    bufferCanvas.height = WORLD_H;
    const bctx = bufferCanvas.getContext('2d')!;
    bctx.imageSmoothingEnabled = false;

    const backdrop = createOfficeBackdropCanvas();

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
      if (!ctx || !world) return;

      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const timeSec = nowMs / 1000;

      const emps = employeesRef.current;
      const activeArcs = arcsRef.current;

      syncSimulationEvents(world, emps, activeArcs, weekRef.current, nowMs);
      stepPixelWorld(world, emps, dtSec, nowMs);

      // 1. Render crisp 480x384 pixel buffer
      bctx.imageSmoothingEnabled = false;
      bctx.drawImage(backdrop, 0, 0);

      const hasBags = nowMs < world.doordash.bagsDroppedUntil;
      const drawables: PixelDrawable[] = buildFurnitureDrawables(hasBags);

      for (const emp of emps) {
        const ag = world.agents.get(emp.id);
        if (!ag || ag.hasLeftBuilding) continue;
        drawables.push({
          sortY: ag.y,
          draw: (c, t) =>
            drawPixelCharacter(c, emp, ag.x, ag.y, {
              facing: ag.facing,
              isMoving: ag.path.length > 0,
              isSitting: ag.isSitting,
              isSelected: selectedRef.current === emp.id,
              isHovered: hoveredRef.current === emp.id,
              xrayMode: xrayRef.current,
              carryingBox: ag.carryingBox,
              timeSec: t,
            }),
        });
      }

      if (world.doordash.active) {
        const dd = world.doordash;
        drawables.push({
          sortY: dd.y,
          draw: (c, t) =>
            drawDoorDashCourier(c, dd.x, dd.y, dd.carryingBags, t),
        });
      }

      drawables.sort((a, b) => a.sortY - b.sortY);
      for (const item of drawables) {
        item.draw(bctx, timeSec);
      }

      if (xrayRef.current) {
        for (const arc of activeArcs) {
          const elapsed = nowMs - arc.createdAt;
          if (elapsed < 0 || elapsed > arc.durationMs) continue;
          const fromAg = world.agents.get(arc.fromId);
          const toAg = world.agents.get(arc.toId);
          if (!fromAg || !toAg || fromAg.hasLeftBuilding || toAg.hasLeftBuilding) continue;
          const t = elapsed / arc.durationMs;
          const px_ = Math.round(fromAg.x + (toAg.x - fromAg.x) * t);
          const py_ = Math.round(fromAg.y - 10 + (toAg.y - 10 - (fromAg.y - 10)) * t - Math.sin(t * Math.PI) * 14);
          const col =
            arc.channel === '#general'
              ? '#38BDF8'
              : arc.channel === '#eng'
              ? '#A78BFA'
              : arc.channel === '#sales'
              ? '#10B981'
              : '#FB923C';
          bctx.fillStyle = PALETTE.outline;
          bctx.fillRect(px_ - 2, py_ - 2, 5, 5);
          bctx.fillStyle = col;
          bctx.fillRect(px_ - 1, py_ - 1, 3, 3);
        }
      }

      for (const emp of emps) {
        const ag = world.agents.get(emp.id);
        if (!ag || ag.hasLeftBuilding || !ag.emote) continue;
        drawEmoteBubble(bctx, ag.x, ag.y - 18, ag.emote, timeSec);
      }
      if (world.doordash.active && world.doordash.phase === 'dropping') {
        drawEmoteBubble(bctx, world.doordash.x, world.doordash.y - 18, 'food', timeSec);
      }

      // 2. Blit pixel buffer cleanly onto display canvas with imageSmoothingEnabled = false
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.width;
      const ch = canvas.height;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#151B24';
      ctx.fillRect(0, 0, cw, ch);

      const pad = Math.round(5 * dpr);
      const availW = Math.max(1, cw - pad * 2);
      const availH = Math.max(1, ch - pad * 2);
      const fitScale = Math.min(availW / WORLD_W, availH / WORLD_H);
      const drawW = Math.floor(WORLD_W * fitScale);
      const drawH = Math.floor(WORLD_H * fitScale);
      const ox = Math.floor((cw - drawW) / 2);
      const oy = Math.floor((ch - drawH) / 2);

      ctx.fillStyle = '#2B3544';
      ctx.fillRect(ox - 2, oy - 2, drawW + 4, drawH + 4);
      ctx.drawImage(bufferCanvas, 0, 0, WORLD_W, WORLD_H, ox, oy, drawW, drawH);

      // Optional crisp high-DPI zone labels when toggled on
      if (labelsRef.current) {
        ctx.font = `700 ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const zl of ZONE_LABELS) {
          const sx = ox + Math.round(zl.x * fitScale);
          const sy = oy + Math.round(zl.y * fitScale);
          const tw = Math.ceil(ctx.measureText(zl.label).width) + Math.round(10 * dpr);
          const th = Math.round(16 * dpr);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
          ctx.fillRect(sx, sy, tw, th);
          ctx.strokeStyle = 'rgba(114, 228, 232, 0.45)';
          ctx.lineWidth = Math.max(1, dpr * 0.75);
          ctx.strokeRect(sx, sy, tw, th);
          ctx.fillStyle = '#F1F5F9';
          ctx.fillText(zl.label, sx + Math.round(5 * dpr), sy + th / 2);
        }
      }

      ctx.restore();

      transformRef.current = {
        scale: fitScale / dpr,
        offsetX: ox / dpr,
        offsetY: oy / dpr,
      };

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
    const { scale, offsetX, offsetY } = transformRef.current;
    const wx = (clientX - rect.left - offsetX) / scale;
    const wy = (clientY - rect.top - offsetY) / scale;

    let closest: { id: string; dist: number } | null = null;
    for (const emp of employees) {
      const ag = world.agents.get(emp.id);
      if (!ag || ag.hasLeftBuilding) continue;
      const dist = Math.hypot(wx - ag.x, wy - (ag.y - 9));
      if (dist <= 13 && (!closest || dist < closest.dist)) {
        closest = { id: emp.id, dist };
      }
    }
    return closest ? closest.id : null;
  };

  const selectedEmployee = employees.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#151B24]">
      {/* Unobstructed 16-bit Pixel-Art Office Viewport */}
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
      </div>

      {/* Clean Docked Bottom Pixel Legend & Controls Bar (Zero overlap with office art) */}
      <div className="flex h-9 shrink-0 items-center justify-between border-t border-slate-800/90 bg-[#0b0f17] px-3">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setXrayMode((v) => !v)}
            className={`flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium transition ${
              xrayMode
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle X-Ray Output Bars, Optics Aura, and Comms Pulses"
          >
            {xrayMode ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>X-Ray</span>
          </button>

          <button
            onClick={() => setShowZoneLabels((v) => !v)}
            className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition ${
              showZoneLabels
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35'
                : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle office zone labels"
          >
            <MapPin className="h-3 w-3" />
            <span>Zones</span>
          </button>

          <div className="mx-1 h-3.5 w-px bg-slate-800" />

          <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-pink-400" />
              Optics Aura
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-red-500" />
              DoorDash
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 font-mono text-[10px] text-slate-400">
          <span className="text-emerald-400">✓ Ship</span>
          <span className="text-rose-400">🐞 Fix</span>
          <span className="text-amber-300">$$ Deal</span>
          <span className="text-yellow-300">💡 Talk</span>
          <span className="text-orange-300">☕ Break</span>
          <span className="text-slate-500">· Click sprite</span>
        </div>
      </div>

      {/* Floating Employee X-Ray Inspector Card */}
      {selectedEmployee && (
        <div className="pointer-events-auto absolute bottom-12 left-3 w-80 rounded-xl border border-slate-700/90 bg-[#0e131f]/95 p-3.5 shadow-2xl backdrop-blur-xl">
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

          <div className="mt-2 flex items-center gap-1.5">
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
