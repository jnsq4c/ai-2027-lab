import React, { useEffect, useRef, useState } from 'react';
import { Department, Employee, MessageArc, SlackChannel } from '../types';
import { Eye, EyeOff, X } from 'lucide-react';

interface OrgCanvasProps {
  employees: Employee[];
  arcs: MessageArc[];
  selectedId: string | null;
  onSelectEmployee: (id: string | null) => void;
  week: number;
  scenarioLabel: string;
}

const CHANNEL_COLORS: Record<SlackChannel, string> = {
  '#general': '#38bdf8',
  '#eng': '#a78bfa',
  '#sales': '#34d399',
  '#watercooler': '#fb923c',
};

const DEPT_ZONES: Array<{
  dept: Department;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  bg: string;
}> = [
  {
    dept: 'Leadership',
    label: 'LEADERSHIP',
    x: 0.30,
    y: 0.085,
    w: 0.42,
    h: 0.175,
    stroke: 'rgba(56, 189, 248, 0.22)',
    bg: 'rgba(56, 189, 248, 0.035)',
  },
  {
    dept: 'Engineering',
    label: 'ENGINEERING (10)',
    x: 0.04,
    y: 0.28,
    w: 0.36,
    h: 0.64,
    stroke: 'rgba(167, 139, 250, 0.22)',
    bg: 'rgba(167, 139, 250, 0.035)',
  },
  {
    dept: 'Product',
    label: 'PRODUCT (5)',
    x: 0.42,
    y: 0.28,
    w: 0.23,
    h: 0.64,
    stroke: 'rgba(244, 114, 182, 0.22)',
    bg: 'rgba(244, 114, 182, 0.03)',
  },
  {
    dept: 'Sales',
    label: 'SALES & CS (7)',
    x: 0.67,
    y: 0.28,
    w: 0.29,
    h: 0.64,
    stroke: 'rgba(52, 211, 153, 0.22)',
    bg: 'rgba(52, 211, 153, 0.035)',
  },
];

// Subtle structural org-chart edges
const ORG_EDGES: Array<[string, string]> = [
  ['e01', 'e02'],
  ['e01', 'e03'],
  ['e02', 'e09'],
  ['e02', 'e04'],
  ['e01', 'e14'],
  ['e01', 'e19'],
  ['e09', 'e05'],
  ['e09', 'e06'],
  ['e09', 'e07'],
  ['e09', 'e08'],
  ['e09', 'e10'],
  ['e09', 'e11'],
  ['e09', 'e12'],
  ['e09', 'e13'],
  ['e14', 'e15'],
  ['e14', 'e16'],
  ['e14', 'e17'],
  ['e14', 'e18'],
  ['e19', 'e20'],
  ['e19', 'e21'],
  ['e19', 'e22'],
  ['e19', 'e23'],
  ['e19', 'e24'],
  ['e19', 'e25'],
];

