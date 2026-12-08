"""Step 11: build the dashboard, one HTML page with a panel for each question.

A context row gives the budget the dashboard informs. Each panel is headed by its takeaway, which stays true for any
setting of the panel's controls, and has a "Show the data" table. The demand panel has a period slider, and the
scenario panel recomputes spending from five sliders in the browser. Charts fit their container, and the page follows
the reader's light or dark system setting.

Writes dashboard/index.html.
"""

import html
import json
import re

import altair as alt
import pandas as pd

from spl import fonts
from spl.config import EXTERNAL_DIR, PROCESSED_DIR, PROJECT_ROOT
from spl.data import FORMATS, annual, monthly, published
from spl.plots import AXIS, DARK, DIGITAL, FORMAT_COLORS, INK, INK_MUTED, INK_SOFT, K_LABELS, SURFACE, format_scale

OUTPUT = PROJECT_ROOT / "dashboard" / "index.html"
FONTS_CSS = OUTPUT.parent / "fonts.css"
BASE_YEAR, END_YEAR, LEVY_FIRST = 2025, 2033, 2027
LEVY_YEARS = END_YEAR - LEVY_FIRST + 1
FIRST_MONTH, LAST_MONTH = "2016-01-01", "2026-08-01"
MONTHS = 127  # months from the first to the last, which the period slider spans
DEFAULT_PERIOD = (72, 119)  # 2022 to 2025, as months since January 2016
TOP_DEFAULT = 10  # panel 3 starts at the top 10% of titles, the measure in its table
SLIDERS = [  # name, label, minimum, maximum, step
    ("g_print", "Print growth, % a year", -10, 5, 0.1),
    ("g_ebook", "E-book growth, % a year", -5, 15, 0.1),
    ("g_audio", "E-audiobook growth, % a year", -5, 25, 0.1),
    ("c_print", "Print cost per checkout, $", 0.5, 2, 0.01),
    ("c_digital", "Digital cost per checkout, $", 0.5, 2, 0.01),
]
GROWTH = {"Print": "g_print", "E-book": "g_ebook", "E-audiobook": "g_audio"}
FIT = {"type": "fit-x", "contains": "padding"}  # charts take the width of their container; heights are set


def fitted(chart: alt.TopLevelMixin, height: int) -> alt.TopLevelMixin:
    return chart.properties(width="container", height=height, autosize=FIT)


def month_name(month: int) -> str:
    return (pd.Timestamp(FIRST_MONTH) + pd.DateOffset(months=month)).strftime("%b %Y")


def crosshair(wide: alt.Chart, x: alt.X, x_title: str, x_format: str, value_format: str) -> alt.Chart:
    """An invisible rule that shows every format's value for the point nearest the pointer."""
    hover = alt.selection_point(fields=[x.shorthand.split(":")[0]], nearest=True, on="pointerover", empty=False)
    tooltip = [alt.Tooltip(x.shorthand, title=x_title, format=x_format)]
    tooltip += [alt.Tooltip(f"{f}:Q", format=value_format) for f in FORMATS]
    opacity = alt.when(hover).then(alt.value(0.9)).otherwise(alt.value(0))

    return wide.mark_rule(color=INK_MUTED).encode(x=x, opacity=opacity, tooltip=tooltip).add_params(hover)


def event_lines(events: pd.DataFrame, x: alt.X) -> alt.LayerChart:
    # Dashed, so the events are not mistaken for the solid hover line.
    rules = alt.Chart(events).mark_rule(color=AXIS, strokeDash=[4, 3]).encode(x=x)
    labels = alt.Chart(events).mark_text(align="left", dx=4, baseline="top", fontSize=11, color=INK_SOFT)

    return rules + labels.encode(x=x, y=alt.value(2), text="label:N")


def period_params() -> tuple[alt.Parameter, alt.Parameter, str]:
    first, last = DEFAULT_PERIOD
    start, end = alt.param(name="start", value=first), alt.param(name="end", value=last)

    return start, end, "datum.month >= start && datum.month <= end"


def demand_data() -> pd.DataFrame:
    data = monthly()[["date", "format", "checkouts"]]
    data["month"] = (data["date"].dt.year - 2016) * 12 + data["date"].dt.month - 1

    return data


