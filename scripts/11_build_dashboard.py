"""Step 11: build the dashboard, one HTML page with a panel for each question.

Each panel is headed by its takeaway, written from the computed numbers, and has a "Show the data" table. The demand
panel has a period selection, and the scenario panel recomputes spending from five sliders in the browser.

Writes dashboard/index.html.
"""

import html
import json

import altair as alt
import pandas as pd

from spl.config import EXTERNAL_DIR, PROCESSED_DIR, PROJECT_ROOT
from spl.data import FORMATS, annual, monthly
from spl.plots import AXIS, FORMAT_COLORS, INK, INK_MUTED, INK_SOFT, K_LABELS, SURFACE, format_scale

OUTPUT = PROJECT_ROOT / "dashboard" / "index.html"
WIDTH = 820
BASE_YEAR, END_YEAR, LEVY_FIRST = 2025, 2033, 2027
SLIDERS = [  # name, label, minimum, maximum, step
    ("g_print", "Print growth, % a year", -10, 5, 0.1),
    ("g_ebook", "E-book growth, % a year", -5, 15, 0.1),
    ("g_audio", "E-audiobook growth, % a year", -5, 25, 0.1),
    ("c_print", "Print cost per checkout, $", 0.5, 2, 0.01),
    ("c_digital", "Digital cost per checkout, $", 0.5, 2, 0.01),
]


def crosshair(wide: pd.DataFrame, x: str, x_title: str, x_format: str, value_format: str) -> alt.Chart:
    """An invisible rule that shows every format's value for the point nearest the pointer."""
    field = x.split(":")[0]  # "date:T" -> "date"; the selection needs the bare field name
    hover = alt.selection_point(fields=[field], nearest=True, on="pointerover", empty=False, clear="pointerout")
    tooltip = [alt.Tooltip(x, title=x_title, format=x_format)]
    tooltip += [alt.Tooltip(f"{f}:Q", format=value_format) for f in FORMATS]
    opacity = alt.when(hover).then(alt.value(0.9)).otherwise(alt.value(0))

    return alt.Chart(wide).mark_rule(color=INK_MUTED).encode(x=x, opacity=opacity, tooltip=tooltip).add_params(hover)


