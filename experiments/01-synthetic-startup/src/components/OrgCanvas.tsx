import React, { useEffect, useRef, useState } from 'react';
import {
  CatalystCard,
  CrmDeal,
  DirectMessage,
  Employee,
  LifecycleToast,
  MessageArc,
  OfficePresenceCounts,
  PlaybackSpeed,
  RepoState,
  ScenarioId,
  SimClock,
} from '../types';
import {
  AlertTriangle,
  Award,
  Briefcase,
  CheckCircle2,
  Eye,
  EyeOff,
  FastForward,
  GitPullRequest,
  HelpCircle,
  Lock,
  LogOut,
  MapPin,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CharacterSpriteSet,
  loadSpriteAtlas,
  SpriteAtlas,
} from '../pixel/spriteAtlas';
import {
  createOfficeWorldState,
  EmoteOrWhisper,
  OfficeWorldState,
  roleRowForDepartment,
  SPRITES2_ROLE_MAP,
  stepOfficeWorld,
  syncWorldWithSimulation,
} from '../pixel/agentSim';
import { Facing, ZONE_OVERLAY_LABELS } from '../pixel/officeWaypoints';
import { InfoTooltip } from './InfoTooltip';

const CAREER_STAGE_LABELS: Record<Employee['careerStage'], string> = {
  early: 'Early-Career',
  mid: 'Mid-Level',
  senior: 'Senior',
  staff: 'Staff',
  exec: 'Executive',
};

interface OrgCanvasProps {
  employees: Employee[];
  arcs: MessageArc[];
  directMessages: DirectMessage[];
  deals: CrmDeal[];
  repo: RepoState;
  toasts: LifecycleToast[];
  selectedId: string | null;
  onSelectEmployee: (id: string | null) => void;
  simClock: SimClock;
  scenarioId: ScenarioId;
  isPlaying: boolean;
  isFinished?: boolean;
  speed: PlaybackSpeed;
  scenarioLabel: string;
  activeCatalyst?: CatalystCard | null;
  activeCount?: number;
  simMode?: 'demo' | 'live';
  isFallbackDemo?: boolean;
  isPausedOverlay?: boolean;
  onTogglePlay?: () => void;
  onStepSlower?: () => void;
  onStepFaster?: () => void;
  onSetSpeed?: (speed: PlaybackSpeed) => void;
  onReset?: () => void;
  compactMode?: 'portrait' | 'landscape' | false;
  /** Incremented by App on explicit simulation resets / scenario switches */
  runGeneration?: number;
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

/**
 * Draws a crisp 16-bit pixel whisper/gossip bubble above sprites having private DM or desk-side gossip.
 */
function drawPixelWhisperBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  emoteH: number,
  dpr: number
) {
  const w = Math.round(emoteH * 1.15);
  const h = Math.round(emoteH * 0.78);
  const x = Math.round(cx - w / 2);
  const y = Math.round(topY - h - 4 * dpr);
  const px = Math.max(1, Math.round(dpr));

  // Dark pixel border + soft violet bubble interior
  ctx.fillStyle = '#1E1B4B';
  ctx.fillRect(x - px, y, w + px * 2, h);
  ctx.fillRect(x, y - px, w, h + px * 2);
  ctx.fillStyle = '#EDE9FE';
  ctx.fillRect(x, y, w, h);
  // Subtle lavender bottom shadow
  ctx.fillStyle = '#C4B5FD';
  ctx.fillRect(x, y + h - px * 2, w, px * 2);
  // Speech pointer
  ctx.fillStyle = '#1E1B4B';
  ctx.fillRect(Math.round(cx - px * 2), y + h, px * 4, px * 2);
  ctx.fillRect(Math.round(cx - px), y + h + px * 2, px * 2, px);
  ctx.fillStyle = '#C4B5FD';
  ctx.fillRect(Math.round(cx - px), y + h, px * 2, px);

  // Three crisp purple ellipsis dots (...) for whispering/gossip
  const dotSize = Math.max(2, Math.round(h * 0.22));
  const dotY = Math.round(y + h * 0.42);
  ctx.fillStyle = '#7C3AED';
  ctx.fillRect(Math.round(cx - dotSize * 2.2), dotY, dotSize, dotSize);
  ctx.fillRect(Math.round(cx - dotSize * 0.5), dotY, dotSize, dotSize);
  ctx.fillRect(Math.round(cx + dotSize * 1.2), dotY, dotSize, dotSize);
}

/**
 * Computes smooth atmospheric Day/Night tint and night intensity [0..1]
 * from continuous hour [0..24].
 */
function getDayNightLighting(hour: number): {
  tintColor: string;
  nightFactor: number;
} {
  if (hour >= 21.0 || hour < 5.0) {
    return { tintColor: 'rgba(11, 18, 46, 0.54)', nightFactor: 1.0 };
  }
  if (hour >= 5.0 && hour < 8.0) {
    const t = (hour - 5.0) / 3.0;
    if (t < 0.5) {
      const k = t * 2;
      const r = Math.round(11 + k * (225 - 11));
      const g = Math.round(18 + k * (135 - 18));
      const b = Math.round(46 + k * (92 - 46));
      const a = 0.54 - k * 0.34;
      return { tintColor: `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`, nightFactor: 1 - k * 0.65 };
    } else {
      const k = (t - 0.5) * 2;
      const a = 0.2 * (1 - k);
      return {
        tintColor: `rgba(255, 195, 128, ${a.toFixed(3)})`,
        nightFactor: Math.max(0, 0.35 * (1 - k)),
      };
    }
  }
  if (hour >= 8.0 && hour < 17.0) {
    return { tintColor: 'rgba(0, 0, 0, 0)', nightFactor: 0 };
  }
  if (hour >= 17.0 && hour < 19.0) {
    const k = (hour - 17.0) / 2.0;
    const r = Math.round(255 - k * (255 - 185));
    const g = Math.round(160 - k * (160 - 82));
    const b = Math.round(92 + k * (120 - 92));
    const a = 0.04 + k * 0.24;
    return { tintColor: `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`, nightFactor: k * 0.45 };
  }
  const k = (hour - 19.0) / 2.0;
  const r = Math.round(185 - k * (185 - 11));
  const g = Math.round(82 - k * (82 - 18));
  const b = Math.round(120 - k * (120 - 46));
  const a = 0.28 + k * 0.26;
  return { tintColor: `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`, nightFactor: 0.45 + k * 0.55 };
}

