# ---
# jupyter:
#   jupytext:
#     formats: ipynb,py:percent
#     text_representation:
#       extension: .py
#       format_name: percent
#       format_version: '1.3'
#       jupytext_version: 1.19.8
#   kernelspec:
#     display_name: Python 3
#     language: python
#     name: python3
# ---

# %% [markdown]
# # Scenarios
#
# Question 4: what would current trends cost by 2033, compared with the levy? Answered from the
# output of step 10: book spending to 2033 under three scenarios, against the extra levy money.
#
# The aim is to find out whether the levy covers current trends in book spending, then to choose how
# to chart the answer for the dashboard and the presentation.

# %%
import altair as alt
import pandas as pd

from spl.config import PROCESSED_DIR
from spl.data import FORMATS
from spl.plots import (
    INK,
    INK_MUTED,
    INK_SOFT,
    SURFACE,
    format_scale,
    title,
)

_ = alt.renderers.enable("png")

W, H = 620, 300

# %% [markdown]
# ## 1. Findings
#
# Spending projected from 2025 at 2023 costs per checkout, with the growth rates of question 1:

# %%
inputs = pd.read_csv(PROCESSED_DIR / "q4_inputs.csv")
inputs.pivot_table(index="format", columns="scenario", values="growth_rate", sort=False).map("{:+.1%}".format)

# %%
summary = pd.read_csv(PROCESSED_DIR / "q4_summary.csv").set_index("scenario")
shown = {
    "2025, $M": summary["spend_2025"] / 1e6,
    "2033, $M": summary["spend_2033"] / 1e6,
    "change by 2033": summary["change_2033"],
    "extra 2027-2033, $M": summary["extra_2027_2033"] / 1e6,
    "share of extra levy money": summary["share_of_levy_extra"],
}
pd.DataFrame(shown).round(2)

# %% [markdown]
# - At 2023 costs per checkout, 2025's book checkouts cost about $8.5 million: $3.15 million for
#   print and $5.35 million for digital books.
# - By 2033 that becomes $9.0 million a year in the low scenario, $10.9 million in the central one,
#   and $14.2 million at 2026's pace. In the central scenario digital books go from 63% to 79% of
#   this spending, as print checkouts keep falling.
# - Over 2027-2033, the central scenario needs $8.9 million more than staying at the 2025 level.
#   The new levy's collections money is about $26 million more than seven more years at the old
#   levy's 2024 level, so the central scenario would use about a third of it (34%), and even the high
#   one would fit (79%).
#
# Limits: this is an illustration. Growth rates are held constant for eight years,
# and the low scenario is an assumption. Costs stay at 2023 levels in nominal dollars, so license
# prices and inflation would push spending up. The levy's collections line also pays for other
# things, and other funding is assumed unchanged, so the levy comparison is a rough reference.

# %% [markdown]
# ## 2. Ways to chart it
#
# **A scenario band.** Total spending, with the low and high scenarios as a band:

# %%
projection = pd.read_csv(PROCESSED_DIR / "q4_projection.csv")
spend = projection.groupby(["year", "scenario"])["spend"].sum().div(1e6).unstack("scenario").reset_index()
spend_long = spend.melt("year", var_name="scenario", value_name="spend")

x = alt.X("year:Q", title=None, axis=alt.Axis(format="d", values=list(range(2025, 2034)), grid=False))
y = alt.Y(
    "spend:Q",
    title="Spending on books, $ million a year",
    scale=alt.Scale(domain=[0, 16]),
    axis=alt.Axis(values=[0, 4, 8, 12, 16]),
)
band = alt.Chart(spend).mark_area(color=INK_MUTED, opacity=0.18).encode(x=x, y="Low:Q", y2="High:Q")
edges = alt.Chart(spend_long[spend_long["scenario"] != "Central"]).mark_line(color=INK_MUTED, strokeWidth=1)
central = alt.Chart(spend_long[spend_long["scenario"] == "Central"]).mark_line(color=INK, strokeWidth=2)

end = spend_long[spend_long["year"] == 2033].copy()
end["label"] = end["scenario"] + " $" + end["spend"].map("{:.1f}".format) + "M"
end_text = alt.Chart(end).mark_text(align="left", dx=8, fontSize=11, color=INK_SOFT).encode(x=x, y=y, text="label:N")

start = spend.set_index("year").at[2025, "Central"]
level = alt.Chart(pd.DataFrame({"spend": [start]}))
level_line = level.mark_rule(color=INK_SOFT, strokeWidth=1).encode(y="spend:Q")
level_label = f"2025 level ${start:.1f}M"
level_text = level.mark_text(align="left", baseline="top", x=4, dy=4, fontSize=11, color=INK_SOFT, text=level_label)

by_2033 = end.set_index("scenario")["spend"]
heading = (
    f"By 2033, book spending could be ${by_2033['Central']:.1f}M a year on current trends, "
    f"or ${by_2033['High']:.1f}M at this year's pace"
)
subtitle = "Projected spending on print and digital books at 2023 costs per checkout. Band: low to high. Illustrative."
q4a = band + level_line + level_text.encode(y="spend:Q") + edges.encode(x=x, y=y, detail="scenario:N")
q4a = q4a + central.encode(x=x, y=y) + end_text
q4a.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# Honest about uncertainty, with one band and one central line, and easy to read. It does not show
# which format drives the increase.
#
# **Stacked by format, central scenario.** Spending per format, each year:

# %%
central_spend = projection[projection["scenario"] == "Central"].copy()
central_spend["spend"] = central_spend["spend"] / 1e6
central_spend["order"] = central_spend["format"].map(FORMATS.index)
year_totals = central_spend.groupby("year", as_index=False)["spend"].sum()
year_totals["label"] = "$" + year_totals["spend"].map("{:.1f}".format) + "M"

x = alt.X("year:O", title=None, axis=alt.Axis(labelAngle=0, grid=False))
y = alt.Y("sum(spend):Q", title="Spending on books, $ million a year", scale=alt.Scale(domain=[0, 12]))
color = alt.Color("format:N", scale=format_scale(), sort=FORMATS)
bars = alt.Chart(central_spend).mark_bar(size=24, stroke=SURFACE, strokeWidth=2)
bars = bars.encode(x=x, y=y, color=color, order=alt.Order("order:Q"))
text = alt.Chart(year_totals).mark_text(baseline="bottom", dy=-5, fontSize=11, color=INK)

by_format = central_spend.pivot_table(index="year", columns="format", values="spend")
delta = by_format.loc[2033] - by_format.loc[2025]
heading = (
    f"Central scenario: e-audiobooks add ${delta['E-audiobook']:.1f}M a year by 2033 "
    f"while print falls by ${-delta['Print']:.1f}M"
)
subtitle = "Projected spending by format at 2023 costs per checkout, central scenario (2023 to 2025 growth rates)."
q4b = bars + text.encode(x=x, y="spend:Q", text="label:N")
q4b.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# It shows the mix shifting toward e-audiobooks. It shows the central scenario only, and only the
# bottom segment (print) is easy to compare across years.
#
# **Extra spending against the extra levy money.** One bar per scenario:

# %%
extra = summary.reset_index()
extra["extra"] = extra["extra_2027_2033"] / 1e6
pairs = zip(extra["extra"], extra["share_of_levy_extra"])
extra["label"] = [f"${spend:.1f}M ({share:.0%})" for spend, share in pairs]
levy = extra["levy_extra"].iloc[0] / 1e6

axis = alt.Axis(labelFontSize=12, labelColor=INK, domain=False, ticks=False)
y = alt.Y("scenario:N", sort=["Low", "Central", "High"], title=None, axis=axis)
x = alt.X("extra:Q", title="$ million over 2027 to 2033", scale=alt.Scale(domain=[0, 30]))
bars = alt.Chart(extra).mark_bar(size=22, cornerRadiusEnd=4, color=INK_SOFT).encode(x=x, y=y)

# Long bars carry their label inside, so it never crosses the levy line.
inside = extra["extra"] > 12
outside_text = alt.Chart(extra[~inside]).mark_text(align="left", dx=6, fontSize=12, color=INK)
inside_text = alt.Chart(extra[inside]).mark_text(align="right", dx=-8, fontSize=12, color="#ffffff")
labels = outside_text.encode(x="extra:Q", y=y, text="label:N") + inside_text.encode(x="extra:Q", y=y, text="label:N")

reference = alt.Chart(pd.DataFrame({"x": [levy]}))
reference_line = reference.mark_rule(color=INK, strokeWidth=1.5).encode(x="x:Q")
note = {"fontSize": 11, "color": INK_SOFT, "text": f"Extra levy money: ${levy:.1f}M"}
reference_text = reference.mark_text(align="right", dx=-4, baseline="top", y=-16, **note)

highest = extra["share_of_levy_extra"].max()
heading = f"Even the high scenario fits within the extra levy money, but it would use {highest:.0%} of it"
subtitle = [
    "Extra spending on books over 2027-2033 compared with staying at the 2025 level.",
    "Extra levy money: the new levy's collections budget minus seven years at the old levy's 2024 level.",
]
q4c = bars + labels + reference_line + reference_text.encode(x="x:Q")
q4c.properties(width=440, height=alt.Step(44), title=title(heading, subtitle))

# %% [markdown]
# It ties the analysis to the decision with one number per scenario. It also rests on the roughest
# assumptions (what the levy line covers, other funding unchanged), so it needs its caveat on
# screen.
#
# **Choice:** the band and then the levy comparison to close the presentation. In the dashboard,
# the stacked bars, driven by sliders for the growth rates and costs.

# %% [markdown]
# ## Summary
#
# The four questions, from this notebook and the three before it:
#
# - **Demand:** all growth since 2019 was digital. Print is still falling, by about 4% a year, and
#   e-audiobooks are growing fastest.
# - **Cost:** a digital copy costs 4.8 to 7.3 times a print copy, but per checkout digital books cost
#   about the same as print, and holds account for half or more of digital spending.
# - **Concentration:** e-audiobook demand has become the most concentrated, and checkouts understate
#   it because licenses cap them.
# - **Scenarios:** current trends need $1.8-20.6 million more over 2027-2033, 7-79% of the extra levy
#   money. On these figures the levy covers the trend, with the high scenario as the risk.
