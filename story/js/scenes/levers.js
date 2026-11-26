/* levers.js - scene 6, "Two levers on the wait" (side layout, 3 steps).
 *
 * The 2,700 e-audiobook holds for Theo of Golden, drawn with the hook's queue motif (window.StoryQueue, defined
 * in hook.js): 1 dot = 10 people waiting; the ringed last dot is the reader, labeled "no. 2,700" (after the
 * chair switch, "you" on the cards means the head of collections).
 *   5.1  The queue regrouped into licenses at N = 10 people per license. Each row is one 3-week loan round
 *        (licenses = ceil(2,700 / N) people served per round), so the depth of the queue is the wait; the
 *        columns are headed by license tickets (1 ticket = 10 licenses, the last one cut to the remainder,
 *        e.g., 14.3 tickets for 143 licenses). A native range input (2-20, with the Multnomah and Jacksonville
 *        peer marks) and always-visible readouts: licenses = ceil(2,700 / N), cost = licenses x $89.99, the
 *        last person waits up to about N x 3 weeks. Rows, week labels, tickets, and readouts agree at every N.
 *        A fourth readout, set apart, applies the rule to every queue at SPL: queue buying over 2027-2033
 *        on the central path (STORY_DATA.policy.queue, about half of digital spending at 10 per license) x 10 / N.
 *   5.2  The step itself animates N from 10 to 5 (so a clicker drives the demo): the back half of every
 *        column drops into a new band under a new row of tickets, and every queue's cost doubles.
 *   5.3  The second lever, the license: two lanes. Theo of Golden: 2,700 waiting, one reader per license,
 *        "no. 2,700" at the end. Heated Rivalry: 0 waiting, an open door; its 7,207 loans are text, never dots.
 *        A note: Braiding Sweetgrass is also Always Available.
 * A user's slider value lives in ctx.keep only until the next step change. Chart marks are pointer-only
 * (hover tooltips); the slider, the readouts, the description, and "Show the data" carry every value.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const Story = window.Story;
  const fmt = Story.fmt;

  const MIN_N = 2, MAX_N = 20;
  const STEP_N = [10, 5];        // the scripted rule for steps 5.1 and 5.2 (card text)
  const GB = 27;                 // license columns per band (270 dots / 10 = 27: one full band at N = 10)
  const TICKET_U = 1.45;         // ticket row height, in dot spacings
  const BAND_GAP_U = 1.15;       // gap between bands, in dot spacings
  const BALANCE = 0.55;          // 0 = top-aligned, 1 = scripted states centered (smaller dots)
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

  /* ---------- The queue arithmetic (the readouts are exact; dots are 10 people, tickets 10 licenses) ---------- */
  function model(st, N) {
    const licenses = Math.ceil(st.people / N);
    // Every queue: SPL-wide queue buying, 2027-2033, on the central path, at N instead of the reference rule.
    const all = st.queueSpend ? (st.queueSpend * st.queueBase) / N : null;
    return { N, licenses, cost: licenses * st.price, weeks: N * st.weeksPerLoan, rounds: Math.ceil(st.people / licenses), all };
  }
  const usdM = (v) => '$' + d3.format('.1f')(v / 1e6) + 'M';
  const allText = (st, m) => (m.all == null ? '' : ` Every queue at SPL, ${st.years}: about ${usdM(m.all)}.`);
  const sentence = (st, m) => `${m.N} people per license: ${fmt.int(m.licenses)} licenses, ${usd0(m.cost)}, and the last person waits up to about ${m.weeks} weeks.` + allText(st, m);

  /** Band structure for N, in units of the dot spacing. Rows are the model's exact loan rounds. */
  function bandShape(st, N) {
    const m = model(st, N), per = st.Q.PER_DOT;
    const G = Math.ceil(m.licenses / per);   // ticket columns (10 licenses each; the last may be partial)
    const C = m.rounds;                      // rows: rounds of 3-week loans
    const B = Math.ceil(G / GB);             // bands of up to 27 columns
    return { lic: m.licenses, G, C, B, units: B * (TICKET_U + C) + (B - 1) * BAND_GAP_U };
  }

  /** Slot positions for N, by exact loan round: dot k (people 10k+1 to 10k+10) is served in round
   *  floor(10k / licenses), so every row holds one round's people and the last person ("no. 2,700") is in
   *  the last round. Columns never exceed the G tickets (ceil(licenses / 10) dots per round at most). */
  function bandLayout(st, N) {
    const g = st.geo, s = g.s, n = st.nDots, per = st.Q.PER_DOT;
    const { lic, G, C, B } = bandShape(st, N);
    const bandH = (TICKET_U + C) * s;
    const bands = d3.range(B).map((b) => ({ b, g0: b * GB, g1: Math.min(G, (b + 1) * GB), y: g.y0 + b * (bandH + BAND_GAP_U * s) }));
    bands.forEach((bd) => { bd.cols = bd.g1 - bd.g0; bd.rowsY = bd.y + TICKET_U * s; });
    const slots = new Array(n);
    for (let k = 0; k < n; k++) {
      const cyc = Math.floor((per * k) / lic), grp = k - Math.ceil((cyc * lic) / per), b = Math.floor(grp / GB), col = grp % GB;
      slots[k] = { x: g.x0 + (col + 0.5) * s, y: bands[b].rowsY + (cyc + 0.5) * s, b, col, cyc };
    }
    // One ticket per 10 licenses; the last is cut to the remainder (143 licenses = 14 tickets and 3/10).
    const tickets = d3.range(G).map((grp) => {
      const b = Math.floor(grp / GB), col = grp % GB;
      const frac = grp === G - 1 ? (lic - per * (G - 1)) / per : 1;
      return { id: grp, x: g.x0 + (col + 0.5) * s, y: bands[b].y + TICKET_U * s * 0.42, frac };
    });
    // Wait labels on the left of each band: always the last round (strong: it is the readout's longest wait),
    // then the first, then every 5th (every round when there are at most 4), each only where it clears the
    // labels already placed by a line of axis text (small screens have rows smaller than the text).
    const minGap = Math.max(1, Math.ceil((g.fa * 1.05) / s));
    const axis = [];
    bands.forEach((bd) => {
      const rowsInBand = d3.range(C).filter((c) => slots.some((sl) => sl.b === bd.b && sl.cyc === c));
      const last = rowsInBand[rowsInBand.length - 1];
      const want = [last, rowsInBand[0]].concat(rowsInBand.filter((c) => C <= 4 || (c + 1) % 5 === 0));
      const shown = [];
      want.forEach((c) => { if (!shown.includes(c) && shown.every((x) => Math.abs(x - c) >= minGap)) shown.push(c); });
      shown.sort((a, b) => a - b).forEach((c) => {
        axis.push({ id: bd.b + ':' + c, b: bd.b, c, y: bd.rowsY + (c + 0.5) * s, text: String((c + 1) * st.weeksPerLoan), strong: c === last });
      });
    });
    const height = bands[B - 1].rowsY + C * s - g.y0;
    return { N, lic, G, C, B, bands, slots, tickets, axis, height };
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

  /* ---------- Controls: the native slider and the readouts (HTML, outside the aria-hidden .viz) ---------- */
  function buildControls(ctx) {
    const st = ctx.state, D = ctx.data;
    const wrap = document.createElement('div');
    wrap.className = 'viz-controls lv-controls';
    const id = 'lv-range';
    const pos = (v) => (v - MIN_N) / (MAX_N - MIN_N);
    const peers = (D.peers || []).map((p) => ({ name: p.library.split(' ')[0], low: p.low, high: p.high, scope: p.scope }));
    const marks = peers.map((p) => p.low === p.high
      ? `<span class="lv-tick" style="--f:${pos(p.low)}"></span>`
      : `<span class="lv-band" style="--f0:${pos(p.low)};--f1:${pos(p.high)}"></span>`).join('');
    const scale = [`<span class="lv-sc lv-sc-min" style="--f:0">${MIN_N}</span>`, `<span class="lv-sc lv-sc-max" style="--f:1">${MAX_N}</span>`]
      .concat(peers.map((p, i) => {
        const txt = p.low === p.high ? `${p.name} ${p.low}` : `${p.name} ${p.low}-${p.high}`;
        // Peer names sit on either side of the boundary between their marks, so they never collide.
        return i === 0 ? `<span class="lv-sc lv-peer lv-peer-end" style="--f:${pos(p.high)}">${txt}</span>`
          : `<span class="lv-sc lv-peer lv-peer-start" style="--f:${pos(p.low)}">${txt}</span>`;
      })).join('');
    wrap.innerHTML = `
      <div class="lv-grid">
        <div class="lv-input">
          <div class="lv-head"><label class="lv-label" for="${id}">People waiting per license</label><output class="lv-n" for="${id}" aria-hidden="true"></output></div>
          <div class="lv-track"><div class="lv-rail" aria-hidden="true">${marks}<span class="lv-fill"></span></div>
            <input type="range" class="lv-range" id="${id}" min="${MIN_N}" max="${MAX_N}" step="1" value="${STEP_N[0]}"></div>
          <div class="lv-scale" aria-hidden="true">${scale}</div>
        </div>
        <div class="lv-readouts">
          <div class="lv-ro"><span class="lv-ro-l">Licenses needed</span><span class="lv-ro-v" data-k="lic"></span></div>
          <div class="lv-ro"><span class="lv-ro-l">Cost at ${fmt.usd(st.price)} each</span><span class="lv-ro-v" data-k="cost"></span></div>
          <div class="lv-ro"><span class="lv-ro-l">Longest wait, about</span><span class="lv-ro-v" data-k="wait"></span></div>
          ${st.queueSpend ? `<div class="lv-ro lv-ro-all"><span class="lv-ro-l">Every queue, ${st.years}</span><span class="lv-ro-v" data-k="all"></span></div>` : ''}
        </div>
      </div>`;
    // Before the chart in the DOM, so Tab from the card reaches the slider first (the svg is aria-hidden).
    ctx.graphic.insertBefore(wrap, ctx.viz);
    st.controls = wrap;
    st.range = wrap.querySelector('input');
    st.out = wrap.querySelector('.lv-n');
    st.ro = { lic: wrap.querySelector('[data-k="lic"]'), cost: wrap.querySelector('[data-k="cost"]'), wait: wrap.querySelector('[data-k="wait"]'),
      all: wrap.querySelector('[data-k="all"]') };
    st.range.addEventListener('input', () => {
      const N = Math.round(+st.range.value);
      stopTween(st);
      ctx.keep.userN = N;
      ctx.keep.userStep = ctx.step;
      setUI(ctx, N);
      setBands(ctx, N, { dur: 480 });
      // aria-valuetext already speaks the result; the chart description follows once the reader stops.
      clearTimeout(st.descTimer);
      st.descTimer = setTimeout(() => { if (ctx.step <= 1) describeBands(ctx, N); }, DESCRIBE_MS);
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
    st.ro.lic.textContent = fmt.int(m.licenses);
    st.ro.cost.textContent = usd0(m.cost);
    st.ro.wait.textContent = `${m.weeks} weeks`;
    if (st.ro.all) st.ro.all.textContent = usdM(m.all);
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
    // Keep the queue (and the "no. 2,700" label) above the "Show the data" button in the graphic's corner.
    if (!ctx.graphic.querySelector(':scope > .data-btn')) ctx.table({ title: 'Two levers', columns: [], rows: [] });
    const btn = ctx.graphic.querySelector(':scope > .data-btn');
    const br = btn ? btn.getBoundingClientRect() : null;
    const reserve = br && br.height ? Math.max(0, ctx.viz.getBoundingClientRect().bottom - br.top) + 6 : 0;
    const bottom = Math.max(narrow ? 36 : 46, reserve);
    const f = Q.fontPx(svg, ''), fl = Q.fontPx(svg, 'label-lg'), fa = Q.fontPx(svg, 'axis-t');
    const youW = L.measure(svg, st.youText, 'label-lg');
    const axisW = Math.ceil(Math.max(L.measure(svg, 'weeks', 'axis-t'), L.measure(svg, '60', 'axis-t lv-axis-strong')) + Math.max(10, f * 0.8));

    // Worst case and scripted cases over the slider range, in dot spacings.
    let worst = 0;
    for (let N = MIN_N; N <= MAX_N; N++) worst = Math.max(worst, bandShape(st, N).units);
    const design = Math.max(...STEP_N.map((N) => bandShape(st, N).units));

    // Width: axis + 27 columns + room for the reader's label ("no. 2,700") beyond the last column.
    const rightFor = (s) => Q.labelOffset(s) - s / 2 + youW + 6;
    let s = Q.MAX_STEP;
    for (let i = 0; i < 3; i++) s = Math.min(Q.MAX_STEP, (W - axisW - rightFor(s)) / GB);

    // Key row: "[ticket] = 10 licenses  (dot) = 10 people waiting", and the honesty chip right-aligned on the
    // same row when it fits, else on a second row (so it never sits on the tickets).
    const { w: chipW, h: chipH } = L.measureChip(svg, 'illustrative');
    const tkTextW = L.measure(svg, '= 10 licenses', '');
    const keyWFor = (sv) => sv * 0.86 + 6 + tkTextW + Math.max(22, f * 1.6) + Q.keyWidth(svg, sv);
    const rowH = Math.round(Math.max(f * 2.1, 26));
    const twoRowsFor = (sv) => keyWFor(sv) + 16 + chipW > GB * sv;
    const keyHFor = (sv) => (twoRowsFor(sv) ? rowH + chipH + 6 : rowH);
    // Controls take the frame's width, but never less than the readouts' natural width: in a short, wide box (the
    // caption layout) the height sizes the dots, and a frame that narrow would run the four readouts together.
    // Measure them, then fit the bands below (two passes: wrapping depends on width).
    st.controls.style.width = 'max-content';
    const ctrlNat = Math.ceil(st.controls.offsetWidth);
    const ctrlW = (fw) => Math.min(W, Math.max(fw, ctrlNat));
    const gapC = Math.round(Math.max(18, f * 1.5)), gapK = Math.round(Math.max(10, f * 0.9));
    let frameW, x0, ctrlH, offset = 0, keyH = keyHFor(s);
    for (let pass = 0; pass < 2; pass++) {
      keyH = keyHFor(s);
      frameW = Math.min(W, axisW + GB * s + rightFor(s));
      ctrlH = placeControls(ctx, Math.max(0, (W - ctrlW(frameW)) / 2), 0, ctrlW(frameW));
      const fixed = ctrlH + gapC + keyH + gapK;
      const avail = H - bottom - fixed;
      const sH = (avail * (1 - BALANCE / 2)) / (worst - (BALANCE * design) / 2);
      s = Math.max(5, Math.min(s, sH));
      offset = Math.max(0, Math.min((BALANCE * (avail - design * s)) / 2, avail - worst * s));
    }
    keyH = keyHFor(s);
    frameW = Math.min(W, axisW + GB * s + rightFor(s));
    const fx = Math.max(0, (W - frameW) / 2);
    ctrlH = placeControls(ctx, Math.max(0, (W - ctrlW(frameW)) / 2), offset, ctrlW(frameW));
    x0 = fx + axisW;
    const keyY = offset + ctrlH + gapC + rowH / 2;
    const y0 = offset + ctrlH + gapC + keyH + gapK;
    return { W, H, s, r: Q.radius(s), f, fl, fa, x0, fx, frameW, axisW, y0, keyY, keyH, rowH, chipTwoRows: twoRowsFor(s), chipH, bottom, youW, narrow };
  }

  /* Lanes for 5.3: Theo of Golden (2,700 waiting) and Heated Rivalry (0 waiting), then the Braiding Sweetgrass note. */
  function laneGeometry(ctx, svg) {
    const st = ctx.state, g = st.geo, Q = st.Q, s = g.s;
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
    const keyRowH = keyOnTitle ? 0 : Math.round(Math.max(g.f * 2, 2 * g.r + 12));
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
    return { laneX, laneW, laneH, gateW, pad, per, rows, lanes, slots, noteY: lanes[1].boxY + laneH + noteGap, noteIcon, noteW, lineH, titleH, iconSize, keyPos };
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
  /** Horizontal extent [x0, x1] of ticketGlyph(size) around its center (the icon's path spans 3-21 of 24). */
  const ticketExtent = (size) => (size >= 15 ? [-size * 0.375, size * 0.375] : [-size * 0.45, size * 0.45]);
  /** Half the height of the ticket's body (the icon's body spans 7-17 of 24). */
  const ticketHalfH = (size) => (size >= 15 ? size * (5 / 24) : size * 0.28);
  /** A license ticket centered on (0, 0): the shared ticket icon, or a plain card when it is too small for notches. */
  function ticketGlyph(parent, size) {
    if (size >= 15) {
      return L.icon(parent, 'ticket', { x: -size / 2, y: -size / 2, size, stroke: 'var(--ink-2)', strokeWidth: size >= 22 ? 1.6 : 1.35 });
    }
    const w = size * 0.9, h = size * 0.56;
    return parent.append('rect').attr('class', 'lv-ticket-mini').attr('x', -w / 2).attr('y', -h / 2).attr('width', w).attr('height', h)
      .attr('rx', 1.2).attr('fill', 'var(--surface)').attr('stroke', 'var(--ink-2)').attr('stroke-width', 1.1);
  }

  function drawStatic(ctx) {
    const st = ctx.state, g = st.geo, Q = st.Q, svg = st.svg, s = g.s;
    const aqua = ctx.color('E-audiobook');

    // Bands mode: key row, wait axis, tickets.
    st.bandsG = svg.append('g').attr('class', 'lv-bands');
    const key = st.bandsG.append('g').attr('class', 'lv-key').attr('transform', `translate(${g.x0 + s / 2 - g.r},${g.keyY})`);
    const tSize = s * 0.86;
    ticketGlyph(key.append('g').attr('transform', `translate(${tSize / 2},0)`), tSize);
    const tkText = key.append('text').attr('x', tSize + 6).attr('dy', '0.35em').text('= 10 licenses');
    const kx = tSize + 6 + tkText.node().getComputedTextLength() + Math.max(22, g.f * 1.6);
    const dk = key.append('g').attr('transform', `translate(${kx},0)`);
    const dkW = Q.key(dk, s).node().__w;
    const keyEnd = g.x0 + s / 2 - g.r + kx + dkW;
    // Honesty chip, right-aligned to the band; it moves under the key when the row is too narrow.
    const chip = L.chip(st.bandsG, 'illustrative', { x: 0, y: 0 });
    const cw = chip.node().__size.w, ch = chip.node().__size.h;
    const right = g.x0 + GB * s;
    if (!g.chipTwoRows && right - cw >= keyEnd + 16) chip.attr('transform', `translate(${right - cw},${g.keyY - ch / 2})`);
    else chip.attr('transform', `translate(${g.x0 + s / 2 - g.r},${g.keyY + g.rowH / 2})`);

    st.axisHead = st.bandsG.append('text').attr('class', 'axis-t lv-axis-head').attr('text-anchor', 'end')
      .attr('x', g.x0 - Math.max(8, g.f * 0.6)).attr('dy', '0.35em').text('weeks');
    st.axisG = st.bandsG.append('g').attr('class', 'lv-axis');
    st.ticketsG = st.bandsG.append('g').attr('class', 'lv-tickets');
    st.tSize = tSize;
    // The last ticket is cut to the licenses it stands for (e.g., 3 of 10): a clip in the ticket's own coordinates.
    st.clipId = 'lv-ticket-cut';
    st.clipRect = svg.select('defs').append('clipPath').attr('id', st.clipId).attr('clipPathUnits', 'userSpaceOnUse')
      .append('rect').attr('y', -tSize).attr('height', 2 * tSize);

    // Lanes mode (5.3).
    st.lanesG = svg.append('g').attr('class', 'lv-lanes').attr('opacity', 0).style('display', 'none');
    drawLanes(ctx);

    // Dots and "you" (shared by both modes).
    st.dotsG = svg.append('g').attr('class', 'lv-dots');
    st.dots = st.dotsG.selectAll('circle').data(d3.range(st.nDots - 1)).join('circle')
      .attr('r', g.r).attr('fill', aqua);
    st.youG = svg.append('g').attr('class', 'lv-you');
    Q.you(st.youG, s, aqua);
    st.youLabel = Q.youLabel(st.youG, s, st.youText);
    st.hitsG = svg.append('g').attr('class', 'lv-hits');
    st.laneHitsG = svg.append('g').attr('class', 'lv-hits lv-lane-hits');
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
    const tx = lg.laneX + lg.gateW + Math.max(14, g.s * 0.8);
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
    // Lanes key: the same unit key as the bands, on the Theo title row when it fits, else on its own row above.
    const kg = G.append('g').attr('transform', `translate(${lg.keyPos.x},${lg.keyPos.y})`);
    Q.key(kg, g.s);
    // Fit check for the loans text: wrap the period onto a second line when the lane is narrow.
    if (loans.node().getComputedTextLength() > lg.laneX + lg.laneW - tx - 10) {
      loans.attr('dy', '-0.25em');
      loans.select('.lv-loans-rest').attr('x', tx).attr('dy', '1.25em').text(HR.period);
    }
  }

  /* ---------- States ---------- */
  function setBands(ctx, N, opts = {}) {
    const st = ctx.state, g = st.geo, s = g.s;
    const dur = ctx.dur(opts.dur || 0);
    const stagger = !ctx.reduced && opts.stagger ? opts.stagger : 0;
    const lay = bandLayout(st, N);
    st.lay = lay;
    const target = assign(st.pos, lay.slots);
    moveDots(ctx, target, dur, stagger ? (id) => (target[id].col / GB) * stagger : null);

    // Tickets: one per column of 10 licenses.
    const tk = st.ticketsG.selectAll('g.lv-ticket').data(lay.tickets, (d) => d.id);
    tk.exit().interrupt().transition().duration(dur * 0.6).attr('opacity', 0).remove();
    const tkEnter = tk.enter().append('g').attr('class', 'lv-ticket').attr('opacity', 0)
      .attr('transform', (d) => `translate(${d.x},${d.y - (dur ? s * 0.4 : 0)})`);
    tkEnter.each(function () { ticketGlyph(d3.select(this), st.tSize); });
    // The cut ticket: clipped to its share, with a dashed cut edge (like the ticket's own perforation) closing it.
    const cut = lay.tickets.find((d) => d.frac < 1);
    st.ticketsG.selectAll('line.lv-ticket-cutline').remove();
    if (cut) {
      const [x0, x1] = ticketExtent(st.tSize), xc = x0 + (x1 - x0) * cut.frac, hh = ticketHalfH(st.tSize);
      st.clipRect.attr('x', x0 - 2).attr('width', xc - x0 + 2);
      tkEnter.merge(tk).filter((d) => d.id === cut.id).append('line').attr('class', 'lv-ticket-cutline')
        .attr('x1', xc - 0.6).attr('x2', xc - 0.6).attr('y1', -hh).attr('y2', hh)
        .attr('stroke', 'var(--ink-2)').attr('stroke-width', 1.2).attr('stroke-dasharray', '2 1.6');
    }
    tkEnter.merge(tk).attr('clip-path', (d) => (d.frac < 1 ? `url(#${st.clipId})` : null))
      .interrupt().transition().duration(dur).delay((d) => (stagger ? (d.id % GB) / GB * stagger + dur * 0.35 : 0))
      .ease(d3.easeCubicOut).attr('opacity', 1).attr('transform', (d) => `translate(${d.x},${d.y})`);

    // Wait axis.
    const ax = st.axisG.selectAll('text').data(lay.axis, (d) => d.id);
    ax.exit().interrupt().transition().duration(dur * 0.5).attr('opacity', 0).remove();
    ax.enter().append('text').attr('class', 'axis-t').attr('text-anchor', 'end').attr('dy', '0.35em')
      .attr('x', g.x0 - Math.max(8, g.f * 0.6)).attr('y', (d) => d.y).attr('opacity', 0)
      .merge(ax).classed('lv-axis-strong', (d) => d.strong).text((d) => d.text)
      .interrupt().transition().duration(dur).attr('y', (d) => d.y).attr('opacity', 1);
    // "weeks" sits on the ticket row, lifted when the rows are smaller than the text so it clears the first label.
    st.axisHead.attr('y', Math.min(lay.bands[0].y + TICKET_U * s * 0.42, lay.bands[0].rowsY + 0.5 * s - g.fa * 1.05));

    // Hover rows (pointer-only): one per band row (a round of loans).
    const m = model(st, N);
    const rows = [];
    lay.bands.forEach((bd) => {
      for (let c = 0; c < lay.C; c++) {
        const cols = lay.slots.filter((sl) => sl.b === bd.b && sl.cyc === c).length;
        if (cols) rows.push({ id: bd.b + ':' + c, b: bd.b, c, y: bd.rowsY + c * s, cols });
      }
    });
    const hits = st.hitsG.selectAll('rect').data(rows, (d) => d.id).join('rect').attr('class', 'lv-hit')
      .attr('x', g.x0 - g.axisW).attr('y', (d) => d.y).attr('width', (d) => g.axisW + d.cols * s).attr('height', s).attr('rx', 3);
    Story.bindTip(hits, (d) => rowTip(st, m, d));
    bindHover(hits);
    st.hitsG.style('display', null);
    st.laneHitsG.style('display', 'none').selectAll('rect').remove();
  }

  function rowTip(st, m, d) {
    const r = d.c + 1, L1 = m.licenses;
    const a = (r - 1) * L1 + 1, b = Math.min(r * L1, st.people);
    return `<div class="tt-title">Loan round ${r} of ${m.rounds}</div>` +
      `<div class="tt-row"><span>People in line</span><strong>${fmt.int(a)}-${fmt.int(b)}</strong></div>` +
      `<div class="tt-row"><span>Wait, up to about</span><strong>${r * st.weeksPerLoan} weeks</strong></div>` +
      `<div class="tt-row"><span>Rule</span><strong>${m.N} per license</strong></div>`;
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

  /** Bands mode (5.1-5.2) or lanes mode (5.3). Into 5.3 the lanes' boxes, titles, and key appear almost at once
   *  (lanesDelay), so the dots always fly into a visible destination. */
  function showBands(ctx, on, dur, lanesDelay) {
    const st = ctx.state;
    st.controls.classList.toggle('is-hidden', !on);
    st.controls.toggleAttribute('inert', !on);
    st.bandsG.interrupt().transition().duration(dur).delay(on ? dur * 0.4 : 0).attr('opacity', on ? 1 : 0);
    if (on) st.lanesG.interrupt().transition().duration(dur * 0.6).attr('opacity', 0).on('end', function () { d3.select(this).style('display', 'none'); });
    else st.lanesG.style('display', null).interrupt().transition().duration(dur * 1.4).delay(lanesDelay === undefined ? dur * 0.5 : lanesDelay).attr('opacity', 1);
    if (dur === 0) { st.bandsG.attr('opacity', on ? 1 : 0); st.lanesG.attr('opacity', on ? 0 : 1).style('display', on ? 'none' : null); }
  }

  function setLanes(ctx, dur) {
    const st = ctx.state, lg = st.lanes;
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
  function describeBands(ctx, N) {
    const st = ctx.state, m = model(st, N), sh = bandShape(st, N), per = st.Q.PER_DOT;
    const rest = m.licenses % per;
    const tickets = rest ? `${sh.G - 1} tickets of 10 licenses and one cut to ${rest}` : `${sh.G} tickets of 10 licenses`;
    ctx.describe(`The ${fmt.int(st.people)} e-audiobook holds for ${ctx.data.theo.title} regrouped by a rule of ${N} people per license: ${fmt.int(m.licenses)} licenses, drawn as ${tickets}, with the people queued below them, one row per ${st.weeksPerLoan}-week loan round, ${m.rounds} rounds in all. The licenses cost ${usd0(m.cost)}, and the last person, number ${fmt.int(st.people)}, waits up to about ${m.weeks} weeks.${allText(st, m)}`);
  }

  function tableBands(ctx) {
    const st = ctx.state, D = ctx.data;
    const peerOf = (N) => (D.peers || []).filter((p) => N >= p.low && N <= p.high).map((p) => `${p.library} (${p.scope})`).join('; ');
    ctx.table({
      title: `What a queue rule costs: ${D.theo.title}, ${fmt.int(st.people)} e-audiobook holds`,
      caption: `Licenses needed at each holds-per-license rule, at ${fmt.usd(st.price)} per ${D.theo.license_months}-month license (one reader at a time). Waits assume ${D.theo.loan_days}-day loans with no early returns (up to N x 3 weeks). Illustrative, not SPL policy.`,
      columns: [
        { key: 'N', label: 'People per license' },
        { key: 'licenses', label: 'Licenses', format: (v) => fmt.int(v) },
        { key: 'cost', label: 'Cost', format: (v) => usd0(v) },
        { key: 'weeks', label: 'Longest wait (weeks, about)' },
        ...(st.queueSpend ? [{ key: 'all', label: `Every queue, ${st.years}`, format: (v) => usdM(v) }] : []),
        { key: 'peer', label: 'Peer rule' },
      ],
      rows: () => d3.range(MIN_N, MAX_N + 1).map((N) => ({ ...model(st, N), peer: peerOf(N) })),
      csv: 'data/cost.csv',
      note: 'Peers: Multnomah County Library (about 9 for adult audiobooks); Jacksonville Public Library (10-12 for digital).' +
        (st.queueSpend ? ` Every queue: SPL-wide queue buying over ${st.years} on the central path, at 2023 costs, assuming about ` +
          `${d3.format('.0%')(D.policy.queue.share_of_digital)} of digital spending fills holds (SPL, ${D.policy.queue.share_year}) and scales ` +
          `with licenses per hold, against ${st.queueBase} per license. Illustrative.` : ''),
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
      // Measure the controls with their widest readouts (N = 2 and N = 20), so nothing below them can collide.
      const wide = model(st, MIN_N), longW = model(st, MAX_N);
      st.ro.lic.textContent = fmt.int(wide.licenses);
      st.ro.cost.textContent = usd0(wide.cost);
      st.ro.wait.textContent = `${longW.weeks} weeks`;
      if (st.ro.all) st.ro.all.textContent = usdM(wide.all);
      st.out.textContent = MAX_N;
      const svg = (st.svg = L.svg(ctx));
      st.geo = geometry(ctx, svg);
      st.lanes = laneGeometry(ctx, svg);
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
        if (!st.pos) st.pos = bandLayout(st, STEP_N[0]).slots.slice(); // first draw: dot k in FIFO slot k
        showBands(ctx, true, anim ? ctx.dur(450) : 0);
        if (anim && step === 1 && prev === 0 && fromN !== N) {
          // The step drives the demo: the slider glides to 5 while the back half of every column drops.
          const total = 1300;
          setBands(ctx, N, { dur: 1100, stagger: 260 });
          const steps = Math.abs(N - fromN), dir = Math.sign(N - fromN);
          let i = 0;
          st.tween = d3.interval(() => {
            i += 1;
            setUI(ctx, fromN + dir * i);
            if (i >= steps) stopTween(st);
          }, total / steps);
        } else {
          setUI(ctx, N);
          setBands(ctx, N, { dur: anim ? (prev === 2 ? 950 : 900) : 0, stagger: anim && prev !== 2 ? 200 : 0 });
        }
        describeBands(ctx, N);
        tableBands(ctx);
      } else {
        if (!st.pos) st.pos = bandLayout(st, STEP_N[1]).slots.slice();
        setUI(ctx, STEP_N[1]); // the hidden slider holds 5.2's rule, so 5.3 is the same state however it is reached
        if (!anim && prev !== 1) setBands(ctx, STEP_N[1], { dur: 0 }); // likewise the hidden bands (an instant jump)
        showBands(ctx, false, anim ? ctx.dur(400) : 0, anim ? 120 : 0);
        setLanes(ctx, anim ? ctx.dur(1000) : 0);
        const D = ctx.data, HR = D.licenses.heated_rivalry;
        ctx.describe(`Two lanes. ${D.theo.title}: ${fmt.int(st.people)} people waiting, one reader per license, number ${fmt.int(st.people)} at the end. Heated Rivalry: nobody waiting, because SPL bought a year of unlimited access; ${fmt.int(HR.checkouts)} loans, ${HR.period}. Braiding Sweetgrass, Seattle’s top book three years running, is also ${D.licenses.braiding_sweetgrass.model}.`);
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
