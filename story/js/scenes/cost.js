/* cost.js - scene 5, "What a queue costs" (5 steps).
 *
 * Three layers, one per unit. A change of unit is a crossfade, never a morph:
 *   bars  (steps 0-1)  copies, then dollars, for one copy per 10 people waiting for Theo of Golden. Step 0 is the
 *                      queue as copies (1 dot = 1 copy = 10 people waiting) with the count per format. Step 1
 *                      prices them: each row of dots stretches to its length on one zero-based dollar axis
 *                      (copies x price), then becomes the bar. Same unit pair (copies are what is bought), so
 *                      this is the one morph in the scene, and the next key press sets its pace.
 *   times (steps 2-3)  times print: per-copy dots (4.8x, 7.3x) against a 1x print line; per loan, an empty
 *                      dashed slot across the whole axis (no position hints at a value); then the two
 *                      dots drop into one neutral per-checkout band (0.75x-1.21x)
 *   share (step 4)     two 100% bars of SPL's OverDrive spending (high-demand share in magenta)
 * Magenta (share) and orange (bars, times) are never on screen together: the incoming layer waits until
 * the outgoing one has reached opacity 0.
 * Reduced motion shows each step's end state.
 * Each layer is built from y = 0 and measured; all three share one vertical offset so the headers line up.
 * On short screens a layer taller than the room above the "Show the data" button is rebuilt with tighter
 * gaps (phones: the button sits in the graphic's bottom corner, over the axis labels otherwise).
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const FORMATS = ['Print', 'E-book', 'E-audiobook'];
  const FADE = 380;

  const usd0 = (v) => '$' + d3.format(',.0f')(v);
  const usd2 = (v) => '$' + d3.format(',.2f')(v);
  const times = (v, d = 1) => d3.format(`.${d}f`)(v) + '×';
  const int = d3.format(',');
  const dateLong = (s) => d3.timeFormat('%B %-d, %Y')(d3.timeParse('%Y-%m-%d')(s));
  const bindTip = (sel, html) => window.Story.bindTip(sel, html);

  /* ---------- small local helpers ---------- */
  function fontPx(svg, cls) {
    const t = svg.append('text').attr('class', cls).attr('x', -9999).attr('y', -9999).text('0');
    const v = parseFloat(getComputedStyle(t.node()).fontSize) || 14;
    t.remove();
    return v;
  }
  /** Horizontal bar path: square at the baseline, 4px rounded data end. */
  function hbar(x, y, w, h, r) {
    w = Math.max(0, w);
    r = Math.min(r, w / 2, h / 2);
    return `M${x},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + w - r},${y + h}H${x}Z`;
  }
  /** Wrap a text to width and return its line count. */
  function wrapCount(sel, width, lh) {
    L.wrap(sel, width, lh);
    return Math.max(1, sel.selectAll('tspan').size());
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

  /* ---------- shared header: title, muted subtitle (with an italic book title), optional chip ---------- */
  function header(ctx, g, title, subParts, chip) {
    const st = ctx.state, F = st.F, W = ctx.width;
    const hg = g.append('g').attr('class', 'cost-head');
    let y = F.lg * 0.92;
    hg.append('text').attr('class', 'label-lg').attr('x', 0).attr('y', y).text(title);
    let bottom = y + F.lg * 0.25;
    if (subParts) {
      y += F.f * 1.6;
      const t = hg.append('text').attr('class', 'muted').attr('x', 0).attr('y', y);
      subParts.forEach(([s, it]) => t.append('tspan').attr('font-style', it ? 'italic' : null).text(s));
      bottom = y + F.f * 0.3;
      if (chip) {
        const tw = t.node().getComputedTextLength();
        const c = L.chip(hg, chip, { x: 0, y: 0 });
        const { w, h } = c.node().__size;
        if (tw + 14 + w <= W) c.attr('transform', `translate(${tw + 14},${y - h * 0.72})`);
        else { y += h + 4; c.attr('transform', `translate(0,${y - h * 0.72})`); bottom = y + h * 0.3; }
      }
    }
    return bottom;
  }

  /* ======================= layer 1: copies, then dollars (steps 0-1) ======================= */
  function buildBars(ctx) {
    const st = ctx.state, F = st.F, D = ctx.data, W = ctx.width, narrow = st.narrow, k = st.k;
    const svg = st.svg, g = st.iBars;
    const Q = window.StoryQueue;
    const theo = D.theo;
    const years = Math.round(theo.license_months / 12);
    const rows = FORMATS.map((f) => {
      const copies = Math.round(theo.holds[f] / 10);
      const price = theo.price[f];
      // The queue's size leads: the digital queues are six times as long, so the gap is not price alone.
      const sub = f === 'Print'
        ? `${int(theo.holds[f])} holds: ${copies} copies × ${usd2(price)}, kept`
        : `${int(theo.holds[f])} holds: ${copies} licenses × ${usd2(price)}, ${years} years, one reader at a time`;
      return { f, holds: theo.holds[f], copies, price, cost: copies * price, sub,
        subCopies: `${int(theo.holds[f])} holds`, count: `${int(copies)} ${f === 'Print' ? 'copies' : 'licenses'}` };
    });
    const digital = rows[1].cost + rows[2].cost;
    st.barRows = rows;
    st.digitalCost = digital;

    const headBottom = header(ctx, g, 'Rule: 1 copy for every 10 people waiting',
      [[theo.title, true], [`, holds on ${dateLong(theo.holds_date)}`, false]], 'illustrative');

    const barH = narrow ? 18 : 24;
    const valCls = narrow ? 'label-strong' : 'label-lg';
    const iconS = Math.round(narrow ? F.f * 1.15 : F.lg * 0.82);
    const valW = L.measure(svg, usd0(d3.max(rows, (r) => r.cost)), valCls);
    const digW = Math.max(L.measure(svg, 'Digital', 'muted'), L.measure(svg, usd0(digital), 'label-lg'));
    const reserve = narrow ? valW + 14 : valW + 12 + 20 + 16 + 8 + digW + 4;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.cost)]).nice().range([0, W - reserve]);
    st.barX = x;
    const xMax = x.domain()[1];
    const bracketX = x(rows[2].cost) + 12 + valW + 20;
    const subWidth = narrow ? W - 2 : Math.min(W - 2, bracketX - 16);

    // Draw each row at y=0, measure, then stack. Step 0 shows only the holds; step 1 the holds and the purchase.
    const rowsG = g.append('g').attr('class', 'cost-rows');
    rows.forEach((r) => {
      const rg = rowsG.append('g').attr('class', 'cost-row');
      const yLabel = iconS * 0.86;
      L.formatLabel(rg, r.f, r.f, { x: 0, y: yLabel, size: iconS, cls: narrow ? 'label-strong' : 'label-lg' });
      const sub = rg.append('text').attr('class', 'muted cost-priced').attr('x', 0).attr('y', yLabel + F.f * 1.5).text(r.sub);
      const n = wrapCount(sub, subWidth, 1.3);
      rg.append('text').attr('class', 'muted cost-copies').attr('x', 0).attr('y', yLabel + F.f * 1.5).text(r.subCopies);
      const barTop = yLabel + F.f * 1.5 + (n - 1) * F.f * 1.3 + F.f * 0.75;
      r.g = rg;
      r.barTop = barTop;
      r.h = barTop + barH;
    });

    // Short screens: up to 32px comes out of the gaps (st.sq.bars, set by init after a first measure).
    const sq = Math.min(32, st.sq.bars || 0);
    const gap = narrow ? F.f * 1.15 - Math.min(sq, 24) / 3 : F.lg * 1.9 * k;
    let y = headBottom + (narrow ? 16 - Math.max(0, sq - 24) : F.lg * 1.5 * k);
    rows.forEach((r) => {
      r.y = y;
      r.g.attr('transform', `translate(0,${y})`);
      r.bar = { x: 0, y: r.barTop, h: barH, w: x(r.cost) };
      y += r.h + gap;
    });

    // Bars, value labels, hit areas (step 1).
    rows.forEach((r) => {
      const bg = r.g.append('g').attr('class', 'cost-bar').datum(r);
      bg.append('path').attr('class', 'bar').attr('fill', ctx.color(r.f)).attr('d', hbar(0, r.barTop, r.bar.w, barH, 4));
      bg.append('rect').attr('class', 'hit').attr('x', 0).attr('y', -2).attr('width', Math.max(r.bar.w + valW + 14, 120))
        .attr('height', r.h + 4).attr('fill', 'transparent');
      r.g.append('text').attr('class', valCls + ' cost-late').attr('x', r.bar.w + 12)
        .attr('y', r.barTop + barH / 2).attr('dy', '0.36em').text(usd0(r.cost));
      bindTip(bg, (d) => tipRows(d.f, [
        ['People waiting', int(d.holds)],
        ['Copies, 1 per 10', int(d.copies)],
        ['Price per copy', usd2(d.price)],
        ['Cost', usd0(d.cost)],
      ], d.f === 'Print' ? 'Kept for good.' : `License expires after ${years} years; one reader at a time.`));
    });

    // Step 0: the queue as copies, 1 dot = 1 copy (= 10 people waiting), packed into each bar's slot at the
    // largest dot that fits beside the count label and a little taller than the bar.
    const countW = d3.max(rows, (r) => L.measure(svg, r.count, valCls));
    const availW = W - countW - 14;
    const maxH = barH + (narrow ? 10 : 8);
    const maxN = d3.max(rows, (r) => r.copies);
    let best = { p: 3, s: 0 };
    for (let p = 2; p <= 8; p++) {
      const s = Math.min(10, maxH / p, availW / Math.ceil(maxN / p));
      if (s > best.s) best = { p, s };
    }
    const { p, s } = best;
    const rad = Q ? Q.radius(s) : s * 0.36;
    rows.forEach((r) => {
      r.blockW = Math.ceil(r.copies / p) * s;
      const top = r.barTop + barH / 2 - (p * s) / 2;
      const units = d3.range(r.copies).map((i) => ({ u: Math.floor(i / p) * s + s / 2, cy: top + (i % p) * s + s / 2 }));
      r.dots = r.g.append('g').attr('class', 'cost-units').selectAll('circle').data(units).join('circle')
        .attr('cx', (d) => d.u).attr('cy', (d) => d.cy).attr('r', rad).attr('fill', ctx.color(r.f));
      r.g.append('text').attr('class', valCls + ' cost-copies').attr('x', r.blockW + 12)
        .attr('y', r.barTop + barH / 2).attr('dy', '0.36em').text(r.count);
      const hit = r.g.append('rect').attr('class', 'hit cost-copies').datum(r).attr('x', 0).attr('y', -2)
        .attr('width', Math.max(r.blockW + countW + 14, 120)).attr('height', r.h + 4).attr('fill', 'transparent');
      bindTip(hit, (d) => tipRows(d.f, [['People waiting', int(d.holds)], ['Copies, 1 per 10', int(d.copies)]],
        d.f === 'Print' ? 'Copies the library keeps.' : `Licenses: one reader at a time, for ${years} years.`));
    });
    st.barH = barH;

    // Axis (recessive, step 1), after the last row.
    const last = rows[rows.length - 1];
    const axisY = last.y + last.h + (narrow ? F.f * 0.9 : F.lg * 0.9);
    const ax = g.append('g').attr('class', 'axis cost-late').attr('transform', `translate(0,${axisY})`);
    ax.append('line').attr('x1', 0).attr('x2', x(xMax)).attr('y1', 0).attr('y2', 0);
    x.ticks(narrow ? 3 : 5).forEach((t) => {
      ax.append('line').attr('x1', x(t)).attr('x2', x(t)).attr('y1', 0).attr('y2', 5);
      ax.append('text').attr('x', x(t)).attr('y', F.f * 1.45).attr('text-anchor', t === 0 ? 'start' : 'middle')
        .text(t === 0 ? '$0' : '$' + d3.format(',')(t / 1000) + 'K');
    });
    let bottom = axisY + F.f * 1.75;

    // Unit key (step 0), where the axis will be: one dot of the same size, as in the hook's queue.
    const keyText = '= 1 copy, for every 10 people waiting';
    const key = Q ? Q.key(g, s, keyText) : g.append('text').attr('class', 'muted').text('1 dot ' + keyText);
    key.classed('cost-copies cost-key', true).attr('transform', `translate(0,${axisY + F.f * 0.95})`);

    // Digital total (step 1): a bracket on wide screens, a line under the axis on narrow ones.
    const dg = g.append('g').attr('class', 'cost-late cost-digital');
    if (!narrow) {
      const y1 = rows[1].y + rows[1].barTop;
      const y2 = rows[2].y + rows[2].barTop + barH;
      const ym = (y1 + y2) / 2;
      dg.append('path').attr('class', 'cost-bracket')
        .attr('d', `M${bracketX},${y1}H${bracketX + 8}V${y2}H${bracketX} M${bracketX + 8},${ym}H${bracketX + 16}`);
      dg.append('text').attr('class', 'muted').attr('x', bracketX + 24).attr('y', ym - F.lg * 0.5).text('Digital');
      dg.append('text').attr('class', 'label-lg').attr('x', bracketX + 24).attr('y', ym + F.lg * 0.62).text(usd0(digital));
    } else {
      const t = dg.append('text').attr('class', 'label-strong').attr('x', 0).attr('y', axisY + F.f * 3.5);
      t.append('tspan').attr('class', 'muted').attr('font-weight', 400).text('Digital, both formats: ');
      t.append('tspan').text(usd0(digital));
      bottom = axisY + F.f * 3.9;
    }
    return bottom;
  }

  /* Step 0 <-> 1 parts: .cost-copies (holds, counts, key, row tips), .cost-priced (purchase lines),
   * .cost-bar (bars and their tips) and .cost-late (dollar values, axis, digital total). Hidden parts leave
   * hit-testing (visibility: hidden). */
  function showSel(sel, on) {
    sel.interrupt('cm').style('opacity', on ? 1 : 0).style('visibility', on ? null : 'hidden');
  }
  function fadeSel(ctx, sel, on, delay, dur) {
    sel.interrupt('cm');
    if (on) sel.style('visibility', null);
    const t = sel.transition('cm').delay(ctx.dur(delay)).duration(ctx.dur(dur)).ease(d3.easeCubicOut).style('opacity', on ? 1 : 0);
    if (!on) t.on('end', function () { d3.select(this).style('visibility', 'hidden'); });
  }

  /** Step 0: the copies as dots. Step 1: each row of dots stretches to its dollar length (copies x price),
   *  then becomes the bar, and the dollar values follow. Going back runs the same move in reverse. */
  function renderBars(ctx, step, live) {
    const st = ctx.state, g = st.gBars;
    const priced = step >= 1;
    const copiesSel = g.selectAll('.cost-copies'), pricedSel = g.selectAll('.cost-priced');
    const lateSel = g.selectAll('.cost-late'), barSel = g.selectAll('.cost-bar');
    const scaled = (r) => (d) => (d.u * r.bar.w) / r.blockW;
    st.barRows.forEach((r) => r.dots.interrupt('cm'));
    if (!live) {
      showSel(copiesSel, !priced);
      showSel(pricedSel, priced);
      showSel(lateSel, priced);
      showSel(barSel, priced);
      st.barRows.forEach((r) => r.dots.attr('cx', (d) => d.u).style('opacity', priced ? 0 : 1));
      return;
    }
    const lag = 90;
    if (priced) {
      fadeSel(ctx, copiesSel, false, 0, 220);
      fadeSel(ctx, pricedSel, true, 160, 320);
      st.barRows.forEach((r, i) => {
        r.dots.style('opacity', 1)
          .transition('cm').delay(ctx.dur(250 + i * lag)).duration(ctx.dur(900)).ease(d3.easeCubicInOut).attr('cx', scaled(r))
          .transition().duration(ctx.dur(260)).style('opacity', 0);
        fadeSel(ctx, barSel.filter((d) => d === r), true, 1000 + i * lag, 300);
      });
      fadeSel(ctx, lateSel, true, 1450, 320);
    } else {
      fadeSel(ctx, lateSel, false, 0, 200);
      fadeSel(ctx, pricedSel, false, 0, 220);
      st.barRows.forEach((r, i) => {
        r.dots.attr('cx', scaled(r)).style('opacity', 0)
          .transition('cm').delay(ctx.dur(120 + i * lag)).duration(ctx.dur(220)).style('opacity', 1)
          .transition().delay(ctx.dur(80)).duration(ctx.dur(800)).ease(d3.easeCubicInOut).attr('cx', (d) => d.u);
        fadeSel(ctx, barSel.filter((d) => d === r), false, 260 + i * lag, 200);
      });
      fadeSel(ctx, copiesSel, true, 1150, 320);
    }
  }

  /* ======================= layer 2: times print (steps 2-3) ======================= */
  function buildTimes(ctx) {
    const st = ctx.state, F = st.F, D = ctx.data, W = ctx.width, narrow = st.narrow, k = st.k;
    const svg = st.svg, g = st.iTimes;
    const C = D.cost;
    const theo = D.theo;
    const refLine = g.append('line').attr('class', 'cost-ref'); // placed below everything; positioned later
    const headBottom = header(ctx, g, 'Times the cost of print', [['Digital against print, where print = 1×', false]], null);

    // Lane labels: a left column on wide screens, above each lane on narrow ones.
    const lanes = [
      { title: 'Per copy', sub: [[theo.title, true], [' prices', false]] },
      { title: 'Per loan', sub: [[`${C.year} average cost per checkout`, false]] },
    ];
    const subTxt = (l) => l.sub.map((p) => p[0]).join('');
    const labW = Math.max(...lanes.map((l) => Math.max(L.measure(svg, l.title, 'label-lg'), L.measure(svg, subTxt(l), 'muted'))));
    const LW = narrow ? 0 : labW + F.lg * 1.4;
    const r = narrow ? 7 : 10;
    const xs = d3.scaleLinear().domain([0, 8]).range([LW + (narrow ? 8 : 6), W - (narrow ? 12 : 26)]);
    st.xs = xs;
    st.dotR = r;

    // Short screens (st.sq.times px to save): the lane gap shrinks first, then the top gap, then the two
    // fact lines go (the 4.3 card says the same).
    const sq = narrow ? st.sq.times || 0 : 0;
    const cutGap = Math.min(40, sq);
    const cutTop = Math.min(6, Math.max(0, sq - cutGap));
    const dropFacts = sq - cutGap - cutTop > 0;
    const laneLabelH = narrow ? F.f * 2.4 : 0;
    const dotLabelH = F.f * 1.3 + F.lg * 1.1 + 8;
    const bodyTop = headBottom + (narrow ? 12 - cutTop : F.lg * 1.3 * k);
    const y1 = bodyTop + laneLabelH + dotLabelH + r;
    const laneGap = narrow ? 112 - cutGap : Math.max(F.lg * 4.6, F.lg * 7 * k);
    const y2 = y1 + laneGap;
    st.y1 = y1;
    st.y2 = y2;

    // Lane labels
    lanes.forEach((l, i) => {
      const yc = i === 0 ? y1 : y2;
      const lg = g.append('g').attr('class', 'cost-lane-label');
      const ty = narrow ? yc - (i === 0 ? dotLabelH + r : r + 26) - F.f * 1.1 : yc - 2;
      lg.append('text').attr('class', (narrow ? 'label-strong' : 'label-lg') + ' halo').attr('x', 0).attr('y', ty).text(l.title);
      const s = lg.append('text').attr('class', 'muted halo').attr('x', narrow ? L.measure(svg, l.title, 'label-strong') + 8 : 0)
        .attr('y', narrow ? ty : ty + F.f * 1.45);
      l.sub.forEach(([t, it]) => s.append('tspan').attr('font-style', it ? 'italic' : null).text(t));
      if (i === 1) {
        st.loanLabelBox = { y0: ty - F.f * 0.95, y1: ty + F.f * 0.3 };
      }
    });

    // The band label block: measure first so the axis sits below it.
    const bandX0 = xs(C.per_checkout_multiple.low);
    const bandX1 = xs(C.per_checkout_multiple.high);
    const bandH = 2 * r + 4;
    const blx = bandX1 + (narrow ? 12 : 18);
    const blw = W - blx - 4;
    const bl = g.append('g').attr('class', 'cost-band-label');
    const lineA = y2 + F.lg * 0.34;
    bl.append('text').attr('class', 'label-lg').attr('x', blx).attr('y', lineA)
      .text(`${times(C.per_checkout_multiple.low, 2)} to ${times(C.per_checkout_multiple.high, 2)}`);
    bl.append('text').attr('class', 'label-strong').attr('x', blx).attr('y', lineA + F.f * 1.55)
      .text('Digital books, both formats');
    const lpc = C.loans_per_copy;
    const licLoans = Math.round((lpc['E-book'] + lpc['E-audiobook']) / 2);
    const facts = [
      ['ticket', `A license: about ${licLoans} loans a year`],
      ['book', `A print volume: ${d3.format('.1f')(lpc.print_first)} (${d3.format('.1f')(lpc.print_renewals)} with renewals)`],
    ];
    let fy = lineA + F.f * 1.55 + F.f * 1.75;
    const iconF = Math.round(F.f * 1.05);
    if (dropFacts) facts.length = 0;
    facts.forEach(([ic, txt]) => {
      L.icon(bl, ic, { x: blx, y: fy - iconF * 0.85, size: iconF, stroke: 'var(--muted)' });
      const t = bl.append('text').attr('class', 'muted cost-fact').attr('x', blx + iconF + 7).attr('y', fy).text(txt);
      const n = wrapCount(t, blw - iconF - 7, 1.25);
      fy += F.f * 1.25 * (n - 1) + F.f * 1.5;
    });
    const blockBottom = fy - F.f * 0.9;
    const axisY = Math.max(y2 + r + F.f * 2.2, blockBottom + F.f * 1.4);

    // Axis 0x..8x
    const ax = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${axisY})`);
    ax.append('line').attr('x1', xs(0)).attr('x2', xs(8)).attr('y1', 0).attr('y2', 0);
    d3.range(0, 9).forEach((t) => {
      if (narrow && t % 2 && t !== 1) return;
      ax.append('line').attr('x1', xs(t)).attr('x2', xs(t)).attr('y1', 0).attr('y2', 5);
      ax.append('text').attr('x', xs(t)).attr('y', F.f * 1.45).attr('text-anchor', 'middle').text(t + '×');
    });

    // 1x print reference line (dashed ink, as every reference line in the story)
    refLine.attr('x1', xs(1)).attr('x2', xs(1)).attr('y1', y1 + r + 4).attr('y2', axisY);
    if (narrow && st.loanLabelBox) {
      // On phones the "Per loan" label sits across the line: break the line around it.
      const b = st.loanLabelBox;
      refLine.attr('y2', b.y0 - 3);
      g.insert('line', '.cost-head').attr('class', 'cost-ref').attr('x1', xs(1)).attr('x2', xs(1)).attr('y1', b.y1 + 3).attr('y2', axisY);
    }

    // Neutral band (step 2): one band for both digital formats, because SPL does not split the cost.
    st.band = g.append('g').attr('class', 'cost-band').style('opacity', 0).datum(C);
    st.band.append('rect').attr('x', bandX0).attr('y', y2 - bandH / 2).attr('width', bandX1 - bandX0).attr('height', bandH)
      .attr('rx', 4).attr('fill', ctx.color('--ink-2')).attr('fill-opacity', 0.85);
    st.band.append('rect').attr('class', 'hit').attr('x', bandX0 - 10).attr('y', y2 - bandH / 2 - 8)
      .attr('width', bandX1 - bandX0 + 20).attr('height', bandH + 16).attr('fill', 'transparent');
    bindTip(st.band, (c) => tipRows(`Digital books, ${c.year}`, [
      ['Cost per checkout', usd2(c.per_checkout.digital)],
      ['Print, per first checkout', usd2(c.per_checkout.print_first)],
      ['Print, with renewals', usd2(c.per_checkout.print_renewals)],
      ['Times print', `${times(c.per_checkout_multiple.low, 2)} to ${times(c.per_checkout_multiple.high, 2)}`],
    ], 'SPL does not split digital spending by format, so e-books and e-audiobooks share one cost.'));
    st.bandLabel = bl.style('opacity', 0);

    // Step 1: the per-loan row is an empty dashed slot across the whole axis (its value arrives in step 2).
    st.question = g.append('g').attr('class', 'cost-q');
    st.question.append('rect').attr('class', 'cost-slot').attr('x', xs(0)).attr('y', y2 - bandH / 2)
      .attr('width', xs(8) - xs(0)).attr('height', bandH).attr('rx', bandH / 2);

    // Per-copy dots with two-line labels (name with icon, value) above them.
    const dots = [
      { f: 'Print', v: 1, price: theo.price.Print },
      { f: 'E-book', v: C.per_copy_multiple['E-book'], price: theo.price['E-book'] },
      { f: 'E-audiobook', v: C.per_copy_multiple['E-audiobook'], price: theo.price['E-audiobook'] },
    ];
    const iconS = Math.round(F.f * 1.05);
    dots.forEach((d) => {
      d.cx = xs(d.v);
      d.txt = d.f === 'Print' ? '1×' : times(d.v);
      const nameW = iconS + 6 + iconS * 0.55 + 6 + L.measure(svg, d.f, '');
      d.w = Math.max(nameW, L.measure(svg, d.txt, 'label-lg'));
      d.nameW = nameW;
      d.lx = Math.max(d.w / 2, Math.min(W - d.w / 2, d.cx));
    });
    // Keep neighboring labels apart (narrow screens): push apart, clamp to the width, then settle from the
    // right edge so a label clamped there pushes its left neighbor instead of overlapping it.
    for (let i = 1; i < dots.length; i++) {
      const a = dots[i - 1], b = dots[i];
      const overlap = a.lx + a.w / 2 + 10 - (b.lx - b.w / 2);
      if (overlap > 0) { a.lx -= overlap / 2; b.lx += overlap / 2; }
    }
    dots.forEach((d) => { d.lx = Math.max(d.w / 2, Math.min(W - d.w / 2, d.lx)); });
    for (let i = dots.length - 1; i > 0; i--) {
      const a = dots[i - 1], b = dots[i];
      const overlap = a.lx + a.w / 2 + 10 - (b.lx - b.w / 2);
      if (overlap > 0) a.lx = Math.max(a.w / 2, a.lx - overlap);
    }
    const dg = g.append('g').attr('class', 'cost-dots');
    dots.forEach((d) => {
      const lab = dg.append('g').attr('class', 'cost-dot-label');
      L.formatLabel(lab, d.f, d.f, { x: d.lx - d.nameW / 2, y: y1 - r - 8 - F.lg * 1.1, size: iconS, cls: 'cost-dot-name' });
      d.val = lab.append('text').attr('class', 'label-lg cost-dot-val').attr('x', d.lx).attr('y', y1 - r - 8)
        .attr('text-anchor', 'middle').text(d.txt);
      const gg = dg.append('g').attr('class', 'cost-dot').datum(d);
      d.circle = gg.append('circle').attr('cx', d.cx).attr('cy', y1).attr('r', r)
        .attr('fill', ctx.color(d.f)).attr('stroke', ctx.color('--page')).attr('stroke-width', 2);
      gg.append('circle').attr('class', 'hit').attr('cx', d.cx).attr('cy', y1).attr('r', Math.max(16, r + 6)).attr('fill', 'transparent');
      bindTip(gg, (dd) => tipRows(dd.f, [
        ['Price per copy', usd2(dd.price)],
        ['Times print', dd.f === 'Print' ? '1×' : times(dd.v, 2)],
      ], dd.f === 'Print' ? 'Kept for good.' : `${theo.title}: a ${theo.license_months}-month license, one reader at a time.`));
    });
    st.timeDots = dots;
    return axisY + F.f * 1.75;
  }

  function renderTimes(ctx, step, live) {
    const st = ctx.state;
    const reveal = step === 3;
    const fadeC = ctx.color('--fade');
    const digital = st.timeDots.filter((d) => d.f !== 'Print');
    st.gTimes.selectAll('.cost-traveler').interrupt().remove();

    const fillOf = (d) => (reveal ? fadeC : ctx.color(d.f));
    const valFill = reveal ? ctx.color('--muted') : ctx.color('--ink');
    if (!live) {
      digital.forEach((d) => { d.circle.interrupt().attr('fill', fillOf(d)); d.val.interrupt().style('fill', valFill); });
      st.question.interrupt().style('opacity', reveal ? 0 : 1);
      st.band.interrupt().style('opacity', reveal ? 1 : 0).style('visibility', reveal ? null : 'hidden');
      st.bandLabel.interrupt().style('opacity', reveal ? 1 : 0);
      return;
    }
    const bandC = ctx.color('--ink-2');
    const r = st.dotR;
    const target = { x: (st.xs(ctx.data.cost.per_checkout_multiple.low) + st.xs(ctx.data.cost.per_checkout_multiple.high)) / 2, y: st.y2 };
    const traveler = (d, fromBand) => st.iTimes.insert('circle', '.cost-dots').attr('class', 'cost-traveler')
      .attr('cx', fromBand ? target.x : d.cx).attr('cy', fromBand ? target.y : st.y1).attr('r', fromBand ? r * 0.8 : r)
      .attr('fill', fromBand ? bandC : ctx.color(d.f)).attr('stroke', ctx.color('--page')).attr('stroke-width', 2);
    if (reveal) {
      // The two dots drop into one neutral band: color drains as they fall, then the band appears.
      st.question.transition().duration(260).style('opacity', 0);
      digital.forEach((d, i) => {
        traveler(d, false)
          .transition().delay(i * 90).duration(880).ease(d3.easeCubicInOut)
          .attr('cx', target.x).attr('cy', target.y).attr('fill', bandC).attr('r', r * 0.8)
          .transition().duration(200).style('opacity', 0).remove();
        d.circle.transition().delay(120).duration(600).attr('fill', fadeC);
        d.val.transition().delay(120).duration(600).style('fill', valFill);
      });
      st.band.interrupt().style('visibility', null).transition().delay(800).duration(380).style('opacity', 1);
      st.bandLabel.interrupt().transition().delay(920).duration(380).style('opacity', 1);
    } else {
      // Back up: the band empties into two dots that rise to their per-copy places.
      st.band.interrupt().transition().duration(260).style('opacity', 0)
        .on('end', function () { d3.select(this).style('visibility', 'hidden'); });
      st.bandLabel.interrupt().transition().duration(220).style('opacity', 0);
      digital.forEach((d, i) => {
        traveler(d, true).style('opacity', 0)
          .transition().delay(100 + i * 90).duration(160).style('opacity', 1)
          .transition().duration(760).ease(d3.easeCubicInOut)
          .attr('cx', d.cx).attr('cy', st.y1).attr('r', r).attr('fill', ctx.color(d.f))
          .remove();
        d.circle.transition().delay(880 + i * 90).duration(160).attr('fill', ctx.color(d.f));
        d.val.transition().delay(700).duration(400).style('fill', valFill);
      });
      st.question.transition().delay(700).duration(400).style('opacity', 1);
    }
  }

  /* ======================= layer 3: where the digital money goes (step 3) ======================= */
  function buildShare(ctx) {
    const st = ctx.state, F = st.F, D = ctx.data, W = ctx.width, narrow = st.narrow, k = st.k;
    const g = st.iShare;
    const headBottom = header(ctx, g, 'SPL’s OverDrive spending', [['E-books and e-audiobooks, in SPL’s own words', false]], null);

    // SPL's rounded wording stays as SPL wrote it ("almost $3 million", "about 50%").
    const usdM = (v) => '$' + d3.format('.1f')(v / 1e6) + ' million';
    const rows = D.holds_spend.map((h) => {
      const money = (h.quote.match(/(almost |about )?\$[\d.,]+ million/) || [usdM(h.usd)])[0];
      const share = (h.quote.match(/(about |almost )?\d+%/) || [d3.format('.0%')(h.share)])[0];
      const what = /holds/.test(h.quote) ? 'to fill holds on popular titles' : 'on high-demand titles';
      return { ...h, money, shareTxt: share, what };
    });
    st.shareRows = rows;

    const YW = narrow ? 0 : L.measure(st.svg, '2024', 'label-lg') + F.lg * 0.9;
    const barH = narrow ? 22 : 28;
    const x = d3.scaleLinear().domain([0, 1]).range([YW, W - (narrow ? 4 : 10)]);
    const magenta = ctx.color('Digital');
    const fade = ctx.color('--fade');
    // Short screens (st.sq.share px to save): the top gap, the row gap, then the refrain's gap shrink.
    const sq = narrow ? Math.min(30, st.sq.share || 0) : 0;
    let y = headBottom + (narrow ? 18 - Math.min(10, sq) : F.lg * 1.6 * k);
    const rowGap = narrow ? F.f * 1.4 - Math.min(9, Math.max(0, sq - 10)) : F.lg * 1.3;
    rows.forEach((r, i) => {
      const rg = g.append('g').attr('class', 'cost-share-row').attr('transform', `translate(0,${y})`);
      let ty = F.lg * 1.0;
      if (narrow) {
        rg.append('text').attr('class', 'label-strong').attr('x', 0).attr('y', F.f).text(r.year);
        ty += F.f * 1.35;
      }
      const ann = rg.append('text').attr('x', x(0)).attr('y', ty);
      ann.append('tspan').attr('class', 'label-lg').text(r.shareTxt);
      ann.append('tspan').attr('class', 'cost-share-what').attr('dx', '0.45em').text(`${r.money}, ${r.what}`);
      if (ann.node().getComputedTextLength() > W - x(0)) {
        // Too long for one line on a narrow screen: the description takes a second line.
        ann.select('.cost-share-what').remove();
        ann.append('tspan').attr('class', 'cost-share-what').attr('x', x(0)).attr('dy', '1.3em').text(`${r.money}, ${r.what}`);
        ty += F.f * 1.3;
      }
      const barTop = ty + (narrow ? 8 : 12);
      if (!narrow) rg.append('text').attr('class', 'label-lg').attr('x', 0).attr('y', barTop + barH / 2).attr('dy', '0.36em').text(r.year);
      [{ k: 'queue', v0: 0, v1: r.share, fill: magenta }, { k: 'rest', v0: r.share, v1: 1, fill: fade }].forEach((s) => {
        const sg = rg.append('g').attr('class', 'cost-seg').datum({ r, s });
        const x0 = x(s.v0) + (s.v0 > 0 ? 1 : 0);
        const x1 = x(s.v1) - (s.v1 < 1 ? 1 : 0); // 2px surface gap between the two parts
        sg.append('rect').attr('x', x0).attr('y', barTop).attr('width', Math.max(0, x1 - x0)).attr('height', barH)
          .attr('rx', 4).attr('fill', s.fill);
        sg.append('rect').attr('class', 'hit').attr('x', x0).attr('y', barTop - 6).attr('width', Math.max(0, x1 - x0))
          .attr('height', barH + 12).attr('fill', 'transparent');
        bindTip(sg, (d) => d.s.k === 'queue'
          ? tipRows(`${d.r.year}: ${d.r.shareTxt} of OverDrive spending`, [['Spent', d.r.money]], `"${d.r.quote}" (SPL)`)
          : tipRows(`${d.r.year}: the rest of OverDrive spending`, [['Share', d3.format('.0%')(1 - d.r.share)]]));
      });
      if (i === 0) {
        const restW = L.measure(st.svg, 'the rest', 'muted');
        const annEnd = x(0) + (ann.selectAll('tspan').size() > 2 ? 0 : ann.node().getComputedTextLength());
        const besideOk = annEnd + 16 < x(1) - restW;
        rg.append('text').attr('class', 'muted').attr('x', x(1)).attr('text-anchor', 'end').text('the rest')
          .attr('y', besideOk ? ty : barTop + barH + F.f * 1.3);
        if (!besideOk) st.restBelow = F.f * 1.1;
      }
      r.barTop = y + barTop;
      y += barTop + barH + (i < rows.length - 1 ? rowGap + (st.restBelow || 0) : 0);
      st.restBelow = 0;
    });

    // Short recessive ticks at 0, 50% and 100% under the bars, so "about half" reads against the scale.
    const lastBottom = rows[rows.length - 1].barTop + barH;
    [0, 0.5, 1].forEach((t) => g.append('line').attr('class', 'cost-mid')
      .attr('x1', x(t) + (t === 0 ? 0.5 : t === 1 ? -0.5 : 0)).attr('x2', x(t) + (t === 0 ? 0.5 : t === 1 ? -0.5 : 0))
      .attr('y1', lastBottom + 3).attr('y2', lastBottom + 8));

    // 0 / 50 / 100% labels under the bars
    const axisBase = lastBottom + 8 + F.f * 1.15;
    const ax = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${axisBase})`);
    [0, 0.5, 1].forEach((t) => {
      ax.append('text').attr('x', x(t)).attr('y', 0).attr('text-anchor', t === 0 ? 'start' : t === 1 ? 'end' : 'middle')
        .text(t === 1 ? (narrow ? '100%' : '100% of OverDrive spending') : d3.format('.0%')(t));
    });

    // The big idea is said in the note and shown on the close screen; the chart carries only the data.
    return axisBase + F.f * 0.4;
  }

  /** Make sure the graphic's "Show the data" button exists before layout (render fills in its table). */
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
      st.gBars = mk('cost-layer-bars');
      st.gTimes = mk('cost-layer-times');
      st.gShare = mk('cost-layer-share');
      st.iBars = st.gBars.append('g');
      st.iTimes = st.gTimes.append('g');
      st.iShare = st.gShare.append('g');
      // Keep every label above the "Show the data" button in the graphic's bottom corner.
      const btn = ensureDataBtn(ctx);
      const vr = ctx.viz.getBoundingClientRect();
      const br = btn ? btn.getBoundingClientRect() : null;
      const reserve = br && br.height ? Math.max(0, vr.bottom - br.top) + 6 : 0;
      const bottomPad = Math.max(st.narrow ? 4 : 36, reserve);
      const topMin = st.narrow ? 2 : 8;
      const builders = { bars: [st.iBars, buildBars], times: [st.iTimes, buildTimes], share: [st.iShare, buildShare] };
      const build = () => Object.keys(builders).map((key) => builders[key][1](ctx));
      let h = build();
      const room = ctx.height - bottomPad - topMin;
      if (st.narrow && h.some((v) => v > room)) {
        // Too tall for the room above the button: rebuild the tall layers with tighter gaps.
        Object.keys(builders).forEach((key, i) => { st.sq[key] = Math.max(0, h[i] - room); builders[key][0].selectAll('*').remove(); });
        h = build();
      }
      // One offset for all three layers: the composition sits a little above center, headers aligned.
      const maxH = Math.max(...h);
      const off = Math.max(topMin, (ctx.height - bottomPad - maxH) * (st.narrow ? 0.35 : 0.42));
      [st.iBars, st.iTimes, st.iShare].forEach((g) => g.attr('transform', `translate(0,${off})`));
    },

    render(ctx, step, prev) {
      const st = ctx.state, D = ctx.data;
      const instant = prev === -1 || ctx.reduced;
      const want = step <= 1 ? 'bars' : step === 4 ? 'share' : 'times';
      const layers = { bars: st.gBars, times: st.gTimes, share: st.gShare };
      // Magenta never shares the screen with orange: wait for the outgoing layer to reach opacity 0.
      let delayIn = 0;
      if (!instant) {
        const others = Object.keys(layers).filter((k) => k !== want && isShown(layers[k]));
        if (others.length) delayIn = want === 'share' || others.includes('share') ? FADE + 40 : FADE * 0.55;
      }
      const wasShown = !instant && isShown(layers[want]);
      Object.keys(layers).forEach((k) => { if (k !== want) setLayer(layers[k], false, 0, instant); });
      setLayer(layers[want], true, delayIn, instant);

      if (want === 'bars') renderBars(ctx, step, wasShown && (prev === 0 || prev === 1));
      if (want === 'times') renderTimes(ctx, step, wasShown && (prev === 2 || prev === 3));

      const theo = D.theo, C = D.cost;
      if (step === 0) {
        const r = st.barRows;
        ctx.describe(`Unit chart: the ${theo.title} queue as copies, 1 dot per copy, at 1 copy for every 10 people waiting. ` +
          `Print: ${int(r[0].holds)} holds, ${r[0].copies} copies. E-book: ${int(r[1].holds)} holds, ${r[1].copies} licenses. ` +
          `E-audiobook: ${int(r[2].holds)} holds, ${r[2].copies} licenses. Illustrative, not SPL policy.`);
        ctx.table({
          title: 'One copy for every 10 people waiting: how many copies',
          caption: `${theo.title}, SPL holds on ${dateLong(theo.holds_date)}. Illustrative, not SPL policy.`,
          columns: [
            { key: 'f', label: 'Format' },
            { key: 'holds', label: 'People waiting', format: (v) => int(v) },
            { key: 'copies', label: 'Copies (1 per 10)', format: (v) => int(v) },
          ],
          rows: r.concat([{ f: 'Digital (e-book + e-audiobook)', holds: r[1].holds + r[2].holds, copies: r[1].copies + r[2].copies }]),
          csv: 'data/cost.csv',
        });
      } else if (step === 1) {
        const r = st.barRows;
        ctx.describe(`Bar chart on one dollar axis. Buying 1 copy for every 10 people waiting for ${theo.title} costs ` +
          `${usd0(r[0].cost)} in print (${r[0].copies} copies at ${usd2(r[0].price)}), ${usd0(r[1].cost)} for e-books ` +
          `(${r[1].copies} licenses at ${usd2(r[1].price)}), and ${usd0(r[2].cost)} for e-audiobooks (${r[2].copies} licenses ` +
          `at ${usd2(r[2].price)}): ${usd0(st.digitalCost)} in digital. Illustrative, not SPL policy.`);
        ctx.table({
          title: 'One copy for every 10 people waiting: what it costs',
          caption: `${theo.title}, SPL holds on ${dateLong(theo.holds_date)}. Illustrative, not SPL policy.`,
          columns: [
            { key: 'f', label: 'Format' },
            { key: 'holds', label: 'People waiting', format: (v) => int(v) },
            { key: 'copies', label: 'Copies (1 per 10)', format: (v) => int(v) },
            { key: 'price', label: 'Price per copy', format: (v) => (Number.isFinite(v) ? usd2(v) : '') },
            { key: 'cost', label: 'Cost', format: (v) => usd0(v) },
          ],
          rows: r.concat([{ f: 'Digital (e-book + e-audiobook)', holds: r[1].holds + r[2].holds,
            copies: r[1].copies + r[2].copies, price: NaN, cost: st.digitalCost }]),
          csv: 'data/cost.csv',
          note: `Digital licenses last ${theo.license_months} months and lend to one reader at a time; print copies are kept.`,
        });
      } else if (step === 2 || step === 3) {
        if (step === 2) {
          ctx.describe(`Dot chart in times the print price, with print at 1 times. Per copy, an e-book license costs ` +
            `${times(C.per_copy_multiple['E-book'])} print and an e-audiobook license ${times(C.per_copy_multiple['E-audiobook'])}. ` +
            'The per-loan row is empty until the next step.');
        } else {
          ctx.describe(`Per loan, digital books cost ${times(C.per_checkout_multiple.low, 2)} to ${times(C.per_checkout_multiple.high, 2)} ` +
            `print (${C.year}): ${usd2(C.per_checkout.digital)} per checkout against ${usd2(C.per_checkout.print_first)} per print ` +
            `first checkout or ${usd2(C.per_checkout.print_renewals)} including renewals. A license is borrowed about ` +
            `${Math.round((C.loans_per_copy['E-book'] + C.loans_per_copy['E-audiobook']) / 2)} times a year, a print volume ` +
            `${d3.format('.1f')(C.loans_per_copy.print_first)} times (${d3.format('.1f')(C.loans_per_copy.print_renewals)} with renewals).`);
        }
        const lpc = C.loans_per_copy;
        const rows = [
          { m: 'Price per copy', f: 'Print', v: usd2(theo.price.Print), x: '1.00×' },
          { m: 'Price per copy', f: 'E-book', v: usd2(theo.price['E-book']), x: times(C.per_copy_multiple['E-book'], 2) },
          { m: 'Price per copy', f: 'E-audiobook', v: usd2(theo.price['E-audiobook']), x: times(C.per_copy_multiple['E-audiobook'], 2) },
        ];
        if (step === 3) {
          rows.push(
            { m: `Cost per checkout, ${C.year}`, f: 'Digital books', v: usd2(C.per_checkout.digital), x: `${times(C.per_checkout_multiple.low, 2)} to ${times(C.per_checkout_multiple.high, 2)}` },
            { m: `Cost per checkout, ${C.year}`, f: 'Print, first checkouts', v: usd2(C.per_checkout.print_first), x: '1.00×' },
            { m: `Cost per checkout, ${C.year}`, f: 'Print, with renewals', v: usd2(C.per_checkout.print_renewals), x: '1.00×' },
            { m: 'Loans per copy a year', f: 'E-book', v: d3.format('.2f')(lpc['E-book']), x: '' },
            { m: 'Loans per copy a year', f: 'E-audiobook', v: d3.format('.2f')(lpc['E-audiobook']), x: '' },
            { m: 'Loans per copy a year', f: 'Print, first checkouts', v: d3.format('.2f')(lpc.print_first), x: '' },
            { m: 'Loans per copy a year', f: 'Print, with renewals', v: d3.format('.2f')(lpc.print_renewals), x: '' },
          );
        }
        ctx.table({
          title: step === 2 ? 'Times print, per copy' : 'Times print: per copy and per loan',
          caption: `Per copy: ${theo.title} prices (SPL, June 2026). Per loan: ${C.year} spending per checkout.`,
          columns: [{ key: 'm', label: 'Measure' }, { key: 'f', label: 'Format' }, { key: 'v', label: 'Value' }, { key: 'x', label: 'Times print' }],
          rows,
          csv: 'data/cost.csv',
          note: step === 3 ? 'SPL does not split digital spending by format, so e-books and e-audiobooks share one cost.' : '',
        });
      } else {
        const r = st.shareRows;
        ctx.describe(`Two 100% bars of SPL’s OverDrive spending. In ${r[0].year}, ${r[0].shareTxt} (${r[0].money}) went ${r[0].what}; ` +
          `in ${r[1].year}, ${r[1].shareTxt} (${r[1].money}) went ${r[1].what}.`);
        ctx.table({
          title: 'OverDrive spending on the queue',
          caption: 'SPL 2024 Annual Levy Report, p. 10, in SPL’s own words.',
          columns: [
            { key: 'year', label: 'Year' },
            { key: 'money', label: 'Spent' },
            { key: 'share', label: 'Share of OverDrive spending', format: (v) => d3.format('.0%')(v) },
            { key: 'quote', label: 'SPL’s words' },
          ],
          rows: r,
          csv: 'data/cost.csv',
        });
      }
    },

  });
})();
