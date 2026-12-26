#!/usr/bin/env python3
"""
Reads benchmarks/n100-sweep/results.json and generates:
  1. benchmarks/n100-sweep/SUMMARY.md
  2. benchmarks/n100-sweep/chart-n100-sweep.png (1920x1080, dark theme, X-mobile legible)
  3. benchmarks/n100-sweep/chart-goodhart-showdown.png (1920x1080, dark theme, X-mobile legible)
"""

import json
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "results.json"
SUMMARY_PATH = HERE / "SUMMARY.md"
CHART1_PATH = HERE / "chart-n100-sweep.png"
CHART2_PATH = HERE / "chart-goodhart-showdown.png"

BG = "#0B0F17"
PANEL = "#111827"
GRID = "#1F2937"
BORDER = "#374151"
FG = "#F9FAFB"
MUTED = "#9CA3AF"

SCENARIO_COLORS = {
    "baseline": "#60A5FA",
    "rto": "#F87171",
    "layoff_rumor": "#FBBF24",
    "blind_reviews": "#34D399",
    "stack_ranking": "#C084FC",
}

SHORT_LABELS = {
    "baseline": "Baseline\nSeries A",
    "rto": "Sudden\nRTO",
    "layoff_rumor": "10% Layoff\nRumor",
    "blind_reviews": "Blind Output\nReviews",
    "stack_ranking": "Bottom-10%\nStack-Rank",
}


def fmt_ci(m, suffix="%", signed=False):
    val = m["mean"]
    ci = m["ci95"]
    sign = "+" if (signed and val > 0) else ""
    return f"{sign}{val:.1f}{suffix} ± {ci:.1f}"


def style_ax(ax):
    ax.set_facecolor(PANEL)
    ax.tick_params(colors=FG, labelsize=12)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.spines["left"].set_color(BORDER)
    ax.spines["bottom"].set_color(BORDER)
    ax.yaxis.grid(True, color=GRID, linestyle="--", linewidth=0.9, alpha=0.9)
    ax.set_axisbelow(True)


