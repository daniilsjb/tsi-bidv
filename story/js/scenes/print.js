/* print.js - scene 4 "Who reads in print" (1 step; the last beat of Part 1).
 *
 * Two identical 10x10 waffles side by side (symmetric small multiples): children's and teens' books and
 * adults' books, October 2025 titles, filled in the fixed format order (print, e-book, e-audiobook).
 * Print squares stay saturated, the rest fade, so one glance compares 54 with 22. A legend table under
 * each waffle carries the three counts (icon + swatch + name + number); the chip "first checkouts"
 * qualifies the claim (counting basis; the period is in the card's source line). Squares are pointer-only (hover); every value
 * is also in the card, the description, and "Show the data". Every number comes from
 * window.STORY_DATA.children. Classic script.
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = window.StoryLib;
  const Story = window.Story;
  const FORMATS = L.FORMATS;
  const GROUPS = [
    { key: 'Children and teens', title: 'Children and teens', long: 'children’s and teen books' },
    { key: 'Adults', title: 'Adults', long: 'adult books' },
  ];
  const EMPH = 'Print';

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
  /** De-emphasized marks keep a hint of hue: mixed toward the page (light) or toward --fade (dark). */
  function fadedColor(ctx, color) {
    const dark = document.documentElement.dataset.theme === 'dark';
    return d3.interpolateRgb(ctx.color(dark ? '--fade' : '--page'), color)(dark ? 0.32 : 0.26);
  }

  let activeCtx = null; // for the section listener

  /** Clear the hover highlight (a highlight never outlives the scene being on screen). */
  function clearHighlight(ctx) {
    const st = ctx && ctx.state;
    if (st && st.waffles) st.waffles.forEach((wg) => wg.attr('data-hl', null));
  }

  function init(ctx) {
    const st = ctx.state;
    activeCtx = ctx;
    const ch = ctx.data.children;
    const per100 = ch.per100;
    const svg = L.svg(ctx).attr('class', 'pr-svg');
    st.svg = svg;
    registerTable(ctx);

    const W = ctx.width, H = ctx.height;
    const narrow = W / Story.typeScale() < 620; // larger type narrows sooner
    const fs = fontPx(svg, '');
    const fl = fontPx(svg, 'label-lg');
    const fn = fontPx(svg, 'pr-num');
    const iconS = Math.round(fs * 1.12);

    // Bottom-right corner belongs to the data button.
    const btn = ctx.graphic.querySelector('.data-btn');
    let bottomReserve = 0;
    if (btn) {
      const br = btn.getBoundingClientRect(), vr = ctx.viz.getBoundingClientRect();
      if (br.height) bottomReserve = Math.max(0, vr.bottom - br.top) + 6;
    }

    // Vertical stack: chip row, group titles, waffles, legends. The unit key sits beside the chip, or under it
    // when the two do not fit on one line (then the chip row is taller).
    const chipText = 'first checkouts';
    const keyText = '1 square = 1 of every 100 books borrowed';
    const chipSize = L.measureChip(svg, chipText);
    const fsm = fontPx(svg, 'pr-small');
    const keyW = textW(svg, keyText, 'muted pr-small');
    const chipRow = (twoRows) => Math.round(twoRows ? chipSize.h + fsm * 1.75 : fs * 2.0);
    let keyBelow = false;
    let chipRowH = chipRow(false);
    const chipGap = Math.round(fs * (narrow ? 1.1 : 1.9));
    const titleH = Math.round(fl * 1.25);
    const titleGap = Math.round(fs * 0.7);
    const legGap = Math.round(fs * (narrow ? 1.0 : 1.4));
    const rowMain = Math.round(Math.max(fn, iconS) * 1.25);
    const rowSmall = Math.round(Math.max(fs, iconS) * 1.45);
    const legendH = rowMain + 6 + 2 * rowSmall;
    const colGap = Math.round(Math.max(24, W * (narrow ? 0.06 : 0.085)));
    const gap = 2;

    const hAvail = (W - colGap) / 2;
    const sizeFor = (rowH) => Math.min(H - bottomReserve - rowH - chipGap - titleH - titleGap - legGap - legendH,
      hAvail, narrow ? 999 : Math.max(300, Math.min(470, W * 0.42)));
    let sq = Math.max(5, Math.floor((sizeFor(chipRowH) - 9 * gap) / 10));
    if (chipSize.w + fs + keyW > 2 * (10 * sq + 9 * gap) + colGap) {
      // A taller chip row only shrinks the waffles, so the key still does not fit beside the chip.
      keyBelow = true;
      chipRowH = chipRow(true);
      sq = Math.max(5, Math.floor((sizeFor(chipRowH) - 9 * gap) / 10));
    }
    const pitch = sq + gap;
    const ww = 10 * sq + 9 * gap;
    const blockW = 2 * ww + colGap;
    const blockH = chipRowH + chipGap + titleH + titleGap + ww + legGap + legendH;
    const x0 = Math.max(0, Math.floor((W - blockW) / 2));
    const y0 = Math.max(0, Math.floor((H - bottomReserve - blockH) / 2.2));
    st.geo = { sq, pitch, ww, x0, y0, fs, fl, fn, iconS };

    const root = svg.append('g').attr('transform', `translate(${x0},${y0})`);

    // Honesty chip (period and counting basis) and the unit key.
    const chip = L.chip(root, chipText, { x: 0, y: 0 });
    const chipH = chip.node().__size.h;
    if (!keyBelow) {
      root.append('text').attr('class', 'muted pr-small').attr('text-anchor', 'end')
        .attr('x', blockW).attr('y', chipH / 2 + fsm * 0.34).text(keyText);
    } else {
      root.append('text').attr('class', 'muted pr-small')
        .attr('x', 0).attr('y', chipH + fsm * 1.2).text(keyText);
    }

    const fillOf = (f) => (f === EMPH ? ctx.color(f) : fadedColor(ctx, ctx.color(f)));
    const top = chipRowH + chipGap;
    st.waffles = [];
    GROUPS.forEach((grp, gi) => {
      const counts = per100[grp.key];
      const gx = gi * (ww + colGap);
      const g = root.append('g').attr('class', 'pr-group').attr('transform', `translate(${gx},${top})`);
      g.append('text').attr('class', 'label-lg').attr('x', 0).attr('y', fl * 0.95).text(grp.title);

      const wy = titleH + titleGap;
      const wg = g.append('g').attr('class', 'pr-waffle').attr('transform', `translate(0,${wy})`);
      const order = L.assign(counts);
      const cells = d3.range(100).map((i) => ({ i, f: order[i], grp, counts }));
      const rx = Math.min(3, Math.max(1, sq * 0.07));
      const squares = wg.selectAll('rect').data(cells).join('rect')
        .attr('class', 'sq').attr('data-f', (d) => d.f)
        .attr('x', (d) => (d.i % 10) * pitch).attr('y', (d) => Math.floor(d.i / 10) * pitch)
        .attr('width', sq).attr('height', sq).attr('rx', rx)
        .attr('fill', (d) => fillOf(d.f));
      Story.bindTip(squares, (d) => tipHTML(ctx, d));
      // Hover lifts the hovered format: real mouse movement only (a square sliding under a resting cursor
      // during a scroll fires boundary events, not movement).
      squares
        .on('pointermove.hl', (ev, d) => {
          if (ev.pointerType === 'touch' || !(ev.movementX || ev.movementY)) return;
          if (wg.attr('data-hl') !== d.f) wg.attr('data-hl', d.f);
        })
        .on('pointerleave.hl', () => wg.attr('data-hl', null));
      st.waffles.push(wg);

      // Legend table: icon + swatch + name, number right-aligned to the waffle's edge. Print leads.
      const lg = g.append('g').attr('class', 'pr-legend').attr('transform', `translate(0,${wy + ww + legGap})`);
      let y = 0;
      FORMATS.forEach((f) => {
        const main = f === EMPH;
        const rowH = main ? rowMain : rowSmall;
        const cy = y + rowH / 2;
        const row = lg.append('g').attr('class', 'pr-row' + (main ? ' is-main' : '')).attr('data-f', f);
        const fl2 = L.formatLabel(row, f, L.LABEL[f], { x: 0, y: cy + fs * 0.36, size: iconS, cls: main ? 'label-strong' : 'pr-minor' });
        if (!main) fl2.select('rect').attr('fill', d3.interpolateRgb(fillOf(f), ctx.color(f))(0.35));
        row.append('text').attr('class', main ? 'pr-num' : 'pr-minor pr-minor-num').attr('text-anchor', 'end')
          .attr('x', ww).attr('y', cy + (main ? fn : fs) * 0.36).text(counts[f]);
        if (main) {
          row.append('line').attr('class', 'pr-rule')
            .attr('x1', 0).attr('x2', ww).attr('y1', Math.round(y + rowH + 2) + 0.5).attr('y2', Math.round(y + rowH + 2) + 0.5);
        }
        y += rowH + (main ? 6 : 0);
      });
    });
  }

  function tipHTML(ctx, d) {
    const color = ctx.color(d.f);
    return `<div class="tt-title"><i class="pr-tt-key" style="background:${color}"></i>${L.LABEL[d.f]}, ${d.grp.long}</div>` +
      `<div class="tt-row"><span>Of every 100 borrowed</span><strong>${d.counts[d.f]}</strong></div>` +
      `<div class="pr-tt-note">${ctx.data.children.period} titles, first checkouts</div>`;
  }

  function registerTable(ctx) {
    const ch = ctx.data.children;
    const pct0 = (v) => d3.format('.0%')(Math.abs(v));
    ctx.table({
      title: 'Of every 100 books borrowed: children and teens against adults',
      caption: `Books borrowed per 100, by format and audience (${ch.period} titles; first checkouts).`,
      columns: [
        { key: 'group', label: 'Audience' },
        { key: 'Print', label: 'Print' },
        { key: 'E-book', label: 'E-book' },
        { key: 'E-audiobook', label: 'E-audiobook' },
      ],
      rows: GROUPS.map((g) => Object.assign({ group: g.title }, ch.per100[g.key])),
      note: `Children’s and teen titles are ${pct0(ch.share_of_print)} of print loans (picture books ${pct0(ch.picture_books_share_of_print)}). ` +
        `From 2019 to 2025, print loans fell ${pct0(ch.print_change_2019_2025.children)} for children and teens and ${pct0(ch.print_change_2019_2025.adults)} for adults. ` +
        `Of every 100 adult loans, ${ch.adult_digital_per100} are digital.`,
    });
  }

  function render(ctx) {
    const ch = ctx.data.children;
    const c = ch.per100['Children and teens'], a = ch.per100.Adults;
    activeCtx = ctx;
    clearHighlight(ctx);
    ctx.describe(
      `Two waffle charts of ${ch.period} titles (first checkouts), print highlighted. Of every 100 children’s and teen books borrowed, ` +
      `${c.Print} were print, ${c['E-book']} e-books, and ${c['E-audiobook']} e-audiobooks. Of every 100 adult books, ` +
      `${a.Print} were print, ${a['E-book']} e-books, and ${a['E-audiobook']} e-audiobooks, so ${ch.adult_digital_per100} of every 100 adult loans are digital.`);
  }

  if (Story.on) Story.on('section', () => clearHighlight(activeCtx));
  Story.scene('print', { init, render });
})();
