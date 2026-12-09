/* decision.js - scene 2, "The question" (side layout, 2 steps).
 *
 * One point per step, the same in every mode and layout (talk mode leads; reading mode adds only its prose under the
 * headline). The graphic makes its point alone, read top-down, since the room reads it before the caption.
 *   2.1  one number, read as a sentence: "The book budget gets an extra / $9.4 million / for [tablet] e-books and
 *        [headphones] e-audiobooks", each format with its icon and swatch. It is the number Part 4 comes back to;
 *        the headline carries the $69.4 million and the years, and the presenter says the vote and the budget.
 *   2.2  (bare: no headline, credit, or buttons) the number leaves and the question takes the graphic, as large as
 *        fits with its first line on one line, built in reading order: "From 2027, how should the book budget be
 *        split across / [book] print, [tablet] e-books, and [headphones] e-audiobooks / to decide how long readers
 *        wait?". The four parts it depends on are the next slide, #agenda.
 * Everything here is HTML inside .viz (aria-hidden): the card text, ctx.describe and the data table carry the
 * content. Layout is computed from ctx.width/ctx.height and measured element sizes; motion is CSS transforms
 * and opacity with durations from ctx.dur, so reduced motion shows each end state at once.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
  // The formats as a list inside the question's sentence: "print, e-books, and e-audiobooks".
  // [format, name, word before, punctuation after]: a comma stays with its format and "and" with the next, so a
  // narrow screen breaks the line at a space ("e-books," / "and e-audiobooks").
  const CHIPS = [['Print', 'print', '', ','], ['E-book', 'e-books', '', ','], ['E-audiobook', 'e-audiobooks', 'and ', '']];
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

  /* ---------- 2.2: the question, its formats a list inside the sentence ---------- */
  function buildQuestion(ctx, stage) {
    const q = stage.append('div').attr('class', 'dc-q');
    const head = q.append('div').attr('class', 'dc-q-part');
    head.append('p').attr('class', 'dc-q-text').text('From 2027, how should the book budget be split across');
    const row = q.append('div').attr('class', 'dc-fmts');
    // Each item, its comma or "and" included, appears as one piece, so the list builds as it is read.
    const items = CHIPS.map(([fmt, name, before, after], i) => {
      if (i) row.node().append(' ');
      const item = row.append('span').attr('class', 'dc-fmt-item');
      if (before) item.append('span').attr('class', 'dc-fmt-sep').text(before);
      fmtMark(ctx, item.append('span').attr('class', 'dc-fmt'), fmt, name);
      if (after) item.append('span').attr('class', 'dc-fmt-sep').text(after);
      return item.node();
    });
    const tail = q.append('div').attr('class', 'dc-q-part');
    const p = tail.append('p').attr('class', 'dc-q-text');
    // One question: the split is how the library decides the wait. Only what is asked is in full ink, as in 2.1:
    // the formats and the wait; the words around them are quiet.
    p.append('span').text('to decide ');
    p.append('span').attr('class', 'dc-q-key').text('how long readers wait?');
    return { q: q.node(), head: head.node(), items, tail: tail.node() };
  }

  /** Fit the question's font size to the graphic: the largest at which it fits the height and, with `lines`, its
   *  first line stays one line and the formats share one line. Phones (no `lines`) wrap it, so it stays large.
   *  Returns its height. */
  function fitQuestion(q, w, avail, fsMax, fsMin, lines) {
    q.style.width = w + 'px';
    const fmts = q.querySelectorAll('.dc-fmt');
    const oneRow = () => !lines || fmts.length < 2 || fmts[fmts.length - 1].offsetTop === fmts[0].offsetTop;
    const head = q.querySelector('.dc-q-text');
    const headFits = () => !lines || head.offsetHeight < parseFloat(getComputedStyle(head).lineHeight) * 1.5;
    let fs = fsMax;
    for (; fs > fsMin; fs -= 1) {
      q.style.fontSize = fs + 'px';
      if (q.offsetHeight <= avail && oneRow() && headFits()) break;
    }
    q.style.fontSize = fs + 'px';
    return q.offsetHeight;
  }

  /* ---------- layout: the number and the question, each centered on its own ---------- */
  function layout(ctx, S) {
    const W = ctx.width, H = ctx.height;
    const big = S.big;
    big.style.width = 'max-content';
    const bw = big.offsetWidth, bh = big.offsetHeight;
    const s = Math.min(1, W / bw, H / bh); // phones: the number shrinks to fit
    const num = { x: (W - bw * s) / 2, y: (H - bh * s) / 2, s };

    // The question as large as fits the whole graphic, then centered on its own width (its longest line).
    const q = S.question.q;
    const qh = fitQuestion(q, W, H, Math.round(S.fsLg * 2.1), Math.max(15, Math.round(S.fsLg * 0.95)), !Story.isNarrow());
    q.style.width = 'max-content';
    const qw = Math.min(W, Math.ceil(q.getBoundingClientRect().width)); // rounded up: a pixel short wraps the line
    q.style.width = qw + 'px';
    q.style.left = Math.round((W - qw) / 2) + 'px';
    q.style.top = Math.round(Math.max(0, (H - qh) / 2)) + 'px';
    return { num };
  }
  const place = (p, dy) => `translate(${Math.round(p.x)}px, ${Math.round(p.y + (dy || 0))}px) scale(${p.s})`;

  Story.scene('decision', {
    init(ctx) {
      const S = ctx.state;
      const stage = d3.select(ctx.viz).append('div').attr('class', 'dc-stage');
      S.fsLg = cssPx(ctx.viz, 'var(--chart-font-lg)');
      S.big = buildNumber(ctx, stage);
      S.question = buildQuestion(ctx, stage);
      S.lay = layout(ctx, S);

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
      // The number leaves as the question arrives.
      setState(S.big, { transform: place(S.lay.num, asked ? 14 : 0), opacity: asked ? 0 : 1 }, anim ? 500 : 0, 0);

      // The question builds in reading order: first line, then each format, then the last line.
      const Q = S.question;
      const on = (el, delay, dur) => setState(el, { transform: 'none', opacity: 1 }, anim ? dur : 0, anim ? delay : 0);
      const off = (el, dy) => setState(el, { transform: `translateY(${dy}px)`, opacity: 0 }, anim ? 240 : 0, 0);
      if (asked) {
        on(Q.head, 160, 520);
        Q.items.forEach((c, i) => on(c, 520 + i * 230, 380));
        on(Q.tail, 520 + Q.items.length * 230 + 80, 480);
      } else {
        off(Q.head, 14);
        Q.items.forEach((c) => off(c, 8));
        off(Q.tail, 10);
      }

      ctx.describe(asked
        ? 'The question: from 2027, how should the book budget be split across print, e-books, and e-audiobooks to decide how long readers wait? The three formats appear in turn.'
        : `The book budget gets an extra ${million(newDigital(ctx.data.levy))} for e-books and e-audiobooks.`);
    },
  });
})();