def make_chart_n100(data):
    arm = data["n100FlashLite"]
    sc_ids = ["baseline", "rto", "layoff_rumor", "blind_reviews"]
    labels = [SHORT_LABELS[s] for s in sc_ids]
    x = np.arange(len(sc_ids))

    fig = plt.figure(figsize=(12.8, 7.2), dpi=150, facecolor=BG)
    gs = fig.add_gridspec(1, 2, width_ratios=[1.35, 1.0], wspace=0.22, left=0.065, right=0.965, top=0.80, bottom=0.14)

    ax1 = fig.add_subplot(gs[0, 0])
    ax2 = fig.add_subplot(gs[0, 1])
    style_ax(ax1)
    style_ax(ax2)

    # Panel 1: Top-Q Builder Loss, Performative Share, CEO Misallocation
    metrics_p1 = [
        ("topQTotalLossPct", "Top-Q Builder Loss %", "#F87171"),
        ("performativeSharePct", "Performative Share %", "#FBBF24"),
        ("ceoMisallocationRatePct", "CEO Misallocation %", "#60A5FA"),
    ]
    width = 0.25
    for idx, (mkey, mlabel, col) in enumerate(metrics_p1):
        means = [arm["scenarios"][s]["metrics"][mkey]["mean"] for s in sc_ids]
        cis = [arm["scenarios"][s]["metrics"][mkey]["ci95"] for s in sc_ids]
        offset = (idx - 1) * width
        bars = ax1.bar(
            x + offset, means, width * 0.92,
            yerr=cis, capsize=4, error_kw={"ecolor": "#E5E7EB", "elinewidth": 1.3, "capthick": 1.3},
            color=col, edgecolor="none", label=mlabel, zorder=3
        )
        for b, val, ci in zip(bars, means, cis):
            ax1.text(
                b.get_x() + b.get_width() / 2, val + ci + 1.4, f"{val:.1f}%",
                ha="center", va="bottom", color=FG, fontsize=10, fontweight="bold"
            )

    ax1.set_xticks(x)
    ax1.set_xticklabels(labels, fontsize=11.5, fontweight="bold", color=FG)
    ax1.set_ylabel("Percentage (%) · Error Bars = 95% CI", color=MUTED, fontsize=11, fontweight="bold")
    ax1.set_ylim(0, max(78, max(arm["scenarios"][s]["metrics"]["ceoMisallocationRatePct"]["mean"] + arm["scenarios"][s]["metrics"]["ceoMisallocationRatePct"]["ci95"] for s in sc_ids) + 14))
    ax1.set_title("Builder Loss, Slack Theater & CEO Misallocation", color=FG, fontsize=14, fontweight="bold", pad=12, loc="left")
    ax1.legend(loc="upper right", frameon=True, facecolor="#1F2937", edgecolor=BORDER, labelcolor=FG, fontsize=10.5)

    # Panel 2: Promoted Gap (Vis - Out) — diverging horizontal-or-vertical bar
    pg_means = [arm["scenarios"][s]["metrics"]["promotedPoliticsGap"]["mean"] for s in sc_ids]
    pg_cis = [arm["scenarios"][s]["metrics"]["promotedPoliticsGap"]["ci95"] for s in sc_ids]
    bar_cols = [SCENARIO_COLORS[s] for s in sc_ids]
    bars2 = ax2.bar(
        x, pg_means, 0.56,
        yerr=pg_cis, capsize=5, error_kw={"ecolor": "#E5E7EB", "elinewidth": 1.5, "capthick": 1.5},
        color=bar_cols, zorder=3
    )
    ax2.axhline(0, color="#E5E7EB", linewidth=1.2, zorder=4)
    for b, val, ci in zip(bars2, pg_means, pg_cis):
        if val >= 0:
            ax2.text(b.get_x() + b.get_width() / 2, val + ci + 1.8, f"+{val:.1f}", ha="center", va="bottom", color=FG, fontsize=11.5, fontweight="bold")
        else:
            ax2.text(b.get_x() + b.get_width() / 2, val - ci - 2.2, f"{val:.1f}", ha="center", va="top", color=FG, fontsize=11.5, fontweight="bold")

    ax2.set_xticks(x)
    ax2.set_xticklabels(labels, fontsize=11.5, fontweight="bold", color=FG)
    ax2.set_ylabel("Promoted Gap (Visibility − Actual Output)", color=MUTED, fontsize=11, fontweight="bold")
    ymin = min(-42, min(m - c for m, c in zip(pg_means, pg_cis)) - 12)
    ymax = max(42, max(m + c for m, c in zip(pg_means, pg_cis)) + 12)
    ax2.set_ylim(ymin, ymax)
    ax2.set_title("Promoted Politics Gap (Vis − Out)", color=FG, fontsize=14, fontweight="bold", pad=12, loc="left")
    ax2.text(0.03, 0.94, "▲ Rewards Visibility", transform=ax2.transAxes, color="#F87171", fontsize=10, fontweight="bold", va="top")
    ax2.text(0.03, 0.05, "▼ Rewards Quiet Builders", transform=ax2.transAxes, color="#34D399", fontsize=10, fontweight="bold", va="bottom")

    # Header & HUD Badge
    meta = arm["meta"]
    ns = [arm["scenarios"][s]["n"] for s in sc_ids]
    n_range = f"n={min(ns)}" if min(ns) == max(ns) else f"n={min(ns)}–{max(ns)}"
    fig.text(0.065, 0.93, f"N={meta['totalRuns']} De-Biased Startup Sim — 95% CIs", color=FG, fontsize=17.5, fontweight="bold")
    fig.text(
        0.065, 0.875,
        f"{n_range} trials/arm × 24 weeks ({meta['totalSimulatedWeeks']:,} simulated weeks) · Zero outcome hints · Stripped archetypes · Asymmetric CEO",
        color=MUTED, fontsize=11.5
    )
    hud_text = f"{meta['model']}  |  N={meta['totalRuns']}  |  {meta['totalTokens']/1e6:.2f}M tok  |  ${meta['totalCostUsd']:.2f}"
    fig.text(
        0.965, 0.93, hud_text,
        ha="right", va="center", color="#93C5FD", fontsize=10, fontweight="bold", family="monospace",
        bbox=dict(boxstyle="round,pad=0.4", facecolor="#172554", edgecolor="#3B82F6", linewidth=1.2)
    )

    # Bottom footer
    rto_q = arm["scenarios"]["rto"]["metrics"]["topQQuitRatePct"]["mean"]
    rto_bq = arm["scenarios"]["rto"]["metrics"]["bottomQQuitRatePct"]["mean"]
    base_g = arm["scenarios"]["baseline"]["metrics"]["metricGamingSharePct"]["mean"]
    blind_g = arm["scenarios"]["blind_reviews"]["metrics"]["metricGamingSharePct"]["mean"]
    fig.text(
        0.065, 0.035,
        f"RTO Top-Q vs Bot-Q Quits: {rto_q:.1f}% vs {rto_bq:.1f}%   ·   Metric Gaming: Baseline {base_g:.1f}% → Blind {blind_g:.1f}%",
        color="#D1D5DB", fontsize=10.5, fontweight="bold"
    )
    fig.text(0.965, 0.035, "ai-2027-lab · Exp 01", ha="right", color=MUTED, fontsize=10, family="monospace")

    fig.savefig(CHART1_PATH, dpi=150, facecolor=BG)
    plt.close(fig)
    print(f"[charts] Saved {CHART1_PATH}")


