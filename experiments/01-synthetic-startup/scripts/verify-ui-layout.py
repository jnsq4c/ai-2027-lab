#!/usr/bin/env python3
"""
Automated UI Layout, Pill-Overlap & Canvas-Occlusion Gate (Shift-Left Check)

Starts server.mjs on an ephemeral local port, opens the built dist/ app in headless Chrome
across 5 viewports (Laptop 1280x800, MacBook 1440x900, Desktop 1920x1080, Mobile Portrait
390x844, Mobile Landscape 844x390), and asserts:
  1. Zero console errors, page errors, or failed asset requests.
  2. Zero outer horizontal/vertical overflow.
  3. Zero sibling bounding-box overlap between office header left/right pills and docked footer pills.
  4. Zero occlusion of the office canvas viewport by the playback toolbar (toolbar sits strictly below).
  5. Non-crushed office canvas dimensions on every viewport.
"""
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME_PATH = "/usr/bin/google-chrome"

VIEWPORTS = [
    ("laptop-1280x800", 1280, 800, 1),
    ("macbook-1440x900", 1440, 900, 1),
    ("desktop-1920x1080", 1920, 1080, 1),
    ("mobile-portrait-390x844", 390, 844, 2),
    ("mobile-landscape-844x390", 844, 390, 2),
]


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for_server(url: str, timeout: float = 15.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Server did not become ready at {url}")


def rects_overlap(a: dict, b: dict, tol: float = 1.0) -> bool:
    return (
        a["left"] < b["right"] - tol
        and a["right"] > b["left"] + tol
        and a["top"] < b["bottom"] - tol
        and a["bottom"] > b["top"] + tol
    )


def main() -> int:
    screenshot_dir = os.environ.get("LAYOUT_SCREENSHOT_DIR")
    port = free_port()
    env = os.environ.copy()
    env["PORT"] = str(port)
    proc = subprocess.Popen(
        ["node", "server.mjs"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )

    try:
        base_url = f"http://127.0.0.1:{port}"
        wait_for_server(f"{base_url}/api/status")

        failures = []
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path=CHROME_PATH if Path(CHROME_PATH).exists() else None,
                headless=True,
                args=["--no-sandbox", "--disable-gpu"],
            )

            for name, w, h, dpr in VIEWPORTS:
                ctx = browser.new_context(
                    viewport={"width": w, "height": h},
                    device_scale_factor=dpr,
                )
                page = ctx.new_page()
                console_errs = []
                page_errs = []
                failed_reqs = []

                page.on(
                    "console",
                    lambda msg: console_errs.append(msg.text)
                    if msg.type == "error"
                    else None,
                )
                page.on("pageerror", lambda err: page_errs.append(str(err)))
                page.on(
                    "requestfailed",
                    lambda req: failed_reqs.append(f"{req.url}: {req.failure}"),
                )

                page.goto(base_url, wait_until="networkidle", timeout=20000)
                page.wait_for_selector('[data-testid="office-canvas-viewport"]', timeout=10000)
                page.wait_for_timeout(700)

                if screenshot_dir:
                    Path(screenshot_dir).mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(Path(screenshot_dir) / f"{name}.png"))

                metrics = page.evaluate(
                    """() => {
                      const rect = (sel) => {
                        const el = document.querySelector(sel);
                        if (!el) return null;
                        const r = el.getBoundingClientRect();
                        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
                      };
                      // Also measure all interactive pills inside office header left & right
                      const leftKids = Array.from(document.querySelectorAll('[data-testid="office-header-left"] button')).map(el => el.getBoundingClientRect());
                      const rightKids = Array.from(document.querySelectorAll('[data-testid="office-header-right"] button')).map(el => el.getBoundingClientRect());
                      const toObj = (r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height });
                      return {
                        innerW: window.innerWidth,
                        innerH: window.innerHeight,
                        scrollW: document.documentElement.scrollWidth,
                        scrollH: document.documentElement.scrollHeight,
                        headerLeft: rect('[data-testid="office-header-left"]'),
                        headerRight: rect('[data-testid="office-header-right"]'),
                        canvasViewport: rect('[data-testid="office-canvas-viewport"]'),
                        catalystSlot: rect('[data-testid="office-catalyst-slot"]'),
                        catalystBtn: rect('[data-testid="office-catalyst-slot"] button'),
                        playbackToolbar: rect('[data-testid="office-playback-toolbar"]'),
                        kpiArrVal: rect('[data-testid="kpi-arr-value"]'),
                        kpiArrInfo: rect('[data-testid="kpi-arr-info"]'),
                        commsCard: rect('[data-testid="comms-feed-card"]'),
                        commsList: rect('[data-testid="comms-feed-list"]'),
                        shellScrollW: (() => {
                          const s = document.querySelector('[data-testid="sim-app-shell"]');
                          return s ? s.scrollWidth : 0;
                        })(),
                        shellClientW: (() => {
                          const s = document.querySelector('[data-testid="sim-app-shell"]');
                          return s ? s.clientWidth : 0;
                        })(),
                        tableOverflowPx: (() => {
                          const wrap = document.querySelector('[data-testid="scenario-table-wrap"]');
                          const tbl = wrap?.querySelector('table');
                          if (!wrap || !tbl) return 0;
                          return Math.max(0, Math.round(tbl.scrollWidth - wrap.clientWidth));
                        })(),
                        leftKids: leftKids.map(toObj),
                        rightKids: rightKids.map(toObj),
                      };
                    }"""
                )

                vp_errs = []
                if console_errs:
                    vp_errs.append(f"console errors: {console_errs}")
                if page_errs:
                    vp_errs.append(f"page errors: {page_errs}")
                if failed_reqs:
                    vp_errs.append(f"failed requests: {failed_reqs}")
                if metrics["scrollW"] > metrics["innerW"] + 1:
                    vp_errs.append(f"horizontal overflow: scrollW={metrics['scrollW']} > {metrics['innerW']}")
                if metrics["shellScrollW"] > metrics["shellClientW"] + 1:
                    vp_errs.append(
                        f"sim shell horizontal overflow: scrollW={metrics['shellScrollW']} > {metrics['shellClientW']}"
                    )
                if metrics["scrollH"] > metrics["innerH"] + 1:
                    vp_errs.append(f"vertical overflow: scrollH={metrics['scrollH']} > {metrics['innerH']}")
                if metrics["tableOverflowPx"] > 1:
                    vp_errs.append(f"scenario table clipped horizontally by {metrics['tableOverflowPx']}px")
                if metrics["kpiArrVal"] and metrics["kpiArrInfo"] and rects_overlap(metrics["kpiArrVal"], metrics["kpiArrInfo"]):
                    vp_errs.append(f"KPI ARR value overlaps info icon: {metrics['kpiArrVal']} vs {metrics['kpiArrInfo']}")
                # Desktop viewports must give Workplace Comms Feed generous readable height (>= 460px card, >= 280px list)
                if w >= 1024:
                    cc = metrics["commsCard"]
                    cl = metrics["commsList"]
                    if not cc or cc["height"] < 460:
                        vp_errs.append(f"desktop comms-feed-card too cramped: {cc}")
                    if not cl or cl["height"] < 280:
                        vp_errs.append(f"desktop comms-feed-list too cramped: {cl}")

                hl, hr = metrics["headerLeft"], metrics["headerRight"]
                if hl and hr and rects_overlap(hl, hr):
                    vp_errs.append(f"office header left/right overlap: {hl} vs {hr}")
                for lk in metrics["leftKids"]:
                    for rk in metrics["rightKids"]:
                        if rects_overlap(lk, rk):
                            vp_errs.append(f"office header button overlap: {lk} vs {rk}")

                cv = metrics["canvasViewport"]
                pb = metrics["playbackToolbar"]
                if not cv or cv["width"] < 300 or cv["height"] < 160:
                    vp_errs.append(f"crushed canvas viewport: {cv}")
                if not pb:
                    vp_errs.append("missing playback toolbar")
                elif cv and (rects_overlap(cv, pb) or pb["top"] < cv["bottom"] - 1):
                    vp_errs.append(
                        f"playback toolbar occludes canvas: canvas.bottom={cv['bottom']:.1f}, toolbar.top={pb['top']:.1f}"
                    )

                cat = metrics["catalystBtn"] or metrics["catalystSlot"]
                if cat and pb and rects_overlap(cat, pb):
                    vp_errs.append(f"catalyst pill overlaps playback toolbar: {cat} vs {pb}")

                # Verify header Report link is visible inside viewport, opens /report cleanly with 0 horizontal overflow, and returns cleanly
                rep_link = page.locator('[data-testid="header-report-link"]').first
                if rep_link.count() == 0 or not rep_link.is_visible():
                    vp_errs.append("missing or hidden header-report-link")
                else:
                    rb = rep_link.bounding_box()
                    if not rb or rb["x"] + rb["width"] > w + 1:
                        vp_errs.append(f"header-report-link overflows viewport right edge: {rb}")
                    else:
                        rep_link.click()
                        page.wait_for_selector('[data-testid="simulation-report-page"]', timeout=8000)
                        page.wait_for_timeout(250)
                        if screenshot_dir and name in ("desktop-1920x1080", "laptop-1280x800", "mobile-portrait-390x844"):
                            page.screenshot(path=str(Path(screenshot_dir) / f"report-{name}.png"))
                        rep_check = page.evaluate(
                            """() => {
                              const root = document.querySelector('[data-testid="simulation-report-page"]');
                              return {
                                sw: document.documentElement.scrollWidth,
                                iw: window.innerWidth,
                                path: window.location.pathname,
                                hasRoot: Boolean(root),
                                rootScrollW: root ? root.scrollWidth : 0,
                                rootClientW: root ? root.clientWidth : 0,
                                rootScrollH: root ? root.scrollHeight : 0,
                                rootClientH: root ? root.clientHeight : 0,
                                initialScrollTop: root ? root.scrollTop : 0,
                              };
                            }"""
                        )
                        if rep_check["path"] != "/report":
                            vp_errs.append(f"expected pathname /report, got {rep_check['path']}")
                        if rep_check["sw"] > rep_check["iw"] + 1:
                            vp_errs.append(
                                f"/report horizontal overflow: scrollW={rep_check['sw']} > {rep_check['iw']}"
                            )
                        if rep_check["rootScrollW"] > rep_check["rootClientW"] + 1:
                            vp_errs.append(
                                f"/report container horizontal overflow: scrollW={rep_check['rootScrollW']} > {rep_check['rootClientW']}"
                            )
                        if rep_check["rootScrollH"] <= rep_check["rootClientH"] + 50:
                            vp_errs.append(
                                f"/report not taller than viewport: scrollH={rep_check['rootScrollH']} <= clientH={rep_check['rootClientH']}"
                            )
                        else:
                            # Real user wheel gesture must actually scroll the report page
                            page.mouse.move(w / 2, h / 2)
                            page.mouse.wheel(0, 1200)
                            page.wait_for_timeout(250)
                            after_wheel = page.evaluate(
                                "() => { const r = document.querySelector('[data-testid=\"simulation-report-page\"]'); return r ? r.scrollTop : 0; }"
                            )
                            if after_wheel <= rep_check["initialScrollTop"]:
                                vp_errs.append(
                                    f"/report failed to scroll on mouse wheel (scrollTop stayed at {after_wheel})"
                                )
                            elif screenshot_dir and name == "desktop-1920x1080":
                                page.screenshot(path=str(Path(screenshot_dir) / f"report-scrolled-{name}.png"))
                            # Desktop section-jump pill should scroll to #changelog
                            if w >= 1024:
                                jump_btn = page.locator('nav[aria-label="Report sections"] button', has_text="Changelog")
                                if jump_btn.count() > 0:
                                    jump_btn.first.click()
                                    page.wait_for_timeout(450)
                                    after_jump = page.evaluate(
                                        "() => { const r = document.querySelector('[data-testid=\"simulation-report-page\"]'); return r ? r.scrollTop : 0; }"
                                    )
                                    if after_jump <= after_wheel:
                                        vp_errs.append(
                                            f"/report Changelog jump pill did not scroll further (wheel={after_wheel}, jump={after_jump})"
                                        )
                                    elif screenshot_dir and name == "desktop-1920x1080":
                                        page.screenshot(path=str(Path(screenshot_dir) / f"report-changelog-{name}.png"))
                        page.locator('[data-testid="report-back-btn"]').click()
                        page.wait_for_selector('[data-testid="office-canvas-viewport"]', timeout=8000)

                if vp_errs:
                    failures.append((name, vp_errs))
                    print(f"[FAIL] {name}: " + "; ".join(vp_errs))
                else:
                    gap = (pb["top"] - cv["bottom"]) if (pb and cv) else 0
                    print(
                        f"[PASS] {name}: canvas={cv['width']:.0f}x{cv['height']:.0f}, "
                        f"toolbarBelowCanvas=+{gap:.0f}px, headerGap={(hr['left']-hl['right']):.0f}px, /report=PASS, 0 overlaps, 0 errors"
                    )

                ctx.close()
            browser.close()

        return 1 if failures else 0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
