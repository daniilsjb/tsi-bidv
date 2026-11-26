/* rules.js - scene 8, "Four rules" (4 steps).
 *
 * A decision card that builds one rule per keypress; earlier rules stay. Each rule carries a small
 * thumbnail of evidence the room has already seen (repetition of earlier forms):
 *   1 Follow readers          two 100% bars of book spending, 2027 and 2033, central path (2033 hatched)
 *   2 Publish the wait        the slider track (2-20 people per license) with the peer band 9-12
 *   3 Change the license      two lanes: a queue behind a two-year license vs an open door
 *   4 Bank the early surplus  annual need (hatched, neutral) vs money each year (ink step line), 2031 marked
 * Reading order is a Z (1 2 / 3 4); the Theo queue with the ringed reader ("no. 2,700") sits at the bottom
 * right where the Z ends. It does not shorten: from rule 2 its caption gives the longest wait a published rule
 * makes known in advance (peer range x loan length), and from rule 3 the way out ("or no queue, with unlimited
 * access").
 * No magenta anywhere in this scene, and no orange while an earlier section is on stage: rule content is
 * hidden (CSS, instantly) whenever this section does not carry data-current, and fades in when it does.
 * Layout is HTML (CSS grid) inside .viz; thumbnails are SVG sized to their boxes after layout, and a box
 * too small for its thumbnail stays empty (the title remains). Unrevealed rules show only their
 * number, so the room sees four are coming. "Show the data" sits at the right of the header row.
 * Phone layout (cards over the lower graphic): on short screens the queue thumbnail is left out (rule 3 still
 * shows the ringed reader).
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const FORMATS = ['Print', 'E-book', 'E-audiobook'];
  const int = d3.format(',');
  const usdM = (v) => '$' + d3.format('.2f')(v / 1e6) + 'M';
  const bindTip = (sel, html) => window.Story.bindTip(sel, html);
  let uid = 0;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function tipRows(title, rows, foot) {
    return `<div class="tt-title">${esc(title)}</div>` +
      rows.map(([k, v]) => `<div class="tt-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('') +
      (foot ? `<div class="rules-tt-foot">${esc(foot)}</div>` : '');
  }
  function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  /** A pixel-sized SVG filling a thumbnail box. */
  function thumbSvg(box) {
    const w = Math.max(10, Math.floor(box.clientWidth));
    const h = Math.max(10, Math.floor(box.clientHeight));
    const svg = d3.select(box).append('svg').attr('width', w).attr('height', h).attr('viewBox', `0 0 ${w} ${h}`)
      .attr('focusable', 'false');
    svg.append('defs');
    return { svg, w, h };
  }
  /** A box too small for its thumbnail stays empty (the table and the card carry the values). */
  function skip(box, svg) {
    svg.remove();
    box.classList.add('is-empty');
    return false;
  }
  /** Diagonal hatching (projection), with local ids so thumbnails never share pattern ids with other scenes.
   *  Same construction as L.hatch: a tint of the color plus a full-color stripe drawn wholly inside the tile. */
  function hatch(svg, color, opts = {}) {
    const id = 'rules-hatch-' + (++uid);
    const P = opts.gap || L.HATCH.period;
    const S = opts.stroke || L.HATCH.stripe;
    const p = svg.select('defs').append('pattern').attr('id', id).attr('patternUnits', 'userSpaceOnUse')
      .attr('width', P).attr('height', P).attr('patternTransform', 'rotate(45)');
    p.append('rect').attr('width', P).attr('height', P).attr('fill', color).attr('opacity', opts.base == null ? L.HATCH.tint : opts.base);
    p.append('rect').attr('x', 0).attr('y', 0).attr('width', S).attr('height', P).attr('fill', color);
    return `url(#${id})`;
  }
  /** Rule 4's first year short of money, and the budget year (the first year of the levy). */
  const central = (D) => D.scenarios.annual.filter((d) => d.scenario === 'Central');
  const budgetYear = (D) => d3.min(central(D), (d) => d.year);
  const endYear = (D) => d3.max(central(D), (d) => d.year);
  const usd0 = (v) => '$' + d3.format(',.0f')(v);
  /** Rule 3's break-even: the licenses Theo's audiobook queue needs at the reference rule (10 holds per license).
   *  A year of unlimited access that costs less is cheaper and leaves no queue. */
  function breakEven(D) {
    const base = (D.policy && D.policy.queue && D.policy.queue.base_target) || 10;
    return Math.ceil(D.theo.holds['E-audiobook'] / base) * D.theo.price['E-audiobook'];
  }
  /** The wait a published queue rule makes known in advance: people per license x loan length. */
  function waitWeeks(D) {
    const lo = d3.min(D.peers, (p) => p.low), hi = d3.max(D.peers, (p) => p.high);
    const wk = D.theo.loan_days / 7;
    return [Math.round(lo * wk), Math.round(hi * wk)];
  }

  /* ======================= thumbnails ======================= */

  /** Center labels over their parts, pushed apart just enough to keep a gap; null when a label would leave
   *  its part (then the next, smaller label style is tried). */
  function placeLabels(parts, widths, maxX, gap) {
    const c = parts.map((p) => (p.x0 + p.x1) / 2);
    const n = c.length;
    for (let it = 0; it < 40; it++) {
      for (let j = 1; j < n; j++) {
        const ov = c[j - 1] + widths[j - 1] / 2 + gap - (c[j] - widths[j] / 2);
        if (ov > 0) { c[j - 1] -= ov / 2; c[j] += ov / 2; }
      }
      c[0] = Math.max(c[0], widths[0] / 2);
      c[n - 1] = Math.min(c[n - 1], maxX - widths[n - 1] / 2);
    }
    for (let j = 0; j < n; j++) {
      if (c[j] < parts[j].x0 - 8 || c[j] > parts[j].x1 + 8) return null; // still closest to its own part
      if (j && c[j - 1] + widths[j - 1] / 2 + gap - 0.5 > c[j] - widths[j] / 2) return null;
    }
    return c;
  }

  /* Rule 1: two 100% bars of book spending, 2027 (the split you adopt, solid) and 2033 (where the
     central path leads, hatched as a projection). Labels above 2027 and below 2033, in the richest style
     that fits both bars: icon + share; icon + number ("%" on the last part only); number with a key line
     that names the order. Identity is never by color alone. */
  function drawSplit(ctx, box, F) {
    const { svg, w, h } = thumbSvg(box);
    const D = ctx.data;
    const rows = [budgetYear(D), endYear(D)].map((year) => {
      const s = D.scenarios.shares.find((d) => d.scenario === 'Central' && d.year === year);
      const raw = { Print: s.Print, 'E-book': s['E-book'], 'E-audiobook': s['E-audiobook'] };
      return { year, raw, pct: L.largestRemainder(raw, 100) };
    });
    const yw = L.measure(svg, String(endYear(D)), 'label-strong') + 12;
    const bw = w - yw;
    const iconS = Math.round(F.lg * 0.8);
    // Parts of each bar, 2px surface gap between them.
    rows.forEach((r) => {
      const sum = d3.sum(FORMATS, (f) => r.raw[f]);
      let x = yw;
      r.parts = FORMATS.map((f, j) => {
        const sw = (r.raw[f] / sum) * bw;
        const p = { f, x0: x + (j > 0 ? 1 : 0), x1: x + sw - (j < FORMATS.length - 1 ? 1 : 0) };
        x += sw;
        return p;
      });
    });
    const txtOf = (mode, r, f, j) => (mode === 'icon' || j === FORMATS.length - 1 ? r.pct[f] + '%' : String(r.pct[f]));
    const labW = (mode, r, f, j) => L.measure(svg, txtOf(mode, r, f, j), 'rules-num') + (mode === 'num' ? 0 : iconS + 3);
    let mode = null;
    for (const m of ['icon', 'iconnum', 'num']) {
      const cs = rows.map((r) => placeLabels(r.parts, FORMATS.map((f, j) => labW(m, r, f, j)), w, 4));
      if (cs.every(Boolean)) { mode = m; rows.forEach((r, i) => { r.cx = cs[i]; }); break; }
    }
    // Key line (no icons on the parts): name the order once, wrapped to the box.
    let keyLines = 0;
    let key = null;
    if (mode === 'num' || !mode) {
      key = svg.append('text').attr('class', 'muted rules-sm').attr('x', 0).attr('y', F.f * 0.9)
        .text('% of book spending: print, e-book, e-audiobook');
      L.wrap(key, w, 1.15);
      keyLines = key.selectAll('tspan').size();
    }
    const keyH = keyLines ? keyLines * F.f * 1.05 + 4 : 0;
    let lab = F.lg * 1.15;
    let barH = Math.round(Math.max(12, Math.min(28, h * 0.2)));
    let gapB = Math.max(8, Math.min(h * 0.12, 22));
    if (keyH + 2 * lab + 2 * barH + gapB > h) { lab = F.lg * 1.05; barH = 9; gapB = 5; }
    const total = keyH + lab + barH + gapB + barH + lab;
    box.dataset.mode = mode || 'none'; // for layout probes
    if (!mode || total > h) return skip(box, svg);
    const y0 = keyH + Math.max(0, (h - total) / 2);

    rows.forEach((r, i) => {
      const barY = i === 0 ? y0 + lab : y0 + lab + barH + gapB;
      svg.append('text').attr('class', 'label-strong').attr('x', 0).attr('y', barY + barH / 2).attr('dy', '0.36em').text(r.year);
      r.parts.forEach((p, j) => {
        const f = p.f;
        const color = ctx.color(f);
        const g = svg.append('g').attr('class', 'rules-mark').datum({ f, r });
        if (i === 0) {
          g.append('rect').attr('x', p.x0).attr('y', barY).attr('width', Math.max(0, p.x1 - p.x0)).attr('height', barH).attr('rx', 3)
            .attr('fill', color);
        } else {
          // Hatched projection with a thin outline in its own color, inset so the 2px gaps stay.
          g.append('rect').attr('x', p.x0 + 0.5).attr('y', barY + 0.5).attr('width', Math.max(0, p.x1 - p.x0 - 1))
            .attr('height', Math.max(0, barH - 1)).attr('rx', 2.5)
            .attr('fill', hatch(svg, color)).attr('stroke', color).attr('stroke-width', 1);
        }
        g.append('rect').attr('x', p.x0).attr('y', barY - 4).attr('width', Math.max(0, p.x1 - p.x0)).attr('height', barH + 8).attr('fill', 'transparent');
        bindTip(g, (d) => tipRows(`${d.f}, ${d.r.year}`, [['Share of book spending', d.r.pct[d.f] + '%']],
          'Central path at 2023 cost per checkout; illustrative.'));
        const txt = txtOf(mode, r, f, j);
        const lw = labW(mode, r, f, j);
        const ty = i === 0 ? barY - 7 : barY + barH + F.lg * 0.92;
        const lx = r.cx[j] - lw / 2;
        if (mode !== 'num') {
          L.icon(svg, L.ICON_OF[f], { x: lx, y: ty - iconS * 0.86, size: iconS, stroke: 'var(--ink-2)' });
          svg.append('text').attr('class', 'rules-num').attr('x', lx + iconS + 3).attr('y', ty).text(txt);
        } else {
          svg.append('text').attr('class', 'rules-num').attr('x', r.cx[j]).attr('y', ty).attr('text-anchor', 'middle').text(txt);
        }
      });
    });
    return true;
  }

  /* Rule 2: the slider track from the levers scene, with the peer band (9-12 people per license). */
  function drawQueueRule(ctx, box, F) {
    const { svg, w, h } = thumbSvg(box);
    const peers = ctx.data.peers;
    const lo = d3.min(peers, (p) => p.low), hi = d3.max(peers, (p) => p.high);
    const pad = L.measure(svg, '20', 'rules-sm') / 2 + 4;
    const x = d3.scaleLinear().domain([2, 20]).range([pad, w - pad]);
    const topLab = F.lg * 1.25;
    let bandH = Math.round(Math.max(18, Math.min(40, h * 0.3)));
    // The caption line goes first when space is short, then the band thins.
    let caption = topLab + bandH + F.f * 3.0 <= h;
    if (!caption) bandH = Math.round(Math.max(14, Math.min(bandH, h - topLab - F.f * 1.7)));
    const block = topLab + bandH + F.f * (caption ? 3.0 : 1.6);
    if (block > h + 1) return skip(box, svg);
    const top = Math.max(0, (h - block) / 2);
    const trackY = top + topLab + bandH / 2;
    const bandG = svg.append('g').attr('class', 'rules-mark').datum(peers);
    bandG.append('rect').attr('x', x(lo) - 6).attr('y', trackY - bandH / 2).attr('width', x(hi) - x(lo) + 12).attr('height', bandH)
      .attr('rx', 6).attr('fill', ctx.color('--ink-2')).attr('fill-opacity', 0.14);
    svg.append('line').attr('class', 'rules-track').attr('x1', x(2)).attr('x2', x(20)).attr('y1', trackY).attr('y2', trackY);
    svg.append('line').attr('class', 'rules-track-on').attr('x1', x(lo)).attr('x2', x(hi)).attr('y1', trackY).attr('y2', trackY);
    bindTip(bandG, (ps) => tipRows('Peer rules: people waiting per license', ps.map((p) => [
      p.library.replace(' Public Library', '').replace(' County Library', ' County'),
      (p.low === p.high ? p.low : `${p.low}-${p.high}`) + ' (' + p.scope + ')',
    ]), 'SPL publishes no holds-per-license rule.'));
    // band label above, scale ends and the band edges below
    const lab = svg.append('text').attr('x', (x(lo) + x(hi)) / 2).attr('y', trackY - bandH / 2 - 8).attr('text-anchor', 'middle');
    lab.append('tspan').attr('class', 'label-lg').text(`${lo} to ${hi}`);
    if (w > 200) lab.append('tspan').attr('class', 'muted').attr('dx', '0.4em').text('peer range');
    const by = trackY + bandH / 2 + F.f * 1.2;
    [[2, 'start'], [20, 'end']].forEach(([v, a]) => svg.append('text').attr('class', 'muted rules-sm').attr('x', x(v) + (a === 'start' ? -pad + 2 : pad - 2))
      .attr('y', by).attr('text-anchor', a).text(v));
    // The band edges, when there is room between them (the label above already says "9 to 12").
    const edgeW = (v) => L.measure(svg, String(v), 'rules-num');
    if (x(hi) - x(lo) >= (edgeW(lo) + edgeW(hi)) / 2 + 6) {
      [lo, hi].forEach((v) => svg.append('text').attr('class', 'rules-num').attr('x', x(v)).attr('y', by).attr('text-anchor', 'middle').text(v));
    }
    if (caption) {
      svg.append('text').attr('class', 'muted rules-sm').attr('x', w / 2).attr('y', by + F.f * 1.35).attr('text-anchor', 'middle')
        .text(w > 200 ? 'people waiting per license' : 'per license');
    }
    return true;
  }

  /* Rule 3: two lanes, as in the levers scene: a queue behind a two-year license, and an open door. */
  function drawLicense(ctx, box, F) {
    const { svg, w, h } = thumbSvg(box);
    const D = ctx.data;
    const reader = 'no. ' + int(D.theo.holds['E-audiobook']);
    const lanes = [
      { title: D.theo.title, note: `${int(D.theo.holds['E-audiobook'])} waiting`, icon: 'ticket', queue: true },
      { title: D.licenses.heated_rivalry ? 'Heated Rivalry' : 'Unlimited access', note: '0 waiting', icon: 'door', queue: false },
    ];
    const laneH = h / 2;
    const fsm = parseFloat(getComputedStyle(svg.append('text').attr('class', 'rules-sm').text('0').node()).fontSize) || F.f * 0.9;
    svg.selectAll('text').remove();
    // Each lane: a title line, then the icon row. On short boxes the icon shrinks, then the titles go.
    const titleH = fsm * 1.1 + 4;
    let iconS = Math.round(Math.max(16, Math.min(F.lg * 1.05, h * 0.2)));
    let titles = true;
    if (laneH - titleH < iconS) {
      iconS = Math.floor(laneH - titleH);
      if (iconS < 12) { titles = false; iconS = Math.floor(Math.min(16, laneH - 4)); }
    }
    if (iconS < 10) return skip(box, svg);
    const youW = L.measure(svg, reader, 'label-strong rules-sm') + 10;
    lanes.forEach((ln, i) => {
      const top = laneH * i;
      const cy = titles ? top + titleH + (laneH - titleH) / 2 : top + laneH / 2;
      if (titles) {
        const t = svg.append('text').attr('class', 'rules-sm').attr('x', 0).attr('y', top + fsm * 0.95);
        t.append('tspan').attr('class', 'rules-strong').attr('font-style', 'italic').text(ln.title);
        t.append('tspan').attr('class', 'muted').text('  ' + ln.note);
        if (t.node().getComputedTextLength() > w) { t.select('.muted').remove(); }
      }
      const g = svg.append('g').attr('class', 'rules-mark').datum(ln);
      L.icon(g, ln.icon, { x: 0, y: cy - iconS / 2, size: iconS, stroke: 'var(--ink)' });
      g.append('rect').attr('x', -4).attr('y', cy - iconS / 2 - 4).attr('width', iconS + 8).attr('height', iconS + 8).attr('fill', 'transparent');
      bindTip(g, (d) => d.queue
        ? tipRows(`${d.title}: two-year licenses`, [['People waiting', d.note.replace(' waiting', '')]], 'One reader at a time per license.')
        : tipRows(`${d.title}: unlimited access`, [['People waiting', '0'], [`Loans, ${D.licenses.heated_rivalry.period}`, int(D.licenses.heated_rivalry.checkouts)]],
          D.licenses.heated_rivalry.model + '.'));
      const x0 = iconS + 12;
      if (ln.queue) {
        const s = Math.max(7, Math.min(14, iconS * 0.62));
        const n = Math.max(3, Math.floor((w - x0 - youW - 6) / s));
        const dots = d3.range(n);
        svg.append('g').selectAll('circle').data(dots).join('circle')
          .attr('cx', (d) => x0 + d * s + s / 2).attr('cy', cy).attr('r', s * 0.34)
          .attr('fill', ctx.color('E-audiobook'));
        const lx = x0 + (n - 1) * s + s / 2;
        svg.append('circle').attr('class', 'rules-you-ring').attr('cx', lx).attr('cy', cy).attr('r', s * 0.34 + 4);
        svg.append('text').attr('class', 'label-strong rules-sm').attr('x', lx + s * 0.34 + 8).attr('y', cy).attr('dy', '0.35em').text(reader);
      } else {
        svg.append('line').attr('class', 'rules-lane').attr('x1', x0).attr('x2', w - 2).attr('y1', cy).attr('y2', cy);
        if (w > 200) {
          svg.append('text').attr('class', 'muted rules-sm').attr('x', w - 2).attr('y', cy - 6).attr('text-anchor', 'end').text('no queue');
        }
      }
    });
    return true;
  }

  /* Rule 4: annual need (hatched, neutral) against money available that year (ink step line), central path.
     Short boxes drop the bracket row first, then the legend; no height can go negative. */
  function drawBank(ctx, box, F) {
    const { svg, w, h } = thumbSvg(box);
    const rows = central(ctx.data);
    const firstShort = (rows.find((d) => d.gap < 0) || {}).year;
    const axisH = F.f * 1.5;
    const minCol = 24;
    let legendH = F.f * 1.5;
    let bracketH = F.f * 1.6;
    if (h < legendH + bracketH + axisH + minCol + 4) bracketH = 0;
    if (h < legendH + axisH + 16 + 4) legendH = 0;
    if (h < axisH + 18) return skip(box, svg);
    const x = d3.scaleBand().domain(rows.map((d) => d.year)).range([0, w]).paddingInner(0.32).paddingOuter(0.16);
    const maxV = d3.max(rows, (d) => Math.max(d.need, d.available));
    const plotTop = legendH + bracketH + 4;
    const y = d3.scaleLinear().domain([0, maxV * 1.04]).range([h - axisH, Math.min(plotTop, h - axisH - 1)]);
    const bwid = Math.min(x.bandwidth(), 26);
    const off = (x.bandwidth() - bwid) / 2;
    const hatchCov = hatch(svg, ctx.color('--muted'), { base: 0.18, stroke: 1.6, gap: 5 });
    const hatchShort = hatch(svg, ctx.color('--ink-2'), { base: 0.35, stroke: 2.2, gap: 5 });

    // legend: the longest wording that fits the box
    if (legendH) {
      const sw = F.f * 0.8, ln = F.f * 1.1;
      const fit = [['digital need', 'money that year'], ['digital need', 'money'], ['need', 'money']]
        .find(([a, b]) => sw + 5 + L.measure(svg, a, 'rules-sm') + 12 + ln + 5 + L.measure(svg, b, 'rules-sm') <= w) || ['need', 'money'];
      const lg = svg.append('g').attr('transform', `translate(0,${F.f * 0.95})`);
      lg.append('rect').attr('x', 0).attr('y', -F.f * 0.72).attr('width', sw).attr('height', sw).attr('rx', 2).attr('fill', hatchShort);
      const t1 = lg.append('text').attr('class', 'rules-sm').attr('x', sw + 5).attr('y', 0).text(fit[0]);
      const l2x = sw + 5 + t1.node().getComputedTextLength() + 12;
      lg.append('line').attr('class', 'rules-money').attr('x1', l2x).attr('x2', l2x + ln).attr('y1', -F.f * 0.32).attr('y2', -F.f * 0.32);
      lg.append('text').attr('class', 'rules-sm').attr('x', l2x + ln + 5).attr('y', 0).text(fit[1]);
    }

    // columns
    const top = y.range()[1];
    rows.forEach((d) => {
      const g = svg.append('g').attr('class', 'rules-mark').datum(d);
      const short = d.gap < 0;
      g.append('path').attr('fill', short ? hatchShort : hatchCov)
        .attr('d', colPath(x(d.year) + off, y(d.need), bwid, Math.max(0, y(0) - y(d.need)), 3));
      g.append('rect').attr('x', x(d.year) - x.step() * x.paddingInner() / 2).attr('y', top).attr('width', x.step())
        .attr('height', Math.max(0, y(0) - top)).attr('fill', 'transparent');
      bindTip(g, (r) => tipRows(String(r.year), [
        ['Digital need (vs 2025)', usdM(r.need)],
        ['Money that year', usdM(r.available)],
        [r.gap >= 0 ? 'Surplus' : 'Short', usdM(Math.abs(r.gap))],
      ], 'Central path, 2023 costs; illustrative.'));
    });
    // money available: an ink step line across each year's slot
    const pts = [];
    rows.forEach((d) => {
      const x0 = x(d.year) - (x.step() * x.paddingInner()) / 2;
      pts.push([x0, y(d.available)], [x0 + x.step(), y(d.available)]);
    });
    svg.append('path').attr('class', 'rules-money').attr('d', d3.line()(pts));
    // baseline + year labels (the first short year strong)
    svg.append('line').attr('class', 'rules-base').attr('x1', 0).attr('x2', w).attr('y1', y(0) + 0.5).attr('y2', y(0) + 0.5);
    // Year labels: every year when they fit, else the first short year (strong), then the first and the last
    // where they do not collide with a label already placed. Each stays inside the box.
    const yearW = L.measure(svg, '2027', 'rules-sm');
    const every = yearW + 6 > x.step();
    const yx = (yr) => Math.max(yearW / 2, Math.min(w - yearW / 2, x(yr) + x.bandwidth() / 2));
    const order = every ? [firstShort, rows[0].year, rows[rows.length - 1].year].filter((v) => v != null) : rows.map((d) => d.year);
    const placed = [];
    order.forEach((yr) => {
      const cx = yx(yr);
      if (placed.some((p) => Math.abs(p - cx) < yearW + 4)) return;
      placed.push(cx);
      svg.append('text').attr('class', yr === firstShort ? 'rules-sm rules-strong' : 'rules-sm muted')
        .attr('x', cx).attr('y', y(0) + F.f * 1.25).attr('text-anchor', 'middle').text(yr);
    });
    // brackets: covered (bank it) | short
    if (bracketH) {
      const cov = rows.filter((d) => d.gap >= 0), sh = rows.filter((d) => d.gap < 0);
      const by = legendH + bracketH * 0.55;
      [[cov, w > 240 ? 'covered: bank it' : 'bank', false], [sh, w > 240 ? 'short from ' + firstShort : 'short', true]].forEach(([set, label, strong]) => {
        if (!set.length) return;
        const xa = x(set[0].year) + 1, xb = x(set[set.length - 1].year) + x.bandwidth() - 1;
        svg.append('path').attr('class', 'rules-bracket').attr('d', `M${xa},${by + 6}V${by + 2}H${xb}V${by + 6}`);
        svg.append('text').attr('class', strong ? 'rules-sm rules-strong' : 'rules-sm muted').attr('x', (xa + xb) / 2).attr('y', by - 3)
          .attr('text-anchor', 'middle').text(label);
      });
    }
    return true;
  }
  function colPath(x, y, w, h, r) {
    h = Math.max(0, h);
    r = Math.max(0, Math.min(r, w / 2, h));
    return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
  }

  /* The Theo queue: 270 dots (1 dot = 10 people waiting), the reader ringed at the end. It does not shorten. */
  function drawYou(ctx, box, F) {
    const { svg, w, h } = thumbSvg(box);
    const D = ctx.data;
    const n = Math.round(D.theo.holds['E-audiobook'] / 10);
    const cols = 30, rowsN = Math.ceil(n / cols);
    const reader = 'no. ' + int(D.theo.holds['E-audiobook']);
    const youW = L.measure(svg, reader, 'label-strong rules-sm') + 12;
    // The ring and the label on the last row reach a little below it: keep them inside the box.
    const below = Math.max(4, parseFloat(getComputedStyle(svg.append('text').attr('class', 'label-strong rules-sm').text('0').node()).fontSize) * 0.62);
    svg.selectAll('text').remove();
    const s = Math.max(2, Math.min((w - youW) / cols, (h - below) / rowsN, 9));
    const gw = cols * s;
    const x0 = Math.max(0, w - youW - gw);
    const y0 = Math.max(0, (h - below - rowsN * s) / 2);
    const pts = L.queue({ count: n, perRow: cols, x0, y0, step: s });
    svg.append('g').selectAll('circle').data(pts).join('circle')
      .attr('cx', (d) => d.cx).attr('cy', (d) => d.cy).attr('r', s * 0.36)
      .attr('fill', ctx.color('E-audiobook'))
      .attr('fill-opacity', (d) => (d.i === n - 1 ? 1 : document.documentElement.dataset.theme === 'dark' ? 0.55 : 0.42));
    const last = pts[n - 1];
    svg.append('circle').attr('class', 'rules-you-ring').attr('cx', last.cx).attr('cy', last.cy).attr('r', s * 0.36 + 3.5);
    svg.append('text').attr('class', 'label-strong rules-sm').attr('x', last.cx + s * 0.36 + 8).attr('y', last.cy).attr('dy', '0.35em').text(reader);
    return true;
  }

  /** Make sure the graphic's "Show the data" button exists before layout (render fills in its table). */
  function ensureDataBtn(ctx) {
    let btn = ctx.graphic.querySelector(':scope > .data-btn');
    if (!btn) {
      ctx.table({ title: 'Four rules', columns: [], rows: [] });
      btn = ctx.graphic.querySelector(':scope > .data-btn');
    }
    return btn;
  }

  /* ======================= scene ======================= */
  window.Story.scene('rules', {
    init(ctx) {
      const st = ctx.state;
      const D = ctx.data;
      const W = ctx.width, H = ctx.height;
      const ts = window.Story.typeScale();     // larger type narrows sooner
      st.narrow = W / ts < 600 || H / ts < 520; // tight tiles: no notes, smaller type
      st.phone = window.Story.isNarrow();       // one-column layout: cards cover the lower graphic
      // Too short for the queue thumbnail. Two columns need more room (683x512, 150% of 1024x768, is compact);
      // the phone layout keeps it down to 430px (a 390x844 phone's graphic is about 473px tall).
      st.compact = H / ts < (st.phone ? 430 : 480);
      const year = budgetYear(D);
      const [wLo, wHi] = waitWeeks(D);
      st.wait = [wLo, wHi];

      // "Show the data" sits at the right of the header row, out of the footer band.
      const btn = ensureDataBtn(ctx);
      ctx.graphic.style.setProperty('--rules-btn-w', (btn ? Math.ceil(btn.offsetWidth) : 120) + 'px');

      // Font sizes (px) as the chart classes resolve them, for SVG layout.
      const probe = d3.select(ctx.viz).append('svg').style('position', 'absolute').style('width', '0').style('height', '0');
      const px = (cls) => {
        const t = probe.append('text').attr('class', cls).text('0');
        const v = parseFloat(getComputedStyle(t.node()).fontSize) || 14;
        t.remove();
        return v;
      };
      const F = (st.F = { f: px(''), lg: px('label-lg') });
      probe.remove();

      const cls = ['rules-board'];
      if (st.narrow) cls.push('is-narrow');
      if (st.phone) cls.push('is-phone');
      if (st.compact) cls.push('is-compact');
      const board = (st.board = el('div', cls.join(' '), ctx.viz));
      board.style.setProperty('--rules-dur', '0ms');
      const head = el('div', 'rules-head', board);
      const title = el('span', 'rules-title', head, 'Four rules');
      el('span', 'rules-sub', head, `for the ${year} budget`);

      const grid = el('ol', 'rules-grid', board);
      const notes = (() => {
        const rows = central(D);
        const firstShort = (rows.find((d) => d.gap < 0) || {}).year;
        const lastCovered = rows.filter((d) => d.gap >= 0 && d.year < firstShort).map((d) => d.year).pop();
        return [
          'Re-split every year. Picture books stay at their 2025 level.',
          `A hit’s longest wait, about ${wLo}-${wHi} weeks, is known in advance.`,
          `Past the target, price unlimited access first: for ${D.theo.title}, it pays below ${usd0(breakEven(D))}.`,
          `Covered through ${lastCovered}, short from ${firstShort}. At 2026’s pace, reset the target in ${year + 1}.`,
        ];
      })();
      st.tiles = ctx.steps.map((stepEl, i) => {
        const li = el('li', 'rule', grid);
        const top = el('div', 'rule-top', li);
        el('span', 'rule-badge', top, String(i + 1));
        const h2 = stepEl.querySelector('h2');
        el('span', 'rule-title rule-content', top, h2 ? h2.textContent.trim() : 'Rule ' + (i + 1));
        const thumb = el('div', 'rule-thumb rule-content', li);
        const note = el('p', 'rule-note rule-content', li);
        el('span', 'rule-note-text', note, notes[i]);
        return { li, thumb };
      });

      if (!st.compact) {
        const foot = el('div', 'rules-foot', board);
        const you = el('div', 'rules-you', foot);
        const cap = el('p', 'rules-you-cap', you);
        // The ring below is labeled "no. 2,700", so the caption names the queue, not the reader again.
        const capHead = el('strong', null, cap);
        el('em', null, capHead, D.theo.title);
        capHead.appendChild(document.createTextNode(' queue'));
        // The wait appears with rule 2 (render toggles .is-on): the published rule is what makes it known.
        // Rule 3 adds the way out: past the target, unlimited access can end the queue.
        st.youWait = el('span', 'rules-you-wait', cap);
        st.youWait.appendChild(document.createTextNode('Longest wait about '));
        el('span', 'nowrap', st.youWait, `${wLo}-${wHi} weeks`);
        st.youWait.appendChild(document.createTextNode(', known in advance'));
        st.youNone = el('span', 'rules-you-wait rules-you-none', cap);
        st.youNone.appendChild(document.createTextNode('or no queue, with unlimited access'));
        st.youBox = el('div', 'rules-you-dots', you);
      }

      // The subtitle goes when the header would take two lines (phones).
      const subEl = head.querySelector('.rules-sub');
      if (subEl && subEl.offsetTop > title.offsetTop + title.offsetHeight / 2) head.classList.add('no-sub');

      // Thumbnails are drawn into their laid-out boxes.
      const draw = [drawSplit, drawQueueRule, drawLicense, drawBank];
      st.drawn = st.tiles.map((t, i) => draw[i](ctx, t.thumb, F));
      st.you = st.youBox ? drawYou(ctx, st.youBox, F) : false;

      // Button: vertically centered on the title line.
      const gr = ctx.graphic.getBoundingClientRect(), tr = title.getBoundingClientRect();
      const bh = btn ? btn.offsetHeight || 28 : 28;
      ctx.graphic.style.setProperty('--rules-btn-top', Math.round((tr.top + tr.bottom) / 2 - gr.top - bh / 2) + 'px');

      // Entering the section fades the rule content in (CSS hides it, instantly, while another section is current).
      if (!ctx.keep.sectionHook) {
        ctx.keep.sectionHook = true;
        window.Story.on('section', ({ el: sec }) => {
          if (sec === ctx.el && ctx.state.board) ctx.state.board.style.setProperty('--rules-dur', ctx.dur(520) + 'ms');
        });
      }
    },

    render(ctx, step, prev) {
      const st = ctx.state, D = ctx.data;
      const instant = prev === -1 || ctx.reduced;
      st.board.style.setProperty('--rules-dur', instant ? '0ms' : ctx.dur(520) + 'ms');
      st.tiles.forEach((t, i) => t.li.classList.toggle('is-on', i <= step));
      if (st.youWait) st.youWait.classList.toggle('is-on', step >= 1);
      if (st.youNone) st.youNone.classList.toggle('is-on', step >= 2);

      const year = budgetYear(D);
      const shares = D.scenarios.shares.filter((d) => d.scenario === 'Central');
      const split = (y) => {
        const s = shares.find((d) => d.year === y);
        return L.largestRemainder({ Print: s.Print, 'E-book': s['E-book'], 'E-audiobook': s['E-audiobook'] }, 100);
      };
      const end = endYear(D);
      const a = split(year), b = split(end);
      const peers = D.peers;
      const lo = d3.min(peers, (p) => p.low), hi = d3.max(peers, (p) => p.high);
      const annual = central(D);
      const firstShort = (annual.find((d) => d.gap < 0) || {}).year;
      const levyDigital = (D.levy.added.find((d) => /e-books/i.test(d.item)) || { usd: 0 }).usd;
      const reader = int(D.theo.holds['E-audiobook']);
      const queue = st.you
        ? (step >= 2
          ? ` At the bottom right, number ${reader}’s longest wait: about ${st.wait[0]}-${st.wait[1]} weeks, known in advance, or no queue with unlimited access.`
          : step >= 1
            ? ` At the bottom right, number ${reader}’s longest wait: about ${st.wait[0]}-${st.wait[1]} weeks, known in advance.`
            : ` At the bottom right, number ${reader} is still in the queue.`)
        : '';
      const descs = [
        `Decision card for the ${year} budget, rule 1 of 4: Follow readers. Two 100% bars of book spending on the central path: ` +
          `${year} print ${a.Print}%, e-book ${a['E-book']}%, e-audiobook ${a['E-audiobook']}%; ${end} print ${b.Print}%, ` +
          `e-book ${b['E-book']}%, e-audiobook ${b['E-audiobook']}%.` + queue,
        `Rule 2 added: Publish the wait. A slider track from 2 to 20 people waiting per license with the peer range, ` +
          `${lo} to ${hi}, marked: a hit’s longest wait of about ${st.wait[0]}-${st.wait[1]} weeks, known in advance. Rule 1 stays on the card.` + queue,
        `Rule 3 added: Change the license, not the count. Two lanes: ${D.theo.title} with ${reader} ` +
          `waiting behind two-year licenses, number ${reader} at the end, and Heated Rivalry with no queue under unlimited access. ` +
          `For ${D.theo.title}, a year of unlimited access pays below ${usd0(breakEven(D))}.` + queue,
        `Rule 4 added: Bank the early surplus. Annual columns on the central path: money covers need every year until ` +
          `${firstShort - 1}, and need is larger from ${firstShort}. At 2026’s pace, the target is reset in the ${year + 1} budget.` + queue,
      ];
      ctx.describe(descs[step] || descs[0]);

      if (step === 0) {
        ctx.table({
          title: 'Rule 1: share of book spending, central path',
          caption: 'Modeled shares of book spending at 2023 cost per checkout, rounded to whole numbers that add up to 100; illustrative.',
          columns: [
            { key: 'year', label: 'Year' },
            ...FORMATS.map((f) => ({ key: f, label: f, format: (v) => v + '%' })),
          ],
          rows: shares.filter((d) => d.year >= year).map((d) => ({ year: d.year, ...split(d.year) })),
          csv: 'data/scenarios_annual.csv',
        });
      } else if (step === 1) {
        ctx.table({
          title: 'Rule 2: published peer queue rules',
          caption: 'People waiting per license (holds per copy) that peer libraries say they aim for.',
          columns: [
            { key: 'library', label: 'Library' },
            { key: 'range', label: 'People per license' },
            { key: 'scope', label: 'Scope' },
            { key: 'note', label: 'Note' },
          ],
          rows: peers.map((p) => ({ ...p, range: p.low === p.high ? String(p.low) : `${p.low}-${p.high}` })),
          note: `SPL publishes no holds-per-license rule. At ${lo} to ${hi} people per license and ${D.theo.loan_days}-day loans, ` +
            `the last person in line waits about ${st.wait[0]}-${st.wait[1]} weeks.`,
        });
      } else if (step === 2) {
        const lic = D.licenses;
        ctx.table({
          title: 'Rule 3: the license decides who waits',
          columns: [
            { key: 't', label: 'Title' },
            { key: 'm', label: 'License' },
            { key: 'w', label: 'People waiting' },
            { key: 'c', label: 'Loans' },
          ],
          rows: [
            { t: `${D.theo.title} (e-audiobook)`, m: `${D.theo.license_months}-month license, one reader at a time`,
              w: `${reader} (${d3.timeFormat('%B %-d, %Y')(d3.timeParse('%Y-%m-%d')(D.theo.holds_date))})`, c: '' },
            { t: 'Heated Rivalry (e-audiobook)', m: lic.heated_rivalry.model, w: '0', c: `${int(lic.heated_rivalry.checkouts)} (${lic.heated_rivalry.period})` },
            { t: 'Braiding Sweetgrass (e-audiobook)', m: lic.braiding_sweetgrass.model, w: '0', c: `${int(lic.braiding_sweetgrass.checkouts)} (${lic.braiding_sweetgrass.period})` },
          ],
        });
      } else {
        ctx.table({
          title: 'Rule 4: need and money by year, central path',
          caption: `Extra digital need against 2025, and money available that year (the levy’s $${d3.format('.1f')(levyDigital / 1e6)}M for digital ` +
            "spread over seven years, plus that year’s print savings). Central path, 2023 costs; illustrative.",
          columns: [
            { key: 'year', label: 'Year' },
            { key: 'need', label: 'Digital need', format: usdM },
            { key: 'available', label: 'Money that year', format: usdM },
            { key: 'gap', label: 'Surplus (+) or short (-)', format: (v) => (v >= 0 ? '+' : '-') + usdM(Math.abs(v)) },
            { key: 'cumulative', label: 'Banked so far', format: (v) => (v >= 0 ? '' : '-') + usdM(Math.abs(v)) },
          ],
          rows: annual,
          csv: 'data/scenarios_annual.csv',
        });
      }
    },
  });
})();