def demand_chart(data: pd.DataFrame) -> alt.LayerChart:
    start, end, _ = period_params()
    color = alt.Color("format:N", scale=format_scale(), legend=alt.Legend(symbolType="stroke"))

    domain = [pd.Timestamp(FIRST_MONTH).isoformat(), pd.Timestamp(LAST_MONTH).isoformat()]
    x = alt.X("date:T", title=None, scale=alt.Scale(domain=domain), axis=alt.Axis(grid=False, format="%b %Y"))
    y = alt.Y(
        "checkouts:Q",
        title="First checkouts per month",
        scale=alt.Scale(domain=[0, 400_000]),
        axis=alt.Axis(values=[0, 100_000, 200_000, 300_000, 400_000], labelExpr=K_LABELS),
    )
    lines = alt.Chart(data).mark_line(strokeWidth=2).encode(x=x, y=y, color=color)

    # The selected months, shaded from one slider handle to the other.
    shade = alt.Chart(pd.DataFrame({"row": [0]})).mark_rect(color=INK_MUTED, opacity=0.15, clip=True)
    shade = shade.transform_calculate(x0="datetime(2016, start, 1)", x1="datetime(2016, end, 1)")
    shade = shade.encode(x=alt.X("x0:T"), x2="x1:T")

    events = pd.DataFrame({"date": pd.to_datetime(["2020-03-01", "2024-05-01"]), "label": ["Closures", "Cyberattack"]})
    wide = data.pivot_table(index="date", columns="format", values="checkouts").reset_index()
    hover = crosshair(alt.Chart(wide), alt.X("date:T"), "Month", "%b %Y", ",")

    chart = alt.layer(shade, lines, event_lines(events, alt.X("date:T")), hover).add_params(start, end)

    return fitted(chart, 280)


def share_chart(data: pd.DataFrame) -> alt.LayerChart:
    """Each format's share of the selected months. Periods differ in length, so only shares compare across them."""
    start, end, selected = period_params()
    shares = alt.Chart(data).transform_filter(selected)
    shares = shares.transform_aggregate(checkouts="sum(checkouts)", groupby=["format"])
    shares = shares.transform_joinaggregate(total="sum(checkouts)")
    shares = shares.transform_calculate(share="datum.checkouts / datum.total")
    shares = shares.transform_calculate(label="datum.format + '  ' + format(datum.share, '.1%')")

    x = alt.X("share:Q", axis=None, scale=alt.Scale(domain=[0, 1]))
    y = alt.Y("format:N", sort=FORMATS, axis=None)
    bars = shares.mark_bar(size=12).encode(x=x, y=y, color=alt.Color("format:N", scale=format_scale(), legend=None))
    labels = shares.mark_text(align="left", baseline="bottom", dy=-9, fontSize=12, color=INK)
    labels = labels.encode(x=alt.value(0), y=y, text="label:N")

    chart = alt.layer(bars, labels).add_params(start, end)  # its title is the page's, as for every chart

    return fitted(chart, 46 * len(FORMATS))


def dot_chart(df: pd.DataFrame, x_title: str, x_format: str) -> alt.LayerChart:
    """One row per item, a dot at its value, and the value written beside it."""
    axis = alt.Axis(labelLimit=200, labelFontSize=12, labelColor=INK, domain=False, ticks=False)
    y = alt.Y("item:N", sort=list(df["item"]), title=None, axis=axis)
    x_axis = alt.Axis(format=x_format, labelOverlap=True, labelSeparation=8)  # drops labels that would touch
    x = alt.X("value:Q", title=x_title, scale=alt.Scale(domainMin=0), axis=x_axis)
    color = alt.Color("color:N", scale=None)

    stems = alt.Chart(df).transform_calculate(zero="0").mark_rule(color=AXIS).encode(y=y, x="zero:Q", x2="value:Q")
    dots = alt.Chart(df).mark_point(filled=True, size=110, opacity=1, stroke=SURFACE, strokeWidth=2)
    labels = alt.Chart(df).mark_text(align="left", dx=10, fontSize=12, color=INK)

    chart = alt.layer(stems, dots.encode(y=y, x=x, color=color), labels.encode(y=y, x=x, text="label:N"))

    return fitted(chart, 150)


def cost_charts(prices: pd.DataFrame, cost: pd.DataFrame) -> tuple[alt.LayerChart, alt.LayerChart]:
    per_copy = prices[["format", "price"]].rename(columns={"format": "item", "price": "value"})
    per_copy["color"] = per_copy["item"].map(FORMAT_COLORS)
    per_copy["label"] = per_copy["value"].map("${:.2f}".format)

    rows = {
        "Print, per first checkout": ("Print, first checkouts", FORMAT_COLORS["Print"]),
        "Print, per checkout including renewals": ("Print, with renewals", FORMAT_COLORS["Print"]),
        "Digital books, OverDrive spending": ("E-books and e-audiobooks", DIGITAL),
    }
    per_checkout = cost[(cost["year"] == 2023) & cost["measure"].isin(rows)]
    per_checkout = pd.DataFrame(
        {
            "item": per_checkout["measure"].map(lambda m: rows[m][0]),
            "value": per_checkout["cost_per_checkout"],
            "color": per_checkout["measure"].map(lambda m: rows[m][1]),
        }
    )
    per_checkout["label"] = per_checkout["value"].map("${:.2f}".format)

    copy_chart = dot_chart(per_copy, "Price", "$,.0f")
    checkout_chart = dot_chart(per_checkout, "Spending per checkout", "$,.2f")

    return copy_chart, checkout_chart