def demand_chart() -> alt.VConcatChart:
    data = monthly()[["date", "format", "checkouts"]]
    brush = alt.BrushConfig(fill=INK_MUTED, fillOpacity=0.15, stroke=INK_SOFT, strokeWidth=1)
    period = alt.selection_interval(encodings=["x"], mark=brush)
    color = alt.Color("format:N", scale=format_scale(), legend=alt.Legend(symbolType="stroke"))

    # The detail shows the period chosen on the strip below: its time axis follows the selection, all months if none.
    zoom = alt.Scale(domain=period)
    x = alt.X("date:T", title=None, scale=zoom, axis=alt.Axis(grid=False, format="%b %Y", tickCount=6))
    y = alt.Y(
        "checkouts:Q",
        title="Checkouts per month",
        scale=alt.Scale(domain=[0, 400_000]),
        axis=alt.Axis(values=[0, 100_000, 200_000, 300_000, 400_000], labelExpr=K_LABELS),
    )
    lines = alt.Chart(data).mark_line(strokeWidth=2, clip=True).encode(x=x, y=y, color=color)

    dates = pd.to_datetime(["2020-03-01", "2024-05-01"])
    events = pd.DataFrame({"date": dates, "label": ["Closures", "Cyberattack"]})
    # Dashed, so the events are not mistaken for the solid hover line.
    rules = alt.Chart(events).mark_rule(color=AXIS, strokeDash=[4, 3], clip=True).encode(x=x)
    labels = alt.Chart(events).mark_text(align="left", dx=4, baseline="top", fontSize=11, color=INK_SOFT, clip=True)
    labels = labels.encode(x=x, y=alt.value(2), text="label:N")

    wide = data.pivot_table(index="date", columns="format", values="checkouts").reset_index()
    hover = crosshair(wide, "date:T", "Month", "%b %Y", ",").encode(x=x)  # on the same, zoomed time axis
    detail = alt.layer(lines, rules, labels, hover).properties(width=WIDTH, height=260)

    strip_x = alt.X("date:T", title=None, axis=alt.Axis(format="%Y", grid=False, tickCount="year"))
    strip_y = alt.Y("checkouts:Q", axis=None)
    strip = alt.Chart(data).mark_line(strokeWidth=1).encode(x=strip_x, y=strip_y, color=color.legend(None))
    strip = strip.add_params(period).properties(width=WIDTH, height=50)

    totals = alt.Chart(data).transform_filter(period).transform_aggregate(total="sum(checkouts)", groupby=["format"])
    bars = totals.mark_bar(size=14, cornerRadiusEnd=4).encode(
        x=alt.X("total:Q", axis=None),
        y=alt.Y("format:N", sort=FORMATS, axis=None),
        color=color.legend(None),
    )
    bar_labels = totals.transform_calculate(label="datum.format + '  ' + format(datum.total / 1e6, '.2f') + 'M'")
    bar_labels = bar_labels.mark_text(align="left", baseline="bottom", dy=-9, fontSize=12, color=INK)
    bar_labels = bar_labels.encode(x=alt.value(0), y=alt.Y("format:N", sort=FORMATS, axis=None), text="label:N")
    in_period = alt.layer(bars, bar_labels).properties(width=WIDTH, height=alt.Step(46), title="In the selected period")

    # Separate time scales, so the detail can follow the strip's selection; separate legends, so the hidden ones
    # don't conflict with the detail's.
    charts = alt.vconcat(detail, strip, in_period, spacing=12)

    return charts.resolve_scale(x="independent").resolve_legend(color="independent")


def multiple_label(low: float, high: float) -> str:
    if low == high:
        return f"{low:.1f}x"

    return f"{low:.2f}x to {high:.2f}x" if high < 2 else f"{low:.0f}x to {high:.0f}x"


def cost_chart(multiples: pd.DataFrame) -> alt.LayerChart:
    rows = {
        ("Price per copy, one title (June 2026)", "E-book"): "E-book copy, one title",
        ("Price per copy, one title (June 2026)", "E-audiobook"): "E-audiobook copy, one title",
        ("Price per copy, SPL's general statement", "E-book"): "E-book copy, the library’s range",
        ("Cost per checkout (2023)", "Digital books"): "Digital checkout, 2023",
    }
    df = multiples.copy()
    df["row"] = [rows[key] for key in zip(df["comparison"], df["item"])]
    df["label"] = [multiple_label(low, high) for low, high in zip(df["low"], df["high"])]

    axis = alt.Axis(labelLimit=220, labelFontSize=12, labelColor=INK, domain=False, ticks=False)
    y = alt.Y("row:N", sort=list(rows.values()), title=None, axis=axis)
    x = alt.X(
        "low:Q",
        title="Times the print figure",
        scale=alt.Scale(domain=[0, 8]),
        axis=alt.Axis(values=list(range(9)), labelExpr="datum.value + 'x'"),
    )
    base = alt.Chart(df)
    dot = {"filled": True, "size": 90, "opacity": 1, "color": INK_SOFT, "stroke": SURFACE, "strokeWidth": 2}
    ranges = base.mark_rule(strokeWidth=3, color=INK_SOFT).encode(y=y, x=x, x2="high:Q")
    lows = base.mark_point(**dot).encode(y=y, x=x)
    highs = base.mark_point(**dot).encode(y=y, x="high:Q")
    text = base.mark_text(align="left", dx=10, fontSize=12, color=INK).encode(y=y, x="high:Q", text="label:N")

    one = alt.Chart(pd.DataFrame({"x": [1]})).mark_rule(color=FORMAT_COLORS["Print"], strokeWidth=1.5).encode(x="x:Q")

    return alt.layer(one, ranges, lows, highs, text).properties(width=WIDTH - 220, height=alt.Step(44))


