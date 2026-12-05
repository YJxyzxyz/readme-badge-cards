#!/usr/bin/env python3
"""Generate v0.5 project-cover sketches from real GitHub arc data."""
from __future__ import annotations

import json
import math
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data" / "arcs.json").read_text())
OUT = ROOT

W, H = 1200, 630  # OG-ish
TODAY = date(2026, 12, 5)


def smooth(values: list[float], win: int = 7) -> list[float]:
    if not values:
        return []
    out = []
    for i in range(len(values)):
        lo = max(0, i - win // 2)
        hi = min(len(values), i + win // 2 + 1)
        out.append(sum(values[lo:hi]) / (hi - lo))
    return out


def catmull_rom_path(points: list[tuple[float, float]], closed: bool = False) -> str:
    """Smooth path through points."""
    if len(points) < 2:
        return ""
    if len(points) == 2:
        (x0, y0), (x1, y1) = points
        return f"M {x0:.2f},{y0:.2f} L {x1:.2f},{y1:.2f}"
    # downsample for manageable SVG
    step = max(1, len(points) // 80)
    pts = points[::step]
    if pts[-1] != points[-1]:
        pts.append(points[-1])
    d = [f"M {pts[0][0]:.2f},{pts[0][1]:.2f}"]
    for i in range(len(pts) - 1):
        p0 = pts[i - 1] if i > 0 else pts[i]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[i + 2] if i + 2 < len(pts) else pts[i + 1]
        c1x = p1[0] + (p2[0] - p0[0]) / 6
        c1y = p1[1] + (p2[1] - p0[1]) / 6
        c2x = p2[0] - (p3[0] - p1[0]) / 6
        c2y = p2[1] - (p3[1] - p1[1]) / 6
        d.append(f"C {c1x:.2f},{c1y:.2f} {c2x:.2f},{c2y:.2f} {p2[0]:.2f},{p2[1]:.2f}")
    return " ".join(d)


def escape(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def series(name: str):
    d = DATA[name]
    hist = d["history"]
    weeks = [h["week"] for h in hist]
    totals = [float(h["total"]) for h in hist]
    sm = smooth(totals, 9)
    # cumulative ending at current stars
    stars_now = d["meta"]["stargazers_count"]
    base = stars_now - sum(totals)
    cum = []
    running = base
    for t in totals:
        running += t
        cum.append(running)
    releases = d["releases"]
    return {
        "meta": d["meta"],
        "weeks": weeks,
        "totals": totals,
        "smooth": sm,
        "cum": cum,
        "base": base,
        "releases": releases,
        "note": d["history_note"],
        "commits_52": d.get("commit_activity_52w_sum", 0),
    }


def map_x(t: float, t0: float, t1: float, x0: float, x1: float) -> float:
    if t1 == t0:
        return x0
    return x0 + (t - t0) / (t1 - t0) * (x1 - x0)


def map_y(v: float, vmin: float, vmax: float, y0: float, y1: float) -> float:
    """v high -> y near y0 (top of chart area). y0 is top, y1 is bottom."""
    if vmax == vmin:
        return (y0 + y1) / 2
    return y1 - (v - vmin) / (vmax - vmin) * (y1 - y0)


def wrap_text(text: str, max_chars: int = 52) -> list[str]:
    words = text.split()
    lines, cur = [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if len(trial) <= max_chars:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def svg_shell(body: str, bg: str) -> str:
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img">
  <defs>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="18" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <linearGradient id="fadeR" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.35"/>
    </linearGradient>
  </defs>
  {bg}
  {body}
</svg>
'''


# ---------- MARKED: high sustained plateau / still sailing ----------
def render_marked(annotated: bool) -> str:
    s = series("markedjs/marked")
    t0, t1 = s["weeks"][0], s["weeks"][-1]
    # chart region — full-bleed wave across lower 2/3
    x0, x1 = 60, 1140
    y_top, y_bot = 210, 520

    vel = s["smooth"]
    vmin, vmax = min(vel), max(vel)
    # pad so plateau sits high
    vmax = vmax * 1.05
    vmin = min(vmin * 0.7, vmin)

    pts = [
        (map_x(t, t0, t1, x0, x1), map_y(v, vmin, vmax, y_top, y_bot))
        for t, v in zip(s["weeks"], vel)
    ]
    line = catmull_rom_path(pts)
    # area under curve
    area = line + f" L {x1:.2f},{y_bot:.2f} L {x0:.2f},{y_bot:.2f} Z"

    # release ticks — sample major-ish: every version bump to .0 or yearly densify
    ticks = []
    for r in s["releases"]:
        try:
            rd = datetime.fromisoformat(r["date"]).replace(tzinfo=timezone.utc).timestamp()
        except ValueError:
            continue
        if rd < t0 or rd > t1:
            continue
        # denser visual: show all but tiny
        tx = map_x(rd, t0, t1, x0, x1)
        ticks.append((tx, r))

    # pick annotation points
    last = s["releases"][-1]
    # find week of ~30k cross
    mil_x = None
    mil_label = None
    for i, c in enumerate(s["cum"]):
        if c >= 30000:
            mil_x = map_x(s["weeks"][i], t0, t1, x0, x1)
            mil_label = f"~30k stars · {s['history'][i]['date'] if False else datetime.fromtimestamp(s['weeks'][i], timezone.utc).strftime('%b %Y')}"
            # recompute date properly
            mil_label = f"Crossed ~30k stars · {datetime.fromtimestamp(s['weeks'][i], timezone.utc).strftime('%b %-d, %Y')}"
            break

    sentence = "Still shipping: v18.4.0 landed Nov 30, 2026 — five days before this sketch."
    # year labels
    year_marks = []
    for year in range(2020, 2027):
        ts = datetime(year, 1, 1, tzinfo=timezone.utc).timestamp()
        if t0 <= ts <= t1:
            year_marks.append((map_x(ts, t0, t1, x0, x1), str(year)))

    bg = f'''
  <rect width="{W}" height="{H}" fill="#070b16"/>
  <circle cx="980" cy="80" r="220" fill="#22d3ee" opacity="0.12"/>
  <circle cx="200" cy="560" r="260" fill="#818cf8" opacity="0.14"/>
  <circle cx="700" cy="300" r="180" fill="#f0abfc" opacity="0.08"/>
'''
    body = f'''
  <text x="60" y="58" fill="#94a3b8" font-family="ui-monospace, SF Mono, Menlo, Consolas, monospace" font-size="14" letter-spacing="3">PROJECT COVER · ARC SHAPE</text>
  <text x="60" y="108" fill="#a5f3fc" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="42" font-weight="700">markedjs/marked</text>
  {f'<text x="60" y="148" fill="#cbd5e1" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="18">Filled ribbon = smoothed weekly new stars; stays high 2020–2025.</text>' if annotated else ''}

  <!-- vitality area: smoothed weekly new stars -->
  <path d="{area}" fill="#67e8f9" opacity="0.18"/>
  <path d="{line}" fill="none" stroke="#67e8f9" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- dense release micro-ticks along baseline of energy -->
  <g opacity="0.55">
'''
    # show subset of ticks for readability (~1 per few releases)
    for i, (tx, r) in enumerate(ticks):
        if i % 3 != 0 and r["tag"] not in (last["tag"],):
            continue
        body += f'    <line x1="{tx:.1f}" y1="{y_bot-8}" x2="{tx:.1f}" y2="{y_bot+10}" stroke="#e9d5ff" stroke-width="1.5"/>\n'
    body += "  </g>\n"

    # last release marker on the curve
    last_ts = datetime.fromisoformat(last["date"]).replace(tzinfo=timezone.utc).timestamp()
    lx = map_x(last_ts, t0, t1, x0, x1)
    # y at nearest week
    nearest = min(range(len(s["weeks"])), key=lambda i: abs(s["weeks"][i] - last_ts))
    ly = map_y(vel[nearest], vmin, vmax, y_top, y_bot)
    body += f'''
  <circle cx="{lx:.1f}" cy="{ly:.1f}" r="8" fill="#f0abfc" stroke="#fff" stroke-width="2"/>
'''

    for x, lab in year_marks:
        body += f'  <text x="{x:.1f}" y="{y_bot+36}" fill="#64748b" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">{lab}</text>\n'

    # sentence
    body += f'''
  <text x="60" y="590" fill="#f8fafc" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="20" font-weight="600">{escape(sentence)}</text>
'''

    if annotated:
        body += f'''
  <!-- annotations -->
  <g font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="620" y="200" width="520" height="168" rx="12" fill="#0b1224" stroke="#ffffff30" stroke-width="1"/>
    <text x="640" y="230" fill="#a5f3fc" font-size="14" font-weight="700">DATA MAP</text>
    <text x="640" y="258" fill="#e2e8f0" font-size="13">Cyan ribbon = 9-week smoothed weekly new stars (2020-01 → 2026-11).</text>
    <text x="640" y="280" fill="#e2e8f0" font-size="13">Height stays high: ~2.4k–2.8k new stars/year 2020–2025.</text>
    <text x="640" y="302" fill="#e2e8f0" font-size="13">Violet ticks = GitHub Releases (191 from v0.3.7 to v18.4.0).</text>
    <text x="640" y="324" fill="#e2e8f0" font-size="13">Pink dot = latest release v18.4.0 on Nov 30, 2026.</text>
    <text x="640" y="346" fill="#94a3b8" font-size="12">History window incomplete before Jan 2020 (repo created Jul 2011).</text>
  </g>
  <line x1="{lx:.1f}" y1="{ly:.1f}" x2="{lx:.1f}" y2="180" stroke="#f0abfc" stroke-width="1" stroke-dasharray="4 4" opacity="0.7"/>
  <text x="{lx:.1f}" y="174" fill="#f0abfc" font-size="12" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">v18.4.0</text>
'''
        if mil_x:
            body += f'''
  <circle cx="{mil_x:.1f}" cy="{map_y(vel[min(range(len(s['weeks'])), key=lambda i: abs(map_x(s['weeks'][i], t0,t1,x0,x1)-mil_x))], vmin, vmax, y_top, y_bot):.1f}" r="6" fill="#fbbf24" stroke="#fff" stroke-width="1.5"/>
  <text x="{mil_x:.1f}" y="{y_top-12}" fill="#fbbf24" font-size="12" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">{escape(mil_label)}</text>
'''

    return svg_shell(body, bg)


# ---------- CLSX: rise then long quiet flat ----------
def render_clsx(annotated: bool) -> str:
    s = series("lukeed/clsx")
    t0, t1 = s["weeks"][0], s["weeks"][-1]
    x0, x1 = 80, 1120
    y_top, y_bot = 230, 480

    vel = s["smooth"]
    vmin, vmax = 0.0, max(vel) * 1.08
    pts = [
        (map_x(t, t0, t1, x0, x1), map_y(v, vmin, vmax, y_top, y_bot))
        for t, v in zip(s["weeks"], vel)
    ]
    line = catmull_rom_path(pts)

    last = s["releases"][-1]
    last_ts = datetime.fromisoformat(last["date"]).replace(tzinfo=timezone.utc).timestamp()
    last_x = map_x(last_ts, t0, t1, x0, x1)
    days_quiet = (TODAY - date.fromisoformat(last["date"])).days

    # v2.0.0 for major mark
    v2 = next((r for r in s["releases"] if r["tag"] == "v2.0.0"), None)
    v2_x = None
    if v2:
        v2_ts = datetime.fromisoformat(v2["date"]).replace(tzinfo=timezone.utc).timestamp()
        v2_x = map_x(v2_ts, t0, t1, x0, x1)

    # peak week
    peak_i = max(range(len(vel)), key=lambda i: vel[i])
    peak_x, peak_y = pts[peak_i]
    peak_date = datetime.fromtimestamp(s["weeks"][peak_i], timezone.utc).strftime("%b %Y")

    nearest_last = min(range(len(s["weeks"])), key=lambda i: abs(s["weeks"][i] - last_ts))
    last_y = pts[nearest_last][1]

    sentence = f"Quiet since v2.1.1 on Apr 23, 2024 — {days_quiet} days without a release."

    bg = f'''
  <rect width="{W}" height="{H}" fill="#0c0a09"/>
  <circle cx="260" cy="160" r="200" fill="#fb923c" opacity="0.14"/>
  <circle cx="1000" cy="500" r="280" fill="#44403c" opacity="0.35"/>
'''
    # quiet field (right side after last release)
    body = f'''
  <text x="60" y="58" fill="#a8a29e" font-family="ui-monospace, SF Mono, Menlo, Consolas, monospace" font-size="14" letter-spacing="3">PROJECT COVER · ARC SHAPE</text>
  <text x="60" y="108" fill="#fdba74" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="42" font-weight="700">lukeed/clsx</text>
  {f'<text x="60" y="148" fill="#d6d3d1" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="18">Climb → crest → quiet shelf after last release.</text>' if annotated else ''}

  <!-- quiet field after last release -->
  <rect x="{last_x:.1f}" y="{y_top-30}" width="{max(0, x1-last_x):.1f}" height="{y_bot - y_top + 60}" fill="#292524" opacity="0.55"/>
  <text x="{(last_x+x1)/2:.1f}" y="{y_top-8}" fill="#a8a29e" font-size="13" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" letter-spacing="2">QUIET FIELD · NO RELEASES</text>

  <path d="{line}" fill="none" stroke="#fb923c" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- horizon guide for the flat -->
  <line x1="{last_x:.1f}" y1="{y_bot}" x2="{x1}" y2="{y_bot}" stroke="#78716c" stroke-width="2" stroke-dasharray="6 8" opacity="0.7"/>

  <circle cx="{peak_x:.1f}" cy="{peak_y:.1f}" r="8" fill="#fbbf24" stroke="#fff" stroke-width="2"/>
  <circle cx="{last_x:.1f}" cy="{last_y:.1f}" r="8" fill="#f97316" stroke="#fff" stroke-width="2"/>
'''

    # year marks
    for year in range(2020, 2027):
        ts = datetime(year, 1, 1, tzinfo=timezone.utc).timestamp()
        if t0 <= ts <= t1:
            x = map_x(ts, t0, t1, x0, x1)
            body += f'  <text x="{x:.1f}" y="{y_bot+40}" fill="#78716c" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">{year}</text>\n'

    # release ticks (only 12 — show all)
    for r in s["releases"]:
        ts = datetime.fromisoformat(r["date"]).replace(tzinfo=timezone.utc).timestamp()
        if ts < t0:
            continue
        x = map_x(ts, t0, t1, x0, x1)
        body += f'  <line x1="{x:.1f}" y1="{y_bot-6}" x2="{x:.1f}" y2="{y_bot+14}" stroke="#fdba74" stroke-width="2"/>\n'

    body += f'''
  <text x="60" y="590" fill="#fafaf9" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="20" font-weight="600">{escape(sentence)}</text>
'''

    if annotated:
        body += f'''
  <g font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="60" y="400" width="560" height="150" rx="12" fill="#1c1917" stroke="#ffffff25" stroke-width="1"/>
    <text x="80" y="430" fill="#fdba74" font-size="14" font-weight="700">DATA MAP</text>
    <text x="80" y="456" fill="#e7e5e4" font-size="13">Orange stroke = 9-week smoothed weekly new stars.</text>
    <text x="80" y="478" fill="#e7e5e4" font-size="13">Yellow crest ≈ peak inflow around {peak_date} (2023 peak year: 2,315).</text>
    <text x="80" y="500" fill="#e7e5e4" font-size="13">Orange dot / shaded band = after v2.1.1 (Apr 23, 2024).</text>
    <text x="80" y="522" fill="#e7e5e4" font-size="13">Commit activity last 52 weeks: {s['commits_52']} (flat). 2026 new stars: 404.</text>
    <text x="80" y="540" fill="#a8a29e" font-size="12">Ticks = all 12 GitHub Releases (v1.0.1 → v2.1.1). History from Jan 2020.</text>
  </g>
  <text x="{peak_x:.1f}" y="{peak_y-16}" fill="#fbbf24" font-size="12" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">crest</text>
  <text x="{last_x:.1f}" y="{last_y-18}" fill="#fb923c" font-size="12" text-anchor="start" font-family="ui-monospace, Menlo, monospace">v2.1.1 · Apr 23, 2024</text>
'''
        if v2_x:
            body += f'  <text x="{v2_x:.1f}" y="{y_bot+28}" fill="#fdba74" font-size="11" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">v2.0.0</text>\n'

    return svg_shell(body, bg)


# ---------- DEBUG: long descending quiet maintenance ----------
def render_debug(annotated: bool) -> str:
    s = series("debug-js/debug")
    t0, t1 = s["weeks"][0], s["weeks"][-1]
    x0, x1 = 70, 1130
    y_top, y_bot = 200, 500

    vel = s["smooth"]
    vmin, vmax = 0.0, max(vel) * 1.1
    pts = [
        (map_x(t, t0, t1, x0, x1), map_y(v, vmin, vmax, y_top, y_bot))
        for t, v in zip(s["weeks"], vel)
    ]
    line = catmull_rom_path(pts)

    # long release gap 4.3.4 → 4.3.5 (2022-03-17 → 2024-05-31) = 806 days
    gap_a = date(2022, 3, 17)
    gap_b = date(2024, 5, 31)
    gap_ax = map_x(datetime(2022, 3, 17, tzinfo=timezone.utc).timestamp(), t0, t1, x0, x1)
    gap_bx = map_x(datetime(2024, 5, 31, tzinfo=timezone.utc).timestamp(), t0, t1, x0, x1)

    last = s["releases"][-1]
    last_ts = datetime.fromisoformat(last["date"]).replace(tzinfo=timezone.utc).timestamp()
    last_x = map_x(last_ts, t0, t1, x0, x1)
    nearest = min(range(len(s["weeks"])), key=lambda i: abs(s["weeks"][i] - last_ts))
    last_y = pts[nearest][1]
    days_quiet = (TODAY - date.fromisoformat(last["date"])).days

    # 10k crossing
    cross_x = cross_label = None
    for i, c in enumerate(s["cum"]):
        if c >= 10000:
            cross_x = map_x(s["weeks"][i], t0, t1, x0, x1)
            cross_label = datetime.fromtimestamp(s["weeks"][i], timezone.utc).strftime("%b %-d, %Y")
            break

    sentence = "Quietly maintained: new stars fell from 890 in 2020 to 130 in 2026."

    bg = f'''
  <rect width="{W}" height="{H}" fill="#04140f"/>
  <circle cx="160" cy="120" r="180" fill="#34d399" opacity="0.10"/>
  <circle cx="900" cy="420" r="300" fill="#064e3b" opacity="0.45"/>
'''
    body = f'''
  <text x="60" y="58" fill="#6ee7b7" font-family="ui-monospace, SF Mono, Menlo, Consolas, monospace" font-size="14" letter-spacing="3" opacity="0.8">PROJECT COVER · ARC SHAPE</text>
  <text x="60" y="108" fill="#a7f3d0" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="42" font-weight="700">debug-js/debug</text>
  {f'<text x="60" y="148" fill="#a7f3d0" opacity="0.75" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="18">Long descending quiet-maintenance slope.</text>' if annotated else ''}

  <!-- long quiet gap band -->
  <rect x="{gap_ax:.1f}" y="{y_top-20}" width="{gap_bx-gap_ax:.1f}" height="{y_bot-y_top+40}" fill="#064e3b" opacity="0.35" stroke="#10b981" stroke-width="1" stroke-dasharray="5 7"/>
  <text x="{(gap_ax+gap_bx)/2:.1f}" y="{y_top-4}" fill="#6ee7b7" font-size="12" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" letter-spacing="1">806-DAY RELEASE GAP</text>

  <!-- descending stroke -->
  <path d="{line}" fill="none" stroke="#34d399" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- calm horizon on the right -->
  <line x1="{last_x:.1f}" y1="{y_bot-4}" x2="{x1}" y2="{y_bot-4}" stroke="#6ee7b7" stroke-width="2" opacity="0.35"/>

  <circle cx="{last_x:.1f}" cy="{last_y:.1f}" r="8" fill="#6ee7b7" stroke="#fff" stroke-width="2"/>
'''

    # sparse release ticks
    for r in s["releases"]:
        ts = datetime.fromisoformat(r["date"]).replace(tzinfo=timezone.utc).timestamp()
        if ts < t0 or ts > t1:
            continue
        x = map_x(ts, t0, t1, x0, x1)
        body += f'  <line x1="{x:.1f}" y1="{y_bot-4}" x2="{x:.1f}" y2="{y_bot+16}" stroke="#6ee7b7" stroke-width="1.5" opacity="0.7"/>\n'

    for year in range(2020, 2027):
        ts = datetime(year, 1, 1, tzinfo=timezone.utc).timestamp()
        if t0 <= ts <= t1:
            x = map_x(ts, t0, t1, x0, x1)
            body += f'  <text x="{x:.1f}" y="{y_bot+40}" fill="#047857" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">{year}</text>\n'

    body += f'''
  <text x="60" y="590" fill="#ecfdf5" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="20" font-weight="600">{escape(sentence)}</text>
'''

    if annotated:
        body += f'''
  <g font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="640" y="168" width="500" height="175" rx="12" fill="#022c22" stroke="#10b98155" stroke-width="1"/>
    <text x="660" y="198" fill="#6ee7b7" font-size="14" font-weight="700">DATA MAP</text>
    <text x="660" y="224" fill="#d1fae5" font-size="13">Green stroke = 9-week smoothed weekly new stars.</text>
    <text x="660" y="246" fill="#d1fae5" font-size="13">Shape falls year by year: 890 (2020) → 130 (2026).</text>
    <text x="660" y="268" fill="#d1fae5" font-size="13">Dashed band = no release from 4.3.4 (Mar 17, 2022)</text>
    <text x="660" y="288" fill="#d1fae5" font-size="13">to 4.3.5 (May 31, 2024) — 806 days.</text>
    <text x="660" y="310" fill="#d1fae5" font-size="13">Dot = last release 4.4.3 on Sep 13, 2025 ({days_quiet} days ago).</text>
    <text x="660" y="332" fill="#6ee7b7" font-size="12">Why this repo: mid-size (~11.5k★), clear busy→quiet arc, unlike marked’s plateau or clsx’s post-v2 shelf.</text>
  </g>
  <text x="{last_x:.1f}" y="{last_y-16}" fill="#a7f3d0" font-size="12" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">4.4.3 · Sep 13, 2025</text>
'''
        if cross_x:
            body += f'''
  <circle cx="{cross_x:.1f}" cy="{y_bot-80}" r="5" fill="#fbbf24"/>
  <text x="{cross_x:.1f}" y="{y_bot-92}" fill="#fbbf24" font-size="11" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">~10k stars · {cross_label}</text>
'''

    return svg_shell(body, bg)


def write_svg(name: str, content: str):
    path = OUT / name
    path.write_text(content)
    print("wrote", path, "bytes", path.stat().st_size)


def main():
    write_svg("marked-cover.svg", render_marked(False))
    write_svg("marked-cover-annotated.svg", render_marked(True))
    write_svg("clsx-cover.svg", render_clsx(False))
    write_svg("clsx-cover-annotated.svg", render_clsx(True))
    write_svg("debug-cover.svg", render_debug(False))
    write_svg("debug-cover-annotated.svg", render_debug(True))


if __name__ == "__main__":
    main()