def concentration_chart(curves: pd.DataFrame) -> alt.LayerChart:
    """The share of checkouts to the top titles each October, for the share of titles the slider picks."""
    top = alt.param(name="top", value=TOP_DEFAULT, bind=alt.binding_range(min=1, max=50, step=1, name="Top titles, %"))
    # Only the slider's settings, whole percents from 1 to 50: 1,500 rows on the page instead of 6,000.
    points = curves.assign(percent=(curves["share_of_titles"] * 100).round(1))
    points = points[points["percent"].between(1, 50) & (points["percent"] % 1 == 0)]
    points = points[["year", "format", "percent", "share_of_checkouts"]]
    base = alt.Chart(points).transform_filter("datum.percent === top")

    # The axis follows the shares for the chosen top, from about 12% to 95%: on a fixed 0-100% axis the lines
    # would be flat at either end and their labels would overlap.
    x = alt.X("year:Q", title=None, scale=alt.Scale(zero=False), axis=alt.Axis(format="d", grid=False))
    y_axis = alt.Axis(format=".0%", tickCount=4)
    y = alt.Y(
        "share_of_checkouts:Q", title="Share of checkouts to the top titles", scale=alt.Scale(zero=False), axis=y_axis
    )
    color = alt.Color("format:N", scale=format_scale(), legend=None)

    # E-audiobooks changed most, so their line is stronger and the others step back.
    emphasis = alt.when(alt.datum.format == "E-audiobook")
    stroke = emphasis.then(alt.value(3)).otherwise(alt.value(1.5))
    opacity = emphasis.then(alt.value(1)).otherwise(alt.value(0.6))
    lines = base.mark_line().encode(x=x, y=y, color=color, strokeWidth=stroke, opacity=opacity)

    # Each line labeled at its end, so the chart reads without hovering.
    last = base.transform_filter(f"datum.year === {curves['year'].max()}")
    last = last.transform_calculate(label="datum.format + ' ' + format(datum.share_of_checkouts, '.0%')")
    dots = last.mark_point(filled=True, size=50, opacity=1).encode(x=x, y=y, color=color)
    ends = last.mark_text(align="left", dx=8, fontSize=12, color=INK).encode(x=x, y=y, text="label:N")

    closures = pd.DataFrame({"year": [2020], "label": ["Closures"]})
    wide = base.transform_pivot("format", value="share_of_checkouts", groupby=["year"])
    hover = crosshair(wide, x, "October", "d", ".1%")

    return fitted(alt.layer(event_lines(closures, x), lines, dots, ends, hover).add_params(top), 280)


def concentration_heading(curves: pd.DataFrame, percent: int) -> str:
    """The same sentence dashboard.js writes when the slider moves."""
    first, last = concentration_ends(curves)[percent]

    return (
        f"The top {percent}% of e-audiobook titles took {first:.0%} of checkouts in October 2016 "
        f"and {last:.0%} in October 2025"
    )


def concentration_ends(curves: pd.DataFrame) -> dict[int, list[float]]:
    """For each slider setting, the e-audiobook shares in the first and last October, for the heading."""
    ends = curves[(curves["format"] == "E-audiobook") & curves["year"].isin([2016, 2025])].copy()
    ends["percent"] = (ends["share_of_titles"] * 100).round(1)
    ends = ends[ends["percent"].between(1, 50) & (ends["percent"] % 1 == 0)]
    table = ends.pivot_table(index="percent", columns="year", values="share_of_checkouts")

    return {int(percent): [row[2016], row[2025]] for percent, row in table.iterrows()}


def scenario_defaults(inputs: pd.DataFrame) -> dict[str, float]:
    central = inputs[inputs["scenario"] == "Central"].set_index("format")
    defaults = {name: round(central.at[f, "growth_rate"] * 100, 1) for f, name in GROWTH.items()}
    defaults["c_print"] = central.at["Print", "cost_per_checkout"]
    defaults["c_digital"] = central.at["E-book", "cost_per_checkout"]

    return defaults