def concentration_chart(concentration: pd.DataFrame) -> alt.LayerChart:
    df = concentration[["year", "format", "top10_share"]]
    x = alt.X("year:Q", title=None, axis=alt.Axis(format="d", grid=False))
    y = alt.Y(
        "top10_share:Q",
        title="Share of checkouts to the top 10% of titles",
        scale=alt.Scale(domain=[0.3, 0.6]),
        axis=alt.Axis(format="%", values=[0.3, 0.4, 0.5, 0.6]),
    )
    color = alt.Color("format:N", scale=format_scale(), legend=None)

    # E-audiobooks carry the story, so their line is stronger and the others step back.
    emphasis = alt.when(alt.datum.format == "E-audiobook")
    stroke = emphasis.then(alt.value(3)).otherwise(alt.value(1.5))
    opacity = emphasis.then(alt.value(1)).otherwise(alt.value(0.6))
    lines = alt.Chart(df).mark_line().encode(x=x, y=y, color=color, strokeWidth=stroke, opacity=opacity)

    # Each line labeled at its end, so the chart reads without hovering.
    last = df[df["year"] == df["year"].max()].copy()
    last["label"] = last["format"] + " " + last["top10_share"].map("{:.0%}".format)
    dots = alt.Chart(last).mark_point(filled=True, size=50, opacity=1).encode(x=x, y=y, color=color)
    ends = alt.Chart(last).mark_text(align="left", dx=8, fontSize=12, color=INK).encode(x=x, y=y, text="label:N")

    wide = df.pivot_table(index="year", columns="format", values="top10_share").reset_index()
    hover = crosshair(wide, "year:Q", "October", "d", ".1%")

    return alt.layer(lines, dots, ends, hover).properties(width=WIDTH - 140, height=280)


def scenario_chart(inputs: pd.DataFrame, levy_extra: float) -> alt.VConcatChart:
    central = inputs[inputs["scenario"] == "Central"].set_index("format")
    defaults = {"g_print": central.at["Print", "growth_rate"], "g_ebook": central.at["E-book", "growth_rate"]}
    defaults |= {"g_audio": central.at["E-audiobook", "growth_rate"]}
    defaults = {name: round(rate * 100, 1) for name, rate in defaults.items()}
    defaults |= {
        "c_print": central.at["Print", "cost_per_checkout"],
        "c_digital": central.at["E-book", "cost_per_checkout"],
    }

    sliders = [
        alt.param(name=name, value=defaults[name], bind=alt.binding_range(min=low, max=high, step=step, name=label))
        for name, label, low, high, step in SLIDERS
    ]

    years = range(BASE_YEAR, END_YEAR + 1)
    rows = pd.DataFrame([(year, f, central.at[f, "checkouts_2025"]) for year in years for f in FORMATS])
    rows.columns = ["year", "format", "base"]
    growth = "datum.format === 'Print' ? g_print : datum.format === 'E-book' ? g_ebook : g_audio"
    cost = "datum.format === 'Print' ? c_print : c_digital"
    factor = f"pow(1 + datum.growth / 100, datum.year - {BASE_YEAR})"
    spend = alt.Chart(rows).transform_calculate(growth=growth, cost=cost)
    spend = spend.transform_calculate(checkouts=f"datum.base * {factor}", rank=f"indexof({FORMATS}, datum.format)")
    spend = spend.transform_calculate(spend="datum.checkouts * datum.cost / 1e6")
    spend = spend.transform_calculate(extra=f"datum.spend * (1 - 1 / {factor})")  # spending above 2025's

    x = alt.X("year:O", title=None, axis=alt.Axis(labelAngle=0, grid=False))
    y = alt.Y("sum(spend):Q", title="Spending on books, $M a year", axis=alt.Axis(labelExpr="'$' + datum.value + 'M'"))
    tooltip = [alt.Tooltip("format:N"), alt.Tooltip("spend:Q", title="Spending, $M", format=".2f")]
    color = alt.Color("format:N", scale=format_scale(), sort=FORMATS)
    stacks = spend.mark_bar(size=28, stroke=SURFACE, strokeWidth=2)
    stacks = stacks.encode(x=x, y=y, color=color, order="rank:Q", tooltip=tooltip)
    stacks = stacks.add_params(*sliders).properties(width=WIDTH, height=300)

    # The extra spending over the levy years, against the extra levy money, recomputed as the sliders move.
    levy_years = spend.transform_filter(f"datum.year >= {LEVY_FIRST}").transform_aggregate(extra="sum(extra)")
    share = f"format(datum.extra / {levy_extra / 1e6}, '.0%')"
    line = f"'Extra spending over 2027-2033 compared with 2025: $' + format(datum.extra, '.1f') + 'M, ' + {share}"
    line += f" + ' of the extra levy money ($' + format({levy_extra / 1e6}, '.1f') + 'M)'"
    levy = levy_years.transform_calculate(line=line).mark_text(align="left", fontSize=14, fontWeight=600, color=INK)
    levy = levy.encode(x=alt.value(0), y=alt.value(10), text="line:N").properties(width=WIDTH, height=20)

    return alt.vconcat(levy, stacks, spacing=8)


