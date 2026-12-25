#!/usr/bin/env python3
"""
Track 2: v2 Pixel-Art Expansion Pack Generator
Generates into public/assets/v2-pack/:
  1. Time-of-Day Office Variants derived cleanly from public/assets/office-bg.png:
     - office-bg-morning.png (crisp 9 AM sunlight)
     - office-bg-golden.png  (4:30 PM warm amber)
     - office-bg-crunch.png  (late-night cool monitor glow + dim overheads)
  2. Pixel-Art Emote Sheet (24x24 transparent icons, 5 frames = 120x24):
     - emotes.png + emotes.json
  3. Employee Inspector Portraits (128x128 crisp 16-bit nearest-neighbor busts):
     - portraits/e01.png .. portraits/e25.png + portraits/manifest.json
"""

import colorsys
import json
import math
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "public" / "assets"
OUT_DIR = ASSETS_DIR / "v2-pack"
PORTRAITS_DIR = OUT_DIR / "portraits"

OUT_DIR.mkdir(parents=True, exist_ok=True)
PORTRAITS_DIR.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# 1. Time-of-Day Office Variants (Deterministic NumPy/Pillow Lighting Grade)
# ---------------------------------------------------------------------------
def build_time_of_day_variants():
    src_path = ASSETS_DIR / "office-bg.png"
    img = Image.open(src_path).convert("RGB")
    arr = np.asarray(img, dtype=np.float32) / 255.0
    h, w, _ = arr.shape

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn = xx / w
    yn = yy / h

    # Luminance & strict exterior sky-pane detection mask (excludes interior walls & floor)
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    in_window_zone = (
        ((xn > 0.115) & (xn < 0.352) & (yn < 0.215))
        | ((xn > 0.625) & (xn < 0.790) & (yn < 0.215))
        | ((xn > 0.825) & (xn < 0.985) & (yn < 0.215))
        | ((xn < 0.088) & (yn < 0.34))
    )
    # Sky panes are distinctly cool cyan/blue-white (blue channel noticeably higher than red)
    is_sky = in_window_zone & (lum > 0.58) & ((arr[:, :, 2] - arr[:, :, 0]) > 0.045)
    sky_mask = is_sky.astype(np.float32)

    # Diagonal morning/afternoon sunbeam mask from left & top-left windows
    beam_diag = np.clip(1.0 - np.abs((xn * 1.15 - yn * 0.55) - 0.12) * 3.0, 0.0, 1.0)
    left_sun = np.clip(1.0 - xn * 1.45, 0.0, 1.0) * np.clip(1.0 - np.abs(yn - 0.32) * 1.8, 0.0, 1.0)
    sunbeam = np.clip(beam_diag * 0.55 + left_sun * 0.65, 0.0, 1.0)

    # --- A. MORNING (Crisp 9 AM Sunlight) ---
    morning = arr.copy()
    # Slight cool-fresh lift + crisp daylight contrast
    morning[:, :, 0] = morning[:, :, 0] * 1.02 + 0.015
    morning[:, :, 1] = morning[:, :, 1] * 1.04 + 0.020
    morning[:, :, 2] = morning[:, :, 2] * 1.07 + 0.025
    # Crisp warm-white 9 AM sunbeam hitting the left wooden floor & desks
    morning[:, :, 0] += sunbeam * 0.085
    morning[:, :, 1] += sunbeam * 0.075
    morning[:, :, 2] += sunbeam * 0.045
    # Crisp bright sky in windows
    morning[:, :, 0] += sky_mask * 0.04
    morning[:, :, 1] += sky_mask * 0.06
    morning[:, :, 2] += sky_mask * 0.10
    # Gentle S-curve contrast for crispness
    morning = np.clip((morning - 0.5) * 1.06 + 0.51, 0.0, 1.0)
    Image.fromarray((morning * 255).astype(np.uint8)).save(OUT_DIR / "office-bg-morning.png", optimize=True)

    # --- B. GOLDEN HOUR (4:30 PM Warm Amber) ---
    golden = arr.copy()
    # Rich amber-apricot warmth, deeper plum-brown shadow cool-cut
    golden[:, :, 0] = np.power(np.clip(golden[:, :, 0], 0, 1), 0.92) * 1.13 + 0.025
    golden[:, :, 1] = np.power(np.clip(golden[:, :, 1], 0, 1), 1.00) * 0.97 + 0.005
    golden[:, :, 2] = np.power(np.clip(golden[:, :, 2], 0, 1), 1.16) * 0.72
    # Warm sunset orange-gold sky in windows
    golden[:, :, 0] = golden[:, :, 0] * (1.0 - sky_mask * 0.35) + sky_mask * 0.35 * 1.00
    golden[:, :, 1] = golden[:, :, 1] * (1.0 - sky_mask * 0.35) + sky_mask * 0.35 * 0.72
    golden[:, :, 2] = golden[:, :, 2] * (1.0 - sky_mask * 0.45) + sky_mask * 0.45 * 0.42
    # Long 4:30 PM amber sun shafts sweeping across the left & center
    shaft = np.clip(1.0 - xn * 1.15, 0.0, 1.0) * np.clip(1.0 - np.abs(yn - 0.38) * 1.6, 0.0, 1.0)
    golden[:, :, 0] += shaft * 0.12
    golden[:, :, 1] += shaft * 0.065
    golden[:, :, 2] += shaft * 0.005
    golden = np.clip((golden - 0.5) * 1.08 + 0.48, 0.0, 1.0)
    Image.fromarray((golden * 255).astype(np.uint8)).save(OUT_DIR / "office-bg-golden.png", optimize=True)

    # --- C. CRUNCH MODE (Late-Night Cool Monitor Glow + Dim Overheads) ---
    crunch = arr.copy()
    # Deep midnight-navy ambient darkening
    crunch = np.power(np.clip(crunch, 0, 1), 1.28)
    crunch[:, :, 0] *= 0.30
    crunch[:, :, 1] *= 0.39
    crunch[:, :, 2] *= 0.62

    # Darken exterior sky panes to midnight indigo
    night_sky_r, night_sky_g, night_sky_b = 0.045, 0.075, 0.165
    crunch[:, :, 0] = crunch[:, :, 0] * (1.0 - sky_mask * 0.85) + sky_mask * 0.85 * night_sky_r
    crunch[:, :, 1] = crunch[:, :, 1] * (1.0 - sky_mask * 0.85) + sky_mask * 0.85 * night_sky_g
    crunch[:, :, 2] = crunch[:, :, 2] * (1.0 - sky_mask * 0.85) + sky_mask * 0.85 * night_sky_b

    # Helper for soft radial glow pools
    def radial_glow(cx, cy, rx, ry, strength):
        dist2 = ((xn - cx) / rx) ** 2 + ((yn - cy) / ry) ** 2
        return np.exp(-dist2 * 1.8) * strength

    # Cool cyan-blue monitor glows at top-left eng desks, bottom-left eng desks, and vending machine
    mon_glow = (
        radial_glow(0.225, 0.285, 0.095, 0.11, 0.55)
        + radial_glow(0.275, 0.825, 0.115, 0.11, 0.65)
        + radial_glow(0.968, 0.265, 0.055, 0.09, 0.42)
    )
    mon_glow = np.clip(mon_glow, 0.0, 0.95)
    # Lift underlying detail + add cool cyan screen cast
    crunch[:, :, 0] += mon_glow * (arr[:, :, 0] * 0.22 + 0.05)
    crunch[:, :, 1] += mon_glow * (arr[:, :, 1] * 0.52 + 0.16)
    crunch[:, :, 2] += mon_glow * (arr[:, :, 2] * 0.78 + 0.28)

    # Subtle dim warm-amber overhead pools (coffee bar, central glass conference room, lounge)
    warm_glow = (
        radial_glow(0.885, 0.34, 0.11, 0.14, 0.36)
        + radial_glow(0.48, 0.36, 0.13, 0.14, 0.26)
        + radial_glow(0.86, 0.84, 0.13, 0.14, 0.28)
    )
    warm_glow = np.clip(warm_glow, 0.0, 0.65)
    crunch[:, :, 0] += warm_glow * (arr[:, :, 0] * 0.55 + 0.10)
    crunch[:, :, 1] += warm_glow * (arr[:, :, 1] * 0.40 + 0.06)
    crunch[:, :, 2] += warm_glow * (arr[:, :, 2] * 0.18 + 0.01)

    crunch = np.clip(crunch, 0.0, 1.0)
    crunch_img = Image.fromarray((crunch * 255).astype(np.uint8))

    # Add crisp 2x2 pixel stars strictly inside dark sky window panes
    draw = ImageDraw.Draw(crunch_img)
    rng = np.random.default_rng(2027)
    stars_placed = 0
    for _ in range(400):
        sx = int(rng.integers(15, w - 15))
        sy = int(rng.integers(10, int(h * 0.24)))
        if sky_mask[sy, sx] > 0.5:
            brightness = int(rng.integers(190, 255))
            col = (brightness - 15, brightness - 5, brightness)
            draw.rectangle([sx, sy, sx + 1, sy + 1], fill=col)
            stars_placed += 1
            if stars_placed >= 38:
                break

    crunch_img.save(OUT_DIR / "office-bg-crunch.png", optimize=True)
    print(f"[v2-pack] Generated 3 time-of-day office variants ({w}x{h}) -> {OUT_DIR}")


