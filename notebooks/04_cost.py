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
# # Cost
#
# Question 2: what does each format cost per checkout, compared with its price per copy? Answered
# from the output of step 8: cost per checkout for print and digital books, and one title's price
# per copy.
#
# The aim is to find out whether digital books, which cost more per copy, also cost more per
# checkout, then to choose how to chart the answer for the dashboard and the presentation.

# %%
import altair as alt
import pandas as pd

from spl.config import PROCESSED_DIR
from spl.plots import (
    DIGITAL,
    FORMAT_COLORS,
    INK,
    INK_SOFT,
    SURFACE,
    title,
)

_ = alt.renderers.enable("png")

W, H = 620, 300
USD = "'$' + format(datum.value, '.2f')"

# %% [markdown]
# ## 1. Findings
#
# Spending divided by checkouts counted the same way, by year:

# %%
cost = pd.read_csv(PROCESSED_DIR / "q2_cost_per_checkout.csv")
by_year = cost.pivot_table(index="measure", columns="year", values="cost_per_checkout")
by_year.map("${:.2f}".format, na_action="ignore").fillna("")

# %% [markdown]
# And the price of one popular title in each format, in June 2026:

# %%
prices = pd.read_csv(PROCESSED_DIR / "q2_prices.csv", dtype={"holds": int})
prices.round({"multiple_of_print": 2})

# %% [markdown]
# - In 2023 a digital book checkout cost about $0.88 (OverDrive spending of $4.84 million over 5.48
#   million checkouts). Print cost $1.17 per first checkout, or $0.73 per checkout with renewals.
#   So per checkout, digital costs 0.75 to 1.21 times print, depending on whether renewals count.
# - Per copy, the same title cost 4.8 times print as an e-book and 7.3 times as an e-audiobook, and
#   the digital licenses expire after 24 months.
# - Holds drive much of the digital cost: 62% of OverDrive spending in 2023, and about 50% in 2024,
#   bought extra copies of titles that people were waiting for.
# - Print spending per first checkout rose from $0.91 in 2016 to $1.17 in 2023, because checkouts
#   fell faster than spending. In 2024 it was $1.39, inflated by the cyberattack, so 2023 is the
#   reference year.
#
# Limits: print spending covers all print materials, including magazines, so print's cost per book
# checkout is somewhat overstated. The OverDrive figure is derived from the library's rounded
# statements. Spending and checkouts are compared within the same year, although print copies keep
# circulating for years while licenses expire. And the price example is one title, though the
# library says e-books generally cost 3 to 5 times print.

# %% [markdown]
# ## 2. Ways to chart it
#
# **Multiples of print.** Prices per copy and cost per checkout on one scale:

# %%
multiples = pd.read_csv(PROCESSED_DIR / "q2_multiples.csv")
names = {
    ("Price per copy, one title (June 2026)", "E-book"): "E-book, price per copy (one title)",
    ("Price per copy, one title (June 2026)", "E-audiobook"): "E-audiobook, price per copy (one title)",
    ("Price per copy, SPL's general statement", "E-book"): "E-book, price per copy (the library's general range)",
    ("Cost per checkout (2023)", "Digital books"): "Digital books, cost per checkout (2023)",
}
multiples["row"] = [names[key] for key in zip(multiples["comparison"], multiples["item"])]


def multiple_label(low: float, high: float) -> str:
    if low == high:
        return f"{low:.1f}x"
    return f"{low:.2f}x to {high:.2f}x" if high < 2 else f"{low:.0f}x to {high:.0f}x"


multiples["label"] = [multiple_label(low, high) for low, high in zip(multiples["low"], multiples["high"])]

axis = alt.Axis(labelLimit=320, labelFontSize=12, labelColor=INK, domain=False, ticks=False)
y = alt.Y("row:N", sort=list(names.values()), title=None, axis=axis)
x = alt.X(
    "low:Q",
    title="Times the print figure",
    scale=alt.Scale(domain=[0, 8]),
    axis=alt.Axis(values=list(range(9)), labelExpr="datum.value + 'x'"),
)
base = alt.Chart(multiples)
dot = {"filled": True, "size": 80, "opacity": 1, "color": INK_SOFT, "stroke": SURFACE, "strokeWidth": 2}
ranges = base.mark_rule(strokeWidth=3, color=INK_SOFT).encode(y=y, x=x, x2="high:Q")
lows = base.mark_point(**dot).encode(y=y, x=x)
highs = base.mark_point(**dot).encode(y=y, x="high:Q")
text = base.mark_text(align="left", dx=10, fontSize=12, color=INK).encode(y=y, x="high:Q", text="label:N")

one = alt.Chart(pd.DataFrame({"x": [1]}))
one_line = one.mark_rule(color=FORMAT_COLORS["Print"], strokeWidth=1.5).encode(x="x:Q")
one_text = one.mark_text(align="left", dx=4, baseline="top", y=-14, fontSize=11, color=INK_SOFT, text="Print = 1x")

heading = "A digital copy costs 3 to 7 times a print copy, but a digital checkout costs about the same as a print one"
subtitle = "Price per copy for one title (June 2026) and the library's general range; cost per checkout in 2023."
q2a = one_line + one_text.encode(x="x:Q") + ranges + lows + highs + text
q2a.properties(width=440, height=alt.Step(46), title=title(heading, subtitle))

