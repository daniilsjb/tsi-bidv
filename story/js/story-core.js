/* story-core.js - the scroll/step engine for the scrollytelling presentation.
 *
 * Classic script (not an ES module) so the page also runs from file:// with no server and no network.
 *
 * A scene is a <section class="scene" data-scene="id"> containing .steps > .step cards and a sticky .graphic
 * (with a .viz). A scene module registers itself with:
 *
 *   Story.scene('id', {
 *     init(ctx)                 // build the chart skeleton once (and again after a resize/theme change)
 *     render(ctx, step, prev)   // draw the FULL state for `step` (idempotent). `prev` is the previous step
 *                               // (or -1 on first draw / redraw). Animate with ctx.dur(ms), never fixed times.
 *     destroy(ctx)              // optional: called before a re-init
 *   })
 *
 * ctx = { id, el, graphic, viz, steps, step, width, height, data, dur, reduced, color, css, describe,
 *         tooltip, table, `state` (reset on every init), `keep` (survives re-inits, e.g., a slider value) }
 *   ctx.describe(text)  writes the scene's polite live region, only when the text changes.
 *   ctx.table(spec)     (re)configures the scene's "Data" button; see Story.table below.
 *
 * HTML controls (switches, sliders, segmented buttons) go in a `.viz-controls` element appended to
 * ctx.graphic (NOT inside .viz, which is aria-hidden); HTML overlays go in `.viz-overlay`. Both are removed
 * automatically before each re-init. Chart marks are pointer-only (Story.bindTip): keyboard and screen-reader
 * users get every value from the card, ctx.describe, and "Data".
 *
 * Steps become active when they cross the middle of the viewport. Keyboard and presentation clickers
 * (PageDown/PageUp, arrows, space) move exactly one step and center it. Statement sections (.statement)
 * and steps are both "stops" for keyboard navigation. A control reached with Tab keeps its own keys (a slider its
 * arrows, a button space and Enter); one clicked or dragged with a pointer gives focus back when the pointer lifts,
 * so the next key moves the story.
 *
 * The appendix ("About the data", .appendix) is one more stop after the last .stop, so the next key reaches
 * it. It is a reading page, not a slide: inside it, the arrows, space, and PageDown scroll natively, and
 * PageUp, the left arrow, or the up arrow at its top go back to the close.
 *
 * Navigation API
 *   Story.go(i, { instant })   go to stop i (0-based over all .stop elements, then the appendix). instant: true jumps without
 *                              smooth scrolling (also the default with reduced motion). The target is "held"
 *                              until the scroll ends (scrollend, or a fallback timer), so presses during a long
 *                              scroll count from the target; a wheel or touch releases the hold.
 *   Story.next(), Story.prev() one stop forward or back from the current (or held) stop.
 *   Story.current()            { index, el, section } of the stop the audience sees.
 *   Story.isNarrow()           true for the one-column phone layout (matches the CSS: portrait screens below
 *                              900px wide; landscape screens of any size, e.g., a 1024x768 projector at 125%
 *                              zoom, keep two columns). Use it instead of `innerWidth < 900`.
 *   Story.isTyping(el)         true for text-entry targets (letter hotkeys must ignore those).
 *
 * The current section: the section (.scene or .statement) that owns the current stop carries the boolean
 * attribute `data-current`; no other section has it. It moves synchronously in Story.go to the TARGET's
 * section (before the scroll starts) and, for wheel and touch scrolling, when a stop crosses the midline.
 * CSS can therefore hide layers of a scene that is scrolling in or out, e.g.,
 *   #levy[data-current] ~ #rules .rules-stage { opacity: 0; transition: none; }
 * The utility class `.current-only` does this for any element. Story.emit('section', { el, prev }) fires
 * whenever the current section changes, and Story.emit('stop', { index, el }) on every Story.go.
 * Story.emit('step', { scene, step }) fires when a scene's active step changes.
 *
 * Resizes (window, F11, the F key's full screen, zoom, rotation) keep the current stop: the page is re-anchored
 * on every resize event and again after the debounced re-init of the scenes. Until the resize event comes, the
 * observers ignore a layout at the new size (Firefox lays the page out first).
 *
 * Mode and layout, two independent attributes on <html>, set before first paint by index.html's head script:
 *   data-mode    "reader" (the default: each step's full text) or "presenter" (the P key, ?presenter: a short headline in
 *                type sized to the screen's height, for presenting). Story.presenter().
 *   data-layout  "phone" (portrait screens below 900px wide); otherwise "caption" (the text under the chart) in
 *                presenter mode on every screen, and in reader mode "rail" (screens wider than 3:2: the text in a
 *                column beside the chart) or "caption" (3:2 and narrower, such as a 4:3 projector). In reader mode,
 *                ?layout=rail or ?layout=caption forces one on a two-column screen. Story.layout().
 * Each card holds its step's text: the headline (h2), an optional presenter-mode headline (.presenter), the body, the fine
 * print (.source), and a one-line credit (.credit). The engine adds the part label (data-label of the step, else
 * of the scene) to each card, and builds each scene's frame in its graphic, filled with the active step: the label
 * and the caption (caption layout), the credit row under the chart, and a "Sources" button beside "Data"
 * that opens the step's credit and fine print. The frame is a visual copy (aria-hidden); the card stays in the page
 * for screen readers.
 */
