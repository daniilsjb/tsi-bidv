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
# # Data Quality
#
# A check of the cleaned data against the other sources:
#
# - **Step 6:** monthly checkouts of print books, e-books, and e-audiobooks, cleaned.
# - **Steps 3-5:** the raw monthly totals, the physical checkout log, and the library's rows from the
#   Public Libraries Survey.
# - **The library's publications:** published totals, spending, and dates, entered by hand.
#
# The aim is to learn how far the data can be trusted and what the analysis has to allow for. Each
# section ends with what its finding means for the analysis.

# %%
import altair as alt
import pandas as pd

from spl.config import EXTERNAL_DIR, PROCESSED_DIR, RAW_DIR
from spl.socrata import soql_csv

_ = alt.renderers.enable("png")

# %% [markdown]
# ## 1. Two spellings of the digital formats
#
# The initial exploration found `Ebook` and `Audiobook` next to `EBOOK` and `AUDIOBOOK` in 2024 and
# 2025. Monthly totals for each spelling from the raw monthly download (step 3), around the months
# where the mixed-case ones appear:

# %%
text = {"materialtype": str, "checkouttype": str, "usageclass": str}
monthly_raw = pd.read_csv(RAW_DIR / "checkouts_by_month.csv", dtype=text, keep_default_na=False)

spellings = ["EBOOK", "Ebook", "AUDIOBOOK", "Audiobook"]
digital_raw = monthly_raw[monthly_raw["materialtype"].isin(spellings)]
totals = digital_raw.groupby(["checkoutyear", "checkoutmonth", "materialtype"])["total_checkouts"].sum()
by_spelling = totals.unstack()
by_spelling.loc[[(2024, 4), (2024, 5), (2024, 6), (2024, 7), (2025, 7), (2025, 8), (2025, 9)], spellings]

# %% [markdown]
# The mixed-case spellings appear in May-June 2024 and August 2025 only, and in those months they
# replace the upper-case ones instead of appearing alongside them. They are the same formats recorded
# under a second spelling, so step 6 merges them; without the merge, three months of digital checkouts
# would drop out of the series. Step 6 also asserts that the two spellings never share a month, so the
# merge cannot count anything twice.

# %% [markdown]
# ## 2. Is October a typical month?
#
# The title-level files cover October only. October's share of each year's checkouts, from the cleaned
# monthly series (step 6):

# %%
clean = pd.read_csv(PROCESSED_DIR / "book_checkouts_by_month.csv", parse_dates=["date"])
full_years = clean[clean["year"] <= 2025]
annual = full_years.pivot_table(index="year", columns="format", values="checkouts", aggfunc="sum")

october = full_years[full_years["month"] == 10]
october = october.pivot_table(index="year", columns="format", values="checkouts")
(october / annual).map("{:.1%}".format)

# %% [markdown]
# For the digital formats October is steady, at 7.9-9.2% of the year. For print it ranges from 7.3%
# (2020, still partly closed) to 10.8% (2021, reopening), so October is not typical in the years of
# the shocks. Trends therefore come from the monthly series, which covers every month, and the October
# files are kept for questions that need individual titles.

# %% [markdown]
# ## 3. Does the dataset match the library's published totals?
#
# The library publishes yearly checkouts in its statistical summaries, levy reports, and blog. Its
# figures are rounded to 0.1 million or to whole percentages, so a match means "within the published
# rounding".

# %%
published = pd.read_csv(EXTERNAL_DIR / "spl_published.csv", dtype={"period": str})
published = published.set_index(["period", "metric"])["value"]
digital = annual["E-book"] + annual["E-audiobook"]

rows = {
    "E-books and e-audiobooks, 2023": (digital[2023], published["2023", "checkouts_digital_books"]),
    "E-books and e-audiobooks, 2024": (digital[2024], published["2024", "checkouts_digital_books"]),
    "E-books and e-audiobooks, 2025": (digital[2025], published["2025", "checkouts_digital_books"]),
    "Print books, 2023": (annual.at[2023, "Print"], published["2023", "checkouts_print"]),
    "Print books, 2025": (annual.at[2025, "Print"], published["2025", "checkouts_print"]),
}
comparison = pd.DataFrame.from_dict(rows, orient="index", columns=["dataset", "published"])
comparison["ratio"] = (comparison["dataset"] / comparison["published"]).round(2)
comparison

# %% [markdown]
# Digital checkouts match in all three years. Print does not: the dataset has 2.9 million print
# checkouts in 2023, against 4.7 million published. The gap is large enough to change the picture,
# since the digital share of book checkouts would be 65% in 2023 by this dataset but 54% by the
# published figures.
#
# The library also publishes the e-audiobook share of digital checkouts for two years:

