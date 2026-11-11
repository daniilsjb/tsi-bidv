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
# # Concentration
#
# Question 3: how concentrated is digital demand? Answered from the output of step 9: for each
# October and format, how much of the borrowing goes to the most borrowed titles.
#
# The aim is to find out whether borrowing is spread across many titles or held by a few, and how
# that has changed, then to choose how to chart the answer for the dashboard and the presentation.

# %%
import altair as alt
import pandas as pd

from spl.config import PROCESSED_DIR
from spl.data import FORMATS
from spl.plots import (
    AXIS,
    INK,
    INK_MUTED,
    INK_SOFT,
    end_labels,
    format_scale,
    title,
)

_ = alt.renderers.enable("png")

W, H = 620, 300
PCT = "format(datum.value, '.0%')"

# %% [markdown]
# ## 1. Findings
#
# For each October and format, the share of checkouts that goes to the most borrowed titles:

# %%
concentration = pd.read_csv(PROCESSED_DIR / "q3_concentration.csv")
measures = ["top1_share", "top10_share", "share_of_titles_for_half", "one_checkout_share", "gini"]
october_2025 = concentration[concentration["year"] == 2025].set_index("format")[["titles", *measures]]
october_2025.round(3)

# %% [markdown]
# - In October 2025 the top 10% of titles took 55% of e-audiobook checkouts, against 48% for e-books
#   and 43% for print. Half of all e-audiobook checkouts came from 7.6% of titles (3,680 of 48,739).
# - E-audiobooks went from the least concentrated format to the most: their top-10% share rose from
#   40% in October 2016 to 55%, while print's fell from 47% to 43%.
# - Print has the longest tail: 57% of print titles were borrowed only once that month, against 34%
#   of e-audiobook titles.
#
# Limits: digital checkouts are capped by the number of licenses, so a title with a long holds list
# can only be borrowed as often as its copies allow. Checkouts therefore understate how concentrated
# digital demand is; holds would show it better, but the library does not publish them. The measures
# cover October only, and a title is a catalog record, not a work.

# %% [markdown]
# ## 2. Ways to chart it
#
# **Concentration curves.** The cumulative share of checkouts against the share of titles:

# %%
curves = pd.read_csv(PROCESSED_DIR / "q3_curves.csv").query("year == 2025")
top10 = october_2025["top10_share"]

percent = {"values": [0, 0.2, 0.4, 0.6, 0.8, 1], "labelExpr": PCT}
x = alt.X("share_of_titles:Q", title="Share of titles, most borrowed first", axis=alt.Axis(**percent, grid=False))
y = alt.Y("share_of_checkouts:Q", title="Share of checkouts", axis=alt.Axis(**percent))
color = alt.Color("format:N", scale=format_scale(), legend=alt.Legend(symbolType="stroke"))
lines = alt.Chart(curves).mark_line(strokeWidth=2).encode(x=x, y=y, color=color)

diagonal = pd.DataFrame({"share_of_titles": [0, 1], "share_of_checkouts": [0, 1]})
equal = alt.Chart(diagonal).mark_line(color=INK_MUTED, strokeWidth=1).encode(x=x, y=y)
cut = alt.Chart(pd.DataFrame({"x": [0.1]})).mark_rule(color=AXIS).encode(x="x:Q")

# The values sit in a small key below the diagonal, not on top of the curves.
key = pd.DataFrame({"format": FORMATS[::-1], "y": [0.24, 0.18, 0.12]})
key["text"] = key["format"] + "  " + key["format"].map(top10).map("{:.0%}".format)
key_title = alt.Chart(pd.DataFrame({"x": [0.45], "y": [0.31], "t": ["Top 10% of titles took:"]}))
key_title = key_title.mark_text(align="left", fontSize=11, color=INK_SOFT).encode(x="x:Q", y="y:Q", text="t:N")
key_lines = alt.Chart(key.assign(x=0.45, x2=0.49)).mark_rule(strokeWidth=2)
key_color = alt.Color("format:N", scale=format_scale(), legend=None)
key_lines = key_lines.encode(x="x:Q", x2="x2:Q", y="y:Q", color=key_color)
key_text = alt.Chart(key.assign(x=0.51)).mark_text(align="left", fontSize=11, color=INK)
key_text = key_text.encode(x="x:Q", y="y:Q", text="text:N")

