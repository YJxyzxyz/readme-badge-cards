#!/usr/bin/env python3
"""v0.5 project-cover sketches — round 2.

Three *different* compositions (not one poster recolored):
  marked  = 高台 / volume of continuous shipping (release mass + rising cumulative body)
  clsx    = 左实右空 (solid left climb, empty quiet right)
  debug   = 被空档切开 (form cut open by the 806-day release gap)
"""
from __future__ import annotations

import json
import math
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data" / "arcs.json").read_text())
OUT = ROOT
W, H = 1200, 630
TODAY = date(2026, 12, 5)


def escape(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def ts(iso: str) -> float:
    return datetime.fromisoformat(iso).replace(tzinfo=timezone.utc).timestamp()


def fmt_date(iso: str) -> str:
    d = date.fromisoformat(iso[:10])
    return d.strftime("%b %-d, %Y")


def series(name: str):
    d = DATA[name]
    hist = d["history"]
    weeks = [h["week"] for h in hist]
    totals = [float(h["total"]) for h in hist]
    stars_now = d["meta"]["stargazers_count"]
    base = stars_now - sum(totals)
    cum = []
    running = base
    for t in totals:
        running += t
        cum.append(running)
    return {
        "meta": d["meta"],
        "weeks": weeks,
        "totals": totals,
        "cum": cum,
        "base": base,
        "releases": d["releases"],
        "note": d["history_note"],
        "commits_52": d.get("commit_activity_52w_sum", 0),
        "hist_dates": [h["date"] for h in hist],
    }


def catmull(points: list[tuple[float, float]], step: int | None = None) -> str:
    if len(points) < 2:
        return ""
    if step is None:
        step = max(1, len(points) // 90)
    pts = points[::step]
    if pts[-1] != points[-1]:
        pts.append(points[-1])
    if len(pts) == 2:
        return f"M {pts[0][0]:.2f},{pts[0][1]:.2f} L {pts[1][0]:.2f},{pts[1][1]:.2f}"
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


def svg(body: str, bg: str) -> str:
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img">
{bg}
{body}
</svg>
'''


# ---------------------------------------------------------------------------
# MARKED — 高台: rising cumulative MASS + release-volume bars as the body
# Not a weekly-velocity polyline. Still-shipping is visible in the mass itself.
# ---------------------------------------------------------------------------
def render_marked(annotated: bool) -> str:
    s = series("markedjs/marked")
    # Cumulative stars within history window → always rising body
    t0, t1 = s["weeks"][0], s["weeks"][-1]
    x0, x1 = 70, 1130
    # Plateau sits high: map cumulative so the top surface is a high flat-ish deck
    y_deck = 200  # top of mass near end
    y_floor = 520
    c0, c1 = s["cum"][0], s["cum"][-1]

    def x_at(t):
        return x0 + (t - t0) / (t1 - t0) * (x1 - x0)

    def y_cum(c):
        # higher stars → higher on canvas (smaller y)
        return y_floor - (c - c0) / (c1 - c0) * (y_floor - y_deck)

    pts = [(x_at(t), y_cum(c)) for t, c in zip(s["weeks"], s["cum"])]
    top = catmull(pts)
    area = top + f" L {x1:.2f},{y_floor:.2f} L {x0:.2f},{y_floor:.2f} Z"

    # Release MASS by month in-window — vertical columns sitting ON the plateau body
    # (continuous shipping texture). Use all releases with dates in window + earlier
    # years shown as left gutter bars from full release list.
    by_month: dict[str, int] = defaultdict(int)
    for r in s["releases"]:
        by_month[r["date"][:7]] += 1

    # Build month columns from 2020-01 to 2026-11
    months = []
    y, m = 2020, 1
    while (y, m) <= (2026, 11):
        key = f"{y:04d}-{m:02d}"
        months.append((key, by_month.get(key, 0)))
        m += 1
        if m > 12:
            m = 1
            y += 1
    max_m = max(n for _, n in months) or 1

    # Columns drawn as a dense "shipping volume" band across the upper surface
    col_y0 = 250
    col_h_max = 200
    n = len(months)
    col_w = (x1 - x0) / n

    last = s["releases"][-1]
    sentence = "Still shipping: v18.4.0 landed Nov 30, 2026 — five days before this sketch."

    # Recent release density proof for 2026
    rel_2026 = sum(1 for r in s["releases"] if r["date"].startswith("2026"))

    bg = f'  <rect width="{W}" height="{H}" fill="#0b1220"/>'

    body = f'''
  <text x="70" y="48" fill="#64748b" font-family="ui-monospace, SF Mono, Menlo, monospace" font-size="13" letter-spacing="3">PROJECT COVER · VOLUME</text>
  <text x="70" y="96" fill="#e2e8f0" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="40" font-weight="700">markedjs/marked</text>

  <!-- rising cumulative mass (primary shape) -->
  <path d="{area}" fill="#1d4ed8" opacity="0.55"/>
  <path d="{top}" fill="none" stroke="#93c5fd" stroke-width="3" stroke-linecap="round"/>

  <!-- release-volume columns = continuous shipping body -->
  <g id="release-mass">
'''
    for i, (key, nrel) in enumerate(months):
        if nrel <= 0:
            continue
        cx = x0 + i * col_w
        h = max(6, (nrel / max_m) * col_h_max)
        # columns grow upward from a mid shelf so the mass reads as a 高台 of shipping
        y = y_floor - 40 - h
        # 2026 columns brighter — still shipping is in the ink
        fill = "#67e8f9" if key.startswith("2026") else "#38bdf8"
        op = 0.95 if key.startswith("2026") else 0.55
        body += f'    <rect x="{cx:.2f}" y="{y:.2f}" width="{max(2.2, col_w - 1):.2f}" height="{h:.2f}" fill="{fill}" opacity="{op}"/>\n'

    body += "  </g>\n"

    # Year marks under floor
    for year in range(2020, 2027):
        t = datetime(year, 1, 1, tzinfo=timezone.utc).timestamp()
        if t0 <= t <= t1:
            body += f'  <text x="{x_at(t):.1f}" y="{y_floor + 36}" fill="#475569" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">{year}</text>\n'

    # End cap marker on cumulative surface = latest release sitting on the high deck
    lx = x_at(ts(last["date"]))
    # find cum y at end
    ly = y_cum(s["cum"][-1])
    body += f'''
  <rect x="{lx - 5:.1f}" y="{ly - 14:.1f}" width="10" height="14" fill="#f0abfc"/>
  <text x="70" y="590" fill="#f8fafc" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="20" font-weight="600">{escape(sentence)}</text>
'''

    if annotated:
        body += f'''
  <g font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="620" y="40" width="520" height="200" rx="10" fill="#020617" stroke="#334155" stroke-width="1"/>
    <text x="640" y="70" fill="#93c5fd" font-size="14" font-weight="700">DATA MAP</text>
    <text x="640" y="98" fill="#e2e8f0" font-size="13">Blue MASS = cumulative stars in-window (always rising; base ≈ {int(s['base']):,} before 2020-01).</text>
    <text x="640" y="120" fill="#e2e8f0" font-size="13">Cyan/blue COLUMNS = releases per month (shipping volume).</text>
    <text x="640" y="142" fill="#e2e8f0" font-size="13">Bright cyan columns = 2026 releases ({rel_2026} this year) — still shipping.</text>
    <text x="640" y="164" fill="#e2e8f0" font-size="13">Pink cap on the deck = latest release {last['tag']} ({fmt_date(last['date'])}).</text>
    <text x="640" y="186" fill="#94a3b8" font-size="12">Not weekly new-star velocity (that series dips in 2026 and would fight this conclusion).</text>
    <text x="640" y="208" fill="#94a3b8" font-size="12">Star history incomplete before Jan 2020 (repo created Jul 24, 2011).</text>
  </g>
  <text x="{lx:.1f}" y="{ly - 22:.1f}" fill="#f0abfc" font-size="12" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">{last['tag']}</text>
'''

    return svg(body, bg)


# ---------------------------------------------------------------------------
# CLSX — 左实右空: solid climb on the left, empty quiet field on the right
# ---------------------------------------------------------------------------
def render_clsx(annotated: bool) -> str:
    s = series("lukeed/clsx")
    last = s["releases"][-1]
    last_t = ts(last["date"])
    days_quiet = (TODAY - date.fromisoformat(last["date"])).days

    t0, t1 = s["weeks"][0], s["weeks"][-1]
    # Split canvas hard at last release
    x_split = 70 + (last_t - t0) / (t1 - t0) * (1060)
    x0, x1 = 70, 1130
    y_top, y_bot = 180, 500

    # Left solid: cumulative rise until last release only
    pts = []
    for t, c in zip(s["weeks"], s["cum"]):
        if t > last_t:
            break
        pts.append((t, c))
    if not pts:
        pts = list(zip(s["weeks"][:2], s["cum"][:2]))
    c0, c1 = pts[0][1], pts[-1][1]

    def x_at(t):
        return x0 + (t - t0) / (t1 - t0) * (x1 - x0)

    def y_at(c):
        return y_bot - (c - c0) / max(1e-6, (c1 - c0)) * (y_bot - y_top)

    left_pts = [(x_at(t), y_at(c)) for t, c in pts]
    # Force end at split
    left_pts[-1] = (x_at(last_t), y_at(pts[-1][1]))
    top = catmull(left_pts, step=max(1, len(left_pts) // 40))
    area = top + f" L {x_at(last_t):.2f},{y_bot:.2f} L {x0:.2f},{y_bot:.2f} Z"

    # Release ticks only on the solid left
    ticks = []
    for r in s["releases"]:
        rt = ts(r["date"])
        if rt < t0 or rt > last_t:
            continue
        ticks.append((x_at(rt), r))

    sentence = f"Quiet since v2.1.1 on Apr 23, 2024 — {days_quiet} days without a release."

    bg = f'  <rect width="{W}" height="{H}" fill="#140d0a"/>'

    # Quiet field is structural emptiness — majority of canvas after split
    body = f'''
  <text x="70" y="48" fill="#78716c" font-family="ui-monospace, SF Mono, Menlo, monospace" font-size="13" letter-spacing="3">PROJECT COVER · SPLIT</text>
  <text x="70" y="96" fill="#fdba74" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="40" font-weight="700">lukeed/clsx</text>

  <!-- RIGHT: empty quiet field (protagonist of emptiness) -->
  <rect x="{x_at(last_t):.1f}" y="120" width="{x1 - x_at(last_t):.1f}" height="420" fill="#1c1410"/>
  <line x1="{x_at(last_t):.1f}" y1="120" x2="{x_at(last_t):.1f}" y2="540" stroke="#f97316" stroke-width="3"/>

  <!-- LEFT: solid cumulative body up to last release -->
  <path d="{area}" fill="#ea580c" opacity="0.85"/>
  <path d="{top}" fill="none" stroke="#fdba74" stroke-width="3"/>
'''
    for tx, r in ticks:
        body += f'  <line x1="{tx:.1f}" y1="{y_bot:.1f}" x2="{tx:.1f}" y2="{y_bot + 16:.1f}" stroke="#fed7aa" stroke-width="2"/>\n'

    # Label in the empty field (allowed label on the turning point)
    mid_x = (x_at(last_t) + x1) / 2
    body += f'''
  <text x="{mid_x:.1f}" y="300" fill="#a8a29e" font-family="ui-monospace, Menlo, monospace" font-size="15" text-anchor="middle" letter-spacing="4">QUIET FIELD</text>
  <text x="{mid_x:.1f}" y="328" fill="#78716c" font-family="ui-monospace, Menlo, monospace" font-size="13" text-anchor="middle">{days_quiet} DAYS · NO RELEASE</text>

  <text x="{x_at(last_t):.1f}" y="112" fill="#fb923c" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">v2.1.1 · Apr 23, 2024</text>

  <text x="70" y="590" fill="#fafaf9" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="20" font-weight="600">{escape(sentence)}</text>
'''

    # Minimal year marks on left only + one on far right for scale
    for year in (2020, 2021, 2022, 2023, 2024):
        t = datetime(year, 1, 1, tzinfo=timezone.utc).timestamp()
        if t0 <= t <= last_t:
            body += f'  <text x="{x_at(t):.1f}" y="{y_bot + 36}" fill="#57534e" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">{year}</text>\n'
    body += f'  <text x="{x1:.1f}" y="{y_bot + 36}" fill="#57534e" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="end">2026</text>\n'

    if annotated:
        peak_year_stars = 2315  # from prior analysis; keep honest via recomputation
        by_year = defaultdict(int)
        for h, tot in zip(s["hist_dates"], s["totals"]):
            by_year[h[:4]] += tot
        peak_year_stars = int(by_year.get("2023", 0))
        body += f'''
  <g font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="70" y="400" width="430" height="130" rx="10" fill="#0c0a09" stroke="#44403c" stroke-width="1"/>
    <text x="88" y="428" fill="#fdba74" font-size="14" font-weight="700">DATA MAP</text>
    <text x="88" y="452" fill="#e7e5e4" font-size="13">LEFT solid = cumulative stars until last release (rising body).</text>
    <text x="88" y="474" fill="#e7e5e4" font-size="13">Orange edge = cutoff at v2.1.1 ({fmt_date(last['date'])}).</text>
    <text x="88" y="496" fill="#e7e5e4" font-size="13">RIGHT empty field = no releases for {days_quiet} days (structure, not ornament).</text>
    <text x="88" y="518" fill="#a8a29e" font-size="12">Ticks = releases on the solid side only. Commits last 52w: {s['commits_52']}. 2023 new stars: {peak_year_stars}.</text>
  </g>
'''

    return svg(body, bg)


# ---------------------------------------------------------------------------
# DEBUG — 被空档切开: a release-chain / bar cut open by the 806-day gap
# Not a green line chart.
# ---------------------------------------------------------------------------
def render_debug(annotated: bool) -> str:
    s = series("debug-js/debug")
    # Focus on release chain as primary form; gap is a literal void that cuts it
    rels = [r for r in s["releases"] if r["date"] >= "2016-01-01"]
    # Use full release list sorted
    rels = sorted(s["releases"], key=lambda r: r["date"])

    # Find the famous gap 4.3.4 → 4.3.5
    gap_a = next(r for r in rels if r["tag"] == "4.3.4")
    gap_b = next(r for r in rels if r["tag"] == "4.3.5")
    gap_days = (date.fromisoformat(gap_b["date"]) - date.fromisoformat(gap_a["date"])).days

    last = rels[-1]
    days_since = (TODAY - date.fromisoformat(last["date"])).days

    # Composition: horizontal BEAD/CHAIN of releases across the middle.
    # Each release = a block; the gap is a wide empty cut — the shape is severed.
    # Block height encodes yearly vitality (new stars that year) so late blocks are thinner
    # = quiet maintenance without being a polyline chart.

    by_year_stars = defaultdict(float)
    for h, tot in zip(s["hist_dates"], s["totals"]):
        by_year_stars[h[:4]] += tot
    # For years before history window, use a nominal mid height from early release era
    # (honest: no star-history) — mark as unknown with medium stub

    # Layout: title top-left; chain across center; sentence bottom.
    # Left segment (releases before gap), VOID cut, right segment (after gap).

    before = [r for r in rels if r["date"] <= gap_a["date"]]
    after = [r for r in rels if r["date"] >= gap_b["date"]]

    chain_y = 320
    x_left0, x_left1 = 70, 520   # before-gap segment
    x_right0, x_right1 = 780, 1130  # after-gap segment
    # void between 520 and 780

    def block_height(rdate: str) -> float:
        year = rdate[:4]
        if year in by_year_stars and by_year_stars[year] > 0:
            # scale: 2020 had 890 → tall; 2026 had 130 → short
            v = by_year_stars[year]
            return 36 + (v / 890.0) * 110
        # pre-2020 releases: no weekly history — fixed mid stub, labeled in annotated
        return 70

    def place_blocks(items, x0, x1):
        if not items:
            return []
        slot = (x1 - x0) / len(items)
        out = []
        for i, r in enumerate(items):
            cx = x0 + i * slot + slot * 0.1
            bw = max(4, slot * 0.8)
            bh = block_height(r["date"])
            out.append((cx, bw, bh, r))
        return out

    left_blocks = place_blocks(before, x_left0, x_left1)
    right_blocks = place_blocks(after, x_right0, x_right1)

    sentence = f"Cut by silence: 806 days with no release between 4.3.4 (Mar 17, 2022) and 4.3.5 (May 31, 2024)."

    # Secondary: yearly star totals as a faint step under the void only? Skip — keep form pure.
    # Show declining year labels as thin floor marks under the whole width for honesty on quieting
    years_floor = [("2020", 890), ("2021", 692), ("2022", 653), ("2023", 449), ("2024", 353), ("2025", 290), ("2026", 130)]

    bg = f'  <rect width="{W}" height="{H}" fill="#071510"/>'

    body = f'''
  <text x="70" y="48" fill="#3f7866" font-family="ui-monospace, SF Mono, Menlo, monospace" font-size="13" letter-spacing="3">PROJECT COVER · SEVERED CHAIN</text>
  <text x="70" y="96" fill="#a7f3d0" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="40" font-weight="700">debug-js/debug</text>

  <!-- THE CUT (empty gap is structural) -->
  <rect x="520" y="160" width="260" height="320" fill="#04110c"/>
  <text x="650" y="300" fill="#6ee7b7" font-family="ui-monospace, Menlo, monospace" font-size="14" text-anchor="middle" letter-spacing="3">806-DAY CUT</text>
  <text x="650" y="324" fill="#4b7c6b" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">NO RELEASE</text>
  <line x1="520" y1="160" x2="520" y2="480" stroke="#34d399" stroke-width="2" stroke-dasharray="6 6"/>
  <line x1="780" y1="160" x2="780" y2="480" stroke="#34d399" stroke-width="2" stroke-dasharray="6 6"/>
'''

    # Draw left chain (taller earlier blocks)
    for cx, bw, bh, r in left_blocks:
        y = chain_y - bh / 2
        body += f'  <rect x="{cx:.1f}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="2" fill="#10b981" opacity="0.85"/>\n'
    for cx, bw, bh, r in right_blocks:
        y = chain_y - bh / 2
        # later blocks shorter = quieter years
        body += f'  <rect x="{cx:.1f}" y="{y:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="2" fill="#6ee7b7" opacity="0.75"/>\n'

    # Tag the gap edges
    body += f'''
  <text x="510" y="500" fill="#6ee7b7" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="end">4.3.4 · Mar 17, 2022</text>
  <text x="790" y="500" fill="#6ee7b7" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="start">4.3.5 · May 31, 2024</text>
  <text x="1130" y="500" fill="#4b7c6b" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="end">last {last['tag']} · {fmt_date(last['date'])}</text>

  <text x="70" y="590" fill="#ecfdf5" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="18" font-weight="600">{escape(sentence)}</text>
'''

    # Tiny declining vitality legend along bottom edge as secondary labeled texture (optional thin bars)
    # Place under title area as a row of year stubs — secondary, labeled in annotated only
    if annotated:
        vx0 = 70
        for i, (year, stars) in enumerate(years_floor):
            h = 8 + (stars / 890) * 40
            body += f'  <rect x="{vx0 + i * 54}" y="{140 - h}" width="40" height="{h}" fill="#065f46" opacity="0.9"/>\n'
            body += f'  <text x="{vx0 + i * 54 + 20}" y="152" fill="#4b7c6b" font-size="10" text-anchor="middle" font-family="ui-monospace, Menlo, monospace">{year}</text>\n'

        body += f'''
  <g font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif">
    <rect x="620" y="40" width="520" height="175" rx="10" fill="#020c09" stroke="#115e59" stroke-width="1"/>
    <text x="640" y="68" fill="#6ee7b7" font-size="14" font-weight="700">DATA MAP</text>
    <text x="640" y="94" fill="#d1fae5" font-size="13">BLOCKS = individual GitHub Releases (chain of shipping events).</text>
    <text x="640" y="116" fill="#d1fae5" font-size="13">Block height = that year’s new stars when known (2020–2026 history).</text>
    <text x="640" y="138" fill="#d1fae5" font-size="13">Pre-2020 blocks use a mid stub (no weekly star history for those years).</text>
    <text x="640" y="160" fill="#d1fae5" font-size="13">CENTER VOID = the 806-day cut between {gap_a['tag']} and {gap_b['tag']}.</text>
    <text x="640" y="182" fill="#6ee7b7" font-size="12">Top mini-bars (annotated only) = yearly new stars 2020–2026 (890→130). Not the primary form.</text>
  </g>
'''
    else:
        # On clean cover, still show a subtle height legend? Skip — keep the severed chain pure.
        pass

    return svg(body, bg)


def write(name: str, content: str):
    path = OUT / name
    path.write_text(content)
    print("wrote", path.name, path.stat().st_size)


def main():
    write("marked-cover.svg", render_marked(False))
    write("marked-cover-annotated.svg", render_marked(True))
    write("clsx-cover.svg", render_clsx(False))
    write("clsx-cover-annotated.svg", render_clsx(True))
    write("debug-cover.svg", render_debug(False))
    write("debug-cover-annotated.svg", render_debug(True))


if __name__ == "__main__":
    main()