# %%
shares = {
    "dataset": (annual["E-audiobook"] / digital)[[2021, 2025]],
    "published": [published[str(year), "eaudiobook_share_of_digital_books"] for year in (2021, 2025)],
}
pd.DataFrame(shares).round(3)

# %% [markdown]
# The shares are close but not always within rounding: 48.8% against a published 49% in 2025, but
# 38.4% against 37% in 2021. The library may have used a different scope for 2021.

# %% [markdown]
# ## 4. Why print does not match: renewals
#
# Two other sources count physical checkouts. The physical checkout log (step 4) states that it
# excludes renewals, and the survey's physical circulation (`PHYSCIR`) includes them. Both cover all
# physical items, not only books, so they are compared with the dataset's physical total:

# %%
survey = pd.read_csv(PROCESSED_DIR / "pls_seattle.csv").set_index("fiscal_year")
physical_log = pd.read_csv(RAW_DIR / "physical_log_by_year.csv").set_index("checkoutyear")["n_checkouts"]

physical_rows = monthly_raw[monthly_raw["usageclass"] == "Physical"]
physical = physical_rows.groupby("checkoutyear")["total_checkouts"].sum()
sources = {"dataset": physical, "log, no renewals": physical_log, "survey, with renewals": survey["PHYSCIR"]}
renewals = pd.DataFrame(sources).loc[2016:2025]
renewals["vs log"] = (renewals["dataset"] / renewals["log, no renewals"]).round(2)
renewals["vs survey"] = (renewals["dataset"] / renewals["survey, with renewals"]).round(2)
renewals

# %% [markdown]
# The dataset is within 1-5% of the no-renewals log in every year except 2024 (8%), and only 62-78% of
# the survey's renewal-inclusive figure. So Checkouts by Title most likely counts first checkouts and
# leaves out renewals, like the log. The share of renewals also changed: the dataset was about 75% of
# the survey's figure before 2021 and 62-66% from 2021, so no single factor converts one definition
# into the other.
#
# For the analysis, print is counted as first checkouts, the definition this dataset supports month by
# month. Where the comparison between print and digital matters, the library's renewal-inclusive print
# figures are shown next to it.

# %% [markdown]
# ## 5. Spending
#
# The survey is the only yearly source of spending by format. Its flags show whether the library
# reported a value or IMLS estimated it:

# %%
spending = ["TOTEXPCO", "PRMATEXP", "ELMATEXP", "OTHMATEX", "F_PRMATX", "F_ELMATX", "F_OTMATX"]
survey[spending]

# %% [markdown]
# Every spending value was reported by the library (`R_` flags), none estimated. Two checks against
# the library's own figures:

# %%
holds_spend = pd.Series({year: published[str(year), "overdrive_holds_spend"] for year in (2023, 2024)})
holds_share = pd.Series({year: published[str(year), "overdrive_holds_share"] for year in (2023, 2024)})
overdrive = (holds_spend / holds_share).round().astype(int)
spend = {
    "implied OverDrive": overdrive,
    "survey electronic": survey.loc[[2023, 2024], "ELMATEXP"],
}
electronic = pd.DataFrame(spend)
electronic["share"] = (electronic["implied OverDrive"] / electronic["survey electronic"]).round(2)
electronic

# %% [markdown]
# - The library reports how much it spent on OverDrive holds and what share of its OverDrive spending
#   that was, which implies total OverDrive spending of about $4.8 million in both years. That is
#   71-75% of the survey's electronic spending, which also pays for databases, streaming video, and
#   other e-content. Electronic spending is therefore an upper bound on spending for e-books and
#   e-audiobooks.
# - The survey's 2023 collection spending ($10.29 million) is 96% of the library's 2023
#   books-and-materials budget ($10.7 million), so the two sources agree on the size of the budget.
#
# The survey's circulation figures are less reliable than its spending:

# %%
circulation = {
    "Survey electronic circulation, 2024": survey.at[2024, "ELMATCIR"],
    "Library's published e-materials checkouts, 2024": published["2024", "checkouts_e_materials"],
}
pd.Series(circulation).astype(int)

# %% [markdown]
# The two disagree by about 2 million checkouts, so only the survey's spending columns are used.

# %% [markdown]
# ## 6. Unusual months
#
# A month is flagged when its checkouts are at least 15% below the average of the months either side.
# The same ratio for the number of title rows helps tell a drop in borrowing from a drop in titles.

# %%
flagged = clean.sort_values(["format", "date"]).copy()
for column in ("checkouts", "n_rows"):
    by_format = flagged.groupby("format")[column]
    neighbors = (by_format.shift(1) + by_format.shift(-1)) / 2
    flagged[f"{column}_vs_neighbors"] = (flagged[column] / neighbors).round(2)