def scenario_chart(inputs: pd.DataFrame, projection: pd.DataFrame, levy_extra: float) -> alt.LayerChart:
    defaults = scenario_defaults(inputs)
    sliders = [
        alt.param(name=name, value=defaults[name], bind=alt.binding_range(min=low, max=high, step=step, name=label))
        for name, label, low, high, step in SLIDERS
    ]

    central = inputs[inputs["scenario"] == "Central"].set_index("format")
    years = range(BASE_YEAR, END_YEAR + 1)
    rows = pd.DataFrame([(year, f, central.at[f, "checkouts_2025"]) for year in years for f in FORMATS])
    rows.columns = ["year", "format", "base"]
    growth = "datum.format === 'Print' ? g_print : datum.format === 'E-book' ? g_ebook : g_audio"
    rows["base_cost"] = rows["format"].map(central["cost_per_checkout"])
    cost = f"datum.year === {BASE_YEAR} ? datum.base_cost : datum.format === 'Print' ? c_print : c_digital"
    factor = f"pow(1 + datum.growth / 100, datum.year - {BASE_YEAR})"
    spend = alt.Chart(rows).transform_calculate(growth=growth, cost=cost)
    spend = spend.transform_calculate(spend=f"datum.base * {factor} * datum.cost / 1e6")
    spend = spend.transform_calculate(rank=f"indexof({FORMATS}, datum.format)")

    # A fixed axis, so settings compare; a total above it is clipped, and the note says so.
    x = alt.X(
        "year:O", title=None, scale=alt.Scale(paddingInner=0.55), axis=alt.Axis(labelAngle=0, labelOverlap="parity")
    )
    y = alt.Y("spend:Q", title="Spending on books, $M a year", scale=alt.Scale(domain=[0, 20]), stack="zero")
    y = y.axis(labelExpr="'$' + datum.value + 'M'")
    tooltip = [
        alt.Tooltip("year:O", title="Year"),
        alt.Tooltip("format:N", title="Format"),
        alt.Tooltip("spend:Q", title="Spending, $M", format="$.2f"),
    ]
    color = alt.Color("format:N", scale=format_scale(), legend=None)
    stacks = spend.mark_bar(stroke=SURFACE, strokeWidth=1, clip=True)
    stacks = stacks.encode(x=x, y=y, color=color, order="rank:Q", tooltip=tooltip)

    # The central scenario, as a tick on each year, so a change in the sliders reads as a difference from it.
    totals = projection[projection["scenario"] == "Central"].groupby("year", as_index=False)["spend"].sum()
    totals["spend"] = totals["spend"] / 1e6
    ticks = alt.Chart(totals).mark_tick(color=INK, thickness=2).encode(x=x, y=alt.Y("spend:Q"))

    # The money available from 2027: the 2025 level plus the extra levy money spread over the years.
    spend_2025 = (central["checkouts_2025"] * central["cost_per_checkout"]).sum()
    money = (spend_2025 + levy_extra / LEVY_YEARS) / 1e6
    level = pd.DataFrame({"year": range(LEVY_FIRST, END_YEAR + 1), "available": money})
    available = alt.Chart(level).mark_line(color=INK, strokeDash=[6, 4], strokeWidth=1.5)
    available = available.encode(x=x, y="available:Q")

    # Named on the chart where the line starts; the line is fixed, so its label never moves.
    start = alt.Chart(level[level["year"] == LEVY_FIRST])
    label = {"align": "left", "baseline": "bottom", "dy": -6, "fontSize": 13}
    position = {"x": x, "y": alt.Y("available:Q"), "text": alt.value("Money available")}
    # A halo in the page's color under the label, so it stays readable where tall bars pass behind it.
    halo = start.mark_text(**label, stroke=SURFACE, strokeWidth=4, strokeJoin="round").encode(**position)
    available_label = halo + start.mark_text(**label, color=INK_SOFT).encode(**position)

    # The other labels are in the page's key, between the sliders and the chart, as they would collide with the bars.
    chart = alt.layer(stacks, ticks, available, available_label).add_params(*sliders)

    return fitted(chart, 320)


def scenario_constants(inputs: pd.DataFrame, levy_extra: float) -> dict:
    """What dashboard.js needs to rewrite panel 4's heading: 2025 checkouts and spending, the years, and the levy."""
    central = inputs[inputs["scenario"] == "Central"].set_index("format")
    base = {GROWTH[f]: float(central.at[f, "checkouts_2025"]) for f in FORMATS}
    spend_2025 = (central["checkouts_2025"] * central["cost_per_checkout"]).sum() / 1e6
    years = {"first": LEVY_FIRST - BASE_YEAR, "last": END_YEAR - BASE_YEAR}

    return {"base": base, "spend_2025": spend_2025, "levy": levy_extra / 1e6, **years}


def data_table(df: pd.DataFrame, caption: str) -> str:
    """An HTML table with the index as its first column, and "n/a" where there is no figure."""
    df = df.rename_axis(index=str(df.index.name).capitalize(), columns=None).reset_index()
    table = df.to_html(index=False, border=0, na_rep="n/a")

    return re.sub(r"<table[^>]*>", f"<table><caption>{html.escape(caption)}</caption>", table, count=1)


INFO_ICON = (
    "<svg viewBox='0 0 18 18' aria-hidden='true'><circle class='ring' cx='9' cy='9' r='8.1'/>"
    "<circle class='glyph' cx='10.1' cy='5.2' r='1.15'/><path class='stem' d='M9.7 7.9 8.5 13.1'/></svg>"
)
MOON_ICON = (
    "<svg viewBox='0 0 16 16' aria-hidden='true'>"
    "<path fill='currentColor' d='M6.2 1.2a6.8 6.8 0 1 0 8.6 8.6A5.6 5.6 0 0 1 6.2 1.2z'/></svg>"
)


