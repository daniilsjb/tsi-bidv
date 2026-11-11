// Draws the charts in the reader's light or dark setting, and runs the two interactive panels.
// SPECS, DARK, SCENARIO, and MONTHLY are written into the page by the build script.

const root = document.documentElement;
const isDark = () => root.dataset.theme === "dark";

// In dark mode, every light color in a spec is swapped for its dark equivalent, in one pass.
function themed(spec) {
  if (!isDark()) return spec;
  return JSON.parse(JSON.stringify(spec).replace(/#[0-9a-f]{6}\b/gi, color => DARK[color.toLowerCase()] || color));
}

const views = {};
// The charts are set in the page's serif, so they wait for it: Vega measures labels as it draws them.
const faces = ['12px "Source Serif 4"', 'italic 12px "Source Serif 4"'].map(face => document.fonts.load(face));
const fontsReady = Promise.race([Promise.all(faces), new Promise(resolve => setTimeout(resolve, 3000))]).catch(() => {});

function drawCharts() {
  const options = { renderer: "svg", actions: false, tooltip: { theme: isDark() ? "dark" : "light" } };
  return fontsReady.then(() => Promise.all(Object.entries(SPECS).map(([id, spec]) =>
    vegaEmbed("#" + id, themed(spec), options).then(result => { views[id] = result.view; })
  )));
}

// Panel 1: two slider handles on one track, over the chart's time axis. Months count from January 2016.
const period = document.querySelector(".period");
const range = period.querySelector(".period-range");
const [startInput, endInput] = range.querySelectorAll("input");
const demandHeading = document.querySelector("#demand-heading");
const THUMB = 16;  // the handle's width in style.css

function monthName(month) {
  return new Date(2016, month, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

// The heading follows the slider, so its takeaway is true for whatever months are chosen.
function headingFor(start, end) {
  let total = 0;
  let digital = 0;
  for (const [print, ebook, eaudiobook] of MONTHLY.slice(start, end + 1)) {
    total += print + ebook + eaudiobook;
    digital += ebook + eaudiobook;
  }
  const share = Math.round((100 * digital) / total);
  return `From ${monthName(start)} to ${monthName(end)}, e-books and e-audiobooks were ${share}% of books borrowed`;
}

function updatePeriod(moved) {
  let start = Number(startInput.value);
  let end = Number(endInput.value);

  // The handles never cross: the one being dragged stops at the other.
  if (start > end) {
    if (moved === startInput) start = end;
    else end = start;
  }
  startInput.value = start;
  endInput.value = end;
  startInput.setAttribute("aria-valuetext", monthName(start));
  endInput.setAttribute("aria-valuetext", monthName(end));

  range.style.setProperty("--start", start / startInput.max);
  range.style.setProperty("--end", end / endInput.max);
  demandHeading.textContent = headingFor(start, end);

  for (const id of ["demand", "demand-shares"]) views[id]?.signal("start", start).signal("end", end).runAsync();
}

// Line the slider up with the plot, so each handle's center sits over its month on the time axis.
function alignPeriod() {
  const view = views.demand;
  const svg = document.querySelector("#demand svg").getBoundingClientRect();
  const host = period.parentElement;
  const left = svg.left + view.origin()[0] + view.padding().left - host.getBoundingClientRect().left + host.scrollLeft;
  period.style.marginLeft = `${left - THUMB / 2}px`;
  period.style.width = `${view.width() + THUMB}px`;
}

startInput.addEventListener("input", () => updatePeriod(startInput));
endInput.addEventListener("input", () => updatePeriod(endInput));

// Panel 3: the heading follows the slider, for whatever share of titles counts as the top.
const concentrationHeading = document.querySelector("#concentration-heading");

function updateConcentrationHeading() {
  const percent = views.concentration.signal("top");
  const [first, last] = CONCENTRATION[percent].map(share => Math.round(100 * share));
  concentrationHeading.textContent =
    `The top ${percent}% of e-audiobook titles took ${first}% of checkouts in October 2016 and ${last}% in October 2025`;
}

// Panel 4: the heading follows the sliders, so its takeaway is true for whatever they are set to.
// 2025 stays at its estimate; from 2026 each format is 2025 checkouts x (1 + growth)^years x cost per checkout.
const scenarioHeading = document.querySelector("#scenario-heading");

function updateScenarioHeading() {
  const view = views.scenario;
  const cost = { g_print: view.signal("c_print"), g_ebook: view.signal("c_digital"), g_audio: view.signal("c_digital") };
  let spend2033 = 0;
  let levyYears = 0;
  for (const [growth, checkouts] of Object.entries(SCENARIO.base)) {
    const yearly = k => (checkouts * cost[growth] * Math.pow(1 + view.signal(growth) / 100, k)) / 1e6;
    spend2033 += yearly(SCENARIO.last);
    for (let k = SCENARIO.first; k <= SCENARIO.last; k++) levyYears += yearly(k);
  }
  const extra = levyYears - (SCENARIO.last - SCENARIO.first + 1) * SCENARIO.spend_2025;
  const share = Math.round((100 * extra) / SCENARIO.levy);
  const verb = spend2033 >= SCENARIO.spend_2025 ? "reaches" : "falls to";
  const use = share > 0 ? `${share}%` : "none";
  const spending = `book spending ${verb} $${spend2033.toFixed(1)}M a year by 2033`;
  scenarioHeading.textContent = `At these settings, ${spending} and uses ${use} of the extra levy money`;
}

// Panel 4's sliders, as Vega signals.
const SCENARIO_SIGNALS = ["g_print", "g_ebook", "g_audio", "c_print", "c_digital"];

// Panel 4's key sits between its sliders and its chart, inside the chart's container, which each drawing empties.
const scenarioKey = document.querySelector("#scenario-key");

function placeKey() {
  const chart = document.querySelector("#scenario");
  chart.insertBefore(scenarioKey, chart.querySelector(".vega-bindings"));
}

// Once the charts are drawn: line up the slider, place the key, and connect the headings to the controls.
function connect() {
  placeKey();
  updatePeriod();
  alignPeriod();
  views.demand.addResizeListener(alignPeriod);
  for (const name of SCENARIO_SIGNALS) views.scenario.addSignalListener(name, updateScenarioHeading);
  updateScenarioHeading();
  views.concentration.addSignalListener("top", updateConcentrationHeading);
  updateConcentrationHeading();
}

// The theme switch: the charts are drawn again in the other colors, keeping the sliders' settings.
const themeSwitch = document.querySelector(".theme-switch");
const SLIDERS = { scenario: SCENARIO_SIGNALS, concentration: ["top"] };

function labelSwitch() {
  themeSwitch.setAttribute("aria-pressed", String(isDark()));
  themeSwitch.querySelector("span").textContent = isDark() ? "Light pages" : "Dark pages";
}

function setTheme(theme) {
  const settings = Object.entries(SLIDERS).flatMap(([id, names]) => names.map(name => [id, name, views[id].signal(name)]));
  root.dataset.theme = theme;
  labelSwitch();
  for (const view of Object.values(views)) view.finalize();
  drawCharts().then(() => {
    for (const [id, name, value] of settings) views[id].signal(name, value);
    Promise.all(Object.keys(SLIDERS).map(id => views[id].runAsync())).then(connect);
  });
}

themeSwitch.addEventListener("click", () => {
  const theme = isDark() ? "light" : "dark";
  localStorage.setItem("theme", theme);
  setTheme(theme);
});

// Until the reader picks one, the page follows the system setting, also when it changes.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", event => {
  if (!localStorage.getItem("theme")) setTheme(event.matches ? "dark" : "light");
});

labelSwitch();
updatePeriod();
drawCharts().then(connect);
