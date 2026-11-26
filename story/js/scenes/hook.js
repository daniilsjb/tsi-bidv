/* hook.js - scene 1, "You are number 2,700" (overlay layout, 2 steps).
 *
 * A unit queue for Theo of Golden at SPL on June 26, 2026: 1 dot = 10 people waiting. Dots fill rows left to
 * right, top to bottom; the front of the queue is top-left and "you" (number 2,700, the ringed dot) is last.
 *   1.1  Only "you" at first; when the graphic comes into view the 269 e-audiobook dots fill in ahead of it,
 *        front to back, with the label "E-audiobook · 2,700 holds" and the key.
 *   1.2  The e-book and print blocks fill in below, a bracket marks the 86% of holds for a digital copy, and the
 *        title "Theo of Golden · 5,350 holds" and the chip appear (holds, not people: a reader can hold more than one
 *        format). Everything stays at full strength.
 * Reduced motion (system setting, ?motion=off, or the M key, also mid-animation) shows the same end states.
 *
 * This file also defines window.StoryQueue, the shared queue motif (dot size from grid spacing, the "you"
 * ring, the reader's label and the unit key), so the levers scene draws exactly the same queue.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const Story = window.Story;
  const fmt = Story.fmt;

  /* ======================= Shared queue motif (also used by levers.js) ======================= */
  const Q = (window.StoryQueue = window.StoryQueue || {});
  Q.PER_DOT = 10;                 // 1 dot = 10 people waiting
  Q.MAX_STEP = 30;                // largest dot spacing (px): calm units, never blocks
  Q.KEY_TEXT = '= 10 people waiting';
  Q.YOU_TEXT = 'you';             // the hook's label; after the chair switch scenes pass "no. 2,700"
  /** Dot radius for a grid spacing s (the gap between dots is 28% of s, at least 2 px). */
  Q.radius = (s) => Math.max(1.5, Math.min(s * 0.36, s / 2 - 1));
  /** The "you" ring sits a clear gap outside the dot. */
  Q.ringRadius = (s) => Q.radius(s) + Math.max(3, s * 0.2);
  Q.ringStroke = (s) => (s >= 18 ? 2.5 : 2);
  /** Horizontal offset from the ring's center to the start of the reader's label. */
  Q.labelOffset = (s) => Q.ringRadius(s) + Math.max(6, s * 0.28);

  /** The ringed reader's dot, centered on (0, 0): a page-colored halo, the dot, then the ink ring. */
  Q.you = (parent, s, color) => {
    const g = parent.append('g').attr('class', 'q-you');
    const R = Q.ringRadius(s), w = Q.ringStroke(s);
    g.append('circle').attr('class', 'q-you-halo').attr('r', R).attr('fill', 'none')
      .attr('stroke', 'var(--page)').attr('stroke-width', w + 4);
    g.append('circle').attr('class', 'q-you-dot').attr('r', Q.radius(s)).attr('fill', color);
    g.append('circle').attr('class', 'q-you-ring').attr('r', R).attr('fill', 'none')
      .attr('stroke', 'var(--ink)').attr('stroke-width', w);
    return g;
  };
  /** The reader's label beside the ring (x is relative to the ring's center): "you" by default, or `text`
   *  (e.g., "no. 2,700" after the chair switch, where "you" means the head of collections). */
  Q.youLabel = (parent, s, text) => parent.append('text').attr('class', 'label-lg q-you-label')
    .attr('x', Q.labelOffset(s)).attr('dy', '0.35em').text(text || Q.YOU_TEXT);
  /** Unit key: one neutral dot of the same size, then "= 10 people waiting". Vertically centered on y = 0. */
  Q.key = (parent, s, text) => {
    const g = parent.append('g').attr('class', 'q-key');
    const r = Q.radius(s);
    g.append('circle').attr('class', 'q-key-dot').attr('cx', r).attr('cy', 0).attr('r', r).attr('fill', 'var(--muted)');
    const t = g.append('text').attr('x', 2 * r + 8).attr('dy', '0.35em').text(text || Q.KEY_TEXT);
    g.node().__w = 2 * r + 8 + t.node().getComputedTextLength();
    return g;
  };
  Q.keyWidth = (svg, s, text) => 2 * Q.radius(s) + 8 + L.measure(svg, text || Q.KEY_TEXT, '');
  /** Font size in px of an SVG text class (the CSS scale is projector-first and viewport-dependent). */
  Q.fontPx = (svg, cls) => {
    const t = svg.append('text').attr('class', cls || '').attr('x', -9999).attr('y', -9999).text('0');
    const px = parseFloat(getComputedStyle(t.node()).fontSize) || 14;
    t.remove();
    return px;
  };
  /** A book title in italics followed by plain text, inside one <text>. */
  Q.titled = (textSel, title, rest) => {
    textSel.text(null);
    textSel.append('tspan').attr('font-style', 'italic').text(title);
    if (rest) textSel.append('tspan').text(rest);
    return textSel;
  };
  /** Width of Q.titled(title, rest) in a text of class `cls`. */
  Q.measureTitled = (svg, title, rest, cls) => {
    const t = Q.titled(svg.append('text').attr('class', cls || '').attr('x', -9999).attr('y', -9999), title, rest);
    const w = t.node().getComputedTextLength();
    t.remove();
    return w;
  };

  /* ======================= Scene ======================= */
  const BLOCKS = ['E-audiobook', 'E-book', 'Print'];

  const holdsDate = (iso) => d3.timeFormat('%B %-d, %Y')(new Date(iso + 'T12:00:00'));

  /** Layout for the current viewport: dot spacing, rows per block, every element's position. */
  function geometry(ctx, svg) {
    const T = ctx.data.theo;
    const W = ctx.width, H = ctx.height;
    const narrow = Story.isNarrow();

    // The overlay card floats over the left of the graphic: keep the queue to its right.
    let left = 0;
    if (!narrow) {
      const card = ctx.steps[0] && ctx.steps[0].querySelector('.card');
      if (card) {
        const gap = Math.max(W < 700 ? 24 : 40, W * 0.04);
        left = Math.max(0, card.getBoundingClientRect().right - ctx.viz.getBoundingClientRect().left + gap);
      }
    }
    const right = narrow ? 0 : Math.max(12, W * 0.015);
    const top = narrow ? 4 : 12;
    const bottom = narrow ? 36 : 44; // clear of the "Show the data" button
    // availW is recomputed below if nothing fits beside the card (a short landscape screen with a wide card).
    let availW = Math.max(200, W - left - right);
    const availH = Math.max(200, H - top - bottom);

    const f = Q.fontPx(svg, ''), fl = Q.fontPx(svg, 'label-lg'), fx = Q.fontPx(svg, 'label-xl');
    const counts = BLOCKS.map((k) => Math.round(T.holds[k] / Q.PER_DOT));
    const total = BLOCKS.reduce((a, k) => a + T.holds[k], 0);
    const digital = (T.holds['E-book'] + T.holds['E-audiobook']) / total;

    const iconSize = Math.round(f * 1.3);
    const labels = BLOCKS.map((k) => `${k} · ${fmt.int(T.holds[k])} holds`);
    const labelW = labels.map((t) => iconSize + 6 + iconSize * 0.55 + 6 + L.measure(svg, t, 'label-strong'));

    const pct = fmt.pct(digital);
    const annLines = ['for a', 'digital copy'];
    const annTextW = Math.max(L.measure(svg, pct, 'label-xl'), ...annLines.map((t) => L.measure(svg, t, 'label-strong')));
    const bracketGap = Math.max(12, f * 0.9);
    const annotW = bracketGap + 10 + Math.max(12, f * 0.8) + annTextW;

    // Title "Theo of Golden · 5,350 holds" (the card's total), then the chip: on the same row when it fits.
    const titleRest = ` · ${fmt.int(total)} holds`;
    const chip = L.measureChip(svg, holdsDate(T.holds_date));
    const chipW = chip.w, chipH = chip.h;
    const titleW = Q.measureTitled(svg, T.title, titleRest, 'label-lg hook-title');
    const chipGap = Math.max(12, f);
    const titleRowW = titleW + chipGap + chipW;
    const titleH1 = Math.max(fl * 1.35, chipH);
    const titleH2 = fl * 1.35 + 6 + chipH;

    const youW = L.measure(svg, Q.YOU_TEXT, 'label-lg');

    const gapTitle = Math.round(fl * 0.75);
    const labelH = Math.round(iconSize + f * 0.7);
    const blockGap = Math.round(f * 1.5);

    // The unit key rides on the first label row when it fits; otherwise it needs a row of its own.
    const keyTextW = L.measure(svg, Q.KEY_TEXT, '');
    const keyWFor = (sv) => 2 * Q.radius(sv) + 8 + keyTextW;
    const keyFits = (sv, per) => labelW[0] + Math.max(24, f * 2) + keyWFor(sv) <= per * sv + annotW;

    // Search rows-of-N: the largest dots that fit, with "you" beside the ring. `slack` is how
    // far the "you" label may reach past the last column (into the gap before the bracket on tiny screens);
    // `minS` is the smallest dot spacing accepted (4 px only as a last resort, e.g., 1280x720 at 200% zoom).
    const search = (slack, minS = 5) => {
      let found = null;
      for (let per = 10; per <= 64; per++) {
        const rows = counts.map((c) => Math.ceil(c / per));
        const totalRows = rows[0] + rows[1] + rows[2];
        const lastA = counts[0] - (rows[0] - 1) * per;
        {
          let s = 0, fixedV = 0, chipBelow = false;
          for (const cb of [false, true]) { // the chip moves under the title when the title row is too wide
            const base = (cb ? titleH2 : titleH1) + gapTitle + 3 * labelH + 2 * blockGap;
            s = Math.min((availW - annotW) / per, (availH - base) / totalRows, Q.MAX_STEP);
            if (!keyFits(s, per)) s = Math.min(s, (availH - base - labelH) / totalRows);
            fixedV = base + (keyFits(s, per) ? 0 : labelH);
            chipBelow = cb;
            if (cb || titleRowW <= per * s + annotW) break;
          }
          if (s < minS) continue;
          if (titleW > per * s + annotW + 2) continue;
          // The e-book label sits inside the bracket's span: it must end before the bracket.
          if (labelW[1] > per * s + bracketGap - 4) continue;
          const cx = (lastA - 0.5) * s;
          const youEnd = cx + Q.labelOffset(s) + youW;
          const limit = per * s + slack;
          if (youEnd > limit) continue;
          const compW = per * s + annotW;
          const compH = fixedV + totalRows * s;
          // Prefer bigger dots, then a shape like the free space.
          const score = s - Math.abs(Math.log((compW / compH) / (availW / availH))) * 0.25;
          if (!found || score > found.score) found = { per, rows, s, chipBelow, lastA, score, compW, compH };
        }
      }
      return found;
    };
    const slack = Math.max(2, bracketGap - 4);
    const fit = () => search(2) || search(slack) || search(slack, 4);
    let best = fit();
    if (!best && left > 0) {
      // No room beside the card: use the whole width (under the card) rather than spill out of the graphic.
      left = 0;
      availW = Math.max(200, W - right);
      best = fit();
    }
    if (!best) { // last resort (tiny viewports): small dots, chip under the title
      const per = 20, rows = counts.map((c) => Math.ceil(c / per));
      best = { per, rows, s: 6, chipBelow: true, lastA: counts[0] - (rows[0] - 1) * per, compW: per * 6 + annotW };
    }

    const { per, rows, s, chipBelow } = best;
    const r = Q.radius(s);
    const inset = s / 2 - r; // visual left edge of the first dot
    const compW = per * s + annotW;
    const keyW = keyWFor(s);
    const titleH = chipBelow ? titleH2 : titleH1;
    const g = { s, r, per, rows, counts, labels, f, fl, fx, iconSize, labelH, compW, pct, annLines, inset,
      total, digital, titleRest, titleW, chipW, chipH, titleH, youW };

    let y = 0;
    if (chipBelow) {
      g.titleBase = Math.round(fl * 0.95);
      g.chipX = inset;
      g.chipY = Math.round(fl * 1.35 + 6);
    } else {
      g.titleBase = Math.round(titleH * 0.5 + fl * 0.36);
      g.chipX = inset + titleW + chipGap;
      g.chipY = g.titleBase - chipH * 0.5 - fl * 0.36;
    }
    y = titleH + gapTitle;
    g.keyOnLabelRow = keyFits(s, per);
    if (!g.keyOnLabelRow) { g.keyY = y + labelH * 0.42; g.keyRowTop = y; y += labelH; }
    g.blocks = BLOCKS.map((k, i) => {
      const b = { key: k, i, count: counts[i], rows: rows[i], labelTop: y };
      b.labelBase = y + iconSize * 0.84;
      y += labelH;
      b.dotsY = y;
      y += rows[i] * s;
      b.bottom = y;
      if (i < BLOCKS.length - 1) y += blockGap;
      return b;
    });
    g.fullH = y;
    if (g.keyOnLabelRow) { g.keyX = compW - keyW; g.keyY = g.blocks[0].labelBase - f * 0.36; }
    else g.keyX = inset;

    // Dot positions, front of the queue top-left.
    g.blocks.forEach((b) => {
      b.dots = d3.range(b.count).map((j) => ({
        j, block: b.i,
        x: (j % per + 0.5) * s,
        y: b.dotsY + (Math.floor(j / per) + 0.5) * s,
      }));
    });
    g.you = g.blocks[0].dots[g.blocks[0].count - 1];

    // Bracket around the two digital blocks, with "86% want a digital copy".
    g.bx = per * s + bracketGap;
    g.by1 = g.blocks[0].dotsY + inset;
    g.by2 = g.blocks[1].bottom - inset;
    g.tick = Math.max(6, f * 0.5);
    g.annX = g.bx + Math.max(12, f * 0.8);
    const annH = fx * 0.78 + annLines.length * f * 1.3;
    g.annTop = (g.by1 + g.by2) / 2 - annH / 2;


    // Frame offsets: 1.1 centers the audiobook block alone, 1.2 and 1.3 center the whole queue.
    const aTop = g.keyOnLabelRow ? g.blocks[0].labelTop : g.keyRowTop;
    const aBottom = g.blocks[0].bottom;
    g.offX = left + Math.max(0, (availW - compW) / 2);
    g.off0 = top + (availH - (aBottom - aTop)) / 2 - aTop;
    g.off1 = top + Math.max(0, (availH - g.fullH) / 2);
    return g;
  }

  function tipBlock(ctx, i) {
    const T = ctx.data.theo, k = BLOCKS[i];
    const total = BLOCKS.reduce((a, f) => a + T.holds[f], 0);
    return `<div class="tt-title">${L.iconHTML(L.ICON_OF[k], 15)} ${k}</div>` +
      `<div class="tt-row"><span>People waiting</span><strong>${fmt.int(T.holds[k])}</strong></div>` +
      `<div class="tt-row"><span>Dots (1 = 10 people)</span><strong>${fmt.int(T.holds[k] / Q.PER_DOT)}</strong></div>` +
      `<div class="tt-row"><span>Share of all holds</span><strong>${fmt.pct(T.holds[k] / total)}</strong></div>`;
  }

  /** Hover wash on a hit target: real pointer movement only (a mark sliding under a resting cursor during a
   *  scroll gets synthetic enter/over events, never a movement), so the clicker never leaves a stale wash. */
  function bindHover(sel) {
    return sel
      .on('pointermove.hl', function (ev) {
        if (ev.pointerType !== 'touch' && (ev.movementX || ev.movementY)) d3.select(this).classed('is-hover', true);
      })
      .on('pointerleave.hl', function () { d3.select(this).classed('is-hover', false); });
  }

  const scene = {
    init(ctx) {
      const st = ctx.state;
      const T = ctx.data.theo;
      const svg = (st.svg = L.svg(ctx));
      const g = (st.g = geometry(ctx, svg));
      const colors = BLOCKS.map((k) => ctx.color(k));

      st.frame = svg.append('g').attr('class', 'hook-frame').attr('transform', `translate(${g.offX},${g.off1})`);
      st.context = st.frame.append('g').attr('class', 'hook-context');

      // Title and chip (1.2): "Theo of Golden · 5,350 waiting", the total the card's headline states.
      st.title = st.context.append('g').attr('class', 'hook-titlebar').attr('opacity', 0);
      Q.titled(st.title.append('text').attr('class', 'label-lg hook-title').attr('x', g.inset).attr('y', g.titleBase), T.title, g.titleRest);
      L.chip(st.title, holdsDate(T.holds_date), { x: g.chipX, y: g.chipY });

      // Key
      st.key = st.context.append('g').attr('transform', `translate(${g.keyX},${g.keyY})`);
      Q.key(st.key, g.s);

      // Blocks: label + dots
      st.labels = [];
      st.blockG = [];
      st.dots = [];
      g.blocks.forEach((b) => {
        const lab = L.formatLabel(st.context, b.key, g.labels[b.i], { x: g.inset, y: b.labelBase, size: g.iconSize });
        st.labels.push(lab);
        const data = b.i === 0 ? b.dots.slice(0, -1) : b.dots; // "you" is drawn on its own, on top
        const grp = st.context.append('g').attr('class', 'hook-block hook-block-' + b.i);
        st.blockG.push(grp);
        st.dots.push(grp.selectAll('circle').data(data).join('circle')
          .attr('cx', (d) => d.x).attr('cy', (d) => d.y).attr('r', g.r).attr('fill', colors[b.i]));
      });

      // Bracket: the two digital blocks
      st.bracket = st.context.append('g').attr('class', 'hook-bracket annotation').attr('opacity', 0);
      st.bracket.append('path')
        .attr('d', `M${g.bx - g.tick},${g.by1}H${g.bx}V${g.by2}H${g.bx - g.tick}`)
        .attr('stroke-width', 1.5);
      const ann = st.bracket.append('text').attr('x', g.annX).attr('y', g.annTop + g.fx * 0.78);
      ann.append('tspan').attr('class', 'label-xl').text(g.pct);
      g.annLines.forEach((t, i) => {
        st.bracket.append('text').attr('class', 'label-strong').attr('x', g.annX)
          .attr('y', g.annTop + g.fx * 0.78 + (i + 1) * g.f * 1.3).text(t);
      });

      // You: the ringed last dot and its label
      st.you = st.frame.append('g').attr('class', 'hook-you').attr('transform', `translate(${g.you.x},${g.you.y})`);
      Q.you(st.you, g.s, colors[0]);
      Q.youLabel(st.you, g.s);

      // Hover layer (pointer-only): one target per block and one for "you" (values also in the cards and the table)
      st.hits = st.frame.append('g').attr('class', 'hook-hits');
      st.hitBlocks = st.hits.selectAll('rect').data(g.blocks).join('rect').attr('class', 'hook-hit')
        .attr('x', 0).attr('y', (b) => b.dotsY).attr('width', g.per * g.s).attr('height', (b) => b.rows * g.s).attr('rx', 4);
      Story.bindTip(st.hitBlocks, (b) => tipBlock(ctx, b.i));
      bindHover(st.hitBlocks);
      st.hitYou = st.hits.append('circle').attr('class', 'hook-hit hook-hit-you')
        .attr('cx', g.you.x).attr('cy', g.you.y).attr('r', Math.max(12, Q.ringRadius(g.s) + 3));
      Story.bindTip(st.hitYou, () => `<div class="tt-title">You</div>` +
        `<div class="tt-row"><span>Place in line, e-audiobook</span><strong>${fmt.int(T.holds['E-audiobook'])}</strong></div>` +
        `<div class="tt-row"><span>People ahead of you</span><strong>${fmt.int(T.holds['E-audiobook'] - 1)}</strong></div>`);

      // 1.1 opens with only "you"; the queue fills in when the graphic is in view (once per page view).
      st.prefill = !ctx.keep.hookPlayed && !ctx.reduced && ctx.step === 0;
      if (st.prefill && 'IntersectionObserver' in window) {
        st.io = new IntersectionObserver((entries) => {
          entries.forEach((e) => { if (e.isIntersecting && st.prefill && ctx.step === 0) playFill(ctx); });
        }, { threshold: 0.9 });
        st.io.observe(ctx.graphic);
      } else st.prefill = false;

      // Motion turned off mid-animation (M key or the system setting): jump to the end state at once.
      st.mo = new MutationObserver(() => {
        if (Story.reduced && performance.now() < (st.animUntil || 0)) {
          st.animUntil = 0;
          scene.render(ctx, ctx.step, -1);
        }
      });
      st.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    },

    render(ctx, step, prev) {
      const st = ctx.state, g = st.g;
      const anim = prev !== -1 && !ctx.reduced;
      st.frame.interrupt();
      st.frame.selectAll('*').interrupt();
      st.hits.selectAll('.is-hover').classed('is-hover', false);
      if (step >= 1) {
        st.prefill = false;
        ctx.keep.hookPlayed = true;
        if (st.io) st.io.disconnect();
      }
      if (step === 0) state0(ctx, anim);
      else stateFull(ctx, anim, prev);

      const T = ctx.data.theo;
      const enabled = (i) => step >= 1 || i === 0;
      st.hitBlocks.style('pointer-events', (b) => (enabled(b.i) ? null : 'none'));

      const aud = fmt.int(T.holds['E-audiobook']);
      if (step === 0) {
        ctx.describe(`A queue of ${fmt.int(g.counts[0])} dots, each standing for 10 people waiting for the e-audiobook of ${T.title}: ${aud} holds. The last dot, ringed and labeled “you”, is number ${aud}.`);
      } else {
        ctx.describe(`${T.title}, ${fmt.int(g.total)} holds. Three blocks of dots, 10 people each: ${aud} holds for the e-audiobook, ${fmt.int(T.holds['E-book'])} for the e-book, and ${fmt.int(T.holds.Print)} for print, on ${holdsDate(T.holds_date)}. A bracket marks the ${g.pct} of holds that are for a digital copy.`);
      }
      const rows = BLOCKS.filter((k, i) => enabled(i)).map((k) => ({
        format: k, holds: T.holds[k], dots: T.holds[k] / Q.PER_DOT, share: T.holds[k] / g.total,
      }));
      if (step >= 1) rows.push({ format: 'All formats', holds: g.total, dots: g.total / Q.PER_DOT, share: 1 },
        { format: 'Digital (e-book + e-audiobook)', holds: T.holds['E-book'] + T.holds['E-audiobook'], dots: (T.holds['E-book'] + T.holds['E-audiobook']) / Q.PER_DOT, share: g.digital });
      ctx.table({
        title: `Holds for ${T.title} at The Seattle Public Library, ${holdsDate(T.holds_date)}`,
        caption: 'People waiting (holds) by format. In the chart, 1 dot = 10 people waiting.',
        columns: [
          { key: 'format', label: 'Format' },
          { key: 'holds', label: 'People waiting', format: (v) => fmt.int(v) },
          { key: 'dots', label: 'Dots', format: (v) => fmt.int(v) },
          { key: 'share', label: 'Share of holds', format: (v) => fmt.pct(v) },
        ],
        rows,
        note: "Source: SPL’s Shelf Talk blog, “Listen up”, June 30, 2026.",
      });
    },

    destroy(ctx) {
      if (ctx.state.io) ctx.state.io.disconnect();
      if (ctx.state.mo) ctx.state.mo.disconnect();
    },
  };
  Story.scene('hook', scene);

  /** Transition helper: animated when `anim`, else the bare selection (the end state at once). */
  const tr = (anim) => (sel, ms, delay = 0) => (anim ? L.t(sel, ms, delay) : sel);

  /** 1.1: the audiobook block and its label (or only "you", before the fill has played). */
  function state0(ctx, anim) {
    const st = ctx.state, g = st.g, T = tr(anim);
    [1, 2].forEach((i) => {
      T(st.dots[i], 280).attr('r', 0);
      T(st.labels[i], 220).attr('opacity', 0);
    });
    T(st.bracket, 220).attr('opacity', 0);
    T(st.title, 220).attr('opacity', 0);
    T(st.frame, 700, anim ? 180 : 0).attr('transform', `translate(${g.offX},${g.off0})`);
    if (st.prefill) {
      st.dots[0].attr('r', 0);
      st.labels[0].attr('opacity', 0);
      st.key.attr('opacity', 0);
    } else {
      T(st.dots[0], 300).attr('r', g.r);
      T(st.labels[0], 300).attr('opacity', 1);
      T(st.key, 300).attr('opacity', 1);
    }
    st.animUntil = anim ? performance.now() + 1000 : 0;
  }

  /** The 1.1 fill: 269 dots appear ahead of "you", front to back (~1.5 s). With reduced motion (also when it
   *  was switched off after the page loaded), the end state at once. */
  function playFill(ctx) {
    const st = ctx.state, g = st.g;
    st.prefill = false;
    ctx.keep.hookPlayed = true;
    if (st.io) st.io.disconnect();
    if (Story.reduced) {
      st.dots[0].interrupt().attr('r', g.r);
      st.labels[0].interrupt().attr('opacity', 1);
      st.key.interrupt().attr('opacity', 1);
      st.animUntil = 0;
      return;
    }
    const n = st.dots[0].size();
    const delay0 = 250, span = 1150;
    st.dots[0].interrupt().attr('r', 0)
      .transition().delay((d) => delay0 + (d.j / Math.max(1, n - 1)) * span).duration(Story.dur(260)).ease(d3.easeBackOut.overshoot(1.4))
      .attr('r', g.r);
    L.t(st.labels[0].interrupt(), 450, delay0).attr('opacity', 1);
    L.t(st.key.interrupt(), 450, delay0 + 250).attr('opacity', 1);
    st.animUntil = performance.now() + delay0 + span + 400;
  }

  /** 1.2: all three blocks, the bracket, and the title, at full strength. */
  function stateFull(ctx, anim, prev) {
    const st = ctx.state, g = st.g, T = tr(anim);
    T(st.frame, 750).attr('transform', `translate(${g.offX},${g.off1})`);
    T(st.dots[0], 300).attr('r', g.r);
    T(st.labels[0], 300).attr('opacity', 1);
    T(st.key, 300).attr('opacity', 1);

    // The e-book and print blocks fill in when they arrive from 1.1; on a redraw they are already there.
    const arriving = anim && prev === 0;
    const fill = (i, start, span) => {
      const n = st.dots[i].size();
      T(st.labels[i], 400, arriving ? start - 80 : 0).attr('opacity', 1);
      if (!arriving) { T(st.dots[i], 300).attr('r', g.r); return; }
      st.dots[i].attr('r', 0).transition()
        .delay((d) => start + (d.j / Math.max(1, n - 1)) * span).duration(240).ease(d3.easeBackOut.overshoot(1.4))
        .attr('r', g.r);
    };
    fill(1, 520, 800);
    fill(2, 1400, 380);
    T(st.title, 500, arriving ? 300 : 0).attr('opacity', 1);
    T(st.bracket, 500, arriving ? 1900 : 0).attr('opacity', 1);
    st.animUntil = anim ? performance.now() + (arriving ? 2600 : 0) + 800 : 0;
  }
})();
