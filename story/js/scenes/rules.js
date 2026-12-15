/* rules.js - scene 8, "Four rules" (4 steps).
 *
 * One rule per step, and each rule has the whole graphic: a stripped-down echo of a chart the room has already seen,
 * under a one-line title. The label counts the rules, the headline names them, and the close lists all four.
 *   1 Follow readers          two 100% bars of book spending, 2027 and 2033, central path (2033 hatched)
 *   2 Publish the wait        the slider track (2-20 people per license) with the peer range and the wait it means
 *   3 Change the license      the Theo of Golden queue against Braiding Sweetgrass with no queue
 *   4 Bank the early surplus  annual need (hatched) against money each year (ink step line), central path
 * No rust anywhere in this scene, and no ochre while an earlier section is on stage: the stage is hidden (CSS,
 * instantly) whenever this section does not carry data-current, and fades in when it does.
 * At most one emphasis per chart: the figure the rule is about, in the display type (.rules-focus). Rule 1 has none:
 * its shares all look the same. All other text is
 * regular (.rules-text), and none of it is smaller than the large chart size.
 * Each chart is its own SVG, sized to the graphic and stacked on the others.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const FORMATS = ['Print', 'E-book', 'E-audiobook'];
  const int = d3.format(',');
  const usdM = (v) => '$' + d3.format('.2f')(v / 1e6) + 'M';
  const usdM1 = (v) => '$' + d3.format('.1f')(v / 1e6) + 'M';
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

  /** The chart's title, on the first line; returns the height it takes. */
  function title(svg, w, F, text) {
    const t = svg.append('text').attr('class', 'chart-title rules-title').attr('x', 0).attr('y', F.lg).text(text);
    L.wrap(t, w, 1.2);
    return F.lg * (1.2 * Math.max(1, t.selectAll('tspan').size()) + 0.4);
  }
  /** Where a block of height `used` starts so that it sits a little above the middle of the room under the title. */
  const startY = (top, h, used) => top + Math.max(0, (h - top - used) * 0.42);
  /** The tall graphic beside the reader-mode text: the title moves down to its chart, so that the two read as one. */
  function nearTitle(svg, y0, top, F) {
    if (window.Story.presenter() || window.Story.isNarrow()) return;
    svg.select('.rules-title').attr('transform', `translate(0,${Math.max(0, y0 - top - F.lg * 1.4)})`);
  }

  /* Rule 1: two 100% bars of book spending, 2027 (the split you adopt, solid) and 2033 (where the central path
     leads, hatched as a projection). The formats are named once, over the first bar, and each share sits under its
     own part. Where the names do not fit their parts (phones), they stack as a key. */
  function drawSplit(ctx, svg, w, h, F) {
    const D = ctx.data;
    const top = title(svg, w, F, 'Share of book spending');
    const rows = [budgetYear(D), endYear(D)].map((year) => ({ year, pct: split(D, year),
      raw: D.scenarios.shares.find((d) => d.scenario === 'Central' && d.year === year) }));
    const yw = L.measure(svg, String(endYear(D)), 'rules-text') + F.lg * 0.8;
    const bw = w - yw;
    rows.forEach((r) => {
      const sum = d3.sum(FORMATS, (f) => r.raw[f]);
      let x = yw;
      r.parts = FORMATS.map((f) => {
        const x0 = x;
        x += (r.raw[f] / sum) * bw;
        return { f, x0, x1: x };
      });
    });
    const size = F.lg * 1.1;
    const nameW = (f) => size * 1.55 + 12 + L.measure(svg, f, 'rules-text');
    const inline = rows[0].parts.every((p) => nameW(p.f) <= p.x1 - p.x0 - 4);
    const nameH = inline ? F.lg * 1.6 : F.lg * 1.45 * FORMATS.length + 4;
    const numH = F.lg * 1.35;
    const fixed = nameH + 2 * numH;
    const gap = Math.min(F.lg * 5, (h - top - fixed) * 0.42); // room for the arrow between the bars
    const barH = Math.max(14, Math.min((h - top - fixed - gap) * 0.42, F.lg * 3.2));
    const y0 = startY(top, h, fixed + 2 * barH + gap);
    nearTitle(svg, y0, top, F);
    rows[0].parts.forEach((p, j) => L.formatLabel(svg, p.f, p.f, inline
      ? { x: p.x0, y: y0 + F.lg * 0.95, size, cls: 'rules-text' } : { x: 0, y: y0 + F.lg * (0.95 + 1.45 * j), size, cls: 'rules-text' }));
    rows.forEach((r, i) => {
      const y = y0 + nameH + i * (barH + numH + gap);
      svg.append('text').attr('class', 'rules-text').attr('x', 0).attr('y', y + barH / 2).attr('dy', '0.36em').text(r.year);
      r.parts.forEach((p, j) => {
        const color = ctx.color(p.f);
        const last = j === FORMATS.length - 1;
        const g = svg.append('g').attr('class', 'rules-mark').datum(p);
        // Projected parts are hatched with an outline in their own color, inset so that the 2px gaps stay.
        const inset = i ? 0.5 : 0;
        const bar = g.append('rect').attr('x', p.x0 + (j ? 1 : 0) + inset).attr('y', y + inset)
          .attr('width', Math.max(0, p.x1 - p.x0 - (j ? 1 : 0) - (last ? 0 : 1) - 2 * inset)).attr('height', barH - 2 * inset)
          .attr('rx', 3).attr('fill', i ? hatch(svg, color) : color);
        if (i) bar.attr('stroke', color).attr('stroke-width', 1);
        bindTip(g, (d) => tipRows(`${d.f}, ${r.year}`, [['Share of book spending', r.pct[d.f] + '%']],
          'Central path at 2023 cost per checkout; illustrative.'));
        svg.append('text').attr('class', 'rules-text').attr('x', p.x0 + (j ? 1 : 0)).attr('y', y + barH + F.lg * 1.15).text(r.pct[p.f] + '%');
      });
    });
    // An arrow from the middle of the first bar to the second, which is where the first one leads. It runs between
    // the shares under the first bar: the middle falls inside the e-book's part, well past its label.
    const ax = yw + bw / 2, head = F.lg * 0.5;
    const a0 = y0 + nameH + barH + F.lg * 0.75, a1 = y0 + nameH + barH + numH + gap - F.lg * 0.75;
    svg.append('path').attr('class', 'rules-arrow').attr('d', `M${ax},${a0}V${a1}M${ax - head},${a1 - head}L${ax},${a1}L${ax + head},${a1 - head}`);
  }

  /* Rule 2: the slider track from the levers scene, with the peer range as a solid ink band: a pale band washes out
     on a projector, and oxblood is the e-audiobook's color. The range reads above the band, the wait it means below. */
  function drawTarget(ctx, svg, w, h, F) {
    const D = ctx.data;
    const [lo, hi] = peerRange(D);
    const [wLo, wHi] = waitWeeks(D);
    const top = title(svg, w, F, 'The target other libraries aim for');
    const pad = L.measure(svg, '20', 'rules-text') / 2 + 2;
    const x = d3.scaleLinear().domain([2, 20]).range([pad, w - pad]);
    const mid = (x(lo) + x(hi)) / 2;
    const above = `${lo} to ${hi} people per license`, below = `${wLo}-${wHi} weeks`;
    const big = fontPx(svg, 'rules-focus');
    const bandH = Math.max(14, Math.min(F.lg * 1.2, h * 0.1));
    const gap = F.lg * 0.7;
    const y0 = startY(top, h, 2.4 * F.lg + big + 2 * gap + bandH);
    nearTitle(svg, y0, top, F);
    const trackY = y0 + F.lg + gap + bandH / 2;
    svg.append('line').attr('class', 'rules-track').attr('x1', x(2)).attr('x2', x(20)).attr('y1', trackY).attr('y2', trackY);
    const band = svg.append('rect').attr('class', 'rules-mark').datum(D.peers).attr('x', x(lo)).attr('y', trackY - bandH / 2)
      .attr('width', x(hi) - x(lo)).attr('height', bandH).attr('rx', 3).attr('fill', ctx.color('--ink'));
    bindTip(band, (ps) => tipRows('People waiting per license', ps.map((p) => [
      p.library.replace(' Public Library', '').replace(' County Library', ' County'),
      p.low === p.high ? p.low : `${p.low}-${p.high}`, // each rule's scope is in "Data": with it, the names wrap
    ]), 'The Seattle library publishes no target.'));
    const line = (cls, text, y) => svg.append('text').attr('class', cls).attr('x', mid).attr('y', y).attr('text-anchor', 'middle').text(text);
    line('rules-text', above, trackY - bandH / 2 - gap);
    line('rules-focus', below, trackY + bandH / 2 + gap + big * 0.75); // the emphasis: the wait to publish
    line('rules-text', 'the longest wait', trackY + bandH / 2 + gap + big * 0.75 + F.lg * 1.5);
    [2, 20].forEach((v) => svg.append('text').attr('class', 'rules-text').attr('x', x(v)).attr('y', trackY + bandH / 2 + F.lg)
      .attr('text-anchor', 'middle').text(v));
  }

  /* Rule 3: two e-audiobooks, two licenses, as in step 6.3. Theo of Golden's queue fades in toward the reader, ringed
     at its end (the title's and the close's motif: a queue, not a count of dots); Braiding Sweetgrass's lane is empty. */
  function drawLicense(ctx, svg, w, h, F) {
    const D = ctx.data;
    const bs = D.licenses.braiding_sweetgrass;
    const waiting = int(D.theo.holds['E-audiobook']);
    const lanes = [
      { title: D.theo.title, rule: 'One reader at a time', count: `${waiting} waiting`, queue: true },
      { title: 'Braiding Sweetgrass', rule: 'Unlimited readers', count: '0 waiting', queue: false },
    ];
    const big = fontPx(svg, 'rules-focus');
    const size = F.lg * 1.1;
    const r = Math.max(4, Math.min(F.lg * 0.38, 14));
    const step = r * 2.7;
    const textH = F.lg * 2.9; // the license, and the book under it
    const laneH = textH + r * 4 + big;
    const gap = Math.max(F.lg, Math.min(F.lg * 3, h - 2 * laneH));
    const y0 = startY(0, h, 2 * laneH + gap);
    lanes.forEach((ln, i) => {
      const y = y0 + i * (laneH + gap);
      svg.append('text').attr('class', 'rules-text').attr('x', 0).attr('y', y + F.lg * 0.95).text(ln.rule);
      L.formatLabel(svg, 'E-audiobook', ln.title, { x: 0, y: y + F.lg * 2.35, size, cls: 'rules-text' }).select('text').attr('font-style', 'italic');
      const cy = y + textH + r * 2;
      const g = svg.append('g').attr('class', 'rules-mark').datum(ln);
      g.append('rect').attr('x', 0).attr('y', cy - r * 2).attr('width', w).attr('height', r * 4).attr('fill', 'transparent');
      bindTip(g, (d) => d.queue
        ? tipRows(`${d.title}: one reader at a time`, [['People waiting', waiting]], 'One reader at a time per license.')
        : tipRows(`${d.title}: unlimited readers`, [['People waiting', '0'], [`Loans, ${bs.period}`, int(bs.checkouts)]], bs.model + '.'));
      const end = w - r - 6; // the reader, with room for the ring
      if (ln.queue) {
        const n = Math.floor((end - r) / step) + 1;
        g.selectAll('circle').data(d3.range(n)).join('circle').attr('cx', (d) => end - d * step).attr('cy', cy).attr('r', r)
          .attr('fill', ctx.color('E-audiobook')).attr('opacity', (d) => 1 - 0.85 * (d / n));
        g.append('circle').attr('class', 'rules-you-ring').attr('cx', end).attr('cy', cy).attr('r', r + 4);
      } else {
        g.append('line').attr('class', 'rules-track').attr('x1', 2).attr('x2', w - 2).attr('y1', cy).attr('y2', cy);
      }
      // The emphasis: what the other license does to the line.
      svg.append('text').attr('class', ln.queue ? 'rules-text' : 'rules-focus').attr('x', w).attr('y', cy + r * 2 + (ln.queue ? F.lg : big * 0.85)).attr('text-anchor', 'end').text(ln.count);
    });
  }

  /* Rule 4: extra digital need (hatched, neutral) against the money available that year (ink step line, labeled
     directly), central path. The emphasis is what the rule banks: the money over each covered year's column is solid ink,
     under a bracket with its sum. The shortfall it is for has a quieter bracket over the later years. */
  function drawBank(ctx, svg, w, h, F) {
    const { rows, covered, short, banked, shortfall } = bank(ctx.data);
    const top = title(svg, w, F, 'Extra money for digital each year');
    const axisH = F.lg * 1.6;
    const bracketH = F.lg * 2.2;
    const x = d3.scaleBand().domain(rows.map((d) => d.year)).range([0, w]).paddingInner(0.3).paddingOuter(0.12);
    const maxV = d3.max(rows, (d) => Math.max(d.need, d.available));
    const y = d3.scaleLinear().domain([0, maxV]).range([h - axisH, Math.min(h - axisH, top + bracketH)]);
    const bwid = x.bandwidth();
    const slot = (d) => x(d.year) - (x.step() * x.paddingInner()) / 2;
    const fill = hatch(svg, ctx.color('--muted'), { base: 0.2, stroke: 2, gap: 7 });
    const plotTop = y.range()[1];
    // The key, in the room over the covered years: what each part of a column is. The line is labeled directly.
    [[fill, 'needed'], [ctx.color('--ink'), 'left over']].forEach(([paint, text], i) => {
      const ky = top + F.lg * (0.95 + 1.45 * i), s = F.lg * 0.8;
      svg.append('rect').attr('x', 0).attr('y', ky - s * 0.92).attr('width', s).attr('height', s).attr('rx', 2).attr('fill', paint);
      svg.append('text').attr('class', 'rules-text').attr('x', s + F.lg * 0.4).attr('y', ky).text(text);
    });
    rows.forEach((d) => {
      const g = svg.append('g').attr('class', 'rules-mark').datum(d);
      g.append('path').attr('fill', fill).attr('d', colPath(x(d.year), y(d.need), bwid, y(0) - y(d.need), 3));
      if (d.gap > 0) g.append('rect').attr('x', x(d.year)).attr('y', y(d.available)).attr('width', bwid)
        .attr('height', y(d.need) - y(d.available)).attr('fill', ctx.color('--ink'));
      g.append('rect').attr('x', slot(d)).attr('y', plotTop).attr('width', x.step()).attr('height', y(0) - plotTop).attr('fill', 'transparent');
      bindTip(g, (r) => tipRows(String(r.year), [
        ['Needed (vs 2025)', usdM(r.need)],
        ['Available', usdM(r.available)],
        [r.gap >= 0 ? 'Left over' : 'Short', usdM(Math.abs(r.gap))],
      ], 'Central path, 2023 costs; illustrative.'));
      svg.append('text').attr('class', 'rules-text').attr('x', x(d.year) + bwid / 2).attr('y', y(0) + F.lg * 1.25).attr('text-anchor', 'middle').text(d.year);
    });
    const pts = rows.flatMap((d) => [[Math.max(0, slot(d)), y(d.available)], [Math.min(w, slot(d) + x.step()), y(d.available)]]);
    svg.append('path').attr('class', 'rules-money').attr('d', d3.line()(pts));
    // The line's label sits over its start, clear of the steps it spans.
    const lab = svg.append('text').attr('class', 'rules-text').attr('x', 0).text('money available');
    const labEnd = lab.node().getComputedTextLength();
    const labY = d3.min(rows.filter((d) => slot(d) < labEnd), (d) => y(d.available)) - F.lg * 0.45;
    lab.attr('y', labY);
    svg.append('line').attr('class', 'rules-base').attr('x1', 0).attr('x2', w).attr('y1', y(0) + 0.5).attr('y2', y(0) + 0.5);
    const bracket = (set, by, cls, text) => {
      const xa = x(set[0].year) + 1, xb = x(set[set.length - 1].year) + bwid - 1;
      svg.append('path').attr('class', 'rules-bracket').attr('d', `M${xa},${by + 8}V${by}H${xb}V${by + 8}`);
      svg.append('text').attr('class', cls).attr('x', (xa + xb) / 2).attr('y', by - F.lg * 0.45).attr('text-anchor', 'middle').text(text);
    };
    bracket(covered, Math.min(labY - F.lg * 1.5, y(covered[covered.length - 1].available) - F.lg * 0.8), 'rules-focus', `${usdM1(banked)} left over`);
    bracket(short, plotTop - F.lg * 0.7, 'rules-text', `${usdM1(shortfall)} short`);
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
      st.wait = waitWeeks(D);
      ensureDataBtn(ctx);
      const board = (st.board = el('div', 'rules-stage' + (window.Story.isNarrow() ? ' is-phone' : ''), ctx.viz));
      board.style.setProperty('--rules-dur', '0ms');
      const w = Math.max(10, Math.floor(board.clientWidth)), full = Math.max(10, Math.floor(board.clientHeight));
      const boardTop = board.getBoundingClientRect().top - ctx.graphic.getBoundingClientRect().top;
      st.panels = [drawSplit, drawTarget, drawLicense, drawBank].map((draw, i) => {
        // On phones the step's card rests over the lower graphic, so the chart ends above it.
        const card = window.Story.isNarrow() && ctx.steps[i].querySelector('.card');
        const h = card ? Math.max(200, Math.min(full, window.innerHeight - card.offsetHeight - boardTop - 48)) : full;
        const svg = d3.select(board).append('svg').attr('class', 'rules-panel').attr('width', w).attr('height', h)
          .attr('viewBox', `0 0 ${w} ${h}`).attr('focusable', 'false').style('height', h + 'px');
        svg.append('defs');
        // Font sizes (px) as the chart classes resolve them, for layout.
        draw(ctx, svg, w, h, { f: fontPx(svg, ''), lg: fontPx(svg, 'rules-text') });
        return svg.node();
      });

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
      st.panels.forEach((p, i) => p.classList.toggle('is-on', i === step));

      const year = budgetYear(D);
      const end = endYear(D);
      const a = split(D, year), b = split(D, end);
      const [lo, hi] = peerRange(D);
      const bk = bank(D);
      const levyDigital = (D.levy.added.find((d) => /e-books/i.test(d.item)) || { usd: 0 }).usd;
      const reader = int(D.theo.holds['E-audiobook']);
      const nth = (i) => `Rule ${i + 1} of 4.`;
      const descs = [
        `${nth(0)} Follow readers. Two 100% bars of book spending on the central path: ` +
          `${year} print ${a.Print}%, e-book ${a['E-book']}%, e-audiobook ${a['E-audiobook']}%; ${end} print ${b.Print}%, ` +
          `e-book ${b['E-book']}%, e-audiobook ${b['E-audiobook']}%.`,
        `${nth(1)} Publish the wait. A slider track from 2 to 20 people waiting per license with the peer range, ` +
          `${lo} to ${hi}, marked: a hit’s longest wait is about ${st.wait[0]}-${st.wait[1]} weeks, known in advance.`,
        `${nth(2)} Change the license. ${D.theo.title} has ${reader} people waiting behind two-year ` +
          `licenses, number ${reader} at the end; Braiding Sweetgrass has no queue with unlimited readers.`,
        `${nth(3)} Bank the early surplus. Annual columns on the central path: money covers need every year until ` +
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
            `the last person in line waits about ${st.wait[0]}-${st.wait[1]} weeks. Within that range, the target moves ` +
            `digital spending by about $${d3.format('.0f')(rangeSpend(D) / 1e6)} million over ${year}-${end}.`,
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
