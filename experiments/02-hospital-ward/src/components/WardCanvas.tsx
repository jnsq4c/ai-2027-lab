import React, { useEffect, useRef } from 'react';
import type { BedState, ShiftType, StaffMember, VisualArc, WardKpis } from '../types';
import {
  FLOORPLAN_HEIGHT,
  FLOORPLAN_WIDTH,
  WARD_ZONES,
  getBedRect,
} from '../engine/floorplan';

interface WardCanvasProps {
  staff: StaffMember[];
  beds: BedState[];
  arcs: VisualArc[];
  kpis: WardKpis;
  shift: ShiftType;
  clockMinutes: number; // 0..719 within shift
  xrayMode: boolean;
  selectedStaffId: string | null;
  onSelectStaff: (id: string | null) => void;
}

const ESI_COLORS: Record<number, { bg: string; border: string; text: string }> = {
  1: { bg: 'rgba(239, 68, 68, 0.24)', border: '#ef4444', text: '#fca5a5' },
  2: { bg: 'rgba(249, 115, 22, 0.20)', border: '#f97316', text: '#fdba74' },
  3: { bg: 'rgba(234, 179, 8, 0.16)', border: '#eab308', text: '#fde047' },
  4: { bg: 'rgba(56, 189, 248, 0.14)', border: '#38bdf8', text: '#7dd3fc' },
  5: { bg: 'rgba(148, 163, 184, 0.12)', border: '#64748b', text: '#cbd5e1' },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export const WardCanvas: React.FC<WardCanvasProps> = ({
  staff,
  beds,
  arcs,
  kpis,
  shift,
  clockMinutes,
  xrayMode,
  selectedStaffId,
  onSelectStaff,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ staff, beds, arcs, kpis, shift, clockMinutes, xrayMode, selectedStaffId });
  stateRef.current = { staff, beds, arcs, kpis, shift, clockMinutes, xrayMode, selectedStaffId };

  useEffect(() => {
    let rafId = 0;
    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const parent = canvas.parentElement;
        if (parent) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const rect = parent.getBoundingClientRect();
          const targetW = Math.max(320, Math.floor(rect.width));
          const targetH = Math.max(240, Math.floor(rect.height));
          if (canvas.width !== Math.floor(targetW * dpr) || canvas.height !== Math.floor(targetH * dpr)) {
            canvas.width = Math.floor(targetW * dpr);
            canvas.height = Math.floor(targetH * dpr);
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            const { staff: curStaff, beds: curBeds, arcs: curArcs, kpis: curKpis, shift: curShift, xrayMode: xray, selectedStaffId: selId } = stateRef.current;
            ctx.save();
            ctx.scale(dpr, dpr);

            // Background with subtle Day / Night ambient shift tone
            const isNight = curShift === 'NIGHT';
            ctx.fillStyle = xray ? '#040914' : isNight ? '#060a14' : '#0a111d';
            ctx.fillRect(0, 0, targetW, targetH);

            // Compute uniform fit transform for 1200x760 floorplan
            const scale = Math.min(targetW / FLOORPLAN_WIDTH, targetH / FLOORPLAN_HEIGHT);
            const offsetX = (targetW - FLOORPLAN_WIDTH * scale) / 2;
            const offsetY = (targetH - FLOORPLAN_HEIGHT * scale) / 2;

            ctx.translate(offsetX, offsetY);
            ctx.scale(scale, scale);

            // Subtle architectural blueprint grid
            ctx.strokeStyle = xray
              ? 'rgba(56, 189, 248, 0.07)'
              : isNight
              ? 'rgba(30, 58, 138, 0.14)'
              : 'rgba(148, 163, 184, 0.06)';
            ctx.lineWidth = 1;
            for (let gx = 0; gx <= FLOORPLAN_WIDTH; gx += 40) {
              ctx.beginPath();
              ctx.moveTo(gx, 0);
              ctx.lineTo(gx, FLOORPLAN_HEIGHT);
              ctx.stroke();
            }
            for (let gy = 0; gy <= FLOORPLAN_HEIGHT; gy += 40) {
              ctx.beginPath();
              ctx.moveTo(0, gy);
              ctx.lineTo(FLOORPLAN_WIDTH, gy);
              ctx.stroke();
            }

            const pulse = 0.5 + 0.5 * Math.sin(now / 360);

            // 1. Draw hospital rooms / zones
            for (const z of WARD_ZONES) {
              drawRoundedRect(ctx, z.x, z.y, z.w, z.h, 12);
              if (xray) {
                ctx.fillStyle = z.isAdminBlind
                  ? 'rgba(245, 158, 11, 0.07)'
                  : z.isPrivateBackchannel
                  ? 'rgba(16, 185, 129, 0.06)'
                  : 'rgba(15, 23, 42, 0.72)';
              } else {
                ctx.fillStyle = isNight ? 'rgba(11, 18, 32, 0.88)' : 'rgba(15, 23, 42, 0.78)';
              }
              ctx.fill();

              ctx.save();
              if (z.isAdminBlind) {
                ctx.setLineDash([7, 5]);
                ctx.strokeStyle = xray ? '#f59e0b' : 'rgba(245, 158, 11, 0.55)';
                ctx.lineWidth = xray ? 2.2 : 1.5;
              } else {
                ctx.strokeStyle = xray ? `${z.accent}88` : 'rgba(71, 85, 105, 0.55)';
                ctx.lineWidth = 1.4;
              }
              ctx.stroke();
              ctx.restore();

              // Top accent bar
              ctx.fillStyle = z.accent;
              ctx.fillRect(z.x + 12, z.y, 44, 3);

              // Room title & subtitle
              ctx.fillStyle = '#f1f5f9';
              ctx.font = '700 13px "JetBrains Mono", monospace';
              ctx.fillText(z.label, z.x + 14, z.y + 23);

              ctx.fillStyle = z.isAdminBlind ? '#fbbf24' : '#94a3b8';
              ctx.font = '500 10.5px "Inter", sans-serif';
              ctx.fillText(z.subtitle, z.x + 14, z.y + 39);

              // Special room details
              if (z.id === 'triage') {
                const waitPts = Math.max(2, Math.min(18, Math.round(curKpis.edWaitMinutes / 5.5)));
                ctx.fillStyle = 'rgba(249, 115, 22, 0.14)';
                drawRoundedRect(ctx, z.x + 14, z.y + 52, z.w - 28, 52, 8);
                ctx.fill();
                ctx.fillStyle = '#fdba74';
                ctx.font = '600 10px "JetBrains Mono", monospace';
                ctx.fillText(`WAITING QUEUE: ${waitPts} PTS  ·  WAIT ${curKpis.edWaitMinutes}m`, z.x + 24, z.y + 70);
                // Waiting room patient dots
                for (let i = 0; i < waitPts; i++) {
                  const dx = z.x + 28 + (i % 12) * 22;
                  const dy = z.y + 88 + Math.floor(i / 12) * 12;
                  ctx.beginPath();
                  ctx.arc(dx, dy, 4, 0, Math.PI * 2);
                  ctx.fillStyle = i < 3 ? '#f97316' : '#94a3b8';
                  ctx.fill();
                }
                if (curKpis.diversionActive) {
                  ctx.fillStyle = `rgba(239, 68, 68, ${0.22 + pulse * 0.25})`;
                  drawRoundedRect(ctx, z.x + 14, z.y + 112, z.w - 28, 26, 6);
                  ctx.fill();
                  ctx.fillStyle = '#fca5a5';
                  ctx.font = '700 10.5px "JetBrains Mono", monospace';
                  ctx.fillText('! EMS AMBULANCE DIVERSION WARNING', z.x + 24, z.y + 129);
                }
              }

              if (z.id === 'admin_suite') {
                // Admin EHR Dashboard Box showing what CFO a01 sees vs is blind to
                ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
                drawRoundedRect(ctx, z.x + 14, z.y + 52, z.w - 28, 66, 8);
                ctx.fill();
                ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.fillStyle = '#fbbf24';
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.fillText('CFO EHR DASHBOARD (OFFICIAL ONLY)', z.x + 22, z.y + 68);
                ctx.fillStyle = '#e2e8f0';
                ctx.font = '500 10.5px "JetBrains Mono", monospace';
                ctx.fillText(
                  `MARGIN: ${curKpis.operatingMarginPct >= 0 ? '+' : ''}${curKpis.operatingMarginPct.toFixed(1)}%   LWBS: ${curKpis.lwbsPct.toFixed(1)}%`,
                  z.x + 22,
                  z.y + 86
                );
                ctx.fillStyle = curKpis.nearMissesUnreported > 0 ? '#f87171' : '#34d399';
                ctx.fillText(
                  `HIDDEN FROM CFO: ${curKpis.nearMissesUnreported} NEAR-MISSES`,
                  z.x + 22,
                  z.y + 104
                );
              }

              if (z.id === 'nurse_station') {
                // Central desk console
                ctx.fillStyle = isNight ? 'rgba(16, 185, 129, 0.13)' : 'rgba(30, 41, 59, 0.85)';
                drawRoundedRect(ctx, z.x + 140, z.y + 62, 224, 52, 10);
                ctx.fill();
                ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
                ctx.lineWidth = 1.2;
                ctx.stroke();
                ctx.fillStyle = '#6ee7b7';
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.fillText('CENTRAL DESK · PYXIS · HANDOFF', z.x + 158, z.y + 84);
                ctx.fillStyle = '#94a3b8';
                ctx.font = '500 10px "JetBrains Mono", monospace';
                ctx.fillText(`RATIO 1:${curKpis.rnRatio.toFixed(1)} · ${isNight ? 'NIGHT 19-07' : 'DAY 07-19'}`, z.x + 178, z.y + 101);
              }

              if (z.id === 'pharmacy') {
                ctx.fillStyle = 'rgba(168, 85, 247, 0.12)';
                drawRoundedRect(ctx, z.x + 14, z.y + 54, z.w - 28, 42, 8);
                ctx.fill();
                ctx.fillStyle = '#d8b4fe';
                ctx.font = '600 10px "JetBrains Mono", monospace';
                ctx.fillText(
                  `MED INTERCEPTS: ${curKpis.medicationInterceptsTotal}  ·  VETOES: ${curKpis.safetyVetoesTotal}`,
                  z.x + 24,
                  z.y + 79
                );
              }

              if (z.id === 'acute_med') {
                const totalOccBeds = Math.min(24, Math.max(12, Math.round((curKpis.bedOccupancyPct / 100) * 24)));
                const obsOcc = Math.max(0, Math.min(8, totalOccBeds - 14));
                ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
                drawRoundedRect(ctx, z.x + z.w - 318, z.y + 10, 304, 24, 6);
                ctx.fill();
                ctx.fillStyle = '#7dd3fc';
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.fillText(
                  `WARD CENSUS: ${totalOccBeds}/24 BEDS · OBS 17–24: ${obsOcc}/8 OCC`,
                  z.x + z.w - 308,
                  z.y + 26
                );
              }
            }

            // X-Ray Admin Blindness Wall between Admin Suite & Clinical Floor
            if (xray) {
              ctx.save();
              ctx.setLineDash([10, 6]);
              ctx.strokeStyle = `rgba(245, 158, 11, ${0.6 + pulse * 0.4})`;
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.moveTo(873, 18);
              ctx.lineTo(873, 234);
              ctx.lineTo(1184, 234);
              ctx.stroke();
              ctx.restore();
            }

            // 2. Draw Beds 1-4 (Trauma) and Beds 5-16 (Acute Med)
            for (const bed of curBeds) {
              const r = getBedRect(bed.id);
              const style = ESI_COLORS[bed.acuity] || ESI_COLORS[3];
              drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 8);
              ctx.fillStyle = bed.occupied ? style.bg : 'rgba(15, 23, 42, 0.45)';
              ctx.fill();
              ctx.strokeStyle = bed.occupied ? style.border : 'rgba(51, 65, 85, 0.5)';
              ctx.lineWidth = bed.hasNearMissAlert && xray ? 2.2 : 1.1;
              ctx.stroke();

              // Bed ID + ESI Badge
              ctx.fillStyle = '#f8fafc';
              ctx.font = '700 11px "JetBrains Mono", monospace';
              ctx.fillText(bed.label, r.x + 8, r.y + 18);

              if (bed.occupied) {
                ctx.fillStyle = style.text;
                ctx.font = '700 9.5px "JetBrains Mono", monospace';
                ctx.fillText(`ESI-${bed.acuity}`, r.x + r.w - 42, r.y + 18);

                // Minimal ECG / Bed silhouette
                ctx.strokeStyle = bed.zone === 'trauma_bays' ? '#f87171' : '#38bdf8';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                const wy = r.y + r.h * 0.56;
                const wx0 = r.x + 10;
                const wx1 = r.x + r.w - 10;
                const mid = (wx0 + wx1) / 2;
                ctx.moveTo(wx0, wy);
                ctx.lineTo(mid - 14, wy);
                ctx.lineTo(mid - 8, wy - (bed.acuity === 1 ? 12 : 7));
                ctx.lineTo(mid - 2, wy + 5);
                ctx.lineTo(mid + 4, wy - 4);
                ctx.lineTo(mid + 10, wy);
                ctx.lineTo(wx1, wy);
                ctx.stroke();

                if (bed.boarding) {
                  ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
                  drawRoundedRect(ctx, r.x + 8, r.y + r.h - 24, 62, 16, 4);
                  ctx.fill();
                  ctx.fillStyle = '#fcd34d';
                  ctx.font = '700 8.5px "JetBrains Mono", monospace';
                  ctx.fillText('BOARDING', r.x + 14, r.y + r.h - 13);
                }

                // Contagion aura on bed in X-Ray mode
                if (xray && bed.respiratoryContagion) {
                  ctx.beginPath();
                  ctx.arc(r.x + r.w - 16, r.y + r.h - 16, 6 + pulse * 4, 0, Math.PI * 2);
                  ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
                  ctx.lineWidth = 1.6;
                  ctx.stroke();
                  ctx.fillStyle = '#fb7185';
                  ctx.font = '700 8px "JetBrains Mono", monospace';
                  ctx.fillText('RSV', r.x + r.w - 25, r.y + r.h - 13);
                }

                // Unreported near-miss marker in X-Ray mode
                if (xray && bed.hasNearMissAlert) {
                  ctx.fillStyle = `rgba(239, 68, 68, ${0.28 + pulse * 0.35})`;
                  drawRoundedRect(ctx, r.x + 8, r.y + 26, r.w - 16, 18, 4);
                  ctx.fill();
                  ctx.fillStyle = '#fecaca';
                  ctx.font = '700 8.5px "JetBrains Mono", monospace';
                  ctx.fillText('! UNREPORTED NM', r.x + 12, r.y + 38);
                }
              } else {
                ctx.fillStyle = '#475569';
                ctx.font = '500 9.5px "JetBrains Mono", monospace';
                ctx.fillText('EVS CLEAN', r.x + 8, r.y + 36);
              }
            }

            // 3. Draw animated Shift Handoff / Safety Veto / Contagion Arcs
            for (const arc of curArcs) {
              const alpha = Math.max(0.12, arc.ttl / arc.maxTtl);
              const midX = (arc.fromX + arc.toX) / 2;
              const midY = Math.min(arc.fromY, arc.toY) - 38;
              ctx.save();
              ctx.globalAlpha = alpha;
              ctx.strokeStyle = arc.color;
              ctx.lineWidth = arc.kind === 'safety_veto' ? 3 : 2.2;
              if (arc.kind === 'handoff') ctx.setLineDash([6, 4]);
              ctx.beginPath();
              ctx.moveTo(arc.fromX, arc.fromY);
              ctx.quadraticCurveTo(midX, midY, arc.toX, arc.toY);
              ctx.stroke();

              // Moving particle along arc
              const t = 1 - arc.ttl / arc.maxTtl;
              const px = (1 - t) * (1 - t) * arc.fromX + 2 * (1 - t) * t * midX + t * t * arc.toX;
              const py = (1 - t) * (1 - t) * arc.fromY + 2 * (1 - t) * t * midY + t * t * arc.toY;
              ctx.beginPath();
              ctx.arc(px, py, 4.5, 0, Math.PI * 2);
              ctx.fillStyle = arc.color;
              ctx.fill();

              // Compact arc label
              ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
              const lw = ctx.measureText(arc.label).width + 12;
              drawRoundedRect(ctx, midX - lw / 2, midY - 12, lw, 16, 4);
              ctx.fill();
              ctx.fillStyle = arc.color;
              ctx.font = '700 9px "JetBrains Mono", monospace';
              ctx.fillText(arc.label, midX - lw / 2 + 6, midY - 1);
              ctx.restore();
            }

            // 4. Draw 24 Staff Tokens
            for (const member of curStaff) {
              const isDeparted = member.status === 'resigned' || member.status === 'contract_ended';
              if (isDeparted) continue;

              const isOnShift = member.department === 'Admin' ? !isNight : member.assignedShift === curShift || member.shiftPref === 'rotating';
              const isSickOut = member.infectionState === 'sick_ooo';
              const isPresenteeism = member.infectionState === 'sick_working_presenteeism';
              const isExposed = member.infectionState === 'exposed';
              const isSelected = member.id === selId;

              ctx.save();
              ctx.globalAlpha = isSickOut ? 0.32 : isOnShift ? 1 : 0.45;

              // X-Ray hidden fatigue heat halo & contagion ring
              if (xray) {
                if (member.fatigue >= 65) {
                  const rFat = 19 + pulse * 6;
                  ctx.beginPath();
                  ctx.arc(member.x, member.y, rFat, 0, Math.PI * 2);
                  ctx.fillStyle =
                    member.fatigue >= 80
                      ? 'rgba(239, 68, 68, 0.28)'
                      : 'rgba(245, 158, 11, 0.22)';
                  ctx.fill();
                }
                if (isPresenteeism || isExposed) {
                  const rInf = 22 + pulse * 10;
                  ctx.beginPath();
                  ctx.arc(member.x, member.y, rInf, 0, Math.PI * 2);
                  ctx.strokeStyle = isPresenteeism ? '#f43f5e' : '#fb923c';
                  ctx.lineWidth = isPresenteeism ? 2.4 : 1.4;
                  ctx.setLineDash([4, 3]);
                  ctx.stroke();
                  ctx.setLineDash([]);
                }
              } else if (isPresenteeism) {
                // Subtle warning pulse even outside X-Ray
                ctx.beginPath();
                ctx.arc(member.x, member.y, 18 + pulse * 4, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
                ctx.lineWidth = 1.6;
                ctx.stroke();
              }

              // Selection highlight ring
              if (isSelected) {
                ctx.beginPath();
                ctx.arc(member.x, member.y, 20, 0, Math.PI * 2);
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2.4;
                ctx.stroke();
              }

              // Avatar circle
              ctx.beginPath();
              ctx.arc(member.x, member.y, 14, 0, Math.PI * 2);
              ctx.fillStyle = '#0f172a';
              ctx.fill();
              ctx.strokeStyle = member.avatarColor;
              ctx.lineWidth = member.isAdminBlindBoundary ? 3 : 2.2;
              ctx.stroke();

              // Initials
              ctx.fillStyle = '#f8fafc';
              ctx.font = '700 10px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(member.initials, member.x, member.y + 0.5);

              // Name & Fatigue/Status sub-pill
              ctx.font = '600 9px "Inter", sans-serif';
              ctx.fillStyle = isSelected ? '#ffffff' : '#cbd5e1';
              ctx.fillText(member.shortName, member.x, member.y + 22);

              if (xray) {
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle =
                  member.fatigue >= 80 ? '#f87171' : member.fatigue >= 62 ? '#fbbf24' : '#34d399';
                ctx.fillText(
                  isPresenteeism ? `SICK·F${Math.round(member.fatigue)}` : `F${Math.round(member.fatigue)} L${member.switchingCost}`,
                  member.x,
                  member.y - 20
                );
              } else if (isSickOut) {
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = '#f87171';
                ctx.fillText('SICK OOO', member.x, member.y - 19);
              }

              // Active speech bubble
              if (member.lastSpeech && (member.speechTicksLeft || 0) > 0) {
                const txt =
                  member.lastSpeech.length > 42
                    ? `${member.lastSpeech.slice(0, 39)}...`
                    : member.lastSpeech;
                ctx.font = '500 9.5px "Inter", sans-serif';
                const tw = Math.min(230, ctx.measureText(txt).width + 16);
                const bx = Math.max(12, Math.min(FLOORPLAN_WIDTH - tw - 12, member.x - tw / 2));
                const by = Math.max(12, member.y - 46);
                drawRoundedRect(ctx, bx, by, tw, 22, 6);
                ctx.fillStyle = 'rgba(2, 6, 23, 0.94)';
                ctx.fill();
                ctx.strokeStyle = member.avatarColor;
                ctx.lineWidth = 1.2;
                ctx.stroke();
                ctx.fillStyle = '#f8fafc';
                ctx.textAlign = 'left';
                ctx.fillText(txt, bx + 8, by + 11.5);
              }

              ctx.restore();
            }

            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FLOORPLAN_WIDTH, rect.height / FLOORPLAN_HEIGHT);
    const offsetX = (rect.width - FLOORPLAN_WIDTH * scale) / 2;
    const offsetY = (rect.height - FLOORPLAN_HEIGHT * scale) / 2;
    const fx = (e.clientX - rect.left - offsetX) / scale;
    const fy = (e.clientY - rect.top - offsetY) / scale;

    let closest: StaffMember | null = null;
    let bestDist = 24;
    for (const s of staff) {
      if (s.status === 'resigned' || s.status === 'contract_ended') continue;
      const d = Math.hypot(s.x - fx, s.y - fy);
      if (d < bestDist) {
        bestDist = d;
        closest = s;
      }
    }
    onSelectStaff(closest ? closest.id : null);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      className="w-full h-full block cursor-pointer"
      aria-label="Metro General ER 24-bed ward floorplan"
    />
  );
};
