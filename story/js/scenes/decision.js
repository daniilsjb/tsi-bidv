/* decision.js - scene 2, "The decision" (side layout, 2 steps).
 *
 * Stat tiles, not charts: one number is a tile (dataviz anti-patterns). A docked thumbnail of the Theo of
 * Golden queue stays top-left with the ringed reader, labeled "Number 2,700": from this scene on the story is
 * about the library's decision, so the graphic names the reader by number.
 *   2.1  tile "$69.4 million for collections, 2027-2033" (75% yes, 4 August 2026) and a smaller tile
 *        "$11.3 million a year", the books-and-materials budget (2025).
 *   2.2  the tiles step back into a quiet row at the bottom (the boxes fade; the text turns --muted at full
 *        opacity, so it stays legible); the question takes the stage, and three format chips (icon + swatch +
 *        name) appear in sequence.
 * Everything here is HTML inside .viz (aria-hidden): the card text, ctx.describe and the data table carry the
 * content. Layout is computed from ctx.width/ctx.height and measured element sizes; motion is CSS transforms
 * and opacity with durations from ctx.dur, so reduced motion shows each end state at once.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
  const CHIPS = [['Print', 'Print'], ['E-book', 'E-books'], ['E-audiobook', 'E-audiobooks']];
  const SOURCES = { collections: 'spl_levy_factsheet_2026', vote: 'kc_elections_2026_08', budget: 'spl_summary_2025', holds: 'spl_blog_audio_2026' };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const million = (v) => '$' + d3.format('.1f')(v / 1e6) + ' million';
  const longDate = (iso) => d3.timeFormat('%B %-d, %Y')(d3.timeParse('%Y-%m-%d')(iso));

  /** Apply transform/opacity to an element, animated (dur > 0) or at once. */
  function setState(el, st, dur, delay) {
    el.style.transition = dur > 0
      ? `transform ${dur}ms ${EASE} ${delay || 0}ms, opacity ${dur}ms ${EASE} ${delay || 0}ms`
      : 'none';
    if (st.transform !== undefined) el.style.transform = st.transform;
    if (st.opacity !== undefined) el.style.opacity = String(st.opacity);
  }
  /** A tile steps back: its box fades and its text turns --muted (CSS, .is-quiet), on the tile's own timing. */
  function setQuiet(el, quiet, dur, delay) {
    el.style.setProperty('--dc-fade-dur', (dur > 0 ? dur : 0) + 'ms');
    el.style.setProperty('--dc-fade-delay', (dur > 0 ? delay || 0 : 0) + 'ms');
    el.classList.toggle('is-quiet', quiet);
  }
  const place = (p) => `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) scale(${p.s})`;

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

  /* ---------- the docked queue thumbnail ---------- */
  function buildThumb(ctx, stage) {
    const D = ctx.data;
    const holds = D.theo.holds['E-audiobook'];
    const n = Math.round(holds / 10); // 1 dot = 10 people waiting, as in scene 1
    const narrow = ctx.width / Story.typeScale() < 560; // larger type narrows sooner
    const perRow = narrow ? 27 : 30;
    const maxW = narrow ? Math.min(ctx.width * 0.45, 165) : clamp(ctx.width * 0.25, 190, 290);
    const step = Math.max(4, Math.floor((maxW / perRow) * 2) / 2);
    const rows = Math.ceil(n / perRow);
    const r = step * 0.34;
    const pad = Math.ceil(r + 4);
    const w = perRow * step + pad * 2;
    const h = rows * step + pad * 2;

    const box = stage.append('div').attr('class', 'dc-thumb');
    const cap = box.append('p').attr('class', 'dc-thumb-cap');
    cap.append('em').text(D.theo.title);
    cap.append('span').text(' e-audiobook queue');
    const row = box.append('div').attr('class', 'dc-thumb-row');
    const svg = row.append('svg')
      .attr('width', w).attr('height', h).attr('viewBox', `0 0 ${w} ${h}`)
      .style('width', w + 'px').style('height', h + 'px').attr('focusable', 'false');
    const g = svg.append('g').attr('transform', `translate(${pad},${pad})`);
    const dots = L.queue({ count: n, perRow, step });
    const oxblood = ctx.color('E-audiobook');
    g.selectAll('circle.dc-dot').data(dots.slice(0, n - 1)).join('circle')
      .attr('class', 'dc-dot').attr('cx', (d) => d.cx).attr('cy', (d) => d.cy).attr('r', r)
      .attr('fill', oxblood).attr('opacity', 0.4);
    const you = dots[n - 1];
    g.append('circle').attr('cx', you.cx).attr('cy', you.cy).attr('r', r).attr('fill', oxblood);
    g.append('circle').attr('cx', you.cx).attr('cy', you.cy).attr('r', r + 3)
      .attr('fill', 'none').attr('stroke', 'var(--ink)').attr('stroke-width', 1.7);
    // The reader by number: from here on the story is about the library's decision.
    const lab = row.append('p').attr('class', 'dc-you');
    lab.append('strong').text('Number ' + ctx.fmt.int(holds));
    box.append('p').attr('class', 'dc-thumb-key').text('1 dot = 10 people waiting');
    // Align the label's middle with the ringed dot (the last row).
    const lines = 1;
    const lineH = lab.node().offsetHeight / lines;
    const youFromBottom = h - (pad + you.cy);
    const mb = Math.round(youFromBottom - lineH / 2 - (lines - 1) * lineH);
    lab.style('margin-bottom', mb + 'px');
    if (mb < 0) row.style('margin-bottom', -mb + 'px'); // keep the hanging line inside the thumbnail's box
    return box.node();
  }

  /* ---------- the two tiles ---------- */
  function buildTiles(ctx, stage) {
    const lv = ctx.data.levy;
    const main = stage.append('div').attr('class', 'tile dc-tile dc-main');
    main.append('div').attr('class', 'tile-value').text(million(lv.collections));
    main.append('div').attr('class', 'tile-label').text('for collections, ' + lv.years);
    // Which part is new money for digital, so the later shortfall reads as a finding, not a contradiction.
    const newDigital = (lv.added.find((a) => /e-books/i.test(a.item)) || {}).usd;
    if (newDigital) {
      // Two lines, so the tile keeps the width of its label (a wider tile pushes the budget tile into the button).
      const nd = main.append('div').attr('class', 'dc-new');
      nd.append('span').text(`including ${million(newDigital)} of new money`);
      nd.append('span').text('for e-books and e-audiobooks');
    }
    const vote = main.append('div').attr('class', 'dc-vote');
    const people = vote.append('span').attr('class', 'dc-people');
    const yes = Math.round(lv.vote_yes * 4); // 75% = three in four voters
    for (let i = 0; i < 4; i++) people.append('span').attr('class', i < yes ? 'is-yes' : 'is-no').html(L.iconHTML('person', 20));
    vote.append('span').attr('class', 'dc-vote-text')
      .text(`${ctx.fmt.pct(lv.vote_yes)} of voters said yes, ${longDate(lv.vote_date)}`);

    const bud = stage.append('div').attr('class', 'tile dc-tile dc-budget');
    const v = bud.append('div').attr('class', 'tile-value');
    v.append('span').text(million(lv.materials_budget_2025));
    v.append('span').attr('class', 'dc-unit').text(' a year');
    bud.append('div').attr('class', 'tile-label').text('Books-and-materials budget (2025)');
    return { main: main.node(), bud: bud.node() };
  }

  /* ---------- the question with three format chips ---------- */
  function buildQuestion(ctx, stage) {
    const q = stage.append('div').attr('class', 'dc-q');
    const head = q.append('div').attr('class', 'dc-q-part');
    head.append('p').attr('class', 'dc-q-text').text('From 2027, how should the book budget be split across');
    const chipRow = q.append('div').attr('class', 'dc-chips');
    const chips = CHIPS.map(([fmt, name]) => {
      const c = chipRow.append('span').attr('class', 'dc-chip');
      c.append('span').attr('class', 'dc-chip-icon').html(L.iconHTML(L.ICON_OF[fmt], 22));
      c.append('span').attr('class', 'dc-chip-sw').style('background', ctx.color(fmt));
      c.append('span').attr('class', 'dc-chip-name').text(name);
      return c.node();
    });
    const tail = q.append('div').attr('class', 'dc-q-part');
    const p = tail.append('p').attr('class', 'dc-q-text');
    p.append('span').text('and how long should readers wait?');
    // The visual refrain: the ringed reader (number 2,700), the person the rules are about.
    const s = p.append('svg').attr('class', 'dc-q-you').attr('viewBox', '0 0 24 24').attr('focusable', 'false');
    s.append('circle').attr('cx', 12).attr('cy', 12).attr('r', 5).attr('fill', ctx.color('E-audiobook'));
    s.append('circle').attr('cx', 12).attr('cy', 12).attr('r', 9).attr('fill', 'none')
      .attr('stroke', 'var(--ink)').attr('stroke-width', 2);
    return { q: q.node(), head: head.node(), chips, tail: tail.node() };
  }

  /* ---------- layout: both states, computed once per init ---------- */
  function layout(ctx, S) {
    const W = ctx.width, H = ctx.height;
    const thumbH = S.thumb.offsetHeight;
    const gap = Math.round(clamp(H * 0.055, 16, 56));
    const tg = Math.round(clamp(gap * 0.5, 12, 26));
    const tileMain = S.tiles.main, tileBud = S.tiles.bud;

    // Natural tile sizes; side by side when they fit, otherwise stacked at one shared width.
    [tileMain, tileBud].forEach((t) => { t.style.width = 'max-content'; t.style.maxWidth = W + 'px'; });
    let w1 = tileMain.offsetWidth, w2 = tileBud.offsetWidth;
    const side = w1 + tg + w2 <= W;
    if (!side) { w1 = w2 = Math.min(W, Math.max(w1, w2)); }
    tileMain.style.width = w1 + 'px';
    tileBud.style.width = w2 + 'px';
    const h1 = tileMain.offsetHeight, h2 = tileBud.offsetHeight;
    const blockW = side ? w1 + tg + w2 : w1;
    const blockH = side ? Math.max(h1, h2) : h1 + tg + h2;

    // One content column, centered in the graphic: the thumbnail docks at its top-left, the tiles and the
    // question share its left edge.
    const colW = Math.min(W, Math.max(blockW, Math.min(W, 860)));
    const colX = Math.round((W - colW) / 2);
    S.thumb.style.left = colX + 'px';
    const top = thumbH + gap;

    // State A: the tiles, centered on the graphic's middle (level with the card) but clear of the thumbnail.
    const sA = Math.min(1, (H - top) / blockH, W / blockW);
    const yA = clamp(H / 2 - (blockH * sA) / 2, top, Math.max(top, H - blockH * sA));
    const A = side
      ? { main: { x: colX, y: yA, s: sA }, bud: { x: colX + (w1 + tg) * sA, y: yA, s: sA } }
      : { main: { x: colX, y: yA, s: sA }, bud: { x: colX, y: yA + (h1 + tg) * sA, s: sA } };

    // State B: the tiles as a quiet row along the bottom, at a size whose small print stays readable;
    // hidden when no such row fits (phones).
    const sB = Math.min(0.8, Math.max(0.55, 11.5 / S.fsLabel));
    const rowW = (w1 + w2) * sB + tg;
    const show = rowW <= W && Math.max(h1, h2) * sB <= H * 0.24;
    const B = { show };
    if (show) {
      const bx = Math.round(Math.min(colX, W - rowW));
      B.main = { x: bx, y: H - h1 * sB, s: sB };
      B.bud = { x: bx + w1 * sB + tg, y: H - h2 * sB, s: sB };
    } else {
      B.main = { x: A.main.x, y: A.main.y + 14, s: sA };
      B.bud = { x: A.bud.x, y: A.bud.y + 14, s: sA };
    }

    // The question fills the band between the thumbnail and the faded tiles, as large as fits.
    const qTop = top;
    const qBottom = show ? H - Math.max(h1, h2) * sB - gap : H;
    const qAvail = Math.max(60, qBottom - qTop);
    const q = S.question.q;
    q.style.width = colW + 'px';
    let fs = Math.round(S.fsLg * 1.62);
    const fsMin = Math.max(15, Math.round(S.fsLg * 0.95));
    for (; fs > fsMin; fs -= 1) {
      q.style.fontSize = fs + 'px';
      if (q.offsetHeight <= qAvail) break;
    }
    q.style.fontSize = fs + 'px';
    const qh = q.offsetHeight;
    q.style.left = colX + 'px';
    q.style.top = Math.round(clamp(H / 2 - qh / 2, qTop, Math.max(qTop, qBottom - qh))) + 'px';
    return { A, B };
  }

  Story.scene('decision', {
    init(ctx) {
      const S = ctx.state;
      const stage = d3.select(ctx.viz).append('div').attr('class', 'dc-stage');
      S.fsLg = cssPx(ctx.viz, 'var(--chart-font-lg)');
      S.thumb = buildThumb(ctx, stage);
      S.tiles = buildTiles(ctx, stage);
      S.fsLabel = parseFloat(getComputedStyle(S.tiles.main.querySelector('.dc-vote')).fontSize) || 14;
      S.question = buildQuestion(ctx, stage);
      S.lay = layout(ctx, S);

      const lv = ctx.data.levy;
      const src = (id) => (ctx.data.sources[id] ? ctx.data.sources[id].title : id);
      ctx.table({
        title: 'The decision: the money and the queue',
        caption: 'The levy money for collections, the 2025 books-and-materials budget, and the queue in the corner.',
        columns: [
          { key: 'item', label: 'Item' },
          { key: 'value', label: 'Value' },
          { key: 'source', label: 'Source' },
        ],
        rows: [
          { item: `Levy money for collections, ${lv.years}`, value: million(lv.collections), source: src(SOURCES.collections) },
          { item: `Levy vote, ${longDate(lv.vote_date)}`, value: ctx.fmt.pct(lv.vote_yes, 1) + ' yes', source: src(SOURCES.vote) },
          { item: 'Books-and-materials budget, 2025', value: million(lv.materials_budget_2025) + ' a year', source: src(SOURCES.budget) },
          { item: `${ctx.data.theo.title} e-audiobook holds, ${longDate(ctx.data.theo.holds_date)}`, value: ctx.fmt.int(ctx.data.theo.holds['E-audiobook']), source: src(SOURCES.holds) },
        ],
        csv: 'data/levy.csv',
      });
    },

    render(ctx, step, prev) {
      const S = ctx.state;
      const anim = prev !== -1 && !ctx.reduced;
      const asked = step >= 1;
      const st = asked ? S.lay.B : S.lay.A;
      // Stepping back fades the boxes only; the text stays at full opacity in --muted (A11Y-3). Phones,
      // where no quiet row fits, hide the tiles.
      const tileOpacity = asked && !S.lay.B.show ? 0 : 1;
      const move = anim ? 700 : 0;
      setState(S.tiles.main, { transform: place(st.main), opacity: tileOpacity }, move, 0);
      setState(S.tiles.bud, { transform: place(st.bud), opacity: tileOpacity }, move, anim ? 60 : 0);
      setQuiet(S.tiles.main, asked, move, 0);
      setQuiet(S.tiles.bud, asked, move, anim ? 60 : 0);

      // The question builds in reading order: first line, then each chip, then the last line.
      const Q = S.question;
      const on = (el, delay, dur) => setState(el, { transform: 'none', opacity: 1 }, anim ? dur : 0, anim ? delay : 0);
      const off = (el, dy) => setState(el, { transform: `translateY(${dy}px)`, opacity: 0 }, anim ? 240 : 0, 0);
      if (asked) {
        on(Q.head, 160, 520);
        Q.chips.forEach((c, i) => on(c, 520 + i * 230, 380));
        on(Q.tail, 520 + Q.chips.length * 230 + 80, 480);
      } else {
        off(Q.head, 14);
        Q.chips.forEach((c) => off(c, 8));
        off(Q.tail, 10);
      }

      const lv = ctx.data.levy;
      const num = ctx.fmt.int(ctx.data.theo.holds['E-audiobook']);
      ctx.describe(asked
        ? `The decision, as a question: from 2027, how should the book budget be split across print, e-books, and e-audiobooks, and how long should readers wait? Three format chips appear in turn. The two money tiles sit quietly below, and the queue thumbnail, with number ${num} ringed, stays in the corner.`
        : `Two tiles: ${million(lv.collections)} for collections, ${lv.years}, approved by ${ctx.fmt.pct(lv.vote_yes)} of voters on ${longDate(lv.vote_date)}; and the books-and-materials budget, ${million(lv.materials_budget_2025)} in 2025. A small picture of the ${ctx.data.theo.title} queue sits in the corner, with number ${num} ringed.`);
    },
  });
})();