class Caveats:
    """Small info buttons beside the figures they qualify, each opening a dialog with the definitions and caveats."""

    def __init__(self) -> None:
        self.dialogs: list[str] = []

    def button(self, name: str, title: str, entries: list[tuple[str, str]]) -> str:
        dialog_id = f"about-{name}"
        target = f"popovertarget='{dialog_id}'"
        items = "".join(f"<dt>{html.escape(term)}</dt><dd>{html.escape(text)}</dd>" for term, text in entries)
        close = f"<button class='close' {target} popovertargetaction='hide' aria-label='Close'>×</button>"

        # The dialog opens beside its button where the browser can anchor it, and in the middle of the screen if not.
        anchor = f"--{dialog_id}"
        self.dialogs.append(
            f"<div id='{dialog_id}' class='about' popover role='dialog' aria-label='About: {html.escape(title)}' "
            f"style='position-anchor: {anchor}'>{close}<dl>{items}</dl></div>"
        )

        label = f"aria-label='About: {html.escape(title)}'"

        return f" <button class='info' {target} style='anchor-name: {anchor}' {label}>{INFO_ICON}</button>"


CHECKOUTS = (
    "Books borrowed",
    "This page counts first checkouts, from the City of Seattle’s Checkouts by Title data. Renewals are left out, "
    "so the library’s own print totals, which include them, are about 60% higher.",
)
SPENDING = (
    "Estimated spending",
    "The estimate multiplies each format’s 2025 checkouts by its cost per checkout in 2023, the latest year with "
    "spending figures for both print and digital. The library’s actual spending may differ.",
)
DISRUPTIONS = (
    "Disruptions",
    "The pandemic closures of 2020-2021 and the 2024 cyberattack, both marked on the chart, cut print checkouts "
    "sharply. If the months you choose include them, print’s share will look lower.",
)
LICENSES = (
    "Licenses",
    "The library can lend each digital copy to one reader at a time, and the license expires after 24 months. A "
    "print copy is the library’s to keep.",
)
COST_PER_CHECKOUT = (
    "Cost per checkout",
    "Each figure is a year’s spending on materials divided by that year’s checkouts. Print spending comes from the "
    "Public Libraries Survey, and digital spending from the library’s levy reports. The reports give one figure "
    "for e-books and e-audiobooks together, so they share a cost.",
)
PRINT_TWICE = (
    "Two print figures",
    "One divides print spending by first checkouts, which is how this page counts borrowing. The other includes "
    "renewals, as the library’s own totals do, and is only available for 2023.",
)


def curly(text: str) -> str:
    """Typographic apostrophes for text written elsewhere, such as the sources' titles."""
    return text.replace("'", "’")


def whole_words(text: str) -> str:
    """Keeps hyphenated format names on one line, so a line never ends in "e-"."""
    return re.sub(r"\be-\w+", lambda m: f"<span class='nowrap'>{m.group(0)}</span>", text)


def scenario_key() -> str:
    swatches = "".join(f"<span><i class='swatch {css_name(f)}'></i>{f}</span>" for f in FORMATS)
    lines = "<span><i class='tick'></i>Central scenario</span>"

    return f"<div class='chart-key' id='scenario-key'>{swatches}{lines}</div>"


def css_name(name: str) -> str:
    return name.lower().replace("-", "")


def format_colors() -> str:
    """The formats' chart colors as page variables, in both themes, so the page's keys match the charts."""
    light = " ".join(f"--{css_name(f)}: {color};" for f, color in FORMAT_COLORS.items())
    dark = " ".join(f"--{css_name(f)}: {DARK[color]};" for f, color in FORMAT_COLORS.items())

    return f":root {{ {light} }} :root[data-theme='dark'] {{ {dark} }}"


def chart_title(title: str, info: str) -> str:
    return f"<p class='chart-title'>{html.escape(title)}{info}</p>"


def context_row(levy_collections: float, spend_2025: float, checkouts_2025: pd.Series, caveats: Caveats) -> str:
    total = checkouts_2025.sum()
    digital_share = (checkouts_2025["E-book"] + checkouts_2025["E-audiobook"]) / total
    spending = caveats.button("spending-2025", "Estimated book spending, 2025", [SPENDING])
    borrowed = caveats.button("borrowed-2025", "Books borrowed, 2025", [CHECKOUTS])
    facts = [
        ("Levy money for collections", "2027-2033", "", f"${levy_collections / 1e6:.1f}M"),
        ("Estimated book spending", "2025", spending, f"${spend_2025 / 1e6:.1f}M"),
        ("Books borrowed", "2025", borrowed, f"{total / 1e6:.1f}M"),
        ("Books borrowed digitally", "2025", "", f"{digital_share:.0%}"),
    ]
    item = "<div><dt>{0}<span class='when'>({1})</span>{3}</dt><dd>{2}</dd></div>"  # a <dl> allows only <dt> and <dd>
    items = "".join(item.format(html.escape(name), when, html.escape(value), info) for name, when, info, value in facts)

    return f"<dl class='context'>{items}</dl>"


