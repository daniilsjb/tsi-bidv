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
# # Demand
#
# Question 1: how has demand shifted across print books, e-books, and e-audiobooks? Answered from
# the output of step 7: yearly checkouts and shares, 12-month totals, and growth by format.
#
# The aim is to find out which formats gained and lost borrowing, and how fast, then to choose how
# to chart the answer for the dashboard and the presentation.

# %%
import altair as alt
import pandas as pd

from spl.config import PROCESSED_DIR
from spl.data import FORMATS, monthly, published
from spl.plots import (
    AXIS,
    INK,
    INK_SOFT,
    K_LABELS,
    SURFACE,
    end_labels,
    format_scale,
    title,
)

_ = alt.renderers.enable("png")

W, H = 620, 300

# %% [markdown]
# ## 1. Findings
#
# Growth is measured over windows that avoid the disrupted years as end points: before the pandemic
# (2016 to 2019), recent (2023 to 2025, skipping the 2024 cyberattack), and the latest months
# (January-August 2026 against the same months of 2025):

# %%
growth = pd.read_csv(PROCESSED_DIR / "q1_growth.csv")
rates = growth.pivot_table(index="window", columns="format", values="rate", sort=False)[FORMATS]
rates.map("{:+.1%}".format)

# %%
annual = pd.read_csv(PROCESSED_DIR / "q1_annual.csv")
totals = annual.groupby("year")["checkouts"].sum()
digital_share = 1 - annual[annual["format"] == "Print"].set_index("year")["share"]

pub = published()
print_published = (pub["2025", "checkouts_print"] / pub["2023", "checkouts_print"]) ** (1 / 2) - 1

print(f"All book checkouts, 2019 to 2025: {totals[2019] / 1e6:.2f}M to {totals[2025] / 1e6:.2f}M")
print(f"Digital share of book checkouts: {digital_share[2019]:.1%} in 2019, {digital_share[2025]:.1%} in 2025")
print(f"Print by the library's published figures (with renewals), 2023 to 2025: {print_published:+.1%} a year")

# %% [markdown]
# - Book checkouts grew 19.5% from 2019 to 2025, to 8.77 million, and all of the growth was digital:
#   print fell 31.6%, while e-books grew 46.1% and e-audiobooks 132.1%. Digital formats went from
#   46% to 69% of book checkouts.
# - Print is still falling, by about 4% a year in both recent windows. The library's own print
#   figures, which include renewals, fall at the same pace (-4.3% a year), so the decline does not
#   depend on how print is counted.
# - Digital growth has slowed since before the pandemic, when e-books grew 14% a year and
#   e-audiobooks 30%. E-audiobooks are still growing fast: +9.9% a year recently and +15.5% in 2026
#   so far.
#
# Print counts first checkouts only; the library's renewal-inclusive totals are about 60% higher (see
# the data quality notebook). The April 2022 e-audiobook dip does not affect any rate, since no window
# starts or ends in 2022.

# %% [markdown]
# ## 2. Ways to chart it
#
# **Monthly lines.** Every month, with both shocks marked:

# %%
m = monthly()
overall = growth[growth["window"] == "Overall, 2019 to 2025"].set_index("format")["rate"]

last = m[m["date"] == m["date"].max()].copy()
last["label"] = last["format"] + " " + (last["checkouts"] / 1000).round().astype(int).astype(str) + "K"

x = alt.X("date:T", title=None, axis=alt.Axis(format="%Y", tickCount="year", grid=False))
y = alt.Y(
    "checkouts:Q",
    title="Checkouts per month",
    scale=alt.Scale(domain=[0, 400_000]),
    axis=alt.Axis(values=[0, 100_000, 200_000, 300_000, 400_000], labelExpr=K_LABELS),
)
color = alt.Color("format:N", scale=format_scale(), legend=alt.Legend(symbolType="stroke"))
by_month = m[["date", "format", "checkouts"]]
lines = alt.Chart(by_month).mark_line(strokeWidth=2).encode(x=x, y=y, color=color)

dates = pd.to_datetime(["2020-03-01", "2024-05-01"])
events = pd.DataFrame({"date": dates, "label": ["COVID-19 closures", "Cyberattack"]})
rules = alt.Chart(events).mark_rule(color=AXIS).encode(x="date:T")
event_text = alt.Chart(events).mark_text(align="left", dx=4, baseline="top", fontSize=11, color=INK_SOFT)
event_text = event_text.encode(x="date:T", y=alt.value(2), text="label:N")

april = m[(m["date"] == "2022-04-01") & (m["format"] == "E-audiobook")]
ring = alt.Chart(april).mark_point(size=260, filled=False, strokeWidth=1.5, color=INK_SOFT, opacity=1)
ring = ring.encode(x="date:T", y="checkouts:Q")

