/* readers.js - scene 3 "Where readers went" (5 steps, one claim each).
 *
 * A 10x10 waffle (1 square = 1 of every 100 books borrowed) filled in a fixed format order (print, e-book,
 * e-audiobook) with direct labels and a large period label; under it a context strip of monthly first checkouts
 * with hatched disruption bands and a marker on the period the waffle shows.
 * Each keypress is one state change: the waffle flips to the step's period and the strip is drawn on through
 * the end of that period, never further. A disruption band and its label appear as the line reaches them.
 *
 *   3.1  2016 (66 / 24 / 10). Strip through December 2016; the rest of the axis stays empty.
 *   3.2  2019 (54 / 29 / 17). Strip through December 2019; "Print steady" on the flat print line. A line in the
 *        waffle keeps where print ended in 2016.
 *   3.3  2020 (23 / 50 / 27). Strip through December 2020; the closures band, and "Print below 100 a month" at
 *        the April-July collapse. The waffle's line moves to where print ended in 2019, the pre-pandemic mark.
 *   3.4  2025 (31 / 35 / 34). Strip through December 2025; the cyberattack band, and a dashed "2019 level" for
 *        print's 2019 monthly average. The waffle keeps the 2019 line.
 *   3.5  Jan-Aug 2026 (28 / 35 / 37); e-audiobook squares stay saturated, the rest fade; no reference line; three
 *        momentum tiles (Jan-Aug 2026 vs Jan-Aug 2025). The card gives both counts; the switch (R) shows SPL's
 *        39 / 30 / 31. The switch has no step of its own, which would read as a retraction.
 * A renewals switch (button[role=switch], "Count renewals", R key, a hover note) sits in the header row, right of
 * the period label, only where SPL publishes renewals-inclusive print (2025 and Jan-Aug 2026 on screen).
 * Nothing sits above the chart, and there is no "first checkouts" chip: the strip's title names the counting.
 * With renewals on, the waffle's first-checkout reference line and the e-audiobook emphasis step aside, so the
 * waffle never mixes counting bases; the strip always counts first checkouts.
 *
 * Squares and the strip are pointer-only (hover); every value is also in the card, the description and
 * "Show the data". Every number comes from window.STORY_DATA (hundred, monthly, events, readers_context,
 * momentum). Classic script.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const Story = window.Story;
  const FORMATS = L.FORMATS; // ['Print', 'E-book', 'E-audiobook']

  // ref: the period whose print boundary the waffle keeps as a line. note: the strip annotation of the step.
  const STEPS = [
    { period: '2016', renew: false, ref: null, note: null, focus: null, momentum: false },
    { period: '2019', renew: false, ref: '2016', note: 'steady', focus: null, momentum: false },
    { period: '2020', renew: false, ref: '2019', note: 'low', focus: null, momentum: false },
    { period: '2025', renew: false, ref: '2019', note: 'level', focus: null, momentum: false },
    { period: '2026 Jan-Aug', renew: false, ref: null, note: null, focus: 'E-audiobook', momentum: true },
  ];
  const REF_PERIODS = ['2016', '2019'];
  const STEADY_SPAN = ['2016-01', '2019-12']; // the flat stretch "Print steady" labels
  const LEVEL_YEAR = '2019';                  // the dashed print reference on 3.4
  const LEVEL_STEP = 3;

  // Plain labels and description names for the disruption bands (dates and notes come from STORY_DATA.events).
  const EVENT_LABEL = { covid_closure: 'Branches closed', cyberattack: 'Cyberattack' };
  const EVENT_NAME = { covid_closure: 'the branch closures', cyberattack: 'the cyberattack' };

  // The switch's hover notes (also its accessible description).
  const NOTE_OFF = 'Off: first checkouts, as in this data. On: print with renewals, as SPL counts it.';
  const NOTE_PUBLISHED = 'On: print with renewals, SPL’s published figure. Off: first checkouts, as in this data.';
  const NOTE_ESTIMATED = 'On: print with renewals, estimated from 2025’s ratio. Off: first checkouts, as in this data.';

  // Motion (ms, before ctx.dur): squares re-color in reading order with a short stagger.
  const SQ_DUR = 320;
  const STAGGER_TOTAL = 260;
  const MOVE_DUR = 620;
  const NOTE_DELAY = 380; // a strip annotation fades in once the line has reached what it names
  const FLIP_MIN = 0.3;  // a flipping square shrinks to this share of its height (not to a sliver)
  const MIN_SQ_WITH_STRIP = 10; // below this square size the strip is left out and the waffle takes its room

  // De-emphasized squares take a lighter shade of their hue, not a pale tint, so identity survives a washed-out
  // projector: mixed toward the page in light, toward --fade in dark (a dark page would turn them muddy). Faded
  // labels switch to --muted (no opacity).
  function fadedColor(ctx, color) {
    const dark = document.documentElement.dataset.theme === 'dark';
    return d3.interpolateRgb(ctx.color(dark ? '--fade' : '--page'), color)(0.45);
  }

  let activeCtx = null; // the live context, for the R key and the section listener

  /* ---------- Small helpers ---------- */
  const pct0 = (v) => d3.format('.0%')(v);
  const pct1 = (v) => d3.format('.1%')(v);
  const signed = (v) => d3.format('+.1%')(v).replace('-', '−');
  const plain = (v) => d3.format('+.1%')(v).replace('−', '-'); // for screen-reader text
  const millions = (v) => d3.format('.2f')(v / 1e6) + ' million';
  const monthName = d3.timeFormat('%b %Y');
  const monthLong = d3.timeFormat('%B %Y');
  const monthOnly = d3.timeFormat('%B');
  const parseMonth = d3.timeParse('%Y-%m');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const andList = (a) => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]);

  function periodMonths(p) {
    return p === '2026 Jan-Aug' ? ['2026-01', '2026-08'] : [p + '-01', p + '-12'];
  }
  function periodYear(p) { return p.slice(0, 4); }
  function periodQualifier(p) { return p.indexOf('Jan-Aug') >= 0 ? 'Jan-Aug' : ''; }
  function periodLong(p) { return p === '2026 Jan-Aug' ? 'January-August 2026' : p; }
  /** The last year a step has shown (the strip, the table, and the description stop there). */
  function shownYear(step) { return +periodYear(STEPS[Math.max(0, Math.min(STEPS.length - 1, step))].period); }
  /** "March-December 2020" for a span inside one year, else "December 2019-March 2020". */
  function monthRange(a, b) {
    const pa = parseMonth(a), pb = parseMonth(b);
    if (a.slice(0, 4) === b.slice(0, 4)) return a === b ? monthLong(pa) : `${monthOnly(pa)}-${monthLong(pb)}`;
    return `${monthLong(pa)}-${monthLong(pb)}`;
  }
  /** "April to July 2020", for running text. */
  function monthSpan(a, b) {
    const pa = parseMonth(a), pb = parseMonth(b);
    return a.slice(0, 4) === b.slice(0, 4) ? `${monthOnly(pa)} to ${monthLong(pb)}` : `${monthLong(pa)} to ${monthLong(pb)}`;
  }

  function rowOf(data, period, basis) {
    return data.hundred.find((h) => h.period === period && h.basis === basis);
  }
  function renewalsAvailable(data, period) { return !!rowOf(data, period, 'renewals'); }

  /** The months of the closures when print all but stopped (at most readers_context.print_max_month_apr_jul_2020),
   *  and the round ceiling the annotation names ("below 100 a month"). */
  function printDip(data) {
    const ev = data.events.find((e) => e.id === 'covid_closure');
    const most = data.readers_context.print_max_month_apr_jul_2020;
    const ms = data.monthly.filter((d) => ev && d.date >= ev.start && d.date <= ev.end && d.Print <= most);
    if (!ms.length) return null;
    return { start: ms[0].date, end: ms[ms.length - 1].date, most, cap: (Math.floor(most / 100) + 1) * 100 };
  }

  function fontPx(svg, cls) {
    const t = svg.append('text').attr('class', cls).attr('x', -9999).attr('y', -9999).text('0');
    const px = parseFloat(getComputedStyle(t.node()).fontSize) || 14;
    t.remove();
    return px;
  }
  function textW(svg, text, cls) {
    const t = svg.append('text').attr('class', cls || '').attr('x', -9999).attr('y', -9999).text(text);
    const w = t.node().getComputedTextLength();
    t.remove();
    return w;
  }
  /** Fade a selection in or out (animated with the scene's motion, instant otherwise). */
  function fade(ctx, sel, on, animate, ms = 400) {
    if (!sel) return;
    (animate ? sel.transition('o').duration(ctx.dur(ms)) : sel).attr('opacity', on ? 1 : 0);
  }

  /** Mean vertical center of the squares [start, start + count) in a 10-column waffle. */
  function centroidY(start, count, pitch, size) {
    if (count <= 0) return 0;
    let s = 0;
    for (let i = start; i < start + count; i++) s += Math.floor(i / 10) * pitch + size / 2;
    return s / count;
  }

  /** The line where the first n squares end: it runs in the 2px gaps and reaches past the grid on both sides. */
  function boundaryPath(n, size, gap, extL, extR) {
    const p = size + gap;
    const W = 10 * p - gap;
    const r = Math.floor(n / 10), m = n % 10;
    const yFull = r * p - gap / 2;
    if (m === 0) return `M${-extL},${yFull}H${W + extR}`;
    const yPart = (r + 1) * p - gap / 2;
    const xPart = m * p - gap / 2;
    if (r === 0) return `M${-extL},${yPart}H${xPart}V${-extR}`;
    return `M${-extL},${yPart}H${xPart}V${yFull}H${W + extR}`;
  }

  /** Spread label centers so blocks of height h[i] keep `pad` px apart, inside [lo, hi]. */
  function spread(items, pad, lo, hi) {
    const a = items.slice().sort((p, q) => p.want - q.want);
    a.forEach((it, i) => {
      it.y = it.want;
      if (i > 0) { const prev = a[i - 1]; it.y = Math.max(it.y, prev.y + (prev.h + it.h) / 2 + pad); }
    });
    const last = a[a.length - 1];
    if (last && last.y + last.h / 2 > hi) {
      last.y = hi - last.h / 2;
      for (let i = a.length - 2; i >= 0; i--) a[i].y = Math.min(a[i].y, a[i + 1].y - (a[i].h + a[i + 1].h) / 2 - pad);
    }
    if (a[0] && a[0].y - a[0].h / 2 < lo) {
      a[0].y = lo + a[0].h / 2;
      for (let i = 1; i < a.length; i++) a[i].y = Math.max(a[i].y, a[i - 1].y + (a[i - 1].h + a[i].h) / 2 + pad);
    }
    return items;
  }

  /* ---------- The view a step (plus the switch) asks for ---------- */
  function viewFor(ctx, step) {
    const S = STEPS[step];
    const period = S.period;
    const avail = renewalsAvailable(ctx.data, period);
    let renew = S.renew;
    if (ctx.keep.renew && ctx.keep.renew.step === step) renew = ctx.keep.renew.on;
    if (!avail) renew = false;
    const row = rowOf(ctx.data, period, renew ? 'renewals' : 'first');
    const counts = {};
    FORMATS.forEach((f) => { counts[f] = row[f]; });
    return {
      step, period, basis: renew ? 'renewals' : 'first', avail, renew, row, counts,
      // The reference line counts first checkouts and the emphasis is a first-checkout claim: both step aside
      // whenever print counts renewals. The strip's annotation stays (the strip always counts first checkouts).
      ref: renew ? null : S.ref, note: S.note,
      focus: renew ? null : S.focus, momentum: S.momentum,
    };
  }

  /* ---------- Controls: the renewals switch, in the header row ---------- */
  function buildControls(ctx) {
    const wrap = document.createElement('div');
    wrap.className = 'viz-controls rd-controls';
    wrap.innerHTML =
      '<button type="button" class="switch rd-switch" role="switch" aria-checked="false" aria-keyshortcuts="R"' +
      ' aria-describedby="rd-renew-note"><span class="track" aria-hidden="true"></span>' +
      '<span class="rd-switch-label">Count renewals</span><kbd aria-hidden="true">R</kbd></button>' +
      '<span class="sr-only" id="rd-renew-note"></span>';
    // First in the graphic's DOM so the switch comes first in tab order (it is positioned absolutely).
    ctx.graphic.insertBefore(wrap, ctx.graphic.firstChild);
    const btn = wrap.querySelector('button');
    btn.addEventListener('click', () => toggleRenewals(ctx));
    btn.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'touch' && ctx.state.view) Story.tooltip.show(ev, noteFor(ctx.state.view));
    });
    btn.addEventListener('pointerleave', () => Story.tooltip.hide());
    return wrap;
  }

  function toggleRenewals(ctx) {
    const st = ctx.state;
    if (!st.view || !st.view.avail) return;
    ctx.keep.renew = { step: ctx.step, on: !st.view.renew };
    mod.render(ctx, ctx.step, ctx.step);
  }

  function noteFor(view) {
    if (!view.renew) return NOTE_OFF;
    return view.period === '2026 Jan-Aug' ? NOTE_ESTIMATED : NOTE_PUBLISHED;
  }

  /** The switch shows only where SPL publishes renewals; it sits at the header's right, on the period label's row. */
  function updateControls(ctx, view) {
    const st = ctx.state, g = st.geo, wrap = st.controls;
    if (!wrap) return;
    wrap.hidden = !view.avail;
    if (!view.avail) return;
    const btn = wrap.querySelector('button');
    btn.setAttribute('aria-checked', view.renew ? 'true' : 'false');
    const note = wrap.querySelector('#rd-renew-note');
    const n = noteFor(view);
    if (note.textContent !== n) note.textContent = n;
    if (btn.matches(':hover')) Story.tooltip.hide();
    const gr = ctx.graphic.getBoundingClientRect();
    const vr = ctx.viz.getBoundingClientRect();
    const x = vr.left - gr.left + g.wx + st.ctrlRight - btn.offsetWidth;
    const y = vr.top - gr.top + g.headerY + Math.max(0, st.headBase - g.fx * 0.36 - btn.offsetHeight / 2);
    wrap.style.left = Math.round(x) + 'px';
    wrap.style.top = Math.round(y) + 'px';
  }

  /* ---------- Layout ---------- */
  function computeLayout(ctx, svg) {
    const W = ctx.width, H = ctx.height;
    const ts = Story.typeScale(); // larger type narrows sooner
    const narrow = W / ts < 620;
    const fs = fontPx(svg, '');
    const fl = fontPx(svg, 'label-lg');
    const fx = fontPx(svg, 'label-xl');
    const fn = fontPx(svg, 'rd-num');
    const fsm = fontPx(svg, 'rd-small'); // the small tier (CSS floors it at 13px on desktop)

    const iconS = Math.round(fs * 1.12);
    const numW = textW(svg, '00', 'rd-num');
    const nameW = d3.max(FORMATS, (f) => textW(svg, f, 'label-strong'));
    const swatch = Math.round(iconS * 0.55);
    const nameX = numW + Math.round(fs * 0.55);
    const labelW = nameX + iconS + 6 + swatch + 6 + nameW;

    // Momentum tiles sit beside the labels when there is room; otherwise a line inside each label.
    const tilePad = Math.round(fs * 0.7);
    const tileValW = textW(svg, '+15.5%', 'label-lg');
    const tileCapW = textW(svg, 'vs Jan-Aug 2025', 'muted rd-small');
    const tileW = Math.ceil(Math.max(iconS + 6 + tileValW, tileCapW) + tilePad * 2);
    const tileH = Math.round(fl * 1.05 + fsm * 1.3 + tilePad * 1.6);

    const gapL = Math.round(fs * 1.3);
    const gapT = Math.round(fs * 1.4);
    const wide = !narrow && W / ts >= 700;
    const outlineLabelW = wide ? Math.ceil(Math.max(textW(svg, 'Print in', 'muted'), textW(svg, '2016', 'muted')) + fs * 0.9) : 0;
    const right = gapL + labelW + (wide ? gapT + tileW : 0);

    // Vertical budget: header, waffle, key line, strip, and the data button's corner.
    const btn = ctx.graphic.querySelector('.data-btn');
    const vizR = ctx.viz.getBoundingClientRect();
    let bottomReserve = 0;
    if (btn) {
      const br = btn.getBoundingClientRect();
      if (br.height) bottomReserve = Math.max(0, vizR.bottom - br.top) + 6;
    }
    const headerH = Math.round(fx * 1.02);
    const headGap = Math.round(fs * (narrow ? 0.55 : 0.8));
    const keyGap = Math.round(fs * 0.75);
    const keyLines = narrow ? 2 : 1;
    const keyH = Math.round(fsm * 1.35 * keyLines);
    let stripGap = Math.round(fs * (narrow ? 0.9 : 1.6));
    let stripH = Math.round(Math.max(narrow ? 104 : 140, Math.min(250, H * (narrow ? 0.23 : 0.22))));

    const waffleTop = headerH + headGap;
    const hAvail = W - outlineLabelW - right;
    const gap = 2;
    const sqFor = (v) => Math.floor((Math.min(v, hAvail, 640) - 9 * gap) / 10);
    const vBase = H - bottomReserve - waffleTop - keyGap - keyH;
    // On short screens (200% zoom, small phones) the strip would squeeze the waffle to a few pixels per
    // square and itself to nothing: leave it out there and let the waffle use the room.
    const strip = sqFor(vBase - stripGap - stripH) >= MIN_SQ_WITH_STRIP;
    if (!strip) { stripGap = 0; stripH = 0; }
    const sq = Math.max(6, sqFor(vBase - stripGap - stripH));
    const pitch = sq + gap;
    const ww = 10 * sq + 9 * gap;
    const groupW = outlineLabelW + ww + right;
    const gx = Math.max(0, Math.floor((W - groupW) / 2));
    const wx = gx + outlineLabelW;

    return {
      W, H, narrow, wide, fs, fl, fx, fn, fsm, iconS, numW, nameX, swatch, labelW, tileW, tileH, tilePad,
      gap, sq, pitch, ww, gx, wx, wy: waffleTop, groupW, strip,
      labelX: wx + ww + gapL, tileX: wx + ww + gapL + labelW + gapT,
      headerY: 0, headerH,
      keyY: waffleTop + ww + keyGap + fsm * 0.95,
      stripTop: waffleTop + ww + keyGap + keyH + stripGap,
      stripBottom: H - bottomReserve,
      stripLeft: wide ? wx : gx,
      stripRight: gx + groupW,
    };
  }

  /* ---------- Init: build the skeleton ---------- */
  function init(ctx) {
    const st = ctx.state;
    activeCtx = ctx;
    registerTable(ctx);

    const svg = L.svg(ctx).attr('class', 'rd-svg');
    st.svg = svg;
    const controls = buildControls(ctx);
    st.controls = controls;
    // The header keeps room for the switch at its right.
    controls.style.right = 'auto';
    controls.style.maxWidth = 'none';
    st.ctrlW = controls.querySelector('button').offsetWidth;
    controls.hidden = true;
    const geo = computeLayout(ctx, svg);
    st.geo = geo;

    const colors = {}, faded = {};
    FORMATS.forEach((f) => { colors[f] = ctx.color(f); faded[f] = fadedColor(ctx, colors[f]); });
    st.colors = colors;
    st.faded = faded;

    buildHeader(ctx, svg, geo);
    buildWaffle(ctx, svg, geo);
    buildLabels(ctx, svg, geo);
    buildStrip(ctx, svg, geo);
  }

  function registerTable(ctx) {
    const data = ctx.data;
    const fmtCell = (f) => (v, r) => `${r[f]} (${pct1(r.exact[f])})`;
    const m = data.momentum;
    const lastYear = shownYear(STEPS.length - 1);
    // The table holds the periods the story has reached (the 2020 row appears at 3.3, 2023 and 2025 at 3.4).
    const step = () => ctx.step;
    const rows = () => data.hundred.filter((r) => +periodYear(r.period) <= shownYear(step()));
    ctx.table({
      title: 'Of every 100 books borrowed, by format',
      get caption() {
        const yrs = [...new Set(rows().filter((r) => r.basis === 'renewals').map((r) => periodYear(r.period)))];
        const pub = yrs.filter((y) => y !== '2026');
        const lead = 'Books borrowed per 100, with the exact share in brackets. ';
        if (!yrs.length) return lead + 'First checkouts.';
        return lead + `First checkouts unless marked; SPL publishes print with renewals for ${andList(pub)}` +
          (yrs.indexOf('2026') >= 0 ? ', and 2026’s is estimated.' : '.');
      },
      columns: [
        { key: 'period', label: 'Period' },
        { key: 'basis', label: 'Print counted as',
          format: (v, r) => (v === 'first' ? 'First checkouts' : (r.period === '2026 Jan-Aug' ? 'With renewals (estimated)' : 'With renewals')) },
        { key: 'Print', label: 'Print', format: fmtCell('Print') },
        { key: 'E-book', label: 'E-book', format: fmtCell('E-book') },
        { key: 'E-audiobook', label: 'E-audiobook', format: fmtCell('E-audiobook') },
      ],
      rows,
      get csv() { return step() >= 1 ? 'data/hundred_books.csv' : undefined; },
      get note() {
        const s = step();
        const monthly = 'The strip’s monthly values: <a href="data/monthly_checkouts.csv" download>monthly checkouts CSV</a>.';
        if (shownYear(s) < lastYear) return 'Later years are added as the story reaches them.' + (s >= 1 ? ' ' + monthly : '');
        return `2026 renewals are estimated with 2025’s ratio of SPL print to first checkouts. Growth, ${m.window}: ` +
          `e-audiobook ${plain(m['E-audiobook'])}, e-book ${plain(m['E-book'])}, and print ${plain(m.Print)}. ` + monthly;
      },
    });
  }

  function buildHeader(ctx, svg, g) {
    const st = ctx.state;
    const head = svg.append('g').attr('class', 'rd-head').attr('transform', `translate(${g.wx},${g.headerY})`);
    const base = Math.round(g.fx * 0.8);
    st.yearText = head.append('text').attr('class', 'label-xl rd-year').attr('x', 0).attr('y', base);
    st.qualText = head.append('text').attr('class', 'label-lg rd-qual').attr('x', 0).attr('y', base);
    st.headBase = base;
    // The switch sits at the waffle's right edge, or at the labels' right edge if the period label needs the room.
    const yearMaxW = textW(svg, '2026', 'label-xl') + g.fs * 0.5 + textW(svg, 'Jan-Aug', 'label-lg');
    st.ctrlRight = yearMaxW + g.fs + (st.ctrlW || 0) <= g.ww ? g.ww : g.labelX - g.wx + g.labelW;
  }

  function buildWaffle(ctx, svg, g) {
    const st = ctx.state;
    const data = ctx.data;
    const wg = svg.append('g').attr('class', 'rd-waffle').attr('transform', `translate(${g.wx},${g.wy})`);
    st.waffle = wg;
    const cells = d3.range(100).map((i) => ({ i, x: (i % 10) * g.pitch, y: Math.floor(i / 10) * g.pitch }));
    const rx = Math.min(3, Math.max(1, g.sq * 0.07));
    st.squares = wg.selectAll('rect.sq').data(cells).join('rect')
      .attr('class', 'sq')
      .attr('x', (d) => d.x).attr('y', (d) => d.y)
      .attr('width', g.sq).attr('height', g.sq).attr('rx', rx)
      .attr('fill', st.colors.Print);
    Story.bindTip(st.squares, (d) => squareTip(ctx, d));
    // Hover lifts the hovered format: real mouse movement only (a square sliding under a resting cursor
    // during a scroll fires boundary events, not movement).
    st.squares
      .on('pointermove.hl', (ev, d) => {
        if (ev.pointerType === 'touch' || !(ev.movementX || ev.movementY)) return;
        highlight(ctx, st.shown ? st.shown[d.i] : null);
      })
      .on('pointerleave.hl', () => highlight(ctx, null));

    // One reference line at a time, in the gaps where print ended in 2016 (3.2) or in 2019 (3.3-3.4), first
    // checkouts. Wide screens label it at its left end ("Print in" over the year); narrow ones in the key line.
    const extL = g.wide ? Math.round(g.fs * 0.5) : 3;
    const extR = Math.round(g.fs * 0.4);
    st.refs = {};
    REF_PERIODS.forEach((p) => {
      const n = rowOf(data, p, 'first').Print;
      const ref = { n, key: null, labels: null };
      ref.path = wg.append('path').attr('class', 'rd-outline').attr('data-ref', p)
        .attr('d', boundaryPath(n, g.sq, g.gap, extL, 0)).attr('opacity', 0); // ends at the grid edge, never at a label
      if (g.wide) {
        const y = g.wy + Math.ceil(n / 10) * g.pitch - g.gap / 2;
        const x = g.wx - extL - 6;
        const lab = (yy, text) => svg.append('text').attr('class', 'muted rd-ol-label').attr('text-anchor', 'end')
          .attr('x', x).attr('y', yy).attr('opacity', 0).text(text).node();
        ref.labels = d3.selectAll([lab(y + g.fs * 0.35, p), lab(y - g.fs * 1.15, 'Print in')]);
      }
      st.refs[p] = ref;
    });

    // Key line under the waffle: the unit (and, on narrow screens, the line and momentum keys).
    const key = svg.append('g').attr('class', 'rd-key');
    key.append('text').attr('class', 'muted rd-small').attr('x', g.wx).attr('y', g.keyY)
      .text('1 square = 1 of every 100 books borrowed');
    st.keyMomentum = null;
    if (!g.wide) {
      const y2 = g.keyY + g.fsm * 1.35;
      const s = Math.round(g.fsm * 1.1);
      const swatchKey = (x, text) => {
        const kg = key.append('g').attr('opacity', 0);
        kg.append('path').attr('class', 'rd-outline-swatch').attr('d', `M${x},${y2 - g.fsm * 0.35}h${s}`);
        kg.append('text').attr('class', 'muted rd-small').attr('x', x + s + 5).attr('y', y2).text(text);
        return kg;
      };
      REF_PERIODS.forEach((p) => { st.refs[p].key = swatchKey(g.wx, 'Print in ' + p); });
      const mx = g.wx + s + 5 + d3.max(REF_PERIODS, (p) => textW(svg, 'Print in ' + p, 'muted rd-small')) + g.fs * 0.9;
      st.keyMomentumX = { alone: g.wx, after: mx };
      st.keyMomentum = key.append('text').attr('class', 'muted rd-small').attr('x', mx).attr('y', y2).attr('opacity', 0)
        .text('Arrows: Jan-Aug 2026 vs 2025');
    }
  }

  function buildLabels(ctx, svg, g) {
    const st = ctx.state;
    const lg = svg.append('g').attr('class', 'rd-labels').attr('transform', `translate(${g.labelX},${g.wy})`);
    const m = ctx.data.momentum;
    st.labels = lg.selectAll('g.rd-label').data(FORMATS).join('g')
      .attr('class', 'rd-label').attr('data-f', (f) => f)
      .attr('transform', 'translate(0,0)');
    st.labels.each(function (f) {
      const gg = d3.select(this);
      gg.append('text').attr('class', 'rd-num').attr('text-anchor', 'end')
        .attr('x', g.numW).attr('y', g.fn * 0.36).text('0');
      L.formatLabel(gg, f, L.LABEL[f], { x: g.nameX, y: g.fs * 0.36, size: g.iconS });
      if (!g.wide) {
        // Momentum line inside the label (narrow screens), shown on step 3.5.
        const mg = gg.append('g').attr('class', 'rd-mom-inline').attr('opacity', 0)
          .attr('transform', `translate(${g.nameX},${g.fs * 1.55})`);
        const v = m[f];
        L.icon(mg, v >= 0 ? 'up' : 'down', { x: 0, y: -g.fs * 0.85, size: g.fs, stroke: 'var(--ink)', strokeWidth: 2.2 });
        mg.append('text').attr('class', 'label-strong').attr('x', g.fs + 4).attr('y', 0).text(signed(v));
      }
    });
    st.swatches = st.labels.select('g.format-label > rect');

    // Momentum tiles beside the labels (wide screens).
    st.tiles = null;
    if (g.wide) {
      const tg = svg.append('g').attr('class', 'rd-tiles').attr('transform', `translate(${g.tileX},${g.wy})`);
      st.tiles = tg.selectAll('g.rd-tile').data(FORMATS).join('g').attr('class', 'rd-tile').attr('opacity', 0);
      st.tiles.each(function (f) {
        const t = d3.select(this);
        const v = m[f];
        t.append('rect').attr('class', 'rd-tile-box').attr('width', g.tileW).attr('height', g.tileH).attr('rx', 8);
        t.append('rect').attr('x', 0).attr('y', 8).attr('width', 3).attr('height', Math.max(0, g.tileH - 16)).attr('rx', 1.5)
          .attr('fill', ctx.color(f));
        const vy = g.tilePad * 0.8 + g.fl * 0.82;
        L.icon(t, v >= 0 ? 'up' : 'down', { x: g.tilePad, y: vy - g.fl * 0.74, size: g.iconS, stroke: 'var(--ink)', strokeWidth: 2.2 });
        t.append('text').attr('class', 'label-lg').attr('x', g.tilePad + g.iconS + 6).attr('y', vy).text(signed(v));
        t.append('text').attr('class', 'muted rd-small')
          .attr('x', g.tilePad).attr('y', vy + g.fsm * 1.45).text('vs Jan-Aug 2025');
      });
    }
  }

  /* ---------- Context strip ---------- */
  function buildStrip(ctx, svg, g) {
    const st = ctx.state;
    const data = ctx.data;
    const months = data.monthly;
    const n = months.length;
    const idx = new Map(months.map((d, i) => [d.date, i]));
    st.monthIdx = idx;
    st.strip = null;
    st.notes = null;
    if (!g.strip) return;
    const fs = g.fs, fsm = g.fsm;

    const sg = svg.append('g').attr('class', 'rd-strip');
    st.strip = sg;
    const titleY = g.stripTop + fsm * 0.9;
    const title = 'Monthly first checkouts';
    sg.append('text').attr('class', 'muted rd-small').attr('x', g.stripLeft).attr('y', titleY).text(title);
    const titleRight = g.stripLeft + textW(svg, title, 'muted rd-small');

    const yLabelW = textW(svg, '400K', 'axis') + 8;
    const plotLeft = g.wide ? g.stripLeft : g.stripLeft + yLabelW;
    const endH = Math.round(fs * 1.0);
    const endW = endH + 10;
    const plotRight = g.stripRight - endW;
    const xs = d3.scaleLinear().domain([0, n - 1]).range([plotLeft, plotRight]);
    const xm = (i) => clamp(xs(i), plotLeft, plotRight);

    // Disruption labels: on the title's line when they all fit there, else on their own line, shortened
    // to their first word if they would still touch. Each one is hidden until the line reaches its band.
    const evs = data.events.map((e) => ({ ...e, name: EVENT_LABEL[e.id] || e.label, i0: idx.get(e.start), i1: idx.get(e.end) }))
      .filter((e) => e.i0 !== undefined && e.i1 !== undefined);
    evs.forEach((e) => {
      e.cx = (xm(e.i0 - 0.5) + xm(e.i1 + 0.5)) / 2;
      e.short = e.name.split(' ')[0];
      e.wFull = textW(svg, e.name, 'muted rd-small');
      e.wShort = textW(svg, e.short, 'muted rd-small');
    });
    const sorted = evs.slice().sort((p, q) => p.cx - q.cx);
    const layoutRow = (useShort, startRight) => {
      let right = startRight;
      for (const e of sorted) {
        const w = useShort ? e.wShort : e.wFull;
        const x = clamp(e.cx, plotLeft + w / 2, g.stripRight - w / 2);
        if (x - w / 2 < right) return false;
        right = x + w / 2 + fs * 0.6;
      }
      sorted.forEach((e) => {
        e.text = useShort ? e.short : e.name;
        const w = useShort ? e.wShort : e.wFull;
        e.x = clamp(e.cx, plotLeft + w / 2, g.stripRight - w / 2);
      });
      return true;
    };
    const oneRow = layoutRow(false, titleRight + fs);
    if (!oneRow && !layoutRow(false, -Infinity)) layoutRow(true, -Infinity) || sorted.forEach((e) => { e.text = e.short; e.x = e.cx; });
    const evY = oneRow ? titleY : titleY + fsm * 1.45;
    const plotTop = evY + fsm * 0.7;
    const plotBottom = Math.max(plotTop, g.stripBottom - fs * 1.55);
    const plotH = Math.max(0, plotBottom - plotTop);
    st.plot = { left: plotLeft, right: plotRight, top: plotTop, bottom: plotBottom, endH };

    const maxV = d3.max(months, (d) => d3.max(FORMATS, (f) => d[f]));
    const ys = d3.scaleLinear().domain([0, maxV]).nice(2).range([plotBottom, plotTop]);
    st.xs = xs; st.ys = ys;

    // Grid and y labels (recessive). The axis keeps its full extent from 3.1 on; only the data is revealed.
    const ticks = ys.ticks(2).filter((v) => v > 0);
    const grid = sg.append('g').attr('class', 'grid');
    grid.selectAll('line').data(ticks).join('line')
      .attr('x1', plotLeft).attr('x2', plotRight).attr('y1', (v) => Math.round(ys(v)) + 0.5).attr('y2', (v) => Math.round(ys(v)) + 0.5);
    const ax = sg.append('g').attr('class', 'axis');
    ax.selectAll('text').data(ticks).join('text')
      .attr('text-anchor', 'end').attr('x', plotLeft - 8).attr('y', (v) => ys(v) + fsm * 0.34)
      .text((v) => Story.fmt.k(v));

    // Everything left of the drawn end is visible: one clip rect, moved by drawReveal().
    const clipId = 'rd-reveal-clip';
    st.clipRect = svg.select('defs').append('clipPath').attr('id', clipId)
      .append('rect').attr('x', 0).attr('y', 0).attr('width', 0).attr('height', g.H);
    const clipUrl = `url(#${clipId})`;

    // Disruption bands (hatched, neutral), revealed with the lines; their labels fade in as the line reaches
    // them, and carry the event's note as a hover tooltip.
    const hatch = localHatch(svg);
    sg.append('g').attr('class', 'rd-events').attr('clip-path', clipUrl)
      .selectAll('rect').data(evs).join('rect')
      .attr('x', (e) => xm(e.i0 - 0.5)).attr('width', (e) => Math.max(0, xm(e.i1 + 0.5) - xm(e.i0 - 0.5)))
      .attr('y', plotTop).attr('height', plotH).attr('fill', hatch);
    st.evLabels = sg.append('g').attr('class', 'rd-event-labels').selectAll('text').data(evs).join('text')
      .attr('class', 'muted rd-small rd-ev-label').attr('text-anchor', 'middle')
      .attr('x', (e) => e.x).attr('y', evY).attr('opacity', 0).attr('pointer-events', 'none').text((e) => e.text);
    Story.bindTip(st.evLabels, (e) => eventTip(e));

    // Period marker: a soft band, a bar on the baseline and the bold year label.
    st.marker = sg.append('rect').attr('class', 'rd-marker').attr('y', plotTop).attr('height', plotH)
      .attr('x', plotLeft).attr('width', 0);
    st.markerBar = sg.append('rect').attr('class', 'rd-marker-bar').attr('y', plotBottom + 1).attr('height', 3)
      .attr('x', plotLeft).attr('width', 0);

    // Baseline and year labels (centered under each year's months).
    sg.append('line').attr('class', 'rd-baseline').attr('x1', plotLeft).attr('x2', plotRight)
      .attr('y1', Math.round(plotBottom) + 0.5).attr('y2', Math.round(plotBottom) + 0.5);
    const years = d3.range(2016, 2027).map((y) => {
      const i0 = idx.get(y + '-01');
      let i1 = i0 + 11;
      while (i1 > i0 && !months[i1]) i1--;
      return { y, i0, i1, cx: (xm(i0 - 0.5) + xm(Math.min(n - 1, i1) + 0.5)) / 2 };
    }).filter((d) => d.i0 !== undefined);
    const slot = (plotRight - plotLeft) / (n / 12);
    const short = textW(svg, '2016', 'axis') + 6 > slot;
    st.yearsG = sg.append('g').attr('class', 'axis rd-years');
    st.yearLabels = st.yearsG.selectAll('text').data(years).join('text')
      .attr('text-anchor', 'middle').attr('x', (d) => d.cx).attr('y', plotBottom + fs * 1.3)
      .text((d) => (short ? '’' + String(d.y).slice(2) : d.y));

    // 3.4's dashed reference for print's 2019 monthly average, under the lines and drawn on with them.
    const levelRows = months.filter((d) => d.date.slice(0, 4) === LEVEL_YEAR);
    const level = levelRows.length ? { v: d3.mean(levelRows, (d) => d.Print), i0: idx.get(levelRows[0].date) } : null;
    let levelLine = null;
    if (level) {
      level.i1 = idx.get(periodMonths(STEPS[LEVEL_STEP].period)[1]);
      level.y = Math.round(ys(level.v)) + 0.5;
      levelLine = sg.append('g').attr('class', 'rd-level').attr('clip-path', clipUrl).attr('opacity', 0);
      levelLine.append('line').attr('x1', xs(level.i0)).attr('x2', xs(level.i1)).attr('y1', level.y).attr('y2', level.y);
    }

    // Lines (thin, round joins), clipped at the drawn end.
    const line = d3.line().x((d, i) => xs(i)).y((d) => d).curve(d3.curveLinear);
    st.lines = sg.append('g').attr('class', 'rd-lines').attr('clip-path', clipUrl)
      .selectAll('path').data(FORMATS).join('path')
      .attr('class', 'rd-line').attr('data-f', (f) => f)
      .attr('stroke', (f) => ctx.color(f))
      .attr('d', (f) => line(months.map((d) => ys(d[f]))));

    // End markers: a dot on each line's drawn end and the format's icon beside it (identity never by
    // color alone), spread apart with a leader when the values crowd.
    const endG = sg.append('g').attr('class', 'rd-ends');
    st.ends = endG.selectAll('g').data(FORMATS.map((f) => ({ f }))).join('g').attr('data-f', (d) => d.f);
    st.ends.each(function (d) {
      const e = d3.select(this);
      d.leader = e.append('path').attr('class', 'rd-leader');
      d.dot = e.append('circle').attr('r', 3.2).attr('fill', ctx.color(d.f)).attr('class', 'rd-enddot');
      d.icon = L.icon(e, L.ICON_OF[d.f], { x: 0, y: 0, size: endH, stroke: 'var(--ink-2)' });
    });

    // Step 3.5: the e-audiobook led in every month of 2026 (counted from the monthly data).
    const m26 = months.filter((d) => d.date.slice(0, 4) === '2026');
    const lead = m26.filter((d) => d['E-audiobook'] > d.Print && d['E-audiobook'] > d['E-book']).length;
    st.leadCount = { lead, of: m26.length };
    // On the title's line when it fits there (narrow screens), else inside the plot's top-right corner.
    const noteLong = `E-audiobook on top in ${lead} of ${m26.length} months`;
    const noteShort = `E-audiobook: top in ${lead} of ${m26.length} months`;
    let noteText = noteLong, noteY = plotTop + fsm * 1.0;
    if (!oneRow) {
      const room = g.stripRight - titleRight - fs;
      const wl = textW(svg, noteLong, 'rd-small rd-lead'), ws = textW(svg, noteShort, 'rd-small rd-lead');
      if (wl <= room) noteY = titleY;
      else if (ws <= room) { noteText = noteShort; noteY = titleY; }
    }
    st.leadNote = sg.append('text').attr('class', 'rd-small rd-lead halo').attr('text-anchor', 'end')
      .attr('x', g.stripRight).attr('y', noteY).attr('opacity', 0).text(noteText);
    if (noteY !== titleY) st.leadNote.attr('x', plotRight);

    buildNotes(ctx, svg, sg, level, levelLine);

    // Crosshair (pointer only): month values for the hovered or tapped month, never past the drawn end.
    const cross = sg.append('g').attr('class', 'rd-cross').attr('opacity', 0).attr('pointer-events', 'none');
    cross.append('line').attr('class', 'rd-cross-line').attr('y1', plotTop).attr('y2', plotBottom);
    cross.selectAll('circle').data(FORMATS).join('circle').attr('r', 4.2).attr('fill', (f) => ctx.color(f))
      .attr('class', 'rd-cross-dot');
    st.cross = cross;

    const hit = sg.append('g').attr('class', 'rd-strip-hit');
    st.hitRect = hit.append('rect').attr('x', plotLeft - 4).attr('y', plotTop).attr('width', 0)
      .attr('height', Math.max(0, plotH + fs * 1.6)).attr('fill', 'transparent');
    const pick = (ev) => {
      const [mx] = d3.pointer(ev, svg.node());
      const last = Math.floor((st.revealR === undefined ? n - 1 : st.revealR) + 1e-6);
      return clamp(Math.round(xs.invert(mx)), 0, last);
    };
    // The cross handlers run before Story.bindTip's (same events, registered first), so the tooltip reads
    // the month just picked. Real movement only, as for the tooltip.
    hit.on('pointermove.cross', (ev) => {
      if (ev.pointerType === 'touch' || !(ev.movementX || ev.movementY)) return;
      showCross(ctx, pick(ev));
    })
      .on('pointerdown.cross', (ev) => showCross(ctx, pick(ev)))
      .on('pointerleave.cross', (ev) => { if (ev.pointerType !== 'touch') hideCross(ctx); });
    Story.bindTip(hit, () => crossTip(ctx));
    st.hit = hit;
  }

  /**
   * The strip's step annotations, one per step: "Print steady" (3.2) on the flat print line, "Print below 100
   * a month" (3.3) beside the April-July 2020 collapse, and "2019 level" (3.4) on the dashed reference. Each
   * is placed where it stays clear of every line drawn on its step, of the plot's edges and of the end
   * markers; one that cannot be placed cleanly is left out (the card and the description still carry it).
   */
  function buildNotes(ctx, svg, sg, level, levelLine) {
    const st = ctx.state, g = st.geo, data = ctx.data;
    const months = data.monthly, n = months.length, idx = st.monthIdx, xs = st.xs, ys = st.ys, P = st.plot;
    const fsm = g.fsm;
    const cls = 'rd-small rd-annot';
    const pad = Math.max(3, Math.round(fsm * 0.3));
    const asc = fsm * 0.76;
    const descOf = (text) => (/[gjpqy,]/.test(text) ? fsm * 0.24 : fsm * 0.04);
    const valAt = (f, u) => {
      u = clamp(u, 0, n - 1);
      const i0 = Math.floor(u), i1 = Math.min(n - 1, i0 + 1);
      return months[i0][f] + (months[i1][f] - months[i0][f]) * (u - i0);
    };
    const endOf = (step) => idx.get(periodMonths(STEPS[step].period)[1]);
    /** Box b (px) inside the plot, clear by `pad` of every line drawn through `upTo`. It must also end before
     *  the drawn end (and its markers) unless `beyond` lets it run on into the empty part of the axis. */
    const clearOf = (b, upTo, beyond) => {
      const xMax = beyond ? P.right - 2 : xs(upTo) - 4;
      if (b.x0 < P.left + 2 || b.x1 > xMax || b.y0 < P.top + 2 || b.y1 > P.bottom - 2) return false;
      const lo = b.y0 - pad, hi = b.y1 + pad;
      const xa = Math.max(P.left, b.x0 - pad), xb = Math.min(xs(upTo), b.x1 + pad);
      for (const f of FORMATS) {
        let yPrev = ys(valAt(f, xs.invert(xa)));
        for (let x = xa; x < xb;) {
          x = Math.min(xb, x + 1);
          const y = ys(valAt(f, xs.invert(x)));
          if (Math.max(y, yPrev) >= lo && Math.min(y, yPrev) <= hi) return false;
          yPrev = y;
        }
      }
      return true;
    };
    const extentY = (f, x0, x1) => {
      let lo = Infinity, hi = -Infinity;
      for (let x = x0; x <= x1; x += 1) { const y = ys(valAt(f, xs.invert(x))); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      return [lo, hi];
    };
    /** The end markers' boxes when the strip is drawn through month `upTo` (as drawReveal() places them). */
    const endBoxes = (upTo) => {
      const x = xs(upTo);
      const items = FORMATS.map((f) => ({ want: ys(months[upTo][f]), h: P.endH }));
      spread(items, 3, P.top, P.bottom);
      return items.map((it) => ({ x0: x - 4, x1: x + 7 + P.endH + 1, y0: Math.min(it.y - P.endH / 2, it.want - 4) - 1,
        y1: Math.max(it.y + P.endH / 2, it.want + 4) + 1 }));
    };
    const box = (x0, w, base, text) => ({ x0, x1: x0 + w, y0: base - asc, y1: base + descOf(text), base });
    const textAt = (b, text) => sg.append('text').attr('class', cls + ' halo').attr('x', b.x0).attr('y', b.base)
      .attr('opacity', 0).text(text);

    st.notes = {};
    st.notePlaced = {};

    // 3.2 "Print steady": just above (or else just below) the print line, near the middle of 2016-2019.
    {
      const text = 'Print steady';
      const w = textW(svg, text, cls);
      const iA = idx.get(STEADY_SPAN[0]), iB = idx.get(STEADY_SPAN[1]), upTo = endOf(1);
      let found = null;
      if (iA !== undefined && iB !== undefined) {
        for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
          const x0 = clamp(xs(iA + (iB - iA) * t) - w / 2, P.left + 2, xs(iB) - 4 - w);
          const [top, bot] = extentY('Print', x0 - pad, x0 + w + pad);
          const above = box(x0, w, top - pad - descOf(text) - 1, text);
          const below = box(x0, w, bot + pad + asc + 1, text);
          found = [above, below].find((b) => clearOf(b, upTo));
          if (found) break;
        }
      }
      if (found) st.notes.steady = [{ sel: textAt(found, text), late: true }];
      st.notePlaced.steady = !!found;
    }

    // 3.3 "Print below 100 a month": the collapse sits on the floor between the print line's fall and its
    // climb, under the digital lines, so no label fits beside it. The label goes in the clear space above the
    // lines, starting over the collapse (the strip right of December 2020 is still empty on 3.3), and a thin
    // leader drops from it to the April-July floor.
    const dip = printDip(data);
    st.dip = dip;
    if (dip) {
      const text = `Print below ${Story.fmt.int(dip.cap)} a month`;
      const w = textW(svg, text, cls);
      const i0 = idx.get(dip.start), i1 = idx.get(dip.end), upTo = endOf(2);
      const xd = Math.round(xs((i0 + i1) / 2)) + 0.5;
      const yFloor = ys(dip.most);
      const icons = endBoxes(upTo);
      const hitsIcons = (b) => icons.some((r) => b.x1 + pad > r.x0 && b.x0 - pad < r.x1 && b.y1 + pad > r.y0 && b.y0 - pad < r.y1);
      // Room above the lines over the label's drawn part: center the label in it.
      const x0 = clamp(xd - 3, P.left + 2, P.right - 2 - w);
      const lineTop = d3.min(FORMATS, (f) => extentY(f, x0 - pad, Math.min(xs(upTo), x0 + w + pad))[0]);
      const iconTop = d3.min(icons.filter((r) => r.x1 > x0 - pad && r.x0 < x0 + w + pad), (r) => r.y0);
      const roomBottom = Math.min(lineTop, iconTop === undefined ? Infinity : iconTop) - pad;
      const hText = asc + descOf(text);
      let found = null;
      const mid = (P.top + 2 + roomBottom) / 2 + asc - hText / 2;
      for (const base of [mid, P.top + 2 + pad + asc, roomBottom - pad - descOf(text)]) {
        const b = box(x0, w, base, text);
        if (b.y1 + 6 < yFloor && clearOf(b, upTo, true) && !hitsIcons(b)) { found = b; break; }
      }
      if (found) {
        const leader = sg.append('path').attr('class', 'rd-annot-leader').attr('opacity', 0)
          .attr('d', `M${xd},${Math.round(found.y1 + 3)}V${Math.round(yFloor - 4)}`);
        st.notes.low = [{ sel: textAt(found, text), late: true }, { sel: leader, late: true }];
      }
      st.notePlaced.low = !!found;
    }

    // 3.4 "2019 level": the dashed line (drawn on with the strip) and its label at the 2025 end: above the line
    // where it fits, else below it, else at the line's own height with the line stopping short of it. A line
    // whose label cannot be placed is left out (no unlabeled marks).
    if (level && levelLine) {
      const text = `Print’s ${LEVEL_YEAR} level`;
      const w = textW(svg, text, cls);
      const upTo = level.i1;
      const hText = asc + descOf(text);
      let found = null, inline = false;
      for (let dx = 0; dx <= 80 && !found; dx += 2) {
        const x0 = xs(level.i1) - 4 - dx - w;
        const above = box(x0, w, level.y - pad - descOf(text) - 1, text);
        const below = box(x0, w, level.y + pad + asc + 1, text);
        found = [above, below].find((b) => clearOf(b, upTo));
      }
      for (let dx = 0; dx <= 80 && !found; dx += 2) {
        const b = box(xs(level.i1) - 4 - dx - w, w, level.y - hText / 2 + asc, text);
        if (clearOf(b, upTo)) { found = b; inline = true; }
      }
      if (found) {
        // Inline, the line breaks around its label and still runs on to December 2025.
        if (inline) {
          const seg = levelLine.select('line');
          seg.attr('x2', Math.max(xs(level.i0), found.x0 - 6));
          if (found.x1 + 6 < xs(level.i1)) {
            levelLine.append('line').attr('x1', found.x1 + 6).attr('x2', xs(level.i1)).attr('y1', level.y).attr('y2', level.y);
          }
        }
        st.notes.level = [{ sel: levelLine, late: false }, { sel: textAt(found, text), late: true }];
      } else levelLine.remove();
      st.notePlaced.level = !!found;
    }
  }

  /** A quiet neutral hatch for the disruption bands (different from the projection hatch). */
  function localHatch(svg) {
    const id = 'rd-hatch';
    const defs = svg.select('defs');
    const p = defs.append('pattern').attr('id', id).attr('patternUnits', 'userSpaceOnUse')
      .attr('width', 6).attr('height', 6).attr('patternTransform', 'rotate(45)');
    p.append('rect').attr('width', 6).attr('height', 6).attr('class', 'rd-hatch-bg');
    p.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 6).attr('class', 'rd-hatch-line');
    return `url(#${id})`;
  }

  /** Draw the strip through month index r (fractional while animating): clip, end markers, labels, hit area. */
  function drawReveal(ctx, r) {
    const st = ctx.state;
    if (!st.strip) return;
    const months = ctx.data.monthly, n = months.length, P = st.plot;
    r = clamp(r, 0, n - 1);
    st.revealR = r;
    const x = st.xs(r);
    st.clipRect.attr('width', Math.max(0, x + 1));
    const i0 = Math.floor(r), i1 = Math.min(n - 1, i0 + 1), t = r - i0;
    const val = (f) => months[i0][f] + (months[i1][f] - months[i0][f]) * t;
    const items = st.ends.data().map((d) => ({ d, want: st.ys(val(d.f)), h: P.endH }));
    spread(items, 3, P.top, P.bottom);
    const ix = x + 7;
    items.forEach((it) => {
      it.d.dot.attr('cx', x).attr('cy', it.want);
      it.d.icon.attr('transform', `translate(${ix},${it.y - P.endH / 2}) scale(${P.endH / 24})`);
      it.d.leader.attr('d', Math.abs(it.y - it.want) > 1.5 ? `M${x + 4},${it.want}L${ix - 2},${it.y}` : null);
    });
    // A band's label appears as the line enters the band (over its first three months) and is hoverable
    // only once it shows.
    const evOp = (e) => clamp((r - e.i0 + 1) / 3, 0, 1);
    st.evLabels.attr('opacity', evOp).attr('pointer-events', (e) => (evOp(e) > 0.5 ? null : 'none'));
    st.hitRect.attr('width', Math.max(0, x - P.left + 8));
  }

  /** Move the drawn end to month index `to`, with the marker's motion (instant with reduced motion). */
  function revealTo(ctx, to, animate) {
    const st = ctx.state;
    if (!st.strip) return;
    const from = st.revealR === undefined ? to : st.revealR;
    if (!animate || from === to) { st.clipRect.interrupt('rev'); drawReveal(ctx, to); return; }
    st.clipRect.transition('rev').duration(ctx.dur(MOVE_DUR)).ease(L.ease)
      .tween('reveal', () => (k) => drawReveal(ctx, from + (to - from) * k));
  }

  function eventTip(e) {
    return `<div class="tt-title">${e.name}, ${monthRange(e.start, e.end)}</div><div class="rd-tt-ev">${e.note}</div>`;
  }
  function crossTip(ctx) {
    const st = ctx.state;
    const data = ctx.data;
    const d = data.monthly[st.crossI];
    if (!d) return '';
    const ev = data.events.find((e) => d.date >= e.start && d.date <= e.end);
    const order = FORMATS.slice().sort((a, b) => d[b] - d[a]);
    const curbside = d.date === data.readers_context.curbside_start;
    return `<div class="tt-title">${monthName(parseMonth(d.date))}</div>` +
      order.map((f) => `<div class="tt-row"><span><i class="rd-tt-key" style="background:${st.colors[f]}"></i>${L.LABEL[f]}</span><strong>${Story.fmt.int(d[f])}</strong></div>`).join('') +
      '<div class="rd-tt-note">First checkouts</div>' +
      (ev ? `<div class="rd-tt-ev"><strong>${EVENT_LABEL[ev.id] || ev.label}.</strong> ${ev.note}</div>` : '') +
      (curbside ? '<div class="rd-tt-ev">No-contact curbside pickup began this month.</div>' : '');
  }
  function showCross(ctx, i) {
    const st = ctx.state;
    const d = ctx.data.monthly[i];
    if (!d || !st.cross) return;
    st.crossI = i;
    st.crossOn = true;
    const x = st.xs(i);
    st.cross.attr('opacity', 1);
    st.cross.select('line').attr('x1', x).attr('x2', x);
    st.cross.selectAll('circle').attr('cx', x).attr('cy', (f) => st.ys(d[f]));
  }
  /** Hide the crosshair and forget its month (the tooltip itself is the engine's to hide). */
  function hideCross(ctx) {
    const st = ctx.state;
    st.crossI = undefined;
    if (!st.crossOn) return;
    st.crossOn = false;
    if (st.cross) st.cross.attr('opacity', 0);
  }

  /* ---------- Hover: lift the hovered format ---------- */
  function highlight(ctx, f) {
    const st = ctx.state;
    if (!st.waffle) return;
    const v = f || null;
    if (st.hl === v) return;
    st.hl = v;
    st.waffle.attr('data-hl', v);
  }

  function squareTip(ctx, d) {
    const st = ctx.state;
    const v = st.view;
    if (!v || !st.shown) return '';
    const f = st.shown[d.i];
    const basis = v.basis === 'first' ? 'First checkouts' : (v.period === '2026 Jan-Aug' ? 'Print with renewals (estimated)' : 'Print with renewals (SPL)');
    return `<div class="tt-title"><i class="rd-tt-key" style="background:${st.colors[f]}"></i>${L.LABEL[f]}, ${periodLong(v.period)}</div>` +
      `<div class="tt-row"><span>Of every 100 books</span><strong>${v.counts[f]}</strong></div>` +
      `<div class="tt-row"><span>Exact share</span><strong>${pct1(v.row.exact[f])}</strong></div>` +
      `<div class="rd-tt-note">${basis}</div>`;
  }

  /* ---------- Apply a view (the full state), animating from the current DOM ---------- */
  function apply(ctx, view, animate) {
    const st = ctx.state, g = st.geo;
    const shown = L.assign(view.counts);
    st.view = view;
    st.shown = shown;

    // Squares: a square whose format changes flips in place (shrinks to a band, takes its new color, grows
    // back), staggered in reading order. A color morph between hues would pass through muddy mixes. Squares
    // that keep their format only fade (same hue) and recover from any interrupted flip.
    const sq = g.sq;
    const fill = (f) => (view.focus && f !== view.focus ? st.faded[f] : st.colors[f]);
    st.squares.attr('data-f', (d) => shown[d.i]);
    let landAt = 0; // when the squares and the counters have landed (the big year label changes then)
    if (animate) {
      const flips = st.squares.filter((d) => d.fillF !== shown[d.i]);
      const rest = st.squares.filter((d) => d.fillF === shown[d.i]);
      const order = flips.data().map((d) => d.i).sort((p, q) => p - q);
      const rank = new Map(order.map((i, k) => [i, k]));
      const step = order.length > 1 ? Math.min(16, STAGGER_TOTAL / (order.length - 1)) : 0;
      const half = ctx.dur(SQ_DUR) / 2;
      flips.transition('sq')
        .delay((d) => rank.get(d.i) * step).duration(half).ease(d3.easeCubicIn)
        .attr('y', (d) => d.y + sq * (1 - FLIP_MIN) / 2).attr('height', sq * FLIP_MIN)
        .transition().duration(half).ease(d3.easeCubicOut)
        .on('start', function (d) { d.fillF = shown[d.i]; d3.select(this).attr('fill', fill(shown[d.i])); })
        .attr('y', (d) => d.y).attr('height', sq);
      rest.transition('sq').duration(ctx.dur(SQ_DUR)).ease(d3.easeCubicOut)
        .attr('fill', (d) => fill(shown[d.i])).attr('y', (d) => d.y).attr('height', sq);
      const lastFlipEnd = order.length ? (order.length - 1) * step + 2 * half : 0;
      landAt = Math.max(lastFlipEnd, ctx.dur(MOVE_DUR));
    } else {
      st.squares.each((d) => { d.fillF = shown[d.i]; })
        .attr('fill', (d) => fill(shown[d.i])).attr('y', (d) => d.y).attr('height', sq);
    }

    // Reference line: where print ended in the step's benchmark year (first-checkout basis only). Moving from
    // the 2016 line to the 2019 one is a crossfade, never two lines at once for long.
    REF_PERIODS.forEach((p) => {
      const ref = st.refs[p], on = view.ref === p;
      fade(ctx, ref.path, on, animate);
      fade(ctx, ref.labels, on, animate);
      fade(ctx, ref.key, on, animate);
    });
    if (st.keyMomentum) {
      fade(ctx, st.keyMomentum, view.momentum, animate);
      st.keyMomentum.attr('x', view.ref ? st.keyMomentumX.after : st.keyMomentumX.alone);
    }

    // Header: period label (changes when the counters land) and the renewals switch.
    setPeriodLabel(ctx, view.period, animate, landAt);
    updateControls(ctx, view);

    // Labels: numbers count, blocks move to the center of their format's rows. De-emphasized labels turn
    // --muted at full opacity (still 5:1 or better), and their swatch takes the faded square color.
    let start = 0;
    const lineH = Math.max(g.fn, g.iconS) * 1.05;
    const items = FORMATS.map((f) => {
      const c = view.counts[f];
      const it = { f, want: centroidY(start, c, g.pitch, g.sq), h: lineH + (view.momentum && !g.wide ? g.fs * 1.5 : 0) };
      if (view.momentum && g.wide) it.h = Math.max(it.h, g.tileH);
      start += c;
      return it;
    });
    const pad = Math.round(g.fs * 0.45), lo = -g.fs * 0.2, hi = g.ww + g.fs * 0.2;
    spread(items, pad, lo, hi);
    // Keep the labels off the reference line's full-width row, so the line never reads as a leader to a number.
    if (view.ref && st.refs[view.ref]) {
      const yRef = Math.floor(st.refs[view.ref].n / 10) * g.pitch - g.gap / 2;
      const clear = g.fs * 0.3;
      let moved = false;
      items.forEach((it) => {
        if (it.y + it.h / 2 > yRef - clear && it.y - it.h / 2 < yRef + clear) {
          it.want = it.y >= yRef ? yRef + clear + it.h / 2 : yRef - clear - it.h / 2;
          moved = true;
        }
      });
      if (moved) spread(items, pad, lo, hi);
    }
    const yOf = {};
    items.forEach((it) => { yOf[it.f] = it.y; });
    const isFaded = (f) => !!(view.focus && f !== view.focus);
    st.labels.classed('is-faded', isFaded);
    const lt = animate ? st.labels.transition('lab').duration(ctx.dur(MOVE_DUR)).ease(L.ease) : st.labels;
    lt.attr('transform', (f) => `translate(0,${yOf[f]})`);
    (animate ? st.swatches.transition('lab').duration(ctx.dur(400)) : st.swatches)
      .attr('fill', (f) => (isFaded(f) ? st.faded[f] : st.colors[f]));
    st.labels.select('text.rd-num').each(function (f) {
      const el = d3.select(this);
      const to = view.counts[f];
      if (animate) {
        el.transition('num').duration(ctx.dur(MOVE_DUR)).ease(L.ease)
          .textTween(function () { const i = d3.interpolateRound(+this.textContent || 0, to); return (t) => i(t); });
      } else el.text(to);
    });
    st.labels.select('g.rd-mom-inline').each(function () {
      fade(ctx, d3.select(this), view.momentum, animate);
    });

    // Momentum tiles (wide): appear beside their labels on step 3.5.
    if (st.tiles) {
      const tx = (f, on) => `translate(${on ? 0 : 14},${yOf[f] - g.tileH / 2})`;
      if (animate) {
        st.tiles.transition('tile').duration(ctx.dur(view.momentum ? 520 : 300))
          .delay((f, i) => (view.momentum && !ctx.reduced ? 220 + i * 90 : 0)).ease(L.ease)
          .attr('opacity', view.momentum ? 1 : 0).attr('transform', (f) => tx(f, view.momentum));
      } else st.tiles.attr('opacity', view.momentum ? 1 : 0).attr('transform', (f) => tx(f, view.momentum));
      st.tiles.attr('pointer-events', view.momentum ? null : 'none');
    }

    // Strip: the marker travels to the period and the lines are drawn on with it; emphasis follows the waffle.
    if (st.strip) {
      const [m0, m1] = periodMonths(view.period);
      const i0 = st.monthIdx.get(m0), i1 = st.monthIdx.get(m1);
      const p = st.plot;
      const x0 = Math.max(p.left, st.xs(i0 - 0.5)), x1 = Math.min(p.right, st.xs(i1 + 0.5));
      const mt = animate ? st.marker.transition('mk').duration(ctx.dur(MOVE_DUR)).ease(L.ease) : st.marker;
      mt.attr('x', x0).attr('width', Math.max(0, x1 - x0));
      const mb = animate ? st.markerBar.transition('mk').duration(ctx.dur(MOVE_DUR)).ease(L.ease) : st.markerBar;
      mb.attr('x', x0).attr('width', Math.max(0, x1 - x0));
      revealTo(ctx, i1, animate);
      // The bold year under the strip changes with the big period label, when the numbers land.
      const yr = +periodYear(view.period);
      const setYears = () => { st.yearLabels.classed('is-on', (d) => d.y === yr); hideCollidingYears(ctx, yr); };
      if (animate && landAt > 0) st.yearsG.transition('yr').delay(landAt).duration(0).on('start', setYears);
      else { st.yearsG.interrupt('yr'); setYears(); }
      const lineOp = (f) => (view.basis === 'renewals' ? 0.3 : (view.focus && f !== view.focus ? 0.3 : 1));
      (animate ? st.lines.transition('ln').duration(ctx.dur(400)) : st.lines).attr('opacity', lineOp);
      (animate ? st.ends.transition('ln').duration(ctx.dur(400)) : st.ends).attr('opacity', (d) => lineOp(d.f));
      const leadOn = view.focus === 'E-audiobook';
      if (!animate) st.leadNote.interrupt('o').attr('opacity', leadOn ? 1 : 0);
      else st.leadNote.transition('o').delay(leadOn ? ctx.dur(NOTE_DELAY) : 0).duration(ctx.dur(leadOn ? 360 : 240))
        .attr('opacity', leadOn ? 1 : 0);
      // The step's annotation: it leaves at once, and arrives once the line has reached what it names.
      Object.keys(st.notes).forEach((k) => {
        const on = view.note === k;
        st.notes[k].forEach(({ sel, late }) => {
          if (!animate) { sel.attr('opacity', on ? 1 : 0); return; }
          sel.transition('o').delay(on && late ? ctx.dur(NOTE_DELAY) : 0).duration(ctx.dur(on ? 360 : 240))
            .attr('opacity', on ? 1 : 0);
        });
      });
    }

    ctx.describe(describe(ctx, view));
  }

  /** On narrow strips only some year labels fit: keep the active one and every other year that doesn't touch it. */
  function hideCollidingYears(ctx, activeYear) {
    const st = ctx.state;
    const nodes = st.yearLabels.nodes();
    const boxes = nodes.map((n) => { const b = n.getBBox(); return { x0: b.x - 3, x1: b.x + b.width + 3 }; });
    const ai = st.yearLabels.data().findIndex((d) => d.y === activeYear);
    const shown = new Array(nodes.length).fill(false);
    if (ai >= 0) shown[ai] = true;
    let lastRight = -Infinity;
    nodes.forEach((n, i) => {
      if (i === ai) { lastRight = Math.max(lastRight, boxes[i].x1); return; }
      const hitsActive = ai >= 0 && !(boxes[i].x1 < boxes[ai].x0 || boxes[i].x0 > boxes[ai].x1);
      if (!hitsActive && boxes[i].x0 > lastRight) { shown[i] = true; lastRight = boxes[i].x1; }
    });
    // Second pass: a label shown before the active one may now touch a later one; re-check left to right.
    let right = -Infinity;
    nodes.forEach((n, i) => {
      if (!shown[i]) return;
      if (i !== ai && boxes[i].x0 <= right) shown[i] = false; else right = boxes[i].x1;
    });
    st.yearLabels.attr('opacity', (d, i) => (shown[i] ? 1 : 0));
  }

  /** The big period label. Animated, it crossfades so that the new text appears at `at` ms (when the
   *  squares and the counters land), never before the numbers it names. */
  function setPeriodLabel(ctx, period, animate, at = 0) {
    const st = ctx.state, g = st.geo;
    const year = periodYear(period), qual = periodQualifier(period);
    const place = () => {
      st.yearText.text(year);
      const w = st.yearText.node().getComputedTextLength();
      st.qualText.attr('x', w + g.fs * 0.45).text(qual);
    };
    const both = d3.selectAll([st.yearText.node(), st.qualText.node()]);
    if (st.yearText.text() === year && st.qualText.text() === qual) {
      (animate ? both.transition('yr').duration(ctx.dur(200)) : both).attr('opacity', 1);
      return;
    }
    if (!animate) { place(); both.attr('opacity', 1); return; }
    const out = ctx.dur(140);
    both.transition('yr').delay(Math.max(0, at - out)).duration(out).attr('opacity', 0)
      .on('end', function (d, i) { if (i === 0) place(); })
      .transition().duration(ctx.dur(260)).attr('opacity', 1);
  }

  function describe(ctx, view) {
    const st = ctx.state;
    const data = ctx.data;
    const c = view.counts;
    const when = periodLong(view.period);
    const basis = view.basis === 'first' ? 'first checkouts' : (view.period === '2026 Jan-Aug'
      ? 'counting print renewals as SPL does; 2026 estimated from 2025’s ratio' : 'counting print renewals as SPL does');
    let s = `Waffle chart of every 100 books Seattle borrowed in ${when} (${basis}): ${c.Print} print, ` +
      `${c['E-book']} e-books, and ${c['E-audiobook']} e-audiobooks.`;
    if (view.ref) s += ` A line marks where print ended in ${view.ref}, at ${rowOf(data, view.ref, 'first').Print} of 100 first checkouts.`;
    if (view.focus === 'E-audiobook' && st.leadCount) s += ` E-audiobooks are highlighted: the top format in ${st.leadCount.lead} of the ${st.leadCount.of} months of 2026 so far.`;
    if (view.renew && STEPS[view.step].focus) s += ' On first checkouts, the e-audiobook leads.';
    if (view.momentum) {
      const m = data.momentum;
      s += ` Change in loans, ${m.window}: e-audiobook ${plain(m['E-audiobook'])}, e-book ${plain(m['E-book'])}, and print ${plain(m.Print)}.`;
    }
    if (st.strip) s += ' ' + describeStrip(ctx, view);
    return s;
  }

  /** The strip's sentence for a step: how far it is drawn, the bands marked so far, and the step's annotation. */
  function describeStrip(ctx, view) {
    const data = ctx.data, rc = data.readers_context, st = ctx.state;
    const lastDate = periodMonths(view.period)[1];
    const first = data.monthly[0].date;
    if (lastDate.slice(0, 4) === first.slice(0, 4)) {
      return `Below, monthly first checkouts per format for ${first.slice(0, 4)}; later years are not drawn yet.`;
    }
    const evs = data.events.filter((e) => e.start <= lastDate)
      .map((e) => `${EVENT_NAME[e.id] || 'the ' + e.label.toLowerCase()} of ${monthRange(e.start, e.end)}`);
    let s = `Below, monthly first checkouts per format from ${monthLong(parseMonth(first))} to ${monthLong(parseMonth(lastDate))}` +
      (evs.length ? `, with ${andList(evs)} marked.` : '.');
    if (view.note === 'steady') {
      s += ` Print stays between ${millions(rc.print_min_2016_2019)} and ${millions(rc.print_max_2016_2019)} checkouts a year,` +
        ' while e-books and e-audiobooks rise.';
    } else if (view.note === 'low' && st.dip) {
      s += ` Print falls below ${Story.fmt.int(st.dip.cap)} a month from ${monthSpan(st.dip.start, st.dip.end)}, at most ` +
        `${Story.fmt.int(st.dip.most)}, and restarts with curbside pickup in ${monthLong(parseMonth(rc.curbside_start))}.`;
    } else if (view.note === 'level') {
      s += st.notePlaced && st.notePlaced.level
        ? ` A dashed line marks print’s ${LEVEL_YEAR} monthly average; print in 2025 is ${pct0(rc.print_2025_vs_2019)} of that level.`
        : ` Print in 2025 is ${pct0(rc.print_2025_vs_2019)} of its ${LEVEL_YEAR} level.`;
    }
    return s;
  }

  /* ---------- Render: the full state of a step ---------- */
  function render(ctx, step, prev) {
    const st = ctx.state;
    if (!st.squares) return;
    activeCtx = ctx;
    if (ctx.keep.renew && ctx.keep.renew.step !== step) delete ctx.keep.renew;
    st.svg.selectAll('*').interrupt('sq').interrupt('lab').interrupt('num').interrupt('o').interrupt('yr')
      .interrupt('tile').interrupt('mk').interrupt('ln').interrupt('rev');
    // A hover state never outlives the step it was read on.
    hideCross(ctx);
    highlight(ctx, null);
    apply(ctx, viewFor(ctx, step), prev !== -1 && !ctx.reduced);
  }

  /* ---------- R toggles the renewals switch while this scene is on screen ---------- */
  function sceneIsCurrent(ctx) {
    if (!ctx || !ctx.el) return false;
    if (Story.current) { const cur = Story.current(); if (cur && cur.section) return cur.section === ctx.el; }
    const r = ctx.el.getBoundingClientRect();
    const mid = innerHeight / 2;
    return r.top <= mid && r.bottom >= mid;
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'r' && ev.key !== 'R') return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (document.querySelector('dialog[open]')) return;
    const t = ev.target;
    if (Story.isTyping ? Story.isTyping(t) : (t && (/^(input|textarea|select)$/i.test(t.tagName) || t.isContentEditable))) return;
    const ctx = activeCtx;
    if (!sceneIsCurrent(ctx) || !ctx.state.view) return;
    ev.preventDefault();
    toggleRenewals(ctx);
  });

  // Leaving the scene (or a tap elsewhere, or a scroll) clears the hover state.
  const clearHover = () => {
    const ctx = activeCtx;
    if (!ctx || !ctx.state.squares) return;
    hideCross(ctx);
    highlight(ctx, null);
  };
  if (Story.on) Story.on('section', clearHover);
  addEventListener('scroll', () => { if (activeCtx && activeCtx.state.crossOn) hideCross(activeCtx); }, { passive: true });
  document.addEventListener('pointerdown', (ev) => {
    const ctx = activeCtx;
    if (ctx && ctx.state.crossOn && ctx.state.hit && !ctx.state.hit.node().contains(ev.target)) hideCross(ctx);
  }, true);

  const mod = { init, render, destroy(ctx) { hideCross(ctx); Story.tooltip.hide(); } };
  Story.scene('readers', mod);
})();
