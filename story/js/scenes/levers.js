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
 *        licenses and cost, and "no. 2,700 waits about N x 3 weeks" over the block's end. A native range input
 *        (2-20) and one readout: what the rule costs for all digital waitlists, 2027-2033 (queue buying on the
 *        central path, STORY_DATA.policy.queue, about half of digital spending at 10 per license, x 10 / N).
 *   6.2  The step itself animates N from 10 to 5 (so a clicker drives the demo): the block gets twice as tall and
 *        half as long, a dashed outline keeps the shape at 10, and the readout keeps its value at 10 underneath.
 *   6.3  The kind of license, the second control: two lanes. Theo of Golden: 2,700 waiting, one reader per license,
 *        "no. 2,700" at the end. Heated Rivalry: 0 waiting, an open door; its 7,207 loans are text, never dots.
 *        A note: Braiding Sweetgrass is also Always Available.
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
  const STEP_N = [10, 5];        // the scripted rule for steps 6.1 and 6.2 (card text)
  const REF_N = 10;              // the rule 6.2 compares against (its dashed outline and "at 10" readout)
  const TICKET_W = 1.45;         // a ticket's width, in dot spacings (a short card, wider than a dot)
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
    // Every waitlist: SPL-wide queue buying, 2027-2033, on the central path, at N instead of the reference rule.
    const all = st.queueSpend ? (st.queueSpend * st.queueBase) / N : null;
    return { N, licenses, cost: licenses * st.price, weeks: N * st.weeksPerLoan, all };
  }
  const usdM = (v) => '$' + d3.format('.1f')(v / 1e6) + 'M';
  const allText = (st, m) => (m.all == null ? '' : ` Same rule, all digital waitlists, ${st.years}: about ${usdM(m.all)}.`);
  const sentence = (st, m) => `${m.N} people per license: ${fmt.int(m.licenses)} licenses, ${usd0(m.cost)}, and the last person waits up to about ${m.weeks} weeks.` + allText(st, m);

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
          <div class="lv-track"><div class="lv-rail" aria-hidden="true"><span class="lv-fill"></span></div>
            <input type="range" class="lv-range" id="${id}" min="${MIN_N}" max="${MAX_N}" step="1" value="${STEP_N[0]}"></div>
          <div class="lv-scale" aria-hidden="true">${scale}</div>
        </div>
        ${st.queueSpend ? `<div class="lv-readouts" aria-hidden="true">
          <div class="lv-ro lv-ro-all"><span class="lv-ro-l">Same rule, all digital waitlists (${st.years})</span><span class="lv-ro-v" data-k="all"></span>
            <span class="lv-ro-was" data-k="was"></span></div>
        </div>` : ''}
      </div>`;
    // Before the chart in the DOM, so Tab from the card reaches the slider first (the svg is aria-hidden).
    ctx.graphic.insertBefore(wrap, ctx.viz);
    st.controls = wrap;
    st.range = wrap.querySelector('input');
    st.out = wrap.querySelector('.lv-n');
    st.ro = { all: wrap.querySelector('[data-k="all"]'), was: wrap.querySelector('[data-k="was"]') };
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
    if (st.ro.all) {
      st.ro.all.textContent = `~${usdM(m.all)}`;
      // On 6.2 the readout keeps the reference rule's value underneath, so the "$25 million more" can be read off it.
      const was = ctx.step === 1 && N !== REF_N;
      st.ro.was.textContent = `at ${REF_N} per license: ~${usdM(model(st, REF_N).all)}`;
      st.ro.was.classList.toggle('is-off', !was);
    }
  }

  function stopTween(st) { if (st.tween) { st.tween.stop(); st.tween = null; } }

  /** Place the controls over the top of the chart frame, then measure them. */
  function placeControls(ctx, left, top, width) {
    const st = ctx.state, viz = ctx.viz;
    const c = st.controls;
    c.style.left = viz.offsetLeft + left + 'px';
    c.style.top = viz.offsetTop + top + 'px';
    c.style.width = width + 'px';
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
    return { W, H, f, fl, fa, bottom, youW, narrow, fx: W * 0.02 };
  }

  /** The chart for 6.1-6.2: controls, then the key, then the end label's room, the block's room, and the axis. */
  function areaGeometry(ctx, svg) {
    const st = ctx.state, g = st.geo, Q = st.Q, W = g.W, H = g.H;
    const ctrlH = placeControls(ctx, 0, 0, W);
    const gapC = Math.round(Math.max(16, g.f * 1.3));
    const keyH = Math.round(Math.max(g.f * 1.9, 24));
    const endH = Math.round(g.fl * 1.35 + g.f * 1.45 + 8);     // "no. 2,700" over "waits about N weeks"
    const axisH = Math.round(g.fa * 1.6 + g.fa * 1.6 * (g.narrow ? 2 : 1) + 4);
    // The key sits in its own row under the axis, so the chart rides higher.
    const keyGap = Math.round(Math.max(8, g.f * 0.6));
    const base = H - g.bottom - keyH - keyGap - axisH;
    const keyY = base + axisH + keyGap + keyH / 2;
    const top0 = ctrlH + gapC;
    const avail = Math.max(40, base - (top0 + endH));
    const maxWeeks = MAX_N * st.weeksPerLoan;
    // Left column: the stack's labels (phones put them under the axis instead).
    const wide = model(st, MIN_N);
    const labW = g.narrow ? 0 : Math.ceil(Math.max(L.measure(svg, `${fmt.int(wide.licenses)} licenses`, 'label-lg'),
      L.measure(svg, usd0(wide.cost), ''), L.measure(svg, `at ${fmt.usd(st.price)} each`, '')) + Math.max(12, g.f));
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
    return { ctrlH, top0, keyY, base, avail, pxw, pc, s, tw: s * TICKET_W, labW, stackR, xs, x1: xs + maxWeeks * pxw, maxWeeks, gap };
  }

  /* Lanes for 6.3: Theo of Golden (2,700 waiting) and Heated Rivalry (0 waiting), then the Braiding Sweetgrass note. */
  function laneGeometry(ctx, svg, s) {
    const st = ctx.state, g = st.geo, Q = st.Q;
    const W = g.W, H = g.H;
    const pad = Math.max(8, s * 0.55);
    const gateW = Math.max(s * 1.9, g.f * 2.6);
    const laneX = Math.max(0, Math.min(g.fx, W * 0.02)), laneW = W - 2 * laneX;
    const dotsW = laneW - gateW - pad;
    const need = Q.labelOffset(s) + g.youW + 6;
    // Fewest rows, then the fullest last row that still leaves room for the "you" label: you are at the end.
    let per = Math.max(8, Math.floor(dotsW / s)), bestScore = -Infinity;
    for (let p = per; p >= 8; p--) {
      const rws = Math.ceil(st.nDots / p), last = st.nDots - (rws - 1) * p;
      if ((p - last) * s + s / 2 < need) continue;
      const score = -rws * 1000 + last;
      if (score > bestScore) { bestScore = score; per = p; }
    }
    const rows = Math.ceil(st.nDots / per);
    const laneH = rows * s + 2 * pad;
    const titleH = Math.round(g.fl * 1.45), subH = Math.round(g.f * 1.5), gapL = Math.round(Math.max(6, g.f * 0.5));
    const between = Math.round(Math.max(18, g.f * 1.9));
    const noteGap = Math.round(Math.max(14, g.f * 1.3));
    const lineH = g.f * 1.38;
    const noteIcon = Math.round(g.f * 1.2);
    const noteW = laneW - noteIcon - 10;
    const noteLines = wrapRich(svg, noteParts(ctx), noteW, '').length;
    const blockH = titleH + subH + gapL + laneH;
    const T = ctx.data.theo;
    const iconSize = Math.round(g.f * 1.3);
    const kw = Q.keyWidth(svg, s);
    const titleEnd = laneX + iconSize * 1.55 + 12 + L.measure(svg, `${T.title} · ${fmt.int(T.holds['E-audiobook'])} waiting`, 'label-lg');
    const keyOnTitle = titleEnd + 24 + kw <= laneX + laneW;
    const keyRowH = keyOnTitle ? 0 : Math.round(Math.max(g.f * 2, 2 * Q.radius(s) + 12));
    const total = keyRowH + 2 * blockH + between + noteGap + noteLines * lineH;
    const top0 = Math.max(0, (H - g.bottom - total) / 2);
    const top = top0 + keyRowH;
    const keyPos = keyOnTitle ? { x: laneX + laneW - kw, y: top + titleH * 0.72 - g.fl * 0.33 } : { x: laneX, y: top0 + keyRowH * 0.4 };
    const lanes = [0, 1].map((i) => {
      const y = top + i * (blockH + between);
      return { i, titleBase: y + titleH * 0.72, subBase: y + titleH + subH * 0.7, boxY: y + titleH + subH + gapL };
    });
    const slots = d3.range(st.nDots).map((j) => ({
      x: laneX + gateW + (j % per + 0.5) * s,
      y: lanes[0].boxY + pad + (Math.floor(j / per) + 0.5) * s,
    }));
    return { s, total, laneX, laneW, laneH, gateW, pad, per, rows, lanes, slots, noteY: lanes[1].boxY + laneH + noteGap, noteIcon, noteW, lineH, titleH, iconSize, keyPos };
  }

  function noteParts(ctx) {
    const B = ctx.data.licenses.braiding_sweetgrass;
    return [{ t: 'Braiding Sweetgrass', i: true }, { t: `, Seattle’s most-borrowed book of any format three years running, is also ${B.model}.` }];
  }

  /** Word-wrap rich text (italic runs) into lines of [{t, i}] no wider than `width`. */
  function wrapRich(svg, parts, width, cls) {
    const words = [];
    parts.forEach((p, pi) => {
      let space = pi === 0 || /^\s/.test(p.t);
      p.t.split(/(\s+)/).forEach((w) => {
        if (!w) return;
        if (/^\s+$/.test(w)) { space = true; return; }
        words.push({ t: w, i: !!p.i, sp: words.length > 0 && space });
        space = false;
      });
    });
    const probe = svg.append('text').attr('class', cls).attr('x', -9999).attr('y', -9999);
    const widthOf = (line) => {
      probe.text(null);
      line.forEach((w, k) => probe.append('tspan').attr('font-style', w.i ? 'italic' : null).text((k && w.sp ? ' ' : '') + w.t));
      return probe.node().getComputedTextLength();
    };
    const lines = [];
    let cur = [];
    words.forEach((w) => {
      const trial = cur.concat([w]);
      if (cur.length && widthOf(trial) > width) { lines.push(cur); cur = [w]; } else cur = trial;
    });
    if (cur.length) lines.push(cur);
    probe.remove();
    return lines;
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

    // Key: "[ticket] = 10 licenses  (dot) = 10 people waiting", under the axis at the chart's left edge.
    const key = A.append('g').attr('class', 'lv-key').attr('transform', `translate(0,${a.keyY})`);
    // Key marks are sized to the text, like slide 1's key, not to the chart's (smaller) dots.
    const ks = Math.max(s, Math.min(Q.MAX_STEP, g.f));
    const kh = ks * 0.72, kw = kh * TICKET_W;
    ticketCard(key, 0, -kh / 2, kw, kh);
    const tkText = key.append('text').attr('x', kw + 8).attr('dy', '0.35em').text('= 10 licenses');
    const kx = kw + 8 + tkText.node().getComputedTextLength() + Math.max(22, g.f * 1.6);
    Q.key(key.append('g').attr('transform', `translate(${kx},0)`), ks);

    // Weeks axis: fixed, from week 0 (not under the license stack, which is not on it) to the wait at 20 per license. Ticks every loan; labels every 12 weeks.
    const ax = (st.axisG = A.append('g').attr('class', 'lv-axis'));
    ax.append('line').attr('class', 'lv-axis-line').attr('x1', a.xs).attr('x2', a.x1 + 4).attr('y1', a.base + 0.5).attr('y2', a.base + 0.5);
    const every = [6, 12, 15, 30].find((w) => w * a.pxw >= g.fa * 3.2) || 30;
    const ticks = d3.range(0, a.maxWeeks + 0.01, st.weeksPerLoan);
    ax.selectAll('line.lv-tick').data(ticks).join('line').attr('class', 'lv-tick')
      .attr('x1', (w) => a.xs + w * a.pxw).attr('x2', (w) => a.xs + w * a.pxw)
      .attr('y1', a.base).attr('y2', (w) => a.base + (w % every === 0 ? 7 : 4));
    st.tickLabels = ax.selectAll('text.lv-tick-l').data(ticks.filter((w) => w % every === 0)).join('text').attr('class', 'axis-t lv-tick-l')
      .attr('text-anchor', 'middle').attr('x', (w) => a.xs + w * a.pxw).attr('y', a.base + g.fa * 1.45).text((w) => w);
    const line2 = a.base + g.fa * 1.45 + g.fa * 1.6;
    ax.append('text').attr('class', 'axis-t').attr('text-anchor', 'end').attr('x', a.x1 + 4).attr('y', line2).text('weeks waiting →');

    // The licenses: tickets, and their labels (left of the stack; under the axis on phones).
    st.ticketsG = A.append('g').attr('class', 'lv-tickets');
    st.stackLab = A.append('text').attr('class', 'lv-stack-lab');
    st.stackLabN = st.stackLab.append('tspan').attr('class', 'lv-stack-n');
    st.stackLabC = st.stackLab.append('tspan').attr('class', 'lv-stack-c');
    st.stackLabE = st.stackLab.append('tspan').attr('class', 'lv-stack-e');
    if (g.narrow) {
      st.stackLab.attr('x', 0).attr('y', line2);
      st.stackLabC.attr('dx', '0.4em');
    } else {
      st.stackLab.attr('text-anchor', 'end');
      [st.stackLabN, st.stackLabC, st.stackLabE].forEach((t) => t.attr('x', 0));
      st.stackLabC.attr('dy', g.fl * 1.3);
      st.stackLabE.attr('dy', g.f * 1.3);
    }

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
    st.mode = 'area';
    resize(ctx, s, 0);
    st.hitsG = svg.append('g').attr('class', 'lv-hits');
    st.laneHitsG = svg.append('g').attr('class', 'lv-hits lv-lane-hits');
  }

  /** Size the dots and the reader for spacing s (the dots' radius animates over dur). In the chart the reader's
   *  name is over the block's end, so the label beside the dot shows only in the lanes. */
  function resize(ctx, s, dur) {
    const st = ctx.state, Q = st.Q;
    if (st.curS === s) return;
    st.curS = s;
    const r = Q.radius(s);
    if (dur) st.dots.interrupt('r').transition('r').duration(dur).ease(d3.easeCubicInOut).attr('r', r);
    else st.dots.interrupt('r').attr('r', r);
    st.youG.selectAll('*').remove();
    Q.you(st.youG, s, st.oxblood);
    Q.youLabel(st.youG, s, st.youText).attr('opacity', st.mode === 'lanes' ? 1 : 0);
  }

  function drawLanes(ctx) {
    const st = ctx.state, g = st.geo, Q = st.Q, D = ctx.data, lg = st.lanes;
    const T = D.theo, HR = D.licenses.heated_rivalry;
    const G = st.lanesG;
    const iconSize = lg.iconSize;
    const titles = [
      { title: T.title, rest: ` · ${fmt.int(T.holds['E-audiobook'])} waiting`, sub: `One reader at a time per license: ${fmt.usd(T.price['E-audiobook'])} for ${T.license_months} months` },
      { title: 'Heated Rivalry', rest: ' · 0 waiting', sub: HR.model },
    ];
    lg.lanes.forEach((ln, i) => {
      const lab = L.formatLabel(G, 'E-audiobook', '', { x: lg.laneX, y: ln.titleBase, size: iconSize, cls: 'label-lg' });
      Q.titled(lab.select('text'), titles[i].title, titles[i].rest);
      G.append('text').attr('class', 'muted').attr('x', lg.laneX).attr('y', ln.subBase).text(titles[i].sub);
      G.append('rect').attr('class', 'lv-lane').attr('x', lg.laneX).attr('y', ln.boxY).attr('width', lg.laneW).attr('height', lg.laneH).attr('rx', Math.min(14, lg.pad * 1.2));
      // Gate: a license ticket for Theo (one reader at a time), an open door for Heated Rivalry.
      const gs = Math.min(lg.gateW * 0.62, lg.laneH * 0.42, 44);
      L.icon(G, i === 0 ? 'ticket' : 'door', { x: lg.laneX + (lg.gateW - gs) / 2 + lg.pad * 0.2, y: ln.boxY + lg.laneH / 2 - gs / 2, size: gs, stroke: 'var(--ink-2)', strokeWidth: 1.8 });
      G.append('line').attr('class', 'lv-gate').attr('x1', lg.laneX + lg.gateW).attr('x2', lg.laneX + lg.gateW)
        .attr('y1', ln.boxY + lg.pad).attr('y2', ln.boxY + lg.laneH - lg.pad);
    });
    // Heated Rivalry's loans: text, never dots (loans and holds are different units).
    const hr = lg.lanes[1];
    const tx = lg.laneX + lg.gateW + Math.max(14, lg.s * 0.8);
    const loans = G.append('text').attr('class', 'label-lg').attr('x', tx).attr('y', hr.boxY + lg.laneH / 2).attr('dy', '0.35em');
    loans.append('tspan').text(`${fmt.int(HR.checkouts)} loans`);
    loans.append('tspan').attr('class', 'lv-loans-rest').text(`, ${HR.period}`);
    // Note
    const lines = wrapRich(st.svg, noteParts(ctx), lg.noteW, '');
    L.icon(G, 'door', { x: lg.laneX, y: lg.noteY - lg.noteIcon * 0.05, size: lg.noteIcon, stroke: 'var(--ink-2)' });
    const note = G.append('text').attr('class', 'lv-note').attr('x', lg.laneX + lg.noteIcon + 10).attr('y', lg.noteY + g.f * 0.95);
    lines.forEach((line, li) => {
      line.forEach((w, k) => {
        const ts = note.append('tspan').attr('font-style', w.i ? 'italic' : null).text((k && w.sp ? ' ' : '') + w.t);
        if (k === 0) ts.attr('x', lg.laneX + lg.noteIcon + 10).attr('dy', li ? lg.lineH : 0);
      });
    });
    // Lanes key: the same unit key as the chart, on the Theo title row when it fits, else on its own row above.
    const kg = G.append('g').attr('transform', `translate(${lg.keyPos.x},${lg.keyPos.y})`);
    Q.key(kg, lg.s);
    // Fit check for the loans text: wrap the period onto a second line when the lane is narrow.
    if (loans.node().getComputedTextLength() > lg.laneX + lg.laneW - tx - 10) {
      loans.attr('dy', '-0.25em');
      loans.select('.lv-loans-rest').attr('x', tx).attr('dy', '1.25em').text(HR.period);
    }
  }

  /* ---------- States ---------- */
  function setArea(ctx, N, opts = {}) {
    const st = ctx.state, g = st.geo, a = st.area;
    const dur = ctx.dur(opts.dur || 0);
    const stagger = !ctx.reduced && opts.stagger ? opts.stagger : 0;
    const lay = areaLayout(st, N), m = lay.m, s = a.s;
    st.lay = lay;
    resize(ctx, s, dur);
    const span = Math.max(1, a.x1 - a.xs);
    moveDots(ctx, lay.slots, dur, stagger ? (id) => ((lay.slots[id].x - a.xs) / span) * stagger : null);
    const tr = (sel) => (dur ? sel.interrupt().transition().duration(dur).ease(d3.easeCubicInOut) : sel.interrupt());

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
    st.stackLabC.text(g.narrow ? `${usd0(m.cost)} at ${fmt.usd(st.price)} each` : usd0(m.cost));
    st.stackLabE.text(g.narrow ? '' : `at ${fmt.usd(st.price)} each`);
    if (!g.narrow) {
      const lx = lay.stackL - Math.max(10, g.f * 0.8);
      const ly = Math.min(lay.top + g.fl * 0.8, a.base - g.fl * 0.2 - g.f * 2.6);
      tr(st.stackLab).attr('transform', `translate(${lx},${ly})`);
    }

    // The end of the wait. The name and wait sit over the block's end; near the right edge they turn to end there.
    const yName = Math.max(a.top0 + g.fl * 0.9, lay.top - g.f * 1.45 - 12);
    const toEnd = lay.xe + 8 + Math.max(g.youW, L.measure(st.svg, `waits about ${MAX_N * st.weeksPerLoan} weeks`, '')) > g.W;
    const tx = toEnd ? lay.xe - 8 : lay.xe + 8, anchor = toEnd ? 'end' : 'start';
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
    st.hitsG.style('display', null);
    st.laneHitsG.style('display', 'none').selectAll('rect').remove();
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

  function moveDots(ctx, target, dur, delayOf) {
    const st = ctx.state;
    const n = st.nDots, you = n - 1;
    st.pos = target;
    if (!dur) {
      st.dots.interrupt().attr('cx', (id) => target[id].x).attr('cy', (id) => target[id].y);
      st.youG.interrupt().attr('transform', `translate(${target[you].x},${target[you].y})`);
      return;
    }
    st.dots.interrupt().transition().duration(dur).delay(delayOf ? (id) => delayOf(id) : 0).ease(d3.easeCubicInOut)
      .attr('cx', (id) => target[id].x).attr('cy', (id) => target[id].y);
    const yp = target[you];
    st.youG.interrupt().transition().duration(dur).delay(delayOf ? delayOf(you) : 0).ease(d3.easeCubicInOut)
      .attr('transform', `translate(${yp.x},${yp.y})`);
  }

  /** Chart mode (6.1-6.2) or lanes mode (6.3). Into 6.3 the lanes' boxes, titles, and key appear almost at once
   *  (lanesDelay), so the dots always fly into a visible destination. */
  function showArea(ctx, on, dur, lanesDelay) {
    const st = ctx.state;
    st.mode = on ? 'area' : 'lanes';
    st.controls.classList.toggle('is-hidden', !on);
    st.controls.toggleAttribute('inert', !on);
    st.youG.select('.q-you-label').interrupt().transition().duration(dur).delay(on ? 0 : dur * 0.8).attr('opacity', on ? 0 : 1);
    st.areaG.interrupt().transition().duration(dur).delay(on ? dur * 0.4 : 0).attr('opacity', on ? 1 : 0);
    if (on) st.lanesG.interrupt().transition().duration(dur * 0.6).attr('opacity', 0).on('end', function () { d3.select(this).style('display', 'none'); });
    else st.lanesG.style('display', null).interrupt().transition().duration(dur * 1.4).delay(lanesDelay === undefined ? dur * 0.5 : lanesDelay).attr('opacity', 1);
    if (dur === 0) {
      st.areaG.attr('opacity', on ? 1 : 0); st.lanesG.attr('opacity', on ? 0 : 1).style('display', on ? 'none' : null);
      st.youG.select('.q-you-label').attr('opacity', on ? 0 : 1);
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
    const D = ctx.data, T = D.theo, HR = D.licenses.heated_rivalry;
    const data = [
      { i: 0, html: `<div class="tt-title"><em>${T.title}</em>, e-audiobook</div>` +
        `<div class="tt-row"><span>People waiting</span><strong>${fmt.int(T.holds['E-audiobook'])}</strong></div>` +
        `<div class="tt-row"><span>License</span><strong>1 reader at a time</strong></div>` +
        `<div class="tt-row"><span>Price, ${T.license_months} months</span><strong>${fmt.usd(T.price['E-audiobook'])}</strong></div>` },
      { i: 1, html: `<div class="tt-title"><em>Heated Rivalry</em>, e-audiobook</div>` +
        `<div class="tt-row"><span>People waiting</span><strong>0</strong></div>` +
        `<div class="tt-row"><span>Loans, ${HR.period}</span><strong>${fmt.int(HR.checkouts)}</strong></div>` +
        `<div class="tt-row"><span>License</span><strong>${HR.model}</strong></div>` },
    ];
    const hits = st.laneHitsG.selectAll('rect').data(data).join('rect').attr('class', 'lv-hit lv-lane-hit')
      .attr('x', lg.laneX).attr('y', (d) => lg.lanes[d.i].boxY).attr('width', lg.laneW).attr('height', lg.laneH).attr('rx', Math.min(14, lg.pad * 1.2));
    Story.bindTip(hits, (d) => d.html);
    bindHover(hits);
  }

  /* ---------- Descriptions and tables ---------- */
  function describeArea(ctx, N) {
    const st = ctx.state, m = model(st, N);
    ctx.describe(`The ${fmt.int(st.people)} e-audiobook holds for ${ctx.data.theo.title} at a rule of ${N} people per license, on a weeks axis from 0 to ${MAX_N * st.weeksPerLoan}. ` +
      `The ${fmt.int(m.licenses)} licenses, costing ${usd0(m.cost)}, stand as a stack of tickets before week 0; the people waiting form a block beside them, as tall as the stack, ` +
      `and the block ends where the last person, number ${fmt.int(st.people)}, is served: about ${m.weeks} weeks.${allText(st, m)}`);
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
        ...(st.queueSpend ? [{ key: 'all', label: 'All digital waitlists', format: (v) => usdM(v) }] : []),
      ],
      rows: () => TABLE_N.map((N) => model(st, N)),
      csv: 'data/cost.csv',
      note: `Wait: each license lends to one person per ${D.theo.loan_days}-day loan, so ${fmt.int(st.people)} people at N per license are served in N loans, about N x ${st.weeksPerLoan} weeks.` +
        (st.queueSpend ? ` All digital waitlists: queue buying over ${st.years}, central path, 2023 costs, assuming ` +
        `${d3.format('.0%')(D.policy.queue.share_of_digital)} of digital spending fills holds (SPL, ${D.policy.queue.share_year}), scaled by ${st.queueBase} / N.` : ''),
    });
  }

  function tableLanes(ctx) {
    const D = ctx.data, T = D.theo, HR = D.licenses.heated_rivalry, BS = D.licenses.braiding_sweetgrass;
    ctx.table({
      title: 'Queues by license type',
      caption: 'E-audiobooks at The Seattle Public Library.',
      columns: [
        { key: 'title', label: 'Title' },
        { key: 'waiting', label: 'People waiting' },
        { key: 'license', label: 'License' },
        { key: 'loans', label: 'Loans' },
      ],
      rows: [
        { title: T.title, waiting: `${fmt.int(T.holds['E-audiobook'])} (${d3.timeFormat('%B %-d, %Y')(new Date(T.holds_date + 'T12:00:00'))})`, license: `One reader at a time, ${T.license_months} months, ${fmt.usd(T.price['E-audiobook'])}`, loans: '-' },
        { title: 'Heated Rivalry', waiting: '0', license: HR.model, loans: `${fmt.int(HR.checkouts)} (${HR.period})` },
        { title: 'Braiding Sweetgrass', waiting: '0', license: BS.model, loans: `${fmt.int(BS.checkouts)} (${BS.period})` },
      ],
      note: "Sources: SPL’s Shelf Talk blog (June 30, 2026, and December 23, 2025); SPL Q1 2026 Levy Report.",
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
      const Q = D.policy && D.policy.queue;
      st.queueSpend = Q ? Q.queue_spend.Central : null; // queue buying, all titles, 2027-2033, at the reference rule
      st.queueBase = Q ? Q.base_target : null;
      st.years = D.levy.years;
      buildControls(ctx);
      // Measure the controls with their widest values (N = 2 and N = 20), so nothing below them can collide.
      if (st.ro.all) { st.ro.all.textContent = `~${usdM(model(st, MIN_N).all)}`; st.ro.was.textContent = `at ${REF_N} per license: ~${usdM(model(st, REF_N).all)}`; }
      st.out.textContent = MAX_N;
      const svg = (st.svg = L.svg(ctx));
      st.geo = geometry(ctx, svg);
      st.area = areaGeometry(ctx, svg);
      // The lanes' dot size: as large as the motif allows, shrunk until both lanes and the note fit the height.
      let ls = Math.min(st.Q.MAX_STEP, (st.geo.W * 0.96) / 30);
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
        const ghost = step === 1;
        if (anim && step === 1 && prev === 0 && fromN !== N) {
          // The step drives the demo: the slider glides to 5 while the block grows taller and shorter.
          const total = 1300;
          setArea(ctx, N, { dur: 1100, stagger: 260, ghost });
          const steps = Math.abs(N - fromN), dir = Math.sign(N - fromN);
          let i = 0;
          st.tween = d3.interval(() => {
            i += 1;
            setUI(ctx, fromN + dir * i);
            if (i >= steps) stopTween(st);
          }, total / steps);
        } else {
          setUI(ctx, N);
          setArea(ctx, N, { dur: anim ? (prev === 2 ? 950 : 900) : 0, stagger: anim && prev !== 2 ? 200 : 0, ghost });
        }
        describeArea(ctx, N);
        tableArea(ctx);
      } else {
        if (!st.pos) st.pos = areaLayout(st, STEP_N[1]).slots.slice();
        setUI(ctx, STEP_N[1]); // the hidden slider holds 6.2's rule, so 6.3 is the same state however it is reached
        if (!anim && prev !== 1) setArea(ctx, STEP_N[1], { dur: 0, ghost: true }); // likewise the hidden chart (an instant jump)
        showArea(ctx, false, anim ? ctx.dur(400) : 0, anim ? 120 : 0);
        setLanes(ctx, anim ? ctx.dur(1000) : 0);
        const D = ctx.data, HR = D.licenses.heated_rivalry;
        ctx.describe(`Two lanes. ${D.theo.title}: ${fmt.int(st.people)} people waiting, one reader per license, number ${fmt.int(st.people)} at the end. Heated Rivalry: nobody waiting, because the library bought a year of unlimited access; ${fmt.int(HR.checkouts)} loans, ${HR.period}. Braiding Sweetgrass, Seattle’s top book three years running, is also ${D.licenses.braiding_sweetgrass.model}.`);
        tableLanes(ctx);
      }
    },

    destroy(ctx) {
      const st = ctx.state;
      stopTween(st);
      clearTimeout(st.descTimer);
      if (st.mo) st.mo.disconnect();
    },
  };
  Story.scene('levers', scene);

  /** Clear any hover wash (a step change never inherits the previous step's highlight). */
  function clearHover(st) { if (st.svg) st.svg.selectAll('.is-hover').classed('is-hover', false); }
})();
