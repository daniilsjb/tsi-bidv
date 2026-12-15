/* rules.js - scene 8, "Four rules" (4 steps).
 *
 * One rule on stage per step, with the four rules as a numbered ledger on the left: the ledger is the structure,
 * the stage the content. The current rule is in ink with an oxblood numeral, past rules in the second ink, and the
 * rules still to come stay hidden until their step (CSS). Each stage reuses a form the room has already seen
 * (repetition of earlier forms), with one hero figure:
 *   1 Follow readers          two 100% bars of book spending, 2027 and 2033, central path (2033 hatched)   50%
 *   2 Publish the wait        the slider track (2-20 people per license) with the peer range 9-12            27-36 weeks
 *   3 Change the license      the Theo of Golden queue against Braiding Sweetgrass with no queue             $24,297
 *   4 Bank the early surplus  annual need (hatched) against money each year (ink step line), central path   $2.1M
 * No rust anywhere in this scene, and no ochre while an earlier section is on stage: the stage is hidden (CSS,
 * instantly) whenever this section does not carry data-current, and fades in when it does.
 * Layout is HTML (CSS grid) inside .viz; the charts are SVG sized to their boxes after layout, and a box too small
 * for its chart stays empty (the hero figure remains). Phone layout: the ledger is a row of numerals over the stage.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const FORMATS = ['Print', 'E-book', 'E-audiobook'];
  const int = d3.format(',');
  const usdM = (v) => '$' + d3.format('.2f')(v / 1e6) + 'M';
  const usdM1 = (v) => '$' + d3.format('.1f')(v / 1e6) + 'M';
  const usd0 = (v) => '$' + d3.format(',.0f')(v);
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
  /** A pixel-sized SVG filling a chart box. */
  function boxSvg(box) {
    const w = Math.max(10, Math.floor(box.clientWidth));
    const h = Math.max(10, Math.floor(box.clientHeight));
    const svg = d3.select(box).append('svg').attr('width', w).attr('height', h).attr('viewBox', `0 0 ${w} ${h}`)
      .attr('focusable', 'false');
    svg.append('defs');
    return { svg, w, h };
  }
  /** A box too small for its chart stays empty (the hero figure, the table, and the card carry the values). */
  function skip(box, svg) {
    svg.remove();
    box.classList.add('is-empty');
    return false;
  }
  /** Diagonal hatching (projection), with local ids so the charts never share pattern ids with other scenes.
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
  /** Shrink a chart's box and SVG to the height its content uses, so the hero figure sits right under it. */
  function fit(box, svg, used) {
    const hh = Math.ceil(used);
    svg.attr('height', hh).attr('viewBox', `0 0 ${svg.attr('width')} ${hh}`);
    box.style.flex = 'none';
    box.closest('.rs-panel').classList.add('is-fit');
    box.style.height = hh + 'px';
    return true;
  }
  /** The font size (px) a chart class resolves to, for SVG layout. */
  function fontPx(svg, cls) {
    const t = svg.append('text').attr('class', cls).text('0');
    const v = parseFloat(getComputedStyle(t.node()).fontSize) || 14;
    t.remove();
    return v;
  }

  const central = (D) => D.scenarios.annual.filter((d) => d.scenario === 'Central');
  const budgetYear = (D) => d3.min(central(D), (d) => d.year);
  const endYear = (D) => d3.max(central(D), (d) => d.year);
  const peerRange = (D) => [d3.min(D.peers, (p) => p.low), d3.max(D.peers, (p) => p.high)];
  /** Rule 1's shares of book spending in a year, central path, rounded to whole numbers that add up to 100. */
  function split(D, year) {
    const s = D.scenarios.shares.find((d) => d.scenario === 'Central' && d.year === year);
    return L.largestRemainder({ Print: s.Print, 'E-book': s['E-book'], 'E-audiobook': s['E-audiobook'] }, 100);
  }
  /** Rule 3's break-even: the licenses Theo's audiobook queue needs at the reference rule (10 holds per license).
   *  A year of unlimited access that costs less is cheaper and leaves no queue. */
  function breakEven(D) {
    const base = (D.policy && D.policy.queue && D.policy.queue.base_target) || 10;
    return Math.ceil(D.theo.holds['E-audiobook'] / base) * D.theo.price['E-audiobook'];
  }
  /** The wait a published queue rule makes known in advance: people per license x loan length. */
  function waitWeeks(D) {
    const [lo, hi] = peerRange(D);
    const wk = D.theo.loan_days / 7;
    return [Math.round(lo * wk), Math.round(hi * wk)];
  }
  /** Within the peer range, how far the target moves digital spending over the levy years. */
  function rangeSpend(D) {
    const [lo, hi] = peerRange(D);
    const ch = D.policy.queue.change;
    return Math.abs(ch[lo] - ch[hi]);
  }
  /** Rule 4: the years covered and short on the central path, what is banked by the last covered year, and the
   *  total shortfall of the short years. */
  function bank(D) {
    const rows = central(D);
    const short = rows.filter((d) => d.gap < 0);
    const covered = rows.filter((d) => d.gap >= 0 && d.year < short[0].year);
    return {
      rows, covered, short,
      banked: covered[covered.length - 1].cumulative,
      shortfall: -d3.sum(short, (d) => d.gap),
    };
  }

  /* ======================= charts ======================= */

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

  /* Rule 1: two 100% bars of book spending, 2027 (the split you adopt, solid) and 2033 (where the central path
     leads, hatched as a projection). Labels above 2027 and below 2033, in the richest style that fits both bars:
     icon + share; icon + number ("%" on the last part only); number with a key line that names the order.
     Identity is never by color alone. */
  function drawSplit(ctx, box, F) {
    const { svg, w, h } = boxSvg(box);
    const D = ctx.data;
    const rows = [budgetYear(D), endYear(D)].map((year) => {
      const s = D.scenarios.shares.find((d) => d.scenario === 'Central' && d.year === year);
      const raw = { Print: s.Print, 'E-book': s['E-book'], 'E-audiobook': s['E-audiobook'] };
      return { year, raw, pct: split(D, year) };
    });
    const yw = L.measure(svg, String(endYear(D)), 'label-strong') + 14;
    const bw = w - yw;
    const fNum = fontPx(svg, 'rules-num');
    const iconS = Math.round(fNum * 0.95);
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
    const labW = (mode, r, f, j) => L.measure(svg, txtOf(mode, r, f, j), 'rules-num') + (mode === 'num' ? 0 : iconS + 4);
    let mode = null;
    for (const m of ['icon', 'iconnum', 'num']) {
      const cs = rows.map((r) => placeLabels(r.parts, FORMATS.map((f, j) => labW(m, r, f, j)), w, 6));
      if (cs.every(Boolean)) { mode = m; rows.forEach((r, i) => { r.cx = cs[i]; }); break; }
    }
    // Key line (no icons on the parts): name the order once, wrapped to the box.
    let keyH = 0;
    if (mode === 'num' || !mode) {
      const key = svg.append('text').attr('class', 'muted').attr('x', 0).attr('y', F.f * 0.9)
        .text('% of book spending: print, e-book, e-audiobook');
      L.wrap(key, w, 1.15);
      keyH = key.selectAll('tspan').size() * F.f * 1.15 + 6;
    }
    const lab = fNum * 1.3;
    const barH = Math.round(Math.max(14, Math.min(F.lg * 2.2, h * 0.22)));
    const gapB = Math.round(Math.max(8, Math.min(F.lg * 1.1, h * 0.1)));
    const total = keyH + lab + barH + gapB + barH + lab;
    box.dataset.mode = mode || 'none'; // for layout probes
    if (!mode || total > h) return skip(box, svg);
    const y0 = keyH;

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
        const ty = i === 0 ? barY - fNum * 0.4 : barY + barH + fNum * 1.05;
        const lx = r.cx[j] - lw / 2;
        if (mode !== 'num') {
          L.icon(svg, L.ICON_OF[f], { x: lx, y: ty - iconS * 0.86, size: iconS, stroke: 'var(--ink-2)' });
          svg.append('text').attr('class', 'rules-num').attr('x', lx + iconS + 4).attr('y', ty).text(txt);
        } else {
          svg.append('text').attr('class', 'rules-num').attr('x', r.cx[j]).attr('y', ty).attr('text-anchor', 'middle').text(txt);
        }
      });
    });
    return fit(box, svg, total + fNum * 0.3);
  }

  /* Rule 2: the slider track from the levers scene, with the peer range (9-12 people per license) as a solid ink
     band: a pale band washes out on a projector, and oxblood is the e-audiobook's color. */
  function drawTarget(ctx, box, F) {
    const { svg, w, h } = boxSvg(box);
    const D = ctx.data;
    const [lo, hi] = peerRange(D);
    const pad = L.measure(svg, '20') / 2 + 4;
    const x = d3.scaleLinear().domain([2, 20]).range([pad, w - pad]);
    const fTop = fontPx(svg, 'rules-num-lg');
    const topLab = fTop * 1.3;
    const bandH = Math.round(Math.max(12, Math.min(F.lg * 1.3, h * 0.14)));
    const names = D.peers.map((p) => p.library.split(' ')[0]).join(', ');
    const capText = w > 360 ? `the peers’ range (${names})` : 'the peers’ range';
    let caption = topLab + bandH + F.f * 3.2 <= h;
    const block = topLab + bandH + F.f * (caption ? 3.2 : 1.6);
    if (block > h + 1) return skip(box, svg);
    const top = 0;
    const trackY = top + topLab + bandH / 2;
    svg.append('line').attr('class', 'rules-track').attr('x1', x(2)).attr('x2', x(20)).attr('y1', trackY).attr('y2', trackY);
    const bandG = svg.append('g').attr('class', 'rules-mark').datum(D.peers);
    bandG.append('rect').attr('x', x(lo)).attr('y', trackY - bandH / 2).attr('width', x(hi) - x(lo)).attr('height', bandH)
      .attr('rx', 2).attr('fill', ctx.color('--ink'));
    bandG.append('rect').attr('x', x(lo) - 6).attr('y', trackY - bandH / 2 - 6).attr('width', x(hi) - x(lo) + 12).attr('height', bandH + 12)
      .attr('fill', 'transparent');
    bindTip(bandG, (ps) => tipRows('Peer rules: people waiting per license', ps.map((p) => [
      p.library.replace(' Public Library', '').replace(' County Library', ' County'),
      (p.low === p.high ? p.low : `${p.low}-${p.high}`) + ' (' + p.scope + ')',
    ]), 'SPL publishes no holds-per-license rule.'));
    svg.append('text').attr('class', 'rules-num-lg').attr('x', (x(lo) + x(hi)) / 2).attr('y', trackY - bandH / 2 - fTop * 0.35)
      .attr('text-anchor', 'middle').text(`${lo} to ${hi}`);
    // The scale's ends, and the band's edges when there is room between them.
    const by = trackY + bandH / 2 + F.f * 1.3;
    [[2, 'start'], [20, 'end']].forEach(([v, a]) => svg.append('text').attr('class', 'muted').attr('x', x(v) + (a === 'start' ? -pad + 2 : pad - 2))
      .attr('y', by).attr('text-anchor', a).text(v));
    if (x(hi) - x(lo) >= L.measure(svg, `${lo}${hi}`, 'label-strong') / 2 + 10) {
      [lo, hi].forEach((v) => svg.append('text').attr('class', 'label-strong').attr('x', x(v)).attr('y', by).attr('text-anchor', 'middle').text(v));
    }
    if (caption) {
      svg.append('text').attr('class', 'muted').attr('font-style', 'italic').attr('x', (x(lo) + x(hi)) / 2).attr('y', by + F.f * 1.5)
        .attr('text-anchor', 'middle').text(capText);
    }
    return fit(box, svg, block);
  }

  /* Rule 3: two queues for two e-audiobooks, as in step 6.3. Theo of Golden behind one-reader licenses, with the
     reader ringed at the end; Braiding Sweetgrass with unlimited readers, an empty lane labeled directly. The row of dots is illustrative:
     the hero figure and the table carry the numbers. */
  function drawLicense(ctx, box, F) {
    const { svg, w, h } = boxSvg(box);
    const D = ctx.data;
    const bs = D.licenses.braiding_sweetgrass;
    const reader = 'no. ' + int(D.theo.holds['E-audiobook']);
    const lanes = [
      { title: D.theo.title, note: 'one reader only', queue: true },
      { title: 'Braiding Sweetgrass', note: 'unlimited readers', queue: false },
    ];
    const titleH = F.f * 1.35;
    const s = Math.round(Math.max(8, Math.min(F.f * 0.95, 16)));
    const laneH = titleH + s + 14;
    const gapL = Math.max(10, Math.min(F.lg * 1.4, h - 2 * laneH));
    const total = 2 * laneH + gapL;
    if (total > h) return skip(box, svg);
    const y0 = 0;
    const youW = L.measure(svg, reader, 'label-strong') + 12;
    lanes.forEach((ln, i) => {
      const top = y0 + i * (laneH + gapL);
      const t = svg.append('text').attr('x', 0).attr('y', top + F.f * 0.95);
      t.append('tspan').attr('class', 'rules-strong').attr('font-style', 'italic').text(ln.title);
      t.append('tspan').attr('class', 'muted').text(', ' + ln.note);
      if (t.node().getComputedTextLength() > w) t.select('.muted').remove();
      const cy = top + titleH + 6 + s / 2;
      const g = svg.append('g').attr('class', 'rules-mark').datum(ln);
      g.append('rect').attr('x', 0).attr('y', top).attr('width', w).attr('height', laneH).attr('fill', 'transparent');
      bindTip(g, (d) => d.queue
        ? tipRows(`${d.title}: one reader only`, [['People waiting', int(D.theo.holds['E-audiobook'])]], 'One reader at a time per license.')
        : tipRows(`${d.title}: unlimited readers`, [['People waiting', '0'], [`Loans, ${bs.period}`, int(bs.checkouts)]], bs.model + '.'));
      if (ln.queue) {
        const n = Math.max(3, Math.floor((w - youW) / s));
        svg.append('g').selectAll('circle').data(d3.range(n)).join('circle')
          .attr('cx', (d) => d * s + s / 2).attr('cy', cy).attr('r', s * 0.36)
          .attr('fill', ctx.color('E-audiobook'));
        const lx = (n - 1) * s + s / 2;
        svg.append('circle').attr('class', 'rules-you-ring').attr('cx', lx).attr('cy', cy).attr('r', s * 0.36 + 4);
        svg.append('text').attr('class', 'label-strong').attr('x', lx + s * 0.36 + 9).attr('y', cy).attr('dy', '0.35em').text(reader);
      } else {
        const lab = svg.append('text').attr('class', 'label-strong').attr('x', 0).attr('y', cy).attr('dy', '0.35em').text('no queue');
        const loans = `${int(bs.checkouts)} loans`;
        const lw = lab.node().getComputedTextLength();
        if (lw + L.measure(svg, ' · ' + loans) + 4 <= w) lab.append('tspan').attr('class', 'muted').attr('font-weight', 400).text(' · ' + loans);
        const lx = lab.node().getComputedTextLength() + 10;
        if (lx + 20 < w) svg.append('line').attr('class', 'rules-lane').attr('x1', lx).attr('x2', w).attr('y1', cy).attr('y2', cy);
      }
    });
    return fit(box, svg, total);
  }

  /* Rule 4: annual need (hatched, neutral) against money available that year (ink step line, labeled directly),
     central path, with one bracket over the covered years and one over the short ones. Short boxes drop the
     brackets first; no height can go negative. */
  function drawBank(ctx, box, F) {
    const { svg, w, h } = boxSvg(box);
    const { rows, covered, short } = bank(ctx.data);
    const firstShort = short[0].year;
    const axisH = F.f * 1.7;
    let bracketH = F.f * 2;
    if (h < bracketH + axisH + 40) bracketH = 0;
    if (h < axisH + 24) return skip(box, svg);
    const x = d3.scaleBand().domain(rows.map((d) => d.year)).range([0, w]).paddingInner(0.3).paddingOuter(0.12);
    const maxV = d3.max(rows, (d) => Math.max(d.need, d.available));
    const y = d3.scaleLinear().domain([0, maxV * 1.04]).range([h - axisH, bracketH + 4]);
    const bwid = Math.min(x.bandwidth(), 64);
    const off = (x.bandwidth() - bwid) / 2;
    const hatchCov = hatch(svg, ctx.color('--muted'), { base: 0.2, stroke: 2, gap: 7 });
    const hatchShort = hatch(svg, ctx.color('--ink-2'), { base: 0.38, stroke: 2.8, gap: 7 });

    const top = y.range()[1];
    rows.forEach((d) => {
      const g = svg.append('g').attr('class', 'rules-mark').datum(d);
      g.append('path').attr('fill', d.gap < 0 ? hatchShort : hatchCov)
        .attr('d', colPath(x(d.year) + off, y(d.need), bwid, Math.max(0, y(0) - y(d.need)), 3));
      g.append('rect').attr('x', x(d.year) - x.step() * x.paddingInner() / 2).attr('y', top).attr('width', x.step())
        .attr('height', Math.max(0, y(0) - top)).attr('fill', 'transparent');
      bindTip(g, (r) => tipRows(String(r.year), [
        ['Digital need (vs 2025)', usdM(r.need)],
        ['Money that year', usdM(r.available)],
        [r.gap >= 0 ? 'Surplus' : 'Short', usdM(Math.abs(r.gap))],
      ], 'Central path, 2023 costs; illustrative.'));
    });
    // Money available: an ink step line across each year's slot, labeled at its start.
    const pts = [];
    rows.forEach((d) => {
      const x0 = x(d.year) - (x.step() * x.paddingInner()) / 2;
      pts.push([Math.max(0, x0), y(d.available)], [Math.min(w, x0 + x.step()), y(d.available)]);
    });
    svg.append('path').attr('class', 'rules-money').attr('d', d3.line()(pts));
    const moneyLab = svg.append('text').attr('class', 'label-strong').attr('x', x(rows[0].year)).text('money that year');
    const mlEnd = x(rows[0].year) + moneyLab.node().getComputedTextLength();
    const spanned = rows.filter((d) => x(d.year) - x.step() * x.paddingInner() / 2 < mlEnd);
    const lineLow = d3.max(spanned, (d) => y(d.available));
    const below = lineLow + F.f * 1.25;
    const room = d3.min(spanned, (d) => y(d.need)) - 4;
    moneyLab.attr('y', below <= room ? below : d3.min(spanned, (d) => y(d.available)) - F.f * 0.5);
    // Baseline and year labels: every year when they fit, else the first short year (strong) and the ends.
    svg.append('line').attr('class', 'rules-base').attr('x1', 0).attr('x2', w).attr('y1', y(0) + 0.5).attr('y2', y(0) + 0.5);
    const yearW = L.measure(svg, '2027');
    const every = yearW + 8 <= x.step();
    const yx = (yr) => Math.max(yearW / 2, Math.min(w - yearW / 2, x(yr) + x.bandwidth() / 2));
    const order = every ? rows.map((d) => d.year) : [firstShort, rows[0].year, rows[rows.length - 1].year];
    const placed = [];
    order.forEach((yr) => {
      const cx = yx(yr);
      if (placed.some((p) => Math.abs(p - cx) < yearW + 4)) return;
      placed.push(cx);
      svg.append('text').attr('class', yr === firstShort ? 'label-strong' : 'muted')
        .attr('x', cx).attr('y', y(0) + F.f * 1.35).attr('text-anchor', 'middle').text(yr);
    });
    // Brackets: covered | short.
    if (bracketH) {
      const by = bracketH * 0.62;
      [[covered, 'covered', false], [short, 'short', true]].forEach(([set, label, strong]) => {
        const xa = x(set[0].year) + 1, xb = x(set[set.length - 1].year) + x.bandwidth() - 1;
        svg.append('path').attr('class', 'rules-bracket').attr('d', `M${xa},${by + 7}V${by + 2}H${xb}V${by + 7}`);
        svg.append('text').attr('class', strong ? 'label-strong' : 'muted').attr('x', (xa + xb) / 2).attr('y', by - 4)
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

  /** Make sure the graphic's "Data" button exists before layout (render fills in its table). */
  function ensureDataBtn(ctx) {
    if (!ctx.graphic.querySelector(':scope > .data-btn')) ctx.table({ title: 'Four rules', columns: [], rows: [] });
  }

  /* ======================= scene ======================= */
  window.Story.scene('rules', {
    init(ctx) {
      const st = ctx.state;
      const D = ctx.data;
      st.phone = window.Story.isNarrow(); // one-column layout: cards cover the lower graphic
      const [wLo, wHi] = (st.wait = waitWeeks(D));
      const b = bank(D);
      ensureDataBtn(ctx);

      // Font sizes (px) as the chart classes resolve them, for SVG layout.
      const probe = d3.select(ctx.viz).append('svg').style('position', 'absolute').style('width', '0').style('height', '0');
      const F = (st.F = { f: fontPx(probe, ''), lg: fontPx(probe, 'label-lg') });
      probe.remove();

      const board = (st.board = el('div', 'rules-board' + (st.phone ? ' is-phone' : ''), ctx.viz));
      board.style.setProperty('--rules-dur', '0ms');
      const ledger = el('ol', 'rules-ledger', board);
      ledger.setAttribute('aria-hidden', 'true'); // the cards carry the rules for screen readers
      const stage = el('div', 'rules-stage', board);

      const end = endYear(D);
      const heroes = [
        { kicker: 'Share of book spending, central path', fig: split(D, end)['E-audiobook'] + '%',
          sub: `of book spending on e-audiobooks by ${end}` },
        { kicker: 'Target: people waiting per license', fig: `${wLo}-${wHi} weeks`, sub: 'longest wait for a hit, known in advance',
          aside: ['Within the range, digital spending moves by about ', `$${d3.format('.0f')(rangeSpend(D) / 1e6)} million`,
            ` over ${budgetYear(D)}-${end}.`] },
        { kicker: 'Two e-audiobooks, two licenses', fig: usd0(breakEven(D)),
          sub: ['a year of unlimited access to ', [D.theo.title], ' pays below this'] },
        { kicker: 'Digital need each year, central path', fig: usdM1(b.banked),
          sub: `banked by ${b.covered[b.covered.length - 1].year}, against ${usdM1(b.shortfall)} short in ` +
            `${b.short[0].year}-${b.short[b.short.length - 1].year}` },
      ];
      st.items = [];
      st.panels = ctx.steps.map((stepEl, i) => {
        const h2 = stepEl.querySelector('h2');
        const li = el('li', 'rl-item', ledger);
        el('span', 'rl-num', li, String(i + 1));
        el('span', 'rl-title', li, h2 ? h2.textContent.trim() : 'Rule ' + (i + 1));
        st.items.push(li);

        const hero = heroes[i];
        const panel = el('div', 'rs-panel', stage);
        el('p', 'rs-kicker', panel, hero.kicker);
        const chart = el('div', 'rs-chart', panel);
        const fig = el('p', 'rs-hero', panel);
        el('span', 'rs-fig', fig, hero.fig);
        const sub = el('span', 'rs-sub', fig);
        [].concat(hero.sub).forEach((part) => (Array.isArray(part) ? el('em', null, sub, part[0])
          : sub.appendChild(document.createTextNode(part))));
        if (hero.aside) {
          const aside = el('p', 'rs-aside', panel);
          aside.appendChild(document.createTextNode(hero.aside[0]));
          el('strong', null, aside, hero.aside[1]);
          aside.appendChild(document.createTextNode(hero.aside[2]));
        }
        return { panel, chart };
      });

      // The charts are drawn into their laid-out boxes.
      const draw = [drawSplit, drawTarget, drawLicense, drawBank];
      st.drawn = st.panels.map((p, i) => draw[i](ctx, p.chart, F));

      // Entering the section fades the stage in (CSS hides it, instantly, while another section is current).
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
      st.items.forEach((li, i) => {
        li.classList.toggle('is-past', i < step);
        li.classList.toggle('is-on', i === step);
      });
      st.panels.forEach((p, i) => p.panel.classList.toggle('is-on', i === step));

      const year = budgetYear(D);
      const end = endYear(D);
      const a = split(D, year), b = split(D, end);
      const [lo, hi] = peerRange(D);
      const bk = bank(D);
      const levyDigital = (D.levy.added.find((d) => /e-books/i.test(d.item)) || { usd: 0 }).usd;
      const reader = int(D.theo.holds['E-audiobook']);
      const ledger = (i) => `Rule ${i + 1} of 4, with the four rules listed at the left: Follow readers; Publish the wait; ` +
        'Change the license; Bank the early surplus.';
      const descs = [
        `${ledger(0)} Follow readers. Two 100% bars of book spending on the central path: ` +
          `${year} print ${a.Print}%, e-book ${a['E-book']}%, e-audiobook ${a['E-audiobook']}%; ${end} print ${b.Print}%, ` +
          `e-book ${b['E-book']}%, e-audiobook ${b['E-audiobook']}%.`,
        `${ledger(1)} Publish the wait. A slider track from 2 to 20 people waiting per license with the peer range, ` +
          `${lo} to ${hi}, marked: a hit’s longest wait is about ${st.wait[0]}-${st.wait[1]} weeks, known in advance. ` +
          `Within the range, digital spending moves by about $${d3.format('.0f')(rangeSpend(D) / 1e6)} million.`,
        `${ledger(2)} Change the license. ${D.theo.title} has ${reader} people waiting behind two-year ` +
          `licenses, number ${reader} at the end; Braiding Sweetgrass has no queue with unlimited readers. ` +
          `For ${D.theo.title}, a year of unlimited access pays below ${usd0(breakEven(D))}.`,
        `${ledger(3)} Bank the early surplus. Annual columns on the central path: money covers need every year until ` +
          `${bk.short[0].year - 1}, and need is larger from ${bk.short[0].year}. About ${usdM1(bk.banked)} is banked by ` +
          `${bk.short[0].year - 1}, against ${usdM1(bk.shortfall)} short after.`,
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
          rows: D.scenarios.shares.filter((d) => d.scenario === 'Central' && d.year >= year).map((d) => ({ year: d.year, ...split(D, d.year) })),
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
          ],
          rows: D.peers.map((p) => ({ ...p, range: p.low === p.high ? String(p.low) : `${p.low}-${p.high}` })),
          // The libraries' notes are prose, so they read below the table rather than in a column.
          note: D.peers.map((p) => `${p.library}: ${p.note.charAt(0).toLowerCase()}${p.note.slice(1)}`).join(' ') +
            ` SPL publishes no holds-per-license rule. At ${lo} to ${hi} people per license and ${D.theo.loan_days}-day loans, ` +
            `the last person in line waits about ${st.wait[0]}-${st.wait[1]} weeks.`,
        });
      } else if (step === 2) {
        const lic = D.licenses;
        ctx.table({
          title: 'Rule 3: the license decides who waits',
          caption: 'E-audiobooks at The Seattle Public Library.',
          columns: [
            { key: 't', label: 'Title' },
            { key: 'm', label: 'License' },
            { key: 'w', label: 'People waiting' },
            { key: 'c', label: 'Loans' },
          ],
          rows: [
            { t: D.theo.title, m: 'One reader at a time', w: reader, c: '-' },
            { t: 'Braiding Sweetgrass', m: 'Unlimited readers', w: '0', c: int(lic.braiding_sweetgrass.checkouts) },
          ],
          note: `${D.theo.title}: a ${D.theo.license_months}-month license; people waiting on ` +
            `${d3.timeFormat('%B %-d, %Y')(d3.timeParse('%Y-%m-%d')(D.theo.holds_date))}. Braiding Sweetgrass: an ` +
            `${lic.braiding_sweetgrass.model} license; loans ${lic.braiding_sweetgrass.period}.`,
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
          rows: bk.rows,
          csv: 'data/scenarios_annual.csv',
        });
      }
    },
  });
})();