# ---------------------------------------------------------------------------
# 2. Pixel-Art Emote Sheet (24x24 transparent icons, 5 frames = 120x24)
# ---------------------------------------------------------------------------
def draw_pixel_grid(grid_rows, palette):
    """Renders a 24x24 ASCII pixel art grid into a crisp RGBA Pillow Image."""
    img = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
    px = img.load()
    for y, row in enumerate(grid_rows):
        for x, ch in enumerate(row):
            if ch in palette:
                px[x, y] = palette[ch]
    return img


def build_emote_sheet():
    # Palette matching sprites.png row 5 outline (#2c2430) & 16-bit warm/vivid tones
    O = (44, 36, 48, 255)      # dark pixel outline
    W = (252, 250, 255, 255)   # bright white
    S = (224, 222, 236, 255)   # cool bubble shadow
    L = (234, 224, 255, 255)   # soft lavender fill
    P = (114, 78, 178, 255)    # gossip purple dots
    P2 = (165, 134, 224, 255)  # lighter purple wave

    # 1. Whisper / Gossip Bubble (24x24)
    whisper_grid = [
        "........................",
        "......OOOOOOOOOOOO......",
        "....OOLLLLLLLLLLLLOO....",
        "...OLLWWWWWWWWWWWWLLO...",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWW..WWWWWWWWWWWWLO..",
        "..OLW.PP.WWWWWWWWWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWOO..OO..OO..WWLO..",
        "..OLWWPP..PP..PP..WWLO..",
        "..OLWWPP..PP..PP..WWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWSSSSSSSSSSSSWWLO..",
        "...OSSSSSSSSSSSSSSSSO...",
        "....OOSSSSSSSSSSSSOO....",
        "......OOOSSSSSSSSO......",
        "........OSSSSSOOO.......",
        ".......OSSSSOO..........",
        "......OSSO..............",
        "......OO................",
        "....PP..P2..............",
        "...P2................... ",
        "........................",
        "........................",
    ]
    # Clean exact 24-char rows for all 5 icons
    whisper_rows = [
        "........................",
        "......OOOOOOOOOOOO......",
        "....OOLLLLLLLLLLLLOO....",
        "...OLLWWWWWWWWWWWWLLO...",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWWPPWWPPWWPPWWWLO..",
        "..OLWWWPPWWPPWWPPWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWSSSSSSSSSSSSWWLO..",
        "...OSSSSSSSSSSSSSSSSO...",
        "....OOSSSSSSSSSSSSOO....",
        "......OOOSSSSSSSSO......",
        "........OSSSSSOOO.......",
        ".......OSSSSOO..........",
        "......OSSO..............",
        "......OO................",
        "..........P2..P2........",
        ".........P2..P2.........",
        "........................",
        "........................",
        "........................",
    ]
    whisper_pal = {"O": O, "W": W, "S": S, "L": L, "P": P, "2": P2}
    # Fix 2-char token 'P2' -> use single char '2'
    whisper_rows = [r.replace("P2", "2.") if len(r) > 24 else r for r in whisper_rows]
    # Make sure whisper_rows are clean 24 chars
    whisper_rows = [
        "........................",
        "......OOOOOOOOOOOO......",
        "....OOLLLLLLLLLLLLOO....",
        "...OLLWWWWWWWWWWWWLLO...",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWWPPWWPPWWPPWWWLO..",
        "..OLWWWPPWWPPWWPPWWWLO..",
        "..OLWWWWWWWWWWWWWWWWLO..",
        "..OLWWSSSSSSSSSSSSWWLO..",
        "...OSSSSSSSSSSSSSSSSO...",
        "....OOSSSSSSSSSSSSOO....",
        "......OOOSSSSSSSSO......",
        ".......OSSSSSOOOO.......",
        "......OSSSOO............",
        ".....OSSO...............",
        ".....OO.................",
        "..........2..2..2.......",
        ".........2..2..2........",
        "........................",
        "........................",
        "........................",
        "........................",
    ]

    # 2. Recruiter Envelope (cream envelope + LinkedIn-blue flap accent + gold wax seal)
    recruiter_pal = {
        "O": O,
        "C": (252, 245, 229, 255),  # cream paper
        "D": (228, 214, 188, 255),  # paper shade
        "B": (42, 118, 204, 255),   # recruiter blue header accent
        "L": (86, 158, 238, 255),   # light blue highlight
        "G": (244, 192, 54, 255),   # gold seal
        "R": (214, 64, 69, 255),    # crimson seal core
        "Y": (255, 236, 148, 255),  # gold shine
    }
    recruiter_rows = [
        "........................",
        "........................",
        "........................",
        "........................",
        "..OOOOOOOOOOOOOOOOOOOO..",
        ".OLLBBBBBBBBBBBBBBBBLLO.",
        ".OOBCCCCCCCCCCCCCCCCBOO.",
        ".OCOBCCCCCCCCCCCCCCBOCO.",
        ".OCCOBCCCCCCCCCCCCBOCCO.",
        ".OCCCOBBCCCCCCCCBBOCCCO.",
        ".OCCCCOOBBGGGGBBOOCCCCO.",
        ".OCCCCCDDOGYRGOODDCCCCO.",
        ".OCCCCDCCOGRRGOCCDCCCCO.",
        ".OCCCDCCCCOGGOCCCCDCCCO.",
        ".OCCDCCCCCCOOCCCCCCDCCO.",
        ".OCDCCCCCCCCCCCCCCCCDCO.",
        ".ODDDDDDDDDDDDDDDDDDDDO.",
        "..OOOOOOOOOOOOOOOOOOOO..",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
    ]

    # 3. P0 Fire Alert (vibrant pixel flame with rising embers)
    fire_pal = {
        "O": O,
        "R": (224, 52, 46, 255),    # crimson outer flame
        "D": (176, 30, 36, 255),    # dark red base
        "A": (252, 132, 34, 255),   # vivid orange mid
        "Y": (255, 218, 68, 255),   # bright yellow core
        "W": (255, 250, 204, 255),  # white-hot center
    }
    fire_rows = [
        "........................",
        "...........O............",
        "..........ORO...........",
        ".........ORAO....O......",
        "........ORAAO...OYO.....",
        "........ORAAO....O......",
        ".......ORRAAOO..........",
        "......ORRRAAAO....O.....",
        ".....ORRRAAAAOO..ORO....",
        "....ORRRAAYYAAO.ORAO....",
        "....ORRAAYYYYAOORAAO....",
        "...ORRRAAYYYYAARAAAO....",
        "...ORRAAYYWWYYAAAAAO....",
        "...ORRAAYYWWYYAAAAO.....",
        "...ORRAAYWWWWYYAAAO.....",
        "...ORRAAYWWWWYYAAAO.....",
        "...ODRRAAYYYYAAAADO.....",
        "....ODRRAAAAAAADDO......",
        "....ODDRRAAAAADDDO......",
        ".....ODDRRRRRDDDO.......",
        "......OODDDDDDOO........",
        "........OOOOOO..........",
        "........................",
        "........................",
    ]

    # 4. Champagne Promotion (golden flute + bubbly foam + 4-point sparkles)
    promo_pal = {
        "O": O,
        "G": (245, 196, 52, 255),   # champagne gold
        "H": (255, 232, 128, 255),  # bright gold highlight
        "D": (196, 138, 28, 255),   # deep gold shade
        "W": (255, 252, 240, 255),  # foam & glass shine
        "B": (182, 224, 248, 255),  # crystal rim tint
        "S": (255, 242, 166, 255),  # sparkle gold
    }
    promo_rows = [
        "........................",
        "....S..............S....",
        "...SWS............SWS...",
        "....S.....W..W.....S....",
        ".........WW..WW.........",
        ".......OOOOOOOOOO.......",
        ".......OBWWWWWWBO.......",
        ".......OBHHGGHHBO.......",
        ".......OGHGGGGDGO.......",
        ".......OGHGGGGDGO.......",
        "........OGHGGDGO........",
        "........OGHGGDGO........",
        ".........OGGDGO.........",
        ".........OOGGOO.........",
        "..........OOGO..........",
        "..........OOGO..........",
        "..........OOGO..........",
        "..........OOGO..........",
        ".........OOGGOO.........",
        ".......OOHHGGDDOO.......",
        "......OOOOOOOOOOOO......",
        "........................",
        "........................",
        "........................",
    ]

    # 5. Cardboard Walkout Box (banker's box + green desk plant + coffee mug peeking out)
    box_pal = {
        "O": O,
        "T": (212, 162, 102, 255),  # cardboard tan
        "L": (236, 192, 134, 255),  # cardboard highlight
        "D": (168, 118, 66, 255),   # cardboard shadow
        "H": (86, 58, 36, 255),     # handle cutout dark
        "G": (76, 168, 78, 255),    # plant leaf green
        "E": (122, 208, 102, 255),  # plant highlight
        "W": (248, 248, 252, 255),  # coffee mug white
        "C": (196, 206, 222, 255),  # mug shade
    }
    box_rows = [
        "........................",
        "........................",
        ".....OO.................",
        "....OEEO..OO............",
        "...OEGGO.OEEO...........",
        "....OGGOOEGGO...OOOO....",
        ".....OGGGGOO...OWWWCO...",
        "......OGGO.....OWWWCO...",
        "...OOOOOOOOOOOOOOOOOO...",
        "..OLLLLLLLLLLLLLLLLLLO..",
        "..OLLLLLLLLLLLLLLLLLLO..",
        "..OOOOOOOOOOOOOOOOOOOO..",
        "...OTTTTTTTTTTTTTTTDO...",
        "...OTTTTTTOOOOTTTTTDO...",
        "...OTTTTTTHHHHTTTTTDO...",
        "...OTTTTTTOOOOTTTTTDO...",
        "...OTTTTTTTTTTTTTTTDO...",
        "...OTTTTTTTTTTTTTTTDO...",
        "...OTTTTTTTTTTTTTTTDO...",
        "...ODDDDDDDDDDDDDDDDO...",
        "...OOOOOOOOOOOOOOOOOO...",
        "........................",
        "........................",
        "........................",
    ]

    icons = [
        ("whisper", "Whisper / Gossip Bubble", "side_chatter", whisper_rows, whisper_pal),
        ("recruiter", "Recruiter Envelope", "resignation_risk", recruiter_rows, recruiter_pal),
        ("p0_fire", "P0 Fire Alert", "incident_fix", fire_rows, fire_pal),
        ("promotion", "Champagne Promotion", "promoted", promo_rows, promo_pal),
        ("walkout_box", "Cardboard Walkout Box", "quit_or_fired", box_rows, box_pal),
    ]

    sheet = Image.new("RGBA", (24 * len(icons), 24), (0, 0, 0, 0))
    frames = {}
    for idx, (key, label, trigger, rows, pal) in enumerate(icons):
        assert len(rows) == 24 and all(len(r) == 24 for r in rows), f"Bad grid size for {key}"
        tile = draw_pixel_grid(rows, pal)
        sheet.paste(tile, (idx * 24, 0))
        frames[key] = {
            "x": idx * 24,
            "y": 0,
            "w": 24,
            "h": 24,
            "label": label,
            "trigger": trigger,
        }

    sheet.save(OUT_DIR / "emotes.png", optimize=True)
    meta = {
        "image": "emotes.png",
        "frameWidth": 24,
        "frameHeight": 24,
        "columns": len(icons),
        "rows": 1,
        "pixelArt": True,
        "frames": frames,
    }
    (OUT_DIR / "emotes.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(f"[v2-pack] Generated 5-frame 24x24 emote sheet ({sheet.size}) + emotes.json")


# ---------------------------------------------------------------------------
# 3. Employee Inspector Portraits (128x128 crisp 16-bit busts for e01..e25)
# ---------------------------------------------------------------------------
ROSTER = [
    ("e01", "Marcus Vance", "@marcus", "CEO & Co-Founder", "Leadership"),
    ("e02", "Elena Rostova", "@elena", "CTO & Co-Founder", "Leadership"),
    ("e03", "Devon Brooks", "@devon", "Chief of Staff", "Leadership"),
    ("e04", "Kenji Sato", "@kenji", "Staff Infra Eng", "Engineering"),
    ("e05", "Priya Nair", "@priya", "Senior ML Eng", "Engineering"),
    ("e06", "Tyler Knox", "@tyler", "Senior Frontend", "Engineering"),
    ("e07", "Hannah Lin", "@hannah", "Forward Deployed Eng", "Engineering"),
    ("e08", "Mateo Silva", "@mateo", "Platform / SRE", "Engineering"),
    ("e09", "Chloe Park", "@chloe", "Eng Manager", "Engineering"),
    ("e10", "Liam O'Connor", "@liam", "Fullstack Eng", "Engineering"),
    ("e11", "Aisha Mensah", "@aisha", "ML Systems Eng", "Engineering"),
    ("e12", "Noah Feldman", "@noah", "DevEx / QA Eng", "Engineering"),
    ("e13", "Zara Al-Mansoor", "@zara", "Product Eng", "Engineering"),
    ("e14", "Soren Lindqvist", "@soren", "Head of Product & GRC", "Product"),
    ("e15", "Maya Chen", "@maya", "Senior PM", "Product"),
    ("e16", "Jordan Cole", "@jordan", "Growth PM", "Product"),
    ("e17", "Tessa Moreau", "@tessa", "Staff Designer", "Product"),
    ("e18", "Ravi Patel", "@ravi", "RevOps & Finance Analyst", "Product"),
    ("e19", "Claire Sterling", "@claire", "VP of Sales", "Sales"),
    ("e20", "Derek Kim", "@dk", "Enterprise AE", "Sales"),
    ("e21", "Bianca Rossi", "@bianca", "Enterprise AE", "Sales"),
    ("e22", "Omar Farooq", "@omar", "Mid-Market AE", "Sales"),
    ("e23", "Samira Haddad", "@samira", "Solutions Eng", "Sales"),
    ("e24", "Jake Mercer", "@jake", "SDR Lead", "Sales"),
    ("e25", "Nadia Volkov", "@nadia", "Customer Success", "Sales"),
]

SPRITES2_ROLE_MAP = {"e02": 0, "e05": 1, "e22": 2, "e15": 3}
DEPT_TO_ROW = {"Leadership": 0, "Engineering": 1, "Sales": 2, "Product": 3}
VARIANT_PRESETS = [
    (0, 1.0, 1.0),
    (28, 0.95, 1.02),
    (-32, 0.95, 0.98),
    (155, 0.88, 1.02),
    (215, 0.90, 1.0),
]
DEPT_BG = {
    "Leadership": ((46, 38, 66), (74, 58, 108)),
    "Engineering": ((26, 48, 62), (42, 82, 102)),
    "Product": ((58, 44, 34), (96, 72, 50)),
    "Sales": ((28, 56, 48), (46, 94, 78)),
}


def slice_sprites_by_alpha(img: Image.Image):
    """Exact Python port of sliceSpritesByAlpha() from src/pixel/spriteAtlas.ts."""
    rgba = np.asarray(img.convert("RGBA"))
    h, w, _ = rgba.shape
    alpha = rgba[:, :, 3]

    row_has = (alpha > 20).any(axis=1)
    row_bands = []
    in_row, start = False, 0
    for y in range(h):
        if row_has[y] and not in_row:
            start, in_row = y, True
        elif not row_has[y] and in_row:
            if y - start > 20:
                row_bands.append((start, y))
            in_row = False
    if in_row and h - start > 20:
        row_bands.append((start, h))

    if len(row_bands) != 6:
        row_bands = [(r * h // 6, (r + 1) * h // 6) for r in range(6)]

    grid = []
    for y0, y1 in row_bands:
        col_has = (alpha[y0:y1, :] > 20).any(axis=0)
        col_bands = []
        in_col, cstart = False, 0
        for x in range(w):
            if col_has[x] and not in_col:
                cstart, in_col = x, True
            elif not col_has[x] and in_col:
                if x - cstart > 20:
                    col_bands.append((cstart, x))
                in_col = False
        if in_col and w - cstart > 20:
            col_bands.append((cstart, w))
        if len(col_bands) != 6:
            col_bands = [(c * w // 6, (c + 1) * w // 6) for c in range(6)]

        row_imgs = []
        for x0, x1 in col_bands:
            sub_a = alpha[y0:y1, x0:x1]
            ys, xs = np.where(sub_a > 20)
            if len(xs) == 0:
                row_imgs.append(img.crop((x0, y0, x1, y1)))
            else:
                bx0, bx1 = x0 + int(xs.min()), x0 + int(xs.max()) + 1
                by0, by1 = y0 + int(ys.min()), y0 + int(ys.max()) + 1
                row_imgs.append(img.crop((bx0, by0, bx1, by1)))
        grid.append(row_imgs)
    return grid


def apply_outfit_variant(sprite: Image.Image, hue_deg: float, sat_scale: float, bright_scale: float) -> Image.Image:
    """Port of createSubtleVariant(): shifts outfit below head (bottom 57%) while preserving skin/hair."""
    if hue_deg == 0 and sat_scale == 1.0 and bright_scale == 1.0:
        return sprite.copy()
    arr = np.asarray(sprite.convert("RGBA")).copy()
    h, w, _ = arr.shape
    head_h = round(h * 0.43)
    hue_shift = (hue_deg / 360.0) % 1.0

    for y in range(head_h, h):
        for x in range(w):
            r, g, b, a = arr[y, x]
            if a < 20:
                continue
            # Preserve dark pixel outlines
            if r < 55 and g < 55 and b < 55:
                continue
            hh, ss, vv = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
            hh = (hh + hue_shift) % 1.0
            ss = min(1.0, ss * sat_scale)
            vv = min(1.0, vv * bright_scale)
            nr, ng, nb = colorsys.hsv_to_rgb(hh, ss, vv)
            arr[y, x, 0] = int(round(nr * 255))
            arr[y, x, 1] = int(round(ng * 255))
            arr[y, x, 2] = int(round(nb * 255))
    return Image.fromarray(arr, "RGBA")


def render_portrait_card(sprite: Image.Image, dept: str, size: int = 128) -> Image.Image:
    """Crops head & shoulders bust, upscales crisply, and frames in a 16-bit inspector portrait."""
    sw, sh = sprite.size
    # Crop upper ~62% of sprite (head + shoulders + collar) with small top padding
    bust_h = int(round(sh * 0.62))
    bust = sprite.crop((0, 0, sw, bust_h))

    # Create subtle department-colored 16-bit backdrop (dithered/radial steps)
    bg_dark, bg_light = DEPT_BG[dept]
    card = Image.new("RGBA", (size, size), bg_dark + (255,))
    draw = ImageDraw.Draw(card)

    # Pixel-stepped radial backlight behind portrait
    cx, cy = size // 2, int(size * 0.46)
    for r_step in range(4, 0, -1):
        rad = int(size * 0.14 * r_step)
        t = (5 - r_step) / 4.0
        col = tuple(int(bg_dark[i] * (1 - t * 0.85) + bg_light[i] * (t * 0.85)) for i in range(3)) + (255,)
        draw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=col)

    # Scale bust cleanly to fit inside inner frame (leave 8px margin)
    inner = size - 16
    scale = min(inner / bust.width, (inner + 4) / bust.height)
    nw = max(1, int(round(bust.width * scale)))
    nh = max(1, int(round(bust.height * scale)))
    bust_scaled = bust.resize((nw, nh), Image.NEAREST)

    px = (size - nw) // 2
    py = size - nh - 6
    card.alpha_composite(bust_scaled, (px, py))

    # Crisp 16-bit double border frame (outer dark #1e1824, inner highlight)
    draw.rectangle([0, 0, size - 1, size - 1], outline=(30, 24, 36, 255), width=4)
    inner_border = tuple(min(255, c + 36) for c in bg_light) + (255,)
    draw.rectangle([4, 4, size - 5, size - 5], outline=inner_border, width=2)
    return card


def build_portraits():
    grid1 = slice_sprites_by_alpha(Image.open(ASSETS_DIR / "sprites.png"))
    grid2 = slice_sprites_by_alpha(Image.open(ASSETS_DIR / "sprites-2.png"))

    manifest = []
    for emp_id, name, handle, role, dept in ROSTER:
        id_num = int(emp_id[1:])
        if emp_id in SPRITES2_ROLE_MAP:
            row = SPRITES2_ROLE_MAP[emp_id]
            base = grid2[row][0]
            variant_idx = 0
            source_sheet = "sprites-2.png"
            sprite = base.copy()
        else:
            row = DEPT_TO_ROW[dept]
            variant_idx = id_num % len(VARIANT_PRESETS)
            h_deg, s_sc, b_sc = VARIANT_PRESETS[variant_idx]
            source_sheet = "sprites.png"
            sprite = apply_outfit_variant(grid1[row][0], h_deg, s_sc, b_sc)

        portrait = render_portrait_card(sprite, dept, size=128)
        out_file = f"{emp_id}.png"
        portrait.save(PORTRAITS_DIR / out_file, optimize=True)
        manifest.append(
            {
                "id": emp_id,
                "name": name,
                "handle": handle,
                "role": role,
                "department": dept,
                "file": f"portraits/{out_file}",
                "size": 128,
                "sourceSheet": source_sheet,
                "roleRow": row,
                "variantIndex": variant_idx,
            }
        )

    (PORTRAITS_DIR / "manifest.json").write_text(json.dumps({"portraits": manifest}, indent=2) + "\n")
    print(f"[v2-pack] Generated {len(manifest)} employee inspector portraits (128x128) + manifest.json")


if __name__ == "__main__":
    build_time_of_day_variants()
    build_emote_sheet()
    build_portraits()
    print("[v2-pack] All Track 2 assets complete!")