def data_table(df: pd.DataFrame, caption: str) -> str:
    """An HTML table with the index as its first column."""
    df = df.rename_axis(index=str(df.index.name).capitalize(), columns=None).reset_index()
    table = df.to_html(index=False, border=0, na_rep="")

    return table.replace("<table", f"<table><caption>{caption}</caption", 1)


def page(panels: list[dict], sources: pd.DataFrame) -> str:
    vega = [f"vega@{alt.VEGA_VERSION}", f"vega-lite@{alt.VEGALITE_VERSION}", f"vega-embed@{alt.VEGAEMBED_VERSION}"]
    scripts = "".join(f'<script src="https://cdn.jsdelivr.net/npm/{name}"></script>' for name in vega)
    specs = json.dumps({p["id"]: p["chart"].to_dict() for p in panels}).replace("</", "<\\/")

    sections = "".join(
        f"<section><h2>{html.escape(p['question'])}</h2><h3>{html.escape(p['heading'])}</h3>"
        f"<div id='{p['id']}' class='chart'></div><p class='note'>{html.escape(p['note'])}</p>"
        f"<details><summary>Show the data</summary>{p['table']}</details></section>"
        for p in panels
    )
    titles = [html.escape(s.title).replace("&#x27;", "’") for s in sources.itertuples()]  # typographic apostrophes
    links = [f"<li><a href='{html.escape(s.url)}'>{t}</a></li>" for s, t in zip(sources.itertuples(), titles)]
    source_items = "".join(links)

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Print and Digital Borrowing at The Seattle Public Library</title>
<link rel="stylesheet" href="style.css">
{scripts}
</head>
<body>
<main>
<h1>Print and Digital Borrowing at The Seattle Public Library</h1>
<p class="lede">How readers have moved between formats since 2016, what each format costs, and what current trends
could cost by 2033, when the new library levy ends. Data to August 2026.</p>
{sections}
<footer>
<p>Sources:</p>
<ul>{source_items}</ul>
<p>A student project, not affiliated with The Seattle Public Library.</p>
</footer>
</main>
<script>
const specs = {specs};
for (const [id, spec] of Object.entries(specs)) vegaEmbed("#" + id, spec, {{renderer: "svg", actions: false}});
</script>
</body>
</html>
"""


def main() -> None:
    growth = pd.read_csv(PROCESSED_DIR / "q1_growth.csv").set_index(["window", "format"])["rate"]
    cost = pd.read_csv(PROCESSED_DIR / "q2_cost_per_checkout.csv")
    multiples = pd.read_csv(PROCESSED_DIR / "q2_multiples.csv")
    concentration = pd.read_csv(PROCESSED_DIR / "q3_concentration.csv")
    inputs = pd.read_csv(PROCESSED_DIR / "q4_inputs.csv")
    summary = pd.read_csv(PROCESSED_DIR / "q4_summary.csv").set_index("scenario")
    projection = pd.read_csv(PROCESSED_DIR / "q4_projection.csv")
    sources = pd.read_csv(EXTERNAL_DIR / "sources.csv", dtype=str)

    overall = growth.xs("Overall, 2019 to 2025", level="window")
    cost_2023 = cost[cost["year"] == 2023].set_index("measure")["cost_per_checkout"]
    top10 = concentration.set_index(["format", "year"])["top10_share"]
    levy_extra = summary["levy_extra"].iloc[0]
    spend_2033 = (summary["spend_2033"] / 1e6).map("${:.1f}M".format)

    yearly = annual().T.map("{:,.0f}".format)
    per_checkout = cost.pivot_table(index="measure", columns="year", values="cost_per_checkout")
    per_checkout = per_checkout.map("${:.2f}".format, na_action="ignore")
    shares = concentration.pivot_table(index="year", columns="format", values="top10_share")[FORMATS]
    shares = shares.T.map("{:.1%}".format)
    scenarios = projection.groupby(["year", "scenario"])["spend"].sum().div(1e6).unstack()[["Low", "Central", "High"]]

    panels = [
        {
            "id": "demand",
            "question": "1. How has demand shifted across formats?",
            "heading": (
                f"In 2025, print was {-overall['Print']:.0%} below 2019 "
                f"and e-audiobooks {overall['E-audiobook']:.0%} above"
            ),
            "chart": demand_chart(),
            "note": "Drag across the strip to choose a period. Print counts first checkouts only, without renewals.",
            "table": data_table(yearly, "Checkouts per year"),
        },
        {
            "id": "cost",
            "question": "2. What does each format cost per checkout?",
            "heading": (
                "A digital copy costs 3 to 7 times a print copy, but in 2023 a digital checkout cost about the same "
                f"as a print one (${cost_2023['Digital books, OverDrive spending']:.2f})"
            ),
            "chart": cost_chart(multiples),
            "note": "Per copy: one title’s prices in June 2026. Per checkout: 2023 spending over checkouts.",
            "table": data_table(per_checkout, "Spending per checkout"),
        },
        {
            "id": "concentration",
            "question": "3. How concentrated is digital demand?",
            "heading": (
                f"The top 10% of e-audiobook titles took {top10['E-audiobook', 2016]:.0%} of checkouts in October 2016 "
                f"and {top10['E-audiobook', 2025]:.0%} in October 2025"
            ),
            "chart": concentration_chart(concentration),
            "note": "October of each year. Licenses cap digital checkouts, so demand is even more concentrated.",
            "table": data_table(shares, "Share of October checkouts to the top 10% of titles"),
        },
        {
            "id": "scenario",
            "question": "4. What would current trends cost by 2033, compared with the levy?",
            "heading": (
                f"On current trends, book spending reaches {spend_2033['Central']} a year by 2033 "
                f"({spend_2033['Low']} to {spend_2033['High']})"
            ),
            "chart": scenario_chart(inputs, levy_extra),
            "note": "Illustrative. The sliders start at the central scenario; 2023 costs per checkout.",
            "table": data_table(scenarios.T.map("${:.2f}M".format), "Spending on books by scenario"),
        },
    ]

    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(page(panels, sources), encoding="utf-8")
    print(f"Dashboard saved to {OUTPUT}")


if __name__ == "__main__":
    main()
