/* decision.js - scene 2, "The question" (side layout, 2 steps).
 *
 * One point per step, the same in every mode and layout (presenter mode leads; reader mode adds only its prose under the
 * headline). The graphic makes its point alone, read top-down, since the room reads it before the caption.
 *   2.1  one number, read as a sentence: "The book budget gets an extra / $9.4 million / for [tablet] e-books and
 *        [headphones] e-audiobooks", each format with its icon and swatch. It is the number Part 4 comes back to;
 *        the headline carries the $69.4 million and the years, and the presenter says the vote and the budget.
 *   2.2  the number leaves and one bar arrives under its title, "The book budget, 2027-2033" (the levy's years),
 *        split into [book] print, [tablet] e-books, and [headphones] e-audiobooks, each share a "?". No data: the cuts keep moving to a new random split every few seconds, as
 *        long as the step is on screen. The headline asks the question; the four parts it depends on are the next
 *        slide, #agenda.
 * Everything here is HTML inside .viz (aria-hidden): the card text, ctx.describe and the data table carry the
 * content. Layout is computed from ctx.width/ctx.height and measured element sizes; motion is CSS transforms
 * and opacity with durations from ctx.dur, so reduced motion shows each end state at once.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
  // The budget's three parts, left to right: [format, name].
  const PARTS = [['Print', 'Print'], ['E-book', 'E-books'], ['E-audiobook', 'E-audiobooks']];
  // The cycling split: each share stays within these limits, and each new split moves the cuts by at least MOVE in
  // all (so every change is visible). Glide, then hold, in ms. With reduced motion the bar rests at even thirds.
  const SHARE = [0.18, 0.55], MOVE = 0.22, GLIDE = 1200, HOLD = 1800;
  const EVEN = [1 / 3, 2 / 3];
  const SOURCES = { collections: 'spl_levy_factsheet_2026', vote: 'kc_elections_2026_08', budget: 'spl_summary_2025' };

  const million = (v) => '$' + d3.format('.1f')(v / 1e6) + ' million';
  const longDate = (iso) => d3.timeFormat('%B %-d, %Y')(d3.timeParse('%Y-%m-%d')(iso));
  /** The levy's new money for e-books and e-audiobooks. */
  const newDigital = (lv) => (lv.added.find((a) => /e-books/i.test(a.item)) || {}).usd;

  /** Apply transform/opacity to an element, animated (dur > 0) or at once. */
  function setState(el, st, dur, delay) {
    el.style.transition = dur > 0
      ? `transform ${dur}ms ${EASE} ${delay || 0}ms, opacity ${dur}ms ${EASE} ${delay || 0}ms`
      : 'none';
    if (st.transform !== undefined) el.style.transform = st.transform;
    if (st.opacity !== undefined) el.style.opacity = String(st.opacity);
  }

  /** Font size in px of a CSS length such as var(--chart-font-lg), resolved in context. */
  function cssPx(parent, value) {
    const probe = document.createElement('span');
    probe.style.fontSize = value;
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    parent.appendChild(probe);
    const px = parseFloat(getComputedStyle(probe).fontSize) || 16;
    probe.remove();
    return px;
  }

  /** A format's icon, swatch, and name, inline in text (the icon also names the format without its color).
   *  CSS lines them up as the charts' format labels do: the icon centered on the capitals, the swatch standing
   *  on the baseline as tall as a capital. */
  function fmtMark(ctx, parent, fmt, name) {
    parent.append('span').attr('class', 'dc-fmt-icon').html(L.iconHTML(L.ICON_OF[fmt], 22));
    parent.append('span').attr('class', 'dc-fmt-sw').style('background', ctx.color(fmt));
    parent.append('span').attr('class', 'dc-fmt-name').text(name);
  }

  /* ---------- 2.1: the one number, read as a sentence ---------- */
  function buildNumber(ctx, stage) {
    const big = stage.append('div').attr('class', 'dc-big');
    // Generic, not "the levy": the room reads this before the headline, which says where the money comes from.
    big.append('div').attr('class', 'dc-big-lead').text('The book budget gets an extra');
    big.append('div').attr('class', 'dc-big-value').text(million(newDigital(ctx.data.levy)));
    const forRow = big.append('div').attr('class', 'dc-big-for');
    forRow.append('span').text('for ');
    fmtMark(ctx, forRow.append('span').attr('class', 'dc-fmt'), 'E-book', 'e-books');
    forRow.append('span').text(' and ');
    fmtMark(ctx, forRow.append('span').attr('class', 'dc-fmt'), 'E-audiobook', 'e-audiobooks');
    return big.node();
  }

  /* ---------- 2.2: the budget as one bar, split three ways ---------- */
  function buildSplit(ctx, stage) {
    const root = stage.append('div').attr('class', 'dc-split');
    const title = root.append('div').attr('class', 'dc-split-title').text(`The book budget, ${ctx.data.levy.years.replace(/[–—]/g, '-')}`);
    const bar = root.append('div').attr('class', 'dc-bar');
    const segs = PARTS.map(([fmt]) => {
      const seg = bar.append('div').attr('class', 'dc-seg').style('background', ctx.color(fmt));
      seg.append('span').attr('class', 'dc-seg-q').text('?');
      return seg.node();
    });
    // The whole budget before it splits: one neutral bar over the three parts, fading out as they color in.
    const whole = bar.append('div').attr('class', 'dc-whole').node();
    const cuts = [0, 1].map(() => bar.append('div').attr('class', 'dc-cut').node());
    const labs = PARTS.map(([fmt, name]) => {
      const lab = root.append('div').attr('class', 'dc-lab');
      fmtMark(ctx, lab.append('span').attr('class', 'dc-fmt'), fmt, name);
      return lab.node();
    });
    return { root: root.node(), title: title.node(), bar: bar.node(), whole, segs, cuts, labs, at: EVEN };
  }

  /** Put the cuts at shares [a, b] of the bar: the parts, the cuts, and the labels under each part's middle (kept
   *  inside the bar's ends, and apart when a part is narrow). */
  function setCuts(S, ab) {
    const B = S.split, bw = S.lay.barW, gap = S.lay.gap;
    B.at = ab;
    const edges = [0, ab[0], ab[1], 1].map((f) => f * bw);
    B.segs.forEach((seg, i) => {
      const x0 = edges[i] + (i ? gap / 2 : 0), x1 = edges[i + 1] - (i < 2 ? gap / 2 : 0);
      seg.style.left = x0 + 'px';
      seg.style.width = Math.max(0, x1 - x0) + 'px';
    });
    B.cuts.forEach((c, i) => { c.style.left = edges[i + 1] + 'px'; });
    // Labels: centered under their parts, then nudged apart left to right and back inside the bar.
    const w = S.lay.labW, x = B.labs.map((_, i) => (edges[i] + edges[i + 1]) / 2 - w[i] / 2);
    const pad = S.lay.labGap;
    for (let i = 1; i < 3; i++) x[i] = Math.max(x[i], x[i - 1] + w[i - 1] + pad);
    x[2] = Math.min(x[2], bw - w[2]);
    for (let i = 1; i >= 0; i--) x[i] = Math.min(x[i], x[i + 1] - w[i] - pad);
    x[0] = Math.max(x[0], 0);
    B.labs.forEach((lab, i) => { lab.style.left = Math.round(S.lay.barX + x[i]) + 'px'; });
  }

  /** A random split within SHARE, far enough (MOVE) from the current one; returned as its two cuts. */
  function nextCuts(at) {
    for (let k = 0; k < 200; k++) {
      const r = [Math.random(), Math.random(), Math.random()].map((v) => 0.5 + v);
      const sum = r[0] + r[1] + r[2];
      const sh = r.map((v) => v / sum);
      if (sh.some((v) => v < SHARE[0] || v > SHARE[1])) continue;
      const ab = [sh[0], sh[0] + sh[1]];
      if (Math.abs(ab[0] - at[0]) + Math.abs(ab[1] - at[1]) >= MOVE) return ab;
    }
    return EVEN;
  }

  /** The cycle: hold, then glide to a new random split, for as long as it runs. A move is skipped (the timer keeps
   *  ticking) while the scene is off screen or the tab is hidden, so nothing animates unseen. */
  function startCycle(ctx, S, delay) {
    stopCycle(S);
    const tick = () => {
      const r = ctx.el.getBoundingClientRect();
      const seen = !document.hidden && r.bottom > 0 && r.top < innerHeight;
      if (seen) {
        const from = S.split.at.slice(), to = nextCuts(from);
        d3.select(S.split.bar).transition('cuts').duration(GLIDE).ease(d3.easeCubicInOut).tween('cuts', () => {
          const i = d3.interpolate(from, to);
          return (u) => setCuts(S, i(u));
        });
      }
      S.timer = setTimeout(tick, GLIDE + HOLD);
    };
    S.timer = setTimeout(tick, delay);
  }
  function stopCycle(S) {
    clearTimeout(S.timer);
    S.timer = null;
    if (S.split) d3.select(S.split.bar).interrupt('cuts');
  }

  /* ---------- layout: the number, and the bar with its labels, each centered ---------- */
  function layout(ctx, S) {
    const W = ctx.width, H = ctx.height;
    const big = S.big;
    big.style.width = 'max-content';
    const bw = big.offsetWidth, bh = big.offsetHeight;
    const s = Math.min(1, W / bw, H / bh); // phones: the number shrinks to fit
    const num = { x: (W - bw * s) / 2, y: (H - bh * s) / 2, s };

    // The bar: nearly the graphic's width; its height in proportion to the type, so it keeps its share of a
    // projected screen. Title above, labels below, the three centered on the graphic's height.
    const B = S.split, fs = S.fsLg;
    const barW = Math.round(Math.min(W * 0.94, fs * 52));
    const barH = Math.round(Math.min(fs * 4.2, H * 0.3));
    const barX = Math.round((W - barW) / 2);
    B.root.style.fontSize = Math.round(fs * (Story.isNarrow() ? 1.05 : 1.35)) + 'px';
    B.root.classList.toggle('dc-split-narrow', Story.isNarrow()); // phones: each label's name under its marks
    B.bar.style.left = barX + 'px';
    B.bar.style.width = barW + 'px';
    B.bar.style.height = barH + 'px';
    B.bar.style.fontSize = Math.round(barH * 0.62) + 'px';
    const labW = B.labs.map((l) => l.offsetWidth), labH = Math.max(...B.labs.map((l) => l.offsetHeight));
    const em = parseFloat(B.root.style.fontSize);
    B.title.style.width = 'max-content';
    const tw = Math.min(W, B.title.offsetWidth), th = B.title.offsetHeight;
    const total = th + em * 0.6 + barH + em * 0.7 + labH;
    const top = Math.max(0, (H - total) / 2);
    B.title.style.left = Math.round((W - tw) / 2) + 'px';
    B.title.style.top = Math.round(top) + 'px';
    const barY = Math.round(top + th + em * 0.6);
    B.bar.style.top = barY + 'px';
    B.labs.forEach((l) => { l.style.top = Math.round(barY + barH + em * 0.7) + 'px'; });
    return { num, barW, barX, gap: Math.max(3, Math.round(fs * 0.25)), labW, labGap: em * 0.8 };
  }
  const place = (p, dy) => `translate(${Math.round(p.x)}px, ${Math.round(p.y + (dy || 0))}px) scale(${p.s})`;

  Story.scene('decision', {
    destroy(ctx) { stopCycle(ctx.state); },

    init(ctx) {
      const S = ctx.state;
      const stage = d3.select(ctx.viz).append('div').attr('class', 'dc-stage');
      S.fsLg = cssPx(ctx.viz, 'var(--chart-font-lg)');
      S.big = buildNumber(ctx, stage);
      S.split = buildSplit(ctx, stage);
      S.lay = layout(ctx, S);
      setCuts(S, S.split.at);

      const lv = ctx.data.levy;
      const src = (id) => (ctx.data.sources[id] ? ctx.data.sources[id].title : id);
      ctx.table({
        title: 'The question: the levy money',
        caption: 'The levy money for collections, its new money for e-books and e-audiobooks, the vote, and the 2025 books-and-materials budget.',
        columns: [
          { key: 'item', label: 'Item' },
          { key: 'value', label: 'Value' },
          { key: 'source', label: 'Source' },
        ],
        rows: [
          { item: `Levy money for collections, ${lv.years}`, value: million(lv.collections), source: src(SOURCES.collections) },
          { item: `New levy money for e-books and e-audiobooks, ${lv.years}`, value: million(newDigital(lv)), source: src(SOURCES.collections) },
          { item: `Levy vote, ${longDate(lv.vote_date)}`, value: ctx.fmt.pct(lv.vote_yes, 1) + ' yes', source: src(SOURCES.vote) },
          { item: 'Books-and-materials budget, 2025', value: million(lv.materials_budget_2025) + ' a year', source: src(SOURCES.budget) },
        ],
        csv: 'data/levy.csv',
      });
    },

    render(ctx, step, prev) {
      const S = ctx.state;
      const anim = prev !== -1 && !ctx.reduced;
      const asked = step >= 1;
      // The number leaves as the budget arrives.
      setState(S.big, { transform: place(S.lay.num, asked ? 14 : 0), opacity: asked ? 0 : 1 }, anim ? 500 : 0, 0);

      // The budget arrives whole and colors into its three parts; then the cuts keep moving to new splits.
      const B = S.split;
      const show = (el, delay, dur) => setState(el, { transform: 'none', opacity: 1 }, anim ? dur : 0, anim ? delay : 0);
      const hide = (el, dy) => setState(el, { transform: `translateY(${dy}px)`, opacity: 0 }, anim ? 240 : 0, 0);
      if (asked) {
        show(B.title, 160, 480);
        show(B.bar, 160, 480);
        setState(B.whole, { opacity: 0 }, anim ? 600 : 0, anim ? 700 : 0);
        B.labs.forEach((l, i) => show(l, 700 + i * 120, 420));
        B.cuts.forEach((c) => show(c, 900, 300));
        B.segs.forEach((g) => setState(g.firstChild, { opacity: 1 }, anim ? 400 : 0, anim ? 900 : 0));
        if (ctx.reduced) { stopCycle(S); setCuts(S, EVEN); } else if (!S.timer) startCycle(ctx, S, anim ? 1600 : 600);
      } else {
        stopCycle(S);
        setCuts(S, EVEN);
        hide(B.title, 10);
        hide(B.bar, 14);
        B.labs.forEach((l) => hide(l, 8));
        B.cuts.forEach((c) => hide(c, 0));
        setState(B.whole, { opacity: 1 }, 0, 0);
        B.segs.forEach((g) => setState(g.firstChild, { opacity: 0 }, 0, 0));
      }

      ctx.describe(asked
        ? `One bar for the book budget, ${ctx.data.levy.years}, split into print, e-books, and e-audiobooks, with a question mark for each share. The cuts between them keep moving to new splits.`
        : `The book budget gets an extra ${million(newDigital(ctx.data.levy))} for e-books and e-audiobooks.`);
    },
  });
})();
