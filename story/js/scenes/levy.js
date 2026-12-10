/* levy.js - scene 7, "What the levy can pay for" (side layout, 5 steps).
 *
 *   7.1  A full-width 100% bar of the $14.1M the levy adds for materials: digital $9.4M (rust) and print $4.7M
 *        (blue), each share written on its segment and each value and name above it; a curly brace under the bar
 *        points to the total in large type. Print joins the proposal's
 *        physical books ($2.2M) and Peak Picks ($2.5M); the tooltip and the table keep them apart.
 *   7.2  The rust segment shrinks onto the dollar scale used next (its end at $9.4M), lifts into the money lane,
 *        and collapses into a dashed ink line at $9.4M; only when rust has reached opacity 0 does the central
 *        need bar (e-audiobook oxblood + e-book ochre, hatched)
 *        grow past it: "$3.5M short".
 *   7.3  A blue hatched "print savings" block (picture books kept at 2025) slides up and docks after $9.4M; a
 *        second dashed line at levy + savings. The verdict is worded from the margin: "About even, if print savings
 *        move to digital" within $0.25M, else "Covered ..." or "Short, even with print savings".
 *   7.4  Low appears quietly; High grows past both lines to the edge of the fixed $0-25M scale, labeled
 *        "About $11M short, even with print savings" (High need - levy digital money - High's own print savings).
 *        "Covered if print savings move to digital" steps back to --muted (full opacity).
 *   7.5  Crossfade (new unit: per year) to annual columns 2027-2033: need (hatched rust) against the money
 *        available each year (ink step line), with a Central / High segmented control. Each path has its own
 *        y domain (Central $0-4M, High $0-7M); a toggle morphs the axis, gridlines, columns, and line together.
 *        Every visit to 7.5 from another step or scene opens on Central; a resize or theme redraw keeps the
 *        viewer's choice (ctx.keep.levyPath is the one state).
 *
 * Steps 7.2-7.4 share one fixed, zero-based scale, titled "Extra digital need, 2027-2033 total". render()
 * draws the full state of a step from the current DOM: transitions start where the marks are, so PageUp
 * reverses every morph and any jump works. Rust and ochre are never on screen together: inside the scene
 * the incoming color waits until the outgoing one has reached 0; at the scene boundary with rules, the
 * annual layer sits in a gate (g.lv-gate) that CSS hides at once while #levy is not [data-current] and shows
 * again, after a short delay, when it is (levy.css).
 * Hatched (projected) marks carry a thin outline in their series color, inset so the 2px gaps stay 2px.
 * Marks are pointer-only (Story.bindTip): the card, the description, and "Data" carry every value.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;

  const SCEN = ['Low', 'Central', 'High'];
  const BASIS = { Low: 'digital growth halved, an assumption', Central: '2023-2025 growth', High: 'January-August 2026 growth' };
  const PARTS = ['E-audiobook', 'E-book']; // stacking order of each need bar
  const PART_ICON = { 'E-audiobook': 'headphones', 'E-book': 'tablet' };
  const PATHS = ['Central', 'High']; // the annual view's control
  const FINE = '2023 costs per checkout, at 2023 prices, no inflation added. E-audiobook licenses cost more, so the real need is likely higher.';
  const PRICES = 'at 2023 prices, no inflation added';
  const ROUNDED = 'Rounded; parts may not add up exactly.';
  const TITLE_TOTALS = 'Extra digital need, 2027-2033 total';
  const SUB_TOTALS = "against the levy’s digital money";
  const TITLE_ANNUAL = 'Each year, 2027-2033';
  const T = { out: 320, shrink: 520, lift: 400, collapse: 300, grow: 620, fade: 420, slide: 760, draw: 460 };
  const SW = 1.25; // outline of hatched (projected) marks, in their series color
  const IN = SW / 2; // inset that keeps the outline inside the mark's box

  const fmtM = (v, d = 1) => '$' + d3.format(`.${d}f`)(v / 1e6) + 'M';
  const fmtSigned = (v, d = 2) => (v < 0 ? '−' : '+') + fmtM(Math.abs(v), d);
  const pct = d3.format('.0%');
  const pct1 = d3.format('.1%');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const bars = (s) => s >= 1 && s <= 3;
  /** "almost twice" when the ratio supports it (the 7.4 card's wording), else the ratio itself. */
  const timesWords = (r) => (r >= 1.75 && r < 2 ? 'almost twice' : `${d3.format('.1f')(r)} times`);
  /** The central path against levy + print savings, in words: within $0.25M over seven years is "about even". */
  const EVEN = 0.25e6;
  const verdict = (P) => (Math.abs(P.spare) < EVEN ? 'About even, if print savings move to digital'
    : P.spare > 0 ? 'Covered if print savings move to digital' : 'Short, even with print savings');

  /* ---------- small helpers ---------- */
  function fontPx(svg, cls) {
    const t = svg.append('text').attr('class', cls || null).attr('x', -9999).attr('y', -9999).text('0');
    const v = parseFloat(getComputedStyle(t.node()).fontSize) || 14;
    t.remove();
    return v;
  }
  function wrapLines(svg, text, cls, maxW) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    words.forEach((w) => {
      const cand = line ? line + ' ' + w : w;
      if (line && L.measure(svg, cand, cls) > maxW) { lines.push(line); line = w; } else line = cand;
    });
    if (line) lines.push(line);
    return lines;
  }
  /** Horizontal bar: square at the baseline, rounded data end (r = 0 for an inner stacked segment). */
  function hbar(x, y, w, h, r) {
    w = Math.max(0, w);
    const rr = Math.min(r, w, h / 2);
    return `M${x},${y}H${x + w - rr}A${rr},${rr} 0 0 1 ${x + w},${y + rr}V${y + h - rr}A${rr},${rr} 0 0 1 ${x + w - rr},${y + h}H${x}Z`;
  }
  /** Column from a baseline, rounded top. */
  function vbar(x, base, w, h, r) {
    h = Math.max(0, h);
    const rr = Math.min(r, h, w / 2);
    return `M${x},${base}V${base - h + rr}A${rr},${rr} 0 0 1 ${x + rr},${base - h}H${x + w - rr}A${rr},${rr} 0 0 1 ${x + w},${base - h + rr}V${base}Z`;
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function tip(title, rows, foot) {
    return `<div class="tt-title">${esc(title)}</div>` +
      rows.map(([k, v]) => `<div class="tt-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('') +
      (foot ? `<div class="lv-tt-foot">${esc(foot)}</div>` : '');
  }
  /** Integer percentages that add up to 100 (largest remainder), keyed like `values`. */
  function shares(values) {
    const lr = L.largestRemainder(values, 100);
    return Object.fromEntries(Object.keys(lr).map((k) => [k, lr[k] / 100]));
  }
  /** Scene-local copies of the shared pattern fills (ids are document-wide; keep ours unique). */
  function fill(S, kind, token) {
    const key = kind + ':' + token;
    if (S.fills[key]) return S.fills[key];
    const url = L.hatch(S.svg, token);
    const id = url.slice(5, -1);
    const nid = 'lv-' + id;
    S.svg.select('defs').select('#' + id).attr('id', nid);
    S.fills[key] = `url(#${nid})`;
    return S.fills[key];
  }

  /** Icons + swatch + text runs on one baseline. Returns { g, w }.
   *  `outline` (a color) marks a hatched swatch: a small square with the same thin outline as the marks. */
  function keyLabel(parent, { icons = [], swatch, outline, line, runs, size, x = 0, y = 0, anchor = 'start' }) {
    const g = parent.append('g').attr('class', 'lv-key');
    let cx = 0;
    icons.forEach((name) => { L.icon(g, name, { x: cx, y: -size * 0.84, size }); cx += size + 2; });
    if (icons.length) cx += 3;
    if (swatch) {
      const s = outline ? Math.round(size * 0.74) : size * 0.66;
      const top = -size * 0.68 - (outline ? (s - size * 0.66) / 2 : 0);
      const r = g.append('rect').attr('fill', swatch);
      if (outline) {
        r.attr('class', 'lv-out').attr('x', cx + IN).attr('y', top + IN).attr('width', s - SW).attr('height', s - SW)
          .attr('rx', 1).attr('stroke', outline);
      } else r.attr('x', cx).attr('y', top).attr('width', s).attr('height', s).attr('rx', 2);
      cx += s + 7;
    }
    if (line) {
      g.append('line').attr('x1', cx).attr('x2', cx + size * 1.1).attr('y1', -size * 0.34).attr('y2', -size * 0.34)
        .attr('stroke', 'var(--ink)').attr('stroke-width', 2).attr('stroke-linecap', 'round');
      cx += size * 1.1 + 7;
    }
    const t = g.append('text').attr('x', cx).attr('y', 0);
    runs.forEach((r) => t.append('tspan').attr('class', r.cls || null).text(r.t));
    const w = cx + t.node().getComputedTextLength();
    g.attr('transform', `translate(${anchor === 'end' ? x - w : x},${y})`);
    return { g, w };
  }

  /** A text block: one <text> per line, each line an array of runs {t, cls}. */
  function textBlock(parent, lines, { x = 0, y = 0, lh, anchor = 'start', cls } = {}) {
    const g = parent.append('g').attr('class', cls || null);
    lines.forEach((runs, i) => {
      const t = g.append('text').attr('x', x).attr('y', y + i * lh).attr('text-anchor', anchor);
      (Array.isArray(runs) ? runs : [{ t: runs }]).forEach((r) => t.append('tspan').attr('class', r.cls || null).text(r.t));
    });
    return g;
  }

  /* ---------- transitions ---------- */
  function tr(sel, anim, dur, delay) {
    return anim ? sel.transition().duration(dur).delay(delay || 0).ease(d3.easeCubicInOut) : sel;
  }
  const isOn = (sel) => !sel.empty() && sel.style('visibility') !== 'hidden' && +sel.style('opacity') > 0.01;
  /** Show or hide a layer; hidden layers leave the tab order and hit testing (visibility: hidden).
   *  `delay` applies to showing only: anything leaving starts at once, so an outgoing color is gone before
   *  the incoming one (which waits for tIn) appears. */
  function layer(sel, on, anim, delay, dur, target = 1) {
    if (on) {
      sel.style('visibility', null);
      tr(sel, anim, dur || T.fade, delay).style('opacity', target);
    } else if (anim && isOn(sel)) {
      sel.transition().duration(Math.min(dur || T.out, T.out)).ease(d3.easeCubicOut).style('opacity', 0)
        .on('end', function () { d3.select(this).style('visibility', 'hidden'); });
    } else {
      sel.style('opacity', 0).style('visibility', 'hidden');
    }
  }

  /* ---------- data ---------- */
  function prep(D) {
    const lv = D.levy, sc = D.scenarios;
    const add = {};
    lv.added.forEach((a) => { add[a.item] = a.usd; });
    const P = {
      digital: add['E-books and e-audiobooks'], physical: add['Physical books'], peak: add['Peak Picks'],
      staff: add['Collections staffing'], need: sc.extra_digital, rates: sc.rates, savings: sc.print_savings,
      cpc: sc.cost_per_checkout, annual: {},
    };
    P.materials = P.digital + P.physical + P.peak;
    P.share = shares({ digital: P.digital, physical: P.physical, peak: P.peak }); // 67 + 15 + 18 = 100
    P.withSavings = P.digital + P.savings.Central;
    P.short = P.need.Central.total - P.digital;
    P.spare = P.withSavings - P.need.Central.total;
    // 7.4 keeps 7.3's test (need against levy + print savings), with the high path's own savings.
    P.highMoney = P.digital + P.savings.High;
    P.highShort = P.need.High.total - P.highMoney;
    P.highRatio = P.need.High.total / P.highMoney;
    P.xmax = Math.max(25e6, Math.ceil(P.need.High.total / 5e6) * 5e6);
    SCEN.forEach((s) => { P.annual[s] = sc.annual.filter((r) => r.scenario === s).sort((a, b) => a.year - b.year); });
    P.years = P.annual.Central.map((r) => r.year);
    // Each path gets its own y domain, topped at the next whole $1M above its tallest column or step.
    P.ymax = {};
    PATHS.forEach((s) => { P.ymax[s] = Math.ceil(d3.max(P.annual[s].flatMap((r) => [r.need, r.available])) / 1e6) * 1e6; });
    return P;
  }

  /* ---------- layout: steps 7.1-7.4 (one fixed dollar scale) ---------- */
  function header(S, name, desc, value, xEnd, W) {
    const { svg } = S;
    const nameW = L.measure(svg, name, 'label-strong');
    const valW = L.measure(svg, value, 'label-strong');
    const one = nameW + L.measure(svg, ' · ' + desc, '');
    if (one + 16 + valW <= xEnd) return { lines: 1, one: true, valX: xEnd };
    const descLines = wrapLines(svg, desc, '', W);
    return { lines: 1 + descLines.length, one: false, descLines, valX: Math.min(W, Math.max(xEnd, nameW + 16 + valW)) };
  }

  function layoutBars(ctx, S) {
    const { svg, P, fs } = S;
    const W = ctx.width, H = ctx.height;
    const lh = Math.round(fs * 1.38);
    const narrow = W / Story.typeScale() < 560; // larger type narrows sooner
    const x = d3.scaleLinear().domain([0, P.xmax]).range([0, W - (narrow ? 4 : 10)]);
    const lay = { W, H, lh, x, narrow, icon: Math.round(fs * 1.06) };

    lay.lab94 = wrapLines(svg, "levy’s new digital money", '', Math.max(64, x(P.digital) - 10));
    lay.lab134 = wrapLines(svg, 'levy + print savings', '', Math.max(64, W - x(P.withSavings) - 10));
    const topH = (1 + Math.max(lay.lab94.length, lay.lab134.length)) * lh;
    lay.bh = clamp(Math.round(H * 0.03), 14, 26);
    lay.laneH = Math.round(lay.bh * 0.8);

    lay.hdr = {};
    SCEN.forEach((s) => { lay.hdr[s] = header(S, s, BASIS[s], fmtM(P.need[s].total), x(P.need[s].total), W); });

    // Title block for 7.2-7.4 (the cost scene's style: label-lg title, muted subtitle).
    lay.titleBase = S.titleBase;
    const titleH = () => (lay.title ? Math.round(lay.titleBase + (lay.sub ? fs * 1.9 : S.fsL * 0.3)) : 0);
    const annH = () => ({ Low: Math.round(lh * 0.4), Central: lay.fmtLabel ? 2 * lh + 10 : 12, High: lh + 12 });
    const axisH = 8 + lh + Math.round(lh * 1.05);
    // Bottom band: the legend (wraps on phones) and the fine print, kept clear of the "Data" button.
    const safeW = Math.max(160, Math.min(W, S.btn.left - 14));
    const fine = wrapLines(svg, FINE, 'muted', safeW);
    // Legend pieces (two keys, 22px apart; the illustrative flag is on the label row). A row may use the full width when it ends
    // above the button, otherwise only the width left of it; buildBars places them with the same rule.
    const keyW = (t) => lay.icon + 2 + 3 + Math.round(lay.icon * 0.74) + 7 + L.measure(svg, t, '');
    lay.legendW = PARTS.map(keyW);
    lay.legendRowH = lh + 6;
    lay.rowWidth = (r) => (S.btn.left >= W || lay.legendY + (r + 1) * lay.legendRowH <= S.btn.top - 2 ? W : safeW);
    lay.legendRowsAt = () => {
      let rows = 1, lx = 0;
      lay.legendW.forEach((w) => { if (lx > 0 && lx + w > lay.rowWidth(rows - 1)) { rows += 1; lx = 0; } lx += w + 22; });
      return rows;
    };
    const rowsH = () => SCEN.reduce((sum, s) => sum + lay.hdr[s].lines * lh + 4 + lay.bh + annH()[s], 0);
    const hdr0 = {};
    SCEN.forEach((s) => { hdr0[s] = lay.hdr[s]; });

    /** Budget and stack the chart for a given number of legend rows. */
    const plan = (legendRows) => {
      lay.title = true;
      lay.sub = true;
      lay.fmtLabel = true; // the direct "E-audiobook $11.5M" label under the central bar
      lay.fine = fine;
      SCEN.forEach((s) => { lay.hdr[s] = hdr0[s]; });
      const legendH = legendRows * lay.legendRowH;
      let fineH = lay.fine.length * lh;
      let mins = { gT: Math.round(lh * 0.6), gA: 6, gB: Math.round(lh * 0.9), row: Math.round(lh * 0.8), gAxis: Math.round(lh * 0.5), gLeg: Math.round(lh * 0.55), gFine: 4 };
      const fixed = () => titleH() + topH + lay.laneH + rowsH() + axisH + legendH + fineH;
      const minSum = () => (lay.title ? mins.gT : 0) + mins.gA + mins.gB + 2 * mins.row + mins.gAxis + mins.gLeg + mins.gFine;
      let extra = H - fixed() - minSum();
      // Short graphics give things up in this order: the fine print (also in the table), the subtitle, half
      // of every gap, the title (the axis caption keeps the unit and the 2025 basis), the direct e-audiobook
      // label (the legend keeps the identity; the card and the table keep the value), and last the
      // growth-basis lines under each path name (the 7.4 card's source line, the tooltips, and the table
      // repeat them), e.g., at 640x360 (1280x720 at 200% zoom).
      if (extra < 0 && lay.fine.length) { lay.fine = []; fineH = 0; extra = H - fixed() - minSum(); }
      if (extra < 0) { lay.sub = false; extra = H - fixed() - minSum(); }
      if (extra < 0) {
        mins = Object.fromEntries(Object.entries(mins).map(([k, v]) => [k, Math.round(v / 2)]));
        extra = H - fixed() - minSum();
      }
      if (extra < 0) { lay.title = false; extra = H - fixed() - minSum(); }
      if (extra < 0) { lay.fmtLabel = false; extra = H - fixed() - minSum(); }
      if (extra < 0) {
        SCEN.forEach((s) => { if (!lay.hdr[s].one) lay.hdr[s] = { ...lay.hdr[s], lines: 1, descLines: [] }; });
        extra = H - fixed() - minSum();
      }
      const g = { ...mins };
      if (extra > 0) {
        const add = (k, share, cap, n = 1) => { const v = Math.min(extra * share, cap); g[k] += v; extra -= v * n; };
        add('row', 0.2, lh * 1.25, 2);
        add('gB', 0.14, lh * 0.9);
        add('gAxis', 0.1, lh * 0.8);
        add('gLeg', 0.08, lh * 0.6);
        add('gA', 0.05, lh * 0.35);
        if (lay.title) add('gT', 0.05, lh * 0.5);
      }
      // The title stays at the top (on 7.5's title baseline); spare height goes above the chart, as before.
      const stack = (spare) => {
        let y = (lay.title ? titleH() + g.gT : 0) + spare;
        lay.labTop = y;
        y += topH;
        lay.lineTop = y + 2;
        y += g.gA;
        lay.laneY = y;
        y += lay.laneH + g.gB;
        lay.rowTop = {}; lay.barY = {}; lay.annY = {};
        SCEN.forEach((s, i) => {
          lay.rowTop[s] = y;
          y += lay.hdr[s].lines * lh + 4;
          lay.barY[s] = y;
          y += lay.bh;
          lay.annY[s] = y;
          y += annH()[s];
          if (i < SCEN.length - 1) y += g.row;
        });
        y += g.gAxis;
        lay.axisY = y;
        y += axisH + g.gLeg;
        lay.legendY = y;
        y += legendH + g.gFine;
        lay.fineY = y;
      };
      const spare = Math.max(0, extra) * 0.45;
      stack(spare);
      // The tick labels span the full width, so they must end above the "Data" button (the legend
      // and fine print already stay left of it): use the spare height above the chart first.
      const over = S.btn.left < W ? lay.tickBottom() - (S.btn.top - 4) : 0;
      if (over > 0 && spare > 0) stack(Math.max(0, spare - over));
    };
    lay.tickBottom = () => lay.axisY + 6 + lh * 1.05;

    // Plan for the worst case (every row beside the button), then once more for the rows the legend really
    // needs where it lands; keep the second plan only if its legend still fits.
    let rows = 1;
    lay.legendW.reduce((lx, w) => { if (lx > 0 && lx + w > safeW) { rows += 1; return w + 22; } return lx + w + 22; }, 0);
    plan(rows);
    const fewer = lay.legendRowsAt();
    if (fewer < rows) {
      plan(fewer);
      if (lay.legendRowsAt() > fewer) plan(rows);
    }
    lay.slideDy = Math.max(60, lay.axisY - lay.laneY + lh);
    lay.safeW = safeW;
    return lay;
  }

  /* ---------- build: steps 7.1-7.4 ---------- */
  function buildBars(ctx, S) {
    const { svg, P, lay } = S;
    const { x, lh, bh, icon } = lay;
    const blue = ctx.color('Print');
    const x0 = x(0);
    const root = svg.append('g').attr('class', 'lv-bars');
    const yC = lay.barY.Central;
    const baseline = (top) => top + Math.round(lh * 0.76);

    /* Title block (7.2-7.4), in the cost scene's style. */
    S.title72 = root.append('g').attr('class', 'lv-title');
    if (lay.title) {
      S.title72.append('text').attr('class', 'label-lg').attr('x', 0).attr('y', lay.titleBase).text(TITLE_TOTALS);
      if (lay.sub) S.title72.append('text').attr('class', 'muted').attr('x', 0).attr('y', lay.titleBase + S.fs * 1.6).text(SUB_TOTALS);
    }

    /* Axis and gridlines (7.2-7.4). */
    S.gAxis = root.append('g').attr('class', 'lv-axis');
    const ticks = d3.range(0, P.xmax + 1, 5e6);
    S.gAxis.append('g').attr('class', 'grid').selectAll('line').data(ticks).join('line')
      .attr('x1', (d) => x(d)).attr('x2', (d) => x(d)).attr('y1', lay.rowTop.Low).attr('y2', lay.axisY);
    S.gAxis.append('line').attr('class', 'lv-baseline').attr('x1', x0).attr('x2', x(P.xmax)).attr('y1', lay.axisY).attr('y2', lay.axisY);
    const tl = S.gAxis.append('g').attr('class', 'axis');
    tl.selectAll('text').data(ticks).join('text')
      .attr('x', (d) => x(d)).attr('y', lay.axisY + 6 + lh * 0.78)
      .attr('text-anchor', (d, i) => (i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'))
      .text((d) => (d === 0 ? '$0' : fmtM(d, 0)));
    // Where no height was left to lift the axis clear of the "Data" button, drop the labels it covers.
    if (S.btn.left < lay.W && lay.tickBottom() > S.btn.top - 2) {
      tl.selectAll('text').each(function () {
        const b = this.getBBox();
        if (b.x + b.width > S.btn.left - 4) d3.select(this).attr('display', 'none');
      });
    }
    // The caption keeps the unit and the 2025 basis; a shorter wording where the full one would meet the button.
    const capY = lay.axisY + 6 + lh * 1.86;
    const capFits = (t) => S.btn.left >= lay.W || capY < S.btn.top - 2 || L.measure(svg, t, 'muted') <= S.btn.left - 10;
    const capText = ['Total over 2027-2033, compared with 2025', 'Total 2027-2033, vs 2025'].find(capFits);
    if (capText) S.gAxis.append('text').attr('class', 'muted').attr('x', x0).attr('y', capY).text(capText);

    /* Reference lines: dashed ink, direct labels at the top (levy left of its line, levy + savings right). */
    const mkLine = (cls, xv) => root.append('line').attr('class', 'lv-ref ' + cls)
      .attr('x1', xv).attr('x2', xv).attr('y1', lay.lineTop).attr('y2', lay.axisY);
    const lab = (lines, value, xv, anchor) => textBlock(root, [[{ t: value, cls: 'label-strong' }]].concat(lines.map((t) => [{ t }])),
      { x: xv, y: baseline(lay.labTop), lh, anchor, cls: 'lv-reflab' });
    S.line94 = mkLine('lv-ref-levy', x(P.digital));
    S.lab94 = lab(lay.lab94, fmtM(P.digital), x(P.digital) - 8, 'end');
    S.line134 = mkLine('lv-ref-sum', x(P.withSavings));
    S.lab134 = lab(lay.lab134, fmtM(P.withSavings), x(P.withSavings) + 8, 'start');

    /* The money lane: print savings dock after $9.4M (7.3-7.4). */
    S.lane = root.append('g').attr('class', 'lv-lane');
    const saveW = x(P.withSavings) - x(P.digital) - 1;
    const laneMark = S.lane.append('g').attr('class', 'lv-mark');
    laneMark.append('rect').attr('class', 'hit').attr('x', x(P.digital)).attr('y', lay.laneY - 6)
      .attr('width', saveW + 2).attr('height', Math.max(24, lay.laneH + 12)).attr('rx', 4);
    laneMark.append('path').attr('class', 'lv-out').attr('stroke', blue)
      .attr('d', hbar(x(P.digital) + 1 + IN, lay.laneY + IN, saveW - SW, lay.laneH - SW, 3 - IN)).attr('fill', fill(S, 'hatch', 'Print'));
    Story.bindTip(laneMark, () => tip('Print savings, 2027-2033', [
      ['Money freed from base print buying', fmtM(P.savings.Central, 2)],
      ['Print borrowing per year (central path)', pct1(P.rates.Central.Print)],
      ['Levy digital money + savings', fmtM(P.withSavings, 2)],
    ], "The levy’s own print money stays as promised."));
    S.laneLab = keyLabel(root, {
      icons: ['book'], swatch: fill(S, 'hatch', 'Print'), outline: blue, size: icon,
      runs: [{ t: 'Print savings ' }, { t: fmtM(P.savings.Central), cls: 'label-strong' }],
      x: x(P.withSavings) + 8, y: lay.laneY + lay.laneH / 2 + S.fs * 0.36,
    }).g;

    /* Scenario rows. */
    S.rows = {};
    SCEN.forEach((s) => {
      const n = P.need[s];
      const row = (S.rows[s] = {});
      const hd = lay.hdr[s];
      const top = lay.rowTop[s];
      const by = lay.barY[s];
      row.hdr = root.append('g').attr('class', 'lv-hdr');
      if (hd.one) {
        textBlock(row.hdr, [[{ t: s, cls: 'label-strong' }, { t: ' · ' + BASIS[s] }]], { y: baseline(top), lh });
      } else {
        textBlock(row.hdr, [[{ t: s, cls: 'label-strong' }]].concat(hd.descLines.map((t) => [{ t }])), { y: baseline(top), lh });
      }
      row.hdr.append('text').attr('class', 'label-strong lv-val').attr('x', hd.valX).attr('y', baseline(top))
        .attr('text-anchor', 'end').text(fmtM(n.total));

      row.bar = root.append('g').attr('class', 'lv-bar');
      row.geo = {};
      let acc = 0;
      PARTS.forEach((part, i) => {
        const a = acc, b = acc + n[part];
        acc = b;
        const last = i === PARTS.length - 1;
        const gx = x(a) + (i ? 1 : 0);
        const gw = x(b) - x(a) - (i ? 1 : 0) - (last ? 0 : 1);
        // The outline is inset by half its width, so the drawn mark still spans [gx, gx + gw] with 2px gaps.
        row.geo[part] = {
          on: hbar(gx + IN, by + IN, gw - SW, bh - SW, last ? 4 - IN : 0),
          off: hbar(x0 + (i ? 1 : 0) + IN, by + IN, 0, bh - SW, 0),
        };
        const m = row.bar.append('g').attr('class', 'lv-mark');
        m.append('rect').attr('class', 'hit').attr('x', gx).attr('y', by - Math.max(0, (24 - bh) / 2) - 3)
          .attr('width', Math.max(gw, 6)).attr('height', Math.max(24, bh) + 6).attr('rx', 4);
        row[part] = m.append('path').attr('class', 'lv-seg lv-out').attr('fill', fill(S, 'hatch', part))
          .attr('stroke', ctx.color(part)).attr('d', row.geo[part].off);
        const sh = shares(Object.fromEntries(PARTS.map((q) => [q, n[q]])));
        Story.bindTip(m, () => tip(`${s} path · ${part === 'E-book' ? 'E-books' : 'E-audiobooks'}`, [
          ['Extra need, 2027-2033', fmtM(n[part], 2)],
          ['Share of this path’s need', pct(sh[part])],
          ['Growth a year', pct1(P.rates[s][part])],
        ], `Illustrative projection: ${BASIS[s]}, 2023 cost per checkout.`));
      });
    });

    /* Annotations on the central row and the high row. */
    const C = S.rows.Central;
    const cEnd = x(P.need.Central.total);
    const bb = lay.annY.Central + 5;
    C.short = root.append('g').attr('class', 'lv-ann');
    C.short.append('path').attr('class', 'lv-bracket').attr('d', `M${x(P.digital)},${bb - 4}V${bb}H${cEnd}V${bb - 4}`);
    C.short.append('text').attr('class', 'label-strong halo').attr('x', cEnd + 10).attr('y', yC + bh / 2).attr('dy', '0.35em')
      .text(fmtM(P.short) + ' short');

    // The central verdict, right of the levy + savings line (or of the bar's end, if that is further), on the bar
    // row; wraps on phones. Worded from the data: with picture books protected the margin is about zero.
    const covX = Math.max(x(P.withSavings), cEnd) + 10;
    const covLines = wrapLines(S.svg, verdict(P), 'label-strong', Math.max(80, lay.W - covX));
    C.covered = root.append('g').attr('class', 'lv-ann');
    textBlock(C.covered, covLines.map((t) => [{ t, cls: 'label-strong' }]),
      { x: covX, y: yC + bh / 2 + S.fs * 0.35 - ((covLines.length - 1) * lh) / 2, lh, cls: 'halo-all' });
    lay.covBottom = yC + bh / 2 + ((covLines.length) * lh) / 2;

    // Direct label for the part the story is about (the e-audiobook); the legend names both parts and the
    // tooltip and table carry the e-book value.
    C.fmt = root.append('g').attr('class', 'lv-ann');
    if (lay.fmtLabel) keyLabel(C.fmt, { icons: ['headphones'], swatch: fill(S, 'hatch', 'E-audiobook'), outline: ctx.color('E-audiobook'), size: icon,
      runs: [{ t: 'E-audiobook ' }, { t: fmtM(P.need.Central['E-audiobook']), cls: 'label-strong' }],
      x: x0, y: baseline(lay.annY.Central + 8) });

    // The high row keeps 7.3's test: need against the levy plus the high path's own print savings. No
    // bracket: the dashed line on screen is the central path's $13.4M, a bracket from it would measure more.
    const Hr = S.rows.High;
    Hr.times = root.append('g').attr('class', 'lv-ann');
    Hr.times.append('text').attr('class', 'label-strong halo').attr('x', lay.x(P.xmax)).attr('y', baseline(lay.annY.High + 6))
      .attr('text-anchor', 'end').text(`About $${Math.round(P.highShort / 1e6)}M short, even with print savings`); // whole millions: true on either savings basis

    /* Legend and the fine print. */
    S.legend = root.append('g').attr('class', 'lv-legend');
    const items = PARTS.map((part) => keyLabel(S.legend, { icons: [PART_ICON[part]], swatch: fill(S, 'hatch', part),
      outline: ctx.color(part), size: icon, runs: [{ t: part }] }));
    const pieces = items.map((it) => ({ g: it.g, w: it.w, h: lh }));
    let lx = 0, ly = lay.legendY, row = 0;
    pieces.forEach((p) => {
      if (lx > 0 && lx + p.w > lay.rowWidth(row)) { lx = 0; ly += lay.legendRowH; row += 1; }
      p.g.attr('transform', `translate(${lx},${ly + lh * 0.78})`);
      lx += p.w + 22;
    });
    S.fine = textBlock(root, lay.fine.map((t) => [{ t, cls: 'muted' }]), { y: baseline(lay.fineY), lh });

    /* 7.1: the levy's added materials money as one full-width 100% bar of two segments, digital and print, each
       with its value, then its name, above it; a curly brace under the whole bar points to the total, in large type,
       and what it is. 7.2 shrinks the rust segment onto the dollar scale before it lifts into the money lane.
       Print joins the proposal's physical books and Peak Picks (the tooltip and the table keep them apart). */
    const W = lay.W, fs = S.fs, fsL = S.fsL, fsX = fontPx(S.svg, 'label-xl');
    const x71 = d3.scaleLinear().domain([0, P.materials]).range([0, W]);
    const xd = x71(P.digital), xm = W;
    const print = P.physical + P.peak;
    const printShare = 1 - P.share.digital; // the shares are largest-remainder rounded, so these two add up to 100%
    const b71 = clamp(Math.round(lay.H * 0.085), 28, 100);
    const pad = Math.round(fs * 0.55);
    const g71 = root.append('g').attr('class', 'lv-71');

    // Part labels above the bar: the value, then icon(s), swatch, and name, at the large chart size. The values
    // step down in size from the total: digital, the slide's point, is larger than print. Print starts at its
    // segment when it fits there, otherwise (narrow screens) it ends at the bar's right edge.
    const fsMd = fontPx(S.svg, 'lv-num-md'), fsSm = fontPx(S.svg, 'lv-num-sm');
    const iconL = Math.round(fsL * 1.06);
    const markW = (n) => n * (iconL + 2) + 3 + iconL * 0.66 + 7;
    const printW = Math.max(markW(1) + L.measure(S.svg, 'Print', 'lv-key-lg'), L.measure(S.svg, fmtM(print), 'lv-num-sm'));
    const atSeg = xm - xd - pad >= printW;
    const px = atSeg ? xd + pad : W, pAnchor = atSeg ? 'start' : 'end';
    const vY = Math.round(fsMd * 0.9);
    const kY = vY + Math.round(fsL * 1.35);
    g71.append('text').attr('class', 'lv-num-md').attr('x', 0).attr('y', vY).text(fmtM(P.digital));
    g71.append('text').attr('class', 'lv-num-sm').attr('x', px).attr('y', vY).attr('text-anchor', pAnchor).text(fmtM(print));
    keyLabel(g71, { icons: ['tablet', 'headphones'], swatch: ctx.color('Digital'), size: iconL, runs: [{ t: 'Digital', cls: 'lv-key-lg' }], y: kY });
    keyLabel(g71, { icons: ['book'], swatch: blue, size: iconL, runs: [{ t: 'Print', cls: 'lv-key-lg' }], x: px, y: kY, anchor: pAnchor });
    const y71 = kY + Math.round(fs * 0.75);
    const yB = y71 + b71;

    // The print segment (the rust one is S.mag, drawn over everything for the lift).
    g71.append('path').attr('d', hbar(xd + 1.5, y71, xm - xd - 1.5, b71, 4)).attr('fill', blue);

    // The curly brace under the whole bar, its tip at the middle, and the total under the tip.
    const br0 = yB + Math.round(fs * 0.5), bh2 = Math.round(fs * 0.7), q = Math.min(bh2 * 1.6, W / 8), mid = W / 2;
    g71.append('path').attr('class', 'lv-brace').attr('d',
      `M1,${br0}Q1,${br0 + bh2} ${1 + q},${br0 + bh2}H${mid - q}Q${mid},${br0 + bh2} ${mid},${br0 + 2 * bh2}` +
      `Q${mid},${br0 + bh2} ${mid + q},${br0 + bh2}H${W - 1 - q}Q${W - 1},${br0 + bh2} ${W - 1},${br0}`);
    const tY = br0 + 2 * bh2 + Math.round(fsX * 0.95);
    g71.append('text').attr('class', 'label-xl').attr('x', mid).attr('y', tY).attr('text-anchor', 'middle').text(fmtM(P.materials));
    const capLines = wrapLines(S.svg, 'What the levy adds for materials, 2027-2033', '', W);
    textBlock(g71, capLines.map((t) => [{ t }]), { x: mid, y: tY + Math.round(lh * 1.25), lh, anchor: 'middle' });

    // Hover targets for the two segments.
    const segs71 = [
      { name: 'Digital', rows: [['Added by the levy, 2027-2033', fmtM(P.digital, 1)], ['Share of the added materials money', pct(P.share.digital)]],
        foot: 'E-books and e-audiobooks.', x0: 0, x1: xd },
      { name: 'Print', rows: [['Added by the levy, 2027-2033', fmtM(print, 1)], ['Share of the added materials money', pct(printShare)],
        ['Physical books', fmtM(P.physical, 1)], ['Peak Picks', fmtM(P.peak, 1)]],
        foot: "Peak Picks: the library’s no-holds, no-waiting print copies of popular titles.", x0: xd, x1: xm },
    ];
    segs71.forEach((sg) => {
      const m = g71.append('g').attr('class', 'lv-mark');
      m.append('rect').attr('class', 'hit').attr('x', sg.x0).attr('y', y71 - 3)
        .attr('width', sg.x1 - sg.x0).attr('height', b71 + 6).attr('rx', 4);
      Story.bindTip(m, () => tip(sg.name, sg.rows, sg.foot));
    });

    // Center the block in the graphic, above the "Data" button where it reaches under it.
    const box71 = g71.node().getBBox();
    const floor71 = S.btn.left < W ? Math.min(lay.H, S.btn.top - 4) : lay.H;
    const off71 = Math.round(Math.max(-box71.y, (floor71 - box71.height) * 0.45 - box71.y));
    g71.attr('transform', `translate(0,${off71})`);

    // The rust segment: drawn after the 7.1 block so it lifts over everything; the hit area under it carries
    // the tooltip. Each segment's share is written, page-colored, in its middle, above the rust in the stack.
    S.mag = root.append('rect').attr('class', 'lv-mag').attr('fill', ctx.color('Digital')).attr('pointer-events', 'none');
    const onMag = root.append('g').attr('class', 'lv-71').attr('transform', `translate(0,${off71})`).attr('pointer-events', 'none');
    [{ share: P.share.digital, x0: 0, x1: xd }, { share: printShare, x0: xd, x1: xm }].forEach((sg) => {
      if (L.measure(S.svg, pct(sg.share), 'label-lg') + 2 * pad > sg.x1 - sg.x0) return; // the table and tooltips keep it
      onMag.append('text').attr('class', 'label-lg lv-on-mag').attr('x', (sg.x0 + sg.x1) / 2).attr('y', y71 + b71 / 2)
        .attr('dy', '0.35em').attr('text-anchor', 'middle').text(pct(sg.share));
    });
    S.g71 = d3.selectAll([g71.node(), onMag.node()]);
    S.magGeo = {
      on: { x: x0, y: y71 + off71, width: xd - x0 - 1, height: b71 },
      scaled: { x: x0, y: y71 + off71, width: x(P.digital) - x0 - 1, height: b71 },
      lane: { x: x(P.digital), y: lay.laneY, width: 0, height: lay.laneH },
    };
  }

  /* ---------- layout + build: step 7.5 (annual columns) ---------- */
  function buildAnnual(ctx, S) {
    const { svg, P, fs } = S;
    const W = ctx.width, H = ctx.height;
    const lh = Math.round(fs * 1.38);
    const icon = Math.round(fs * 1.06);
    const narrow = W / Story.typeScale() < 560; // larger type narrows sooner
    const A = (S.ann = { lh });
    // The gate is CSS-only (levy.css: hidden at once while #levy is not [data-current]); d3 animates the layer.
    S.gate = svg.append('g').attr('class', 'lv-gate');
    const g = (S.gAnn = S.gate.append('g').attr('class', 'lv-annual'));

    // Top band: the title, left of the segmented control (HTML, top right), then the legend below it.
    const tr0 = S.tRow;
    g.append('text').attr('class', 'label-lg lv-title').attr('x', 0).attr('y', tr0.base).text(tr0.text);
    const legend = g.append('g').attr('class', 'lv-legend');
    const it1 = keyLabel(legend, { icons: ['tablet', 'headphones'], swatch: fill(S, 'hatch', 'Digital'),
      outline: ctx.color('Digital'), size: icon, runs: [{ t: 'Extra digital need that year (vs 2025)' }] });
    const it2 = keyLabel(legend, { line: true, size: icon, runs: [{ t: 'Money available that year' }] });
    const sub = `levy’s ${fmtM(P.digital)} ÷ 7 + that year’s print savings`;
    const legTop = tr0.bottom + Math.round(lh * 0.35);
    it1.g.attr('transform', `translate(0,${legTop + lh * 0.78})`);
    it2.g.attr('transform', `translate(0,${legTop + lh * 1.78})`);
    legend.append('text').attr('class', 'muted').attr('x', icon * 1.1 + 7).attr('y', legTop + lh * 2.72).text(sub);
    const bandBottom = legTop + lh * 3;

    A.zoneSpace = Math.round(lh * 2.9);
    A.yAxisW = Math.ceil(L.measure(svg, fmtM(7e6, 0), 'axis') + 10);
    A.plotTop = bandBottom + Math.round(lh * 0.6) + A.zoneSpace;
    const yearsH = lh + 8;
    const btnTop = S.btn.top; // keep the year labels clear of the "Data" button
    A.plotBottom = Math.min(H - yearsH - 4, (S.btn.left < W ? btnTop : H) - yearsH - 2);
    A.x = d3.scaleBand().domain(P.years).range([A.yAxisW, W]).paddingInner(0.32).paddingOuter(0.12);
    A.colW = Math.min(A.x.bandwidth() * 0.58, narrow ? 26 : 34);
    // The y domain belongs to the path on screen (drawYAxis); it starts on the stored path.
    A.y = d3.scaleLinear().domain([0, P.ymax[ctx.keep.levyPath || 'Central']]).range([A.plotBottom, A.plotTop]);

    A.grid = g.append('g').attr('class', 'grid');
    g.append('line').attr('class', 'lv-baseline').attr('x1', A.yAxisW).attr('x2', W).attr('y1', A.plotBottom).attr('y2', A.plotBottom);
    const ax = g.append('g').attr('class', 'axis');
    A.yLabels = ax.append('g');
    ax.selectAll('text.xt').data(P.years).join('text').attr('class', 'xt')
      .attr('x', (d) => A.x(d) + A.x.bandwidth() / 2).attr('y', A.plotBottom + 6 + lh * 0.78).attr('text-anchor', 'middle')
      .text((d) => d);
    drawYAxis(ctx, S, A.y.domain()[1], false, 0);

    // Columns (hatched rust: digital need combined) with hover targets.
    A.cols = g.append('g').attr('class', 'lv-cols').selectAll('g').data(P.years).join('g').attr('class', 'lv-mark');
    A.cols.append('rect').attr('class', 'hit').attr('rx', 4)
      .attr('x', (d) => A.x(d) - (A.x.step() - A.x.bandwidth()) / 2 + 2).attr('width', A.x.step() - 4);
    A.cols.append('path').attr('class', 'lv-col lv-out').attr('fill', fill(S, 'hatch', 'Digital')).attr('stroke', ctx.color('Digital'))
      .attr('d', (d) => colPath(A, d, 0)).style('stroke-width', '0px');
    Story.bindTip(A.cols, (yr) => {
      const path = ctx.keep.levyPath || 'Central';
      const r = P.annual[path].find((q) => q.year === yr);
      return tip(`${yr} · ${path} path`, [
        ['Extra digital need', fmtM(r.need, 2)],
        ['Money available', fmtM(r.available, 2)],
        [r.gap >= 0 ? 'Spare' : 'Short by', fmtM(Math.abs(r.gap), 2)],
        ['Running total since 2027', fmtSigned(r.cumulative)],
      ], `Available = levy ${fmtM(r.levy_digital, 2)} + print savings ${fmtM(r.print_savings, 2)}. ${ROUNDED}`);
    });

    // Ink step line: money available each year.
    A.line = g.append('path').attr('class', 'lv-step').attr('d', stepPath(A, P.annual[ctx.keep.levyPath || 'Central']));
    A.zones = g.append('g').attr('class', 'lv-zones');
  }
  const colX = (A, yr) => A.x(yr) + A.x.bandwidth() / 2 - A.colW / 2;
  /** A column of height h px from the baseline, outline inset (see SW). */
  const colPath = (A, yr, h) => vbar(colX(A, yr) + IN, A.plotBottom - IN, A.colW - SW, Math.max(0, h - SW), 4 - IN);

  /** The 7.5 title row: "Each year, 2027-2033" left of the Growth path control ("Each year" where only that
   *  fits beside it; below the control where neither does). Also sets the title baseline 7.2-7.4 share. */
  function titleRow(ctx, S) {
    const W = ctx.width, fsL = S.fsL;
    const room = W - S.ctl.w - 24;
    const full = L.measure(S.svg, TITLE_ANNUAL, 'label-lg');
    const short = L.measure(S.svg, 'Each year', 'label-lg');
    const text = full <= room || short > room ? TITLE_ANNUAL : 'Each year';
    const beside = (text === TITLE_ANNUAL ? full : short) <= room;
    if (beside) {
      const base = Math.round(Math.max(fsL * 0.92, S.ctl.mid + fsL * 0.36));
      S.tRow = { text, beside, base, bottom: Math.max(S.ctl.h, base + Math.round(fsL * 0.3)) };
      S.titleBase = base;
    } else {
      const base = Math.round(S.ctl.h + 8 + fsL * 0.92);
      S.tRow = { text, beside, base, bottom: base + Math.round(fsL * 0.3) };
      S.titleBase = Math.round(fsL * 0.92);
    }
  }

  /** Gridlines and $ labels for the y domain [0, ymax], keyed by value, so a path toggle morphs them. */
  function drawYAxis(ctx, S, ymax, anim, delay) {
    const A = S.ann, W = ctx.width;
    const from = A.y.copy();
    A.y.domain([0, ymax]);
    const px = (A.plotBottom - A.plotTop) / (ymax / 1e6);
    const ticks = d3.range(0, ymax + 1, px >= A.lh * 1.6 ? 1e6 : 2e6);
    const lines = A.grid.selectAll('line').data(ticks, (d) => d);
    const labels = A.yLabels.selectAll('text.yt').data(ticks, (d) => d);
    // Ticks entering or leaving the domain move with the scale but stop at the top of the zone band, so they
    // never sweep through the legend and title while they fade.
    const top = A.plotTop - A.zoneSpace * 0.5;
    const yOf = (sc) => (d) => Math.max(top, sc(d));
    const ent = (sel, pos) => sel.style('opacity', anim ? 0 : 1).call(pos, from);
    const posLine = (sel, sc) => sel.attr('y1', yOf(sc)).attr('y2', yOf(sc));
    const posText = (sel, sc) => sel.attr('y', yOf(sc));
    const lIn = lines.enter().append('line').attr('x1', A.yAxisW).attr('x2', W).call((s) => ent(s, posLine));
    const tIn = labels.enter().append('text').attr('class', 'yt').attr('x', A.yAxisW - 8).attr('dy', '0.35em')
      .attr('text-anchor', 'end').text((d) => (d === 0 ? '$0' : fmtM(d, 0))).call((s) => ent(s, posText));
    if (anim) {
      [[lines.exit(), posLine], [labels.exit(), posText]].forEach(([s, pos]) => {
        s.transition().duration(T.grow).delay(delay).ease(d3.easeCubicInOut).style('opacity', 0).call(pos, A.y).remove();
      });
    } else { lines.exit().remove(); labels.exit().remove(); }
    tr(lIn.merge(lines), anim, T.grow, delay).style('opacity', 1).call(posLine, A.y);
    tr(tIn.merge(labels), anim, T.grow, delay).style('opacity', 1).call(posText, A.y);
  }

  function stepPath(A, rows) {
    const half = (A.x.step() - A.x.bandwidth()) / 2;
    const [r0, r1] = A.x.range();
    const pts = rows.map((r) => [Math.max(r0 + 2, A.x(r.year) - half), A.y(r.available)]);
    const last = rows[rows.length - 1];
    pts.push([Math.min(r1 - 1, A.x(last.year) + A.x.bandwidth() + half), A.y(last.available)]);
    return d3.line().curve(d3.curveStepAfter)(pts);
  }

  /** Group the years into covered / about even / short runs. */
  function zonesOf(rows) {
    const cls = (r) => (Math.abs(r.gap) <= 0.03 * r.available ? 'even' : r.gap > 0 ? 'covered' : 'short');
    const zones = [];
    rows.forEach((r) => {
      const c = cls(r);
      const z = zones[zones.length - 1];
      if (z && z.cls === c) z.rows.push(r); else zones.push({ cls: c, rows: [r] });
    });
    zones.forEach((z) => {
      const first = z.rows[0].year, last = z.rows[z.rows.length - 1].year;
      const sum = d3.sum(z.rows, (r) => r.gap);
      if (z.cls === 'covered') { z.title = z.rows.length > 1 ? `Covered to ${last}` : `Covered in ${first}`; z.sub = `${fmtM(sum)} to spare`; }
      else if (z.cls === 'even') { z.title = `About even in ${first}`; z.sub = null; }
      else { z.title = `Short from ${first}`; z.sub = `${fmtM(-sum)} in all`; }
    });
    return zones;
  }

  function drawZones(ctx, S, rows, anim, delay) {
    const { svg } = S;
    const A = S.ann;
    const lh = A.lh;
    const old = A.zones.selectAll('g.lv-zone');
    if (anim) old.transition().duration(T.out * 0.7).style('opacity', 0).remove(); else old.remove();
    const zones = zonesOf(rows);
    const half = (A.x.step() - A.x.bandwidth()) / 2;
    const placed = [];
    zones.forEach((z) => {
      const x0 = A.x(z.rows[0].year) - half + 6;
      const x1 = A.x(z.rows[z.rows.length - 1].year) + A.x.bandwidth() + half - 6;
      const tw = Math.max(L.measure(svg, z.title, 'label-strong'), z.sub ? L.measure(svg, z.sub, '') : 0);
      const cx = clamp((x0 + x1) / 2, A.yAxisW + tw / 2, ctx.width - tw / 2);
      const lines = z.sub ? 2 : 1;
      // Clear every column and step the label's width spans.
      const span = rows.filter((r) => {
        const a = A.x(r.year) - half, b = A.x(r.year) + A.x.bandwidth() + half;
        return b > Math.min(x0, cx - tw / 2) && a < Math.max(x1, cx + tw / 2);
      });
      // The step line rises at the zone's edges, 6px from the bracket's ends, so the neighbors' money level
      // counts too (otherwise a bracket can run into the next year's step).
      const i0 = rows.indexOf(z.rows[0]), i1 = rows.indexOf(z.rows[z.rows.length - 1]);
      const edge = [rows[i0 - 1], rows[i1 + 1]].filter(Boolean).map((r) => r.available);
      let base = A.y(Math.max(d3.max(span, (r) => Math.max(r.need, r.available)), ...edge)) - Math.round(lh * 0.8);
      let box = { l: cx - tw / 2 - 6, r: cx + tw / 2 + 6, t: base - 6 - lines * lh, b: base };
      placed.forEach((p) => {
        if (box.l < p.r && box.r > p.l && box.t < p.b && box.b > p.t) {
          const dy = box.b - p.t + 4;
          base -= dy; box = { ...box, t: box.t - dy, b: box.b - dy };
        }
      });
      placed.push(box);
      const zg = A.zones.append('g').attr('class', 'lv-zone lv-zone-' + z.cls).style('opacity', 0);
      zg.append('path').attr('class', 'lv-bracket').attr('d', `M${x0},${base + 5}V${base}H${x1}V${base + 5}`);
      const t1 = base - 6 - (lines - 1) * lh;
      zg.append('text').attr('class', 'label-strong halo').attr('x', cx).attr('y', t1).attr('text-anchor', 'middle').text(z.title);
      if (z.sub) zg.append('text').attr('class', 'halo').attr('x', cx).attr('y', t1 + lh).attr('text-anchor', 'middle').text(z.sub);
      tr(zg, anim, T.fade, delay).style('opacity', 1);
    });
    return zones;
  }

  /** Draw the annual view for a path: morph the y axis, columns, and step line together (one duration, no
   *  stagger, so relative heights are right in every frame), then rebuild the zone labels. `grow` starts the
   *  columns from 0 (a fresh crossfade in), with the axis placed at once. */
  function drawAnnual(ctx, S, path, anim, delay, grow) {
    const A = S.ann;
    const rows = S.P.annual[path];
    const by = new Map(rows.map((r) => [r.year, r]));
    drawYAxis(ctx, S, S.P.ymax[path], anim && !grow, delay);
    // A collapsed column has no outline (it would paint a hairline on the baseline); it grows with the column.
    if (grow) A.cols.select('path.lv-col').attr('d', (yr) => colPath(A, yr, 0)).style('stroke-width', '0px');
    A.cols.each(function (yr) {
      const r = by.get(yr);
      const top = A.y(Math.max(r.need, r.available));
      d3.select(this).select('rect.hit').attr('y', top - 8).attr('height', A.plotBottom - top + 8);
      tr(d3.select(this).select('path.lv-col'), anim, T.grow, delay).attr('d', colPath(A, yr, A.plotBottom - A.y(r.need)))
        .style('stroke-width', SW + 'px');
    });
    tr(A.line, anim, T.grow, delay).attr('d', stepPath(A, rows));
    const zones = drawZones(ctx, S, rows, anim, delay + (anim ? T.grow * 0.7 : 0));
    S.zones = zones;
    return zones;
  }

  function describeAnnual(ctx, S, path) {
    const zones = S.zones || zonesOf(S.P.annual[path]);
    const parts = zones.map((z) => {
      const ys = z.rows.map((r) => r.year);
      const span = ys.length > 1 ? `${ys[0]}-${ys[ys.length - 1]}` : `${ys[0]}`;
      if (z.cls === 'covered') return `covered ${span} (${z.sub})`;
      if (z.cls === 'even') return `about even in ${span}`;
      return `short ${span} (${z.sub})`;
    });
    if (parts.length) parts[0] = parts[0][0].toUpperCase() + parts[0].slice(1);
    const end = S.P.annual[path][S.P.annual[path].length - 1].cumulative;
    ctx.describe(`Annual columns, 2027-2033, ${path} path, on a $0 to ${fmtM(S.P.ymax[path], 0)} scale: extra digital need each year, compared with 2025, against the money available that year (an ink step line: the levy’s ${fmtM(S.P.digital)} over seven years plus that year’s print savings). ${parts.join('; ')}. If every surplus is banked, the running total by 2033 is ${fmtSigned(end, 1)}.`);
  }

  /* ---------- the Central / High control ---------- */
  function buildControls(ctx, S) {
    const wrap = document.createElement('div');
    wrap.className = 'viz-controls lv-controls';
    const lab = document.createElement('span');
    lab.className = 'lv-ctl-label';
    lab.id = 'lv-path-label';
    lab.textContent = 'Growth path';
    const seg = document.createElement('div');
    seg.className = 'seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-labelledby', lab.id);
    S.ctlButtons = PATHS.map((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = p;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        if ((ctx.keep.levyPath || 'Central') === p) return;
        ctx.keep.levyPath = p;
        syncControls(S, p);
        S.svg.selectAll('.lv-annual *').interrupt();
        drawAnnual(ctx, S, p, !ctx.reduced, 0, false);
        describeAnnual(ctx, S, p);
      });
      seg.appendChild(b);
      return b;
    });
    wrap.append(lab, seg);
    ctx.graphic.appendChild(wrap);
    S.ctlEl = wrap;
    const gr = ctx.viz.getBoundingClientRect();
    const cr = wrap.getBoundingClientRect();
    S.ctl = { w: Math.ceil(gr.right - cr.left), h: Math.max(0, Math.ceil(cr.bottom - gr.top)),
      mid: Math.max(0, (cr.top + cr.bottom) / 2 - gr.top) };
  }
  function syncControls(S, path) {
    S.ctlButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === path)));
  }
  function showControls(ctx, S, on, delay) {
    const el = S.ctlEl;
    el.style.transitionDelay = on && !ctx.reduced ? delay + 'ms' : '0ms';
    el.classList.toggle('is-on', on);
    if (on) el.removeAttribute('inert'); else el.setAttribute('inert', '');
  }

  /* ---------- tables ---------- */
  function tableFor(ctx, S, step) {
    const P = S.P;
    if (step === 0) {
      return {
        title: 'What the 2026 levy adds for materials, 2027-2033',
        caption: 'Added funding on top of continued funding, from the 2026 levy proposal. Shares are rounded so they add up to 100%.',
        columns: [{ key: 'item', label: 'Item' }, { key: 'usd', label: 'Amount', format: (v) => fmtM(v, 1) },
          { key: 'share', label: 'Share of materials', format: (v) => (v == null ? '-' : pct(v)) }],
        rows: [
          { item: 'Digital (e-books and e-audiobooks)', usd: P.digital, share: P.share.digital },
          { item: 'Print: physical books', usd: P.physical, share: P.share.physical },
          { item: 'Print: Peak Picks (no-holds copies)', usd: P.peak, share: P.share.peak },
          { item: 'Materials, total', usd: P.materials, share: 1 },
          { item: 'Collections staffing (not materials)', usd: P.staff, share: null },
        ],
        csv: 'data/levy.csv',
      };
    }
    if (step === 4) {
      return {
        title: 'Extra digital need and money available, by year',
        caption: `Illustrative projection: extra digital need compared with 2025, 2023 cost per checkout, ${PRICES}. Available = levy digital money / 7 + that year’s print savings. A plus sign means money to spare; a minus sign, a gap. ${ROUNDED}`,
        columns: [
          { key: 'scenario', label: 'Path' }, { key: 'year', label: 'Year' },
          { key: 'need', label: 'Need', format: (v) => fmtM(v, 2) },
          { key: 'levy_digital', label: 'Levy', format: (v) => fmtM(v, 2) },
          { key: 'print_savings', label: 'Print savings', format: (v) => fmtM(v, 2) },
          { key: 'available', label: 'Available', format: (v) => fmtM(v, 2) },
          { key: 'gap', label: 'Available minus need', format: (v) => fmtSigned(v) },
          { key: 'cumulative', label: 'Running total', format: (v) => fmtSigned(v) },
        ],
        rows: () => PATHS.flatMap((p) => P.annual[p]),
        csv: 'data/scenarios_annual.csv',
        note: 'The CSV also has the low path.',
      };
    }
    return {
      title: 'Extra digital need against the levy, 2027-2033 totals',
      caption: `Illustrative projection compared with 2025 spending: growth rates held constant from 2025, 2023 cost per checkout, ${PRICES}. A plus sign means money to spare; a minus sign, a gap.`,
      columns: [
        { key: 's', label: 'Path' }, { key: 'basis', label: 'Growth' },
        { key: 'ea', label: 'E-audiobooks', format: (v) => fmtM(v, 2) },
        { key: 'eb', label: 'E-books', format: (v) => fmtM(v, 2) },
        { key: 'total', label: 'Total need', format: (v) => fmtM(v, 2) },
        { key: 'sav', label: 'Print savings', format: (v) => fmtM(v, 2) },
        { key: 'vsLevy', label: `Levy ${fmtM(P.digital)} minus need`, format: (v) => fmtSigned(v) },
        { key: 'vsBoth', label: 'Levy + savings minus need', format: (v) => fmtSigned(v) },
      ],
      rows: SCEN.map((s) => ({
        s, basis: BASIS[s], ea: P.need[s]['E-audiobook'], eb: P.need[s]['E-book'], total: P.need[s].total,
        sav: P.savings[s], vsLevy: P.digital - P.need[s].total, vsBoth: P.digital + P.savings[s] - P.need[s].total,
      })),
      csv: 'data/scenarios_annual.csv',
      note: `Levy digital money: ${fmtM(P.digital)} added for e-books and e-audiobooks over 2027-2033.`,
    };
  }

  /* ---------- descriptions ---------- */
  function describe(ctx, S, step) {
    const P = S.P;
    const t = [
      `One 100% bar of the ${fmtM(P.materials)} the levy adds for materials over 2027-2033: ${fmtM(P.digital)} (${pct(P.share.digital)}) for digital, e-books and e-audiobooks, in rust, and ${fmtM(P.physical + P.peak)} (${pct(1 - P.share.digital)}) for print in blue: ${fmtM(P.physical)} for physical books and ${fmtM(P.peak)} for Peak Picks, no-holds print copies. A further ${fmtM(P.staff)} is for collections staff.`,
      `${TITLE_TOTALS}, on a fixed $0 to ${fmtM(P.xmax, 0)} scale: the central path (2023-2025 growth) needs ${fmtM(P.need.Central.total)} more for digital over 2027-2033 than in 2025, ${fmtM(P.need.Central['E-audiobook'])} of it for e-audiobooks and ${fmtM(P.need.Central['E-book'])} for e-books. It runs past the dashed line at the levy’s ${fmtM(P.digital)} of new digital money: ${fmtM(P.short)} short.`,
      `A print savings block of ${fmtM(P.savings.Central)}, with picture books kept at their 2025 level, docks after the ${fmtM(P.digital)} line, and a second dashed line marks ${fmtM(P.withSavings)}, levy plus print savings. The central need of ${fmtM(P.need.Central.total)} ` +
        (Math.abs(P.spare) < EVEN ? `ends about level with it (${fmtSigned(P.spare)}): about even, if print savings move to digital.`
          : P.spare > 0 ? `now fits, ${fmtM(P.spare)} inside it: covered if print savings move to digital.`
            : `runs ${fmtM(-P.spare)} past it: short, even with print savings.`),
      `Low path (digital growth halved, an assumption): ${fmtM(P.need.Low.total)}, under both lines. High path (January-August 2026 growth): ${fmtM(P.need.High.total)}, ${timesWords(P.highRatio)} the levy and print savings together (${fmtM(P.highMoney)} with the high path’s own savings): ${fmtM(P.highShort)} short, even with print savings. It runs past both lines to the edge of the scale. Costs are held ${PRICES}, so the real need is likely higher.`,
    ];
    if (step <= 3) ctx.describe(t[step]);
  }

  /* ---------- scene ---------- */
  Story.scene('levy', {
    init(ctx) {
      const S = ctx.state;
      S.P = prep(ctx.data);
      S.fills = {};
      S.svg = L.svg(ctx);
      S.fs = fontPx(S.svg, '');
      S.fsL = fontPx(S.svg, 'label-lg');
      // The "Data" button overlaps the graphic's bottom-right corner: keep text clear of it.
      ctx.table(tableFor(ctx, S, ctx.step || 0));
      const btn = ctx.graphic.querySelector('.data-btn');
      const vr = ctx.viz.getBoundingClientRect();
      const br = btn ? btn.getBoundingClientRect() : null;
      S.btn = br && br.width ? { left: br.left - vr.left, top: br.top - vr.top } : { left: ctx.width + 1, top: ctx.height + 1 };
      buildControls(ctx, S);
      titleRow(ctx, S);
      S.lay = layoutBars(ctx, S);
      buildBars(ctx, S);
      buildAnnual(ctx, S);

      // Every visit to 7.5 opens on the central path (the card speaks about it). Returning from the rules
      // scene does not re-render (levy's step is still 7.5), so the path resets when levy becomes the current
      // section again: synchronously, while the annual layer's gate is still closed (levy.css), so the redraw
      // is never seen. Resizes and theme changes do not change the section, so they keep the viewer's choice.
      // Registered once: init re-runs on every resize.
      if (!ctx.keep.sectionHooked) {
        ctx.keep.sectionHooked = true;
        Story.on('section', ({ el, prev }) => {
          if (el !== ctx.el || prev === ctx.el) return;
          if ((ctx.keep.levyPath || 'Central') === 'Central') return;
          ctx.keep.levyPath = 'Central';
          const St = ctx.state;
          if (!St.ctlButtons || ctx.step !== 4) return; // another step: render() resets it on the way back
          syncControls(St, 'Central');
          St.svg.selectAll('.lv-annual *').interrupt();
          drawAnnual(ctx, St, 'Central', false, 0, false);
          describeAnnual(ctx, St, 'Central');
        });
      }
    },

    render(ctx, step, prev) {
      const S = ctx.state, P = S.P, lay = S.lay;
      const anim = prev !== -1 && prev !== step && !ctx.reduced;
      S.svg.selectAll('*').interrupt();
      const C = S.rows.Central, Lo = S.rows.Low, Hi = S.rows.High;

      // Which colors are on screen now, from the DOM (a transition may have been cut short).
      const rustNow = isOn(S.mag) || isOn(S.gAnn);
      const ochreNow = isOn(S.legend) || SCEN.some((s) => isOn(S.rows[s].bar));
      const liftNow = prev === 0 && isOn(S.mag);
      // tIn: when the incoming colored marks may start; tInk: when incoming ink (text, axes) may start.
      let tIn = 0, tInk = 0;
      if (anim) {
        // A color swap waits for the outgoing color; a change of unit (annual <-> totals) is a sequential crossfade.
        if (bars(step) && rustNow) tIn = liftNow ? T.shrink + T.lift + T.collapse + 40 : T.out + 40;
        if (step === 0 && (ochreNow || isOn(S.gAnn))) tIn = T.out + 40;
        if (step === 4 && (ochreNow || isOn(S.g71))) tIn = T.out + 40;
        tInk = tIn ? Math.min(tIn, T.out) : 0;
      }

      /* ---- 7.1 layer and the rust segment ---- */
      const M = S.mag, G = S.magGeo;
      const setGeo = (sel, g) => { Object.keys(g).forEach((k) => sel.attr(k, g[k])); return sel; };
      if (step === 0) {
        // Reverse of the lift only when coming back from the bars (the $9.4M line is on screen).
        const fromLane = anim && isOn(S.line94) && +M.attr('width') < G.on.width - 1;
        if (fromLane) {
          if (!isOn(M)) setGeo(M, G.lane);
          M.style('visibility', null);
          M.transition().delay(tIn).duration(T.collapse).ease(d3.easeCubicOut)
            .style('opacity', 1).attr('x', G.scaled.x).attr('width', G.scaled.width)
            .transition().duration(T.lift).ease(d3.easeCubicInOut).attr('y', G.on.y).attr('height', G.on.height)
            .transition().duration(T.shrink).ease(d3.easeCubicInOut).attr('width', G.on.width);
          layer(S.g71, true, anim, tIn + T.collapse + T.lift + T.shrink - 120);
        } else {
          if (!isOn(M)) setGeo(M, G.on);
          M.style('visibility', null);
          tr(M, anim, T.fade, tIn).style('opacity', 1).attr('x', G.on.x).attr('y', G.on.y).attr('width', G.on.width).attr('height', G.on.height);
          layer(S.g71, true, anim, tIn);
        }
      } else {
        layer(S.g71, false, anim, 0, T.out * 0.8);
        if (anim && liftNow && bars(step)) {
          M.transition().duration(T.shrink).ease(d3.easeCubicInOut).attr('width', G.scaled.width)
            .transition().duration(T.lift).ease(d3.easeCubicInOut).attr('y', G.lane.y).attr('height', G.lane.height)
            .transition().duration(T.collapse).ease(d3.easeCubicIn).attr('x', G.lane.x).attr('width', 0).style('opacity', 0)
            .on('end', function () { d3.select(this).style('visibility', 'hidden'); });
        } else if (anim && isOn(M)) {
          M.transition().duration(T.out).style('opacity', 0)
            .transition().duration(0).attr('x', G.lane.x).attr('y', G.lane.y).attr('width', 0).attr('height', G.lane.height)
            .style('visibility', 'hidden');
        } else {
          setGeo(M, G.lane).style('opacity', 0).style('visibility', 'hidden');
        }
      }

      /* ---- axis and the $9.4M line (7.2-7.4) ---- */
      const fromLift = anim && liftNow;
      layer(S.gAxis, bars(step), anim, fromLift ? 220 : tInk, bars(step) ? T.fade : T.out);
      layer(S.title72, bars(step), anim, fromLift ? 220 : tInk, bars(step) ? T.fade : T.out);
      const drawLine = (line, on, delayOn, retract) => {
        if (on) {
          if (!isOn(line)) line.attr('y2', anim ? lay.lineTop : lay.axisY);
          line.style('visibility', null);
          tr(line, anim, T.draw, delayOn).style('opacity', 1).attr('y2', lay.axisY);
        } else if (anim && isOn(line)) {
          const t = line.transition().duration(T.out).ease(d3.easeCubicIn).style('opacity', 0);
          if (retract) t.attr('y2', lay.lineTop);
          t.on('end', function () { d3.select(this).style('visibility', 'hidden').attr('y2', lay.lineTop); });
        } else line.style('opacity', 0).style('visibility', 'hidden').attr('y2', lay.lineTop);
      };
      drawLine(S.line94, bars(step), fromLift ? T.shrink + T.lift : tInk, step === 0);
      layer(S.lab94, bars(step), anim, fromLift ? T.shrink + T.lift + 160 : tInk);

      /* ---- print savings: slides up and docks (7.3-7.4), then the $13.4M line ---- */
      const savOn = step === 2 || step === 3;
      const savFirst = savOn && !isOn(S.lane);
      const dLane = savFirst && anim ? Math.max(tIn, prev <= 1 ? (fromLift ? T.shrink + T.lift + T.collapse : 120) : 0) : tInk;
      if (savOn) {
        if (savFirst && anim && prev <= 1) S.lane.attr('transform', `translate(0,${lay.slideDy})`).style('opacity', 0);
        else if (savFirst) S.lane.attr('transform', 'translate(0,0)');
        S.lane.style('visibility', null);
        tr(S.lane, anim, savFirst && prev <= 1 ? T.slide : T.fade, dLane).attr('transform', 'translate(0,0)').style('opacity', 1);
      } else if (anim && isOn(S.lane)) {
        // Into 7.5 the lane leaves with the other totals layers (quick, ease-out), so it never lingers alone.
        const t = S.lane.transition().duration(step === 4 ? T.out * 0.6 : T.out + 80)
          .ease(step === 4 ? d3.easeCubicOut : d3.easeCubicIn).style('opacity', 0);
        if (step <= 1) t.attr('transform', `translate(0,${lay.slideDy * 0.5})`);
        t.on('end', function () { d3.select(this).style('visibility', 'hidden'); });
      } else S.lane.style('opacity', 0).style('visibility', 'hidden');
      const docked = savFirst && anim && prev <= 1 ? dLane + T.slide - 120 : dLane;
      layer(S.laneLab, savOn, anim, docked);
      drawLine(S.line134, savOn, docked + 60, step <= 1);
      layer(S.lab134, savOn, anim, docked + 160);

      /* ---- scenario rows ---- */
      // A zero-width segment would still paint its outline (a colored hairline at $0), so the outline is 0px
      // whenever the segment is collapsed and grows with it.
      const ON_W = SW + 'px', OFF_W = '0px';
      const growRow = (row, on, delay, dur, quiet) => {
        const wasOn = isOn(row.bar);
        if (on) {
          row.bar.style('visibility', null);
          if (quiet) {
            tr(row.bar, anim, T.fade, delay).style('opacity', 1);
            PARTS.forEach((p) => row[p].attr('d', row.geo[p].on).style('stroke-width', ON_W));
          } else {
            if (!wasOn) PARTS.forEach((p) => row[p].attr('d', row.geo[p].off).style('stroke-width', OFF_W));
            row.bar.style('opacity', 1);
            PARTS.forEach((p) => tr(row[p], anim, dur, delay).attr('d', row.geo[p].on).style('stroke-width', ON_W));
          }
        } else if (anim && wasOn) {
          const shrink = step === 0 || (step >= 1 && step <= 3);
          if (shrink) {
            PARTS.forEach((p) => row[p].transition().duration(T.out).ease(d3.easeCubicIn).attr('d', row.geo[p].off)
              .style('stroke-width', OFF_W));
          }
          row.bar.transition().duration(T.out).ease(d3.easeCubicIn).style('opacity', 0)
            .on('end', function () { d3.select(this).style('visibility', 'hidden'); });
        } else {
          row.bar.style('opacity', 0).style('visibility', 'hidden');
          PARTS.forEach((p) => row[p].attr('d', row.geo[p].off).style('stroke-width', OFF_W));
        }
      };
      const cOn = bars(step), loOn = step === 3, hiOn = step === 3;
      const cDelay = isOn(C.bar) ? tInk : tIn;
      growRow(C, cOn, cDelay, T.grow);
      layer(C.hdr, cOn, anim, fromLift ? 260 : tInk);
      growRow(Lo, loOn, tIn, T.fade, true);
      layer(Lo.hdr, loOn, anim, tIn);
      const hiDelay = tIn + (anim && !isOn(Hi.bar) ? 140 : 0);
      growRow(Hi, hiOn, hiDelay, Math.round(T.grow * 1.45));
      layer(Hi.hdr, hiOn, anim, tInk);

      /* ---- annotations ---- */
      const grown = cDelay + (anim && !isOn(C.bar) ? T.grow : 0);
      layer(C.short, step === 1, anim, Math.max(0, grown - 60), step === 1 ? T.fade : T.out * 0.6);
      const covDelay = (anim && !isOn(C.covered)) ? (prev <= 1 ? docked + T.draw : tInk) : 0;
      layer(C.covered, step === 2 || step === 3, anim, covDelay, T.fade);
      // At 7.4 the central verdict steps back by color, not opacity: --muted stays legible (A11Y-3).
      // (The color change animates between resolved colors, then rests on the token itself.)
      const covVar = step === 3 ? 'var(--muted)' : null;
      const covText = C.covered.selectAll('text');
      if (anim && isOn(C.covered)) {
        tr(covText, true, T.fade, tInk).style('fill', ctx.css(step === 3 ? '--muted' : '--ink'))
          .on('end', function () { d3.select(this).style('fill', covVar); });
      } else covText.style('fill', covVar);
      layer(C.fmt, cOn, anim, isOn(C.fmt) ? 0 : Math.max(tIn, grown - 160));
      layer(Hi.times, step === 3, anim, hiDelay + Math.round(T.grow * 1.45) - 100);
      layer(S.legend, cOn, anim, tIn);
      layer(S.fine, step === 3, anim, tInk + 300);

      /* ---- 7.5: annual view ---- */
      if (step === 4) {
        // Each visit opens on the central path, in both motion modes; a redraw (prev -1) keeps the choice.
        if (prev !== 4 && prev !== -1) ctx.keep.levyPath = 'Central';
        const path = ctx.keep.levyPath || 'Central';
        syncControls(S, path);
        const fresh = !isOn(S.gAnn);
        layer(S.gAnn, true, anim, tIn, T.fade);
        drawAnnual(ctx, S, path, anim, tIn + (anim ? 80 : 0), fresh && anim);
        showControls(ctx, S, true, tIn);
        describeAnnual(ctx, S, path);
      } else {
        layer(S.gAnn, false, anim, 0, T.out);
        showControls(ctx, S, false, 0);
        describe(ctx, S, step);
      }

      ctx.table(tableFor(ctx, S, step));
    },
  });
})();