function moraleColor(morale: number, status: Employee['status']): string {
  if (status === 'fired') return '#64748b';
  if (status === 'quit') return '#78716c';
  if (morale >= 68) return '#10b981';
  if (morale >= 48) return '#f59e0b';
  return '#f43f5e';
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
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const employeesRef = useRef(employees);
  const arcsRef = useRef(arcs);
  const selectedRef = useRef(selectedId);
  const hoveredRef = useRef(hoveredId);
  const xrayRef = useRef(xrayMode);

  employeesRef.current = employees;
  arcsRef.current = arcs;
  selectedRef.current = selectedId;
  hoveredRef.current = hoveredId;
  xrayRef.current = xrayMode;

  const getNodeCoords = (emp: Employee, w: number, h: number, timeSec: number) => {
    const idx = parseInt(emp.id.slice(1), 10) || 1;
    const isGone = emp.status === 'fired' || emp.status === 'quit';
    const driftAmp = isGone ? 0 : 2.6;
    const dx = Math.sin(timeSec * 0.9 + idx * 1.7) * driftAmp;
    const dy = Math.cos(timeSec * 0.75 + idx * 2.1) * driftAmp;
    return {
      x: emp.anchorX * w + dx,
      y: emp.anchorY * h + dy,
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let animId = 0;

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
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const timeSec = nowMs / 1000;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Background + subtle dot grid
      ctx.fillStyle = '#090b10';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
      const step = 28;
      for (let gx = step; gx < w; gx += step) {
        for (let gy = step; gy < h; gy += step) {
          ctx.fillRect(gx, gy, 1.2, 1.2);
        }
      }

      // 2. Department zones
      for (const z of DEPT_ZONES) {
        const zx = z.x * w;
        const zy = z.y * h;
        const zw = z.w * w;
        const zh = z.h * h;

        ctx.fillStyle = z.bg;
        ctx.strokeStyle = z.stroke;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(zx, zy, zw, zh, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(z.label, zx + 12, zy + 17);
      }

      // Compute live node positions
      const emps = employeesRef.current;
      const posMap = new Map<string, { x: number; y: number; emp: Employee }>();
      for (const emp of emps) {
        const coords = getNodeCoords(emp, w, h, timeSec);
        posMap.set(emp.id, { ...coords, emp });
      }

      // 3. Structural org edges
      ctx.lineWidth = 1;
      for (const [a, b] of ORG_EDGES) {
        const pa = posMap.get(a);
        const pb = posMap.get(b);
        if (!pa || !pb) continue;
        const dim =
          pa.emp.status === 'fired' ||
          pa.emp.status === 'quit' ||
          pb.emp.status === 'fired' ||
          pb.emp.status === 'quit';
        ctx.strokeStyle = dim
          ? 'rgba(71, 85, 105, 0.09)'
          : 'rgba(148, 163, 184, 0.13)';
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      // 4. Animated message arcs
      const activeArcs = arcsRef.current;
      const pulsingIds = new Map<string, { color: string; intensity: number }>();

      for (const arc of activeArcs) {
        const elapsed = nowMs - arc.createdAt;
        if (elapsed < 0 || elapsed > arc.durationMs) continue;
        const t = elapsed / arc.durationMs;
        const from = posMap.get(arc.fromId);
        const to = posMap.get(arc.toId);
        if (!from || !to) continue;

        const color = CHANNEL_COLORS[arc.channel] ?? '#38bdf8';
        pulsingIds.set(arc.fromId, { color, intensity: Math.max(0, 1 - t) });
        if (t > 0.55) {
          pulsingIds.set(arc.toId, { color, intensity: Math.sin(((t - 0.55) / 0.45) * Math.PI) });
        }

        // Control point for curved Bezier arc
        const mx = (from.x + to.x) / 2;
        const my = (from.y + to.y) / 2;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dist = Math.hypot(dx, dy) || 1;
        const curve = Math.min(75, dist * 0.24);
        const cx = mx - (dy / dist) * curve;
        const cy = my + (dx / dist) * curve;

        // Draw faded arc path
        const alpha = Math.sin(t * Math.PI) * 0.55;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = arc.action === 'slack_theater' ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.quadraticCurveTo(cx, cy, to.x, to.y);
        ctx.stroke();

        // Draw moving comet particle along quadratic Bezier
        const u = Math.min(1, t * 1.15);
        const inv = 1 - u;
        const px = inv * inv * from.x + 2 * inv * u * cx + u * u * to.x;
        const py = inv * inv * from.y + 2 * inv * u * cy + u * u * to.y;

        ctx.globalAlpha = Math.sin(t * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(px, py, arc.action === 'slack_theater' ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 5. Employee nodes
      for (const emp of emps) {
        const pos = posMap.get(emp.id);
        if (!pos) continue;

        const isGone = emp.status === 'fired' || emp.status === 'quit';
        const isSelected = selectedRef.current === emp.id;
        const isHovered = hoveredRef.current === emp.id;
        const pulse = pulsingIds.get(emp.id);

        const baseRadius = emp.department === 'Leadership' ? 17 : 14;
        const color = moraleColor(emp.morale, emp.status);

        // Slack Visibility Halo (outer dashed/translucent aura)
        if (!isGone && xrayRef.current) {
          const haloRadius = baseRadius + 4 + (emp.visibility / 100) * 14;
          const isHighTheater = emp.visibility - emp.output >= 22;
          ctx.save();
          ctx.strokeStyle = isHighTheater
            ? 'rgba(244, 114, 182, 0.5)'
            : 'rgba(56, 189, 248, 0.32)';
          ctx.lineWidth = isHighTheater ? 1.6 : 1.1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, haloRadius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Active message pulse ring
        if (pulse && !isGone) {
          ctx.save();
          ctx.strokeStyle = pulse.color;
          ctx.globalAlpha = pulse.intensity * 0.75;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, baseRadius + 4 + (1 - pulse.intensity) * 18, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Selection / Hover ring
        if (isSelected || isHovered) {
          ctx.save();
          ctx.strokeStyle = isSelected ? '#ffffff' : 'rgba(226, 232, 240, 0.5)';
          ctx.lineWidth = isSelected ? 2.2 : 1.4;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, baseRadius + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Core circle fill
        ctx.save();
        ctx.globalAlpha = isGone ? 0.35 : 1;
        ctx.fillStyle = '#111622';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, baseRadius, 0, Math.PI * 2);
        ctx.fill();

        // Morale rim
        ctx.strokeStyle = color;
        ctx.lineWidth = emp.status === 'promoted' ? 3 : 2.2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, baseRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Hidden Actual Output inner fill wedge / core glow in X-Ray mode
        if (xrayRef.current && !isGone) {
          const outRatio = Math.max(0.1, emp.output / 100);
          ctx.fillStyle = color;
          ctx.globalAlpha = 0.28 + outRatio * 0.45;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, Math.max(3, (baseRadius - 3.5) * outRatio), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Initials inside node
        const initials = emp.name
          .split(' ')
          .map((p) => p[0])
          .slice(0, 2)
          .join('');
        ctx.save();
        ctx.fillStyle = isGone ? 'rgba(148, 163, 184, 0.45)' : '#f8fafc';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials, pos.x, pos.y + 0.5);
        ctx.restore();

        // First name below node
        const firstName = emp.name.split(' ')[0];
        ctx.save();
        ctx.fillStyle = isGone ? 'rgba(148, 163, 184, 0.4)' : 'rgba(226, 232, 240, 0.88)';
        ctx.font = '500 10.5px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(firstName, pos.x, pos.y + baseRadius + 13);
        ctx.restore();

        // Live status badge (PROMOTED / QUIT / FIRED)
        if (emp.status !== 'active') {
          const badgeText = emp.status.toUpperCase();
          const badgeBg =
            emp.status === 'promoted'
              ? '#059669'
              : emp.status === 'quit'
              ? '#d97706'
              : '#e11d48';
          ctx.save();
          ctx.font = '700 8.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(badgeText).width + 10;
          const bx = pos.x - tw / 2;
          const by = pos.y - baseRadius - 17;
          ctx.fillStyle = badgeBg;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 13, 4);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, pos.x, by + 6.8);
          ctx.restore();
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
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const w = rect.width;
    const h = rect.height;

    let closest: { id: string; dist: number } | null = null;
    for (const emp of employees) {
      const ex = emp.anchorX * w;
      const ey = emp.anchorY * h;
      const dist = Math.hypot(x - ex, y - ey);
      if (dist <= 24 && (!closest || dist < closest.dist)) {
        closest = { id: emp.id, dist };
      }
    }
    return closest ? closest.id : null;
  };

  const selectedEmployee = employees.find((e) => e.id === selectedId) ?? null;

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-[#090b10]">
      <canvas
        ref={canvasRef}
        className={`block h-full w-full ${hoveredId ? 'cursor-pointer' : 'cursor-default'}`}
        onMouseMove={(e) => setHoveredId(findHitEmployee(e.clientX, e.clientY))}
        onMouseLeave={() => setHoveredId(null)}
        onClick={(e) => {
          const hit = findHitEmployee(e.clientX, e.clientY);
          onSelectEmployee(hit === selectedId ? null : hit);
        }}
      />

      {/* Top-Left Minimal Legend & X-Ray Toggle */}
      <div className="pointer-events-auto absolute top-3 left-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-800/80 bg-[#0d111a]/85 px-2.5 py-1.5 backdrop-blur-md">
        <button
          onClick={() => setXrayMode((v) => !v)}
          className={`flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium transition ${
            xrayMode
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
              : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
          }`}
          title="Toggle Output Core vs. Slack Visibility Halo overlay"
        >
          {xrayMode ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          <span>X-Ray: Core=Output · Ring=Slack</span>
        </button>

        <div className="h-3.5 w-px bg-slate-800" />

        <div className="flex items-center gap-2.5 text-[10px] font-mono text-slate-400">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            High Morale
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Strained
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            Burnout
          </span>
        </div>
      </div>

      {/* Bottom-Left Channel Arc Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-3 rounded-lg border border-slate-800/70 bg-[#0d111a]/80 px-2.5 py-1 text-[10px] font-mono text-slate-400 backdrop-blur-md">
        <span className="text-slate-500">ARCS:</span>
        <span className="flex items-center gap-1 text-sky-400">
          <span className="h-1.5 w-3 rounded-full bg-sky-400" />
          #general
        </span>
        <span className="flex items-center gap-1 text-violet-400">
          <span className="h-1.5 w-3 rounded-full bg-violet-400" />
          #eng
        </span>
        <span className="flex items-center gap-1 text-emerald-400">
          <span className="h-1.5 w-3 rounded-full bg-emerald-400" />
          #sales
        </span>
        <span className="flex items-center gap-1 text-orange-400">
          <span className="h-1.5 w-3 rounded-full bg-orange-400" />
          #watercooler
        </span>
        <span className="ml-1 text-slate-500">· Click any node to inspect</span>
      </div>

      {/* Floating Employee X-Ray Inspector Card */}
      {selectedEmployee && (
        <div className="pointer-events-auto absolute bottom-12 left-3 w-80 rounded-xl border border-slate-700/80 bg-[#0e131f]/95 p-3.5 shadow-2xl backdrop-blur-xl">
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