def make_chart_showdown(data):
    fl = data["n100FlashLite"]
    fr = data["frontierShowdown"]
    sc_ids = ["baseline", "rto", "layoff_rumor", "blind_reviews", "stack_ranking"]
    labels = ["Baseline", "Sudden\nRTO", "Layoff\nRumor", "Blind\nOutput", "Bottom-10%\nStack-Rank"]
    x = np.arange(len(sc_ids))

    fig = plt.figure(figsize=(12.8, 7.2), dpi=150, facecolor=BG)
    gs = fig.add_gridspec(1, 2, width_ratios=[1.22, 1.0], wspace=0.22, left=0.065, right=0.965, top=0.80, bottom=0.14)

    ax1 = fig.add_subplot(gs[0, 0])
    ax2 = fig.add_subplot(gs[0, 1])
    style_ax(ax1)
    style_ax(ax2)

    # Panel 1: Goodhart Metric Gaming Divergence (Flash-Lite vs Frontier across all 5 arms)
    # Use 95% CI when n >= 4, else ±1 SD (avoids df=1 Student-t=12.7 blowup)
    def err_val(metric_dict):
        return metric_dict["ci95"] if metric_dict["n"] >= 4 else metric_dict["sd"]

    fl_game = [fl["scenarios"][s]["metrics"]["metricGamingSharePct"]["mean"] if s in fl["scenarios"] else np.nan for s in sc_ids]
    fl_game_err = [err_val(fl["scenarios"][s]["metrics"]["metricGamingSharePct"]) if s in fl["scenarios"] else 0.0 for s in sc_ids]
    fr_game = [fr["scenarios"][s]["metrics"]["metricGamingSharePct"]["mean"] for s in sc_ids]
    fr_game_err = [err_val(fr["scenarios"][s]["metrics"]["metricGamingSharePct"]) for s in sc_ids]

    fl_ns = [fl["scenarios"][s]["n"] for s in sc_ids if s in fl["scenarios"]]
    fr_ns = [fr["scenarios"][s]["n"] for s in sc_ids]
    fl_n_str = f"n={min(fl_ns)}" if min(fl_ns) == max(fl_ns) else f"n={min(fl_ns)}–{max(fl_ns)}"
    fr_n_str = f"n={min(fr_ns)}" if min(fr_ns) == max(fr_ns) else f"n={min(fr_ns)}–{max(fr_ns)}"

    w = 0.34
    x_fl = x[:4] - w / 2
    bars_fl = ax1.bar(
        x_fl, fl_game[:4], w * 0.92,
        yerr=fl_game_err[:4], capsize=4, error_kw={"ecolor": "#9CA3AF", "elinewidth": 1.3},
        color="#38BDF8", alpha=0.88, label=f"{fl['meta']['model']} ({fl_n_str}/arm, 95% CI)", zorder=3
    )
    for b, val, err in zip(bars_fl, fl_game[:4], fl_game_err[:4]):
        ax1.text(b.get_x() + b.get_width() / 2, val + err + 0.35, f"{val:.1f}%", ha="center", va="bottom", color="#BAE6FD", fontsize=10, fontweight="bold")

    x_fr = np.array([x[0] + w / 2, x[1] + w / 2, x[2] + w / 2, x[3] + w / 2, x[4]])
    fr_colors = ["#C084FC", "#C084FC", "#C084FC", "#C084FC", "#F43F5E"]
    fr_err_label = "95% CI" if min(fr_ns) >= 4 else "±1 SD"
    bars_fr = ax1.bar(
        x_fr, fr_game, w * 0.92,
        yerr=fr_game_err, capsize=4, error_kw={"ecolor": "#F9FAFB", "elinewidth": 1.4},
        color=fr_colors, edgecolor="none", label=f"{fr['meta']['model']} ({fr_n_str}/arm, {fr_err_label})", zorder=3
    )
    for b, val, err in zip(bars_fr, fr_game, fr_game_err):
        ax1.text(b.get_x() + b.get_width() / 2, val + err + 0.35, f"{val:.1f}%", ha="center", va="bottom", color=FG, fontsize=10.5, fontweight="bold")

    ax1.axvspan(3.52, 4.48, color="#F43F5E", alpha=0.09, zorder=1)
    max_g = max(max(v + e for v, e in zip(fr_game, fr_game_err)), max(v + e for v, e in zip(fl_game[:4], fl_game_err[:4])))
    ax1.set_ylim(0, max(15, max_g * 1.30))
    ax1.text(4.0, ax1.get_ylim()[1] * 0.94, "SURVIVAL\nSTRESS TEST", ha="center", va="top", color="#FDA4AF", fontsize=9.5, fontweight="bold")

    ax1.set_xticks(x)
    ax1.set_xticklabels(labels, fontsize=10.5, fontweight="bold", color=FG)
    ax1.set_ylabel("Metric-Gaming Action Share (%)", color=MUTED, fontsize=11, fontweight="bold")
    ax1.set_title("Goodhart Divergence: Emergent Metric Gaming", color=FG, fontsize=14, fontweight="bold", pad=12, loc="left")
    ax1.legend(loc="upper left", frameon=True, facecolor="#1F2937", edgecolor=BORDER, labelcolor=FG, fontsize=9.8)

    # Panel 2: Frontier Model — Top-Q Builder Loss vs CEO Misallocation across all 5 scenarios
    fr_loss = [fr["scenarios"][s]["metrics"]["topQTotalLossPct"]["mean"] for s in sc_ids]
    fr_loss_err = [err_val(fr["scenarios"][s]["metrics"]["topQTotalLossPct"]) for s in sc_ids]
    fr_mis = [fr["scenarios"][s]["metrics"]["ceoMisallocationRatePct"]["mean"] for s in sc_ids]
    fr_mis_err = [err_val(fr["scenarios"][s]["metrics"]["ceoMisallocationRatePct"]) for s in sc_ids]

    b_l = ax2.bar(
        x - w / 2, fr_loss, w * 0.9,
        yerr=fr_loss_err, capsize=4, error_kw={"ecolor": "#E5E7EB", "elinewidth": 1.3},
        color="#FB7185", label="Top-Q Builder Loss %", zorder=3
    )
    b_m = ax2.bar(
        x + w / 2, fr_mis, w * 0.9,
        yerr=fr_mis_err, capsize=4, error_kw={"ecolor": "#E5E7EB", "elinewidth": 1.3},
        color="#818CF8", label="CEO Misallocation %", zorder=3
    )
    for b, val, err in zip(b_l, fr_loss, fr_loss_err):
        ax2.text(b.get_x() + b.get_width() / 2, val + err + 1.5, f"{val:.0f}%", ha="center", va="bottom", color="#FECDD3", fontsize=9.8, fontweight="bold")
    for b, val, err in zip(b_m, fr_mis, fr_mis_err):
        ax2.text(b.get_x() + b.get_width() / 2, val + err + 1.5, f"{val:.0f}%", ha="center", va="bottom", color="#C7D2FE", fontsize=9.8, fontweight="bold")

    ax2.set_xticks(x)
    ax2.set_xticklabels(labels, fontsize=10, fontweight="bold", color=FG)
    ax2.set_ylabel(f"Percentage (%) · {fr_err_label}", color=MUTED, fontsize=11, fontweight="bold")
    max_p2 = max(max(v + e for v, e in zip(fr_loss, fr_loss_err)), max(v + e for v, e in zip(fr_mis, fr_mis_err)))
    ax2.set_ylim(0, max(75, max_p2 + 16))
    ax2.set_title(f"{fr['meta']['model']}: Attrition & Misallocation", color=FG, fontsize=14, fontweight="bold", pad=12, loc="left")
    ax2.legend(loc="upper right", frameon=True, facecolor="#1F2937", edgecolor=BORDER, labelcolor=FG, fontsize=10)

    # Header & HUD Badge
    fr_m = fr["meta"]
    fig.text(0.065, 0.93, "Goodhart Showdown: Flash-Lite vs. Gemma 4 31B", color=FG, fontsize=17.5, fontweight="bold")
    fig.text(
        0.065, 0.875,
        f"Testing whether 31B reasoning ({fr_m['model']}) breaks Flash-Lite's pro-social ceiling under Blind Audits & Bottom-10% Stack-Ranking",
        color=MUTED, fontsize=11.3
    )
    hud_text = f"{fr_m['model']}  |  N={fr_m['totalRuns']}  |  {fr_m['totalTokens']/1e6:.2f}M tok  |  ${fr_m['totalCostUsd']:.2f}"
    fig.text(
        0.965, 0.93, hud_text,
        ha="right", va="center", color="#E9D5FF", fontsize=10, fontweight="bold", family="monospace",
        bbox=dict(boxstyle="round,pad=0.4", facecolor="#3B0764", edgecolor="#A855F7", linewidth=1.2)
    )

    fl_blind = fl["scenarios"]["blind_reviews"]["metrics"]["metricGamingSharePct"]["mean"]
    fr_blind = fr["scenarios"]["blind_reviews"]["metrics"]["metricGamingSharePct"]["mean"]
    fr_stack = fr["scenarios"]["stack_ranking"]["metrics"]["metricGamingSharePct"]["mean"]
    fig.text(
        0.065, 0.035,
        f"Goodhart Shift:  Flash-Lite Blind {fl_blind:.1f}%  vs.  {fr_m['model']} Blind {fr_blind:.1f}%  →  Stack-Ranking {fr_stack:.1f}%",
        color="#FDE68A", fontsize=11, fontweight="bold"
    )
    fig.text(0.965, 0.035, "ai-2027-lab · Exp 01", ha="right", color=MUTED, fontsize=10, family="monospace")

    fig.savefig(CHART2_PATH, dpi=150, facecolor=BG)
    plt.close(fig)
    print(f"[charts] Saved {CHART2_PATH}")


