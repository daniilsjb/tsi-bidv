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
# # Initial Exploration
#
# A first look at the two downloads:
#
# - **Step 1:** total checkouts by year and material type since 2016, summed on the server.
# - **Step 2:** every title row for October 2016-2025, for print books, e-books, and e-audiobooks.
#
# The aim is to learn what the data contains and what it would need before any analysis: cleaning,
# missing values, and preprocessing.

# %%
import altair as alt
import pandas as pd

from spl.config import RAW_DIR

_ = alt.renderers.enable("png")

# %% [markdown]
# ## 1. Material types
#
# The yearly summary has one row per year and material type.

# %%
by_type = pd.read_csv(RAW_DIR / "checkouts_by_year_materialtype.csv")
totals = by_type.groupby("materialtype")["total_checkouts"].sum().sort_values(ascending=False)
years = by_type["checkoutyear"]
print(f"{by_type['materialtype'].nunique()} material types, {years.min()}-{years.max()}")
(totals / totals.sum()).head(10).map("{:.1%}".format)

# %% [markdown]
# Print books (`BOOK`), e-books (`EBOOK`), and e-audiobooks (`AUDIOBOOK`) together account for most
# checkouts. Video and sound discs come next, and the other types are small. Two things stand out
# in the list of types:

# %%
odd = by_type[by_type["materialtype"].isin(["Ebook", "Audiobook", "BOOK, ER"])]
odd.pivot_table(index="materialtype", columns="checkoutyear", values="total_checkouts", aggfunc="sum")

# %% [markdown]
# - `Ebook` and `Audiobook`, in mixed case, appear only in 2024 and 2025, next to the upper-case
#   types. They look like the same formats under a second spelling, which a filter on the upper-case
#   names would silently drop.
# - `BOOK, ER` has 7 checkouts in total, too few to matter.

# %% [markdown]
# Merging the two spellings gives yearly checkouts for the three book formats:

# %%
books = by_type.assign(materialtype=by_type["materialtype"].str.upper())
books = books[books["materialtype"].isin(["BOOK", "EBOOK", "AUDIOBOOK"])]
books = books.groupby(["checkoutyear", "materialtype"], as_index=False)["total_checkouts"].sum()

title = "Checkouts per year by book format (2026 is a partial year)"
chart = alt.Chart(books, title=title).mark_line(point=True)
chart.encode(
    x=alt.X("checkoutyear:O", title=None),
    y=alt.Y("total_checkouts:Q", title="Checkouts"),
    color=alt.Color("materialtype:N", title="Material type"),
).properties(width=560, height=260)

# %% [markdown]
# The picture is a clear shift: print was steady at about
# 3.9 million a year until 2019, collapsed in 2020 (the year branches closed), and has not come back,
# while e-books and e-audiobooks kept growing. Print dips again in 2024. 2026 only runs part of the
# year, so it cannot be compared with full years as it is.

# %% [markdown]
# ## 2. The October title rows
#
# Each row is one title, in one format, in one month, with its number of checkouts. The ten files are
# read into one table:

# %%
paths = sorted(RAW_DIR.glob("checkouts_*_m10.parquet"))
october = pd.concat([pd.read_parquet(path) for path in paths], ignore_index=True)
print(f"{len(october):,} rows, {october['checkouts'].sum():,} checkouts")
october.dtypes

# %% [markdown]
# Only the counts are numbers; every other column is kept as published text. Rows and checkouts per
# year and format:

# %%
october.pivot_table(index="checkoutyear", columns="materialtype", values="checkouts", aggfunc=["size", "sum"])

# %% [markdown]
# October holds about 170,000-210,000 title rows a year. Every row in these files is in upper case,
# so the mixed-case spellings do not affect October. The row counts confirm the 2020 closure: print
# fell from about 100,000 titles in October 2019 to 45,000 in October 2020.
#
# Two columns describe where a checkout was recorded:

# %%
pd.crosstab(october["usageclass"], october["checkouttype"])

# %% [markdown]
# They carry no extra information for books: every digital row comes from OverDrive and every physical
# row from Horizon, the library's catalog system.

# %% [markdown]
# ## 3. Missing values
#
# The share of empty values in each column:

# %%
october.isna().mean().map("{:.1%}".format)

# %% [markdown]
# Only ISBN has a large gap. Creator, subjects, publisher, and publication year are missing for under
# 3% of rows. The ISBN gap by year:

# %%
isbn_missing = october["isbn"].isna()
isbn_missing.groupby(october["checkoutyear"]).mean().map("{:.1%}".format)

# %% [markdown]
# The gap is not random: ISBN is empty for every row from 2016 to 2021 and for about 1% from 2022, so
# it cannot link titles across the whole period.

# %% [markdown]
# ## 4. Text fields
#
# Publication year is stored as text. How many values are plain four-digit years?

# %%
year_text = october["publicationyear"].dropna()
not_plain = ~year_text.str.fullmatch(r"\d{4}")
print(f"{not_plain.mean():.0%} are not a plain four-digit year")
year_text[not_plain].value_counts().head(8)

# %% [markdown]
# About half are not. Nine in ten of those are a year with catalog punctuation, a trailing period or
# square brackets, and most of the others add a copyright mark ("c2012."). The year has to be parsed
# out of the text.
#
# Print and digital records also follow different conventions, so the same book does not look the
# same in both formats:

# %%
for material in ["BOOK", "EBOOK"]:
    sample = october[october["materialtype"] == material].iloc[0]
    print(f"{material}\n  title:    {sample['title']}\n  subjects: {sample['subjects']}\n")

# %% [markdown]
# Print titles carry a statement of responsibility ("/ Ward Just."), and print subjects are library
# subject headings, while digital titles are plain and digital subjects are broad OverDrive
# categories. Matching a book across formats would need normalized titles and creators.

# %% [markdown]
# ## 5. Checkouts per title
#
# The distribution of checkouts per title row, by format:

# %%
october.groupby("materialtype")["checkouts"].describe(percentiles=[0.5, 0.9, 0.99])

# %% [markdown]
# Most titles are borrowed once or twice in the month, while a few are borrowed hundreds of times, so
# demand is concentrated in a small number of titles. E-audiobooks have the highest mean and the
# longest upper tail (99th percentile).

# %% [markdown]
# ## Summary
#
# - **Cleaning:** the mixed-case `Ebook` and `Audiobook` types (2024-2025) need merging with the
#   upper-case ones before any yearly comparison. `BOOK, ER` can be left out.
# - **Missing values:** ISBN is unusable before 2022. Other gaps are small.
# - **Preprocessing:** publication years need parsing from text, and titles need normalizing to link
#   a book across formats.
# - **Characteristics:** a strong shift from print to digital, a deep break in 2020, a partial 2026,
#   and demand concentrated in a few titles.
# - **Open questions:** whether October is typical of the whole year, what happened to print in 2024,
#   and whether these totals match what the library publishes.
