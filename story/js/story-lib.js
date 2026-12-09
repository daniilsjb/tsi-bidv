/* story-lib.js - shared drawing helpers so every scene uses one visual grammar.
 * Classic script; exposes window.StoryLib. Depends on d3 and story-core.js (window.Story).
 */
(function () {
  'use strict';
  const d3 = window.d3;
  const L = (window.StoryLib = {});

  L.FORMATS = ['Print', 'E-book', 'E-audiobook'];
  L.ICON_OF = { Print: 'book', 'E-book': 'tablet', 'E-audiobook': 'headphones' };
  L.LABEL = { Print: 'Print', 'E-book': 'E-book', 'E-audiobook': 'E-audiobook' };
  L.ease = d3.easeCubicInOut;

  /* ---------- Icons: 24x24 stroke glyphs drawn in ink (identity never by color alone) ---------- */
  L.ICONS = {
    book: 'M4 19.5V5a3 3 0 0 1 3-3h13v16H7a3 3 0 0 0-3 3 3 3 0 0 0 3 3h13 M8 7h8',
    tablet: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z M10.5 18.5h3',
    headphones: 'M4 17v-5a8 8 0 0 1 16 0v5 M4 15h3v6H5a1 1 0 0 1-1-1z M20 15h-3v6h2a1 1 0 0 0 1-1z',
    ticket: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z M14 7v10',
    door: 'M3 21h18 M6 21V3h8v18 M14 4l5 2.5V21 M11 12h.01',
    person: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
    up: 'M12 19V5 M5 12l7-7 7 7',
    down: 'M12 5v14 M19 12l-7 7-7-7',
    coins: 'M8 8a6 3 0 1 0 12 0 6 3 0 1 0-12 0 M8 8v4c0 1.7 2.7 3 6 3s6-1.3 6-3V8 M4 13c0 1.7 2.7 3 6 3 M4 13v4c0 1.7 2.7 3 6 3',
  };

  /**
   * Append an icon. parent: d3 selection (svg/g). Returns the <g>.
   * opts: { x, y, size (px, default 20), stroke (CSS color, default ink), strokeWidth (default 1.8), title }
   */
  L.icon = (parent, name, opts = {}) => {
    const size = opts.size || 20;
    const g = parent.append('g')
      .attr('class', 'icon icon-' + name)
      .attr('transform', `translate(${opts.x || 0},${opts.y || 0}) scale(${size / 24})`);
    g.append('path')
      .attr('d', L.ICONS[name])
      .attr('fill', 'none')
      .attr('stroke', opts.stroke || 'var(--ink-2)')
      .attr('stroke-width', opts.strokeWidth || 1.8)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round')
      .attr('vector-effect', 'non-scaling-stroke');
    if (opts.title) g.append('title').text(opts.title);
    return g;
  };

  /** HTML version of a format icon (for cards and tiles): returns an inline <svg> string. */
  L.iconHTML = (name, size = 18) =>
    `<svg class="icon-inline" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"` +
    ` style="vertical-align:-0.15em"><path d="${L.ICONS[name]}" fill="none" stroke="currentColor" stroke-width="1.8"` +
    ` stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  /* ---------- SVG setup ---------- */
  /** Create a pixel-sized SVG filling ctx.viz (pixel units keep CSS font sizes true). */
  L.svg = (ctx) => {
    const svg = d3.select(ctx.viz).append('svg')
      .attr('width', ctx.width).attr('height', ctx.height)
      .attr('viewBox', `0 0 ${ctx.width} ${ctx.height}`)
      .attr('focusable', 'false');
    svg.append('defs');
    return svg;
  };

  /**
   * Diagonal hatching for projections (texture = forecast; TLD p. 25). Returns a fill url.
   * colorToken: a format name or CSS token ('E-audiobook', '--eaudio', ...). Patterns are keyed per token
   * and rebuilt on every init, so they follow the theme.
   */
  L.HATCH = { period: 7, stripe: 3.2, tint: 0.6 }; // a mid-tone tint: a projector washes a paler one out
  L.hatch = (svg, colorToken, opts = {}) => {
    const color = window.Story.color(colorToken);
    const key = 'hatch-' + String(colorToken).replace(/[^a-z0-9]/gi, '') + (opts.angle === 135 ? '-b' : '');
    const defs = svg.select('defs');
    if (defs.select('#' + key).empty()) {
      const { period: P, stripe: S, tint } = L.HATCH;
      const p = defs.append('pattern').attr('id', key).attr('patternUnits', 'userSpaceOnUse')
        .attr('width', P).attr('height', P)
        .attr('patternTransform', `rotate(${opts.angle || 45})`);
      // A tint of the series color, with a full-color stripe drawn wholly inside the tile (a stripe centered on
      // the tile edge would be half clipped): 46% stripe, 54% tint. Clearly textured next to a solid mark.
      p.append('rect').attr('width', P).attr('height', P).attr('fill', color).attr('opacity', tint);
      p.append('rect').attr('x', 0).attr('y', 0).attr('width', S).attr('height', P).attr('fill', color);
    }
    return `url(#${key})`;
  };

  /** Dot texture (used to distinguish Peak Picks from physical books in the same hue). */
  L.dots = (svg, colorToken) => {
    const color = window.Story.color(colorToken);
    const key = 'dots-' + String(colorToken).replace(/[^a-z0-9]/gi, '');
    const defs = svg.select('defs');
    if (defs.select('#' + key).empty()) {
      const p = defs.append('pattern').attr('id', key).attr('patternUnits', 'userSpaceOnUse').attr('width', 6).attr('height', 6);
      p.append('rect').attr('width', 6).attr('height', 6).attr('fill', color).attr('opacity', 0.55);
      p.append('circle').attr('cx', 3).attr('cy', 3).attr('r', 1.4).attr('fill', 'var(--surface)');
    }
    return `url(#${key})`;
  };

  /* ---------- Unit layouts ---------- */
  /**
   * Waffle grid positions: n squares in `cols` columns filling row by row from the top-left.
   * Fits inside (width x height) and returns { cells: [{i, x, y, size}], size, gap, w, h }.
   */
  L.waffle = ({ n = 100, cols = 10, width, height, gap = 2 }) => {
    const rows = Math.ceil(n / cols);
    const size = Math.max(2, Math.floor(Math.min((width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows)));
    const cells = d3.range(n).map((i) => ({ i, x: (i % cols) * (size + gap), y: Math.floor(i / cols) * (size + gap), size }));
    return { cells, size, gap, w: cols * size + (cols - 1) * gap, h: rows * size + (rows - 1) * gap };
  };

  /** Assign a category to each of n units from counts, in a fixed order: ['Print','Print',...,'E-book',...]. */
  L.assign = (counts, order = L.FORMATS) => {
    const out = [];
    order.forEach((k) => { for (let j = 0; j < (counts[k] || 0); j++) out.push(k); });
    return out;
  };

  /**
   * Queue (unit dot) layout: `count` dots in rows of `perRow`, left to right, top to bottom.
   * Returns [{i, cx, cy}] with spacing `step` (diameter + gap).
   */
  L.queue = ({ count, perRow, x0 = 0, y0 = 0, step }) =>
    d3.range(count).map((i) => ({ i, cx: x0 + (i % perRow) * step + step / 2, cy: y0 + Math.floor(i / perRow) * step + step / 2 }));

  /** Largest-remainder rounding of shares (0-1 or raw values) to integers summing to `total`. */
  L.largestRemainder = (values, total = 100) => {
    const keys = Object.keys(values);
    const sum = keys.reduce((s, k) => s + values[k], 0);
    const raw = keys.map((k) => ({ k, v: (values[k] / sum) * total }));
    raw.forEach((r) => { r.f = Math.floor(r.v); r.rem = r.v - r.f; });
    let left = total - raw.reduce((s, r) => s + r.f, 0);
    raw.slice().sort((a, b) => b.rem - a.rem).forEach((r) => { if (left > 0) { r.f += 1; left -= 1; } });
    return Object.fromEntries(raw.map((r) => [r.k, r.f]));
  };

  /* ---------- Text ---------- */
  /** Wrap an SVG <text> selection to `width` px using tspans (keeps x of the text element). */
  L.wrap = (textSel, width, lineHeight = 1.25) => {
    textSel.each(function () {
      const text = d3.select(this);
      const words = text.text().split(/\s+/).filter(Boolean);
      const x = text.attr('x') || 0;
      const dy0 = parseFloat(text.attr('dy') || 0);
      text.text(null);
      let line = [];
      let tspan = text.append('tspan').attr('x', x).attr('dy', dy0 + 'em');
      let n = 0;
      words.forEach((w) => {
        line.push(w);
        tspan.text(line.join(' '));
        if (tspan.node().getComputedTextLength() > width && line.length > 1) {
          line.pop();
          tspan.text(line.join(' '));
          line = [w];
          n += 1;
          tspan = text.append('tspan').attr('x', x).attr('dy', lineHeight + 'em').text(w);
        }
      });
    });
    return textSel;
  };

  /**
   * A small neutral chip (rounded outline + muted text) for honesty notes such as "first checkouts".
   * Returns the <g>; position with opts.x/y (top-left). opts.anchor 'end' right-aligns at x.
   */
  /** Chip text size: a 13px floor so honesty notes stay legible at 1366x768 and on phones. */
  L.CHIP_FONT = 'max(13px, calc(var(--chart-font) * 0.92))';
  L.chip = (parent, text, opts = {}) => {
    const g = parent.append('g').attr('class', 'chip');
    const t = g.append('text').attr('class', 'muted').attr('y', 0).attr('dy', '1.05em')
      .style('font-size', L.CHIP_FONT).text(text);

    // Padding scales with the text, so the pill keeps its proportions when talk mode enlarges the type.
    const textH = t.node().getBBox().height;
    const padX = Math.round(textH * 0.85);
    const padY = Math.round(textH * 0.3);
    const w = t.node().getComputedTextLength() + padX * 2;
    const h = textH + padY * 2;

    g.insert('rect', 'text').attr('width', w).attr('height', h).attr('rx', h / 2)
      .attr('fill', 'var(--surface)').attr('stroke', 'var(--axis)');
    t.attr('x', padX).attr('y', padY);
    const x = opts.anchor === 'end' ? (opts.x || 0) - w : (opts.x || 0);
    g.attr('transform', `translate(${x},${opts.y || 0})`);
    g.node().__size = { w, h };
    return g;
  };

  /** Size of a chip for `text` without drawing it: { w, h } (same box as L.chip's). */
  L.measureChip = (svg, text) => {
    const g = L.chip(svg, text, { x: -9999, y: -9999 });
    const size = g.node().__size;
    g.remove();
    return size;
  };

  /** Measure a string's rendered width in an SVG with a given class (for label layout). */
  L.measure = (svg, text, cls = '') => {
    const t = svg.append('text').attr('class', cls).attr('x', -9999).attr('y', -9999).text(text);
    const w = t.node().getComputedTextLength();
    t.remove();
    return w;
  };

  /** Format label with icon for SVG: returns <g>; icon then text, baseline-aligned at (x, y). */
  L.formatLabel = (parent, format, text, opts = {}) => {
    const g = parent.append('g').attr('class', 'format-label').attr('transform', `translate(${opts.x || 0},${opts.y || 0})`);
    const size = opts.size || 18;
    L.icon(g, L.ICON_OF[format] || format, { x: 0, y: -size * 0.82, size, stroke: 'var(--ink-2)' });
    // swatch so the label also ties to the mark's color (text itself stays ink)
    g.append('rect').attr('x', size + 6).attr('y', -size * 0.62).attr('width', size * 0.55).attr('height', size * 0.55)
      .attr('rx', 2).attr('fill', window.Story.color(format));
    g.append('text').attr('class', opts.cls || 'label-strong').attr('x', size + 6 + size * 0.55 + 6).attr('y', 0).text(text);
    return g;
  };

  /** Standard transition helper honoring reduced motion. */
  L.t = (sel, ms, delay = 0) => sel.transition().duration(window.Story.dur(ms)).delay(window.Story.reduced ? 0 : delay).ease(L.ease);
})();