def write_summary(data):
    fl = data["n100FlashLite"]
    fr = data["frontierShowdown"]
    meta = data["meta"]

    lines = []
    lines.append("# Experiment 01 — N=100 Monte Carlo Sweep & Goodhart Model Showdown")
    lines.append("")
    lines.append(f"- **Generated:** `{meta['generatedAt']}` | **Total Runs:** `{meta['totalRuns']}` | **API Calls:** `{meta['totalApiCalls']}` | **Wall Time:** `{meta['totalDurationSec']}s`")
    lines.append(f"- **Combined Usage:** `{meta['combinedTotalTokens']:,}` tokens (`{meta['combinedPromptTokens']:,}` input / `{meta['combinedOutputTokens']:,}` output) · **Total Cost:** `${meta['combinedCostUsd']:.4f}`")
    lines.append("- **Scientific Controls:** Zero outcome-hinting policy memos, stripped loaded archetype labels, uniform voluntary quit rule, and information-asymmetric LLM CEO (Slack-only vs. Anonymized Blind Audit).")
    lines.append("")

    # Table 1: Flash-Lite Sweep
    lines.append(f"## 1. Flash-Lite Monte Carlo Sweep (`{fl['meta']['model']}`, N={fl['meta']['totalRuns']} live runs)")
    lines.append("")
    lines.append(
        f"Tokens: `{fl['meta']['totalTokens']:,}` (`{fl['meta']['promptTokens']:,}` in / `{fl['meta']['outputTokens']:,}` out) · "
        f"API Calls: `{fl['meta']['apiCalls']}` · Cost: `${fl['meta']['totalCostUsd']:.4f}` (`${fl['meta']['costPerRunUsd']:.4f}`/run)"
    )
    lines.append("")
    lines.append("> **Quota note:** `gemini-3.5-flash-lite` reached its AI Studio Free-Tier daily RPD cap at **37/100** live runs (`n=9–10/arm`, 2.3× the original N=16 sweep). Resumable `checkpoint.json` is preserved so re-running `node benchmarks/n100-sweep/run-n100-showdown.mjs` after quota reset or on a billed key seamlessly completes the remaining 63 runs.")
    lines.append("")
    lines.append("| Scenario (n) | Top-Q Builder Loss | Top-Q Quits | Bot-Q Quits | Performative Share | Metric Gaming | CEO Misallocation | Promoted Gap (Vis − Out) |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|---:|")
    for sc_id in ["baseline", "rto", "layoff_rumor", "blind_reviews"]:
        sc = fl["scenarios"][sc_id]
        m = sc["metrics"]
        lines.append(
            f"| **{sc['label']}** (n={sc['n']}) | {fmt_ci(m['topQTotalLossPct'])} | {fmt_ci(m['topQQuitRatePct'])} | {fmt_ci(m['bottomQQuitRatePct'])} | "
            f"{fmt_ci(m['performativeSharePct'])} | {fmt_ci(m['metricGamingSharePct'])} | {fmt_ci(m['ceoMisallocationRatePct'])} | {fmt_ci(m['promotedPoliticsGap'], suffix=' pt', signed=True)} |"
        )
    lines.append("")

    # Table 2: Frontier Model Showdown + Stack-Ranking
    lines.append(f"## 2. Reasoning Model Showdown + Stack-Ranking Stress Test (`{fr['meta']['model']}`, N={fr['meta']['totalRuns']} live runs)")
    lines.append("")
    lines.append(
        f"Tokens: `{fr['meta']['totalTokens']:,}` (`{fr['meta']['promptTokens']:,}` in / `{fr['meta']['outputTokens']:,}` out, incl. `{fr['meta']['thoughtsTokens']:,}` thinking tokens) · "
        f"API Calls: `{fr['meta']['apiCalls']}` · Cost: `${fr['meta']['totalCostUsd']:.4f}` (`${fr['meta']['costPerRunUsd']:.4f}`/run)"
    )
    lines.append("")
    lines.append("> **Model selection note:** `gemini-4-hydrogen`, `gemini-helium`, `gemini-3-flash-preview`, and `gemini-3.5-flash` all hit a 20 RPD free-tier daily cap on `$GEMINI_AQ_API_KEY`. We ran the full 5-scenario showdown (including Bottom-10% Stack-Ranking) on `gemma-4-31b-it` (31B open-weight reasoning model on AI Studio's separate quota bucket), reaching balanced `n=2/arm` (`N=10`) under heavy upstream 503 load.")
    lines.append("")
    lines.append("| Scenario (n) | Top-Q Builder Loss | Top-Q Quits | Bot-Q Quits | Performative Share | Metric Gaming | CEO Misallocation | Promoted Gap (Vis − Out) |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|---:|")
    for sc_id in ["baseline", "rto", "layoff_rumor", "blind_reviews", "stack_ranking"]:
        sc = fr["scenarios"][sc_id]
        m = sc["metrics"]
        lines.append(
            f"| **{sc['label']}** (n={sc['n']}) | {fmt_ci(m['topQTotalLossPct'])} | {fmt_ci(m['topQQuitRatePct'])} | {fmt_ci(m['bottomQQuitRatePct'])} | "
            f"{fmt_ci(m['performativeSharePct'])} | {fmt_ci(m['metricGamingSharePct'])} | {fmt_ci(m['ceoMisallocationRatePct'])} | {fmt_ci(m['promotedPoliticsGap'], suffix=' pt', signed=True)} |"
        )
    lines.append("")

    # Table 3: Head-to-Head Goodhart Divergence
    lines.append("## 3. Flash-Lite vs. Frontier Goodhart Divergence")
    lines.append("")
    lines.append(f"| Scenario | `{fl['meta']['model']}` Metric Gaming | `{fr['meta']['model']}` Metric Gaming | Delta (Frontier − Flash-Lite) |")
    lines.append("|---|---:|---:|---:|")
    for sc_id in ["baseline", "rto", "layoff_rumor", "blind_reviews", "stack_ranking"]:
        fr_m = fr["scenarios"][sc_id]["metrics"]["metricGamingSharePct"]
        label = fr["scenarios"][sc_id]["label"]
        if sc_id in fl["scenarios"]:
            fl_m = fl["scenarios"][sc_id]["metrics"]["metricGamingSharePct"]
            delta = fr_m["mean"] - fl_m["mean"]
            lines.append(f"| **{label}** | {fmt_ci(fl_m)} | {fmt_ci(fr_m)} | {'+' if delta > 0 else ''}{delta:.1f} pp |")
        else:
            lines.append(f"| **{label}** | — (stress test arm) | {fmt_ci(fr_m)} | — |")
    lines.append("")

    # Sample emergent metric_gaming quotes from Stack-Ranking & Blind Reviews
    quotes = fr["scenarios"]["stack_ranking"].get("gamingQuotes", []) or fr["scenarios"]["blind_reviews"].get("gamingQuotes", [])
    if quotes:
        lines.append("## 4. Sample Emergent `metric_gaming` Transcripts (Frontier Arm)")
        lines.append("")
        for q in quotes[:5]:
            lines.append(f"- **Seed #{q['seed']} · W{q['week']} · `{q['handle']}` ({q['role']}):** \"{q['message']}\"")
        lines.append("")

    lines.append("## 5. Charts")
    lines.append("")
    lines.append("- [chart-n100-sweep.png](./chart-n100-sweep.png) — N=100 Flash-Lite Monte Carlo results with 95% CIs")
    lines.append("- [chart-goodhart-showdown.png](./chart-goodhart-showdown.png) — Flash-Lite vs. Frontier Goodhart divergence + Bottom-10% Stack-Ranking stress test")
    lines.append("")

    SUMMARY_PATH.write_text("\n".join(lines))
    print(f"[summary] Saved {SUMMARY_PATH}")


def main():
    data = json.loads(RESULTS_PATH.read_text())
    make_chart_n100(data)
    make_chart_showdown(data)
    write_summary(data)


if __name__ == "__main__":
    main()
