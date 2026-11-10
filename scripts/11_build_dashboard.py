"""Step 11: build the dashboard, starting with monthly checkouts by format.

Writes dashboard/index.html.
"""

import altair as alt
import pandas as pd

from spl.config import PROJECT_ROOT
from spl.data import FORMATS, monthly
from spl.plots import AXIS, INK_MUTED, INK_SOFT, K_LABELS, format_scale, title

OUTPUT = PROJECT_ROOT / "dashboard" / "index.html"


def main() -> None:
    data = monthly()[["date", "format", "checkouts"]]

    x = alt.X("date:T", title=None, axis=alt.Axis(format="%Y", tickCount="year", grid=False))
    y = alt.Y(
        "checkouts:Q",
        title="Checkouts per month",
        scale=alt.Scale(domain=[0, 400_000]),
        axis=alt.Axis(values=[0, 100_000, 200_000, 300_000, 400_000], labelExpr=K_LABELS),
    )
    color = alt.Color("format:N", scale=format_scale(), legend=alt.Legend(symbolType="stroke"))
    lines = alt.Chart(data).mark_line(strokeWidth=2).encode(x=x, y=y, color=color)

    events = pd.DataFrame({"date": pd.to_datetime(["2020-03-01", "2024-05-01"]), "label": ["Closures", "Cyberattack"]})
    # Dashed, so the events are not mistaken for the solid hover line.
    rules = alt.Chart(events).mark_rule(color=AXIS, strokeDash=[4, 3]).encode(x="date:T")
    labels = alt.Chart(events).mark_text(align="left", dx=4, baseline="top", fontSize=11, color=INK_SOFT)
    labels = labels.encode(x="date:T", y=alt.value(2), text="label:N")

    # Hovering anywhere shows all three formats for the nearest month.
    wide = data.pivot_table(index="date", columns="format", values="checkouts").reset_index()
    hover = alt.selection_point(fields=["date"], nearest=True, on="pointerover", empty=False, clear="pointerout")
    tooltip = [alt.Tooltip("date:T", title="Month", format="%b %Y")]
    tooltip += [alt.Tooltip(f"{f}:Q", format=",") for f in FORMATS]
    opacity = alt.when(hover).then(alt.value(0.9)).otherwise(alt.value(0))
    crosshair = alt.Chart(wide).mark_rule(color=INK_MUTED).encode(x="date:T", opacity=opacity, tooltip=tooltip)

    heading = title(
        "E-audiobooks have more than doubled since 2019 while print has fallen",
        "Monthly checkouts, January 2016 to August 2026. Print counts first checkouts only, without renewals.",
    )
    chart = alt.layer(lines, rules, labels, crosshair.add_params(hover))
    chart = chart.properties(width=760, height=340, title=heading)

    OUTPUT.parent.mkdir(exist_ok=True)
    chart.save(OUTPUT)
    print(f"Dashboard saved to {OUTPUT}")


if __name__ == "__main__":
    main()