heading = f"In 2025, print was {-overall['Print']:.0%} below 2019 and e-audiobooks {overall['E-audiobook']:.0%} above"
subtitle = [
    "Monthly checkouts, January 2016 to August 2026. Print counts first checkouts only (no renewals).",
    "Ringed: April 2022 e-audiobooks, possibly under-recorded.",
]
q1a = lines + rules + event_text + ring + end_labels(last, "date", "checkouts", "label")
q1a.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# It shows both shocks and the moment e-books overtook print, and every month is there for questions.
# But the seasonal zig-zag and the many crossings mean the message takes longer than a few seconds
# to see.
#
# **12-month totals, indexed to 2019.** Each month shows the sum of the 12 months before it:

# %%
rolling = pd.read_csv(PROCESSED_DIR / "q1_rolling12.csv", parse_dates=["date"])
last = rolling[rolling["date"] == rolling["date"].max()].copy()
last["label"] = last["format"] + " " + last["index_2019"].round().astype(int).astype(str)
latest = last.set_index("format")["index_2019"]

y = alt.Y(
    "index_2019:Q",
    title="Index, 2019 = 100",
    scale=alt.Scale(domain=[0, 300]),
    axis=alt.Axis(values=[0, 50, 100, 150, 200, 250, 300]),
)
lines = alt.Chart(rolling).mark_line(strokeWidth=2).encode(x=x, y=y, color=color)

level = alt.Chart(pd.DataFrame({"y": [100]}))
level_line = level.mark_rule(color=INK_SOFT, strokeWidth=1).encode(y="y:Q")
level_style = {"fontSize": 11, "color": INK_SOFT, "text": "2019 level"}
level_text = level.mark_text(align="left", baseline="bottom", x=4, dy=-3, **level_style)

heading = (
    f"In the 12 months to August 2026, e-audiobooks were {latest['E-audiobook'] / 100:.1f} times their 2019 level "
    f"and print {latest['Print']:.0f}% of it"
)
subtitle = "Checkouts over the previous 12 months, indexed to 2019 = 100."
q1b = lines + level_line + level_text.encode(y="y:Q") + end_labels(last, "date", "index_2019", "label")
q1b.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# Smooth, on one axis, and the relative change is obvious. But an index hides size: e-audiobooks at
# 256 started from the smallest base. Rolling totals also stretch each shock over a year, which
# needs explaining.
#
# **Slope chart, 2019 to 2025.** Two years, with the change for each format:

# %%
slope = annual[annual["year"].isin([2019, 2025])].copy()
slope["year"] = slope["year"].astype(str)
millions = (slope["checkouts"] / 1e6).map("{:.2f}M".format)
slope["left"] = slope["format"] + "  " + millions
slope["right"] = millions + "  " + slope["format"].map(lambda f: f"{overall[f]:+.0%}")

axis = alt.Axis(labelAngle=0, domain=False, ticks=False, labelFontSize=12, labelColor=INK_SOFT, labelPadding=8)
x = alt.X("year:O", title=None, scale=alt.Scale(padding=0.15), axis=axis)
y = alt.Y("checkouts:Q", axis=None, scale=alt.Scale(domain=[1_000_000, 4_200_000]))
color = alt.Color("format:N", scale=format_scale(), legend=None)
base = alt.Chart(slope).encode(x=x, y=y)

# The text stays in ink; only the lines and dots carry the format colors.
left = base.transform_filter("datum.year == '2019'").mark_text(align="right", dx=-12, fontSize=12, color=INK)
left = left.encode(text="left:N")
right = base.transform_filter("datum.year == '2025'").mark_text(align="left", dx=12, fontSize=12, color=INK)
right = right.encode(text="right:N")
dots = base.mark_point(filled=True, size=70, opacity=1, stroke=SURFACE, strokeWidth=2).encode(color=color)

change = totals[2025] / totals[2019] - 1
heading = f"Book checkouts grew {change:.0%} from 2019 to 2025, and all of the growth was digital"
subtitle = "Checkouts per year. Print counts first checkouts only. The vertical scale starts at 1M."
q1c = base.mark_line(strokeWidth=2).encode(color=color) + dots + left + right
q1c.properties(width=300, height=420, title=title(heading, subtitle))

# %% [markdown]
# Readable in seconds: real values, the change for each format, and print going from top to bottom.
# It hides what happened in between (the closures and the cyberattack), and its scale starts at 1M,
# which the subtitle says.
#
# **Choice:** the slope chart for the presentation, where the point must land at once, and the
# monthly lines in the dashboard, where a period selection and hover deal with the noise.

# %% [markdown]
# ## Summary
#
# - **Demand:** all growth since 2019 was digital. Print is still falling, by about 4% a year, and
#   e-audiobooks are growing fastest.