ASTERISM = "<div class='asterism' aria-hidden='true'>⁂</div>"
# The sources this page lists; data/external/sources.csv also holds the story's.
SOURCES = [
    "spl_summary_2023",
    "spl_levy_report_2020",
    "spl_levy_report_2024",
    "spl_blog_holds_2024",
    "spl_blog_audio_2026",
    "spl_blog_ils_2026",
    "spl_levy_factsheet_2026",
    "seattle_council_levy_2026",
    "socrata_checkouts_metadata",
    "socrata_physical_log_metadata",
    "imls_pls",
]
# The chart libraries, kept in dashboard/vendor/ so the page works offline. Vega-Lite matches the spec Altair writes.
VENDOR = ["vega.v6.4.0.min.js", f"vega-lite.v{alt.VEGALITE_VERSION}.min.js", "vega-embed.v7.4.1.min.js"]
# Set before the stylesheet, so the page is painted in the reader's theme from the start.
THEME = (
    'document.documentElement.dataset.theme = localStorage.getItem("theme") || '
    '(matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");'
)


def page(lede: str, panels: list[dict], context: str, caveats: Caveats, sources: pd.DataFrame, constants: dict) -> str:
    scripts = "".join(f'<script src="vendor/{name}"></script>' for name in VENDOR)

    specs = {}
    for p in panels:
        for chart_id, chart in p["charts"].items():
            specs[chart_id] = chart.to_dict()
    specs_json = json.dumps(specs).replace("</", "<\\/")

    sections = []
    for p in panels:
        titles = p.get("titles", {})
        charts = "".join(
            f"<div>{titles.get(chart_id, '')}<div id='{chart_id}'></div></div>" for chart_id in p["charts"]
        )
        heading = f"<span id='{p['id']}-heading'>{html.escape(p['heading'])}</span>{p.get('heading_info', '')}"
        number, question = p["question"].split(". ", 1)
        numeral = f"<span class='num'>{number}<span class='dot'>.</span></span>"
        sections.append(
            f"<section class='chapter'><h2>{numeral} <span class='q'>{html.escape(question)}</span></h2>"
            f"<h3>{heading}</h3>{p.get('before', '')}"
            f"<div class='chart {p.get('layout', '')}'>{p.get('controls', '')}{charts}</div>"
            f"<details><summary>Show the data</summary>{p['table']}</details></section>"
        )

    links = [
        f"<li><a href='{html.escape(s.url)}'>{html.escape(curly(s.title))}</a>, {html.escape(s.publisher)}</li>"
        for s in sources.itertuples()
    ]

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Print and Digital Borrowing at The Seattle Public Library</title>
<link rel="stylesheet" href="fonts.css">
<script>{THEME}</script>
<link rel="stylesheet" href="style.css">
<style>{format_colors()}</style>
{scripts}
</head>
<body>
<main>
<header class="masthead">
<div class="running-head"><p>UFCEB1-12-M Business Intelligence and Data Visualisation · 2026/27</p>
<button class="theme-switch" type="button" aria-pressed="false">{MOON_ICON}<span>Dark pages</span></button></div>
<h1>Print and Digital Borrowing <span class="h1-tail">at The Seattle Public Library</span></h1>
<p class="lede">{whole_words(html.escape(lede))}</p>
<div class="byline"><p class="author">Daniils Buts</p>
<p class="email"><a href="mailto:st78242@students.tsi.lv">st78242@students.tsi.lv</a></p>
<p class="disclaimer">This is university coursework and is not affiliated with The Seattle Public Library.</p></div>
</header>
{context}
{ASTERISM.join(sections)}
{ASTERISM}
<footer class="colophon">
<h2>Sources</h2>
<ul>{"".join(links)}</ul>
</footer>
</main>
{"".join(caveats.dialogs)}
<script>
const SPECS = {specs_json};
const DARK = {json.dumps(DARK)};  // light color -> dark color
const SCENARIO = {json.dumps(constants["scenario"])};
const MONTHLY = {json.dumps(constants["monthly"])};  // first checkouts per month: print, e-book, e-audiobook
const CONCENTRATION = {json.dumps(constants["concentration"])};  // top % -> e-audiobook shares, Oct 2016 and 2025
</script>
<script src="dashboard.js"></script>
</body>
</html>
"""


def period_control() -> str:
    """A two-handle slider over the chart's time axis; dashboard.js aligns it with the chart and connects them."""
    first, last = DEFAULT_PERIOD
    inputs = (
        f"<input type='range' min='0' max='{MONTHS}' value='{first}' aria-label='First month'>"
        f"<input type='range' min='0' max='{MONTHS}' value='{last}' aria-label='Last month'>"
    )

    return f"<div class='period'><div class='period-range'>{inputs}</div></div>"