# %% [markdown]
# It puts the surprise on one scale: a digital copy costs 3 to 7 times print, but a checkout costs
# 0.75 to 1.21 times. It compares one title's prices, a general range, and a yearly average, so the
# narration must say which is which.
#
# **Cost per checkout over time.** Print and digital books, 2016 to 2024:

# %%
cost["group"] = cost["measure"].str.startswith("Print").map({True: "Print", False: "Digital books"})
domain = ["Print", "Digital books"]
color = alt.Color(
    "group:N",
    scale=alt.Scale(domain=domain, range=[FORMAT_COLORS["Print"], DIGITAL]),
    legend=alt.Legend(symbolType="stroke"),
)
x = alt.X("year:Q", title=None, scale=alt.Scale(domain=[2016, 2024]), axis=alt.Axis(format="d", grid=False))
y = alt.Y(
    "cost_per_checkout:Q",
    title="Spending per checkout",
    scale=alt.Scale(domain=[0, 2.5]),
    axis=alt.Axis(values=[0, 0.5, 1, 1.5, 2, 2.5], labelExpr=USD),
)

by_measure = dict(tuple(cost.groupby("measure")))
first = by_measure["Print, per first checkout"]
upper = by_measure["Digital books, all electronic spending (upper bound)"]
overdrive = by_measure["Digital books, OverDrive spending"]
renewals = by_measure["Print, per checkout including renewals"]

first_line = alt.Chart(first).mark_line(strokeWidth=2).encode(x=x, y=y, color=color)
upper_line = alt.Chart(upper).mark_line(strokeWidth=2, strokeDash=[5, 4]).encode(x=x, y=y, color=color)
overdrive_dots = alt.Chart(overdrive).mark_point(filled=True, size=80, opacity=1, stroke=SURFACE, strokeWidth=2)
overdrive_dots = overdrive_dots.encode(x=x, y=y, color=color)
renewals_dot = alt.Chart(renewals).mark_point(filled=False, size=80, strokeWidth=2, opacity=1)
renewals_dot = renewals_dot.encode(x=x, y=y, color=color)

print_2023 = first.set_index("year").at[2023, "cost_per_checkout"]
digital_2023 = overdrive.set_index("year").at[2023, "cost_per_checkout"]
heading = "Per first checkout, print now costs more than digital books"
subtitle = [
    f"Materials spending divided by checkouts, 2016 to 2024. In 2023: print ${print_2023:.2f} per first checkout, "
    f"digital books ${digital_2023:.2f}.",
    "Dashed: all electronic spending. Dots: OverDrive spending. Ring: print with renewals.",
]
q2b = first_line + upper_line + overdrive_dots + renewals_dot
q2b.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# It shows print becoming dearer per first checkout as checkouts fell. But it is cluttered: the
# 2020 spike dominates the scale, and the estimate, the upper bound, and the renewals measure all
# need explaining.
#
# **2023 in dollars.** One year, three bars:

# %%
names = {
    "Print, per checkout including renewals": "Print, counting renewals",
    "Digital books, OverDrive spending": "Digital books (e-books and e-audiobooks)",
    "Print, per first checkout": "Print, first checkouts only",
}
bars_2023 = cost[(cost["year"] == 2023) & cost["measure"].isin(names)].copy()
bars_2023["row"] = bars_2023["measure"].map(names)
bars_2023["label"] = bars_2023["cost_per_checkout"].map("${:.2f}".format)

axis = alt.Axis(labelLimit=320, labelFontSize=12, labelColor=INK, domain=False, ticks=False)
y = alt.Y("row:N", sort=bars_2023.sort_values("cost_per_checkout")["row"].tolist(), title=None, axis=axis)
x = alt.X("cost_per_checkout:Q", axis=None, scale=alt.Scale(domain=[0, 1.4]))
color = alt.Color("group:N", scale=alt.Scale(domain=domain, range=[FORMAT_COLORS["Print"], DIGITAL]), legend=None)
bars = alt.Chart(bars_2023).mark_bar(size=22, cornerRadiusEnd=4).encode(x=x, y=y, color=color)
text = alt.Chart(bars_2023).mark_text(align="left", dx=6, fontSize=12, color=INK)

heading = f"In 2023, a digital book checkout cost ${digital_2023:.2f}, between print's two measures"
subtitle = "Materials spending per checkout, 2023. For print it depends on whether renewals count as checkouts."
q2c = bars + text.encode(x="cost_per_checkout:Q", y=y, text="label:N")
q2c.properties(width=360, height=alt.Step(44), title=title(heading, subtitle))

# %% [markdown]
# The simplest: real dollars, with print's two measures on either side of digital. One year only,
# and it does not show why the result is surprising, which takes the prices per copy.
#
# **Choice:** the multiples for the presentation, since they carry the twist the story turns on,
# with the 2023 bars as a fallback if the multiples prove hard to read. The trend stays for
# questions.

# %% [markdown]
# ## Summary
#
# - **Cost:** a digital copy costs 4.8 to 7.3 times a print copy, but per checkout digital books cost
#   about the same as print, and holds account for half or more of digital spending.
