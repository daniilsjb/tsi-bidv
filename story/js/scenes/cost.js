/* cost.js - scene 5, "What a queue costs" (3 steps).
 *
 * Three layers, one question each, in plain dollars. A change of layer is a crossfade:
 *   copy  (step 0)  the price of one copy of Theo of Golden: one bar per format, the price at the bar's end
 *   loan  (step 1)  two panels per format row: loans per copy in a year as dots, and the average cost of one
 *                   loan on a shared dollar scale; print counts renewals, as SPL does, and one row stands for
 *                   both digital formats
 *   share (step 2)  one 100% bar of 2023 digital book spending: high-demand titles (rust) and everything else
 * No axes: every bar carries its value, and each layer has its own zero-based scale (different units).
 * Rust (loan, share) and ochre (copy) are never on screen together: the incoming layer waits until
 * the outgoing one has reached opacity 0.
 * Reduced motion shows each step's end state.
 * Each layer is built from y = 0 and measured; all share one vertical offset so the headers line up.
 * On short screens a layer taller than the room above the "Data" button is rebuilt with tighter
 * gaps (phones: the button sits in the graphic's bottom corner).
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const FORMATS = ['Print', 'E-book', 'E-audiobook'];
  const FADE = 380;

  const usd2 = (v) => '$' + d3.format(',.2f')(v);
  const bindTip = (sel, html) => window.Story.bindTip(sel, html);

  /* ---------- small local helpers ---------- */
  function fontPx(svg, cls) {
    const t = svg.append('text').attr('class', cls).attr('x', -9999).attr('y', -9999).text('0');
    const v = parseFloat(getComputedStyle(t.node()).fontSize) || 14;
    t.remove();
    return v;
  }
  /** Horizontal bar path: square at the baseline, rounded data end. */
  function hbar(x, y, w, h, r) {
    w = Math.max(0, w);
    r = Math.min(r, w / 2, h / 2);
    return `M${x},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + w - r},${y + h}H${x}Z`;
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function tipRows(title, rows, foot) {
    return `<div class="tt-title">${esc(title)}</div>` +
      rows.map(([k, v]) => `<div class="tt-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('') +
      (foot ? `<div class="cost-tt-foot">${esc(foot)}</div>` : '');
  }

  /** Show or hide a layer. Hidden layers leave the tab order and hit-testing (visibility: hidden). */
  function setLayer(sel, on, delay, instant) {
    sel.interrupt('layer');
    if (instant) {
      sel.style('opacity', on ? 1 : 0).style('visibility', on ? null : 'hidden');
      return;
    }
    if (on) {
      sel.style('visibility', null);
      sel.transition('layer').delay(delay).duration(FADE).ease(d3.easeCubicOut).style('opacity', 1);
    } else {
      sel.transition('layer').duration(FADE).ease(d3.easeCubicOut).style('opacity', 0)
        .on('end', function () { d3.select(this).style('visibility', 'hidden'); });
    }
  }
  const isShown = (sel) => sel.style('visibility') !== 'hidden' && +sel.style('opacity') > 0.01;

  /* ---------- shared header: title, muted subtitle (with an italic book title) ---------- */
  function header(ctx, g, title, subParts) {
    const st = ctx.state, F = st.F;
    const hg = g.append('g').attr('class', 'cost-head');
    let y = F.lg * 0.92;
    hg.append('text').attr('class', 'label-lg').attr('x', 0).attr('y', y).text(title);
    let bottom = y + F.lg * 0.25;
    if (subParts) {
      // The subtitle at the large chart size, but for phones.
      const fs = st.narrow ? F.f : F.lg;
      y += fs * 1.5;
      const t = hg.append('text').attr('class', st.narrow ? 'muted' : 'muted cost-lg').attr('x', 0).attr('y', y);
      subParts.forEach(([s, it]) => t.append('tspan').attr('font-style', it ? 'italic' : null).text(s));
      bottom = y + fs * 0.3;
    }
    return bottom;
  }

  /* ======================= bar rows (steps 0-1) ======================= */
  /** A row label: a format's icon, swatch and name, or, for both digital formats together, both icons. */
  function rowLabel(ctx, g, row, y, size, cls) {
    if (row.f !== 'Digital') return L.formatLabel(g, row.f, row.f, { x: 0, y, size, cls });
    const lg = g.append('g').attr('class', 'format-label').attr('transform', `translate(0,${y})`);
    const swatch = size * 0.55;
    const tx = 2 * size + 4 + 6 + swatch + 6;
    const label = lg.append('text').attr('class', cls).attr('x', tx).attr('y', 0).text(row.name);
    const cap = L.capHeight(label.node());
    const side = Math.min(cap, swatch);
    ['tablet', 'headphones'].forEach((ic, i) => L.icon(lg, ic, { x: i * (size + 4), y: -cap / 2 - size / 2, size, stroke: 'var(--ink-2)' }));
    lg.insert('rect', 'text').attr('x', 2 * size + 4 + 6 + (swatch - side) / 2).attr('y', -cap / 2 - side / 2).attr('width', side).attr('height', side)
      .attr('rx', 2).attr('fill', ctx.color('Digital'));
    return lg;
  }

  /**
   * Bar rows under a header: the name, an optional muted note, then one or more bars, each with its value (bold)
   * and an optional qualifier (muted) at its end. row: { f ('Print' | 'E-book' | 'E-audiobook' | 'Digital'), name,
   * note, bars: [{ v, value, what }], tip (html) }. Returns the layer's bottom.
   */
  function buildRows(ctx, g, key, title, subParts, rows) {
    const st = ctx.state, F = st.F, W = ctx.width, narrow = st.narrow, k = st.k;
    const svg = st.svg;
    const headBottom = header(ctx, g, title, subParts);
    const barH = narrow ? 20 : 30;
    const barGap = narrow ? 6 : 8;
    const valCls = narrow ? 'label-strong' : 'label-lg';
    // Names in regular weight (the title is bold and the values carry the emphasis).
    const nameCls = narrow ? 'cost-name' : 'cost-name cost-lg';
    const iconS = Math.round(narrow ? F.f * 1.15 : F.lg * 0.82);
    const endW = (b) => L.measure(svg, b.value, valCls) + (b.what ? 8 + L.measure(svg, b.what, 'muted') : 0);
    const valW = d3.max(rows, (r) => d3.max(r.bars, endW));
    const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => d3.max(r.bars, (b) => b.v))]).range([0, W - valW - 16]);

    // Short screens (st.sq[key] px to save) take it out of the gaps.
    const sq = Math.min(30, st.sq[key] || 0);
    const gap = narrow ? F.f * 1.3 - sq / 3 : F.lg * 1.6 * k;
    let y = headBottom + (narrow ? 18 - Math.min(10, sq / 3) : F.lg * 1.6 * k);
    rows.forEach((r) => {
      const rg = g.append('g').attr('class', 'cost-row').attr('transform', `translate(0,${y})`).datum(r);
      const yLabel = iconS * 0.86;
      rowLabel(ctx, rg, r, yLabel, iconS, nameCls);
      let by = yLabel + F.f * 0.75;
      if (r.note) {
        // The note at the large chart size, but for phones.
        const fs = narrow ? F.f : F.lg;
        rg.append('text').attr('class', narrow ? 'muted' : 'muted cost-lg').attr('x', 0).attr('y', yLabel + fs * 1.45).text(r.note);
        by = yLabel + fs * 1.45 + F.f * 0.8;
      }
      const fill = ctx.color(r.f);
      let reach = 0;
      r.bars.forEach((b, i) => {
        if (i) by += barH + barGap;
        rg.append('path').attr('class', 'cost-bar').attr('fill', fill).attr('d', hbar(0, by, x(b.v), barH, 4));
        const t = rg.append('text').attr('x', x(b.v) + 12).attr('y', by + barH / 2).attr('dy', '0.36em');
        t.append('tspan').attr('class', valCls).text(b.value);
        if (b.what) t.append('tspan').attr('class', 'muted').attr('dx', 8).text(b.what);
        reach = Math.max(reach, x(b.v) + 12 + endW(b));
      });
      const h = by + barH;
      rg.append('rect').attr('class', 'hit').attr('x', 0).attr('y', -2).attr('width', Math.max(reach + 4, 160))
        .attr('height', h + 4).attr('fill', 'transparent');
      bindTip(rg, (d) => d.tip);
      y += h + gap;
    });
    return y - gap + F.f * 0.5;
  }

  /* ======================= layer 1: the price of one copy (step 0) ======================= */
  function buildCopy(ctx) {
    const theo = ctx.data.theo;
    const years = Math.round(theo.license_months / 12);
    const rows = FORMATS.map((f) => ({
      f, name: f, bars: [{ v: theo.price[f], value: usd2(theo.price[f]) }],
      note: f === 'Print' ? 'Kept forever' : `Expires after ${years} years`,
      tip: tipRows(f, [['Price per copy', usd2(theo.price[f])]],
        f === 'Print' ? 'The library keeps the copy.' : `A ${theo.license_months}-month license, one reader at a time.`),
    }));
    return buildRows(ctx, ctx.state.iCopy, 'copy', 'Price of one copy', [[theo.title, true], [' (June 2026)', false]], rows);
  }

  /* ======================= layer 2: loans per copy, and the cost of one loan (step 1) ======================= */
  /**
   * Two panels, one row per format (print first, as on the price slide). Left: loans per copy in a year, one dot
   * per loan, rounded to whole dots (the label gives the exact figure). Right: the average cost of one loan on a
   * shared zero-based dollar scale. Print counts renewals, as SPL does: of the two print counts it is the one less
   * favorable to digital (the other, first loans only, is in the tooltip, the table and the Sources note).
   * Phones stack the two panels in each row.
   */
  function buildLoan(ctx) {
    const st = ctx.state, F = st.F, W = ctx.width, narrow = st.narrow, k = st.k, svg = st.svg;
    const C = ctx.data.cost, pc = C.per_checkout;
    const g = st.iLoan;
    const l23 = C.loans_per_copy_2023;
    // The title names the change of scope (the price slide was one title) and the one year every figure is from.
    const headBottom = header(ctx, g, `All titles, on average (${C.year})`);
    const loanHead = 'Loans per copy in a year', costHead = 'Cost per loan';
    // Names in regular weight (the title is bold and the values carry the emphasis).
    const nameCls = narrow ? 'cost-name' : 'cost-name cost-lg';
    const valCls = narrow ? 'label-strong' : 'label-lg';
    const iconS = Math.round(narrow ? F.f * 1.15 : F.lg * 0.82);
    // Secondary text (panel heads, loan counts, the dollar scale) at the large chart size, but for phones.
    const small = narrow ? 'muted' : 'muted cost-lg', fs = narrow ? F.f : F.lg;
    const rows = [
      { f: 'Print', name: 'Print', dots: Math.round(l23.print), loans: `about ${Math.round(l23.print)} loans`,
        cost: pc.print_renewals,
        tip: tipRows(`Print (${C.year})`, [['Loans per copy', d3.format('.1f')(l23.print)], ['Cost per loan', usd2(pc.print_renewals)],
          ['Without renewals', usd2(pc.print_first)]], 'Counting renewals, as SPL does.') },
      { f: 'Digital', name: 'Digital', dots: Math.round(l23.digital), loans: `about ${Math.round(l23.digital)} loans`,
        cost: pc.digital,
        tip: tipRows(`Digital (${C.year})`, [['Loans per license', d3.format('.1f')(l23.digital)], ['Cost per loan', usd2(pc.digital)]],
          'SPL does not split digital spending by format, so the two formats share one cost.') },
    ];
    const maxDots = d3.max(rows, (r) => r.dots);
    const panelGap = F.lg * 2.5;
    const leftNeed = Math.max(maxDots * 56, d3.max(rows, (r) => L.measure(svg, r.loans, small)), L.measure(svg, loanHead, small));
    const leftW = narrow ? W : Math.min(W * 0.45, leftNeed);
    const s = Math.min(narrow ? 30 : 56, (leftW - 4) / maxDots);
    const rad = s * 0.38;
    const rx0 = narrow ? 0 : leftW + panelGap;
    const labW = L.measure(svg, '$0.00', valCls) + 10;
    const xc = d3.scaleLinear().domain([0, 1]).range([rx0, W - labW * 0.5]);

    let y = headBottom + (narrow ? 18 : F.lg * 2 * k);
    // Panel heads
    const heads = g.append('g');
    heads.append('text').attr('class', small).attr('x', 0).attr('y', y).text(loanHead);
    if (!narrow) heads.append('text').attr('class', small).attr('x', rx0).attr('y', y).text(costHead);
    y += fs * 1.2;
    const rowGap = narrow ? F.f * 1.4 : F.lg * 1.4 * k;
    rows.forEach((r) => {
      const rg = g.append('g').attr('class', 'cost-row').attr('transform', `translate(0,${y})`).datum(r);
      const yLabel = F.lg * 0.4 + iconS * 0.86;
      rowLabel(ctx, rg, r, yLabel, iconS, nameCls);
      const fill = ctx.color(r.f);
      const dy = yLabel + F.f * 0.9 + rad + 2;
      for (let i = 0; i < r.dots; i++) rg.append('circle').attr('cx', i * s + rad).attr('cy', dy).attr('r', rad).attr('fill', fill);
      const loansY = dy + rad + fs * 1.45;
      rg.append('text').attr('class', small).attr('x', 0).attr('y', loansY).text(r.loans);
      // Cost panel: dots on the shared dollar scale, beside the loan dots (below them on phones, under its own head).
      const cy = narrow ? loansY + F.f * 4.4 + rad : dy;
      if (narrow) rg.append('text').attr('class', 'muted').attr('x', 0).attr('y', loansY + F.f * 1.7).text(costHead);
      rg.append('line').attr('class', 'cost-track').attr('x1', xc(0)).attr('x2', xc(1)).attr('y1', cy).attr('y2', cy);
      rg.append('circle').attr('cx', xc(r.cost)).attr('cy', cy).attr('r', rad * 0.75).attr('fill', fill);
      rg.append('text').attr('class', valCls).attr('x', xc(r.cost)).attr('y', cy - rad * 0.75 - 8).attr('text-anchor', 'middle').text(usd2(r.cost));
      const h = Math.max(dy + rad + fs * 1.8, cy + rad);
      rg.append('rect').attr('class', 'hit').attr('x', 0).attr('y', 0).attr('width', W).attr('height', h).attr('fill', 'transparent');
      bindTip(rg, (d) => d.tip);
      y += h + rowGap;
    });
    // The cost scale under the right panel (under each row's track on phones, once at the bottom).
    const axY = y - rowGap + F.f * 0.4;
    const ax = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${axY})`);
    [0, 0.25, 0.5, 0.75, 1].forEach((t) => {
      ax.append('text').attr('class', narrow ? null : 'cost-lg').attr('x', xc(t)).attr('y', fs).attr('text-anchor', t === 0 ? 'start' : 'middle').text(t === 0 ? '$0' : usd2(t));
    });
    return axY + fs * 1.4;
  }

  /* ======================= layer 3: where the digital money goes (step 2) ======================= */
  /**
   * One 100% bar for 2023 (the year of the loan slide), in the form of the problem slide's budget bar: two rounded
   * segments with a gap, each share inside in the display serif, the names above, the amount below. High-demand titles in the digital
   * color, the rest faded. SPL's rounded wording stays as SPL wrote it ("almost $3 million"). No axis: the shares
   * are written on the bar. 2024 (worded differently by SPL) is in the card and the data table.
   */
  function buildShare(ctx) {
    const st = ctx.state, F = st.F, D = ctx.data, W = ctx.width, narrow = st.narrow, k = st.k;
    const g = st.iShare;
    const usdM = (v) => '$' + d3.format('.1f')(v / 1e6) + ' million';
    const rows = D.holds_spend.map((h) => {
      const money = (h.quote.match(/(almost |about )?\$[\d.,]+ million/) || [usdM(h.usd)])[0];
      const share = (h.quote.match(/(about |almost )?\d+%/) || [d3.format('.0%')(h.share)])[0];
      const what = /holds/.test(h.quote) ? 'to fill holds on popular titles' : 'on high-demand titles';
      return { ...h, money, shareTxt: share, what };
    });
    st.shareRows = rows;
    const r = rows.find((x) => x.year === ctx.data.cost.year) || rows[0];
    const headBottom = header(ctx, g, `Digital book spending (${r.year})`, [['Through OverDrive, the service behind the Libby app', false]]);

    // Names in regular weight: the title is bold and the shares are large, so the names stay quiet.
    const nameCls = narrow ? 'cost-name' : 'cost-name cost-lg';
    const subCls = narrow ? 'muted' : 'muted cost-lg';
    const fs = narrow ? F.f : F.lg;
    const barH = narrow ? 72 : Math.round(F.lg * 4.6 * k);
    const gap = 4;
    const x = d3.scaleLinear().domain([0, 1]).range([0, W]);
    const segs = [
      { k: 'queue', v0: 0, v1: r.share, fill: ctx.color('Digital'), ink: ctx.color('--page'),
        name: 'High-demand titles', sub: r.money, pct: d3.format('.0%')(r.share) },
      { k: 'rest', v0: r.share, v1: 1, fill: ctx.color('--fade'), ink: ctx.color('--ink-2'),
        // SPL gives only the high-demand amount and its share; the rest is estimated from the two.
        name: 'Everything else', sub: `about ${usdM(r.usd / r.share - r.usd)}`, pct: d3.format('.0%')(1 - r.share) },
    ];
    const labTop = headBottom + (narrow ? 22 : F.lg * 2.2 * k);
    const barTop = labTop + fs * 1.2 + 10;
    segs.forEach((s) => {
      const x0 = x(s.v0) + (s.v0 > 0 ? gap / 2 : 0);
      const x1 = x(s.v1) - (s.v1 < 1 ? gap / 2 : 0);
      const sg = g.append('g').attr('class', 'cost-seg').datum({ r, s });
      sg.append('text').attr('class', nameCls).attr('x', x0).attr('y', labTop + fs).text(s.name);
      sg.append('rect').attr('x', x0).attr('y', barTop).attr('width', Math.max(0, x1 - x0)).attr('height', barH)
        .attr('rx', 4).attr('fill', s.fill);
      sg.append('text').attr('class', 'cost-pct').attr('x', x0 + 16).attr('y', barTop + barH / 2).attr('dy', '0.35em')
        .style('font-size', `${Math.round(barH * 0.45)}px`).style('fill', s.ink).text(s.pct);
      // The amount under its segment, as SPL wrote it.
      if (s.sub) {
        const t = sg.append('text').attr('class', subCls).attr('x', x0).attr('y', barTop + barH + fs * 1.4).text(s.sub);
        L.wrap(t, Math.max(40, x1 - x0), 1.25); // narrow segments (phones) take two lines
      }
      sg.append('rect').attr('class', 'hit').attr('x', x0).attr('y', labTop).attr('width', Math.max(0, x1 - x0))
        .attr('height', barTop + barH - labTop + fs * 1.8).attr('fill', 'transparent');
      bindTip(sg, (d) => d.s.k === 'queue'
        ? tipRows(`High-demand titles (${d.r.year})`, [['Spent', d.r.money], ['Share', d.s.pct]], `"${d.r.quote}" (SPL)`)
        : tipRows(`Everything else (${d.r.year})`, [['Spent, estimated', usdM(d.r.usd / d.r.share - d.r.usd)], ['Share', d.s.pct]],
          'Estimated from the high-demand amount and its share.'));
    });
    return barTop + barH + fs * (narrow ? 3 : 1.8);
  }

  /** Make sure the graphic's "Data" button exists before layout (render fills in its table). */
  function ensureDataBtn(ctx) {
    let btn = ctx.graphic.querySelector(':scope > .data-btn');
    if (!btn) {
      ctx.table({ title: 'What a queue costs', columns: [], rows: [] });
      btn = ctx.graphic.querySelector(':scope > .data-btn');
    }
    return btn;
  }

  /* ======================= scene ======================= */
  window.Story.scene('cost', {
    init(ctx) {
      const st = ctx.state;
      const svg = (st.svg = L.svg(ctx).attr('class', 'cost-svg'));
      st.F = { f: fontPx(svg, ''), lg: fontPx(svg, 'label-lg'), xl: fontPx(svg, 'label-xl') };
      st.narrow = ctx.width / Story.typeScale() < 600; // larger type narrows sooner
      st.k = st.narrow ? 0.7 : Math.max(0.85, Math.min(1.12, (ctx.height - 150) / 600));
      st.sq = {};
      const mk = (cls) => svg.append('g').attr('class', 'cost-layer ' + cls).style('opacity', 0).style('visibility', 'hidden');
      st.gCopy = mk('cost-layer-copy');
      st.gLoan = mk('cost-layer-loan');
      st.gShare = mk('cost-layer-share');
      st.iCopy = st.gCopy.append('g');
      st.iLoan = st.gLoan.append('g');
      st.iShare = st.gShare.append('g');
      // Keep every label above the "Data" button in the graphic's bottom corner.
      const btn = ensureDataBtn(ctx);
      const vr = ctx.viz.getBoundingClientRect();
      const br = btn ? btn.getBoundingClientRect() : null;
      const reserve = br && br.height ? Math.max(0, vr.bottom - br.top) + 6 : 0;
      const bottomPad = Math.max(st.narrow ? 4 : 36, reserve);
      const topMin = st.narrow ? 2 : 8;
      const builders = { copy: [st.iCopy, buildCopy], loan: [st.iLoan, buildLoan], share: [st.iShare, buildShare] };
      const build = () => Object.keys(builders).map((key) => builders[key][1](ctx));
      let h = build();
      const room = ctx.height - bottomPad - topMin;
      if (st.narrow && h.some((v) => v > room)) {
        // Too tall for the room above the button: rebuild the tall layers with tighter gaps.
        Object.keys(builders).forEach((key, i) => { st.sq[key] = Math.max(0, h[i] - room); builders[key][0].selectAll('*').remove(); });
        h = build();
      }
      // One offset for every layer: the composition sits a little above center, headers aligned.
      const maxH = Math.max(...h);
      const off = Math.max(topMin, (ctx.height - bottomPad - maxH) * (st.narrow ? 0.35 : 0.42));
      [st.iCopy, st.iLoan, st.iShare].forEach((g) => g.attr('transform', `translate(0,${off})`));
    },

    render(ctx, step, prev) {
      const st = ctx.state, D = ctx.data;
      const instant = prev === -1 || ctx.reduced;
      const want = ['copy', 'loan', 'share'][step];
      const layers = { copy: st.gCopy, loan: st.gLoan, share: st.gShare };
      // Rust (loan, share) never shares the screen with ochre (copy): wait for the outgoing layer to reach opacity 0.
      let delayIn = 0;
      if (!instant) {
        const others = Object.keys(layers).filter((k) => k !== want && isShown(layers[k]));
        if (others.length) delayIn = want === 'copy' || others.includes('copy') ? FADE + 40 : FADE * 0.55;
      }
      Object.keys(layers).forEach((k) => { if (k !== want) setLayer(layers[k], false, 0, instant); });
      setLayer(layers[want], true, delayIn, instant);

      const theo = D.theo, C = D.cost;
      if (step === 0) {
        const years = Math.round(theo.license_months / 12);
        ctx.describe(`Bar chart: the price of one copy of ${theo.title} in June 2026. Print ${usd2(theo.price.Print)}, kept forever; ` +
          `e-book ${usd2(theo.price['E-book'])} and e-audiobook ${usd2(theo.price['E-audiobook'])}, each a license that expires after ${years} years.`);
        ctx.table({
          title: 'Price of one copy',
          caption: `${theo.title}, SPL, June 2026.`,
          columns: [{ key: 'f', label: 'Format' }, { key: 'v', label: 'Price per copy' }, { key: 't', label: 'Terms' }],
          rows: FORMATS.map((f) => ({ f, v: usd2(theo.price[f]),
            t: f === 'Print' ? 'Kept forever' : `${theo.license_months}-month license, one reader at a time` })),
          csv: 'data/cost.csv',
        });
      } else if (step === 1) {
        const pc = C.per_checkout;
        const l23 = C.loans_per_copy_2023;
        ctx.describe(`All titles, ${C.year}. Loans per copy in a year: a print copy ${d3.format('.1f')(l23.print)}, counting ` +
          `renewals, and a digital license ${d3.format('.1f')(l23.digital)}. Cost per loan: print ${usd2(pc.print_renewals)}, ` +
          `counting renewals; e-books and e-audiobooks together ${usd2(pc.digital)}.`);
        ctx.table({
          title: `All titles, on average (${C.year}): loans per copy and cost per loan`,
          caption: `${C.year}: SPL’s checkouts (print including renewals) over the holdings it reported to the federal survey, and a year’s spending over that year’s loans.`,
          columns: [{ key: 'm', label: 'Measure' }, { key: 'f', label: 'Format' }, { key: 'v', label: 'Value' }],
          rows: [
            { m: 'Loans per copy in a year', f: 'Print, counting renewals', v: d3.format('.1f')(l23.print) },
            { m: 'Loans per copy in a year', f: 'E-books and e-audiobooks', v: d3.format('.1f')(l23.digital) },
            { m: 'Cost per loan', f: 'Print, counting renewals', v: usd2(pc.print_renewals) },
            { m: 'Cost per loan', f: 'Print, first loans only', v: usd2(pc.print_first) },
            { m: 'Cost per loan', f: 'E-books and e-audiobooks', v: usd2(pc.digital) },
          ],
          csv: 'data/cost.csv',
          note: 'SPL does not split digital spending by format, so e-books and e-audiobooks share one cost.',
        });
      } else {
        const r = st.shareRows;
        const r0 = r.find((x) => x.year === C.year) || r[0];
        ctx.describe(`One bar: digital book spending in ${r0.year}. ${r0.shareTxt} (${r0.money}) went ${r0.what}; ` +
          `the rest, ${d3.format('.0%')(1 - r0.share)}, went to everything else.`);
        ctx.table({
          title: 'Digital book spending on the queues',
          caption: 'SPL 2024 Annual Levy Report, p. 10, in SPL’s own words.',
          columns: [
            { key: 'year', label: 'Year' },
            { key: 'money', label: 'Spent' },
            { key: 'share', label: 'Share of OverDrive spending', format: (v) => d3.format('.0%')(v) },
          ],
          rows: r,
          csv: 'data/cost.csv',
          // The quotes are prose, so they read below the table rather than in a column.
          note: r.map((x) => `${x.year}: “${x.quote}.”`).join(' '),
        });
      }
    },

  });
})();