def scenario_heading(scenario: pd.Series) -> str:
    """The same sentence dashboard.js writes when the sliders move."""
    spend_2033 = scenario["spend_2033"] / 1e6
    share = round(scenario["share_of_levy_extra"] * 100)
    verb = "reaches" if scenario["spend_2033"] >= scenario["spend_2025"] else "falls to"
    use = f"{share}%" if share > 0 else "none"
    spending = f"book spending {verb} ${spend_2033:.1f}M a year by 2033"

    return f"At these settings, {spending} and uses {use} of the extra levy money"


def demand_heading(data: pd.DataFrame, first: int, last: int) -> str:
    """The same sentence dashboard.js writes when the slider moves."""
    months = data[data["month"].between(first, last)].groupby("format")["checkouts"].sum()
    digital = (months["E-book"] + months["E-audiobook"]) / months.sum()

    return (
        f"From {month_name(first)} to {month_name(last)}, e-books and e-audiobooks were {digital:.0%} of books borrowed"
    )


def main() -> None:
    cost = pd.read_csv(PROCESSED_DIR / "q2_cost_per_checkout.csv")
    prices = pd.read_csv(PROCESSED_DIR / "q2_prices.csv")
    concentration = pd.read_csv(PROCESSED_DIR / "q3_concentration.csv")
    curves = pd.read_csv(PROCESSED_DIR / "q3_curves.csv")
    inputs = pd.read_csv(PROCESSED_DIR / "q4_inputs.csv")
    summary = pd.read_csv(PROCESSED_DIR / "q4_summary.csv").set_index("scenario")
    projection = pd.read_csv(PROCESSED_DIR / "q4_projection.csv")
    sources = pd.read_csv(EXTERNAL_DIR / "sources.csv", dtype=str)
    sources = sources[sources["source_id"].isin(SOURCES)]
    pub = published()

    data = demand_data()
    ann = annual()
    cost_2023 = cost[cost["year"] == 2023].set_index("measure")["cost_per_checkout"]
    multiple = prices.set_index("format")["multiple_of_print"]
    levy_extra = summary["levy_extra"].iloc[0]
    levy_collections = pub["2027-2033", "levy_collections"]
    old_levy = pub["2024", "levy_collections_funding"]
    spend_2033 = (summary["spend_2033"] / 1e6).map("${:.1f}M".format)
    print_low = cost_2023["Print, per checkout including renewals"]
    print_high = cost_2023["Print, per first checkout"]

    yearly = ann.T.map("{:,.0f}".format)
    per_checkout = cost.pivot_table(index="measure", columns="year", values="cost_per_checkout")
    per_checkout = per_checkout.map("${:.2f}".format, na_action="ignore")
    shares = concentration.pivot_table(index="year", columns="format", values="top10_share")[FORMATS]
    shares = shares.T.map("{:.1%}".format)
    scenarios = projection.groupby(["year", "scenario"])["spend"].sum().div(1e6).unstack()[["Low", "Central", "High"]]
    copy_chart, checkout_chart = cost_charts(prices, cost)

    lede = (
        f"In 2026, Seattle voters renewed the library levy, a property tax that funds The Seattle Public Library. It "
        f"includes ${levy_collections / 1e6:.1f}M for the library’s collections from 2027 to 2033. This dashboard "
        f"compares how much people borrow print books, e-books, and e-audiobooks, and how much the library spends on "
        f"each, to help decide how to divide that money."
    )

    caveats = Caveats()
    context = context_row(levy_collections, summary.at["Central", "spend_2025"], ann.loc[BASE_YEAR], caveats)
    low, high = pub["2026", "ebook_price_multiple_low"], pub["2026", "ebook_price_multiple_high"]
    price_note = (
        "Price per copy",
        f"Prices for one title, published by the library in June 2026. The library says an e-book usually costs "
        f"{low:.0f} to {high:.0f} times as much as the print book. For this title, it costs "
        f"{multiple['E-book']:.1f} times as much.",
    )
    copy_info = caveats.button("cost-copy", "Price per copy", [price_note, LICENSES])
    checkout_info = caveats.button("cost-checkout", "Cost per checkout", [COST_PER_CHECKOUT, PRINT_TWICE])
    spend_2025 = summary.at["Central", "spend_2025"] / 1e6
    old_total = LEVY_YEARS * old_levy / 1e6
    yearly_extra = levy_extra / LEVY_YEARS / 1e6
    levy_note = (
        "Levy money",
        f"The new levy has ${levy_collections / 1e6:.1f}M for the library’s collections over 2027-2033. In 2024, "
        f"the old levy paid ${old_levy / 1e6:.1f}M toward collections, so seven years at that rate would come to "
        f"${old_total:.1f}M. The difference, ${levy_extra / 1e6:.1f}M, is extra money for collections, if the "
        f"library’s other funding stays the same. Spread evenly, that is ${yearly_extra:.1f}M a year. The dashed "
        f"line adds it to the estimated 2025 spending of ${spend_2025:.1f}M, for ${spend_2025 + yearly_extra:.1f}M "
        f"a year.",
    )
    scenarios_note = (
        "Scenarios",
        f"These are illustrations rather than forecasts. In each scenario, every format’s checkouts grow at a "
        f"constant yearly rate from 2025. The central scenario uses the growth from 2023 to 2025, and the high one "
        f"the growth from January-August 2025 to January-August 2026. The low scenario keeps central’s print growth "
        f"and halves its growth for e-books and e-audiobooks. By 2033, spending reaches {spend_2033['Low']} a year in "
        f"the low scenario, {spend_2033['Central']} in the central one, and {spend_2033['High']} in the high one.",
    )
    chart_note = (
        "Chart",
        "The ticks mark the central scenario. The scale stops at $20M a year, so higher totals are cut off.",
    )

    panels = [
        {
            "id": "demand",
            "question": "1. How has demand shifted across formats?",
            "heading": demand_heading(data, *DEFAULT_PERIOD),
            "charts": {"demand": demand_chart(data), "demand-shares": share_chart(data)},
            "titles": {"demand-shares": chart_title("Share of books borrowed in these months", "")},
            "controls": period_control(),
            "heading_info": caveats.button("demand", "Books borrowed", [CHECKOUTS, DISRUPTIONS]),
            "table": data_table(yearly, "First checkouts per year"),
        },
        {
            "id": "cost",
            "question": "2. What does each format cost per checkout?",
            "heading": (
                f"A digital copy costs {multiple['E-book']:.1f} to {multiple['E-audiobook']:.1f} times a print copy, "
                f"but in 2023 a digital checkout cost ${cost_2023['Digital books, OverDrive spending']:.2f}, against "
                f"${print_low:.2f} to ${print_high:.2f} for print"
            ),
            "charts": {"cost-copy": copy_chart, "cost-checkout": checkout_chart},
            "layout": "pair",
            "titles": {
                "cost-copy": chart_title("Price per copy, one title (June 2026)", copy_info),
                "cost-checkout": chart_title("Cost per checkout (2023)", checkout_info),
            },
            "table": data_table(per_checkout, "Spending per checkout, in dollars"),
        },
        {
            "id": "concentration",
            "question": "3. How concentrated is digital demand?",
            "heading": concentration_heading(curves, TOP_DEFAULT),
            "charts": {"concentration": concentration_chart(curves)},
            "heading_info": caveats.button(
                "concentration",
                "Top titles",
                [
                    (
                        "October only",
                        "Ranking titles needs every title’s checkouts, which is far more data than the monthly "
                        "totals. So this panel uses one complete month a year, October.",
                    ),
                    (
                        "Waiting lists",
                        "Each digital copy goes to one reader at a time, and readers wait in line for popular titles. "
                        "Their checkouts are capped by how many copies the library buys, so demand for the top "
                        "titles is even more concentrated than the checkouts show.",
                    ),
                ],
            ),
            "table": data_table(shares, "Share of October checkouts to the top 10% of titles"),
        },
        {
            "id": "scenario",
            "question": "4. What would current trends cost by 2033, compared with the levy?",
            "heading": scenario_heading(summary.loc["Central"]),
            "heading_info": caveats.button("scenario", "Scenarios", [SPENDING, scenarios_note, levy_note, chart_note]),
            "charts": {"scenario": scenario_chart(inputs, projection, levy_extra)},
            "titles": {"scenario": scenario_key()},
            "table": data_table(scenarios.T.map("${:.2f}M".format), "Spending on books by scenario"),
        },
    ]

    by_month = data.pivot_table(index="month", columns="format", values="checkouts")[FORMATS]
    constants = {
        "scenario": scenario_constants(inputs, levy_extra),
        "monthly": by_month.astype(int).values.tolist(),
        "concentration": concentration_ends(curves),
    }

    OUTPUT.parent.mkdir(exist_ok=True)
    missing = [name for name in VENDOR if not (OUTPUT.parent / "vendor" / name).exists()]
    if missing:
        raise FileNotFoundError(f"Missing from dashboard/vendor/: {', '.join(missing)}")
    OUTPUT.write_text(page(lede, panels, context, caveats, sources, constants), encoding="utf-8")
    FONTS_CSS.write_text(fonts.stylesheet("scripts/11_build_dashboard.py"), encoding="utf-8", newline="\n")
    print(f"Dashboard saved to {OUTPUT}")


if __name__ == "__main__":
    main()