flagged = flagged[flagged["checkouts_vs_neighbors"] < 0.85].sort_values(["date", "format"])
flagged[["date", "format", "checkouts", "checkouts_vs_neighbors", "n_rows_vs_neighbors"]]

# %% [markdown]
# Most flagged months fall in two known events: the closures of March-December 2020, and the
# cyberattack of late May 2024, which took e-books offline for almost three weeks. Print in December
# 2021 and December 2022 may be partly seasonal, since December is usually a low month for print. One
# month has no known cause: e-audiobooks in April 2022, 26% below their neighbors with fewer title
# rows too, while e-books that month were normal.

# %%
lines = alt.Chart(clean, title="Monthly checkouts by format (circled: e-audiobooks, April 2022)").mark_line()
lines = lines.encode(
    x=alt.X("date:T", title=None),
    y=alt.Y("checkouts:Q", title="Checkouts"),
    color=alt.Color("format:N", title=None, sort=["Print", "E-book", "E-audiobook"]),
)

april_2022 = clean[(clean["format"] == "E-audiobook") & (clean["date"] == "2022-04-01")]
circle = alt.Chart(april_2022).mark_point(size=300, color="black").encode(x="date:T", y="checkouts:Q")

(lines + circle).properties(width=640, height=260)

# %% [markdown]
# ### 6.1 April 2022 e-audiobooks
#
# If the drop came from a few publishers' titles going missing, it would be concentrated in those
# publishers. If it hit the whole service, it would be spread evenly. Checkouts by publisher for
# March-May 2022, from the API:

# %%
by_publisher_path = RAW_DIR / "checkouts_2022_m03-05_by_publisher.csv"
if not by_publisher_path.exists():
    params = {
        "$select": "materialtype, checkoutmonth, publisher, sum(checkouts) AS total_checkouts, count(*) AS n_rows",
        "$where": "checkoutyear = 2022 AND checkoutmonth in (3, 4, 5) AND materialtype in ('AUDIOBOOK', 'EBOOK')",
        "$group": "materialtype, checkoutmonth, publisher",
        "$limit": 50_000,
    }
    soql_csv(params).to_csv(by_publisher_path, index=False)

raw_by_publisher = pd.read_csv(by_publisher_path, dtype={"publisher": str}, keep_default_na=False)
totals = raw_by_publisher.groupby(["materialtype", "publisher", "checkoutmonth"])["total_checkouts"].sum()
by_publisher = totals.unstack(fill_value=0)
by_publisher.columns = ["march", "april", "may"]
by_publisher["expected"] = (by_publisher["march"] + by_publisher["may"]) / 2
by_publisher["april_vs_expected"] = by_publisher["april"] / by_publisher["expected"]

large = by_publisher[by_publisher["expected"] >= 1000]
large.groupby("materialtype")["april_vs_expected"].describe()[["count", "25%", "50%", "75%"]].round(2)

# %%
audiobooks = by_publisher.loc["AUDIOBOOK"]
vanished = audiobooks[(audiobooks["april"] == 0) & (audiobooks["march"] > 0) & (audiobooks["may"] > 0)]
print(f"E-audiobook publishers with checkouts in March and May but none in April: {len(vanished)}")
print(f"Expected checkouts from them: {vanished['expected'].sum():,.0f}")

# %% [markdown]
# The drop is broad. The large e-audiobook publishers were at a median of 74% of their March-May
# average in April, with the middle half between 72% and 77%, while large e-book publishers were at
# 98%. No large publisher disappeared; the 12 that did were small, with 32 expected checkouts between
# them. The pattern fits part of the month's e-audiobook checkouts going unrecorded, or a problem
# affecting e-audiobooks only, and the data cannot tell these apart. April 2022 is kept as recorded
# and marked wherever monthly e-audiobook values are shown. Its effect on the 2022 total is about 2%,
# and no growth rate starts or ends in 2022.

# %% [markdown]
# ## Summary
#
# - **Formats:** the mixed-case spellings are merged with the upper-case ones (step 6).
# - **Trends:** from the monthly series. October is not typical for print in the years of the
#   shocks, so the October files are used only where individual titles are needed.
# - **Print:** counted as first checkouts. The library's renewal-inclusive figures, about 60% higher,
#   are shown next to it wherever print is compared with digital.
# - **Spending:** from the survey, whose values are all reported by the library. Electronic spending
#   is an upper bound for e-books and e-audiobooks. The survey's circulation figures are not used.
# - **Unusual months:** explained by the 2020 closures and the 2024 cyberattack, except April 2022
#   e-audiobooks, which are kept as recorded and marked.