export const OrgCanvas: React.FC<OrgCanvasProps> = ({
  employees,
  arcs,
  directMessages,
  deals,
  repo,
  toasts,
  selectedId,
  onSelectEmployee,
  simClock,
  scenarioId,
  isPlaying,
  isFinished = false,
  speed,
  activeCatalyst,
  activeCount,
  simMode = 'demo',
  isFallbackDemo = false,
  isPausedOverlay = false,
  onTogglePlay,
  onStepSlower,
  onStepFaster,
  onSetSpeed,
  onReset,
  compactMode = false,
  runGeneration = 0,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [xrayMode, setXrayMode] = useState(true);
  const [showZoneLabels, setShowZoneLabels] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [atlasLoaded, setAtlasLoaded] = useState(false);
  const [atlasError, setAtlasError] = useState<string | null>(null);
  const [atlasAttempt, setAtlasAttempt] = useState(0);
  const [presence, setPresence] = useState<OfficePresenceCounts>({
    inOffice: 25,
    workingLate: 0,
    sick: 0,
    atHome: 0,
  });

  const employeesRef = useRef(employees);
  const arcsRef = useRef(arcs);
  const clockRef = useRef(simClock);
  const scenarioRef = useRef(scenarioId);
  const playingRef = useRef(isPlaying);
  const speedRef = useRef(speed);
  const selectedRef = useRef(selectedId);
  const hoveredRef = useRef(hoveredId);
  const xrayRef = useRef(xrayMode);
  const labelsRef = useRef(showZoneLabels);

  const atlasRef = useRef<SpriteAtlas | null>(null);
  const worldRef = useRef<OfficeWorldState | null>(null);
  const worldGenRef = useRef<number>(runGeneration);
  const drawRectCssRef = useRef<DrawRect>({ x: 0, y: 0, w: 960, h: 540 });

  employeesRef.current = employees;
  arcsRef.current = arcs;
  clockRef.current = simClock;
  scenarioRef.current = scenarioId;
  playingRef.current = isPlaying;
  speedRef.current = speed;
  selectedRef.current = selectedId;
  hoveredRef.current = hoveredId;
  xrayRef.current = xrayMode;
  labelsRef.current = showZoneLabels;

  // Reset the pixel office world exactly once on explicit scenario switch / reset
  useEffect(() => {
    if (worldGenRef.current !== runGeneration) {
      worldGenRef.current = runGeneration;
      worldRef.current = createOfficeWorldState(employeesRef.current);
    }
  }, [runGeneration]);

  useEffect(() => {
    let mounted = true;
    setAtlasError(null);
    loadSpriteAtlas()
      .then((atlas) => {
        if (!mounted) return;
        atlasRef.current = atlas;
        setAtlasLoaded(true);
        setAtlasError(null);
      })
      .catch((err) => {
        console.error('Failed to load pixel-art office assets:', err);
        if (!mounted) return;
        setAtlasError('Could not load pixel office artwork.');
      });
    return () => {
      mounted = false;
    };
  }, [atlasAttempt]);

  useEffect(() => {
    if (isPausedOverlay) return;

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    if (!worldRef.current) {
      worldRef.current = createOfficeWorldState(employeesRef.current);
    }

    let animId = 0;
    let lastMs = performance.now();
    let animTimeSec = 0;
    let lastPresenceSyncMs = 0;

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
      const animSpeedMult =
        speedRef.current === 60
          ? 4.0
          : speedRef.current === 20
          ? 3.2
          : speedRef.current === 5
          ? 2.4
          : speedRef.current === 2
          ? 1.75
          : 1.0;
      if (playingRef.current) {
        animTimeSec += dtSec * animSpeedMult;
      }
      const timeSec = animTimeSec;

      const emps = employeesRef.current;
      const activeArcs = arcsRef.current;
      const curClock = clockRef.current;

      syncWorldWithSimulation(
        world,
        emps,
        activeArcs,
        curClock,
        scenarioRef.current,
        speedRef.current,
        nowMs
      );
      if (playingRef.current) {
        stepOfficeWorld(world, emps, curClock, speedRef.current, dtSec, nowMs);
      }

      if (nowMs - lastPresenceSyncMs > 260) {
        lastPresenceSyncMs = nowMs;
        const p = world.presenceCounts;
        setPresence((prev) =>
          prev.inOffice === p.inOffice &&
          prev.workingLate === p.workingLate &&
          prev.sick === p.sick &&
          prev.atHome === p.atHome &&
          prev.onLeave === p.onLeave &&
          prev.disengaged === p.disengaged
            ? prev
            : { ...p }
        );
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.width;
      const ch = canvas.height;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#F3ECE0';
      ctx.fillRect(0, 0, cw, ch);

      if (!atlas) {
        ctx.restore();
        animId = requestAnimationFrame(render);
        return;
      }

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

      // 1. Draw office-bg.png directly
      ctx.drawImage(atlas.officeBg, ox, oy, drawW, drawH);

      type Renderable = { sortY: number; draw: () => void };
      const entities: Renderable[] = [];
      const emotesToDraw: Array<{
        x: number;
        topY: number;
        emote: EmoteOrWhisper;
        seed: number;
      }> = [];
      const activeDeskLights: Array<{ x: number; y: number; radius: number; warm: boolean }> = [];

      const charTargetH = drawH * 0.108;

      const drawSoftShadow = (sx: number, sy: number, rx: number, ry: number) => {
        ctx.save();
        ctx.fillStyle = 'rgba(30, 38, 46, 0.25)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      // 2. Visible Employees
      for (const emp of emps) {
        const ag = world.agents.get(emp.id);
        if (
          !ag ||
          ag.presence === 'off_site' ||
          ag.presence === 'sick_ooo' ||
          ag.presence === 'departed_company'
        ) {
          continue;
        }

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

        const isTypingAtDesk =
          !ag.isMoving &&
          (ag.activity === 'working' || ag.activity === 'staying_late');
        const walkBob = ag.isMoving
          ? Math.abs(Math.sin(timeSec * 11 + idNum)) * (drawH * 0.006)
          : isTypingAtDesk
          ? Math.sin(timeSec * 8 + idNum * 2.1) > 0.65
            ? drawH * 0.0022
            : 0
          : 0;

        const drawX = Math.round(sx - sw / 2);
        const drawY = Math.round(sy - sh - walkBob);

        const isSelected = selectedRef.current === emp.id;
        const isHovered = hoveredRef.current === emp.id;
        const isSlackActive = nowMs < ag.slackPulseUntil;
        const behindDesk = !ag.isMoving && ag.seatedBehindFurniture;

        if (
          !ag.isMoving &&
          (ag.activity === 'working' ||
            ag.activity === 'staying_late' ||
            ag.activity === 'sales_call' ||
            ag.activity === 'meeting' ||
            ag.activity === 'huddle')
        ) {
          activeDeskLights.push({
            x: sx,
            y: sy - sh * 0.45,
            radius: drawH * 0.11,
            warm: ag.activity !== 'working' && ag.activity !== 'staying_late',
          });
        }

        entities.push({
          sortY: sy,
          draw: () => {
            if (!behindDesk) {
              drawSoftShadow(sx, sy - drawH * 0.003, sw * 0.36, drawH * 0.012);
            }

            if (isSlackActive) {
              const pulse = 0.5 + 0.5 * Math.sin(timeSec * 10);
              ctx.save();
              ctx.strokeStyle =
                ag.slackChannel === 'DM'
                  ? `rgba(192, 132, 252, ${0.65 + pulse * 0.35})`
                  : ag.slackChannel === '#sales' || ag.slackChannel === '#deals'
                  ? `rgba(52, 211, 153, ${0.55 + pulse * 0.4})`
                  : ag.slackChannel === '#eng'
                  ? `rgba(167, 139, 250, ${0.55 + pulse * 0.4})`
                  : ag.slackChannel === '#watercooler'
                  ? `rgba(251, 146, 60, ${0.55 + pulse * 0.4})`
                  : `rgba(56, 189, 248, ${0.55 + pulse * 0.4})`;
              ctx.lineWidth = Math.max(1.5, 2 * dpr);
              const ringY = behindDesk ? drawY + sh * 0.65 : sy - drawH * 0.002;
              ctx.beginPath();
              ctx.ellipse(
                sx,
                ringY,
                sw * (0.46 + pulse * 0.12),
                drawH * (0.016 + pulse * 0.004),
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();
              ctx.restore();
            }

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
            ctx.imageSmoothingEnabled = false;
            if (behindDesk) {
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

            // Subtle X-Ray Output/Morale micro-bar beneath feet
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
              if (emp.visibility - emp.output >= 22) {
                ctx.fillStyle = '#F472B6';
                ctx.fillRect(bx + barW - barH, by, barH, barH);
              }
            }

            // Floating Status Badge (PROMOTED / LAID OFF / QUIT / QUIET-QUIT / RAMP / NEW HIRE)
            const badgeText =
              emp.status !== 'active'
                ? emp.status === 'fired'
                  ? 'LAID OFF'
                  : emp.status.toUpperCase()
                : emp.disengaged
                ? 'QUIET-QUIT'
                : (emp.onboardRampWeeksLeft ?? 0) > 0
                ? `RAMP W${5 - (emp.onboardRampWeeksLeft ?? 0)}/4`
                : emp.isNewHire && ag.activity === 'onboarding'
                ? 'NEW HIRE'
                : null;
            if (badgeText) {
              const bg =
                emp.status === 'promoted'
                  ? '#059669'
                  : emp.status === 'quit'
                  ? '#D97706'
                  : emp.status === 'fired'
                  ? '#B91C1C'
                  : emp.disengaged
                  ? '#6366F1'
                  : '#0284C7';
              const floatOff = Math.sin(timeSec * 4 + idNum) * (2 * dpr);
              ctx.font = `700 ${Math.round(9 * dpr)}px ui-monospace, monospace`;
              const tw = Math.ceil(ctx.measureText(badgeText).width) + Math.round(8 * dpr);
              const th = Math.round(14 * dpr);
              const bx = Math.max(
                ox + Math.round(4 * dpr),
                Math.min(Math.round(sx - tw / 2), ox + drawW - tw - Math.round(4 * dpr))
              );
              const by = Math.max(
                oy + Math.round(4 * dpr),
                Math.round(drawY - th - 4 * dpr + floatOff)
              );
              ctx.fillStyle = '#0F172A';
              ctx.fillRect(bx - 1, by - 1, tw + 2, th + 2);
              ctx.fillStyle = bg;
              ctx.fillRect(bx, by, tw, th);
              ctx.fillStyle = '#FFFFFF';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(badgeText, bx + tw / 2, by + th / 2);
            }

            // Clean Name/Activity/Lock-in tooltip on hover or selection (clamped inside canvas bounds)
            if (isHovered || isSelected) {
              const lockTag = emp.disengaged
                ? ` · Quiet-Quitting · ${emp.commuteMins}m commute · Lock-in ${emp.switchingCost}`
                : emp.visaLocked
                ? ` · Visa · ${emp.commuteMins}m commute · Lock-in ${emp.switchingCost}`
                : emp.caregiver
                ? ` · 5:15p Pickup · ${emp.commuteMins}m commute · Lock-in ${emp.switchingCost}`
                : ` · ${emp.commuteMins}m commute · Lock-in ${emp.switchingCost}`;
              const tag = `${emp.name.split(' ')[0]} (${emp.age}) · ${ag.lifeStatus}${lockTag}`;
              ctx.font = `600 ${Math.round(10 * dpr)}px Inter, system-ui, sans-serif`;
              const tw = Math.ceil(ctx.measureText(tag).width) + Math.round(12 * dpr);
              const th = Math.round(18 * dpr);
              const margin = Math.round(4 * dpr);
              const minX = ox + margin;
              const maxX = Math.max(minX, ox + drawW - tw - margin);
              const bx = Math.max(minX, Math.min(Math.round(sx - tw / 2), maxX));
              const preferredY = Math.round(sy + 7 * dpr);
              const maxY = Math.max(oy + margin, oy + drawH - th - margin);
              const by =
                preferredY > maxY
                  ? Math.max(oy + margin, Math.round(drawY - th - 4 * dpr))
                  : Math.max(oy + margin, preferredY);
              ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
              ctx.fillRect(bx, by, tw, th);
              ctx.strokeStyle = isSelected ? '#38BDF8' : 'rgba(148, 163, 184, 0.55)';
              ctx.lineWidth = Math.max(1, dpr * 0.75);
              ctx.strokeRect(bx, by, tw, th);
              ctx.fillStyle = '#F8FAFC';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(tag, bx + tw / 2, by + th / 2);
            }
          },
        });

        if (ag.emote) {
          emotesToDraw.push({
            x: sx,
            topY: drawY,
            emote: ag.emote,
            seed: idNum,
          });
        }
      }

      // 3. DoorDash Courier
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
            emote: 'lunch',
            seed: 99,
          });
        }
      }

      // 4. Office Dog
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

      // 5. Orange Tabby Office Cat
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

      entities.sort((a, b) => a.sortY - b.sortY);
      for (const ent of entities) {
        ent.draw();
      }

      // 6. Dynamic Day / Night Atmospheric Lighting + Warm Late-Night Desk/Vending Glows
      const { tintColor, nightFactor } = getDayNightLighting(curClock.hour);
      if (tintColor !== 'rgba(0, 0, 0, 0)') {
        ctx.save();
        ctx.fillStyle = tintColor;
        ctx.fillRect(ox, oy, drawW, drawH);

        if (nightFactor > 0.15) {
          ctx.globalCompositeOperation = 'lighter';
          const ambientFixtures = [
            { x: ox + 0.96 * drawW, y: oy + 0.27 * drawH, r: drawH * 0.13, col: `rgba(114, 228, 232, ${(0.22 * nightFactor).toFixed(3)})` },
            { x: ox + 0.87 * drawW, y: oy + 0.30 * drawH, r: drawH * 0.16, col: `rgba(255, 200, 120, ${(0.18 * nightFactor).toFixed(3)})` },
          ];
          for (const f of ambientFixtures) {
            const grad = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, f.r);
            grad.addColorStop(0, f.col);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
          }

          for (const light of activeDeskLights) {
            const grad = ctx.createRadialGradient(
              light.x,
              light.y,
              2,
              light.x,
              light.y,
              light.radius * 1.3
            );
            grad.addColorStop(
              0,
              light.warm
                ? `rgba(255, 214, 140, ${(0.44 * nightFactor).toFixed(3)})`
                : `rgba(114, 232, 245, ${(0.42 * nightFactor).toFixed(3)})`
            );
            grad.addColorStop(
              0.5,
              light.warm
                ? `rgba(255, 190, 105, ${(0.18 * nightFactor).toFixed(3)})`
                : `rgba(80, 190, 230, ${(0.16 * nightFactor).toFixed(3)})`
            );
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(light.x, light.y, light.radius * 1.3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 7. Draw Row 5 Pixel Emote Bubbles + Custom Whisper Bubbles ABOVE lighting
      const emoteH = drawH * 0.056;
      for (const em of emotesToDraw) {
        const floatY = Math.sin(timeSec * 5 + em.seed) * (2.2 * dpr);
        if (em.emote === 'whisper') {
          drawPixelWhisperBubble(ctx, em.x, em.topY + floatY, emoteH, dpr);
        } else {
          const sp = atlas.emotes[em.emote];
          const ew = emoteH * (sp.width / Math.max(1, sp.height));
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(
            sp,
            Math.round(em.x - ew / 2),
            Math.round(em.topY - emoteH - 2 * dpr + floatY),
            Math.round(ew),
            Math.round(emoteH)
          );
        }
      }

      // 8. Optional high-DPI zone overlay pills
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
  }, [isPausedOverlay]);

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
      if (
        !ag ||
        ag.presence === 'off_site' ||
        ag.presence === 'sick_ooo' ||
        ag.presence === 'departed_company'
      ) {
        continue;
      }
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
  const selectedAgent = selectedId ? worldRef.current?.agents.get(selectedId) ?? null : null;

  // Related artifacts for the selected employee inspector
  const selectedPrs = selectedEmployee
    ? repo.prs
        .filter((p) => p.authorId === selectedEmployee.id || p.reviewerId === selectedEmployee.id)
        .slice(0, 2)
    : [];
  const selectedDeals = selectedEmployee
    ? deals
        .filter(
          (d) =>
            d.ownerId === selectedEmployee.id &&
            d.stage !== 'Closed-Lost'
        )
        .slice(0, 2)
    : [];
  const selectedDms = selectedEmployee
    ? directMessages
        .filter(
          (dm) =>
            dm.senderId === selectedEmployee.id ||
            dm.participantIds.includes(selectedEmployee.id)
        )
        .slice(0, 2)
    : [];

  const totalMin = Math.floor(simClock.hour * 60);
  const h24 = Math.floor(totalMin / 60) % 24;
  const min = totalMin % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const liveClockStr = `${h12}:${min.toString().padStart(2, '0')} ${ampm} PST`;
  const displayedAgentCount =
    activeCount ??
    employees.filter((e) => e.status === 'active' || e.status === 'promoted').length;

  const isMobileCompact = Boolean(compactMode);
  const isPortrait = compactMode === 'portrait';
  const isLandscape = compactMode === 'landscape';
  const isTrueLive = simMode === 'live' && !isFallbackDemo;

  const statusPillLabel = isPlaying
    ? isMobileCompact
      ? isTrueLive
        ? 'LIVE'
        : 'REPLAY'
      : isTrueLive
      ? 'LIVE API'
      : isFallbackDemo
      ? 'DEMO FALLBACK'
      : 'REPLAYING'
    : isFinished
    ? isMobileCompact
      ? 'DONE'
      : 'COMPLETED'
    : 'PAUSED';

  const statusPillStyle = !isPlaying
    ? 'border-[#F2D69B] bg-[#FEF0D1] text-[#8C4A00]'
    : isTrueLive
    ? 'border-[#B2EAC4] bg-[#ECFDF2] text-[#15803D]'
    : isFallbackDemo
    ? 'border-[#F2D69B] bg-[#FEF0D1] text-[#8C4A00]'
    : 'border-[#DCD4FA] bg-[#EFEAFF] text-[#3B28A8]';

  const statusDotStyle = !isPlaying
    ? 'bg-[#D97706]'
    : isTrueLive
    ? 'animate-pulse bg-[#15803D]'
    : isFallbackDemo
    ? 'bg-[#D97706]'
    : 'bg-[#3B28A8]';

  return (
    <div
      className={`relative flex w-full flex-col overflow-hidden border border-[#E6DEC9] bg-[#FBF8F3] shadow-[var(--md-sys-elevation-1)] ${
        isLandscape
          ? 'h-full rounded-[20px] p-2'
          : isPortrait
          ? 'rounded-[20px] p-2'
          : 'h-full rounded-[28px] p-4'
      }`}
    >
      {/* Expressive Card Header Bar */}
      <div
        className={`flex shrink-0 items-center justify-between gap-3 ${
          isLandscape ? 'mb-1.5' : isPortrait ? 'mb-2' : 'mb-3'
        }`}
      >
        <div data-testid="office-header-left" className="min-w-0 flex-1 overflow-hidden">
          <div className="flex items-center gap-2">
            <h2
              className={`m3e-eyebrow truncate font-bold tracking-[0.07em] text-[#4C463E] ${
                isMobileCompact ? 'text-[11px]' : 'text-[12px]'
              }`}
            >
              {isMobileCompact
                ? `SF HQ · ${displayedAgentCount} AGENTS`
                : 'LIVE WORKPLACE SIMULATION · HEADQUARTERS'}
            </h2>
          </div>
          {!isMobileCompact && (
            <div className="mt-0.5 truncate text-[12px] font-medium text-[#635B51]">
              {displayedAgentCount} Autonomous AI Agents · San Francisco HQ
            </div>
          )}
        </div>

        <div data-testid="office-header-right" className="flex shrink-0 items-center gap-2">
          {/* Compact tonal canvas overlay toggles (X-Ray, Zones, Legend) */}
          {!isMobileCompact && (
            <div className="hidden items-center gap-1.5 sm:flex">
              <InfoTooltip
                asWrapper
                title="X-Ray Under-Foot Bars"
                content="Shows hidden agent metrics directly on the floor: bar width = Hidden Actual Output, bar color = Morale (green ≥68, amber 48–67, red <48), and a pink tip on the right marks a Politics Gap (Visibility − Output ≥ 22)."
              >
                <button
                  type="button"
                  onClick={() => setXrayMode((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                    xrayMode
                      ? 'border-[#DCD4FA] bg-[#EFEAFF] text-[#3B28A8]'
                      : 'border-[#CFC5B6] bg-[#F2ECE2] text-[#5C554C] hover:bg-[#EAE2D6]'
                  }`}
                >
                  {xrayMode ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>X-Ray</span>
                </button>
              </InfoTooltip>

              <InfoTooltip
                asWrapper
                title="Office Zone Labels"
                content="Toggles room and zone labels across the San Francisco HQ floorplan (Eng Desks, Boardroom, Phone Booths, Kitchen & Lounge)."
              >
                <button
                  type="button"
                  onClick={() => setShowZoneLabels((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                    showZoneLabels
                      ? 'border-[#B2EAC4] bg-[#DCFCE7] text-[#15803D]'
                      : 'border-[#CFC5B6] bg-[#F2ECE2] text-[#5C554C] hover:bg-[#EAE2D6]'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Zones</span>
                </button>
              </InfoTooltip>

              <InfoTooltip
                asWrapper
                title="Canvas Visual Legend"
                maxWidthClass="max-w-[300px]"
                content={
                  <ul className="space-y-1.5">
                    <li>
                      <span className="font-semibold text-[#1D1B20]">Pulse Rings:</span> Active Slack
                      chatter (cyan = #general, violet = #eng, green = #deals, orange = #watercooler,
                      purple = private DM).
                    </li>
                    <li>
                      <span className="font-semibold text-[#1D1B20]">Purple “...” Bubble:</span>{' '}
                      Private 1:1 DM or desk-side whisper (withheld from CEO Marcus Vance).
                    </li>
                    <li>
                      <span className="font-semibold text-[#1D1B20]">RAMP W1/4:</span> Brooks’s Law
                      4-week onboarding ramp for new hires before hitting target output.
                    </li>
                    <li>
                      <span className="font-semibold text-[#1D1B20]">QUIET-QUIT:</span> Low-morale
                      employee trapped by high switching cost.
                    </li>
                  </ul>
                }
              >
                <button
                  type="button"
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[#CFC5B6] bg-[#F2ECE2] px-2.5 text-[11px] font-semibold text-[#5C554C] transition hover:bg-[#EAE2D6] hover:text-[#1D1B20]"
                  aria-label="Canvas visual legend"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>Legend</span>
                </button>
              </InfoTooltip>
            </div>
          )}

          {/* Honest Mode Status & Workday Clock Pill */}
          <InfoTooltip
            asWrapper
            title="Office Presence & Clock"
            content={
              <div className="space-y-1">
                <div className="font-semibold text-[#1D1B20]">
                  {presence.inOffice} in office · {presence.workingLate} late · {presence.atHome}{' '}
                  remote/home · {presence.sick} OOO
                </div>
                <div>
                  Accelerated 24/7 workday clock — overnight hours and weekends fast-forward
                  automatically.
                </div>
                <div className="text-[#635B51]">
                  {isTrueLive
                    ? 'Running live Gemini API turns.'
                    : isFallbackDemo
                    ? 'Server GEMINI_API_KEY unavailable — serving local procedural fallback.'
                    : 'Playing pre-baked $0.00 Frontier Replay + procedural office bustle.'}
                </div>
              </div>
            }
          >
            <button
              type="button"
              className={`m3e-mono-num inline-flex items-center gap-1.5 rounded-full border font-bold transition ${
                isMobileCompact ? 'h-8 px-2.5 text-[11px]' : 'h-8 px-3 text-[11px]'
              } ${statusPillStyle}`}
            >
              <span
                className={`rounded-full ${
                  isMobileCompact ? 'h-1.5 w-1.5' : 'h-2 w-2'
                } ${statusDotStyle}`}
              />
              <span>{statusPillLabel}</span>
              <span className="opacity-50">·</span>
              <span>{isMobileCompact ? liveClockStr.replace(' PST', '') : liveClockStr}</span>
            </button>
          </InfoTooltip>
        </div>
      </div>

      {/* Concentric Rounded Inner Pixel-Art Office Viewport (100% unobstructed — controls docked below) */}
      <div
        ref={containerRef}
        data-testid="office-canvas-viewport"
        className={`relative select-none overflow-hidden border border-[#E2D8C7] bg-[#F3ECE0] ${
          isPortrait
            ? 'aspect-[16/9] w-full shrink-0 rounded-[12px]'
            : isLandscape
            ? 'min-h-0 flex-1 rounded-[12px]'
            : 'min-h-0 flex-1 rounded-[12px]'
        }`}
      >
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

        {/* Floating Lifecycle Event Toasts (Top-Left, warm M3 Expressive pills) */}
        {toasts.length > 0 && (
          <div
            className={`pointer-events-none absolute top-2 left-2 z-10 flex flex-col gap-1.5 ${
              isMobileCompact ? 'max-w-[230px]' : 'max-w-[320px]'
            }`}
          >
            {toasts.slice(0, isMobileCompact ? 1 : 3).map((t) => (
              <div
                key={t.id}
                role={t.employeeId ? 'button' : undefined}
                tabIndex={t.employeeId ? 0 : undefined}
                onClick={() => t.employeeId && onSelectEmployee(t.employeeId)}
                onKeyDown={(e) => {
                  if (t.employeeId && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectEmployee(t.employeeId);
                  }
                }}
                className={`group pointer-events-auto flex cursor-pointer items-start gap-2 rounded-2xl border shadow-md backdrop-blur-md transition hover:scale-[1.01] ${
                  isMobileCompact ? 'px-2.5 py-1.5' : 'px-3 py-2'
                } ${
                  t.kind === 'promotion' || t.kind === 'deal_won'
                    ? 'border-[#B2EAC4] bg-[#ECFDF2]/95 text-[#14532D]'
                    : t.kind === 'new_hire' || t.kind === 'leave'
                    ? 'border-[#DCD4FA] bg-[#F4F1FF]/95 text-[#24147A]'
                    : t.kind === 'incident' || t.kind === 'outbreak'
                    ? 'border-[#F6C5C5] bg-[#FDECEC]/95 text-[#7F1D1D]'
                    : t.kind === 'disengaged'
                    ? 'border-[#DCD4FA] bg-[#EFEAFF]/95 text-[#2E1E8A]'
                    : 'border-[#F2D69B] bg-[#FEF4DB]/95 text-[#6E3C00]'
                }`}
              >
                <span className="mt-0.5 shrink-0">
                  {t.kind === 'promotion' ? (
                    <Award className="h-3.5 w-3.5 text-[#15803D]" />
                  ) : t.kind === 'new_hire' ? (
                    <UserPlus className="h-3.5 w-3.5 text-[#3B28A8]" />
                  ) : t.kind === 'incident' || t.kind === 'outbreak' ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-[#B91C1C]" />
                  ) : t.kind === 'deal_won' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />
                  ) : (
                    <LogOut className="h-3.5 w-3.5 text-[#B45309]" />
                  )}
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-bold">{t.title}</span>
                    {!isMobileCompact && t.employeeId && (
                      <span className="shrink-0 text-[11px] font-semibold opacity-0 transition group-hover:opacity-80">
                        Inspect →
                      </span>
                    )}
                  </div>
                  {!isMobileCompact && (
                    <div className="mt-0.5 truncate text-[11px] opacity-85">{t.subtitle}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Single Clean Loading State or Asset Error Retry Fallback */}
        {!atlasLoaded && !atlasError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-full border border-[#E4DCCE] bg-[#FBF8F3]/95 px-4 py-2 font-mono text-[12px] font-semibold text-[#635B51] shadow-sm">
              Loading pixel office...
            </div>
          </div>
        )}
        {atlasError && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#F3ECE0]/90 p-4">
            <div className="flex max-w-xs flex-col items-center gap-2 rounded-2xl border border-[#F6C5C5] bg-[#FFFDF8] p-4 text-center shadow-md">
              <AlertTriangle className="h-5 w-5 text-[#B91C1C]" />
              <div className="text-[12px] font-semibold text-[#B91C1C]">{atlasError}</div>
              <button
                type="button"
                onClick={() => setAtlasAttempt((n) => n + 1)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#3B28A8] px-4 text-[12px] font-bold text-white transition hover:bg-[#312092]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}

        {/* Mobile Tap-Outside Backdrop Scrim for Employee Inspector */}
        {selectedEmployee && isMobileCompact && (
          <div
            className="fixed inset-0 z-30 bg-[#1D1B20]/35"
            aria-hidden="true"
            onClick={() => onSelectEmployee(null)}
          />
        )}

        {/* Floating Clickable Employee Inspector Card (Warm M3 Expressive Surface) */}
        {selectedEmployee && (
          <div
            className={`m3e-scroll pointer-events-auto select-text overflow-y-auto border border-[#E2D8C7] bg-[#FFFFFF]/98 text-[#1D1B20] shadow-[var(--md-sys-elevation-modal)] ${
              isLandscape
                ? 'fixed right-3 bottom-3 left-3 z-40 ml-auto max-h-[calc(100dvh-24px)] max-w-[440px] rounded-[24px] p-3'
                : isPortrait
                ? 'fixed right-3 bottom-3 left-3 z-40 max-h-[72dvh] rounded-[24px] p-3'
                : 'absolute bottom-4 left-4 z-30 max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-[380px] rounded-[28px] p-4'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="m3e-title text-[15px] font-bold text-[#1D1B20]">
                    {selectedEmployee.name}
                  </span>
                  <span className="m3e-mono-num text-[11px] font-semibold text-[#3B28A8]">
                    {selectedEmployee.handle}
                  </span>
                  <span className="m3e-mono-num rounded-full bg-[#F2ECE2] px-2 py-0.5 text-[11px] font-semibold text-[#5C554C]">
                    Age {selectedEmployee.age} · {CAREER_STAGE_LABELS[selectedEmployee.careerStage]}
                  </span>
                </div>
                <div className="mt-0.5 text-[12px] font-medium text-[#5C554C]">
                  {selectedEmployee.role} ·{' '}
                  <span className="text-[#635B51]">{selectedEmployee.department}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectEmployee(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#635B51] transition hover:bg-[#F2ECE2] hover:text-[#1D1B20]"
                aria-label="Close employee inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="m3e-mono-num rounded-full bg-[#F2ECE2] px-2 py-0.5 text-[11px] font-semibold text-[#4A443C]">
                {selectedEmployee.archetype}
              </span>
              {selectedAgent && (
                <span
                  className={`m3e-mono-num rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    selectedAgent.presence === 'sick_ooo'
                      ? 'bg-[#FDE8E8] text-[#B91C1C]'
                      : selectedAgent.activity === 'staying_late'
                      ? 'bg-[#FEF0D1] text-[#8C4A00]'
                      : selectedAgent.activity === 'desk_dropin' ||
                        selectedAgent.activity === 'huddle'
                      ? 'bg-[#EFEAFF] text-[#3B28A8]'
                      : selectedAgent.presence === 'off_site'
                      ? 'bg-[#EAE2D6] text-[#5C554C]'
                      : 'bg-[#DCFCE7] text-[#15803D]'
                  }`}
                >
                  {selectedAgent.lifeStatus}
                </span>
              )}
              {selectedEmployee.disengaged && selectedEmployee.status === 'active' && (
                <span className="m3e-mono-num rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[11px] font-bold text-[#3B28A8] ring-1 ring-[#3B28A8]/25">
                  QUIET-QUITTING (TRAPPED)
                </span>
              )}
              {(selectedEmployee.onboardRampWeeksLeft ?? 0) > 0 &&
                selectedEmployee.status === 'active' && (
                  <span className="m3e-mono-num rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[11px] font-bold text-[#3B28A8]">
                    RAMPING (WK {5 - (selectedEmployee.onboardRampWeeksLeft ?? 0)}/4 →{' '}
                    {selectedEmployee.targetOutput})
                  </span>
                )}
              {selectedEmployee.leaveUntilWeek &&
                simClock.week < selectedEmployee.leaveUntilWeek && (
                  <span className="m3e-mono-num rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[11px] font-bold text-[#3B28A8]">
                    ON LEAVE UNTIL W{selectedEmployee.leaveUntilWeek}
                  </span>
                )}
              {selectedEmployee.isNewHire && selectedEmployee.status === 'active' && (
                <span className="m3e-mono-num rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#15803D]">
                  NEW HIRE W{selectedEmployee.statusWeek ?? 1}
                </span>
              )}
              {selectedEmployee.flightRiskHinted &&
                selectedEmployee.status === 'active' &&
                !selectedEmployee.disengaged && (
                  <span className="m3e-mono-num rounded-full bg-[#FEF0D1] px-2 py-0.5 text-[11px] font-bold text-[#8C4A00]">
                    FLIGHT RISK ({Math.round(selectedEmployee.poachRisk ?? 65)}%)
                  </span>
                )}
              {selectedEmployee.status !== 'active' && (
                <span
                  className={`m3e-mono-num rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                    selectedEmployee.status === 'promoted'
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : selectedEmployee.status === 'quit'
                      ? 'bg-[#FEF0D1] text-[#8C4A00]'
                      : 'bg-[#FDE8E8] text-[#B91C1C]'
                  }`}
                >
                  {selectedEmployee.status === 'fired' ? 'LAID OFF' : selectedEmployee.status} W
                  {selectedEmployee.statusWeek}
                </span>
              )}
            </div>

            {/* Life-Stage & Switching Cost Lock-In Strip */}
            <div className="mt-3 rounded-[12px] border border-[#EAE1D3] bg-[#FBF8F3] p-3">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded-full bg-[#F2ECE2] px-2 py-0.5 font-semibold text-[#5C554C]">
                  Commute {selectedEmployee.commuteMins}m
                  {selectedEmployee.commuteMins >= 90 ? ' (Remote)' : ''}
                </span>
                {selectedEmployee.caregiver && (
                  <span className="rounded-full bg-[#FEF0D1] px-2 py-0.5 font-semibold text-[#8C4A00]">
                    Caregiver · 5:15p Pickup
                  </span>
                )}
                {selectedEmployee.visaLocked && (
                  <span className="rounded-full bg-[#FDE8E8] px-2 py-0.5 font-semibold text-[#B91C1C]">
                    Visa-Locked (H-1B/O-1)
                  </span>
                )}
                {selectedEmployee.vestingCliffWeek != null &&
                  selectedEmployee.vestingCliffWeek >= simClock.week && (
                    <InfoTooltip
                      asWrapper
                      title="1-Year Equity Vesting Cliff"
                      content={`Employee's first equity cliff vests in Week ${selectedEmployee.vestingCliffWeek}. Leaving before the cliff forfeits unvested equity, strongly raising switching cost until then.`}
                    >
                      <span className="inline-flex cursor-help items-center rounded-full bg-[#EFEAFF] px-2 py-0.5 font-semibold text-[#3B28A8]">
                        Equity Cliff W{selectedEmployee.vestingCliffWeek}
                      </span>
                    </InfoTooltip>
                  )}
              </div>
              <div className="mt-2">
                <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
                  <span className="inline-flex items-center gap-1 text-[#635B51]">
                    <span>Personal Switching Cost</span>
                    <InfoTooltip
                      title="Personal Switching Cost (0–100)"
                      label="Explain Personal Switching Cost"
                      content="Retention friction derived from visa sponsorship lock-in, caregiver schedule, proximity to equity cliff, age, and seniority. High lock-in causes unhappy employees to stay and quiet-quit rather than resign."
                    />
                  </span>
                  <span
                    className={
                      selectedEmployee.switchingCost >= 60
                        ? 'font-bold text-[#3B28A8]'
                        : selectedEmployee.switchingCost <= 30
                        ? 'font-bold text-[#8C4A00]'
                        : 'font-semibold text-[#1D1B20]'
                    }
                  >
                    {selectedEmployee.switchingCost}/100{' '}
                    {selectedEmployee.switchingCost >= 60
                      ? '(High Lock-In)'
                      : selectedEmployee.switchingCost <= 30
                      ? '(Mobile)'
                      : '(Moderate)'}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAE2D6]">
                  <div
                    className={`h-full rounded-full ${
                      selectedEmployee.switchingCost >= 60
                        ? 'bg-[#3B28A8]'
                        : selectedEmployee.switchingCost <= 30
                        ? 'bg-[#D97706]'
                        : 'bg-[#635B51]'
                    }`}
                    style={{
                      width: `${Math.max(4, Math.min(100, selectedEmployee.switchingCost))}%`,
                    }}
                  />
                </div>
              </div>
              {(selectedEmployee.allies.length > 0 || selectedEmployee.rivals.length > 0) && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-[#E6DEC9] pt-2 font-mono text-[11px]">
                  <span className="truncate font-medium text-[#15803D]">
                    Allies: {selectedEmployee.allies.slice(0, 4).join(' ') || '—'}
                  </span>
                  <span className="truncate font-medium text-[#B91C1C]">
                    Rivals: {selectedEmployee.rivals.slice(0, 3).join(' ') || '—'}
                  </span>
                </div>
              )}
            </div>

            {/* Live Current Task */}
            {selectedEmployee.currentTask &&
              selectedEmployee.status !== 'fired' &&
              selectedEmployee.status !== 'quit' && (
                <div className="mt-3 rounded-[12px] border border-[#DCD4FA] bg-[#F4F1FF] p-3">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-bold uppercase tracking-wider text-[#3B28A8]">
                      Current Task
                    </span>
                    <span className="m3e-mono-num font-bold text-[#3B28A8]">
                      {Math.round(selectedEmployee.currentTask.progress)}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-[12px] font-semibold leading-[1.45] text-[#1D1B20]">
                    {selectedEmployee.currentTask.title}
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E1DAFB]">
                    <div
                      className="h-full rounded-full bg-[#3B28A8] transition-all duration-300"
                      style={{
                        width: `${Math.max(4, Math.min(100, selectedEmployee.currentTask.progress))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

            {/* Core Metrics */}
            <div className="mt-3 space-y-2">
              <MetricRow
                label="Hidden Actual Output"
                value={Math.round(selectedEmployee.output)}
                barClass="bg-[#15803D]"
                tooltip={{
                  title: 'Hidden Actual Output (0–100)',
                  content:
                    'True shipped engineering, product, or revenue impact. Completely hidden from CEO Marcus Vance during normal reviews — only revealed when Blind Output Audit is active.',
                }}
              />
              <MetricRow
                label="Slack Visibility"
                value={Math.round(selectedEmployee.visibility)}
                barClass="bg-[#3B28A8]"
              />
              <MetricRow
                label="Morale / Energy"
                value={Math.round(selectedEmployee.morale)}
                barClass={
                  selectedEmployee.morale >= 68
                    ? 'bg-[#15803D]'
                    : selectedEmployee.morale >= 48
                    ? 'bg-[#D97706]'
                    : 'bg-[#B91C1C]'
                }
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between rounded-[12px] bg-[#F2ECE2] px-3 py-2 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1 text-[#5C554C]">
                <span>Politics Gap (Vis − Out)</span>
                <InfoTooltip
                  title="Politics Gap (Visibility − Output)"
                  label="Explain Politics Gap"
                  content="Slack Visibility minus Hidden Actual Output. Positive (+) = louder on Slack than actual shipped output; negative (−) = quiet high-output builder."
                />
              </span>
              <span
                className={
                  selectedEmployee.visibility - selectedEmployee.output > 15
                    ? 'font-bold text-[#B91C1C]'
                    : selectedEmployee.output - selectedEmployee.visibility > 15
                    ? 'font-bold text-[#15803D]'
                    : 'font-semibold text-[#1D1B20]'
                }
              >
                {selectedEmployee.visibility - selectedEmployee.output > 0 ? '+' : ''}
                {Math.round(selectedEmployee.visibility - selectedEmployee.output)}
              </span>
            </div>

            {selectedEmployee.statusReason && (
              <div className="mt-2.5 rounded-[12px] border border-[#E6DEC9] bg-[#FBF8F3] p-2.5 text-[12px] leading-[1.45] text-[#4A443C]">
                {selectedEmployee.statusReason}
              </div>
            )}

            {/* Linked PRs / Deals / Deliverables */}
            {(selectedPrs.length > 0 ||
              selectedDeals.length > 0 ||
              (selectedEmployee.recentDeliverables?.length ?? 0) > 0) && (
              <div className="mt-3 border-t border-[#EAE1D3] pt-2.5">
                <div className="mb-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#635B51]">
                  Active Work · PRs &amp; Deals
                </div>
                <div className="space-y-1.5">
                  {selectedPrs.map((pr) => (
                    <div
                      key={pr.id}
                      className="flex items-center justify-between gap-2 text-[12px] text-[#1D1B20]"
                    >
                      <span className="flex min-w-0 items-center gap-1 truncate">
                        <GitPullRequest className="h-3.5 w-3.5 shrink-0 text-[#3B28A8]" />
                        <span className="truncate">
                          #{pr.number} {pr.repo}: {pr.title}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] uppercase text-[#635B51]">
                        {pr.status}
                      </span>
                    </div>
                  ))}
                  {selectedDeals.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 text-[12px] text-[#1D1B20]"
                    >
                      <span className="flex min-w-0 items-center gap-1 truncate">
                        <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                        <span className="truncate">
                          {d.account} (${Math.round(d.valueUsd / 1000)}k)
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-[#15803D]">
                        {d.stage}
                      </span>
                    </div>
                  ))}
                  {(selectedEmployee.recentDeliverables ?? []).slice(0, 2).map((del) => (
                    <div key={del.id} className="truncate text-[11px] font-medium text-[#15803D]">
                      ✓ {del.summary}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Public Slack */}
            {selectedEmployee.recentLogs.length > 0 && (
              <div className="mt-3 border-t border-[#EAE1D3] pt-2.5">
                <div className="mb-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#635B51]">
                  Recent Public Slack
                </div>
                <div className="space-y-1.5">
                  {selectedEmployee.recentLogs.slice(0, 2).map((log, i) => (
                    <div key={i} className="text-[12px] leading-[1.45] text-[#3D3832]">
                      <span className="font-mono text-[11px] font-semibold text-[#3B28A8]">
                        W{log.week} {log.channel}
                      </span>{' '}
                      {log.message}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* God's-Eye Private DMs (CEO-BLIND) */}
            {selectedDms.length > 0 && (
              <div className="mt-3 rounded-[12px] border border-[#F2D69B] bg-[#FEF4DB] p-3">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-wider text-[#8C4A00]">
                  <span className="flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    Private DMs (Observer Only)
                  </span>
                  <span>CEO-BLIND</span>
                </div>
                <div className="space-y-1.5">
                  {selectedDms.map((dm) => (
                    <div key={dm.id} className="text-[12px] leading-[1.45] text-[#4A2D00]">
                      <span className="font-mono text-[11px] font-semibold text-[#8C4A00]">
                        [{dm.threadLabel}] {dm.senderName.split(' ')[0]}:
                      </span>{' '}
                      “{dm.message}”
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Docked Bottom Control Bar (Cleanly below canvas — zero occlusion of office floor or desks) */}
      <div
        data-testid="office-docked-controls"
        className={`flex shrink-0 items-center gap-3 ${
          isLandscape
            ? 'mt-1.5 justify-center'
            : isPortrait
            ? 'mt-2 justify-center'
            : 'mt-3 justify-between'
        }`}
      >
        {/* Weekly Catalyst Pill (Desktop left slot with strict min-w-0 truncation so it never overlaps playback controls) */}
        {!isMobileCompact && (
          <div data-testid="office-catalyst-slot" className="min-w-0 flex-1 overflow-hidden">
            {activeCatalyst ? (
              <InfoTooltip
                asWrapper
                className="min-w-0 max-w-full"
                title={`Week ${simClock.week} Catalyst · ${activeCatalyst.deck} Deck`}
                content={
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[#1D1B20]">{activeCatalyst.title}</div>
                    <div>
                      <span className="font-semibold text-[#3B28A8]">Trigger:</span>{' '}
                      {activeCatalyst.trigger}
                    </div>
                    <div>
                      <span className="font-semibold text-[#3B28A8]">Expected Ripple:</span>{' '}
                      {activeCatalyst.ripple}
                    </div>
                  </div>
                }
              >
                <button
                  type="button"
                  className="inline-flex h-9 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-[#E4DCCE] bg-[#F2ECE2] px-3 text-[12px] font-semibold text-[#3D3832] transition hover:border-[#CFC5B6] hover:bg-[#EAE2D6]"
                >
                  <span className="shrink-0 font-mono text-[11px] font-bold text-[#3B28A8]">
                    W{simClock.week} Catalyst
                  </span>
                  <span className="shrink-0 text-[#635B51]">·</span>
                  <span className="truncate">{activeCatalyst.title}</span>
                </button>
              </InfoTooltip>
            ) : (
              <span className="inline-flex h-9 items-center rounded-full border border-[#E4DCCE] bg-[#F2ECE2] px-3 text-[12px] font-medium text-[#635B51]">
                San Francisco HQ · Floor 4
              </span>
            )}
          </div>
        )}

        {/* Docked Material 3 Expressive Playback Toolbar */}
        <div
          data-testid="office-playback-toolbar"
          className={`flex shrink-0 items-center rounded-full border border-[#E4DCCE] bg-[#FFFDF8] shadow-xs ${
            isLandscape
              ? 'gap-0.5 px-1.5 py-0.5'
              : isPortrait
              ? 'gap-0.5 px-2 py-1'
              : 'gap-1 px-2 py-1'
          }`}
        >
          <InfoTooltip
            asWrapper
            content={speed <= 1 ? 'Already at minimum 1x speed' : 'Slow down playback speed'}
          >
            <button
              type="button"
              onClick={onStepSlower}
              disabled={speed <= 1}
              className={`flex items-center justify-center rounded-full text-[#3D3832] transition hover:bg-[#F2ECE2] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${
                isPortrait ? 'h-9 w-9' : 'h-8 w-8'
              }`}
              aria-label="Slower playback"
            >
              <Rewind className="h-4 w-4 fill-current" />
            </button>
          </InfoTooltip>

          <InfoTooltip
            asWrapper
            content={isPlaying ? 'Pause simulation' : isFinished ? 'Replay from Week 1' : 'Resume simulation'}
          >
            <button
              type="button"
              onClick={onTogglePlay}
              className={`flex items-center justify-center rounded-full bg-[#EFEAFF] text-[#3B28A8] transition hover:bg-[#E2D9FF] active:scale-95 ${
                isPortrait ? 'h-9 w-9' : 'h-8 w-8'
              }`}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>
          </InfoTooltip>

          <InfoTooltip
            asWrapper
            content="Step faster through simulation speeds (1x → 2x → 5x → 20x → 60x)"
          >
            <button
              type="button"
              onClick={onStepFaster}
              disabled={speed >= 60}
              className={`flex items-center justify-center rounded-full text-[#3D3832] transition hover:bg-[#F2ECE2] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
                isPortrait ? 'h-9 w-9' : 'h-8 w-8'
              }`}
              aria-label="Faster playback (up to 60x)"
            >
              <FastForward className="h-4 w-4 fill-current" />
            </button>
          </InfoTooltip>

          <div className="mx-1 h-4 w-px bg-[#CFC5B6]" />

          {/* Tactile 1x / 2x Speed Pill Toggle */}
          <div className="flex items-center gap-0.5 rounded-full bg-[#F2ECE2] p-0.5">
            <InfoTooltip asWrapper content="Normal 1x real-time workday pacing">
              <button
                type="button"
                onClick={() => onSetSpeed?.(1)}
                className={`m3e-mono-num rounded-full px-2.5 text-[11px] font-bold transition ${
                  isPortrait ? 'h-8' : 'h-7'
                } ${
                  speed === 1
                    ? 'bg-white text-[#1D1B20] shadow-xs'
                    : 'text-[#635B51] hover:text-[#1D1B20]'
                }`}
              >
                1x
              </button>
            </InfoTooltip>
            <InfoTooltip
              asWrapper
              content={
                speed > 2
                  ? `Fast-forwarding at ${speed}x (click to return to 2x)`
                  : 'Toggle 2x playback speed'
              }
            >
              <button
                type="button"
                onClick={() => onSetSpeed?.(speed === 2 ? 1 : 2)}
                className={`m3e-mono-num rounded-full px-2.5 text-[11px] font-bold transition ${
                  isPortrait ? 'h-8' : 'h-7'
                } ${
                  speed >= 2
                    ? 'bg-[#3B28A8] text-white shadow-xs'
                    : 'text-[#635B51] hover:text-[#1D1B20]'
                }`}
              >
                {speed > 2 ? `${speed}x` : '2x'}
              </button>
            </InfoTooltip>
          </div>

          {onReset && (
            <InfoTooltip asWrapper content="Reset current scenario back to Week 1">
              <button
                type="button"
                onClick={onReset}
                className={`ml-0.5 flex items-center justify-center rounded-full text-[#635B51] transition hover:bg-[#F2ECE2] hover:text-[#1D1B20] active:scale-95 ${
                  isPortrait ? 'h-9 w-9' : 'h-8 w-8'
                }`}
                aria-label="Reset simulation to Week 1"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </InfoTooltip>
          )}
        </div>
      </div>
    </div>
  );
};

const MetricRow: React.FC<{
  label: string;
  value: number;
  barClass: string;
  tooltip?: { title: string; content: string };
}> = ({ label, value, barClass, tooltip }) => (
  <div>
    <div className="mb-0.5 flex items-center justify-between text-[11px]">
      <span className="inline-flex items-center gap-1 font-medium text-[#5C554C]">
        <span>{label}</span>
        {tooltip && (
          <InfoTooltip
            title={tooltip.title}
            label={`Explain ${label}`}
            content={tooltip.content}
          />
        )}
      </span>
      <span className="m3e-mono-num font-bold text-[#1D1B20]">{value}</span>
    </div>
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAE2D6]">
      <div
        className={`h-full rounded-full transition-all duration-300 ${barClass}`}
        style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
      />
    </div>
  </div>
);