(function () {
  'use strict';

  const Story = (window.Story = window.Story || {});
  const modules = new Map();
  const contexts = new Map();
  const params = new URLSearchParams(location.search);
  const root = document.documentElement;
  const now = () => performance.now();

  /* ---------- Preferences: motion and theme ---------- */
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const mqDark = matchMedia('(prefers-color-scheme: dark)');
  // The layouts; the head script in index.html uses the same queries. The phone layout must match the phone
  // @media block in story.css (landscape screens never get it); the caption layout takes 3:2 and narrower in
  // reader mode, and every two-column screen in presenter mode.
  const LAYOUT_QUERIES = { phone: '(max-width: 899px) and (orientation: portrait)', caption: '(max-aspect-ratio: 3/2)' };
  const mqNarrow = matchMedia(LAYOUT_QUERIES.phone);
  const mqCaption = matchMedia(LAYOUT_QUERIES.caption);
  const forcedLayout = ['rail', 'caption'].includes(params.get('layout')) ? params.get('layout') : null;
  let motionOverride = params.get('motion'); // 'off' | 'on' | null
  // Theme: ?theme= wins, then the viewer's saved choice (the switcher button or T), then the system setting.
  const THEME_KEY = 'story-theme';
  const validTheme = (t) => (t === 'light' || t === 'dark' ? t : null);
  const savedTheme = () => { try { return validTheme(localStorage.getItem(THEME_KEY)); } catch (e) { return null; } };
  let themeOverride = validTheme(params.get('theme')) || savedTheme(); // 'light' | 'dark' | null

  function applyMotion() {
    Story.reduced = motionOverride ? motionOverride === 'off' : mqReduce.matches;
    root.dataset.motion = Story.reduced ? 'off' : 'on';
  }
  function applyTheme() {
    const dark = themeOverride ? themeOverride === 'dark' : mqDark.matches;
    root.dataset.theme = dark ? 'dark' : 'light';
    const next = dark ? 'light' : 'dark';
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => b.setAttribute('aria-label', `Switch to ${next} theme`));
  }
  /** Flip the theme, remember it for the next visit, and redraw the charts in the new colors. */
  function toggleTheme() {
    themeOverride = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, themeOverride); } catch (e) { /* file:// may block storage */ }
    applyTheme();
    redrawAll();
  }
  // Presenter mode (the P key or the corner button) is always full screen: entering it puts the whole page in full screen
  // (so the chapters, the progress bar, and the dialogs stay in it), and leaving full screen, with P or Esc, ends it.
  // Entering or leaving full screen is a resize, which re-anchors the current stop and re-inits the scenes. Browsers
  // without the API for the page (Safari on iPhone) get presenter mode alone. It is not remembered, since a reload leaves
  // full screen; ?presenter turns it on for one visit, without full screen, for previews. Reader mode is the default.
  let presenter = params.has('presenter') && params.get('presenter') !== 'off';
  const canFullscreen = !!(document.fullscreenEnabled && root.requestFullscreen);
  function applyMode() {
    root.dataset.mode = presenter ? 'presenter' : 'reader';
    document.querySelectorAll('[data-presenter-toggle]').forEach((b) => b.setAttribute('aria-label', presenter ? 'Stop presenter mode' : 'Start presenter mode'));
  }
  /** Switch presenter mode and redraw: the charts measure their type and their box when they are drawn. */
  function setPresenter(on) {
    if (presenter === on) return;
    presenter = on;
    // The switch ends any scrolling by hand (a tap on the button is a touch too), so the full screen's resize that
    // follows re-anchors the stop.
    byTouch = false;
    Story.tooltip.hide();
    applyMode();
    applyLayout(); // presenter mode always takes the caption layout, so the charts' boxes may change
    redrawAll();
    reanchor(shownStop); // the cards and the captions changed height
    showStatus(presenter ? 'Presenter mode' : 'Reader mode');
  }
  function togglePresenter() {
    setPresenter(!presenter);
    if (!canFullscreen) return;
    const p = presenter && !document.fullscreenElement ? root.requestFullscreen({ navigationUI: 'hide' })
      : !presenter && document.fullscreenElement ? document.exitFullscreen() : null;
    if (p && p.catch) p.catch(() => showStatus('Full screen is not available here'));
  }
  /** Leaving full screen another way (Esc) ends presenter mode too. */
  function onFullscreenChange() { if (!document.fullscreenElement) setPresenter(false); }
  /** The layout for the current screen and mode (see LAYOUT_QUERIES): presenter mode always takes the caption. */
  const currentLayout = () => (mqNarrow.matches ? 'phone' : presenter ? 'caption'
    : forcedLayout || (mqCaption.matches ? 'caption' : 'rail'));
  function applyLayout() { if (root.dataset.layout !== currentLayout()) root.dataset.layout = currentLayout(); }
  let statusEl = null, statusTimer = 0;
  function showStatus(text) {
    if (!statusEl) {
      statusEl = document.createElement('div');
      statusEl.className = 'status-toast';
      statusEl.setAttribute('role', 'status');
      document.body.appendChild(statusEl);
    }
    statusEl.textContent = text;
    statusEl.classList.add('is-on');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => statusEl.classList.remove('is-on'), 1600);
  }
  applyMotion();
  applyTheme();
  applyMode();
  applyLayout();
  Story.dur = (ms) => (Story.reduced ? 0 : ms);
  Story.isNarrow = () => mqNarrow.matches;
  Story.presenter = () => presenter;
  Story.layout = () => root.dataset.layout;
  /** How much larger the chart type is than the default scale: 1, or more in presenter mode. Scenes
   *  divide the width (and height) they compare with pixel thresholds by it, so a 780px chart in 1.3x type
   *  lays out as a 600px one does in the default type. */
  Story.typeScale = () => {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;font-size:var(--chart-font)';
    document.body.appendChild(probe);
    const f = parseFloat(getComputedStyle(probe).fontSize);
    probe.style.fontSize = 'var(--chart-font-base)';
    const b = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    return f > 0 && b > 0 ? Math.max(1, f / b) : 1;
  };

  /** Read a CSS custom property from :root (colors follow the active theme). */
  Story.css = (name) => getComputedStyle(root).getPropertyValue(name.startsWith('--') ? name : '--' + name).trim();
  const FORMAT_VAR = { Print: '--print', 'E-book': '--ebook', 'E-audiobook': '--eaudio', Digital: '--digital',
    print: '--print', ebook: '--ebook', eaudio: '--eaudio', digital: '--digital' };
  /** Color for a format name ('Print', 'E-book', 'E-audiobook', 'Digital') or any token name. */
  Story.color = (name) => Story.css(FORMAT_VAR[name] || name);

  /* ---------- Formatting helpers ---------- */
  const d3 = window.d3;
  Story.fmt = {
    int: d3.format(','),
    pct: (v, digits = 0) => d3.format(`.${digits}%`)(v),
    usd: (v, digits = 2) => '$' + d3.format(`,.${digits}f`)(v),
    usdM: (v, digits = 1) => '$' + d3.format(`.${digits}f`)(v / 1e6) + 'M',
    millions: (v, digits = 1) => d3.format(`.${digits}f`)(v / 1e6) + 'M',
    k: (v) => (v === 0 ? '0' : d3.format('.0f')(v / 1000) + 'K'),
    times: (v, digits = 1) => d3.format(`.${digits}f`)(v) + '×',
  };

  /* ---------- Tooltip (shared, pointer-only: every value is also in the card, the description and the table) ---------- */
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.setAttribute('aria-hidden', 'true');
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(tip));
  Story.tooltip = {
    /** at: a pointer event, a DOM element, or {x, y} in client coordinates. */
    show(at, html, opts = {}) {
      tip.innerHTML = html;
      tip.classList.add('is-on');
      if (opts.below && at.getBoundingClientRect) { // under an element, its right edge kept on screen (the flag)
        const r = at.getBoundingClientRect(), tw = tip.offsetWidth;
        tip.style.left = Math.max(8, Math.min(r.left, innerWidth - tw - 8)) + 'px';
        tip.style.top = Math.round(r.bottom + 8) + 'px';
        return;
      }
      let x, y;
      if (at && at.clientX !== undefined) { x = at.clientX; y = at.clientY; }
      else if (at && at.getBoundingClientRect) { const r = at.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top; }
      else { x = at.x; y = at.y; }
      const tw = tip.offsetWidth, th = tip.offsetHeight, pad = 14;
      let left = x + pad, top = y - th - pad;
      if (left + tw > innerWidth - 8) left = x - tw - pad;
      if (top < 8) top = y + pad;
      tip.style.left = Math.max(8, left) + 'px';
      tip.style.top = Math.max(8, top) + 'px';
    },
    hide() { if (tip.classList.contains('is-on')) tip.classList.remove('is-on'); },
    get isOn() { return tip.classList.contains('is-on'); },
  };
  // A tooltip opened by a tap stays up after the finger lifts; the next tap anywhere (or a scroll) closes it
  // first, and a mark's own pointerdown then opens its own.
  let tapTip = false;
  document.addEventListener('pointerdown', () => { if (tapTip) { tapTip = false; Story.tooltip.hide(); } }, true);

  /**
   * Hover tooltips for SVG marks (pointer-only; marks are not keyboard stops).
   * Shows on real pointer movement only, never on the synthetic enter/over events Chromium fires when a
   * mark slides under a resting cursor during a scroll; touch and pen show on pointerdown (a tap).
   * Handlers use the '.tip' namespace, so a scene can add its own pointer handlers to the same marks.
   */
  Story.bindTip = (selection, html) => {
    selection
      .on('pointermove.tip', (ev, d) => {
        if (ev.pointerType === 'touch' || navHeld) return;
        if (!(ev.movementX || ev.movementY)) return;
        Story.tooltip.show(ev, html(d));
      })
      .on('pointerdown.tip', (ev, d) => { Story.tooltip.show(ev, html(d)); tapTip = ev.pointerType !== 'mouse'; })
      .on('pointerleave.tip', (ev) => { if (ev.pointerType !== 'touch') Story.tooltip.hide(); });
    return selection;
  };

  /* ---------- Data table dialog ---------- */
  let dialog;
  let csvURL = null;
  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'table-dialog';
    dialog.setAttribute('aria-labelledby', 'table-dialog-title');
    dialog.innerHTML = '<button class="close" type="button" aria-label="Close">✕</button><h2 id="table-dialog-title"></h2>' +
      '<div class="table-wrap"></div><p class="dialog-foot"></p>';
    dialog.querySelector('.close').addEventListener('click', () => dialog.close());
    document.body.appendChild(dialog);
    return dialog;
  }

  // A shown value that is only a number in another dress: "$121,487", "67%", "+$0.49M", "7.3×".
  const PLAIN_NUMBER = /^[+\-−]?\s?\$?\d[\d,]*(\.\d+)?\s?(%|×|x|M|K)?$/;
  /** One CSV cell: what the table shows, except that a number shown only re-formatted is written raw
   *  (float noise trimmed), so spreadsheets get full precision without losing anything the table says. */
  function csvCell(c, r) {
    const v = r[c.key];
    const shown = c.format ? c.format(v, r) : v;
    let out;
    if (typeof v === 'number' && Number.isFinite(v) && (!c.format || PLAIN_NUMBER.test(String(shown).trim()))) {
      out = String(Number(v.toPrecision(12)));
    } else out = shown == null ? '' : String(shown);
    return /[",\n\r]/.test(out) ? '"' + out.replace(/"/g, '""') + '"' : out;
  }
  function tableCSV(spec, rows) {
    const head = spec.columns.map((c) => csvCell({ key: 'h' }, { h: c.label }));
    const lines = [head.join(',')].concat(rows.map((r) => spec.columns.map((c) => csvCell(c, r)).join(',')));
    return '﻿' + lines.join('\r\n') + '\r\n'; // BOM so spreadsheet apps read UTF-8
  }
  // File-name slug, cut at a word boundary so a title never ends mid-number ("26-june-2" for "26 June 2026").
  const slug = (s) => {
    let t = String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (t.length > 64) t = t.slice(0, 65).replace(/-[^-]*$/, '');
    return t;
  };

  /**
   * Attach a "Data" button to a scene's graphic that opens an accessible table of the chart's values.
   * spec = { title, caption, columns: [{key, label, format?}], rows: () => [...] | [...], csv?: a file in data/, note? }
   * The dialog's "Download CSV" link is built from the table's own columns and rows (numbers unformatted), so
   * it always matches the table; `csv`, when given, adds a second link, "Full dataset (CSV)".
   * On the one-column phone layout the button is shown inside each step card instead (.card-data-btn), so the
   * card layer can never cover it. A step that shows no data (`data-no-data`, see syncStepFlags) has no button.
   */
  Story.table = (ctx, spec) => {
    let btn = ctx.graphic.querySelector('.data-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'data-btn';
      btn.type = 'button';
      ctx.graphic.appendChild(btn);
    }
    const label = 'Show the data behind this chart: ' + spec.title;
    btn.textContent = 'Data';
    btn.setAttribute('aria-label', label);
    btn.onclick = () => {
      Story.tooltip.hide();
      const dlg = ensureDialog();
      dlg.querySelector('h2').textContent = spec.title;
      const rows = typeof spec.rows === 'function' ? spec.rows() : spec.rows;
      const t = document.createElement('table');
      t.className = 'data-table';
      if (spec.caption) t.createCaption().textContent = spec.caption;
      const thead = t.createTHead().insertRow();
      spec.columns.forEach((c) => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = c.label; thead.appendChild(th); });
      const tb = t.createTBody();
      rows.forEach((r) => {
        const tr = tb.insertRow();
        spec.columns.forEach((c, i) => {
          const cell = i === 0 ? document.createElement('th') : document.createElement('td');
          if (i === 0) cell.scope = 'row';
          const v = r[c.key];
          cell.textContent = c.format ? c.format(v, r) : v;
          tr.appendChild(cell);
        });
      });
      dlg.querySelector('.table-wrap').replaceChildren(t);
      const foot = dlg.querySelector('.dialog-foot');
      foot.innerHTML = spec.note ? spec.note + ' ' : '';
      if (csvURL) URL.revokeObjectURL(csvURL);
      csvURL = URL.createObjectURL(new Blob([tableCSV(spec, rows)], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = csvURL;
      a.download = `${ctx.id}-${slug(spec.title) || 'table'}.csv`;
      a.textContent = 'Download CSV';
      foot.appendChild(a);
      if (spec.csv) {
        foot.appendChild(document.createTextNode(' · '));
        const full = document.createElement('a');
        full.href = spec.csv;
        full.setAttribute('download', '');
        full.textContent = 'Full dataset (CSV)';
        foot.appendChild(full);
      }
      dlg.showModal();
    };
    // In-card copies for the phone layout; they open the same, current table.
    ctx.steps.forEach((s) => {
      const card = s.querySelector('.card');
      if (!card || s.hasAttribute('data-no-data')) return;
      let pb = card.querySelector(':scope > .card-data-btn');
      if (!pb) {
        pb = document.createElement('button');
        pb.type = 'button';
        pb.className = 'card-data-btn';
        pb.textContent = 'Data';
        pb.addEventListener('click', () => { const b = ctx.graphic.querySelector('.data-btn'); if (b) b.click(); });
        card.appendChild(pb);
      }
      pb.setAttribute('aria-label', label);
    });
    placeDataButtons(ctx);
  };

  /**
   * Phone layout: a step whose card, at rest (bottom at 96% of the screen), would cover the graphic's corner
   * button gets `.has-card-data` and shows the in-card copy; its scene then carries `data-btn-in-card` while
   * that step is active, and the corner button hides. Other steps keep the corner button.
   */
  function placeDataButtons(ctx) {
    const btn = ctx.graphic ? ctx.graphic.querySelector(':scope > .data-btn') : null;
    const narrow = Story.isNarrow() && !!btn;
    const btnBottom = narrow ? btn.offsetTop + btn.offsetHeight : 0;
    ctx.steps.forEach((s) => {
      s.classList.remove('has-card-data');
      const card = s.querySelector('.card');
      if (narrow && card && card.querySelector(':scope > .card-data-btn')) {
        s.classList.toggle('has-card-data', innerHeight * 0.96 - card.offsetHeight < btnBottom - 2);
      }
    });
    syncStepFlags(ctx);
    placeSourcesButton(ctx);
  }
  /** The active step's flags, copied to the scene for CSS: `data-btn-in-card` (above), and `data-no-data` for a
   *  step whose graphic shows no data (`data-no-data` on the step, such as the decision's question): no "Show the
   *  data" button. */
  function syncStepFlags(ctx) {
    const s = ctx.steps[ctx.step];
    ctx.el.toggleAttribute('data-btn-in-card', !!(s && s.classList.contains('has-card-data')));
    ctx.el.toggleAttribute('data-no-data', !!(s && s.hasAttribute('data-no-data')));
  }
  /** The Sources button sits left of "Data", 1.5 times the text size away, wherever the scene's CSS puts
   *  that. Both are text buttons of the same height, so they share a top
   *  edge; the edge is copied unrounded, so their text stays on one line at any zoom. */
  function placeSourcesButton(ctx) {
    const sb = ctx.frame && ctx.frame.btn;
    const db = ctx.graphic && ctx.graphic.querySelector(':scope > .data-btn');
    if (!sb || !db || !db.offsetParent) return;
    const g = ctx.graphic.getBoundingClientRect();
    const d = db.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(db).fontSize) * 1.5;
    sb.style.right = (g.right - d.left + gap) + 'px';
    sb.style.top = (d.top - g.top) + 'px';
  }

  /* ---------- The frame around each chart: label, caption, credit, and Sources ---------- */
  /** One step's text, read once from its card: the part label (added to the card), the presenter and reader headlines,
   *  the body, the credit, and the fine print. */
  function readStep(stepEl, sceneLabel) {
    const card = stepEl.querySelector('.card');
    const label = stepEl.dataset.label || sceneLabel || '';
    const illustrative = stepEl.hasAttribute('data-illustrative');
    const note = illustrative ? (stepEl.dataset.illustrative || FLAG_NOTE) : '';
    if ((label || illustrative) && !card.querySelector(':scope > .label')) {
      const p = document.createElement('p');
      p.className = 'label';
      p.textContent = label;
      // The illustrative flag rides on the label row, so screen readers hear it with the step.
      if (illustrative) p.append(label ? ' ' : '', flagEl('span', 'flag', note));
      card.prepend(p);
    }
    // Presenter mode marks a modeled step more quietly: a flask opening its credit ("Estimate by the author"). CSS shows
    // the badge in reader mode and the flask in presenter mode, never both.
    const creditEl = card.querySelector(':scope > .credit');
    if (illustrative && creditEl && !creditEl.querySelector('.credit-mark')) {
      creditEl.prepend(creditMark());
      bindFlagTip(creditEl.querySelector('.credit-mark'), () => note, false);
    }
    const h2 = card.querySelector(':scope > h2');
    const presenterEl = card.querySelector(':scope > .presenter');
    card.classList.toggle('has-presenter', !!presenterEl);
    const html = (n) => (n ? n.innerHTML : '');
    return {
      label,
      illustrative,
      note,
      head: html(h2),
      presenter: html(presenterEl || h2),
      body: Array.from(card.querySelectorAll(':scope > p:not(.label):not(.presenter):not(.source):not(.credit)'))
        .map((p) => `<p>${p.innerHTML}</p>`).join(''),
      credit: html(card.querySelector(':scope > .credit')),
      sources: Array.from(card.querySelectorAll(':scope > .source')).map((p) => p.innerHTML),
    };
  }
  /** The illustrative flag: one word, one color (--flag), and a flask icon, on the part label's row of every
   *  step whose numbers are modeled rather than measured (data-illustrative on the step). */
  const FLASK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M10 2v7.3L4.6 19.5A1.7 1.7 0 0 0 6.1 22h11.8a1.7 1.7 0 0 0 ' +
    '1.5-2.5L14 9.3V2M8.5 2h7M7 15.5h10"/></svg>';
  /** What the flag's tooltip says: one generic note for every step (a step may still give its own, data-illustrative="..."). */
  const FLAG_NOTE = 'Example only, may be inaccurate.';
  /** The flag; `note` is its tooltip (hover, or a tap) and, in the card, screen-reader text after the word. */
  function flagEl(tag, cls, note) {
    const n = document.createElement(tag);
    n.className = cls;
    n.innerHTML = FLASK + '<span>Illustrative</span>';
    if (note) { const sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = ': ' + note; n.appendChild(sr); }
    bindFlagTip(n, () => n.dataset.note || note);
    return n;
  }
  /** The presenter-mode mark, as a node: the flask, and for screen readers the word it stands for. */
  function creditMark() {
    const n = document.createElement('span');
    n.className = 'credit-mark';
    n.innerHTML = FLASK + '<span class="sr-only">Illustrative. </span>';
    return n;
  }
  /** The badge's and the mark's tooltip. `below` puts it under the badge; the mark, at the screen's foot, gets it above. */
  function bindFlagTip(n, noteOf, below = true) {
    // The badge and the mark say the same: the note alone (the mark's screen-reader text keeps the word).
    const html = () => `<div class="flag-tt">${noteOf()}</div><div class="flag-tt-foot">The assumptions are under Sources.</div>`;
    n.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse' && !navHeld) Story.tooltip.show(n, html(), { below }); });
    n.addEventListener('pointerdown', (ev) => { Story.tooltip.show(n, html(), { below }); tapTip = ev.pointerType !== 'mouse'; });
    n.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') Story.tooltip.hide(); });
  }
  /** Build a scene's frame in its graphic (kept across re-inits), and an in-card Sources button for the phone layout. */
  function buildFrame(ctx) {
    const g = ctx.graphic;
    const part = (tag, cls) => {
      const n = document.createElement(tag);
      n.className = cls;
      n.setAttribute('aria-hidden', 'true'); // a visual copy of the card, which screen readers read
      g.appendChild(n);
      return n;
    };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sources-btn';
    btn.textContent = 'Sources';
    btn.setAttribute('aria-label', 'Sources and notes for this step');
    btn.addEventListener('click', () => openSources(ctx, ctx.step));
    const flag = flagEl('p', 'frame-flag');
    flag.setAttribute('aria-hidden', 'true');
    flag.hidden = true;
    g.appendChild(flag);
    ctx.frame = { label: part('p', 'frame-label'), caption: part('div', 'frame-caption'), credit: part('div', 'frame-credit'), flag, btn, shown: -1 };
    g.appendChild(btn);
    ctx.steps.forEach((s, i) => {
      const f = ctx.frames[i];
      if (!f.credit && !f.sources.length) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'card-sources-btn';
      b.textContent = 'Sources';
      b.setAttribute('aria-label', 'Sources and notes for this step');
      b.addEventListener('click', () => openSources(ctx, i));
      s.querySelector('.card').appendChild(b);
    });
  }
  /** Fill the frame with the active step. Both headlines are written; CSS shows the one the mode needs. */
  function syncFrame(ctx) {
    const F = ctx.frame, f = ctx.frames && ctx.frames[ctx.step];
    if (!F || !f || F.shown === ctx.step) return;
    const first = F.shown < 0;
    F.shown = ctx.step;
    const fresh = [F.caption, F.credit];
    if (F.label.textContent !== f.label) { F.label.textContent = f.label; fresh.push(F.label); }
    if (F.flag.hidden === f.illustrative) { F.flag.hidden = !f.illustrative; if (f.illustrative) fresh.push(F.flag); }
    F.flag.dataset.note = f.note;
    F.caption.innerHTML = `<div class="cap-presenter"><h2>${f.presenter}</h2></div>` +
      `<div class="cap-reader"><h2>${f.head}</h2>${f.body}</div>`;
    F.credit.innerHTML = f.credit ? `<p>${f.credit}</p>` : '';
    const mark = F.credit.querySelector('.credit-mark');  // a copy of the card's, so its tooltip is bound again
    if (mark) bindFlagTip(mark, () => f.note, false);
    F.btn.hidden = !f.credit && !f.sources.length;
    // A new step's text fades in (CSS; none with motion off), as the chart animates on its own.
    if (!first) fresh.forEach((n) => { n.classList.remove('is-new'); void n.offsetWidth; n.classList.add('is-new'); });
  }

  /** The Sources dialog: a step's credit and fine print, with a way to the appendix. */
  let sourcesDialog = null;
  function openSources(ctx, i) {
    const f = ctx.frames[i];
    if (!f) return;
    if (!sourcesDialog) {
      sourcesDialog = document.createElement('dialog');
      sourcesDialog.className = 'sources-dialog';
      sourcesDialog.setAttribute('aria-labelledby', 'sources-dialog-title');
      sourcesDialog.innerHTML = '<button class="close" type="button" aria-label="Close">✕</button>' +
        '<h2 id="sources-dialog-title">Sources and notes</h2><div class="sources-body"></div>' +
        '<p class="dialog-foot">Every source is in <a href="#about">About the data</a>.</p>';
      sourcesDialog.querySelector('.close').addEventListener('click', () => sourcesDialog.close());
      sourcesDialog.querySelector('.dialog-foot a').addEventListener('click', (e) => {
        if (appendixIdx < 0) return;
        e.preventDefault();
        sourcesDialog.close();
        Story.go(appendixIdx);
      });
      document.body.appendChild(sourcesDialog);
    }
    sourcesDialog.querySelector('.sources-body').innerHTML =
      (f.credit ? `<p class="sources-credit">${f.credit}</p>` : '') + f.sources.map((s) => `<p>${s}</p>`).join('');
    Story.tooltip.hide();
    sourcesDialog.showModal();
  }

  /* ---------- Scene registry and contexts ---------- */
  Story.scene = (id, mod) => { modules.set(id, mod); };

  function makeContext(el) {
    const id = el.dataset.scene;
    const graphic = el.querySelector(':scope > .graphic');
    const viz = graphic ? graphic.querySelector('.viz') : null;
    let live = graphic ? graphic.querySelector('.viz-desc') : null;
    if (graphic && !live) {
      live = document.createElement('p');
      live.className = 'viz-desc sr-only';
      live.setAttribute('aria-live', 'polite');
      graphic.appendChild(live);
    }
    if (viz) viz.setAttribute('aria-hidden', 'true'); // the step text + description + data table carry the content
    const steps = Array.from(el.querySelectorAll(':scope > .steps > .step'));
    steps.forEach((s, i) => { s.dataset.index = i; });
    const frames = steps.map((s) => readStep(s, el.dataset.label));
    return {
      id, el, graphic, viz, steps, frames, frame: null, step: 0, state: {}, keep: {}, // `keep` survives re-inits (e.g., a slider value)
      data: window.STORY_DATA,
      get width() { return viz ? viz.clientWidth : 0; },
      get height() { return viz ? viz.clientHeight : 0; },
      get reduced() { return Story.reduced; },
      dur: (ms) => Story.dur(ms),
      color: Story.color,
      css: Story.css,
      fmt: Story.fmt,
      tooltip: Story.tooltip,
      // Write only real changes, so a theme switch or resize does not re-announce every scene.
      describe: (text) => { if (live && live.textContent !== text) live.textContent = text; },
      table: (spec) => Story.table(ctxFor(id), spec),
    };
  }
  const ctxFor = (id) => contexts.get(id);

  function safe(fn, label) {
    try { return fn(); } catch (err) { console.error(`[story] ${label}:`, err); }
  }

  function initScene(ctx) {
    const mod = modules.get(ctx.id);
    if (!mod || !ctx.viz) return;
    if (ctx.state.inited && mod.destroy) safe(() => mod.destroy(ctx), ctx.id + '.destroy');
    if (ctx.viz) ctx.viz.replaceChildren();
    // HTML controls/overlays a scene adds to its graphic are rebuilt by init(), so remove the old ones.
    ctx.graphic.querySelectorAll(':scope > .viz-controls, :scope > .viz-overlay').forEach((n) => n.remove());
    ctx.state = {};
    safe(() => mod.init(ctx), ctx.id + '.init');
    ctx.state.inited = true;
    ctx.state.lastWidth = ctx.width;
    ctx.state.lastHeight = ctx.height;
    ctx.el.dataset.step = ctx.step;
    safe(() => mod.render(ctx, ctx.step, -1), ctx.id + '.render');
    syncFrame(ctx);
    placeSourcesButton(ctx);
  }

  function activate(ctx, index) {
    if (index === ctx.step && ctx.state.inited) return;
    Story.tooltip.hide();
    const prev = ctx.step;
    ctx.step = index;
    ctx.steps.forEach((s, i) => s.classList.toggle('is-active', i === index));
    ctx.el.dataset.step = index;
    syncStepFlags(ctx);
    syncFrame(ctx);
    const mod = modules.get(ctx.id);
    if (mod && ctx.state.inited) safe(() => mod.render(ctx, index, prev), ctx.id + '.render');
    Story.emit('step', { scene: ctx.id, step: index });
  }

  /* ---------- Simple event bus ---------- */
  const listeners = {};
  Story.on = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  Story.emit = (type, detail) => { (listeners[type] || []).forEach((fn) => safe(() => fn(detail), 'listener ' + type)); };

  /* ---------- Stops (keyboard navigation) ---------- */
  let stops = [];
  let appendixIdx = -1;      // index of the appendix in stops (the last one), or -1
  let shownStop = -1;        // the stop the audience sees (midline owner, or the target of the last Story.go)
  let currentSection = null; // the section carrying data-current
  let navTarget = -1;        // held target of a Story.go while its scroll runs
  let navHeld = false;
  let holdStart = 0;
  let holdTimer = 0;

  /** Geometric stop nearest the viewport's midline (card centers for steps). */
  function nearestStop() {
    const mid = innerHeight / 2;
    let best = 0, bestD = Infinity;
    stops.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const anchor = el.classList.contains('step') ? cardCenter(el, r) : r.top + Math.min(r.height, innerHeight) / 2;
      // The appendix is taller than the viewport: it is the stop whenever it covers the midline.
      const d = i === appendixIdx && r.top <= mid && r.bottom >= mid ? 0 : Math.abs(anchor - mid);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }
  function currentStop() {
    return navHeld && navTarget >= 0 ? navTarget : nearestStop();
  }
  function cardCenter(stepEl, r) {
    const card = stepEl.querySelector('.card');
    if (!card) return r.top + r.height / 2;
    const c = card.getBoundingClientRect();
    return c.top + c.height / 2;
  }

  function hold(i, ms) {
    navTarget = i;
    navHeld = true;
    holdStart = now();
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => release(false), ms);
  }
  /** End a held navigation. fromUser: a wheel or touch took over, so re-read the stop from the page
   *  (also done when the scroll stopped short of its target, e.g., a scrollbar drag). */
  function release(fromUser) {
    if (!navHeld) return;
    navHeld = false;
    navTarget = -1;
    clearTimeout(holdTimer);
    if ((fromUser || Math.abs(scrollY - progY) > 4) && sizeHandled()) setShown(nearestStop());
  }

  function markCurrent(stopEl) {
    const sec = stopEl.closest('.scene, .statement') || stopEl;
    if (sec === currentSection) return;
    const prev = currentSection;
    if (prev) prev.removeAttribute('data-current');
    sec.setAttribute('data-current', '');
    currentSection = sec;
    parkOthers(sec);
    Story.emit('section', { el: sec, prev });
  }
  /* Every other scene waits in the state next to the current section: scenes above it at their last step,
     scenes below it at their first. After a jump (End, Home, chapter nav, motion off), a skipped scene then
     scrolls in showing the step the audience expects, never a stale one (e.g., cost 4.5's rust beside
     readers' ochre). Off-screen renders are cheap and invisible. */
  function parkOthers(sec) {
    contexts.forEach((ctx) => {
      if (ctx.el === sec || !ctx.steps.length) return;
      const above = !!(ctx.el.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_FOLLOWING);
      const want = above ? ctx.steps.length - 1 : 0;
      if (ctx.step !== want) activate(ctx, want);
    });
  }
  function setShown(i) {
    if (i < 0 || i >= stops.length) return;
    shownStop = i;
    markCurrent(stops[i]);
    // The slide number counts the stops from the title, which shows none; the appendix is a page, not a slide.
    const num = document.querySelector('.slide-number');
    if (num) num.textContent = i > 0 && i !== appendixIdx ? i + 1 : '';
    if (i > 0) root.classList.add('has-moved');
  }
  Story.current = () => ({ index: shownStop, el: stops[shownStop] || null, section: currentSection });

  function targetY(el) {
    const target = el.classList.contains('step') ? el.querySelector('.card') || el : el;
    const r = target.getBoundingClientRect();
    // On the phone layout the card sits at the bottom of its step; otherwise center the card.
    if (Story.isNarrow() && el.classList.contains('step')) return scrollY + r.bottom - innerHeight + innerHeight * 0.04;
    if (el.classList.contains('statement') || el.classList.contains('appendix')) return scrollY + el.getBoundingClientRect().top;
    return scrollY + r.top + r.height / 2 - innerHeight / 2;
  }

  let progY = -1; // the last scroll position the engine asked for (its own scroll events are not user scrolling)
  Story.go = (i, opts = {}) => {
    if (!stops.length) return;
    i = Math.max(0, Math.min(stops.length - 1, Math.round(Number(i) || 0)));
    const el = stops[i];
    const instant = !!opts.instant || Story.reduced;
    const y = Math.max(0, Math.min(targetY(el), root.scrollHeight - root.clientHeight));
    Story.tooltip.hide();
    setShown(i);
    hold(i, instant ? 120 : Math.min(2500, 900 + Math.abs(y - scrollY) / 20));
    progY = Math.round(y);
    window.scrollTo({ top: y, behavior: instant ? 'auto' : 'smooth' });
    if (!opts.keepFocus) {
      el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    }
    if (!opts.quiet) Story.emit('stop', { index: i, el });
  };
  Story.next = () => Story.go(Math.min(currentStop() + 1, stops.length - 1)); // at the last stop, re-settle on it
  Story.prev = () => Story.go(currentStop() - 1);

  /* ---------- Keyboard ---------- */
  const TEXT_INPUT = /^(text|search|email|url|tel|password|number|date|datetime-local|month|week|time)$/i;
  Story.isTyping = (t) => {
    if (!t || !t.tagName) return false;
    const tag = t.tagName.toLowerCase();
    return tag === 'textarea' || tag === 'select' || !!t.isContentEditable || (tag === 'input' && TEXT_INPUT.test(t.type || 'text'));
  };
  const isSlider = (t) => !!(t && t.tagName && ((t.tagName === 'INPUT' && t.type === 'range') || (t.getAttribute && t.getAttribute('role') === 'slider')));

  /** Can a key scroll something inside the open dialog (the table, or the dialog itself)? */
  function dialogCanScroll(dlg, t, k, shift) {
    const horiz = k === 'ArrowLeft' || k === 'ArrowRight';
    const back = k === 'ArrowUp' || k === 'ArrowLeft' || k === 'Home' || (k === ' ' && shift);
    for (let n = t && t.nodeType === 1 && dlg.contains(t) ? t : dlg; n; n = n.parentElement) {
      const max = horiz ? n.scrollWidth - n.clientWidth : n.scrollHeight - n.clientHeight;
      if (max > 1) {
        const ov = getComputedStyle(n)[horiz ? 'overflowX' : 'overflowY'];
        const pos = horiz ? n.scrollLeft : n.scrollTop;
        if ((ov === 'auto' || ov === 'scroll') && (back ? pos > 0 : pos < max - 1)) return true;
      }
      if (n === dlg) break;
    }
    return false;
  }
  /** Keys while a dialog is open: the clicker closes it instead of moving the story unseen behind it. */
  function onDialogKey(ev, dlg) {
    const k = ev.key;
    if (k === 'PageDown' || k === 'PageUp') { ev.preventDefault(); dlg.close(); return; }
    if (k === ' ' || k === 'Home' || k === 'End' || k.startsWith('Arrow')) {
      const t = ev.target;
      if (k === ' ' && t && (t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'SUMMARY')) return; // space activates
      if (!dialogCanScroll(dlg, t, k, ev.shiftKey)) ev.preventDefault();
    }
    // Escape, Tab, and Enter keep the dialog's own behavior; other hotkeys wait until it closes.
  }

  /** Keys inside the appendix: it is a page to read, so the keys scroll it natively instead of moving stops.
   *  Returns true when the key is handled (or left to the browser), false to fall through to the stop keys. */
  function onAppendixKey(ev, k, t) {
    const down = k === 'PageDown' || k === 'ArrowDown' || (k === ' ' && !ev.shiftKey) || k === 'j';
    const up = k === 'ArrowUp' || (k === ' ' && ev.shiftKey) || k === 'k';
    if (k === 'PageUp' || k === 'ArrowLeft') return false; // back to the close
    if (k === 'ArrowRight') { ev.preventDefault(); return true; } // nothing comes after the appendix
    if (!down && !up) return false;
    if (k === ' ' && t && (t.tagName === 'BUTTON' || t.tagName === 'SUMMARY')) return true; // space activates
    if (navHeld) { ev.preventDefault(); if (up) Story.prev(); return true; } // still scrolling in
    const top = targetY(stops[appendixIdx]);
    const line = 48; // about one arrow press of native scrolling
    if (up && scrollY <= top + 2) return false; // at its top: back to the close
    if (up && scrollY - line < top) { ev.preventDefault(); window.scrollTo({ top, behavior: Story.reduced ? 'auto' : 'smooth' }); return true; }
    if (k === 'j' || k === 'k') { window.scrollBy({ top: down ? line : -line, behavior: Story.reduced ? 'auto' : 'smooth' }); return true; }
    return true; // the browser scrolls (and stops by itself at the end of the page)
  }

  function onKey(ev) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const k = ev.key;
    const dlg = document.querySelector('dialog[open]');
    if (dlg) { onDialogKey(ev, dlg); return; }
    const t = ev.target;
    if (Story.isTyping(t)) return;
    const slider = isSlider(t);
    // A focused slider keeps its own arrows, Home, and End; Page keys, space, and letter hotkeys still work.
    if (slider && (k.startsWith('Arrow') || k === 'Home' || k === 'End')) return;
    if (appendixIdx >= 0 && currentStop() === appendixIdx && onAppendixKey(ev, k, t)) return;
    if (k === 'PageDown' || k === 'ArrowDown' || k === 'ArrowRight' || (k === ' ' && !ev.shiftKey) || k === 'j') {
      if (k === ' ' && t && (t.tagName === 'BUTTON' || t.tagName === 'SUMMARY')) return; // space activates buttons
      ev.preventDefault(); Story.next(); return;
    }
    if (k === 'PageUp' || k === 'ArrowUp' || k === 'ArrowLeft' || (k === ' ' && ev.shiftKey) || k === 'k') {
      ev.preventDefault(); Story.prev(); return;
    }
    if (k === 'Home') { ev.preventDefault(); Story.go(0); }
    else if (k === 'End') { ev.preventDefault(); Story.go(stops.length - 1); }
    else if (k === 't') { toggleTheme(); }
    else if (k === 'm') { motionOverride = Story.reduced ? 'on' : 'off'; applyMotion(); }
    else if (k === 'p') { togglePresenter(); }
    else if (k === '?' || k === 'h') { const h = document.getElementById('help'); if (h) { Story.tooltip.hide(); h.showModal(); } }
  }

  /* ---------- Pointer use leaves the keys with the story ---------- */
  /* A click or drag focuses its control, but shows no focus ring (:focus-visible is for the keyboard), so a slider
     left focused that way would take the next arrow key, and a button the next space or Enter, with nothing on
     screen to say so. A control that a pointer focused therefore gives focus back when the pointer lifts, and a
     dialog it opened gives it back on close. A control reached with Tab keeps its keys, even when it is then
     dragged, and so does a text field. Dialogs keep their own focus. */
  const CONTROL = 'button, input, summary, a[href], [role="slider"], [role="switch"]';
  let pointerCtl = null;
  function onPointerDown(ev) {
    const t = ev.target;
    let c = t && t.closest ? t.closest(CONTROL) : null;
    if (!c && t && t.closest) { const l = t.closest('label'); c = l && l.control; }
    // Focus moves after pointerdown, so a control that already has focus still has it from the keyboard.
    pointerCtl = c && c !== document.activeElement && !c.closest('dialog') && !Story.isTyping(c) ? c : null;
  }
  function onPointerUp() {
    const c = pointerCtl;
    pointerCtl = null;
    if (!c) return;
    setTimeout(() => { // after the release's own click and change events
      if (document.activeElement === c) { c.blur(); return; }
      const dlg = document.querySelector('dialog[open]'); // opened by this click; it restores focus before 'close'
      if (dlg) dlg.addEventListener('close', () => { if (document.activeElement === c) c.blur(); }, { once: true });
    }, 0);
  }

  /* ---------- User scrolling (wheel, touch, scrollbar) and the tooltip ---------- */
  let inputAt = -1e9;      // last wheel or touch input
  let userScrollAt = -1e9; // last scroll event that the engine did not cause
  let byTouch = false;     // the last wheel or touch input was a touch
  function onUserInput(ev) {
    inputAt = now();
    byTouch = ev.type !== 'wheel';
    if (ev.type !== 'touchmove') release(true);
  }
  function onScroll() {
    Story.tooltip.hide();
    if (!navHeld && Math.abs(scrollY - progY) > 2) userScrollAt = now();
  }
  function onScrollEnd() {
    if (navHeld && now() - holdStart > 60) release(false);
  }
  /** Scrolling by touch, which can resize the viewport (a phone's address bar). A resize after a wheel is the window's
   *  own (full screen, F11), and must keep the stop. */
  const userScrolling = () => byTouch && (now() - inputAt < 1200 || now() - userScrollAt < 400);

  /* ---------- Redraw on resize / theme change ---------- */
  /* A re-init rebuilds a graphic's controls, so a focused slider or switch would drop focus to <body> and the next
     arrow key would move the story instead. Remember the focused control by its position and give focus back. */
  const FOCUSABLE = 'button, input, select, [tabindex]:not([tabindex="-1"])';
  function rememberFocus() {
    const a = document.activeElement;
    const g = a && a.closest && a.closest('.graphic');
    if (!g) return null;
    return { g, i: Array.from(g.querySelectorAll(FOCUSABLE)).indexOf(a) };
  }
  function restoreFocus(f) {
    if (!f || f.i < 0) return;
    const n = f.g.querySelectorAll(FOCUSABLE)[f.i];
    if (n) n.focus({ preventScroll: true });
  }
  function redrawAll() {
    const f = rememberFocus();
    contexts.forEach((ctx) => { if (ctx.viz) initScene(ctx); });
    restoreFocus(f);
  }
  let resizeTimer;
  let anchor = -1;
  let lastVW = innerWidth, lastVH = innerHeight; // the viewport size onResize last handled
  /** Has onResize seen the viewport's current size? A browser may lay the page out at a new size, and run the
   *  observers on it, before it fires the resize event (Firefox does, entering and leaving full screen). The steps are
   *  sized in vh, so that layout puts another stop at the midline; until onResize re-anchors, the observers and
   *  release() ignore it, or the stop would move to the one the stale scroll position now shows. */
  const sizeHandled = () => innerWidth === lastVW && innerHeight === lastVH;
  function reanchor(i) {
    if (i >= 0) Story.go(i, { instant: true, keepFocus: true, quiet: true });
  }
  /** What the observers would have done at the current layout (for when they ignored it): the step, and the stop,
   *  whose box holds the midline. */
  function followMidline() {
    const mid = innerHeight / 2;
    const holds = (el) => { const r = el.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; };
    contexts.forEach((ctx) => ctx.steps.forEach((s, k) => { if (holds(s)) activate(ctx, k); }));
    const i = stops.findIndex(holds);
    if (i >= 0 && !navHeld) setShown(i);
  }
  function onResize() {
    Story.tooltip.hide();
    applyLayout(); // before the re-init below measures the scenes' boxes
    const widthChanged = Math.abs(innerWidth - lastVW) > 1;
    lastVW = innerWidth;
    lastVH = innerHeight;
    // Re-anchor at once, before the step observers see the new layout (steps are sized in vh/svh). Skip it for
    // a height-only resize while someone scrolls by touch (a phone's address bar showing or hiding), and follow the
    // page instead.
    if (widthChanged || !userScrolling()) {
      if (anchor < 0) anchor = shownStop;
      reanchor(anchor);
    } else followMidline();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const f = rememberFocus();
      contexts.forEach((ctx) => {
        if (!ctx.viz) return;
        const dw = Math.abs(ctx.width - (ctx.state.lastWidth || 0));
        const dh = Math.abs(ctx.height - (ctx.state.lastHeight || 0));
        if (dw > 4 || dh > 40) initScene(ctx);
        else placeDataButtons(ctx);
      });
      restoreFocus(f);
      reanchor(anchor); // card heights can change with the re-init
      anchor = -1;
    }, 160);
  }

  /* ---------- Chapter nav and progress ---------- */
  function buildChrome() {
    const nav = document.querySelector('.chapters ol');
    const chapters = Array.from(document.querySelectorAll('[data-chapter]'));
    chapters.forEach((sec) => {
      // Name each chapter region, so screen readers can move between chapters.
      if (!sec.hasAttribute('aria-labelledby') && !sec.hasAttribute('aria-label')) sec.setAttribute('aria-label', sec.dataset.chapter);
    });
    if (nav) {
      chapters.forEach((sec) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = '#' + sec.id;
        const label = document.createElement('span');
        label.className = 'label';
        label.textContent = sec.dataset.chapter;
        a.appendChild(label);
        a.setAttribute('aria-label', 'Go to: ' + sec.dataset.chapter);
        a.addEventListener('click', (e) => {
          e.preventDefault();
          const idx = stops.findIndex((s) => sec === s || sec.contains(s));
          if (idx >= 0) Story.go(idx);
        });
        li.appendChild(a);
        nav.appendChild(li);
      });
    }
    const bar = document.querySelector('.progress span');
    const links = nav ? Array.from(nav.querySelectorAll('a')) : [];
    let ticking = false;
    function update() {
      ticking = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      if (bar) bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
      const mid = innerHeight / 2;
      let current = 0;
      chapters.forEach((sec, i) => { if (sec.getBoundingClientRect().top <= mid) current = i; });
      links.forEach((a, i) => (i === current ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
    }
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  /* ---------- Boot ---------- */
  function boot() {
    stops = Array.from(document.querySelectorAll('.stop'));
    const appendix = document.querySelector('.appendix');
    if (appendix) { appendixIdx = stops.length; stops.push(appendix); }

    document.querySelectorAll('.scene[data-scene]').forEach((el) => {
      const ctx = makeContext(el);
      contexts.set(ctx.id, ctx);
      if (ctx.graphic) buildFrame(ctx);
    });

    // Activate the step whose box crosses the viewport's horizontal midline.
    const io = new IntersectionObserver((entries) => {
      if (!sizeHandled()) return; // a new size whose resize event has not come yet (see sizeHandled)
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const sceneEl = e.target.closest('.scene');
        const ctx = sceneEl && contexts.get(sceneEl.dataset.scene);
        if (ctx) activate(ctx, Number(e.target.dataset.index));
      });
    }, { rootMargin: '-50% 0px -49.9% 0px', threshold: 0 });
    contexts.forEach((ctx) => ctx.steps.forEach((s) => io.observe(s)));

    // Draw every scene once (at step 0) so graphics are ready before they scroll into view.
    contexts.forEach((ctx) => { ctx.steps.forEach((s, i) => s.classList.toggle('is-active', i === 0)); initScene(ctx); });

    // The shown stop (and the current section) follow the midline while nobody is navigating with keys.
    const stopIO = new IntersectionObserver((entries) => {
      if (navHeld || !sizeHandled()) return;
      entries.forEach((e) => { if (e.isIntersecting) setShown(stops.indexOf(e.target)); });
    }, { rootMargin: '-50% 0px -49.9% 0px', threshold: 0 });
    stops.forEach((s) => stopIO.observe(s));
    setShown(nearestStop());

    buildChrome();
    addEventListener('keydown', onKey);
    addEventListener('pointerdown', onPointerDown, true);
    ['pointerup', 'pointercancel'].forEach((t) => addEventListener(t, onPointerUp, true));
    addEventListener('resize', onResize);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('scrollend', onScrollEnd);
    ['wheel', 'touchstart', 'touchmove'].forEach((t) => addEventListener(t, onUserInput, { passive: true }));
    mqDark.addEventListener('change', () => { if (!themeOverride) { applyTheme(); redrawAll(); } });
    mqReduce.addEventListener('change', () => { if (!motionOverride) applyMotion(); });
    // A layout change always comes with a resize, which re-inits the scenes; these keep the attribute current too.
    [mqNarrow, mqCaption].forEach((mq) => mq.addEventListener('change', applyLayout));
    applyTheme(); // the buttons exist now: set their labels
    applyMode();
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.querySelectorAll('[data-presenter-toggle]').forEach((b) => b.addEventListener('click', () => { togglePresenter(); b.blur(); }));
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => { Story.tooltip.hide(); toggleTheme(); b.blur(); }));
    document.querySelectorAll('[data-go-appendix]').forEach((a) => a.addEventListener('click', (e) => {
      if (appendixIdx < 0) return;
      e.preventDefault(); a.blur(); Story.go(appendixIdx);
    }));
    document.querySelectorAll('[data-open-help]').forEach((b) => b.addEventListener('click', () => { Story.tooltip.hide(); document.getElementById('help').showModal(); }));
    document.querySelectorAll('dialog .close').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    // A click outside an open dialog closes it, as the dashboard's notes do. Such a click lands on the backdrop,
    // whose target is the dialog itself, so the point is checked against the dialog's box (its padding counts too).
    document.addEventListener('click', (e) => {
      const d = e.target;
      if (!(d instanceof HTMLDialogElement) || !d.open) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
    Story.ready = true;
    Story.emit('ready', {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => (document.fonts ? document.fonts.ready.then(boot) : boot()));
  else (document.fonts ? document.fonts.ready.then(boot) : boot());
})();