heading = (
    f"In October 2025, the top 10% of e-audiobook titles took {top10['E-audiobook']:.0%} of checkouts, "
    f"against {top10['Print']:.0%} for print"
)
subtitle = "Cumulative share of checkouts, titles ranked from most to least borrowed. The diagonal is equal borrowing."
q3a = equal + cut + lines + key_title + key_lines + key_text
q3a.properties(width=440, height=340, title=title(heading, subtitle))

# %% [markdown]
# The full distribution in a standard form, but abstract for an audience that is not used to it, and
# the three curves look close together.
#
# **The top-10% share over time.** One plain measure, every October:

# %%
last = concentration[concentration["year"] == 2025].copy()
last["label"] = last["format"] + " " + last["top10_share"].map("{:.0%}".format)
by_year = concentration.set_index(["format", "year"])["top10_share"]

x = alt.X("year:Q", title=None, axis=alt.Axis(format="d", values=list(range(2016, 2026)), grid=False))
y = alt.Y(
    "top10_share:Q",
    title="Share of checkouts to the top 10% of titles",
    scale=alt.Scale(domain=[0, 0.7]),
    axis=alt.Axis(values=[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7], labelExpr=PCT),
)
lines = alt.Chart(concentration).mark_line(strokeWidth=2).encode(x=x, y=y, color=color)

heading = (
    f"E-audiobook demand has concentrated: the top 10% of titles went from {by_year['E-audiobook', 2016]:.0%} "
    f"to {by_year['E-audiobook', 2025]:.0%} of checkouts"
)
subtitle = "Share of October checkouts going to the top 10% of titles, 2016 to 2025."
q3b = lines + end_labels(last, "year", "top10_share", "label")
q3b.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# It shows the change that matters for the decision: e-audiobooks went from the least concentrated
# format to the most. It hides the rest of the distribution and covers October only.
#
# **Titles behind half of all checkouts.** October 2025:

# %%
half = concentration[concentration["year"] == 2025].copy()
columns = zip(half["share_of_titles_for_half"], half["titles_for_half"], half["titles"])
half["label"] = [f"{share:.1%} ({n:,} of {total:,} titles)" for share, n, total in columns]

axis = alt.Axis(labelFontSize=12, labelColor=INK, domain=False, ticks=False)
y = alt.Y("format:N", sort=FORMATS, title=None, axis=axis)
x = alt.X("share_of_titles_for_half:Q", axis=None, scale=alt.Scale(domain=[0, 0.25]))
bars = alt.Chart(half).mark_bar(size=22, cornerRadiusEnd=4).encode(x=x, y=y, color=color.legend(None))
text = alt.Chart(half).mark_text(align="left", dx=6, fontSize=12, color=INK)

share = half.set_index("format").at["E-audiobook", "share_of_titles_for_half"]
heading = f"Half of all e-audiobook checkouts came from {share:.1%} of titles"
subtitle = "Share of titles that account for half of each format's checkouts, October 2025."
q3c = bars + text.encode(x="share_of_titles_for_half:Q", y=y, text="label:N")
q3c.properties(width=420, height=alt.Step(44), title=title(heading, subtitle))

# %% [markdown]
# The most concrete: 3,680 e-audiobook titles out of 48,739. One month, and no trend.
#
# **Choice:** the top-10% trend for both the presentation and the dashboard, with the e-audiobook
# line emphasized and the number of titles behind half of e-audiobook checkouts said aloud. On the
# dashboard, a slider moves the cut from the top 1% to the top 50% of titles, using the curves.

# %% [markdown]
# ## Summary
#
# - **Concentration:** e-audiobook demand has become the most concentrated, and checkouts understate
#   it because licenses cap them.
