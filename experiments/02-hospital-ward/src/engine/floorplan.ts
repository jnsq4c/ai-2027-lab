import type { WardZoneId } from '../types';

export const FLOORPLAN_WIDTH = 1200;
export const FLOORPLAN_HEIGHT = 760;

export interface ZoneRect {
  id: WardZoneId;
  label: string;
  subtitle: string;
  x: number;
  y: number;
  w: number;
  h: number;
  accent: string;
  isAdminBlind?: boolean;
  isPrivateBackchannel?: boolean;
}

export const WARD_ZONES: ZoneRect[] = [
  {
    id: 'triage',
    label: 'TRIAGE INTAKE',
    subtitle: 'Ambulance Bay · ESI 1–5 Queue',
    x: 22,
    y: 22,
    w: 320,
    h: 204,
    accent: '#f97316',
  },
  {
    id: 'trauma_bays',
    label: 'TRAUMA BAYS 1–4',
    subtitle: 'Level-1 Resuscitation · High Acuity',
    x: 360,
    y: 22,
    w: 504,
    h: 204,
    accent: '#ef4444',
  },
  {
    id: 'admin_suite',
    label: 'ADMIN SUITE',
    subtitle: 'CFO EHR Dashboard ONLY · Blind to Backchannel',
    x: 882,
    y: 22,
    w: 296,
    h: 204,
    accent: '#f59e0b',
    isAdminBlind: true,
  },
  {
    id: 'pharmacy',
    label: 'PHARMACY / MEDS',
    subtitle: 'Pyxis Vault · Clinical Safety Veto',
    x: 22,
    y: 244,
    w: 320,
    h: 172,
    accent: '#a855f7',
  },
  {
    id: 'nurse_station',
    label: 'CENTRAL NURSE STATION',
    subtitle: '07:00/19:00 Handoffs · Observer Backchannel',
    x: 360,
    y: 244,
    w: 504,
    h: 172,
    accent: '#10b981',
    isPrivateBackchannel: true,
  },
  {
    id: 'break_room',
    label: 'BREAK ROOM / LOCKERS',
    subtitle: 'Shift Recovery · Off-Record Venting',
    x: 882,
    y: 244,
    w: 296,
    h: 172,
    accent: '#64748b',
    isPrivateBackchannel: true,
  },
  {
    id: 'acute_med',
    label: 'ACUTE MED BEDS 5–16',
    subtitle: 'Telemetry · Sepsis Bundles · Inpatient Boarding Holds',
    x: 22,
    y: 434,
    w: 1156,
    h: 304,
    accent: '#38bdf8',
  },
];

export const ZONE_MAP: Record<WardZoneId, ZoneRect> = Object.fromEntries(
  WARD_ZONES.map((z) => [z.id, z])
) as Record<WardZoneId, ZoneRect>;

export function getZoneAnchor(zoneId: WardZoneId, slotSeed: number): { x: number; y: number } {
  const z = ZONE_MAP[zoneId] || ZONE_MAP.nurse_station;
  const cols = zoneId === 'acute_med' ? 6 : 3;
  const col = slotSeed % cols;
  const row = Math.floor(slotSeed / cols) % 3;
  const padX = 48;
  const padTop = 64;
  const padBottom = 34;
  const usableW = Math.max(40, z.w - padX * 2);
  const usableH = Math.max(40, z.h - padTop - padBottom);
  const x = z.x + padX + (cols > 1 ? (col / (cols - 1)) * usableW : usableW / 2);
  const y = z.y + padTop + (row / 2) * usableH;
  return { x, y };
}

export function getBedRect(bedId: number): { x: number; y: number; w: number; h: number } {
  if (bedId >= 1 && bedId <= 4) {
    const z = ZONE_MAP.trauma_bays;
    const idx = bedId - 1;
    const gap = 10;
    const padX = 14;
    const w = (z.w - padX * 2 - gap * 3) / 4;
    return {
      x: z.x + padX + idx * (w + gap),
      y: z.y + 52,
      w,
      h: z.h - 66,
    };
  }
  // Acute Med Beds 5..16 (6 columns x 2 rows)
  const z = ZONE_MAP.acute_med;
  const idx = Math.max(0, Math.min(11, bedId - 5));
  const col = idx % 6;
  const row = Math.floor(idx / 6);
  const gapX = 12;
  const gapY = 12;
  const padX = 16;
  const topY = z.y + 50;
  const w = (z.w - padX * 2 - gapX * 5) / 6;
  const h = (z.h - 66 - gapY) / 2;
  return {
    x: z.x + padX + col * (w + gapX),
    y: topY + row * (h + gapY),
    w,
    h,
  };
}
