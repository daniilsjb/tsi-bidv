/* levy.js - scene 7, "What the levy can pay for" (side layout, 5 steps).
 *
 *   7.1  A full-width 100% bar of the $14.1M the levy adds for materials: digital $9.4M (rust) and print $4.7M
 *        (blue), each share written on its segment and each value and name above it; a curly brace under the bar
 *        points to the total in large type. Print joins the proposal's
 *        physical books ($2.2M) and Peak Picks ($2.5M); the tooltip and the table keep them apart.
 *   7.2  The rust segment shrinks onto the dollar scale used next (its end at $9.4M), lifts into the money lane,
 *        and collapses into a dashed ink line at $9.4M; only then does the central need bar (one hatched rust
 *        bar: all digital, no format split) grow past it. A curly brace under the part past the line points
 *        to "$3.5M short". The bar is split only once, by the line: a format split as well read as the gap.
 *   7.3  A blue hatched "print savings" block (picture books kept at 2025) slides up and docks after $9.4M; a
 *        second dashed line at levy + savings. The verdict is worded from the margin: "About even, if print savings
 *        move to digital" within $0.25M, else "Covered ..." or "Short, even with print savings".
 *   7.4  Low appears quietly; High grows past both lines to the edge of the fixed $0-25M scale, labeled
 *        "About $12M short, even with print savings" (High need - levy digital money - High's own print savings).
 *        "Covered if print savings move to digital" steps back to --muted (full opacity).
 *   7.5  Crossfade (new unit: per year) to one column per year, 2027-2033: the money available minus the need, above the
 *        zero line when money is left over (hatched neutral) and below it when it is short (hatched rust). Each run of
 *        years carries a brace on its own side with the run's total, the slide's two emphasized figures. A Central /
 *        High segmented control morphs the columns and the zero line together.
 *        Every visit to 7.5 from another step or scene opens on Central; a resize or theme redraw keeps the
 *        viewer's choice (ctx.keep.levyPath is the one state).
 *
 * Steps 7.2-7.4 share one fixed, zero-based scale, titled "Extra digital need, 2027-2033 total". render()
 * draws the full state of a step from the current DOM: transitions start where the marks are, so PageUp
 * reverses every morph and any jump works. Solid rust is money (7.1), hatched rust is projected need
 * (7.2-7.5); the need marks wait until the 7.1 segment has collapsed. At the scene boundary with rules, the
 * annual layer sits in a gate (g.lv-gate) that CSS hides at once while #levy is not [data-current] and shows
 * again, after a short delay, when it is (levy.css).
 * Hatched (projected) marks carry a thin outline in their series color, inset so the 2px gaps stay 2px.
 * Marks are pointer-only (Story.bindTip): the card, the description, and "Data" carry every value; the need
 * bars' tooltips and the table keep the e-audiobook / e-book split.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;

  const SCEN = ['Low', 'Central', 'High'];
  const BASIS = { Low: 'digital growth halved, an assumption', Central: '2023-2025 growth', High: 'January-August 2026 growth' };
  // The row headers' wording: Low's "an assumption" is in its tooltip, the table, and the 7.4 Sources.
  const BASIS_SHORT = { ...BASIS, Low: 'growth halved' };
  const PARTS = ['E-audiobook', 'E-book']; // the split the tooltips and the table give
  const NEED_KEY = 'Digital'; // the need bars' one legend key, named as in 7.1
  const PATHS = ['Central', 'High']; // the annual view's control
  const PRICES = 'at 2023 prices, no inflation added';
  const ROUNDED = 'Rounded; parts may not add up exactly.';
  // 7.2-7.4 say what the bars measure once, in the title: no subtitle (the dashed line names the levy money)
  // and no axis caption (the ticks are dollars; the title gives the period, "extra" the basis; 2025 is in Sources).
  const TITLE_TOTALS = 'Extra digital spending needed over 2027-2033';
  const TITLE_ANNUAL = 'Digital money left over or short each year';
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
  /** Column from a baseline, rounded at its data end: up for h > 0, down for h < 0. */
  function vbar(x, base, w, h, r) {
    const rr = Math.min(r, Math.abs(h), w / 2), d = h < 0 ? -1 : 1, sweep = h < 0 ? 0 : 1;
    return `M${x},${base}V${base - h + d * rr}A${rr},${rr} 0 0 ${sweep} ${x + rr},${base - h}H${x + w - rr}A${rr},${rr} 0 0 ${sweep} ${x + w},${base - h + d * rr}V${base}Z`;
  }
  /** Curly brace under the span [xa, xb], its arms at y, its tip pointing down at the middle, 2 * arm tall.
   *  A negative arm turns it over: a brace above the span, its tip pointing up. */
  function hbrace(xa, xb, y, arm) {
    const mid = (xa + xb) / 2, q = Math.min(Math.abs(arm) * 1.6, (xb - xa) / 4), yb = y + arm;
    return `M${xa},${y}Q${xa},${yb} ${xa + q},${yb}H${mid - q}Q${mid},${yb} ${mid},${yb + arm}` +
      `Q${mid},${yb} ${mid + q},${yb}H${xb - q}Q${xb},${yb} ${xb},${y}`;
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
  function keyLabel(parent, { icons = [], swatch, outline, runs, size, x = 0, y = 0, anchor = 'start' }) {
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
    return P;
  }

  /* ---------- layout: steps 7.1-7.4 (one fixed dollar scale) ---------- */
  /** A path's header: "Name · growth basis" on one line, its value right-aligned above the bar's end, or a
   *  little past a short bar's end where the line needs the room, up to `maxX` (the levy line); otherwise the
   *  basis wraps under the name. */
  function header(S, name, desc, value, xEnd, W, maxX) {
    const { svg } = S;
    const nameW = L.measure(svg, name, 'label-strong');
    const valW = L.measure(svg, value, 'label-strong');
    const one = nameW + L.measure(svg, ' · ' + desc, '');
    if (one + 16 + valW <= Math.max(xEnd, maxX)) return { lines: 1, one: true, valX: Math.max(xEnd, one + 16 + valW) };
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

    // The money labels share one row above the lines, each a value over its name: the levy's left of the
    // $9.4M line, the print savings' right of it, over its block. The levy + savings line has no label of its
    // own (it is where the block ends; the verdict beside the central bar makes the comparison).
    lay.lab94 = wrapLines(svg, "levy’s new digital money", '', Math.max(64, x(P.digital) - 10));
    const topH = (1 + lay.lab94.length) * lh;
    lay.bh = clamp(Math.round(H * 0.03), 14, 26);
    lay.laneH = Math.round(lay.bh * 0.8);

    lay.hdr = {};
    SCEN.forEach((s) => { lay.hdr[s] = header(S, s, BASIS_SHORT[s], fmtM(P.need[s].total), x(P.need[s].total), W, x(P.digital) - 8); });

    // Title block for 7.2-7.4 (the shared chart-title style), wrapped where it does not fit on one line.
    lay.titleBase = S.titleBase;
    lay.titleLh = Math.round(S.fsL * 1.25);
    lay.titleLines = wrapLines(svg, TITLE_TOTALS, 'chart-title', W);
    const titleH = () => Math.round(lay.titleBase + (lay.titleLines.length - 1) * lay.titleLh + S.fsL * 0.3);
    // Under the central bar: the brace (a 4px gap, then two arms) and "$3.5M short" under its tip.
    lay.braceArm = Math.round(fs * 0.55);
    lay.braceH = 4 + 2 * lay.braceArm;
    const annH = () => ({ Low: Math.round(lh * 0.4), Central: lay.braceH + lh + 4, High: lh + 12 });
    const axisH = 8 + lh;
    // Bottom band: the legend (one key: two icons, the hatched swatch, the name). The pricing caveat (2023 cost
    // per checkout, no inflation) is in each step's Sources, not on the graphic.
    lay.legendH = lh + 6;
    const rowsH = () => SCEN.reduce((sum, s) => sum + lay.hdr[s].lines * lh + 4 + lay.bh + annH()[s], 0);
    const hdr0 = {};
    SCEN.forEach((s) => { hdr0[s] = lay.hdr[s]; });

    /** Budget and stack the chart. */
    const plan = () => {
      SCEN.forEach((s) => { lay.hdr[s] = hdr0[s]; });
      let mins = { gT: Math.round(lh * 0.6), gA: 6, gB: Math.round(lh * 0.9), row: Math.round(lh * 0.8), gAxis: Math.round(lh * 0.5), gLeg: Math.round(lh * 0.55) };
      const fixed = () => titleH() + topH + lay.laneH + rowsH() + axisH + lay.legendH;
      const minSum = () => mins.gT + mins.gA + mins.gB + 2 * mins.row + mins.gAxis + mins.gLeg;
      let extra = H - fixed() - minSum();
      // Short graphics give things up in this order: half of every gap, and last the growth-basis lines under each path name (the 7.4 card's source line, the tooltips, and
      // the table repeat them), e.g., at 640x360 (1280x720 at 200% zoom). The title (the only place that
      // says what the bars measure), the brace, and its label always stay.
      if (extra < 0) {
        mins = Object.fromEntries(Object.entries(mins).map(([k, v]) => [k, Math.round(v / 2)]));
        extra = H - fixed() - minSum();
      }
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
        add('gT', 0.05, lh * 0.5);
      }
      // The title stays at the top (on 7.5's title baseline); spare height goes above the chart, as before.
      const stack = (spare) => {
        let y = titleH() + g.gT + spare;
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
      };
      const spare = Math.max(0, extra) * 0.45;
      stack(spare);
      // The tick labels span the full width, so they must end above the "Data" button (the legend
      // already stays left of it): use the spare height above the chart first.
      const over = S.btn.left < W ? lay.tickBottom() - (S.btn.top - 4) : 0;
      if (over > 0 && spare > 0) stack(Math.max(0, spare - over));
    };
    lay.tickBottom = () => lay.axisY + 6 + lh * 1.05;

    plan();
    lay.slideDy = Math.max(60, lay.axisY - lay.laneY + lh);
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

    /* Title block (7.2-7.4). */
    S.title72 = root.append('g').attr('class', 'lv-title');
    lay.titleLines.forEach((t, i) => S.title72.append('text').attr('class', 'chart-title').attr('x', 0)
      .attr('y', lay.titleBase + i * lay.titleLh).text(t));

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

    /* Reference lines: dashed ink, direct labels at the top (levy left of its line, levy + savings right). */
    const mkLine = (cls, xv) => root.append('line').attr('class', 'lv-ref ' + cls)
      .attr('x1', xv).attr('x2', xv).attr('y1', lay.lineTop).attr('y2', lay.axisY);
    const lab = (lines, value, xv, anchor) => textBlock(root, [[{ t: value, cls: 'label-strong' }]].concat(lines.map((t) => [{ t }])),
      { x: xv, y: baseline(lay.labTop), lh, anchor, cls: 'lv-reflab' });
    S.line94 = mkLine('lv-ref-levy', x(P.digital));
    S.lab94 = lab(lay.lab94, fmtM(P.digital), x(P.digital) - 8, 'end');
    S.line134 = mkLine('lv-ref-sum', x(P.withSavings));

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
    // Its label, in the money row like the levy's: the value over the key, right of the $9.4M line.
    S.laneLab = root.append('g').attr('class', 'lv-reflab');
    S.laneLab.append('text').attr('class', 'label-strong').attr('x', x(P.digital) + 8).attr('y', baseline(lay.labTop))
      .text(fmtM(P.savings.Central));
    keyLabel(S.laneLab, { icons: ['book'], swatch: fill(S, 'hatch', 'Print'), outline: blue, size: icon,
      runs: [{ t: 'print savings' }], x: x(P.digital) + 8, y: baseline(lay.labTop) + lh });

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
        textBlock(row.hdr, [[{ t: s, cls: 'label-strong' }, { t: ' · ' + BASIS_SHORT[s] }]], { y: baseline(top), lh });
      } else {
        textBlock(row.hdr, [[{ t: s, cls: 'label-strong' }]].concat(hd.descLines.map((t) => [{ t }])), { y: baseline(top), lh });
      }
      row.hdr.append('text').attr('class', 'label-strong lv-val').attr('x', hd.valX).attr('y', baseline(top))
        .attr('text-anchor', 'end').text(fmtM(n.total));

      // One hatched rust bar per path: all digital need, with no format split on screen (the tooltip and the
      // table give it). The outline is inset by half its width, so the drawn mark spans [x0, x(total)].
      row.bar = root.append('g').attr('class', 'lv-bar');
      const gw = x(n.total) - x0;
      row.geo = { on: hbar(x0 + IN, by + IN, gw - SW, bh - SW, 4 - IN), off: hbar(x0 + IN, by + IN, 0, bh - SW, 0) };
      const m = row.bar.append('g').attr('class', 'lv-mark');
      m.append('rect').attr('class', 'hit').attr('x', x0).attr('y', by - Math.max(0, (24 - bh) / 2) - 3)
        .attr('width', Math.max(gw, 6)).attr('height', Math.max(24, bh) + 6).attr('rx', 4);
      row.seg = m.append('path').attr('class', 'lv-seg lv-out').attr('fill', fill(S, 'hatch', 'Digital'))
        .attr('stroke', ctx.color('Digital')).attr('d', row.geo.off);
      Story.bindTip(m, () => tip(`${s} path · extra digital need, 2027-2033`, [
        ['E-audiobooks', fmtM(n['E-audiobook'], 2)],
        ['E-books', fmtM(n['E-book'], 2)],
        ['Total', fmtM(n.total, 2)],
        ['Growth a year (e-audiobooks / e-books)', `${pct1(P.rates[s]['E-audiobook'])} / ${pct1(P.rates[s]['E-book'])}`],
      ], `Illustrative projection: ${BASIS[s]}, 2023 cost per checkout.`));
    });

    /* Annotations on the central row and the high row. */
    const C = S.rows.Central;
    const cEnd = x(P.need.Central.total);
    // 7.2: a curly brace under the part of the bar past the $9.4M line (as 7.1's brace points to its total),
    // and the gap under its tip, kept inside the chart's width.
    const bTop = lay.annY.Central + 4;
    C.short = root.append('g').attr('class', 'lv-ann');
    C.short.append('path').attr('class', 'lv-brace').attr('d', hbrace(x(P.digital), cEnd, bTop, lay.braceArm));
    const shortText = fmtM(P.short) + ' short';
    const shortW = L.measure(S.svg, shortText, 'label-strong');
    C.short.append('text').attr('class', 'label-strong').attr('text-anchor', 'middle')
      .attr('x', clamp((x(P.digital) + cEnd) / 2, shortW / 2, lay.W - shortW / 2))
      .attr('y', bTop + 2 * lay.braceArm + Math.round(lh * 0.8)).text(shortText);

    // The central verdict, right of the levy + savings line (or of the bar's end, if that is further), on the bar
    // row; wraps on phones. Worded from the data: with picture books protected the margin is about zero.
    const covX = Math.max(x(P.withSavings), cEnd) + 10;
    const covLines = wrapLines(S.svg, verdict(P), 'label-strong', Math.max(80, lay.W - covX));
    C.covered = root.append('g').attr('class', 'lv-ann');
    textBlock(C.covered, covLines.map((t) => [{ t, cls: 'label-strong' }]),
      { x: covX, y: yC + bh / 2 + S.fs * 0.35 - ((covLines.length - 1) * lh) / 2, lh, cls: 'halo-all' });
    lay.covBottom = yC + bh / 2 + ((covLines.length) * lh) / 2;

    // The high row keeps 7.3's test: need against the levy plus the high path's own print savings. No
    // brace: the dashed line on screen is the central path's levy + savings, a brace from it would measure more.
    const Hr = S.rows.High;
    Hr.times = root.append('g').attr('class', 'lv-ann');
    Hr.times.append('text').attr('class', 'label-strong halo').attr('x', lay.x(P.xmax)).attr('y', baseline(lay.annY.High + 6))
      .attr('text-anchor', 'end').text(`About $${Math.round(P.highShort / 1e6)}M short, even with print savings`); // whole millions: true on either savings basis

    /* Legend. */
    S.legend = root.append('g').attr('class', 'lv-legend');
    keyLabel(S.legend, { icons: ['tablet', 'headphones'], swatch: fill(S, 'hatch', 'Digital'), outline: ctx.color('Digital'),
      size: icon, runs: [{ t: NEED_KEY }], y: lay.legendY + lh * 0.78 });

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
    const br0 = yB + Math.round(fs * 0.5), bh2 = Math.round(fs * 0.7), mid = W / 2;
    g71.append('path').attr('class', 'lv-brace').attr('d', hbrace(1, W - 1, br0, bh2));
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
    const { svg, P } = S;
    const W = ctx.width, H = ctx.height;
    const A = (S.ann = {});
    // The gate is CSS-only (levy.css: hidden at once while #levy is not [data-current]); d3 animates the layer.
    S.gate = svg.append('g').attr('class', 'lv-gate');
    const g = (S.gAnn = S.gate.append('g').attr('class', 'lv-annual'));

    // The title, left of the segmented control (HTML, top right), after the two digital formats' icons.
    const tRow = S.tRow;
    ['tablet', 'headphones'].forEach((name, i) => L.icon(g, name, { x: i * (S.fsL + 2), y: tRow.base - S.fsL * 0.84, size: S.fsL }));
    tRow.lines.forEach((t, i) => g.append('text').attr('class', 'chart-title lv-title')
      .attr('x', i ? 0 : titleIndent(S)).attr('y', tRow.base + i * S.fsL * 1.25).text(t));

    A.x = d3.scaleBand().domain(P.years).range([0, W]).paddingInner(0.24).paddingOuter(0.04);
    // Values and years take the large size where seven of them fit side by side, else (phones) the base size.
    A.cls = L.measure(svg, '−$0.0M', 'label-lg') <= A.x.step() - 4 ? 'lv-lg' : null;
    A.fs = A.cls ? S.fsL : S.fs;
    A.top = tRow.bottom + Math.round(S.fsL * 0.5);
    A.bottom = (S.btn.left < W ? Math.min(H, S.btn.top) : H) - Math.round(S.fsL * 0.5);

    // Columns with full-height hover targets.
    A.cols = g.append('g').attr('class', 'lv-cols').selectAll('g').data(P.years).join('g').attr('class', 'lv-mark');
    A.cols.append('rect').attr('class', 'hit').attr('rx', 4)
      .attr('x', (d) => A.x(d) - (A.x.step() - A.x.bandwidth()) / 2 + 2).attr('width', A.x.step() - 4)
      .attr('y', A.top).attr('height', Math.max(0, A.bottom - A.top));
    A.cols.append('path').attr('class', 'lv-col lv-out');
    Story.bindTip(A.cols, (yr) => {
      const path = ctx.keep.levyPath || 'Central';
      const r = P.annual[path].find((q) => q.year === yr);
      return tip(`${yr} · ${path} path`, [
        ['Extra digital need', fmtM(r.need, 2)],
        ['Money available', fmtM(r.available, 2)],
        [r.gap >= 0 ? 'Left over' : 'Short by', fmtM(Math.abs(r.gap), 2)],
        ['Running total since 2027', fmtSigned(r.cumulative)],
      ], `Available = levy ${fmtM(r.levy_digital, 2)} + print savings ${fmtM(r.print_savings, 2)}. ${ROUNDED}`);
    });
    A.zero = g.append('line').attr('class', 'lv-zero').attr('x1', 0).attr('x2', W);
    A.labels = g.append('g').attr('class', 'lv-labels').attr('pointer-events', 'none');
    A.now = null; // the geometry on screen (see annualGeo), so a path toggle morphs from where the columns are
  }
  const titleIndent = (S) => 2 * (S.fsL + 2) + 6;

  /** The 7.5 title: beside the Growth path control where it fits, else below it, wrapped where it must.
   *  Also sets the title baseline 7.2-7.4 share. */
  function titleRow(ctx, S) {
    const fsL = S.fsL, indent = titleIndent(S);
    const beside = indent + L.measure(S.svg, TITLE_ANNUAL, 'chart-title') <= ctx.width - S.ctl.w - 24;
    const lines = beside ? [TITLE_ANNUAL] : wrapLines(S.svg, TITLE_ANNUAL, 'chart-title', ctx.width - indent);
    const base = Math.round(beside ? Math.max(fsL * 0.92, S.ctl.mid + fsL * 0.36) : S.ctl.h + 8 + fsL * 0.92);
    const bottom = base + Math.round(fsL * (0.3 + 1.25 * (lines.length - 1)));
    S.tRow = { lines, base, bottom: beside ? Math.max(S.ctl.h, bottom) : bottom };
    S.titleBase = beside ? base : Math.round(fsL * 0.92);
  }

  /** Group the years into runs of money left over and money short, each with its total. */
  function runsOf(rows) {
    const runs = [];
    rows.forEach((r) => {
      const short = r.gap < 0, last = runs[runs.length - 1];
      if (last && last.short === short) last.rows.push(r); else runs.push({ short, rows: [r] });
    });
    runs.forEach((u) => { u.total = `${fmtM(Math.abs(d3.sum(u.rows, (r) => r.gap)))} ${u.short ? 'short' : 'left over'}`; });
    return runs;
  }

  /** Where the zero line and the column ends go: the columns fill the height that the labels on each side leave. */
  function annualGeo(S, rows, runs) {
    const A = S.ann;
    const braced = (short) => runs.some((u) => u.short === short && u.rows.length > 1);
    const room = (short) => A.fs * 1.5 + (braced(short) ? A.fs * 0.8 + S.fsL * 1.3 : 0);
    const hi = Math.max(0, d3.max(rows, (r) => r.gap)), lo = Math.min(0, d3.min(rows, (r) => r.gap));
    const y = d3.scaleLinear().domain([lo, hi]).range([A.bottom - room(true), A.top + room(false)]);
    return { zero: y(0), h: rows.map((r) => y(0) - y(r.gap)) };
  }

  function placeColumns(ctx, S, geo) {
    const A = S.ann;
    A.now = geo;
    A.zero.attr('y1', geo.zero).attr('y2', geo.zero);
    A.cols.select('path.lv-col').each(function (yr, i) {
      const h = geo.h[i], d = h < 0 ? -1 : 1;
      // The outline is inset (see SW); a collapsed column has none, or it would paint a hairline on the zero line.
      d3.select(this).attr('d', vbar(A.x(yr) + IN, geo.zero - d * IN, A.x.bandwidth() - SW, d * Math.max(0, Math.abs(h) - SW), 4 - IN))
        .attr('fill', fill(S, 'hatch', h < 0 ? 'Digital' : '--muted')).attr('stroke', h < 0 ? ctx.color('Digital') : 'var(--muted)')
        .style('stroke-width', Math.abs(h) < 0.5 ? '0px' : SW + 'px');
    });
  }

  /** Each column's value at its end and its year across the zero line from it; each run's total on a brace beyond
   *  the values, on the run's own side. */
  function drawLabels(ctx, S, rows, runs, geo, anim, delay) {
    const A = S.ann;
    A.labels.interrupt().selectAll('*').remove();
    const put = (x, y, t, cls, anchor = 'middle') => A.labels.append('text').attr('class', cls)
      .attr('x', x).attr('y', y).attr('text-anchor', anchor).text(t);
    const asc = A.fs * 0.72; // the figures' height
    const gap = A.fs * 0.4;
    rows.forEach((r, i) => {
      const cx = A.x(r.year) + A.x.bandwidth() / 2, end = geo.zero - geo.h[i], short = r.gap < 0;
      put(cx, short ? geo.zero - gap : geo.zero + gap + asc, r.year, A.cls);
      const run = runs.find((u) => u.rows.includes(r));
      const y = short ? end + gap + asc : end - gap;
      if (run.rows.length > 1) { put(cx, y, (short ? '−' : '') + fmtM(Math.abs(r.gap)), A.cls); return; }
      // A run of one year needs no brace: its total is the column's value.
      const half = L.measure(S.svg, run.total, 'label-lg') / 2;
      put(clamp(cx, half, ctx.width - half), y, run.total, 'label-lg');
    });
    runs.filter((u) => u.rows.length > 1).forEach((u) => {
      const ends = u.rows.map((r) => geo.zero - geo.h[rows.indexOf(r)]);
      const xa = A.x(u.rows[0].year), xb = A.x(u.rows[u.rows.length - 1].year) + A.x.bandwidth();
      const d = u.short ? 1 : -1, arm = A.fs * 0.3;
      const y = (u.short ? d3.max(ends) : d3.min(ends)) + d * (gap + asc + A.fs * 0.35);
      A.labels.append('path').attr('class', 'lv-brace').attr('d', hbrace(xa, xb, y, d * arm));
      const tipY = y + d * 2 * arm, half = L.measure(S.svg, u.total, 'label-lg') / 2;
      put(clamp((xa + xb) / 2, half, ctx.width - half), u.short ? tipY + S.fsL * 0.95 : tipY - S.fsL * 0.3, u.total, 'label-lg');
    });
    A.labels.style('opacity', anim ? 0 : 1);
    tr(A.labels, anim, T.fade, delay).style('opacity', 1);
  }

  /** Draw the annual view for a path: the columns and the zero line morph together, then the labels come in at
   *  their new places. `grow` starts the columns from the zero line (a fresh crossfade in). */
  function drawAnnual(ctx, S, path, anim, delay, grow) {
    const A = S.ann;
    const rows = S.P.annual[path], runs = runsOf(rows);
    const to = annualGeo(S, rows, runs);
    if (anim) {
      if (grow || !A.now) placeColumns(ctx, S, { zero: to.zero, h: rows.map(() => 0) });
      const mix = d3.interpolate(A.now, to);
      // d3 reuses the interpolated object, so each frame keeps its own copy.
      S.gAnn.select('.lv-cols').transition('morph').duration(T.grow).delay(delay).ease(d3.easeCubicInOut)
        .tween('columns', () => (t) => { const m = mix(t); placeColumns(ctx, S, { zero: m.zero, h: m.h.slice() }); });
    } else placeColumns(ctx, S, to);
    drawLabels(ctx, S, rows, runs, to, anim, delay + T.grow * 0.8);
  }

  function describeAnnual(ctx, S, path) {
    const parts = runsOf(S.P.annual[path]).map((u) => {
      const a = u.rows[0].year, b = u.rows[u.rows.length - 1].year;
      return `${a === b ? a : `${a}-${b}`}: ${u.total} (${u.rows.map((r) => `${r.year} ${fmtM(Math.abs(r.gap))}`).join(', ')})`;
    });
    const end = S.P.annual[path][S.P.annual[path].length - 1].cumulative;
    ctx.describe(`${TITLE_ANNUAL}, ${path} path: one column per year, 2027-2033, above the zero line for money left over and below it for money short, once the extra digital need, compared with 2025, is paid from the levy’s ${fmtM(S.P.digital)}, spread evenly over seven years, plus that year’s print savings. ${parts.join('; ')}. If every surplus is saved, the running total by 2033 is ${fmtSigned(end, 1)}.`);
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
        S.svg.selectAll('.lv-annual *').interrupt().interrupt('morph');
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
        { key: 's', label: 'Path' },
        { key: 'ea', label: 'E-audiobooks', format: (v) => fmtM(v, 2) },
        { key: 'eb', label: 'E-books', format: (v) => fmtM(v, 2) },
        { key: 'total', label: 'Total need', format: (v) => fmtM(v, 2) },
        { key: 'sav', label: 'Print savings', format: (v) => fmtM(v, 2) },
        { key: 'vsLevy', label: 'Levy − need', format: (v) => fmtSigned(v) },
        { key: 'vsBoth', label: 'Levy + savings − need', format: (v) => fmtSigned(v) },
      ],
      rows: SCEN.map((s) => ({
        s, ea: P.need[s]['E-audiobook'], eb: P.need[s]['E-book'], total: P.need[s].total,
        sav: P.savings[s], vsLevy: P.digital - P.need[s].total, vsBoth: P.digital + P.savings[s] - P.need[s].total,
      })),
      csv: 'data/scenarios_annual.csv',
      // Each path's growth is prose, so it reads below the table rather than in a column.
      note: `Growth by path: Low, digital growth halved (an assumption); Central, ${BASIS.Central}; High, ${BASIS.High}. ` +
        `Levy digital money: ${fmtM(P.digital)} added for e-books and e-audiobooks over 2027-2033.`,
    };
  }

  /* ---------- descriptions ---------- */
  function describe(ctx, S, step) {
    const P = S.P;
    const t = [
      `One 100% bar of the ${fmtM(P.materials)} the levy adds for materials over 2027-2033: ${fmtM(P.digital)} (${pct(P.share.digital)}) for digital, e-books and e-audiobooks, in rust, and ${fmtM(P.physical + P.peak)} (${pct(1 - P.share.digital)}) for print in blue: ${fmtM(P.physical)} for physical books and ${fmtM(P.peak)} for Peak Picks, no-holds print copies. A further ${fmtM(P.staff)} is for collections staff.`,
      `${TITLE_TOTALS}, on a fixed $0 to ${fmtM(P.xmax, 0)} scale: the central path (2023-2025 growth) needs ${fmtM(P.need.Central.total)} more for digital over 2027-2033 than in 2025, one hatched bar (${fmtM(P.need.Central['E-audiobook'])} for e-audiobooks and ${fmtM(P.need.Central['E-book'])} for e-books). It runs past the dashed line at the levy’s ${fmtM(P.digital)} of new digital money, and a brace under the part past the line marks the gap: ${fmtM(P.short)} short.`,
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
          St.svg.selectAll('.lv-annual *').interrupt().interrupt('morph');
          drawAnnual(ctx, St, 'Central', false, 0, false);
          describeAnnual(ctx, St, 'Central');
        });
      }
    },

    render(ctx, step, prev) {
      const S = ctx.state, P = S.P, lay = S.lay;
      const anim = prev !== -1 && prev !== step && !ctx.reduced;
      S.svg.selectAll('*').interrupt().interrupt('morph');
      const C = S.rows.Central, Lo = S.rows.Low, Hi = S.rows.High;

      // Which layers are on screen now, from the DOM (a transition may have been cut short): the 7.1 segment
      // or the annual columns (rustNow), and the 7.2-7.4 need bars (barsNow).
      const rustNow = isOn(S.mag) || isOn(S.gAnn);
      const barsNow = isOn(S.legend) || SCEN.some((s) => isOn(S.rows[s].bar));
      const liftNow = prev === 0 && isOn(S.mag);
      // tIn: when the incoming colored marks may start; tInk: when incoming ink (text, axes) may start.
      let tIn = 0, tInk = 0;
      if (anim) {
        // The need bars wait for the 7.1 segment; a change of unit (annual <-> totals) is a sequential crossfade.
        if (bars(step) && rustNow) tIn = liftNow ? T.shrink + T.lift + T.collapse + 40 : T.out + 40;
        if (step === 0 && (barsNow || isOn(S.gAnn))) tIn = T.out + 40;
        if (step === 4 && (barsNow || isOn(S.g71))) tIn = T.out + 40;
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
            row.seg.attr('d', row.geo.on).style('stroke-width', ON_W);
          } else {
            if (!wasOn) row.seg.attr('d', row.geo.off).style('stroke-width', OFF_W);
            row.bar.style('opacity', 1);
            tr(row.seg, anim, dur, delay).attr('d', row.geo.on).style('stroke-width', ON_W);
          }
        } else if (anim && wasOn) {
          const shrink = step === 0 || (step >= 1 && step <= 3);
          if (shrink) {
            row.seg.transition().duration(T.out).ease(d3.easeCubicIn).attr('d', row.geo.off).style('stroke-width', OFF_W);
          }
          row.bar.transition().duration(T.out).ease(d3.easeCubicIn).style('opacity', 0)
            .on('end', function () { d3.select(this).style('visibility', 'hidden'); });
        } else {
          row.bar.style('opacity', 0).style('visibility', 'hidden');
          row.seg.attr('d', row.geo.off).style('stroke-width', OFF_W);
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
      layer(Hi.times, step === 3, anim, hiDelay + Math.round(T.grow * 1.45) - 100);
      layer(S.legend, cOn, anim, tIn);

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
