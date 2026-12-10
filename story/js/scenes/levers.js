/* levers.js - scene 6, "What controls the wait" (side layout, 3 steps).
 *
 * The 2,700 e-audiobook holds for Theo of Golden, drawn with the hook's queue motif (window.StoryQueue, defined
 * in hook.js): 1 dot = 10 people waiting; the ringed last dot is the reader, labeled "no. 2,700" (after the
 * chair switch, "you" on the cards means the head of collections).
 *   6.1  N = 10 people per license. Time runs right on a fixed weeks axis (0 to the wait at N = 20). The queue is
 *        one block of dots in line order, column by column from the bottom, so its width is the wait (about
 *        N x 3 weeks) and the ringed last dot ends it. The licenses stand in a stack of tickets (1 ticket = 10
 *        licenses, the last cut to the remainder) just before week 0, as tall as the block: more licenses make
 *        both taller and the block shorter, since the 2,700 people never change. Direct labels: the stack's
 *        licenses and their price, and "no. 2,700 waits about N x 3 weeks" over the block's end. A native range input
 *        (2-20) and one readout: what the licenses cost, in large type, so moving the slider visibly trades
 *        weeks for dollars.
 *   6.2  The step itself sweeps the slider (so a clicker drives the demo): back to 2, then across to 20, while a line
 *        traces the block's top-right corner. The 2,700 people never change, so height (licenses) x width (wait)
 *        is constant and the corner draws a hyperbola: half the wait, twice the licenses. A pen draws it and drops a
 *        bead at every setting. Then the block morphs into a chart: the dots fade into one shaded rectangle from the
 *        origin to the point (its area is the 2,700 people), and the tickets give way to a cost axis (the licenses
 *        at their price) and gridlines. The slider is live again at 20; the point rides the line.
 *   6.3  The kind of license, the second control: two rows, each led by its license rule in large type (the point
 *        of the step, so the eye reads the rule before the numbers). "One license, one reader only" (a ticket and
 *        one person): Theo of Golden, its 2,700 waiting in a lane. "One license, unlimited readers" (an open door
 *        and a crowd): Braiding Sweetgrass, Seattle's most-borrowed book, a dashed empty lane headed by its loans
 *        (text, never dots: loans and holds are different units) with "0 waiting" where Theo's count sits.
 * A user's slider value lives in ctx.keep only until the next step change. Chart marks are pointer-only
 * (hover tooltips); the slider (its aria-valuetext), the description, and "Data" carry every value.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const Story = window.Story;
  const fmt = Story.fmt;

  const MIN_N = 2, MAX_N = 20;
  const TABLE_N = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20];  // the rules in "Data"
  const STEP_N = [10, MAX_N];    // the resting rule for steps 6.1 and 6.2 (6.2 ends its sweep at the right end)
  const REF_N = 10;              // the rule 6.2 compares against (its dashed outline and "at 10" readout)
  const TICKET_W = 1.45;         // a ticket's width, in dot spacings (a short card, wider than a dot)
  const SWEEP = { glide: 450, pause: 200, run: 2200, hold: 450, morph: 900, beat: 250, widen: 800 };  // 6.2: back to 2, a beat, the eased run to 20, a beat, the morph, a beat, the widening
  const DESCRIBE_MS = 700;       // slider input: describe the chart once the reader stops (aria-valuetext speaks first)
  const usd0 = (v) => '$' + d3.format(',.0f')(v);

  /* The shared motif comes from hook.js; a minimal fallback keeps this scene alive on its own. */
  function motif() {
    if (window.StoryQueue && window.StoryQueue.you) return window.StoryQueue;
    const Q = {};
    Q.PER_DOT = 10; Q.MAX_STEP = 30; Q.KEY_TEXT = '= 10 people waiting';
    Q.radius = (s) => Math.max(1.5, Math.min(s * 0.36, s / 2 - 1));
    Q.ringRadius = (s) => Q.radius(s) + Math.max(3, s * 0.2);
    Q.ringStroke = (s) => (s >= 18 ? 2.5 : 2);
    Q.labelOffset = (s) => Q.ringRadius(s) + Math.max(6, s * 0.28);
    Q.you = (p, s, c) => { const g = p.append('g'); g.append('circle').attr('r', Q.radius(s)).attr('fill', c);
      g.append('circle').attr('r', Q.ringRadius(s)).attr('fill', 'none').attr('stroke', 'var(--ink)').attr('stroke-width', Q.ringStroke(s)); return g; };
    Q.youLabel = (p, s, text) => p.append('text').attr('class', 'label-lg q-you-label').attr('x', Q.labelOffset(s)).attr('dy', '0.35em').text(text || 'you');
    Q.key = (p, s, text) => { const g = p.append('g').attr('class', 'q-key'); const r = Q.radius(s); g.append('circle').attr('cx', r).attr('r', r).attr('fill', 'var(--muted)');
      const t = g.append('text').attr('x', 2 * r + 8).attr('dy', '0.35em').text(text || Q.KEY_TEXT); g.node().__w = 2 * r + 8 + t.node().getComputedTextLength(); return g; };
    Q.keyWidth = (svg, s, text) => 2 * Q.radius(s) + 8 + L.measure(svg, text || Q.KEY_TEXT, '');
    Q.fontPx = (svg, cls) => { const t = svg.append('text').attr('class', cls || '').attr('x', -9999).text('0'); const px = parseFloat(getComputedStyle(t.node()).fontSize) || 14; t.remove(); return px; };
    Q.titled = (sel, title, rest) => { sel.text(null); sel.append('tspan').attr('font-style', 'italic').text(title); if (rest) sel.append('tspan').text(rest); return sel; };
    return Q;
  }

  /* ---------- The queue arithmetic (exact; dots are 10 people, tickets 10 licenses) ---------- */
  function model(st, N) {
    const licenses = Math.ceil(st.people / N);
    return { N, licenses, cost: licenses * st.price, weeks: N * st.weeksPerLoan };
  }
  const sentence = (st, m) => `${m.N} people per license: ${fmt.int(m.licenses)} licenses, ${usd0(m.cost)}, and the last person waits up to about ${m.weeks} weeks.`;

  /** The block's shape for rule N: as many rows as the licenses fill (the ticket stack uses the same rows), as
   *  many columns as the 270 dots need; the column pitch stretches a little so the block ends exactly at the wait. */
  function areaShape(st, N) {
    const a = st.area, m = model(st, N);
    const rows = Math.max(1, Math.round(st.nDots / (N * a.pc)));
    const cols = Math.ceil(st.nDots / rows);
    return { m, rows, cols, px: (m.weeks * a.pxw) / cols };
  }

  /** Dot slots (line order: column by column from the bottom, so further right is served later), the tickets, and
   *  the marks' extents for rule N. */
  function areaLayout(st, N) {
    const a = st.area, s = a.s, sh = areaShape(st, N), m = sh.m, per = st.Q.PER_DOT;
    const slots = d3.range(st.nDots).map((k) => {
      const c = Math.floor(k / sh.rows), r = k % sh.rows;
      return { x: a.xs + (c + 0.5) * sh.px, y: a.base - (r + 0.5) * s, c };
    });
    // One ticket per 10 licenses, filling the same rows; the last is cut to the remainder (143 = 14 and 3/10).
    const G = Math.ceil(m.licenses / per), tcols = Math.ceil(G / sh.rows);
    const tickets = d3.range(G).map((j) => {
      const c = Math.floor(j / sh.rows), r = j % sh.rows;
      return { id: j, x: a.stackR - (tcols - c) * a.tw, y: a.base - (r + 1) * s, frac: j === G - 1 ? (m.licenses - per * (G - 1)) / per : 1 };
    });
    return { N, m, sh, slots, tickets, G, top: a.base - sh.rows * s, xe: a.xs + m.weeks * a.pxw, stackL: a.stackR - tcols * a.tw };
  }

  /** Map dots to new slots: dots already in place stay; the rest keep their reading order. "You" goes last. */
  function assign(cur, slots) {
    const n = slots.length, out = new Array(n), you = n - 1;
    out[you] = slots[n - 1];
    const key = (p) => Math.round(p.x * 4) + ':' + Math.round(p.y * 4);
    const free = new Map();
    for (let i = 0; i < n - 1; i++) free.set(key(slots[i]), i);
    const used = new Uint8Array(n);
    const pending = [];
    for (let id = 0; id < n - 1; id++) {
      const p = cur[id];
      const si = p ? free.get(key(p)) : undefined;
      if (si !== undefined && !used[si]) { used[si] = 1; out[id] = slots[si]; free.delete(key(p)); }
      else pending.push(id);
    }
    const rest = [];
    for (let i = 0; i < n - 1; i++) if (!used[i]) rest.push(slots[i]);
    const byRead = (a, b) => (a.y - b.y) || (a.x - b.x);
    pending.sort((a, b) => byRead(cur[a] || { x: 0, y: 0 }, cur[b] || { x: 0, y: 0 }) || a - b);
    rest.sort(byRead);
    pending.forEach((id, j) => { out[id] = rest[j]; });
    return out;
  }

  /* ---------- Controls: the native slider and the every-waitlist readout (HTML, outside the aria-hidden .viz) ---------- */
  function buildControls(ctx) {
    const st = ctx.state;
    const wrap = document.createElement('div');
    wrap.className = 'viz-controls lv-controls';
    const id = 'lv-range';
    const scale = `<span class="lv-sc lv-sc-min" style="--f:0">${MIN_N}</span><span class="lv-sc lv-sc-max" style="--f:1">${MAX_N}</span>`;
    wrap.innerHTML = `
      <div class="lv-grid">
        <div class="lv-input">
          <div class="lv-head"><label class="lv-label" for="${id}">People waiting per license</label><output class="lv-n" for="${id}" aria-hidden="true"></output></div>
          <div class="lv-track"><div class="lv-rail" aria-hidden="true"></div>
            <input type="range" class="lv-range" id="${id}" min="${MIN_N}" max="${MAX_N}" step="1" value="${STEP_N[0]}"></div>
          <div class="lv-scale" aria-hidden="true">${scale}</div>
        </div>
        <div class="lv-readouts" aria-hidden="true">
          <div class="lv-ro"><span class="lv-ro-l">Cost of the licenses</span><span class="lv-ro-v" data-k="cost"></span>
            <span class="lv-ro-p is-off" data-k="each"></span></div>
        </div>
      </div>`;
    // Before the chart in the DOM, so Tab from the card reaches the slider first (the svg is aria-hidden).
    ctx.graphic.insertBefore(wrap, ctx.viz);
    st.controls = wrap;
    st.range = wrap.querySelector('input');
    st.out = wrap.querySelector('.lv-n');
    st.ro = { cost: wrap.querySelector('[data-k="cost"]'), each: wrap.querySelector('[data-k="each"]') };
    st.range.addEventListener('input', () => {
      const N = Math.round(+st.range.value);
      stopTween(st);
      ctx.keep.userN = N;
      ctx.keep.userStep = ctx.step;
      setUI(ctx, N);
      setArea(ctx, N, { dur: 480 });
      // aria-valuetext already speaks the result; the chart description follows once the reader stops.
      clearTimeout(st.descTimer);
      st.descTimer = setTimeout(() => { if (ctx.step <= 1) describeArea(ctx, N); }, DESCRIBE_MS);
    });
  }

  function setUI(ctx, N) {
    const st = ctx.state, m = model(st, N);
    st.uiN = N;
    if (+st.range.value !== N) st.range.value = N;
    st.range.setAttribute('aria-valuetext', sentence(st, m));
    st.range.style.setProperty('--f', (N - MIN_N) / (MAX_N - MIN_N));
    st.controls.style.setProperty('--f', (N - MIN_N) / (MAX_N - MIN_N));
    st.out.textContent = N;
    st.ro.cost.textContent = usd0(m.cost);
    st.ro.each.textContent = `${fmt.int(m.licenses)} licenses × ${fmt.usd(st.price)}`;
  }

  function stopTween(st) { if (st.tween) { st.tween.stop(); st.tween = null; } }

  /** Place the controls over the top of the chart frame, then measure them. */
  function placeControls(ctx, left, top, width) {
    const st = ctx.state, viz = ctx.viz;
    const c = st.controls;
    c.style.left = viz.offsetLeft + left + 'px';
    c.style.top = viz.offsetTop + top + 'px';
    c.style.width = width + 'px';
    // The label row above the slider has a fractional height (font size x line height), which would put the 2px line
    // across three pixel rows and blur it: nudge the track onto whole pixels (the graphic sits on a whole pixel).
    const track = c.querySelector('.lv-track');
    track.style.marginTop = '0px';
    const y = c.querySelector('.lv-rail').getBoundingClientRect().top - ctx.graphic.getBoundingClientRect().top;
    track.style.marginTop = (Math.round(y) - y).toFixed(3) + 'px';
    return c.offsetHeight;
  }

  /* ---------- Geometry ---------- */
  function geometry(ctx, svg) {
    const st = ctx.state, Q = st.Q;
    const W = ctx.width, H = ctx.height;
    const narrow = Story.isNarrow();
    // Keep the chart (and the lanes) above the "Data" button in the graphic's corner.
    if (!ctx.graphic.querySelector(':scope > .data-btn')) ctx.table({ title: 'Two levers', columns: [], rows: [] });
    const btn = ctx.graphic.querySelector(':scope > .data-btn');
    const br = btn ? btn.getBoundingClientRect() : null;
    const reserve = br && br.height ? Math.max(0, ctx.viz.getBoundingClientRect().bottom - br.top) + 6 : 0;
    const bottom = Math.max(narrow ? 36 : 46, reserve);
    const f = Q.fontPx(svg, ''), fl = Q.fontPx(svg, 'label-lg'), fa = Q.fontPx(svg, 'axis-t');
    const youW = L.measure(svg, st.youText, 'label-lg');
    return { W, H, f, fl, fa, bottom, reserve, youW, narrow, fx: W * 0.02 };
  }

  /** Key marks are sized to the text, like slide 1's key, not to the chart's (smaller) dots. */
  const keyStep = (st) => Math.min(st.Q.MAX_STEP, st.geo.f);
  const KEY_ROWS = ['= 10 licenses', null];  // the ticket's entry, then the dot's (the motif's own text)

  /** The key's marks: a ticket (and 6.2's swatch) kw x kh, dots for step ks. */
  function keyMarks(st) {
    const ks = Math.max(st.area.s, keyStep(st)), kh = ks * 0.72;
    return { ks, kh, kw: kh * TICKET_W };
  }

  /** The middle of the key's first row: inside the chart's top-right, just under the top of 6.2's plot (the cost
   *  axis's top, at 2 per license); on phones, the row under the controls. */
  function keyRow0(st) {
    const a = st.area, g = st.geo;
    if (a.key.below) return a.key.y;
    const yTop = costY(st, model(st, MIN_N).cost) - 4;
    return Math.round(Math.max(a.top0, yTop + Math.max(g.f * 2.2, 32)));
  }

  /** Where the key goes: { x, y (its middle), stacked, rowH } in the plot's top-right corner, which no slider setting
   *  uses (the curve and the block are low on the right; the end label only rises far to the left), or { below } on
   *  phones, in one row under the controls. */
  function keyPlace(ctx, svg, keyH, x1, top) {
    const st = ctx.state, g = st.geo, Q = st.Q, ks = keyStep(st), kh = ks * 0.72;
    if (g.narrow) return { x: 0, y: Math.round(st.controls.offsetHeight + Math.max(16, g.f * 1.3) + keyH / 2), below: true };
    const ticketW = kh * TICKET_W + 8 + L.measure(svg, KEY_ROWS[0], ''), dotW = kh * TICKET_W + 8 + L.measure(svg, Q.KEY_TEXT, '');
    const areaW = kh * TICKET_W + 8 + L.measure(svg, `= the ${fmt.int(st.people)} people waiting`, '');
    const rowH = Math.round(keyH * 0.95);
    const inset = Math.round(Math.max(16, g.f * 1.2));  // clear of the plot's right edge
    return { x: Math.round(x1 - inset - Math.max(ticketW, dotW, areaW)), y: Math.round(top + rowH), stacked: true, rowH };
  }

  /** The chart for 6.1-6.2: controls, then the key, then the end label's room, the block's room, and the axis. */
  function areaGeometry(ctx, svg) {
    const st = ctx.state, g = st.geo, Q = st.Q, W = g.W, H = g.H;
    const ctrlH = placeControls(ctx, 0, 0, W);
    const gapC = Math.round(Math.max(16, g.f * 1.3));
    const keyH = Math.round(Math.max(g.f * 1.9, 24));
    const endH = Math.round(g.fl * 1.35 + g.f * 1.45 + 8);     // "no. 2,700" over "waits about N weeks"
    const axisH = Math.round(g.fa * 1.6 + g.fa * 1.6 * (g.narrow ? 2 : 1) + 4);
    // The key sits in the plot's top-right (keyPlace), or on phones in a row under the controls, so the chart takes
    // the height down to the axis.
    const base = H - Math.max(8, g.reserve) - axisH;  // only the "Data" button's room, when it sits over the chart
    // Only the plot's left side reaches its top (the tallest block, the curve's steep start; the right side stays low and
    // holds the key), so the plot clears the slider, not the taller readout, as long as its top (top0 + endH) still
    // clears the readout. Phones stack the controls, so there the plot clears them all.
    let ctrlBottom = ctrlH;
    if (!g.narrow) {
      const vt = ctx.viz.getBoundingClientRect().top;
      const inpB = st.controls.querySelector('.lv-input').getBoundingClientRect().bottom - vt;
      const roB = st.controls.querySelector('.lv-readouts').getBoundingClientRect().bottom - vt;
      ctrlBottom = Math.max(inpB, roB - endH);
    }
    const top0 = Math.round(ctrlBottom + gapC + (g.narrow ? keyH + gapC * 0.5 : 0));
    const avail = Math.max(40, base - (top0 + endH));
    const maxWeeks = MAX_N * st.weeksPerLoan;
    // Left column: the stack's labels (phones put them under the axis instead).
    const wide = model(st, MIN_N);
    const labW = g.narrow ? 0 : Math.ceil(Math.max(L.measure(svg, `${fmt.int(wide.licenses)} licenses`, 'label-lg'),
      L.measure(svg, `at ${fmt.usd(st.price)} each`, '')) + Math.max(12, g.f));
    const endR = Math.ceil(L.measure(svg, String(maxWeeks), 'axis-t lv-axis-strong') / 2 + 4);
    // Solve the widths: the weeks axis takes what the labels, the stack, and the gap leave.
    let stackW = W * 0.08, pxw = 0, pc = 4, s = 8, gap = 0;
    for (let pass = 0; pass < 4; pass++) {
      gap = Math.max(12, Math.min(28, W * 0.025));
      pxw = Math.max(1, (W - labW - stackW - gap - endR) / maxWeeks);
      const rw = st.weeksPerLoan * pxw;                       // the width of one loan, used as the column density
      // pc = dots per loan-width: the tallest block (N = 2) must fit the room; dots stay within the motif's sizes.
      pc = Math.max(1, Math.sqrt((st.nDots / MIN_N) * rw / avail), rw / Math.min(Q.MAX_STEP, 26));
      for (let i = 0; i < 30 && Math.round(st.nDots / (MIN_N * pc)) * (rw / pc) > avail; i++) pc *= 1.03;
      s = Math.max(3, rw / pc);
      let maxCols = 1;
      for (let N = MIN_N; N <= MAX_N; N++) {
        const rows = Math.max(1, Math.round(st.nDots / (N * pc)));
        maxCols = Math.max(maxCols, Math.ceil(Math.ceil(model(st, N).licenses / Q.PER_DOT) / rows));
      }
      stackW = maxCols * s * TICKET_W;
    }
    const stackR = labW + stackW;
    const xs = stackR + gap;
    const x1 = xs + maxWeeks * pxw;
    const key = keyPlace(ctx, svg, keyH, x1, top0);
    // Once 6.2 has morphed into the chart, the stack and its labels are gone: the plot widens to the left edge, keeping
    // only the cost axis's labels (setChart switches xs and pxw between the two; x1, the right end, never moves).
    const xsC = Math.ceil(L.measure(svg, g.narrow ? '$000K' : '$000,000', 'axis-t') + 14);
    return { ctrlH, top0, key, base, avail, pxw, pc, s, tw: s * TICKET_W, labW, stackR, xs, x1, maxWeeks, gap,
      block: { xs, pxw }, chart: { xs: xsC, pxw: (x1 - xsC) / maxWeeks } };
  }

  /* Rows for 6.3: the license rule on the left (above each lane on phones), the book and its lane on the right.
     Theo of Golden's lane holds the 270 dots and "2,700 waiting"; Braiding Sweetgrass's lane is empty, as tall,
     with its loans at the top and "0 waiting" on the same line as Theo's count. */
  const RULES = [['One license,', 'one reader only'], ['One license,', 'unlimited readers']];
  function laneGeometry(ctx, svg, s) {
    const st = ctx.state, g = st.geo, Q = st.Q;
    const W = g.W, H = g.H, narrow = g.narrow;
    const fr = Q.fontPx(svg, narrow ? 'lv-rule-t is-narrow' : 'lv-rule-t');
    const pictS = Math.round(narrow ? g.fl * 1.15 : g.fl * 1.9);
    const pictW = pictS * 1.35 + 4 * pictS;
    const ruleW = narrow ? 0 : Math.ceil(Math.max(pictW, ...RULES.flat().map((t) => L.measure(svg, t, 'lv-rule-t'))));
    const colGap = narrow ? 0 : Math.round(Math.max(24, g.f * 1.8));
    const laneX = ruleW + colGap, laneW = Math.max(60, W - laneX - 1);
    const pad = Math.round(Math.max(10, g.f * 0.8));
    // Fewest rows that fit, then as few columns as those rows need, so the last row is (nearly) full.
    const rows = Math.ceil(st.nDots / Math.max(8, Math.floor((laneW - 2 * pad) / s)));
    const per = Math.ceil(st.nDots / rows);
    const laneH = Math.round(pad + rows * s + g.f * 1.5 + pad * 0.9);  // the dots, then "2,700 waiting"
    const titleH = Math.round(g.fl * 1.55);
    const ruleLineH = narrow ? Math.round(Math.max(fr, pictS) * 1.35) : 0;
    // The open lane matches Theo's height beside the rule column; on phones it shrinks to its two lines.
    const openH = narrow ? Math.round(pad + Math.max(g.f, Q.fontPx(svg, 'lv-loans-n')) * 1.1 + g.f * 1.9 + pad * 0.9) : laneH;
    const blockH = ruleLineH + titleH + laneH, blockH1 = ruleLineH + titleH + openH;
    const between = Math.round(Math.max(20, g.f * 2.4));
    const keyH = Math.round(Math.max(g.f * 2, 2 * Q.radius(s) + 12));
    const total = keyH + blockH + blockH1 + between;
    // Phones: from the top, so the rows clear the card that rises over the graphic's lower half.
    const top0 = narrow ? 0 : Math.max(0, (H - g.bottom - total) / 2);
    const lanes = [0, 1].map((i) => {
      const y = top0 + keyH + i * (blockH + between);
      return { i, y, h: i ? openH : laneH, ruleBase: y + ruleLineH * 0.72, titleBase: y + ruleLineH + titleH * 0.68, boxY: y + ruleLineH + titleH };
    });
    const slots = d3.range(st.nDots).map((j) => ({
      x: laneX + pad + (j % per + 0.5) * ((laneW - 2 * pad) / per),  // the columns spread to the lane's width
      y: lanes[0].boxY + pad + (Math.floor(j / per) + 0.5) * s,
    }));
    return { s, total, laneX, laneW, pad, per, rows, lanes, slots, fr, pictS, blockH, titleH,
      iconSize: Math.round(g.f * 1.3), sepY: lanes[0].y + blockH + between / 2, keyPos: { x: W - Q.keyWidth(svg, s), y: top0 + keyH * 0.4 } };
  }

  /* ---------- Drawing ---------- */
  /** A license ticket at (x, y), w x h: a solid card with a perforation when there is room (solid holds up on a projector). */
  function ticketCard(parent, x, y, w, h, frac = 1) {
    const g = parent.append('g').attr('class', 'lv-ticket');
    g.append('rect').attr('class', 'lv-ticket-body').attr('x', x).attr('y', y).attr('width', Math.max(1.5, w * frac)).attr('height', h)
      .attr('rx', Math.min(2, h / 4));
    if (frac > 0.75 && w >= 9) g.append('line').attr('class', 'lv-ticket-perf').attr('x1', x + w * 0.68).attr('x2', x + w * 0.68)
      .attr('y1', y + 1.5).attr('y2', y + h - 1.5);
    return g;
  }

  function drawStatic(ctx) {
    const st = ctx.state, g = st.geo, a = st.area, Q = st.Q, svg = st.svg, s = a.s;
    const oxblood = ctx.color('E-audiobook');
    st.oxblood = oxblood;

    // Chart mode (6.1-6.2).
    const A = (st.areaG = svg.append('g').attr('class', 'lv-area'));
    st.ghostG = A.append('g').attr('class', 'lv-ghost').attr('opacity', 0);
    st.ghostBlock = st.ghostG.append('rect');
    st.ghostStack = st.ghostG.append('rect');
    st.ghostText = st.ghostG.append('text').attr('class', 'muted halo').attr('dy', '0.85em').text(`at ${REF_N} per license`);
    st.chartG = A.append('g').attr('class', 'lv-chart').attr('opacity', 0);  // 6.2's morph: gridlines, cost axis, area (filled below)

    // Key: "[ticket] = 10 licenses" and "(dot) = 10 people waiting", stacked in the plot's top-right (or under the controls).
    // Its first row is where 6.2's key ("= the 2,700 people waiting") sits, so that entry takes this one's place.
    const K = a.key;
    const key = (st.keyG = A.append('g').attr('class', 'lv-key').attr('transform', `translate(${K.x},${keyRow0(st)})`));
    const { ks, kh, kw } = keyMarks(st);
    ticketCard(key, 0, -kh / 2, kw, kh);
    const tkText = key.append('text').attr('x', kw + 8).attr('dy', '0.35em').text(KEY_ROWS[0]);
    const kx = K.stacked ? 0 : kw + 8 + tkText.node().getComputedTextLength() + Math.max(22, g.f * 1.6);
    const dk = Q.key(key.append('g').attr('transform', `translate(${kx},${K.stacked ? K.rowH : 0})`), ks);
    if (K.stacked) {  // one column of marks, centered on the ticket, so both entries' text starts at the same x
      dk.select('circle').attr('cx', kw / 2);
      dk.select('text').attr('x', kw + 8);
    }

    // Weeks axis: fixed, from week 0 (not under the license stack, which is not on it) to the wait at 20 per license. Ticks every loan; labels every 12 weeks.
    const ax = (st.axisG = A.append('g').attr('class', 'lv-axis'));
    st.xAxisLine = ax.append('line').attr('class', 'lv-axis-line').attr('x1', a.xs).attr('x2', a.x1 + 4).attr('y1', a.base + 0.5).attr('y2', a.base + 0.5);
    const every = [6, 12, 15, 30].find((w) => w * a.pxw >= g.fa * 3.2) || 30;
    const ticks = d3.range(0, a.maxWeeks + 0.01, st.weeksPerLoan);
    st.xTicks = ax.selectAll('line.lv-tick').data(ticks).join('line').attr('class', 'lv-tick')
      .attr('x1', (w) => a.xs + w * a.pxw).attr('x2', (w) => a.xs + w * a.pxw)
      .attr('y1', a.base).attr('y2', (w) => a.base + (w % every === 0 ? 7 : 4));
    st.tickLabels = ax.selectAll('text.lv-tick-l').data(ticks.filter((w) => w % every === 0)).join('text').attr('class', 'axis-t lv-tick-l')
      .attr('text-anchor', 'middle').attr('x', (w) => a.xs + w * a.pxw).attr('y', a.base + g.fa * 1.45).text((w) => w);
    const line2 = a.base + g.fa * 1.45 + g.fa * 1.6;
    ax.append('text').attr('class', 'axis-t').attr('text-anchor', 'end').attr('x', a.x1 + 4).attr('y', line2).text('weeks waiting →');

    drawChart(ctx, every);

    // The licenses: tickets, and their labels (left of the stack; under the axis on phones).
    st.ticketsG = A.append('g').attr('class', 'lv-tickets');
    st.stackLab = A.append('text').attr('class', 'lv-stack-lab');
    // The count and the price per license; the readout has the total.
    st.stackLabN = st.stackLab.append('tspan').attr('class', 'lv-stack-n');
    st.stackLabE = st.stackLab.append('tspan').attr('class', 'lv-stack-e').text(`at ${fmt.usd(st.price)} each`);
    if (g.narrow) {
      st.stackLab.attr('x', 0).attr('y', line2);
      st.stackLabE.attr('dx', '0.4em');
    } else {
      st.stackLab.attr('text-anchor', 'end');
      [st.stackLabN, st.stackLabE].forEach((t) => t.attr('x', 0));
      st.stackLabE.attr('dy', g.f * 1.45);  // the end label's line gap
    }

    // 6.2's trace: the curve the block's corner follows (under the end labels, whose halos keep them legible).
    st.traceG = A.append('g').attr('class', 'lv-trace-g').attr('opacity', 0);
    st.trace = st.traceG.append('path').attr('class', 'lv-trace');
    // One bead per slider setting, dropped as the pen passes it.
    st.beads = st.traceG.selectAll('circle.lv-bead').data(d3.range(MIN_N, MAX_N + 1)).join('circle').attr('class', 'lv-bead')
      .attr('cx', (N) => cornerAt(st, N)[0]).attr('cy', (N) => cornerAt(st, N)[1]).attr('r', 0);

    // The end of the wait: a rule from the label down through the axis, the bold week, and "no. 2,700".
    st.endG = A.append('g').attr('class', 'lv-end');
    st.endLine = st.endG.append('line').attr('class', 'lv-end-line');
    st.endTick = st.endG.append('text').attr('class', 'axis-t lv-axis-strong halo').attr('text-anchor', 'middle').attr('y', a.base + g.fa * 1.45);
    st.endName = st.endG.append('text').attr('class', 'label-lg halo').text(st.youText);
    st.endWait = st.endG.append('text').attr('class', 'lv-end-wait halo');

    // Lanes mode (6.3).
    st.lanesG = svg.append('g').attr('class', 'lv-lanes').attr('opacity', 0).style('display', 'none');
    drawLanes(ctx);

    // Dots and "you" (shared by both modes).
    st.dotsG = svg.append('g').attr('class', 'lv-dots');
    st.dots = st.dotsG.selectAll('circle').data(d3.range(st.nDots - 1)).join('circle')
      .attr('fill', oxblood);
    st.youG = svg.append('g').attr('class', 'lv-you');
    // The pen: the head of 6.2's line, and the chart's point once the block has morphed.
    st.penG = svg.append('g').attr('class', 'lv-pen-g').attr('opacity', 0);
    st.penG.append('circle').attr('class', 'lv-pen-halo').attr('r', Math.max(10, g.f * 0.75));
    st.penG.append('circle').attr('class', 'lv-pen').attr('r', Math.max(5.5, g.f * 0.42));
    st.mode = 'area';
    resize(ctx, s, 0);
    st.hitsG = svg.append('g').attr('class', 'lv-hits');
    st.laneHitsG = svg.append('g').attr('class', 'lv-hits lv-lane-hits');
  }

  /** Size the dots and the reader for spacing s (the dots' radius animates over dur). The reader's name is over the
   *  chart block's end; the lanes leave it unlabeled (their count says 2,700). */
  function resize(ctx, s, dur) {
    const st = ctx.state, Q = st.Q;
    if (st.curS === s) return;
    st.curS = s;
    const r = Q.radius(s);
    if (dur) st.dots.interrupt('r').transition('r').duration(dur).ease(d3.easeCubicInOut).attr('r', r);
    else st.dots.interrupt('r').attr('r', r);
    st.youG.selectAll('*').remove();
    Q.you(st.youG, s, st.oxblood);
  }

  function drawLanes(ctx) {
    const st = ctx.state, g = st.geo, Q = st.Q, D = ctx.data, lg = st.lanes;
    const T = D.theo, BS = D.licenses.braiding_sweetgrass;
    const G = st.lanesG;
    const ink = 'var(--ink)';
    const books = [
      { title: T.title, rest: '', gate: 'ticket', readers: 1 },
      { title: 'Braiding Sweetgrass', rest: ' (Seattle’s most-borrowed book)', gate: 'door', readers: 4 },
    ];
    lg.lanes.forEach((ln, i) => {
      const b = books[i];
      // The rule: a gate (ticket or open door) and its readers, over the rule in large type; one line on phones.
      if (g.narrow) {
        const ps = lg.pictS, py = ln.ruleBase - lg.fr * 0.35 - ps / 2;
        L.icon(G, b.gate, { x: 0, y: py, size: ps, stroke: ink, strokeWidth: 1.6 });
        d3.range(b.readers).forEach((k) => L.icon(G, 'person', { x: ps * 1.35 + k * ps, y: py, size: ps, stroke: ink, strokeWidth: 1.6 }));
        G.append('text').attr('class', 'lv-rule-t is-narrow').attr('x', ps * 1.35 + b.readers * ps + 8).attr('y', ln.ruleBase).text(RULES[i].join(' '));
      } else {
        const ps = lg.pictS, ruleH = ps + 8 + lg.fr * 2.1;
        const ry = ln.y + (lg.titleH + ln.h - ruleH) / 2;
        L.icon(G, b.gate, { x: 0, y: ry, size: ps, stroke: ink, strokeWidth: 1.6 });
        d3.range(b.readers).forEach((k) => L.icon(G, 'person', { x: ps * 1.35 + k * ps, y: ry, size: ps, stroke: ink, strokeWidth: 1.6 }));
        const t = G.append('text').attr('class', 'lv-rule-t').attr('y', ry + ps + 8 + lg.fr * 0.9);
        RULES[i].forEach((line, k) => t.append('tspan').attr('x', 0).attr('dy', k ? lg.fr * 1.1 : 0).text(line));
      }
      // The book, with the format mark; the parenthetical drops when it does not fit (the card says it too).
      const lab = L.formatLabel(G, 'E-audiobook', '', { x: lg.laneX, y: ln.titleBase, size: lg.iconSize, cls: 'label-lg' });
      const txt = Q.titled(lab.select('text'), b.title, b.rest);
      if (b.rest) {
        const rest = txt.selectAll('tspan').filter((d, k) => k === 1).attr('class', 'lv-paren');
        const node = lab.node();
        if (node.getBBox().width > lg.laneW) rest.remove();
      }
      // The lane: Theo's holds the dots; Braiding Sweetgrass's is open (dashed) and empty.
      G.append('rect').attr('class', i === 0 ? 'lv-lane' : 'lv-lane lv-lane-open').attr('x', lg.laneX).attr('y', ln.boxY)
        .attr('width', lg.laneW).attr('height', ln.h).attr('rx', Math.min(14, lg.pad * 1.2));
      // The count sits on the lane's last line: "2,700 waiting" under the dots, "0 waiting" on the same line.
      G.append('text').attr('class', 'label-strong').attr('x', lg.laneX + lg.pad).attr('y', ln.boxY + ln.h - lg.pad * 0.9)
        .text(i === 0 ? `${fmt.int(T.holds['E-audiobook'])} waiting` : '0 waiting');
    });
    // Braiding Sweetgrass's loans head its lane, in the large type.
    const bl = lg.lanes[1];
    const loans = G.append('text').attr('x', lg.laneX + lg.pad).attr('y', bl.boxY + lg.pad + lg.fr * 0.85);
    loans.append('tspan').attr('class', 'lv-loans-n').text(`${fmt.int(BS.checkouts)} loans`);
    const period = loans.append('tspan').attr('class', 'muted').attr('dx', '0.6em').text(BS.period);
    if (loans.node().getComputedTextLength() > lg.laneW - 2 * lg.pad) {
      period.attr('x', lg.laneX + lg.pad).attr('dx', 0).attr('dy', lg.fr * 1.05);
    }
    G.append('line').attr('class', 'lv-sep').attr('x1', 0).attr('x2', g.W).attr('y1', lg.sepY).attr('y2', lg.sepY);
    const kg = G.append('g').attr('transform', `translate(${lg.keyPos.x},${lg.keyPos.y})`);
    Q.key(kg, lg.s);
  }

  /* ---------- States ---------- */
  function setArea(ctx, N, opts = {}) {
    const st = ctx.state, g = st.geo, a = st.area;
    const dur = ctx.dur(opts.dur || 0);
    const stagger = !ctx.reduced && opts.stagger ? opts.stagger : 0;
    const ease = opts.ease || d3.easeCubicInOut;
    const lay = areaLayout(st, N), m = lay.m, s = a.s;
    st.lay = lay;
    resize(ctx, s, dur);
    const span = Math.max(1, a.x1 - a.xs);
    moveDots(ctx, lay.slots, dur, stagger ? (id) => ((lay.slots[id].x - a.xs) / span) * stagger : null, ease);
    const tr = (sel) => (dur ? sel.interrupt().transition().duration(dur).ease(ease) : sel.interrupt());

    // Tickets: one per 10 licenses, in the block's rows.
    const th = Math.max(2, s - Math.max(1.5, s * 0.18)), twi = Math.max(2, a.tw - Math.max(1.5, s * 0.22));
    const tk = st.ticketsG.selectAll('g.lv-ticket').data(lay.tickets, (d) => d.id);
    tk.exit().interrupt().transition().duration(dur * 0.5).attr('opacity', 0).remove();
    tk.enter().append('g').attr('class', 'lv-ticket').attr('opacity', 0).each(function (d) {
      const t = d3.select(this);
      t.append('rect').attr('class', 'lv-ticket-body').attr('rx', Math.min(2, th / 4)).attr('x', d.x).attr('y', d.y).attr('height', th);
      t.append('line').attr('class', 'lv-ticket-perf');
    }).merge(tk).each(function (d) {
      const t = d3.select(this), w = Math.max(1.5, twi * d.frac);
      tr(t.select('rect')).attr('x', d.x).attr('y', d.y + (s - th) / 2).attr('width', w).attr('height', th);
      tr(t.select('line')).attr('x1', d.x + twi * 0.68).attr('x2', d.x + twi * 0.68).attr('y1', d.y + (s - th) / 2 + 1.5).attr('y2', d.y + (s + th) / 2 - 1.5)
        .attr('opacity', d.frac > 0.75 && twi >= 9 ? 1 : 0);
      tr(t).attr('opacity', 1);
    });

    // The licenses' labels: beside the stack's top (wide), or one line under the axis (phones).
    st.stackLabN.text(`${fmt.int(m.licenses)} licenses`);
    if (!g.narrow) {
      const lx = lay.stackL - Math.max(10, g.f * 0.8);
      const ly = Math.min(lay.top + g.fl * 0.8, a.base - g.fl * 0.2 - g.f * 1.45);
      tr(st.stackLab).attr('transform', `translate(${lx},${ly})`);
    }

    // The end of the wait. The name and wait sit over the block's end; near the right edge they turn to end there.
    const labW = Math.max(g.youW, L.measure(st.svg, `waits about ${MAX_N * st.weeksPerLoan} weeks`, ''));
    const toEnd = lay.xe + 8 + labW > g.W;
    const tx = toEnd ? lay.xe - 8 : lay.xe + 8, anchor = toEnd ? 'end' : 'start';
    const topY = st.chart ? cornerAt(st, N)[1] : lay.top;
    // In the chart the point is the pen, larger than a dot, so the labels clear its halo.
    let yName = Math.max(a.top0 + g.fl * 0.9, topY - g.f * 1.45 - 12 - (st.chart ? Math.max(10, g.f * 0.75) * 0.6 : 0));
    // With 6.2's trace on and the labels turned left, lift them over the curve (it rises to their left).
    if (st.traceOn && toEnd) {
      const nLeft = Math.max(MIN_N, (tx - labW - a.xs) / (st.weeksPerLoan * a.pxw));
      yName = Math.min(yName, cornerAt(st, nLeft)[1] - g.f * 1.45 - 10);
    }
    st.endWait.text(`waits about ${m.weeks} weeks`);
    st.endTick.text(m.weeks);
    tr(st.endName).attr('x', tx).attr('y', yName).attr('text-anchor', anchor);
    tr(st.endWait).attr('x', tx).attr('y', yName + g.f * 1.45).attr('text-anchor', anchor);
    tr(st.endLine).attr('x1', lay.xe).attr('x2', lay.xe).attr('y1', yName - g.fl * 0.8).attr('y2', a.base + 8);
    tr(st.endTick).attr('x', lay.xe);
    st.tickLabels.attr('opacity', (w) => (Math.abs(a.xs + w * a.pxw - lay.xe) < g.fa * 2.2 ? 0 : 1));

    // 6.2: a dashed outline keeps the reference rule's shape (taller and half as long at 5 per license).
    const ghost = opts.ghost && N !== REF_N;
    if (ghost) {
      const ref = areaLayout(st, REF_N);
      st.ghostBlock.attr('x', a.xs).attr('y', ref.top).attr('width', ref.xe - a.xs).attr('height', a.base - ref.top);
      st.ghostStack.attr('x', ref.stackL).attr('y', ref.top).attr('width', a.stackR - ref.stackL).attr('height', a.base - ref.top);
      st.ghostText.attr('x', ref.xe + 8).attr('y', ref.top + 2).attr('text-anchor', 'start');
    }
    st.ghostG.interrupt().transition().duration(dur ? dur * 0.6 : 0).delay(ghost && dur ? dur * 0.5 : 0).attr('opacity', ghost ? 1 : 0);

    // Hover (pointer-only): the stack and the block.
    const lastCol = lay.slots[st.nDots - 1].c;
    const hitData = [
      { id: 'stack', x: lay.stackL - 2, y: lay.top - 2, w: a.stackR - lay.stackL + 4, h: a.base - lay.top + 2,
        html: `<div class="tt-title">Licenses, ${m.N} people per license</div>` +
          `<div class="tt-row"><span>Licenses</span><strong>${fmt.int(m.licenses)}</strong></div>` +
          `<div class="tt-row"><span>Cost at ${fmt.usd(st.price)} each</span><strong>${usd0(m.cost)}</strong></div>` },
      { id: 'block', x: a.xs - 2, y: lay.top - 2, w: (lastCol + 1) * lay.sh.px + 4, h: a.base - lay.top + 2,
        html: `<div class="tt-title">The queue, ${m.N} people per license</div>` +
          `<div class="tt-row"><span>People waiting</span><strong>${fmt.int(st.people)}</strong></div>` +
          `<div class="tt-row"><span>Last served, about</span><strong>${m.weeks} weeks</strong></div>` },
    ];
    const hits = st.hitsG.selectAll('rect').data(hitData, (d) => d.id).join('rect').attr('class', 'lv-hit')
      .attr('x', (d) => d.x).attr('y', (d) => d.y).attr('width', (d) => d.w).attr('height', (d) => d.h).attr('rx', 3);
    Story.bindTip(hits, (d) => d.html);
    bindHover(hits);
    st.hitsG.style('display', st.chart ? 'none' : null);
    st.laneHitsG.style('display', 'none').selectAll('rect').remove();
    updateChart(ctx, N, tr);
  }

  /** Hover wash on a hit target: real pointer movement only (a row sliding under a resting cursor during a
   *  scroll gets synthetic enter/over events, never a movement), so the clicker never leaves a stale wash. */
  function bindHover(sel) {
    return sel
      .on('pointermove.hl', function (ev) {
        if (ev.pointerType !== 'touch' && (ev.movementX || ev.movementY)) d3.select(this).classed('is-hover', true);
      })
      .on('pointerleave.hl', function () { d3.select(this).classed('is-hover', false); });
  }

  function moveDots(ctx, target, dur, delayOf, ease = d3.easeCubicInOut) {
    const st = ctx.state;
    const n = st.nDots, you = n - 1;
    st.pos = target;
    if (!dur) {
      st.dots.interrupt().attr('cx', (id) => target[id].x).attr('cy', (id) => target[id].y);
      st.youG.interrupt().attr('transform', `translate(${target[you].x},${target[you].y})`);
      return;
    }
    st.dots.interrupt().transition().duration(dur).delay(delayOf ? (id) => delayOf(id) : 0).ease(ease)
      .attr('cx', (id) => target[id].x).attr('cy', (id) => target[id].y);
    const yp = target[you];
    st.youG.interrupt().transition().duration(dur).delay(delayOf ? delayOf(you) : 0).ease(ease)
      .attr('transform', `translate(${yp.x},${yp.y})`);
  }

  /** Chart mode (6.1-6.2) or lanes mode (6.3). Into 6.3 the lanes' boxes, titles, and key appear almost at once
   *  (lanesDelay), so the dots always fly into a visible destination. */
  function showArea(ctx, on, dur, lanesDelay) {
    const st = ctx.state;
    st.mode = on ? 'area' : 'lanes';
    st.controls.classList.toggle('is-hidden', !on);
    st.controls.toggleAttribute('inert', !on);
    st.areaG.interrupt().transition().duration(dur).delay(on ? dur * 0.4 : 0).attr('opacity', on ? 1 : 0);
    if (on) st.lanesG.interrupt().transition().duration(dur * 0.6).attr('opacity', 0).on('end', function () { d3.select(this).style('display', 'none'); });
    else st.lanesG.style('display', null).interrupt().transition().duration(dur * 1.4).delay(lanesDelay === undefined ? dur * 0.5 : lanesDelay).attr('opacity', 1);
    if (dur === 0) {
      st.areaG.attr('opacity', on ? 1 : 0); st.lanesG.attr('opacity', on ? 0 : 1).style('display', on ? 'none' : null);
    }
  }

  function setLanes(ctx, dur) {
    const st = ctx.state, lg = st.lanes;
    resize(ctx, lg.s, dur);
    const target = assign(st.pos, lg.slots);
    const n = st.nDots;
    moveDots(ctx, target, dur, ctx.reduced || !dur ? null : (id) => (id === n - 1 ? 260 : (lg.slots.indexOf(target[id]) / n) * 260));
    st.hitsG.style('display', 'none').selectAll('rect').remove();
    st.laneHitsG.style('display', null);
    const D = ctx.data, T = D.theo, BS = D.licenses.braiding_sweetgrass;
    const data = [
      { i: 0, html: `<div class="tt-title"><em>${T.title}</em>, e-audiobook</div>` +
        `<div class="tt-row"><span>People waiting</span><strong>${fmt.int(T.holds['E-audiobook'])}</strong></div>` +
        `<div class="tt-row"><span>License</span><strong>Standard</strong></div>` +
        `<div class="tt-row"><span>Price, ${T.license_months} months</span><strong>${fmt.usd(T.price['E-audiobook'])}</strong></div>` },
      { i: 1, html: `<div class="tt-title"><em>Braiding Sweetgrass</em>, e-audiobook</div>` +
        `<div class="tt-row"><span>Loans, Jan-Nov 2025</span><strong>${fmt.int(BS.checkouts)}</strong></div>` +
        `<div class="tt-row"><span>People waiting</span><strong>0</strong></div>` +
        `<div class="tt-row"><span>License</span><strong>${BS.model}</strong></div>` },  // its name: Always Available
    ];
    const hits = st.laneHitsG.selectAll('rect').data(data).join('rect').attr('class', 'lv-hit lv-lane-hit')
      .attr('x', lg.laneX).attr('y', (d) => lg.lanes[d.i].boxY).attr('width', lg.laneW).attr('height', (d) => lg.lanes[d.i].h).attr('rx', Math.min(14, lg.pad * 1.2));
    Story.bindTip(hits, (d) => d.html);
    bindHover(hits);
  }

  /* ---------- 6.2's trace ---------- */
  /** The block's top-right corner at rule N, unrounded: x is the wait, y the height the 270 dots fill at that wait
   *  (the drawn block rounds to whole rows, so its corner sits within half a dot of this line). */
  function cornerAt(st, N) {
    const a = st.area;
    return [a.xs + N * st.weeksPerLoan * a.pxw, a.base - (st.nDots / (N * a.pc)) * a.s];
  }

  /** The trace's path from 2 per license up to rule u, in the current layout. */
  function tracePath(st, u) {
    const pts = [];
    for (let N = MIN_N; N < u; N += 0.1) pts.push(cornerAt(st, N));
    pts.push(cornerAt(st, u));
    return d3.line()(pts);
  }

  /** Switch the plot between the block's layout (after the stack) and the chart's (full width), and move every mark
   *  that hangs on the weeks scale with tr; setArea then moves the rest (the end labels, the area, the point). */
  function placeX(ctx, chart, tr) {
    const st = ctx.state, a = st.area, L2 = chart ? a.chart : a.block;
    a.xs = L2.xs; a.pxw = L2.pxw;
    const X = (w) => a.xs + w * a.pxw;
    tr(st.xAxisLine).attr('x1', a.xs);
    tr(st.xTicks).attr('x1', X).attr('x2', X);
    tr(st.tickLabels).attr('x', X);
    tr(st.gridH).attr('x1', a.xs);
    tr(st.gridV).attr('x1', X).attr('x2', X);
    tr(st.yAxisLine).attr('x1', a.xs - 0.5).attr('x2', a.xs - 0.5);
    tr(st.yTickLabels).attr('x', a.xs - 8);
    tr(st.beads).attr('cx', (N) => cornerAt(st, N)[0]);
    tr(st.trace).attr('d', tracePath(st, st.traceU || MAX_N));
  }

  /** Draw the trace from 2 per license up to rule u (fractional while the sweep runs); drop the beads it has
   *  passed (popping them in when pop is set) and carry the pen at its head. */
  function traceTo(st, u, pop) {
    const head = cornerAt(st, u);
    st.traceU = u;
    st.trace.interrupt('x').attr('d', tracePath(st, u));
    const r = Math.max(2.5, st.geo.f * 0.2);
    st.beads.each(function (N) {
      const on = N <= u + 1e-6, b = d3.select(this);
      if (on === !!this.__on) return;
      this.__on = on;
      if (on && pop) b.interrupt().attr('r', r * 2.6).transition().duration(260).ease(d3.easeBackOut).attr('r', r);
      else b.interrupt().attr('r', on ? r : 0);
    });
    if (st.sweeping) st.penG.attr('transform', `translate(${head[0]},${head[1]})`);
  }

  function showTrace(st, on, dur) {
    st.traceOn = on;
    st.traceG.interrupt().transition().duration(dur || 0).attr('opacity', on ? 1 : 0);
  }

  /** The cost axis and gridlines that 6.2 morphs into. The block's height was already licenses (rows of dots are
   *  licenses / 10 per dot / pc per row), and every license costs the same, so the axis only names a scale the
   *  chart already had, in dollars. */
  const costY = (st, usd) => st.area.base - (usd / st.price) * st.area.s / (st.Q.PER_DOT * st.area.pc);
  const usdAxis = (st, v) => (st.geo.narrow ? '$' + d3.format(',.0f')(v / 1000) + 'K' : usd0(v));
  function drawChart(ctx, every) {
    const st = ctx.state, a = st.area, g = st.geo, C = st.chartG;
    const k = a.s / (st.Q.PER_DOT * a.pc * st.price), maxD = model(st, MIN_N).cost;
    const stepD = [10000, 20000, 25000, 50000, 100000].find((v) => v * k >= g.fa * 2.6) || 100000;
    const lt = d3.range(stepD, maxD + 1, stepD).filter((v) => costY(st, v) >= a.top0 + g.fa);
    const yTop = Math.min(costY(st, maxD), lt.length ? costY(st, lt[lt.length - 1]) : a.base) - 4;  // up to the line's top (2 per license)
    const grid = C.append('g').attr('class', 'lv-grid-g');
    st.gridH = grid.selectAll('line.h').data(lt).join('line').attr('class', 'lv-gridline h')
      .attr('x1', a.xs).attr('x2', a.x1).attr('y1', (v) => costY(st, v)).attr('y2', (v) => costY(st, v));
    const wk = d3.range(every, a.maxWeeks + 0.01, every);
    st.gridV = grid.selectAll('line.v').data(wk).join('line').attr('class', 'lv-gridline v')
      .attr('x1', (w) => a.xs + w * a.pxw).attr('x2', (w) => a.xs + w * a.pxw).attr('y1', a.base).attr('y2', yTop);
    st.chartRect = C.append('rect').attr('class', 'lv-chart-area').attr('fill', st.oxblood);
    st.yAxisLine = C.append('line').attr('class', 'lv-axis-line').attr('x1', a.xs - 0.5).attr('x2', a.xs - 0.5).attr('y1', a.base + 0.5).attr('y2', yTop - 6);
    st.yTickLabels = C.selectAll('text.lv-ytick').data(lt).join('text').attr('class', 'axis-t lv-ytick').attr('text-anchor', 'end')
      .attr('x', a.xs - 8).attr('y', (v) => costY(st, v)).attr('dy', '0.35em').text((v) => usdAxis(st, v));
    // The title starts at the labels' left edge in the chart's layout (the only one it is seen in).
    C.append('text').attr('class', 'axis-t').attr('x', 0).attr('y', yTop - g.fa * 1.3).text('cost of licenses ↑');
    // The area's key replaces the dots' and tickets' key (they are gone): the shaded rectangle is the 2,700 people.
    // In the place of 6.1's first entry, its swatch the ticket's size, so the text starts where "= 10 licenses" did.
    const { kh, kw } = keyMarks(st);
    const ck = C.append('g').attr('transform', `translate(${a.key.x},${keyRow0(st)})`);
    ck.append('rect').attr('class', 'lv-chart-area').attr('fill', st.oxblood).attr('y', -kh / 2).attr('width', kw).attr('height', kh);
    ck.append('text').attr('x', kw + 8).attr('dy', '0.35em').text(`= the ${fmt.int(st.people)} people waiting`);
  }

  /** Keep the morphed chart's area (origin to the point) on rule N; the readout carries the cost itself. */
  function updateChart(ctx, N, tr) {
    const st = ctx.state, a = st.area, [px, py] = cornerAt(st, N);
    tr(st.chartRect).attr('x', a.xs).attr('y', py).attr('width', px - a.xs).attr('height', a.base - py);
    if (!st.sweeping) tr(st.penG).attr('transform', `translate(${px},${py})`);
  }

  /** Morph 6.2 into the chart (on) or back to the block (off): the dots fade into one shaded rectangle (the same
   *  2,700 people, licenses x weeks), the tickets give way to a cost axis and gridlines. Opacity changes use their
   *  own transition name, so setArea's moves never cut them short. */
  function setChart(ctx, on, dur) {
    const st = ctx.state;
    if (!!st.chart === on) return;
    st.chart = on;
    // The stack and its "at $89.99 each" go with the block, so the readout takes over the breakdown.
    st.ro.each.classList.toggle('is-off', !on);
    const fade = (sel, v, d = dur, delay = 0) => sel.interrupt('m').transition('m').duration(d).delay(delay).attr('opacity', v);
    // Once the chart has formed, a beat, then the plot widens to full width: a step of its own. Back to the block,
    // it narrows at once with the morph.
    if (st.widenT) { st.widenT.stop(); st.widenT = null; }
    const trX = (d) => (d ? (sel) => sel.interrupt('x').transition('x').duration(d).ease(d3.easeCubicInOut) : (sel) => sel.interrupt('x'));
    const widen = (d) => {
      st.widenT = null;
      placeX(ctx, true, trX(d));
      setArea(ctx, st.uiN, { dur: d });  // the end labels, the area, and the point, to the wider scale
    };
    if (!on) placeX(ctx, false, trX(dur));
    else if (dur) st.widenT = d3.timeout(() => { if (st.chart) widen(ctx.dur(SWEEP.widen)); }, dur + ctx.dur(SWEEP.beat));
    else widen(0);
    if (on) {
      fade(st.dotsG, 0, dur * 0.8, dur * 0.2);
      fade(st.youG, 0, dur * 0.5);
      fade(st.ticketsG, 0, dur * 0.6);
      fade(st.keyG, 0, dur * 0.5);
      fade(st.stackLab, 0, dur * 0.6);
      fade(st.chartG, 1, dur, dur * 0.25);
      fade(st.penG, 1, dur * 0.4);
      st.hitsG.style('display', 'none');  // the block's tooltips go with the block
    } else {
      [st.dotsG, st.youG, st.ticketsG, st.stackLab, st.keyG].forEach((sel) => fade(sel, 1, dur));
      fade(st.chartG, 0, dur * 0.6);
      st.hitsG.style('display', null);
    }
  }

  function showPen(st, on, dur) {
    st.penG.interrupt('m').transition('m').duration(dur || 0).attr('opacity', on ? 1 : 0);
  }

  /** 6.2: the slider glides from fromN back to 2, pauses, then runs to 20 (slow at the steep start, quick across the
   *  middle, settling at the end) while a pen draws the line through the block's corner and drops a bead at every
   *  setting. The block moves one rule at a time, arriving at each rule as the pen reaches it. After a beat the block
   *  morphs into the chart. Moving the slider (or leaving the step) skips to the end. */
  function sweep(ctx, fromN) {
    const st = ctx.state, { glide, pause, run, hold, morph } = SWEEP;
    const ease = d3.easeSinInOut, span = MAX_N - MIN_N;
    // When the pen reaches each rule: the eased run, inverted by bisection.
    const inv = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (ease(m) < y) lo = m; else hi = m; } return (lo + hi) / 2; };
    const at = d3.range(span + 1).map((i) => run * inv(i / span));
    const tRun = glide + pause, tMorph = tRun + run + hold;
    st.sweeping = true;
    traceTo(st, MIN_N);
    showTrace(st, true, 0);  // before the first setArea, so the end labels clear the line
    showPen(st, true, 200);
    if (fromN !== MIN_N) setArea(ctx, MIN_N, { dur: glide });
    let shown = fromN, i = 0;
    const finish = (dur) => {
      timer.stop();
      st.sweeping = false;
      st.tween = null;
      traceTo(st, MAX_N);
      setUI(ctx, MAX_N);
      updateChart(ctx, MAX_N, (sel) => sel);
      setChart(ctx, true, dur);
    };
    const timer = d3.timer((el) => {
      if (el < glide) {
        const n = Math.round(fromN + (MIN_N - fromN) * (el / glide));
        if (n !== shown) setUI(ctx, (shown = n));
        return;
      }
      if (el >= tMorph) { finish(ctx.dur(morph)); return; }
      const t = Math.min(run, Math.max(0, el - tRun));
      const u = MIN_N + span * ease(t / run);
      traceTo(st, u, true);
      while (el >= tRun && i < span && t >= at[i]) {
        setArea(ctx, MIN_N + i + 1, { dur: at[i + 1] - at[i], ease: d3.easeLinear });
        i += 1;
      }
      const n = Math.round(u);
      if (n !== shown) setUI(ctx, (shown = n));
    });
    st.tween = { stop() { finish(ctx.dur(400)); } };
  }

  /* ---------- Descriptions and tables ---------- */
  function describeArea(ctx, N) {
    const st = ctx.state, m = model(st, N);
    ctx.describe(`The ${fmt.int(st.people)} e-audiobook holds for ${ctx.data.theo.title} at a rule of ${N} people per license, on a weeks axis from 0 to ${MAX_N * st.weeksPerLoan}. ` +
      `The ${fmt.int(m.licenses)} licenses, costing ${usd0(m.cost)}, stand as a stack of tickets before week 0; the people waiting form a block beside them, as tall as the stack, ` +
      `and the block ends where the last person, number ${fmt.int(st.people)}, is served: about ${m.weeks} weeks.` +
      (ctx.step === 1 ? ` A line traces the block's corner from ${MIN_N} to ${MAX_N} people per license: the people never change, so halving the wait doubles the licenses.` : ''));
  }

  function tableArea(ctx) {
    const st = ctx.state, D = ctx.data;
    ctx.table({
      title: `What a queue rule costs: ${D.theo.title}`,
      caption: `${fmt.int(st.people)} e-audiobook holds, ${fmt.usd(st.price)} per ${D.theo.license_months}-month license, ${D.theo.loan_days}-day loans, no early returns. Illustrative.`,
      columns: [
        { key: 'N', label: 'Per license' },
        { key: 'licenses', label: 'Licenses', format: (v) => fmt.int(v) },
        { key: 'cost', label: 'Cost', format: (v) => usd0(v) },
        { key: 'weeks', label: 'Wait (weeks)' },
      ],
      rows: () => TABLE_N.map((N) => model(st, N)),
      csv: 'data/cost.csv',
      note: `Wait: each license lends to one person per ${D.theo.loan_days}-day loan, so ${fmt.int(st.people)} people at N per license are served in N loans, about N x ${st.weeksPerLoan} weeks.`,
    });
  }

  function tableLanes(ctx) {
    const D = ctx.data, T = D.theo, BS = D.licenses.braiding_sweetgrass;
    ctx.table({
      title: 'Queues by license type',
      caption: 'E-audiobooks at The Seattle Public Library.',
      columns: [
        { key: 'title', label: 'Title' },
        { key: 'license', label: 'License' },
        { key: 'waiting', label: 'People waiting' },
        { key: 'loans', label: 'Loans' },
      ],
      rows: [
        { title: T.title, license: `Standard: one reader only, ${T.license_months} months, ${fmt.usd(T.price['E-audiobook'])}`, waiting: `${fmt.int(T.holds['E-audiobook'])} (${d3.timeFormat('%B %-d, %Y')(new Date(T.holds_date + 'T12:00:00'))})`, loans: '-' },
        { title: 'Braiding Sweetgrass', license: `${BS.model}: unlimited readers`, waiting: '0', loans: `${fmt.int(BS.checkouts)} (${BS.period}, renewals excluded)` },
      ],
      note: 'Sources: SPL’s Shelf Talk blog (June 30, 2026, and December 23, 2025); SPL Q1 2026 Levy Report. SPL does not publish what these licenses cost.',
    });
  }

  /* ---------- Scene ---------- */
  const scene = {
    init(ctx) {
      const st = ctx.state, D = ctx.data;
      st.Q = motif();
      st.people = D.theo.holds['E-audiobook'];
      st.price = D.theo.price['E-audiobook'];
      st.weeksPerLoan = D.theo.loan_days / 7;
      st.nDots = Math.round(st.people / st.Q.PER_DOT);
      st.youText = `no. ${fmt.int(st.people)}`; // the reader; "you" on the cards is the head of collections
      buildControls(ctx);
      // Measure the controls with their widest values (N = 2 and N = 20), so nothing below them can collide.
      st.ro.cost.textContent = usd0(model(st, MIN_N).cost);
      st.ro.each.textContent = `${fmt.int(model(st, MIN_N).licenses)} licenses × ${fmt.usd(st.price)}`;  // its room is kept while hidden
      // The readout keeps the width of its widest value (2 per license), so it never shifts as the slider moves.
      const ro = st.controls.querySelector('.lv-ro');
      ro.style.minWidth = Math.ceil(ro.getBoundingClientRect().width) + 'px';
      st.out.textContent = MAX_N;
      const svg = (st.svg = L.svg(ctx));
      st.geo = geometry(ctx, svg);
      st.area = areaGeometry(ctx, svg);
      // The lanes' dot size: as large as the motif allows, shrunk until both rows fit the height.
      let ls = Math.min(st.Q.MAX_STEP, (st.geo.W * (st.geo.narrow ? 0.96 : 0.62)) / 40);
      for (let i = 0; i < 40; i++) {
        st.lanes = laneGeometry(ctx, svg, ls);
        if (st.lanes.total <= st.geo.H - st.geo.bottom || ls < 6) break;
        ls *= 0.95;
      }
      drawStatic(ctx);
      st.pos = null;

      // Motion turned off mid-animation (M key or the system setting): jump to the end state at once.
      st.mo = new MutationObserver(() => {
        if (Story.reduced && (st.tween || performance.now() < (st.animUntil || 0))) {
          st.animUntil = 0;
          scene.render(ctx, ctx.step, -1);
        }
      });
      st.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    },

    render(ctx, step, prev) {
      const st = ctx.state;
      const anim = prev !== -1 && !ctx.reduced;
      stopTween(st);
      clearTimeout(st.descTimer);
      clearHover(st);
      st.animUntil = anim ? performance.now() + 1700 : 0;
      if (prev !== -1) { delete ctx.keep.userN; delete ctx.keep.userStep; }

      if (step <= 1) {
        let N = STEP_N[step];
        if (prev === -1 && ctx.keep.userN && ctx.keep.userStep === step) N = ctx.keep.userN;
        const fromN = st.uiN || STEP_N[0];
        if (!st.pos) st.pos = areaLayout(st, STEP_N[0]).slots.slice(); // first draw: dot k in line slot k
        showArea(ctx, true, anim ? ctx.dur(450) : 0);
        if (step === 0) setChart(ctx, false, anim ? ctx.dur(600) : 0);
        if (anim && step === 1 && prev === 0) {
          sweep(ctx, fromN);
        } else {
          if (step === 1) traceTo(st, MAX_N);
          showTrace(st, step === 1, anim ? ctx.dur(450) : 0);
          if (step === 0) showPen(st, false, anim ? ctx.dur(300) : 0);
          setUI(ctx, N);
          setArea(ctx, N, { dur: anim ? (prev === 2 ? 950 : 900) : 0, stagger: anim && prev !== 2 ? 200 : 0 });
          if (step === 1) setChart(ctx, true, anim ? ctx.dur(SWEEP.morph) : 0);
        }
        describeArea(ctx, N);
        tableArea(ctx);
      } else {
        if (!st.pos) st.pos = areaLayout(st, STEP_N[1]).slots.slice();
        setUI(ctx, STEP_N[1]); // the hidden slider holds 6.2's rule, so 6.3 is the same state however it is reached
        if (!anim && prev !== 1) { traceTo(st, MAX_N); showTrace(st, true, 0); setArea(ctx, STEP_N[1], { dur: 0 }); } // likewise the hidden chart (an instant jump)
        setChart(ctx, false, anim ? ctx.dur(300) : 0);  // the dots come back for the lanes
        showPen(st, false, anim ? ctx.dur(250) : 0);
        showArea(ctx, false, anim ? ctx.dur(400) : 0, anim ? 120 : 0);
        setLanes(ctx, anim ? ctx.dur(1000) : 0);
        const D = ctx.data, BS = D.licenses.braiding_sweetgrass;
        ctx.describe(`Two kinds of license. One license, one reader only: ${D.theo.title}, ${fmt.int(st.people)} people waiting in line. ` +
          `One license, unlimited readers: Braiding Sweetgrass, Seattle’s most-borrowed book, ${fmt.int(BS.checkouts)} loans from ${BS.period}, and nobody waiting.`);
        tableLanes(ctx);
      }
    },

    destroy(ctx) {
      const st = ctx.state;
      stopTween(st);
      if (st.widenT) st.widenT.stop();
      clearTimeout(st.descTimer);
      if (st.mo) st.mo.disconnect();
    },
  };
  Story.scene('levers', scene);

  /** Clear any hover wash (a step change never inherits the previous step's highlight). */
  function clearHover(st) { if (st.svg) st.svg.selectAll('.is-hover').classed('is-hover', false); }
})();
