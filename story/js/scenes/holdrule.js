/* holdrule.js - scene 7a, "What a hold rule costs the library" (side layout, 1 step). Opens Part 4.
 *
 * Part 3 showed the trade-off for one audiobook; this slide scales it to the library, where the levy's money is
 * decided. The same rule (people waiting per license) sets the longest wait for every title, N loans of 21 days,
 * so the chart keeps Part 3's weeks axis. Its y axis is queue buying over 2027-2033: about half of digital
 * spending fills holds (SPL, 2024), on the 2023-2025 growth path, scaled by 10 / N from the reference rule of 10
 * (STORY_DATA.policy.queue). Like Part 3's curve, it doubles with every halving of the wait.
 *   - The title over the chart names the scope: every digital title with holds, 2027-2033.
 *   - The curve runs from 4 to 20 people per license (12 to 60 weeks); two points, 10 and 5 per license, carry
 *     direct labels, and a bracket between their heights gives the difference the headline interprets.
 *   - On entry the curve draws from the long waits to the short ones, then the points and the bracket appear.
 * Marks are pointer-only; the card, the description, and "Data" carry every value.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const Story = window.Story;
  const fmt = Story.fmt;

  const MIN_N = 4, MAX_N = 20;
  const MARK_N = [10, 5];           // the reference rule and its halving (card text)
  const TABLE_N = [4, 5, 6, 8, 9, 10, 12, 15, 20];
  const usdM = (v, d = 1) => '$' + d3.format(`.${d}f`)(v / 1e6) + 'M';

  function model(ctx, N) {
    const Q = ctx.data.policy.queue, weeksPerLoan = ctx.data.theo.loan_days / 7;
    const ref = Q.queue_spend.Central;
    return { N, weeks: N * weeksPerLoan, spend: (ref * Q.base_target) / N, change: ref * (Q.base_target / N - 1) };
  }

  function draw(ctx) {
    const st = ctx.state, svg = (st.svg = L.svg(ctx));
    const W = ctx.width, H = ctx.height, narrow = Story.isNarrow();
    const years = ctx.data.levy.years.replace(/[–—]/g, '-');
    const fontPx = (cls) => { const t = svg.append('text').attr('class', cls || null).attr('x', -9999).text('0'); const v = parseFloat(getComputedStyle(t.node()).fontSize) || 14; t.remove(); return v; };
    const f = fontPx(''), fl = fontPx('label-lg'), fa = fontPx('axis-t');

    // Keep clear of the "Data" button in the graphic's corner.
    if (!ctx.graphic.querySelector(':scope > .data-btn')) ctx.table({ title: 'Queue buying by hold rule', columns: [], rows: [] });
    const btn = ctx.graphic.querySelector(':scope > .data-btn');
    const br = btn ? btn.getBoundingClientRect() : null;
    const reserve = br && br.height ? Math.max(0, ctx.viz.getBoundingClientRect().bottom - br.top) + 6 : 0;

    const yMax = 70e6;
    const yTicks = d3.range(10e6, yMax + 1, narrow ? 20e6 : 10e6);
    const labW = Math.ceil(L.measure(svg, usdM(yMax, 0), 'axis-t')) + 10;
    const titleH = Math.round(fl * 1.4 + f * 1.5 + 12);
    const m = { l: labW, r: Math.ceil(L.measure(svg, '60', 'axis-t') / 2) + 4, t: titleH + fa * 1.8, b: Math.max(fa * 3.4 + 8, reserve) };
    const x = d3.scaleLinear().domain([0, MAX_N * ctx.data.theo.loan_days / 7]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, yMax]).range([H - m.b, m.t]);
    st.x = x; st.y = y;

    // Title: the scope, in the graphic itself.
    const head = svg.append('text').attr('class', 'chart-title').attr('x', 0).attr('y', fl);
    head.text(`Queue buying, every digital title with holds, ${years}`);
    svg.append('text').attr('class', 'muted').attr('x', 0).attr('y', fl * 1.4 + f * 1.1)
      .text('If about half of digital spending fills holds and grows with licenses per hold');

    // Grid, axes.
    const grid = svg.append('g').attr('class', 'hr-grid');
    grid.selectAll('line.h').data(yTicks).join('line').attr('class', 'hr-gridline')
      .attr('x1', m.l).attr('x2', W - m.r).attr('y1', (v) => y(v)).attr('y2', (v) => y(v));
    const wk = d3.range(6, x.domain()[1] + 0.01, narrow ? 12 : 6);
    grid.selectAll('line.v').data(wk).join('line').attr('class', 'hr-gridline')
      .attr('x1', (w) => x(w)).attr('x2', (w) => x(w)).attr('y1', y(0)).attr('y2', y(yMax));
    svg.append('line').attr('class', 'hr-axis').attr('x1', m.l).attr('x2', W - m.r + 2).attr('y1', y(0) + 0.5).attr('y2', y(0) + 0.5);
    svg.append('line').attr('class', 'hr-axis').attr('x1', m.l - 0.5).attr('x2', m.l - 0.5).attr('y1', y(0)).attr('y2', y(yMax) - 4);
    svg.selectAll('text.hr-yt').data([0, ...yTicks]).join('text').attr('class', 'axis-t hr-yt').attr('text-anchor', 'end')
      .attr('x', m.l - 8).attr('y', (v) => y(v)).attr('dy', '0.35em').text((v) => (v ? usdM(v, 0) : '$0'));
    svg.selectAll('text.hr-xt').data([0, ...wk]).join('text').attr('class', 'axis-t hr-xt').attr('text-anchor', 'middle')
      .attr('x', (w) => x(w)).attr('y', y(0) + fa * 1.45).text((w) => w);
    svg.append('text').attr('class', 'axis-t').attr('text-anchor', 'end').attr('x', W - m.r + 2).attr('y', y(0) + fa * 3.05)
      .text('longest wait for any title, weeks →');

    // The curve, 4 to 20 per license.
    const pts = d3.range(MIN_N, MAX_N + 0.001, 0.1).map((N) => { const o = model(ctx, N); return [x(o.weeks), y(o.spend)]; });
    st.curve = svg.append('path').attr('class', 'hr-curve').attr('d', d3.line()(pts.reverse()));  // drawn from the long waits

    // The bracket: from the reference rule's height up to its halving's, at the halving's wait.
    const [a, b] = MARK_N.map((N) => model(ctx, N));
    const br2 = (st.bracket = svg.append('g').attr('class', 'hr-bracket'));
    br2.append('line').attr('class', 'hr-guide').attr('x1', x(a.weeks)).attr('x2', x(b.weeks)).attr('y1', y(a.spend)).attr('y2', y(a.spend));
    br2.append('line').attr('class', 'hr-rise').attr('x1', x(b.weeks)).attr('x2', x(b.weeks)).attr('y1', y(a.spend) - 3).attr('y2', y(b.spend) + 10);
    br2.append('text').attr('class', 'label-strong halo').attr('text-anchor', 'end')
      .attr('x', x(b.weeks) - 10).attr('y', (y(a.spend) + y(b.spend)) / 2).attr('dy', '0.35em').text(`+${usdM(b.change)}`);

    // The two points, with direct labels above and to their right.
    st.points = svg.append('g').attr('class', 'hr-points');
    [a, b].forEach((o) => {
      const g = st.points.append('g').attr('transform', `translate(${x(o.weeks)},${y(o.spend)})`);
      g.append('circle').attr('class', 'hr-pt-halo').attr('r', Math.max(10, f * 0.75));
      g.append('circle').attr('class', 'hr-pt').attr('r', Math.max(5.5, f * 0.42));
      const t = g.append('text').attr('x', Math.max(14, f)).attr('y', -f * 1.75);  // above-right: the curve falls away to the right
      t.append('tspan').attr('class', 'label-strong halo').text(`${o.N} per license: ${usdM(o.spend)}`);
      t.append('tspan').attr('class', 'halo').attr('x', Math.max(14, f)).attr('dy', f * 1.3).text(`longest wait about ${o.weeks} weeks`);
    });

    // Hover: each point.
    const hits = svg.append('g').selectAll('circle').data([a, b]).join('circle').attr('class', 'hr-hit')
      .attr('cx', (o) => x(o.weeks)).attr('cy', (o) => y(o.spend)).attr('r', Math.max(16, f * 1.2));
    Story.bindTip(hits, (o) => `<div class="tt-title">${o.N} people per license</div>` +
      `<div class="tt-row"><span>Longest wait, about</span><strong>${o.weeks} weeks</strong></div>` +
      `<div class="tt-row"><span>Queue buying, ${years}</span><strong>${usdM(o.spend)}</strong></div>`);
  }

  Story.scene('holdrule', {
    init(ctx) {
      draw(ctx);
      const D = ctx.data, Q = D.policy.queue, years = D.levy.years;
      ctx.table({
        title: `Queue buying by hold rule, ${years}`,
        caption: `Every digital title with holds, on the 2023-2025 growth path, at 2023 costs. Illustrative.`,
        columns: [
          { key: 'N', label: 'People per license' },
          { key: 'weeks', label: 'Longest wait (weeks)' },
          { key: 'spend', label: 'Queue buying', format: (v) => usdM(v) },
          { key: 'change', label: `Change from ${Q.base_target}`, format: (v) => (v < 0 ? '−' : '+') + usdM(Math.abs(v)) },
        ],
        rows: TABLE_N.map((N) => model(ctx, N)),
        note: `Assumes ${d3.format('.0%')(Q.share_of_digital)} of digital spending fills holds (SPL, ${Q.share_year}), that it grows with licenses per hold, ` +
          `and that one rule applies to every title: queue buying at N people per license is the amount at ${Q.base_target}, times ${Q.base_target} / N. ` +
          `Longest wait: N loans of ${D.theo.loan_days} days, no early returns.`,
      });
    },

    render(ctx, step, prev) {
      const st = ctx.state, anim = prev === -1 ? false : !ctx.reduced;
      const len = st.curve.node().getTotalLength();
      st.curve.interrupt().attr('stroke-dasharray', `${len} ${len}`);
      st.points.interrupt().attr('opacity', anim ? 0 : 1);
      st.bracket.interrupt().attr('opacity', anim ? 0 : 1);
      if (anim) {
        st.curve.attr('stroke-dashoffset', len).transition().duration(ctx.dur(1100)).ease(d3.easeCubicInOut).attr('stroke-dashoffset', 0);
        st.points.transition().delay(ctx.dur(900)).duration(ctx.dur(400)).attr('opacity', 1);
        st.bracket.transition().delay(ctx.dur(1300)).duration(ctx.dur(400)).attr('opacity', 1);
      } else st.curve.attr('stroke-dashoffset', 0);
      const [a, b] = MARK_N.map((N) => model(ctx, N));
      const years = ctx.data.levy.years;
      ctx.describe(`A curve of queue buying for every digital title with holds, ${years}, against the longest wait any title would have, from 12 to 60 weeks. ` +
        `At ${a.N} people per license, a longest wait of about ${a.weeks} weeks, it is about ${usdM(a.spend)}; at ${b.N}, about ${b.weeks} weeks, ${usdM(b.spend)}: ${usdM(b.change)} more.`);
    },
  });
})();
