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
# # Story Exploration
#
# A search of the data for findings that could carry a story about how Seattle borrows books. It
# draws on:
#
# - **Step 2:** the October title rows, one complete month a year from 2016 to 2025.
# - **Step 5:** Seattle's rows from the Public Libraries Survey.
# - **Step 6:** monthly checkouts of print books, e-books, and e-audiobooks, cleaned.
# - **Steps 7 and 9:** growth rates and 12-month totals (`q1_growth.csv`, `q1_rolling12.csv`), and
#   the concentration measures (`q3_concentration.csv`).
# - **The library's publications:** published totals, holds, prices, and spending.
#
# The aim is to find which findings can carry the story and to check each one against the data.

# %%
import calendar
import re
import unicodedata
from itertools import combinations, permutations

import altair as alt
import duckdb
import numpy as np
import pandas as pd

from spl.config import PROCESSED_DIR, RAW_DIR
from spl.data import FORMATS, MATERIALS, annual, cagr, monthly, published, survey
from spl.plots import K_LABELS, format_scale, title

_ = alt.renderers.enable("png")

W, H = 620, 260
DIGITAL_FORMATS = ["E-book", "E-audiobook"]
KIDS = "children's/YA"

# %% [markdown]
# ## 1. Data and definitions
#
# The formats are defined as in steps 6 and 9:
#
# | Format      | `materialtype` (upper-cased) | Usage class | Vendor    |
# | ----------- | ---------------------------- | ----------- | --------- |
# | Print       | `BOOK`                       | Physical    | Horizon   |
# | E-book      | `EBOOK`                      | Digital     | OverDrive |
# | E-audiobook | `AUDIOBOOK`                  | Digital     | OverDrive |
#
# Upper-casing merges the `Ebook` and `Audiobook` spellings of 2024 and 2025 into the usual ones.
# Throughout this notebook:
#
# - Print counts first checkouts only, without renewals. Where print is compared with digital, the
#   library's published print total, which includes renewals, is shown alongside.
# - Trends come from the cleaned monthly series, January 2016 to August 2026. Title-level work uses
#   the October title rows only.
# - A title in the October rows is a catalog record, not a work: one book can have several records.
# - The 2024 cyberattack disrupted May to July 2024, and April 2022 e-audiobooks look under-recorded.
#
# The checks below confirm the usage classes and vendors in the table (so no `AUDIOBOOK` row is
# physical), and that every October's title rows add up to the monthly series.

# %%
months = monthly()
wide = months.pivot_table(index="date", columns="format", values="checkouts", aggfunc="sum")[FORMATS]
wide["Digital"] = wide["E-book"] + wide["E-audiobook"]

yearly = annual()
yearly["Digital"] = yearly["E-book"] + yearly["E-audiobook"]
yearly["Total"] = yearly[FORMATS].sum(axis=1)

pub = published()
pls = survey()
growth = pd.read_csv(PROCESSED_DIR / "q1_growth.csv")
rolling_file = pd.read_csv(PROCESSED_DIR / "q1_rolling12.csv", parse_dates=["date"])
concentration = pd.read_csv(PROCESSED_DIR / "q3_concentration.csv")

files = [str(path) for path in sorted(RAW_DIR.glob("checkouts_*_m10.parquet"))]
query = f"""
    SELECT checkoutyear AS year, upper(materialtype) AS material, usageclass, checkouttype, row_id,
           title, creator, subjects, publisher, publicationyear, checkouts
    FROM read_parquet({files})
    WHERE upper(materialtype) IN ('BOOK', 'EBOOK', 'AUDIOBOOK')
"""
titles = duckdb.sql(query).df()
titles["format"] = titles["material"].map(MATERIALS)

# %%
october = months[months["month"] == 10].set_index(["year", "format"])["checkouts"]
title_totals = titles.groupby(["year", "format"])["checkouts"].sum()
kinds = titles.groupby("format")[["usageclass", "checkouttype"]].agg(lambda s: ", ".join(sorted(s.unique())))

assert wide.index.min() == pd.Timestamp("2016-01-01") and wide.index.max() == pd.Timestamp("2026-08-01")
assert len(wide) == 128, "the monthly series should have no gaps"
assert kinds.loc["Print", "usageclass"] == "Physical" and kinds.loc["E-audiobook", "usageclass"] == "Digital"
assert title_totals.eq(october.reindex(title_totals.index)).all(), "October title rows must match the monthly series"
assert titles["row_id"].is_unique

print(f"{len(files)} October files, {len(titles):,} title rows; every October total matches the monthly series")
kinds


# %% [markdown]
# Two display helpers: one formats the columns of a table, the other lists single values with labels.


# %%
def formatted(table: pd.DataFrame, formats: dict) -> pd.DataFrame:
    """The table with the named columns as text in the given formats, blank where a value is missing."""
    result = table.copy()
    for column, spec in formats.items():
        result[column] = table[column].map(lambda value, spec=spec: "" if pd.isna(value) else spec.format(value))

    return result


def labeled(rows: list[tuple[str, float, str]]) -> pd.Series:
    """The values as a labeled column, each formatted by its own format string."""
    return pd.Series({label: spec.format(value) for label, value, spec in rows}, name="value")


# %% [markdown]
# ## 2. Crossovers: when did digital overtake print?
#
# The monthly series and the 12-month totals (a total labeled December 2019 covers January to
# December 2019) are compared format against format. For each pair the table gives the first month
# the challenger was ahead, how often the lead changed hands, and the month its current lead began.
# The 2020 closures should produce an artificial early crossover, so the start of the current lead is
# the more honest date.


# %%
def crossings(challenger: pd.Series, base: pd.Series) -> dict:
    """When the challenger first led the base, how often the lead changed hands, and when its current lead began."""
    ahead = challenger > base
    changes = ahead[ahead.ne(ahead.shift(fill_value=ahead.iloc[0]))]

    first = f"{ahead.idxmax():%b %Y}" if ahead.any() else "never"
    since = "not ahead now"
    if ahead.iloc[-1]:
        since = f"{changes.index[-1] if len(changes) else ahead.index[0]:%b %Y}"
    events = ", ".join(f"{month:%b %Y} {'ahead' if lead else 'behind'}" for month, lead in changes.items())

    return {"first ahead": first, "changes": len(changes), "lead since": since, "events": events}


roll = wide.rolling(12).sum().dropna()
step_7 = rolling_file.pivot_table(index="date", columns="format", values="rolling_12m")[FORMATS]
assert np.allclose(step_7.loc[roll.index], roll[FORMATS]), "12-month totals differ from q1_rolling12.csv"

pairs = [("E-book", "Print"), ("E-audiobook", "Print"), ("Digital", "Print"), ("E-audiobook", "E-book")]
series = {"Monthly": wide, "12 months": roll}
rows = []
for kind, s in series.items():
    for a, b in pairs:
        rows.append({"series": kind, "challenger": a, "base": b, **crossings(s[a], s[b])})

cross = pd.DataFrame(rows).set_index(["series", "challenger", "base"])
cross

# %% [markdown]
# How many months of each year each challenger had more checkouts than print, and the calendar years:

# %%
challengers = wide[["E-book", "E-audiobook", "Digital"]]
months_ahead = challengers.gt(wide["Print"], axis=0).groupby(wide.index.year).sum()
months_ahead["months in data"] = wide.groupby(wide.index.year).size()
months_ahead

# %%
years_ahead = yearly[["E-book", "E-audiobook", "Digital"]].gt(yearly["Print"], axis=0)
yearly[["Print", "E-book", "E-audiobook", "Digital"]].join(years_ahead.add_suffix(" ahead"))

# %% [markdown]
# The same question with print counted the library's way, renewals included. The library publishes
# that figure for 2023 and 2025 only. The second table projects when each digital format would pass
# renewal-inclusive print if the 2025 levels kept growing at the observed rates: the central case
# uses the 2023-2025 rates (with the published print rate), the other the January-August 2026 rates.

# %%
spl_print = pd.Series({year: pub[str(year), "checkouts_print"] for year in [2023, 2025]})

first_print = yearly.loc[spl_print.index, "Print"]
renewals = pd.DataFrame({"print with renewals": spl_print, "print first checkouts": first_print})
renewals["renewal multiplier"] = renewals["print with renewals"] / renewals["print first checkouts"]
against_print = yearly.loc[spl_print.index, ["E-book", "E-audiobook", "Digital"]].div(spl_print, axis=0)
renewals = renewals.join(against_print.add_suffix(" / print"))

counts_spec = {"print with renewals": "{:,.0f}", "print first checkouts": "{:,}", "renewal multiplier": "{:.2f}"}
shares_spec = {f"{column} / print": "{:.0%}" for column in ["E-book", "E-audiobook", "Digital"]}
formatted(renewals, counts_spec | shares_spec)


# %%
def years_to_pass(level: float, base_level: float, rate: float, base_rate: float) -> float:
    """Years until a level growing at rate passes a base level growing at base_rate."""
    return np.log(base_level / level) / np.log((1 + rate) / (1 + base_rate))


rates = growth.pivot_table(index="window", columns="format", values="rate", sort=False)
recent = rates.loc["Recent, 2023 to 2025 (skips 2024)"]
latest = rates.loc["Latest, Jan-Aug 2026 vs Jan-Aug 2025"]
spl_print_rate = cagr(spl_print[2023], spl_print[2025], 2)

scenarios = {"Central": (recent, spl_print_rate), "2026 rates": (latest, latest["Print"])}
levels = yearly.loc[2025, DIGITAL_FORMATS]
passing = {name: years_to_pass(levels, spl_print[2025], r[DIGITAL_FORMATS], p) for name, (r, p) in scenarios.items()}
projection = pd.DataFrame(passing).T
passing_year = 2025 + np.ceil(projection).astype(int)
assert passing_year["E-audiobook"].between(2027, 2033).all(), "e-audiobooks should pass print inside the levy period"

print_rates = pd.Series({"Central": spl_print_rate, "2026 rates": latest["Print"]})
projection = projection.join(passing_year.add_suffix(" passes in")).assign(**{"print rate": print_rates})
formatted(projection, {"E-book": "{:.1f}", "E-audiobook": "{:.1f}", "print rate": "{:+.2%}"})

# %% [markdown]
# Month by month, e-books and e-audiobooks first out-borrowed print in April 2020, when the branches
# were closed, and digital combined in December 2019. Their current leads began in May 2023, May
# 2024, and March 2020. On 12-month totals, digital passed print in the 12 months to April 2020 and
# has stayed ahead; e-books passed it in the 12 months to July 2020 and e-audiobooks in the 12 months
# to November 2020, and for each of them the lead changed hands three times in all.
#
# With renewals counted, print had 4,300,000 checkouts in 2025, and neither digital format alone has
# overtaken it: e-books were 72% and e-audiobooks 69% of print, while digital combined was 141% (117%
# in 2023). At the observed rates, e-audiobooks would pass renewal-inclusive print in 2028 (central
# case) or 2027 (2026 rates), inside the 2027-2033 levy period.
#
# The monthly crossover of digital combined in December 2019 came before the pandemic. The months
# around it, and print in each month against its 2019 monthly average:

# %%
around = wide.loc["2019-11":"2020-02", ["Print", "E-book", "E-audiobook", "Digital"]].copy()
around["print / 2019 average"] = around["Print"] / wide.loc["2019", "Print"].mean()

checkouts_spec = {column: "{:,}" for column in ["Print", "E-book", "E-audiobook", "Digital"]}
formatted(around, checkouts_spec | {"print / 2019 average": "{:.0%}"})

# %% [markdown]
# **Reading.** In December 2019 digital combined had 308,176 checkouts against 295,736 for print. It
# fell back in January 2020 and has been ahead every month since March 2020. Print's December was 90%
# of its 2019 monthly average, so that first touch was seasonal rather than lasting, but it shows that
# the lines were already meeting before the closures. The first crossovers of the single formats are
# artifacts of the 2020 closures, when print fell to almost nothing, so for the story the 12-month
# crossovers and the current leads are the honest dates. Counted the library's way, with
# renewals, no single digital format has passed print yet: the moment an e-audiobook overtakes print
# is still ahead, and the projection puts it inside the levy period. That is a forward-looking beat
# ("the next crossover happens on your watch"), but it projects constant rates and must be labeled as
# a projection.

# %% [markdown]
# ## 3. "If the library lent 100 books..."
#
# The format mix of book checkouts as whole books out of 100, rounded by largest remainder so that
# each row adds up to exactly 100, with print counted both ways.


# %%
def per_100(values: pd.Series) -> pd.Series:
    """Whole-number shares out of 100, rounded by largest remainder so that they add up to exactly 100."""
    exact = values / values.sum() * 100
    whole = np.floor(exact).astype(int)
    largest = (exact - whole).sort_values(ascending=False, kind="stable").index[: 100 - whole.sum()]
    whole[largest] += 1

    return whole


first_checkouts = yearly.loc[[2016, 2019, 2023, 2025], FORMATS]
jan_aug_2026 = wide.loc["2026-01":"2026-08", FORMATS].sum().to_frame(2026).T
with_renewals = yearly.loc[spl_print.index, FORMATS].astype(float)
with_renewals["Print"] = spl_print
definitions = {
    "first checkouts": first_checkouts,
    "first checkouts, Jan-Aug": jan_aug_2026,
    "print with renewals": with_renewals,
}

hundred = pd.concat({name: table.apply(per_100, axis=1) for name, table in definitions.items()}, names=["print"])
shares = {name: table.div(table.sum(axis=1), axis=0) * 100 for name, table in definitions.items()}
exact = pd.concat(shares, names=["print"])

hundred.join(exact.round(1).add_suffix(", exact"))

# %%
ratios = pd.DataFrame(
    {
        "print per e-audiobook": yearly["Print"] / yearly["E-audiobook"],
        "print per e-book": yearly["Print"] / yearly["E-book"],
        "e-audiobook per e-book": yearly["E-audiobook"] / yearly["E-book"],
    }
).loc[[2016, 2019, 2023, 2025]]
ratios.index = ratios.index.astype(str)

per_eaudio = spl_print[2025] / yearly.at[2025, "E-audiobook"]
per_ebook = spl_print[2025] / yearly.at[2025, "E-book"]
ratios.loc["2025, print with renewals"] = [per_eaudio, per_ebook, np.nan]
formatted(ratios, {column: "{:.2f}" for column in ratios.columns})

# %% [markdown]
# **Reading.** Of every 100 books Seattle borrowed, 66 were print, 24 e-books, and 10 e-audiobooks in
# 2016; 54, 29, and 17 in 2019; 31, 35, and 34 in 2025; and 28, 35, and 37 in January-August 2026.
# Counting print renewals, 2025 becomes 41, 30, and 29. In 2016 print had 6.64 checkouts for every
# e-audiobook checkout; in 2025 it had 0.91, or 1.45 with renewals. It is the most intuitive way into
# the story: 100 books whose formats change from 2016 to 2025. It has to show both ways of counting
# print, since the print share is clearly higher with renewals, but the direction holds under both.

# %% [markdown]
# ## 4. The most borrowed titles of October 2025
#
# Which titles are the blockbusters, and are they the same in every format? Titles are cleaned for
# display: the statement of responsibility (`" / by ..."`), bracketed notes (`[large print]`),
# `(unabridged)`, and the subtitle after the first colon are dropped. The matching key is the cleaned
# main title (lower-cased, without accents, punctuation, or a leading article) plus the creator's
# surname: print records give creators as `Surname, Given, dates`, OverDrive records as
# `Given Surname`. Records with the same key in one format are summed into one work (e.g., several
# OverDrive editions of *Pride and Prejudice*). Concentration is given both per catalog record, as in
# step 9, and per merged work.

# %%
SUFFIXES = {"jr", "sr", "ii", "iii", "iv", "phd", "md", "dr"}
SMALL_WORDS = set("a an and as at but by for in nor of on or the to up with".split())
LIFE_DATES = re.compile(r"^(\d{4}-?(\d{4})?\.?|-?\d{4}\.?|approximately.*|active.*)$")


def strip_accents(text: str) -> str:
    """The text without accents."""
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))


def clean_title(raw: str) -> str:
    """The main title, without the statement of responsibility, bracketed notes, edition notes, or subtitle."""
    if not isinstance(raw, str):
        return ""
    text = re.sub(r"\s+/\s+.*$", "", raw)
    text = re.sub(r"\[[^\]]*\]", "", text)
    text = re.sub(r"\((?:un)?abridged\)", "", text, flags=re.I)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.split(r"\s*:\s*", text, maxsplit=1)[0]

    return re.sub(r"[\s:;,/.]+$", "", text).strip()


def title_key(raw: str) -> str:
    """The cleaned title lower-cased, without accents, punctuation, or a leading article."""
    text = strip_accents(clean_title(raw)).lower().replace("&", " and ")
    text = re.sub(r"[^a-z0-9 ]+", " ", text)
    text = re.sub(r"^(the|a|an) ", "", text.strip())

    return re.sub(r"\s+", " ", text).strip()


def name_tokens(creator: str) -> list[str]:
    """The surname alone for a "Surname, Given" record, otherwise every name word without suffixes."""
    if not isinstance(creator, str) or not creator.strip():
        return []
    text = strip_accents(creator).lower()
    if "," in text:
        return re.sub(r"[^a-z0-9 ]+", " ", text.split(",")[0]).split()[-1:]

    return [token for token in re.sub(r"[^a-z0-9 ]+", " ", text).split() if token not in SUFFIXES]


def surname(creator: str) -> str:
    """The creator's surname, lower-cased."""
    tokens = name_tokens(creator)

    return tokens[-1] if tokens else ""


def display_creator(creator: str) -> str:
    """The creator as "Given Surname", without life dates."""
    if not isinstance(creator, str) or not creator.strip():
        return ""
    if "," not in creator:
        return creator.strip()
    parts = [part.strip() for part in creator.split(",")]
    parts = [part for part in parts if part and not LIFE_DATES.match(part)]

    return f"{parts[1]} {parts[0]}" if len(parts) >= 2 else parts[0]


def title_case(text: str) -> str:
    """The title in title case: print records are in sentence case, OverDrive records already in title case."""
    words = text.split(" ")
    keep = [any(c.isupper() for c in w[1:]) or (i > 0 and w.lower() in SMALL_WORDS) for i, w in enumerate(words)]

    return " ".join(w if kept else w[:1].upper() + w[1:] for w, kept in zip(words, keep))


titles["title_clean"] = titles["title"].map(clean_title)
titles["tkey"] = titles["title"].map(title_key)
titles["surname"] = titles["creator"].map(surname)
titles["work_key"] = titles["tkey"] + "|" + titles["surname"]

sample = titles[titles["year"] == 2025].groupby("format").head(3)
sample[["format", "title", "title_clean", "creator", "work_key"]]


# %% [markdown]
# Records ranked within each October and format (ties broken by `row_id`, as in step 9), and works
# ranked the same way. The top 10 works of October 2025 in each format:


# %%
def merge_works(titles: pd.DataFrame) -> pd.DataFrame:
    """Catalog records summed into works, ranked by checkouts within each October and format."""
    ordered = titles.sort_values(["checkouts", "row_id"], ascending=[False, True])
    groups = ordered.groupby(["year", "format", "work_key"], sort=False)
    works = groups.agg(
        checkouts=("checkouts", "sum"),
        records=("row_id", "size"),
        title_clean=("title_clean", "first"),
        creator=("creator", "first"),
        tkey=("tkey", "first"),
    ).reset_index()

    order = ["year", "format", "checkouts", "title_clean"]
    works = works.sort_values(order, ascending=[True, True, False, True], ignore_index=True)
    by_group = works.groupby(["year", "format"])["checkouts"]
    works["rank"] = by_group.cumcount() + 1
    works["share"] = works["checkouts"] / by_group.transform("sum")
    works["creator_display"] = works["creator"].map(display_creator)
    works["title_display"] = works["title_clean"].map(title_case)

    return works


ranked = titles.sort_values(["year", "format", "checkouts", "row_id"], ascending=[True, True, False, True])
ranked = ranked.reset_index(drop=True)
by_group = ranked.groupby(["year", "format"])["checkouts"]
ranked["rank"] = by_group.cumcount() + 1
ranked["running"] = by_group.cumsum()
ranked["total"] = by_group.transform("sum")

works = merge_works(titles)
works_2025 = {f: works[(works["year"] == 2025) & (works["format"] == f)].reset_index(drop=True) for f in FORMATS}

shown = ["title_display", "creator_display", "checkouts", "records", "share"]
pd.concat({f: works_2025[f].head(10).set_index("rank")[shown] for f in FORMATS}, names=["format"])


# %% [markdown]
# The share of checkouts that goes to the top 10 and top 100 records and works, and to the top work:


# %%
def top_share(table: pd.DataFrame, n: int) -> pd.Series:
    """The share of checkouts in each October and format that goes to its n highest-ranked rows."""
    keys = ["year", "format"]
    top = table[table["rank"] <= n].groupby(keys)["checkouts"].sum()

    return top / table.groupby(keys)["checkouts"].sum()


conc = pd.DataFrame(
    {
        "records": ranked.groupby(["year", "format"]).size(),
        "works": works.groupby(["year", "format"]).size(),
        "top 10 records": top_share(ranked, 10),
        "top 100 records": top_share(ranked, 100),
        "top 10 works": top_share(works, 10),
        "top 100 works": top_share(works, 100),
        "top work": top_share(works, 1),
    }
)
conc = conc.loc[[2016, 2019, 2025]].reindex(FORMATS, level="format")

share_spec = {column: "{:.1%}" for column in conc.columns if column.startswith("top")}
formatted(conc, {"records": "{:,}", "works": "{:,}"} | share_spec)


# %% [markdown]
# In October 2025 the 10 most borrowed works took 1.4% of print, 1.7% of e-book, and 1.9% of
# e-audiobook checkouts, and the top 100 took 7.1%, 7.1%, and 9.5%. Counting catalog records instead
# of works changes little. Demand is spread thin in every format, a little less so for e-audiobooks.


# %% [markdown]
# ### 4.1 Do the same blockbusters top all three formats?
#
# Matching across formats uses the title key plus a creator check: the surname of a `Surname, Given`
# record must appear among the name words of the other record, which also handles name orders such
# as *Han Kang* against `Han, Kang`. Its reliability is assessed three ways: how often a top-100 work
# finds any partner, how many more partners a join on the title alone would find (homonyms, such as
# different books called *Abundance*), and how many records have no creator.


# %%
def creators_compatible(a: str, b: str) -> bool:
    """Whether two creator fields can name the same person."""
    tokens_a, tokens_b = name_tokens(a), name_tokens(b)
    if not tokens_a or not tokens_b:
        return False
    if isinstance(a, str) and "," in a:
        return tokens_a[-1] in tokens_b
    if isinstance(b, str) and "," in b:
        return tokens_b[-1] in tokens_a

    return tokens_a[-1] == tokens_b[-1]


def matched_pairs(left: pd.DataFrame, right: pd.DataFrame) -> pd.DataFrame:
    """Every pair of works from two formats with the same title key and compatible creators."""
    candidates = left.merge(right, on="tkey", suffixes=("_a", "_b"))
    same = [creators_compatible(a, b) for a, b in zip(candidates["creator_a"], candidates["creator_b"])]

    return candidates[np.array(same, dtype=bool)]


def partners(works: pd.DataFrame, other: pd.DataFrame) -> pd.DataFrame:
    """For each work, the best rank and total checkouts of its matches in another format, and any title match."""
    keys = works[["work_key", "tkey", "creator"]].drop_duplicates("work_key")
    found = matched_pairs(keys, other[["tkey", "creator", "rank", "checkouts"]])
    best = found.groupby("work_key").agg(rank=("rank", "min"), checkouts=("checkouts", "sum"))

    result = best.reindex(works["work_key"])
    result["checkouts"] = result["checkouts"].fillna(0).astype(int)
    result["title_match"] = works["tkey"].isin(other["tkey"]).to_numpy()

    return result


union = pd.concat([works_2025[f].head(10).assign(top_10_in=f) for f in FORMATS], ignore_index=True)
cross_titles = union[["title_display", "creator_display", "top_10_in"]].copy()
for f in FORMATS:
    match = partners(union, works_2025[f])
    cross_titles[f"{f} rank"] = match["rank"].to_numpy()
    cross_titles[f"{f} checkouts"] = match["checkouts"].to_numpy()

cross_titles.drop_duplicates(subset=["Print rank", "E-book rank", "E-audiobook rank", "title_display"])


# %%
def reliability(a: str, b: str) -> dict:
    """How many of format a's top 100 works find a partner in format b, by key and by title alone."""
    top = works_2025[a].head(100)
    match = partners(top, works_2025[b])
    key_match = match["rank"].notna().sum()
    title_match = match["title_match"].sum()
    no_creator = top["creator"].map(name_tokens).str.len().eq(0).sum()

    return {"from": a, "to": b, "key match": key_match, "title match": title_match, "no creator": no_creator}


rel = pd.DataFrame([reliability(a, b) for a, b in permutations(FORMATS, 2)]).set_index(["from", "to"])
rel


# %% [markdown]
# How many of one format's top 10 and top 100 are also in another's, the titles in all three top
# lists, and the rank correlation of checkouts for each format's top 500 against the same works in
# another format:


# %%
def overlap(a: str, b: str, n: int) -> int:
    """How many of format a's top n works are also in format b's top n."""
    match = partners(works_2025[a].head(n), works_2025[b])

    return int((match["rank"] <= n).sum())


def in_all_tops(n: int) -> list[str]:
    """The print top-n works that are also in the e-book and e-audiobook top n."""
    top = works_2025["Print"].head(n)
    in_ebook = partners(top, works_2025["E-book"])["rank"].le(n).to_numpy()
    in_eaudio = partners(top, works_2025["E-audiobook"])["rank"].le(n).to_numpy()

    return top.loc[in_ebook & in_eaudio, "title_display"].tolist()


def rank_correlation(a: str, b: str, n: int = 500) -> pd.Series:
    """Spearman correlation of checkouts between format a's top n works and their matches in format b."""
    top = works_2025[a].head(n)
    match = partners(top, works_2025[b])
    found = match["rank"].notna().to_numpy()
    both = pd.DataFrame({"a": top["checkouts"].to_numpy(), "b": match["checkouts"].to_numpy()})[found]

    return pd.Series({"rho": both.corr(method="spearman").at["a", "b"], "pairs": len(both)})


format_pairs = pd.MultiIndex.from_tuples(combinations(sorted(FORMATS), 2), names=["a", "b"])
counts_by_n = {f"top {n}": [overlap(a, b, n) for a, b in format_pairs] for n in [10, 100]}
overlaps = pd.DataFrame(counts_by_n, index=format_pairs)
overlaps.loc[("all three", ""), :] = [len(in_all_tops(10)), len(in_all_tops(100))]
overlaps.astype(int)

# %%
pd.Series(in_all_tops(100), name="in all three top 100s")

# %%
correlations = pd.DataFrame({(a, b): rank_correlation(a, b) for a, b in combinations(FORMATS, 2)}).T
correlations = correlations.rename_axis(["top 500 of", "matched in"])
formatted(correlations, {"rho": "{:.2f}", "pairs": "{:.0f}"})

# %% [markdown]
# The most borrowed titles differ by format: 1 of the e-book top 10 is in the print top 10, none of
# the e-audiobook top 10 is, and the e-book and e-audiobook top 10s share 1 title. No title is in all
# three top 10s, and 12 are in all three top 100s. Checkouts of the same works rank only loosely
# alike across formats: the rank correlation is 0.24 between print and e-books, 0.14 between print
# and e-audiobooks, and 0.48 between the two digital formats. Matching found a partner for 98 of the
# print top 100 among e-books and for 90 of the e-audiobook top 100 in print, so the low overlap is
# not a matching failure.

# %% [markdown]
# ### 4.2 Digital-only hits
#
# Some of the biggest e-audiobook titles barely exist at the library in print or as e-books. The
# clearest case is Freida McFadden's *Housemaid* series. Its October 2025 records, and the top 20
# e-audiobook titles with their checkouts in the other formats:

# %%
titles_2025 = titles[titles["year"] == 2025]
housemaid = titles_2025[(titles_2025["surname"] == "mcfadden") & titles_2025["tkey"].str.startswith("housemaid")]
housemaid_formats = housemaid.groupby("format").agg(records=("row_id", "size"), checkouts=("checkouts", "sum"))
housemaid_formats = housemaid_formats.reindex(FORMATS, fill_value=0)
formatted(housemaid_formats, {"checkouts": "{:,}"})

# %%
housemaid[["format", "title", "publisher", "checkouts"]].sort_values("checkouts", ascending=False)

# %%
top_eaudio = works_2025["E-audiobook"].head(20)
hits = pd.DataFrame(
    {
        "title": top_eaudio["title_display"],
        "e-audiobook": top_eaudio["checkouts"],
        "print": partners(top_eaudio, works_2025["Print"])["checkouts"].to_numpy(),
        "e-book": partners(top_eaudio, works_2025["E-book"])["checkouts"].to_numpy(),
    }
)
hits["e-audiobook share"] = hits["e-audiobook"] / hits[["e-audiobook", "print", "e-book"]].sum(axis=1)
hits["at least 80%"] = hits["e-audiobook share"] >= 0.8
formatted(hits, {"e-audiobook share": "{:.1%}"})

# %%
hits["at least 80%"].value_counts()

# %% [markdown]
# **Reading.** Freida McFadden's *Housemaid* series had 1,669 e-audiobook checkouts in October 2025
# across 5 records, against 40 in print and none as e-books. Of the top 20 e-audiobook titles, 11 took
# at least 80% of their checkouts across the three formats as e-audiobooks. The three formats do not
# split the same readers three ways; they serve different reading. The print top 10 is new literary
# fiction and nonfiction; the e-audiobook top 10 mixes thrillers, romantasy, and backlist titles that
# barely circulate in print. The *Housemaid* series has no e-book record at all in October 2025, which
# hints that publisher licensing shapes digital demand as much as readers' taste does. The caveat:
# October only, with catalog records merged into works by a heuristic key (its reliability is shown
# above).

# %% [markdown]
# ### 4.3 The most borrowed title of every October
#
# The top work per format and October, and whether it is also the top catalog record:

# %%
top_works = works[works["rank"] == 1].set_index(["year", "format"])
top_records = ranked[ranked["rank"] == 1].set_index(["year", "format"])["work_key"]
top_works["also top record"] = top_works["work_key"] == top_records.reindex(top_works.index)

top_works["title_display"].unstack()[FORMATS]

# %%
columns = ["title_display", "creator_display", "checkouts", "records", "share", "also top record"]
formatted(top_works[columns].reindex(FORMATS, level="format"), {"share": "{:.2%}"})

# %% [markdown]
# ## 5. *Theo of Golden*: the library's own example of prices and holds
#
# The library's June 2026 blog post uses Allen Levi's *Theo of Golden* to show the price gap, with
# the holds on each format on June 26, 2026, and the price of one print copy against a 24-month,
# one-reader-at-a-time license for each digital format. Is the title in the October rows?

# %%
by_title = titles["title"].str.contains("theo of golden", case=False, na=False)
by_creator = titles["creator"].str.contains("levi, allen|allen levi", case=False, na=False)
theo = titles[by_title | by_creator]

theo[["year", "format", "title", "creator", "checkouts"]]

# %% [markdown]
# Records whose title starts with "ILL" are interlibrary-loan placeholders, with no creator:

# %%
placeholders = titles[titles["title"].str.startswith("ILL", na=False)]
loans = placeholders.groupby("year").agg(rows=("row_id", "size"), checkouts=("checkouts", "sum"))
loans.T

# %% [markdown]
# The library's figures, with the cost of buying one copy per 5 or per 10 holds, and the cost of one
# copy over six years (a print copy is kept; a license expires after 24 months, so a digital copy is
# bought three times):

# %%
metric = {"Print": "print", "E-book": "ebook", "E-audiobook": "eaudiobook"}
example = pd.DataFrame(
    {
        "holds": {f: pub["2026-06", f"example_{m}_holds"] for f, m in metric.items()},
        "price": {f: pub["2026-06", f"example_{m}_price"] for f, m in metric.items()},
    }
)
example["price multiple"] = example["price"] / example.at["Print", "price"]
example["share of holds"] = example["holds"] / example["holds"].sum()
example["one copy per 5 holds"] = np.ceil(example["holds"] / 5) * example["price"]
example["one copy per 10 holds"] = np.ceil(example["holds"] / 10) * example["price"]
example["six-year cost of a copy"] = example["price"] * np.where(example.index == "Print", 1, 3)
example["share of the cost per 10 holds"] = example["one copy per 10 holds"] / example["one copy per 10 holds"].sum()

sums = example[["holds", "share of holds", "one copy per 5 holds", "one copy per 10 holds"]].sum()
example.loc["Total"] = sums
example.loc["Total", "share of the cost per 10 holds"] = 1

money = {"price": "${:.2f}", "one copy per 5 holds": "${:,.0f}", "one copy per 10 holds": "${:,.0f}"}
shares = {"share of holds": "{:.0%}", "share of the cost per 10 holds": "{:.0%}"}
others = {"holds": "{:,.0f}", "price multiple": "{:.2f}", "six-year cost of a copy": "${:.2f}"}
formatted(example, money | shares | others)

# %% [markdown]
# **Reading.** *Theo of Golden* is not in any October file as a title the library owns: its only trace
# is one interlibrary-loan placeholder in October 2024 print, with 2 checkouts. It reached the catalog
# after October 2025, or sits under a record that cannot be found, so the example has to come from the
# library's published figures. In the June 2026 snapshot, 36% of its 5,350 holds were for e-books and
# 50% for e-audiobooks. One copy per 10 holds would cost $930 in print, $11,398 as e-books, and
# $24,297 as e-audiobooks, 66% of the $36,625 total, and the digital licenses must be bought again
# every 24 months. One copy per N holds is an assumption for illustration, not library policy, so a
# story that uses it should show how the cost depends on it.

# %% [markdown]
# ## 6. Who is print for?
#
# The two halves of the data use different subject schemes. Print records carry Library of Congress
# headings, where children's and teen books are marked by the subdivisions *Juvenile fiction* and
# *Juvenile literature* and by genre terms such as *Picture books*, *Stories in rhyme*, *Readers
# (Publications)*, *Board books*, and *Young adult fiction*. OverDrive records carry BISAC-style
# categories: *Juvenile Fiction*, *Juvenile Literature*, *Juvenile Nonfiction*, *Young Adult
# Fiction/Literature/Nonfiction*, *Picture Book Fiction*, and *Beginning Reader*. The marker below
# combines children's and young adult, because Library of Congress headings file most teen fiction
# under *Juvenile fiction*, so a split between children and teens would not compare across formats.
# Adult headings about juvenile delinquency and justice are excluded.
#
# First, the share of October 2025 checkouts whose subjects contain each marker:

# %%
KIDS_PRINT = re.compile(
    r"juvenile(?!\s+(?:delinquen|detention|justice|homicide|court|offend|correction|parole|prison))"
    r"|picture books|young adult|readers publications|stories in rhyme|board books",
    re.I,
)
KIDS_DIGITAL = re.compile(r"juvenile|young adult|picture book|beginning reader", re.I)
MARKERS = {
    "juvenile": "juvenile",
    "young adult": "young adult",
    "picture book(s)": "picture book",
    "stories in rhyme": "stories in rhyme",
    "readers publications": "readers publications",
    "beginning reader": "beginning reader",
    "board books": "board books",
}


def checkout_share(rows: pd.DataFrame, flag: pd.Series, by: list[str] | None = None) -> pd.Series:
    """The share of checkouts in each group (by default each October and format) that comes from flagged rows."""
    keys = [rows[column] for column in by or ["year", "format"]]
    flagged = rows["checkouts"].where(flag, 0)

    return flagged.groupby(keys).sum() / rows["checkouts"].groupby(keys).sum()


subjects = titles["subjects"].fillna("")
is_print = titles["format"] == "Print"
titles["has_subjects"] = subjects.str.len() > 0
titles["kids"] = np.where(is_print, subjects.str.contains(KIDS_PRINT), subjects.str.contains(KIDS_DIGITAL))

subjects_2025 = titles_2025["subjects"].fillna("")
marker_shares = {}
for name, pattern in MARKERS.items():
    has_marker = subjects_2025.str.contains(pattern, case=False)
    marker_shares[name] = checkout_share(titles_2025, has_marker, ["format"])

pd.DataFrame(marker_shares).T[FORMATS].round(3)

# %% [markdown]
# The children's and young adult share of each format's checkouts, every October, and the share of
# checkouts whose records have no subjects at all (counted as not children's):

# %%
kids_share = checkout_share(titles, titles["kids"]).unstack()[FORMATS]
no_subjects = checkout_share(titles, ~titles["has_subjects"]).unstack()[FORMATS]
shares = kids_share.join(no_subjects.add_suffix(", no subjects"))
formatted(shares, {column: "{:.0%}" for column in FORMATS} | {f"{f}, no subjects": "{:.1%}" for f in FORMATS})

# %% [markdown]
# Within each audience, the format mix of October checkouts, and the change in each audience's
# checkouts per format:

# %%
keys = [titles["year"], titles["format"]]
kids_checkouts = titles["checkouts"].where(titles["kids"], 0).groupby(keys).sum()
all_checkouts = titles["checkouts"].groupby(keys).sum()

audience = pd.DataFrame({KIDS: kids_checkouts, "adult": all_checkouts - kids_checkouts})
counts = audience.rename_axis(columns="audience").stack().unstack("format")[FORMATS]
mix = counts.div(counts.sum(axis=1), axis=0).assign(total=counts.sum(axis=1))
formatted(mix.loc[[2016, 2019, 2020, 2023, 2025]], {column: "{:.1%}" for column in FORMATS} | {"total": "{:,}"})

# %%
change_2016 = (counts.loc[2025] / counts.loc[2016] - 1).T
change_2019 = (counts.loc[2025] / counts.loc[2019] - 1).T
changes = pd.concat({"2016 to 2025": change_2016, "2019 to 2025": change_2019}, axis=1)
changes.map("{:+.0%}".format)

# %% [markdown]
# Of every 100 books borrowed by each audience in October 2025:

# %%
kids_100 = per_100(counts.loc[(2025, KIDS)])
adults_100 = per_100(counts.loc[(2025, "adult")])
pd.DataFrame({KIDS: kids_100, "adult": adults_100}).T

# %% [markdown]
# ### 6.1 How reliable is the children's marker?
#
# - **Stability over time:** for print records present in both October 2016 and October 2025 with
#   the same title, creator, publisher, and publication year, does the marker give the same answer
#   from the 2016 and the 2025 subject strings?
# - **Agreement across schemes:** for works found both in print and in a digital format in October
#   2025 (matched as in section 4), does the print marker agree with the digital one for the same
#   book?
# - Missing subjects (shown above) count as not children's, so the print share is a slight lower
#   bound.

# %%
same_record = ["title", "creator", "publisher", "publicationyear"]
print_2016 = titles[(titles["year"] == 2016) & is_print].drop_duplicates(same_record)
print_2025 = titles[(titles["year"] == 2025) & is_print].drop_duplicates(same_record)
both_years = print_2016.merge(print_2025, on=same_record, suffixes=("_16", "_25"))
stability = (both_years["kids_16"] == both_years["kids_25"]).mean()
same_subjects = (both_years["subjects_16"] == both_years["subjects_25"]).mean()

rows = [
    ("print records in both Octobers", len(both_years), "{:,}"),
    ("marker agreement", stability, "{:.1%}"),
    ("identical subject strings", same_subjects, "{:.1%}"),
]
labeled(rows)

# %%
pd.crosstab(both_years["kids_16"], both_years["kids_25"], rownames=["2016 says kids"], colnames=["2025 says kids"])


# %%
def work_flags(fmt: str, flag: str, how: str, year: int = 2025) -> pd.DataFrame:
    """One row per work of the format in that October: its flag, checkouts, title key, and creator."""
    rows = titles[(titles["year"] == year) & (titles["format"] == fmt)]
    flags = rows.groupby("work_key").agg(
        flag=(flag, how), checkouts=("checkouts", "sum"), tkey=("tkey", "first"), creator=("creator", "first")
    )

    return flags.reset_index()


def kappa(a: pd.Series, b: pd.Series) -> float:
    """Cohen's kappa for two yes-or-no ratings of the same items."""
    observed = (a == b).mean()
    expected = a.mean() * b.mean() + (1 - a.mean()) * (1 - b.mean())

    return (observed - expected) / (1 - expected)


print_kids = work_flags("Print", "kids", "max")
kids_pairs = {d: matched_pairs(print_kids, work_flags(d, "kids", "max")) for d in DIGITAL_FORMATS}
unique_pairs = {d: pairs.drop_duplicates("work_key_a") for d, pairs in kids_pairs.items()}

agreement = pd.DataFrame(
    {
        d: {
            "matched works": len(p),
            "agreement": (p["flag_a"] == p["flag_b"]).mean(),
            "kappa": kappa(p["flag_a"], p["flag_b"]),
            "print yes, digital no": (p["flag_a"] & ~p["flag_b"]).sum(),
            "print no, digital yes": (~p["flag_a"] & p["flag_b"]).sum(),
        }
        for d, p in unique_pairs.items()
    }
).T
counts_spec = {"matched works": "{:,.0f}", "print yes, digital no": "{:,.0f}", "print no, digital yes": "{:,.0f}"}
formatted(agreement, counts_spec | {"agreement": "{:.1%}", "kappa": "{:.2f}"})

# %% [markdown]
# The disagreements with the most print checkouts:

# %%
disagreements = {
    d: p[p["flag_a"] != p["flag_b"]].nlargest(6, "checkouts_a", keep="first") for d, p in unique_pairs.items()
}
columns = ["tkey", "creator_a", "flag_a", "flag_b", "checkouts_a", "checkouts_b"]
pd.concat({d: rows[columns] for d, rows in disagreements.items()}, names=["digital format"])

# %% [markdown]
# Children's and teen books were 44% of print checkouts in October 2025, against 20% of e-books and
# 11% of e-audiobooks. Of every 100 children's and teen books borrowed, 54 were print, 30 e-books, and
# 16 e-audiobooks; of every 100 adult books, 22, 37, and 41. Print's children's share was 46% in 2016,
# 43% in 2019, and 44% in 2025. From October 2016 to October 2025 children's print fell 42% and adult
# print 36%, while children's e-books grew 198%, and their share of e-books went from 14% to 20% (23%
# in October 2020).
#
# The marker is reliable. It gives the same answer for 99.3% of the 8,900 print records seen in both
# 2016 and 2025, and it agrees with OverDrive's categories on 96.7% of the 25,121 works matched with
# e-books (kappa 0.92) and on 98.3% of the 16,922 works matched with e-audiobooks (kappa 0.94).

# %% [markdown]
# ### 6.2 What the print marker misses
#
# The disagreements above are mostly children's comics (*Narwhal and Jelly*, *Smile*, the
# *Baby-Sitters Club* graphic novels) whose print records use *Comic books, strips, etc.* without a
# *Juvenile* subdivision. Counting as children's the print works that OverDrive flags as children's
# gives an upper bound; dropping the print works that OverDrive does not flag gives a lower bound.

# %%
all_pairs = pd.concat(kids_pairs.values())
missed = set(all_pairs.loc[~all_pairs["flag_a"] & all_pairs["flag_b"], "work_key_a"])
extra = set(all_pairs.loc[all_pairs["flag_a"] & ~all_pairs["flag_b"], "work_key_a"])

print_rows = titles[(titles["year"] == 2025) & is_print]
total = print_rows["checkouts"].sum()
marked = print_rows.loc[print_rows["kids"], "checkouts"].sum()
added = print_rows.loc[print_rows["work_key"].isin(missed) & ~print_rows["kids"], "checkouts"].sum()
removed = print_rows.loc[print_rows["work_key"].isin(extra - missed) & print_rows["kids"], "checkouts"].sum()

print_counts = pd.Series({"low": marked - removed, "marker": marked, "high": marked + added})
bounds = pd.DataFrame({label: counts.loc[(2025, KIDS)] for label in print_counts.index}).T
bounds["Print"] = print_counts
per_100_bounds = bounds.apply(per_100, axis=1).add_suffix(" per 100")

bounds_table = per_100_bounds.assign(**{"print share": print_counts / total})
formatted(bounds_table, {"print share": "{:.1%}"})

# %% [markdown]
# Comics and graphic novels, and picture books, as shares of each format's October checkouts:

# %%
COMICS_PRINT = re.compile(r"graphic novels|comic books|comics\b|cartoons and comics", re.I)
COMICS_DIGITAL = re.compile(r"comic and graphic|graphic novel|comics", re.I)
titles["comics"] = np.where(is_print, subjects.str.contains(COMICS_PRINT), subjects.str.contains(COMICS_DIGITAL))
titles["picture_book"] = subjects.str.contains("picture book", case=False)

sampled = titles[titles["year"].isin([2016, 2019, 2025])]
genres = pd.DataFrame(
    {
        "comics": checkout_share(sampled, sampled["comics"]),
        "picture books": checkout_share(sampled, sampled["picture_book"]),
    }
)
genres = genres.unstack()
genres.map("{:.1%}".format)

# %% [markdown]
# **Reading.** Allowing for the children's comics the marker misses, children's and teen books were
# 43.4%-45.6% of print checkouts in October 2025 (43.5% by the marker), and at the upper bound 55 of
# every 100 children's books borrowed were print. Comics and graphic novels were 12.4% of print
# checkouts against 5.8% of e-books, and picture books were 15.0% of print; the Picture books genre
# term only spread through print records after 2016 (0.6% in 2016), so it is not trended. Print is not
# becoming a children's format, since its children's share has barely moved since 2016 and children's
# print fell about as much as adult print. But it already is the children's format: most children's
# and teen borrowing is still print, while most adult borrowing is digital. Picture books and comics,
# which work poorly on a phone, are a large part of print. This is the strongest human angle for
# protecting print where it cannot be replaced. The marker is robust: it is stable over time, agrees
# closely with OverDrive's own categories, and the range from the sensitivity check is narrow.

# %% [markdown]
# ### 6.3 Children's share over time
#
# The trend as a chart:

# %%
kids_long = kids_share.reset_index().melt(id_vars="year", var_name="format", value_name="share")

x = alt.X("year:O", title=None, axis=alt.Axis(labelAngle=0))
y = alt.Y("share:Q", title="Share of October checkouts", scale=alt.Scale(domain=[0, 0.5]), axis=alt.Axis(format="%"))
color = alt.Color("format:N", scale=format_scale(), legend=alt.Legend(symbolType="stroke"))
lines = alt.Chart(kids_long).mark_line(strokeWidth=2, point=True).encode(x=x, y=y, color=color)

heading = f"{kids_share.at[2025, 'Print']:.0%} of print borrowing in October 2025 was children's and teen books"
subtitle = "Share of each format's October checkouts with a children's or young adult subject."
lines.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# ### 6.4 Fiction and nonfiction
#
# OverDrive records state *Fiction* or *Nonfiction* (and their juvenile and young adult variants)
# explicitly: a record is fiction if a category contains "fiction" not preceded by "non". Print
# records have no such flag, so a print record counts as fiction if a heading contains *fiction*
# (not *nonfiction*), *Novels*, *Short stories*, *Stories in rhyme*, *Humorous stories*, *Fairy
# tales*, *Fables*, *Graphic novels*, or *comics*, and as nonfiction otherwise. Agreement on matched
# works tests the print rule.

# %%
FICTION_PRINT = re.compile(
    r"(?<!non)fiction|\bnovels\b|short stories|stories in rhyme|humorous stories|fairy tales|fables|graphic novels"
    r"|(?<!nonfiction )comics\b|comic books",
    re.I,
)
FICTION_DIGITAL = re.compile(r"(?<!non)fiction", re.I)
NONFICTION_DIGITAL = re.compile(r"nonfiction", re.I)

missing = ~titles["has_subjects"]
print_class = np.select([missing, subjects.str.contains(FICTION_PRINT)], ["unknown", "fiction"], "nonfiction")
digital_conditions = [missing, subjects.str.contains(FICTION_DIGITAL), subjects.str.contains(NONFICTION_DIGITAL)]
digital_class = np.select(digital_conditions, ["unknown", "fiction", "nonfiction"], "unclear")
titles["fiction"] = np.where(is_print, print_class, digital_class)

sampled = titles[titles["year"].isin([2016, 2019, 2025])]
fiction = sampled.groupby(["year", "format", "fiction"])["checkouts"].sum().unstack(fill_value=0)
fiction = fiction.div(fiction.sum(axis=1), axis=0)
fiction.map("{:.1%}".format)


# %%
def fiction_agreement(digital: str) -> pd.Series:
    """How many matched print and digital works there are with a known class, and how often the classes agree."""
    pairs = matched_pairs(work_flags("Print", "fiction", "first"), work_flags(digital, "fiction", "first"))
    pairs = pairs.drop_duplicates("work_key_a")
    known = pairs[pairs["flag_a"].isin(["fiction", "nonfiction"]) & pairs["flag_b"].isin(["fiction", "nonfiction"])]

    return pd.Series({"matched works": len(known), "agreement": (known["flag_a"] == known["flag_b"]).mean()})


fiction_check = pd.DataFrame({d: fiction_agreement(d) for d in DIGITAL_FORMATS}).T
formatted(fiction_check, {"matched works": "{:,.0f}", "agreement": "{:.1%}"})

# %% [markdown]
# Fiction was 65.0% of print, 72.5% of e-book, and 72.1% of e-audiobook checkouts in October 2025,
# and the print rule agrees with OverDrive's flag on 97.4% and 98.5% of matched works. The formats
# differ little on this axis, so it does not carry a beat.

# %% [markdown]
# ## 7. The long tail
#
# How many titles each format lends, how many are borrowed only once, and how many titles account
# for half of the checkouts. Recomputed here per catalog record, with ties broken by `row_id` as in
# step 9, and checked against `q3_concentration.csv`.

# %%
ranked["once"] = ranked["checkouts"] == 1
groups = ranked.groupby(["year", "format"])
half = ranked[ranked["running"] >= ranked["total"] * 0.5].groupby(["year", "format"])["rank"].min()

tail = pd.DataFrame(
    {
        "titles": groups.size(),
        "checkouts": groups["checkouts"].sum(),
        "one_checkout_share": groups["once"].mean(),
        "titles_for_half": half,
        "checkouts_per_title": groups["checkouts"].mean(),
        "checkouts_from_single_loans": checkout_share(ranked, ranked["once"]),
    }
)

step_9 = concentration.set_index(["year", "format"]).loc[tail.index]
assert (tail["titles"] == step_9["titles"]).all() and (tail["titles_for_half"] == step_9["titles_for_half"]).all()
assert np.allclose(tail["one_checkout_share"], step_9["one_checkout_share"])
print(f"Matches q3_concentration.csv for all {len(tail)} groups of October and format")

shown = tail.loc[[2016, 2019, 2025]].reindex(FORMATS, level="format")
counts_spec = {"titles": "{:,}", "checkouts": "{:,.0f}", "titles_for_half": "{:,}", "checkouts_per_title": "{:.2f}"}
formatted(shown, counts_spec | {"one_checkout_share": "{:.0%}", "checkouts_from_single_loans": "{:.1%}"})

# %% [markdown]
# **Reading.** In October 2025 the library lent 82,940 print titles, 78,177 e-books, and 48,739
# e-audiobooks, against 106,520, 45,077, and 16,546 in 2016. Of the print titles, 57% were borrowed
# only once, against 46% of e-books and 34% of e-audiobooks, and half of the checkouts went to 11,673
# print titles, 8,840 e-books, and 3,680 e-audiobooks. E-audiobook demand is the most concentrated:
# fewer titles, each borrowed more often.

# %% [markdown]
# ## 8. Utilization: checkouts per copy per year
#
# A rough measure, because the numerators and denominators are defined differently:
#
# - **Digital copies** are the library's June 2026 counts of e-book and e-audiobook copies
#   (licenses), paired with checkouts in the 12 months to June 2026 (the closest window) and in
#   calendar 2025.
# - **Print** has no copy count in the library's published figures except the 2023 physical
#   collection, which includes CDs and DVDs. The survey's `BKVOL` (print book volumes) is closer in
#   scope; its latest year is 2024. Neither excludes reference or non-circulating items. Print
#   checkouts are shown both as first checkouts and with renewals.
# - The survey's own counts of e-books (`EBOOK`) and downloadable audio (`AUDIO_DL`), filled up to
#   2023, give a second, differently defined denominator.

# %%
last_12 = wide.loc["2025-07":"2026-06"]
assert len(last_12) == 12
in_last_12 = last_12.sum()
ebook_copies = pub["2026-06", "collection_ebook_copies"]
eaudio_copies = pub["2026-06", "collection_eaudiobook_copies"]

measures = [
    ("E-book, 12 months to June 2026", "checkouts / copies, June 2026", in_last_12["E-book"], ebook_copies),
    ("E-audiobook, 12 months to June 2026", "checkouts / copies, June 2026", in_last_12["E-audiobook"], eaudio_copies),
    ("E-book, 2025", "checkouts / copies, June 2026", yearly.at[2025, "E-book"], ebook_copies),
    ("E-audiobook, 2025", "checkouts / copies, June 2026", yearly.at[2025, "E-audiobook"], eaudio_copies),
    ("Print, 2024", "first checkouts / BKVOL 2024", yearly.at[2024, "Print"], pls.at[2024, "BKVOL"]),
    ("Print, 2025", "first checkouts / BKVOL 2024", yearly.at[2025, "Print"], pls.at[2024, "BKVOL"]),
    ("Print with renewals, 2025", "published print / BKVOL 2024", spl_print[2025], pls.at[2024, "BKVOL"]),
    ("Print with renewals, 2023", "published print / BKVOL 2023", spl_print[2023], pls.at[2023, "BKVOL"]),
    (
        "All physical, 2023",
        "published physical circulation / physical collection",
        pub["2023", "checkouts_physical_total"],
        pub["2023", "collection_physical"],
    ),
    ("E-book, 2023", "checkouts / survey EBOOK 2023", yearly.at[2023, "E-book"], pls.at[2023, "EBOOK"]),
    ("E-audiobook, 2023", "checkouts / survey AUDIO_DL 2023", yearly.at[2023, "E-audiobook"], pls.at[2023, "AUDIO_DL"]),
]
use = pd.DataFrame(measures, columns=["measure", "definition", "checkouts", "copies"]).set_index("measure")
use["checkouts per copy"] = use["checkouts"] / use["copies"]
formatted(use, {"checkouts": "{:,.0f}", "copies": "{:,.0f}", "checkouts per copy": "{:.2f}"})

# %% [markdown]
# **Reading.** Each digital copy is borrowed far more often than a print volume: 5.69 times a year
# per e-book license and 6.57 per e-audiobook license in the 12 months to June 2026, against 1.74
# first checkouts (2.78 with renewals) per print volume in 2025. The survey's own digital counts
# keep that order, at 4.00 and 7.42 for 2023.

# %% [markdown]
# ## 9. Momentum: 2026 so far, records, and the e-audiobook's rise to first place
#
# January-August 2026 against the same months of 2025, each format's highest and lowest months, and
# which format led each month.


# %%
def january_to_august(year: int) -> pd.Series:
    """Checkouts per format from January to August of the year."""
    return wide.loc[f"{year}-01" : f"{year}-08"].sum()


momentum = pd.DataFrame({"Jan-Aug 2025": january_to_august(2025), "Jan-Aug 2026": january_to_august(2026)})
momentum.loc["All books"] = momentum.loc[FORMATS].sum()
momentum["change"] = momentum["Jan-Aug 2026"] / momentum["Jan-Aug 2025"] - 1
assert np.isclose(momentum.at["E-audiobook", "change"], latest["E-audiobook"]), "should match q1_growth.csv"
checkouts_spec = {"Jan-Aug 2025": "{:,}", "Jan-Aug 2026": "{:,}"}
formatted(momentum, checkouts_spec | {"change": "{:+.1%}"})

# %%
records = pd.DataFrame(
    {
        "record month": wide.idxmax().dt.strftime("%b %Y"),
        "record checkouts": wide.max(),
        "lowest month": wide.idxmin().dt.strftime("%b %Y"),
        "lowest checkouts": wide.min(),
        "five highest months": wide.apply(lambda s: ", ".join(s.nlargest(5).index.strftime("%b %Y"))),
    }
)
formatted(records, {"record checkouts": "{:,}", "lowest checkouts": "{:,}"})

# %%
leader = wide[FORMATS].idxmax(axis=1)
lead_counts = leader.groupby(leader.index.year).value_counts().unstack(fill_value=0)[FORMATS]
lead_counts

# %%
eaudio_lead = leader.index[leader == "E-audiobook"]
assert (eaudio_lead >= pd.Timestamp("2025-10-01")).all()
pd.Series(eaudio_lead.strftime("%b %Y"), name="months e-audiobooks led")

# %% [markdown]
# January-August 2026 against the same months of 2025, print fell 4.2% while e-books grew 3.8% and
# e-audiobooks 15.5%; all books grew 5.2%. Print's record month is still Jul 2017 and e-books' Jan
# 2024, while e-audiobooks set theirs in Aug 2026, the latest month in the data. On first checkouts,
# e-audiobooks were Seattle's most borrowed book format in 9 months: Oct 2025 and every month of 2026.

# %% [markdown]
# ### 9.1 Does the e-audiobook lead survive counting renewals?
#
# The library publishes renewal-inclusive print for whole years only. Scaling each month's print
# first checkouts by the 2025 ratio of the published print total to the dataset's first checkouts is
# a rough approximation, since the renewal rate surely varies by month.

# %%
multiplier = spl_print[2025] / yearly.at[2025, "Print"]
scaled = wide.loc["2025-01":"2026-08", FORMATS].copy()
scaled["print with renewals"] = scaled["Print"] * multiplier
scaled["e-audiobook / print with renewals"] = scaled["E-audiobook"] / scaled["print with renewals"]
scaled["leader with renewals"] = scaled[["print with renewals", "E-book", "E-audiobook"]].idxmax(axis=1)

months_2026 = scaled.loc["2026-01":"2026-08"]
assert (months_2026["leader with renewals"] == "print with renewals").all()

checkouts_spec = {column: "{:,}" for column in FORMATS} | {"print with renewals": "{:,.0f}"}
formatted(scaled, checkouts_spec | {"e-audiobook / print with renewals": "{:.1%}"})

# %% [markdown]
# The renewal multiplier, and January-August 2026 per 100 books with renewals approximated:

# %%
mix_2026 = months_2026[["print with renewals", "E-book", "E-audiobook"]].sum()
mix_100 = per_100(mix_2026).to_frame("Jan-Aug 2026").T.add_suffix(" per 100")
mix_100.assign(**{"renewal multiplier": f"{multiplier:.2f}"})

# %% [markdown]
# **Reading.** Scaled by the 2025 ratio of 1.60, print with renewals would still lead every month of
# 2026; e-audiobooks reached 84.5% of it at best, in May 2026. Of every 100 books borrowed in
# January-August 2026, 39 would be print, 30 e-books, and 31 e-audiobooks. So "e-audiobooks are number
# one" holds for first checkouts only. In the library's open data, which counts first checkouts, the
# e-audiobook has been Seattle's most borrowed book format every month of 2026, and it passed e-books
# on 12-month totals in June 2026 (section 2). That is a striking, current beat, but it has to say
# "first checkouts": with renewals counted print still leads, and the e-audiobook would pass it only
# during the levy period (the projection in section 2). Stated that way, it looks forward: the next
# crossover would come while the levy money is being spent.

# %% [markdown]
# ## 10. More books than ever, just not on paper
#
# Book checkouts per calendar year, the digital share, and the January-August totals of every year:

# %%
totals = yearly["Total"]
jan_aug_totals = pd.Series({year: january_to_august(year)[FORMATS].sum() for year in range(2016, 2027)})

assert totals.idxmax() == 2025

table = yearly[FORMATS + ["Total"]].assign(**{"digital share": yearly["Digital"] / totals})
table["total / 2019"] = totals / totals[2019]
table["print / 2019"] = yearly["Print"] / yearly.at[2019, "Print"]
table = table.join(jan_aug_totals.rename("Jan-Aug total"), how="outer")
table["Jan-Aug change"] = table["Jan-Aug total"].pct_change()

counts_spec = {column: "{:,.0f}" for column in FORMATS + ["Total", "Jan-Aug total"]}
shares_spec = {"digital share": "{:.1%}", "total / 2019": "{:.1%}", "print / 2019": "{:.0%}"}
shares_spec["Jan-Aug change"] = "{:+.1%}"
formatted(table, counts_spec | shares_spec)

# %% [markdown]
# **Reading.** 2025 was the biggest year for book borrowing in the 2016-2025 range: 8,767,228 first
# checkouts, 119.5% of 2019. January-August 2026 is 5.2% above January-August 2025. Print in 2025
# was 68% of its 2019 level, and digital had 69.3% of book checkouts.

# %% [markdown]
# ## 11. The 2020 shock, and what did not come back
#
# April 2020 against April 2019, 2020 and 2025 against 2019, and the month print recovered to half of
# the same month in 2019:

# %%
shock = pd.DataFrame({"Apr 2019": wide.loc["2019-04-01", FORMATS], "Apr 2020": wide.loc["2020-04-01", FORMATS]})
shock["Apr 2020 vs Apr 2019"] = shock["Apr 2020"] / shock["Apr 2019"] - 1
shock["2020 vs 2019"] = yearly.loc[2020, FORMATS] / yearly.loc[2019, FORMATS] - 1
shock["2025 / 2019"] = yearly.loc[2025, FORMATS] / yearly.loc[2019, FORMATS]

counts_spec = {"Apr 2019": "{:,}", "Apr 2020": "{:,}"}
changes_spec = {"Apr 2020 vs Apr 2019": "{:+.2%}", "2020 vs 2019": "{:+.0%}", "2025 / 2019": "{:.0%}"}
formatted(shock, counts_spec | changes_spec)

# %%
after = wide.loc["2020-04":, "Print"]
same_month_2019 = wide["Print"].reindex(after.index.map(lambda month: month.replace(year=2019))).to_numpy()
half_back = after.index[after.to_numpy() >= 0.5 * same_month_2019][0]

rows = [
    ("lowest print month", wide["Print"].idxmin(), "{:%B %Y}"),
    ("print checkouts that month", wide["Print"].min(), "{:,}"),
    ("first month back above half of the same month in 2019", half_back, "{:%B %Y}"),
]
labeled(rows)

# %% [markdown]
# **Reading.** In April 2020 print checkouts fell 99.98% on April 2019, to 70, while e-books rose
# 38.05% and e-audiobooks 20.20%. Print's lowest month was June 2020, with 43 checkouts, and it first
# came back above half of the same month in 2019 in June 2021. In 2025 print was at 68% of 2019,
# e-books at 146%, and e-audiobooks at 232%: the closures moved readers to digital, and much of the
# borrowing print lost did not come back.

# %% [markdown]
# ## 12. The 2024 cyberattack
#
# May-July totals, and June alone, in 2023, 2024, and 2025:

# %%
cyber = pd.DataFrame({year: wide.loc[f"{year}-05" : f"{year}-07", FORMATS].sum() for year in [2023, 2024, 2025]})
cyber["2024 vs 2023"] = cyber[2024] / cyber[2023] - 1
june = pd.DataFrame({year: wide.loc[f"{year}-06-01", FORMATS] for year in [2023, 2024, 2025]})
june["2024 vs 2023"] = june[2024] / june[2023] - 1
whole_year = yearly.loc[[2023, 2024, 2025], FORMATS].T
whole_year["2024 vs 2023"] = whole_year[2024] / whole_year[2023] - 1

periods = pd.concat({"May-July": cyber, "June": june, "Whole year": whole_year})
formatted(periods, {2023: "{:,}", 2024: "{:,}", 2025: "{:,}", "2024 vs 2023": "{:+.1%}"})

# %% [markdown]
# **Reading.** The May 2024 ransomware attack cut June 2024 checkouts on June 2023 by 62.9% for print,
# 40.7% for e-books, and 37.9% for e-audiobooks. Over May-July print fell 53.7% and e-books 23.7%,
# and over the whole year print fell 20.9% while e-audiobooks still grew 2.0%. Print took the deepest
# cut, which is why 2024 is never used as an end point for growth rates.

# %% [markdown]
# ## 13. Seasonality
#
# A monthly index, each month's checkouts over the average month of its year, averaged over the
# undisturbed years: 2016-2019, 2023, and 2025 (2020, 2021, and 2024 were disrupted, and 2022 has the
# April e-audiobook dip). A per-day index divides out the length of each month.

# %%
undisturbed = months[months["year"].isin([2016, 2017, 2018, 2019, 2023, 2025])].copy()
undisturbed["index"] = undisturbed["checkouts"] / undisturbed.groupby(["year", "format"])["checkouts"].transform("mean")
season = undisturbed.pivot_table(index="month", columns="format", values="index", aggfunc="mean")[FORMATS]

days = pd.Series([31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], index=range(1, 13))
per_day = season.div(days, axis=0)
per_day = per_day / per_day.mean()
seasons = season.join(per_day.add_suffix(", per day")).rename(index=lambda m: calendar.month_name[m])

seasons.map("{:.3f}".format)

# %%
named_per_day = per_day.rename(index=lambda m: calendar.month_name[m])
extremes = pd.DataFrame(
    {
        "peak": named_per_day.idxmax(),
        "peak index": named_per_day.max(),
        "trough": named_per_day.idxmin(),
        "trough index": named_per_day.min(),
    }
)
formatted(extremes, {"peak index": "{:.2f}", "trough index": "{:.2f}"})

# %% [markdown]
# **Reading.** Per day, print peaks in July (1.04) and is lowest in December (0.89); e-books peak in
# August (1.04) and are lowest in May (0.96); e-audiobooks peak in December (1.07) and are lowest in
# February (0.92). Apart from print's December dip the effects are small, so seasonality does not
# carry a beat.

# %% [markdown]
# ## 14. Per resident and per borrower
#
# Population is the survey's legal service area population (`POPU_LSA`); its latest year, 2024, is
# used for 2025 too. Borrower counts are the library's published figures.

# %%
population = pls["POPU_LSA"]
pop_2024 = population[2024]
digital_borrowers = pub["2024", "borrowers_digital_books"]

per_borrower = yearly.at[2024, "Digital"] / digital_borrowers
with_renewals_2025 = spl_print[2025] + yearly.at[2025, "Digital"]
digital_2023 = yearly.at[2023, "Digital"]

rows = [
    ("population, 2016", population[2016], "{:,}"),
    ("population, 2024", pop_2024, "{:,}"),
    ("2016 books per resident", yearly.at[2016, "Total"] / population[2016], "{:.1f}"),
    ("2024 books per resident", yearly.at[2024, "Total"] / pop_2024, "{:.1f}"),
    ("2025 books per resident (2024 population)", yearly.at[2025, "Total"] / pop_2024, "{:.1f}"),
    ("2025 digital books per resident (2024 population)", yearly.at[2025, "Digital"] / pop_2024, "{:.1f}"),
    ("2025 books per resident with print renewals", with_renewals_2025 / pop_2024, "{:.1f}"),
    ("2024 digital-book borrowers", digital_borrowers, "{:,.0f}"),
    ("2024 digital-book borrowers, share of residents", digital_borrowers / pop_2024, "{:.0%}"),
    ("2024 digital checkouts per digital-book borrower", per_borrower, "{:.1f}"),
    ("2024 days between checkouts per digital-book borrower", 365 / per_borrower, "{:.0f}"),
    ("2023 digital checkouts per digital borrower", digital_2023 / pub["2023", "borrowers_digital"], "{:.1f}"),
    ("2023 print with renewals per physical borrower", spl_print[2023] / pub["2023", "borrowers_physical"], "{:.1f}"),
]
labeled(rows)

# %% [markdown]
# **Reading.** Seattle borrowed about 11.0 books per resident in 2025 (7.6 of them digital, or 13.0
# books counting print renewals), up from 8.6 in 2016. The library's 188,500 digital-book borrowers
# in 2024, 24% of residents, averaged 28.5 digital checkouts each, about one every 13 days. Digital
# borrowing is concentrated in a heavy-reading quarter of the city.

# %% [markdown]
# ## 15. Waiting lists drive the digital bill
#
# The library's published spending on extra copies of titles with holds, as an amount and a share of
# its OverDrive spending, and holds against checkouts in 2023:

# %%
holds_spend = pd.DataFrame(
    {
        "spent on holds": [pub[year, "overdrive_holds_spend"] for year in ["2023", "2024"]],
        "share of OverDrive spending": [pub[year, "overdrive_holds_share"] for year in ["2023", "2024"]],
    },
    index=[2023, 2024],
)
formatted(holds_spend, {"spent on holds": "${:,.0f}", "share of OverDrive spending": "{:.0%}"})

# %%
digital_holds = pub["2023", "holds_digital"]
physical_holds = pub["2023", "holds_physical"]

rows = [
    ("digital holds", digital_holds, "{:,.0f}"),
    ("physical holds", physical_holds, "{:,.0f}"),
    ("digital holds per digital-book checkout", digital_holds / pub["2023", "checkouts_digital_books"], "{:.2f}"),
    ("physical holds per physical checkout", physical_holds / pub["2023", "checkouts_physical_total"], "{:.2f}"),
]
labeled(rows).rename("2023")

# %% [markdown]
# **Reading.** The library spent 62% of its OverDrive budget in 2023 ($3,000,000) and 50% in 2024
# ($2,400,000) buying extra copies of titles with waiting lists. Digital holds were 3,100,000 against
# 2,400,000 physical in 2023, 0.56 per digital-book checkout against 0.40 per physical checkout.
# Holds drive the digital bill.

# %% [markdown]
# ## 16. Where the money goes, against where the borrowing is
#
# Print spending is the survey's `PRMATEXP`, which covers all print materials including periodicals,
# so print is overstated. Digital-book spending is the OverDrive total implied by the library's
# figures, the amount spent on holds divided by its share. The year is 2023, since 2024 was disrupted
# by the cyberattack.

# %%
overdrive_2023 = pub["2023", "overdrive_holds_spend"] / pub["2023", "overdrive_holds_share"]
print_spend_2023 = pls.at[2023, "PRMATEXP"]
print_spend_share = print_spend_2023 / (print_spend_2023 + overdrive_2023)
print_share_first = yearly.at[2023, "Print"] / yearly.loc[2023, FORMATS].sum()
print_share_renewals = spl_print[2023] / (spl_print[2023] + yearly.at[2023, "Digital"])

rows = [
    ("print spending", print_spend_2023, "${:,.0f}"),
    ("OverDrive spending", overdrive_2023, "${:,.0f}"),
    ("print share of spending", print_spend_share, "{:.1%}"),
    ("print share of book checkouts, first checkouts", print_share_first, "{:.1%}"),
    ("print share of book checkouts, with renewals", print_share_renewals, "{:.1%}"),
    ("cost per checkout, print, first checkouts", print_spend_2023 / yearly.at[2023, "Print"], "${:.2f}"),
    ("cost per checkout, print, with renewals", print_spend_2023 / spl_print[2023], "${:.2f}"),
    ("cost per checkout, digital", overdrive_2023 / yearly.at[2023, "Digital"], "${:.2f}"),
]
labeled(rows).rename("2023")

# %% [markdown]
# **Reading.** In 2023 print took 41.4% of print and OverDrive book spending and supplied 34.8% of
# book checkouts, or 46.2% counting renewals. Per checkout, print cost $1.17 on first checkouts and
# $0.73 with renewals, against $0.88 for digital. Money and borrowing are roughly in line today, so
# the decision is about the trend, not a current imbalance.

# %% [markdown]
# ## 17. New releases or backlist?
#
# The share of October 2025 checkouts by the age of the record's publication year. That year is the
# edition date of the record; for OverDrive it is the date of the digital edition, so a classic can
# carry a recent date. The split is indicative only.

# %%
titles["pub_year"] = pd.to_numeric(titles["publicationyear"].fillna("").str.extract(r"(\d{4})")[0], errors="coerce")
titles_2025 = titles[titles["year"] == 2025]
age = titles_2025["year"] - titles_2025["pub_year"]
buckets = pd.cut(age, [-10, 1, 5, 200], labels=["0-1 years", "2-5 years", "6+ years"])

recency = titles_2025.groupby(["format", buckets], observed=False)["checkouts"].sum().unstack()
recency["unknown"] = titles_2025.groupby("format")["checkouts"].sum() - recency.sum(axis=1)
recency.div(recency.sum(axis=1), axis=0).loc[FORMATS].map("{:.1%}".format)

# %% [markdown]
# **Reading.** The formats split their borrowing between recent and older editions in similar
# proportions, and since edition dates do not compare across formats, the split is too weak to carry
# a beat.

# %% [markdown]
# ## 18. The monthly picture
#
# Every month of the series in one chart, for reference:

# %%
by_month = wide[FORMATS].reset_index().melt(id_vars="date", var_name="format", value_name="checkouts")

x = alt.X("date:T", title=None, axis=alt.Axis(format="%Y", tickCount="year", grid=False))
y = alt.Y("checkouts:Q", title="Checkouts per month", axis=alt.Axis(labelExpr=K_LABELS))
color = alt.Color("format:N", scale=format_scale(), legend=alt.Legend(symbolType="stroke"))
lines = alt.Chart(by_month).mark_line(strokeWidth=1.6).encode(x=x, y=y, color=color)

assert lead_counts.at[2026, "E-audiobook"] == lead_counts.loc[2026].sum()
heading = "E-audiobooks were the most borrowed format in every month of 2026 so far"
subtitle = "Monthly checkouts, January 2016 to August 2026. Print counts first checkouts only (no renewals)."
lines.properties(width=W, height=H, title=title(heading, subtitle))

# %% [markdown]
# ## Summary
#
# - **Crossovers:** digital books first out-borrowed print in December 2019, before the closures, and
#   have led every month since March 2020. With print renewals counted, neither digital format has
#   passed print yet; at observed rates, e-audiobooks would in 2027 or 2028, inside the levy period.
# - **100 books:** of every 100 books Seattle borrowed, print went from 66 in 2016 to 31 in 2025, and
#   e-audiobooks from 10 to 34 (41 print with renewals).
# - **Titles:** the most borrowed titles barely overlap across formats: 1 of the e-book top 10 is in
#   the print top 10, and none of the e-audiobook top 10. Some e-audiobook hits, like the *Housemaid*
#   series, hardly exist in other formats.
# - ***Theo of Golden*:** the library's own example is not in the title rows, so only its published
#   snapshot can be used: of its 5,350 holds, 36% were for e-books and 50% for e-audiobooks.
# - **Who print is for:** children's and teen books were 44% of print checkouts in October 2025,
#   against 20% of e-books and 11% of e-audiobooks, and that share has been flat since 2016.
# - **Fiction:** 65% of print, 73% of e-book, and 72% of e-audiobook checkouts, too close to carry a
#   beat.
# - **The long tail:** e-audiobooks are the most concentrated: 3,680 titles take half of their
#   checkouts, against 11,673 in print.
# - **Utilization:** an e-audiobook license is borrowed about 6.6 times a year and an e-book license
#   5.7, against 1.7 first checkouts (2.8 with renewals) per print volume.
# - **Momentum:** January-August 2026 against 2025, print fell 4.2% and e-audiobooks grew 15.5%. On
#   first checkouts, e-audiobooks were the most borrowed format in October 2025 and every month of
#   2026, though not with print renewals counted.
# - **More than ever:** 2025 was the biggest year for book borrowing, 8.77 million first checkouts,
#   19.5% more than in 2019.
# - **The shocks:** the 2020 closures cut print by 99.98% in April 2020, and in 2025 print was still at
#   68% of 2019. The 2024 cyberattack cut June print by 63% and e-books by 41%.
# - **Seasonality:** small effects, at most 11% below a format's average month.
# - **Per resident:** about 11 book checkouts per resident in 2025, 7.6 of them digital.
# - **Waiting lists:** holds took 62% of the OverDrive budget in 2023 and 50% in 2024.
# - **Money and borrowing:** in 2023 print took 41% of book spending and supplied 35-46% of book
#   checkouts, so the decision is about the trend, not a current imbalance.
#
# The titles a story can name: the top 10 works of October 2025 in each format, and the top
# work of every earlier October.

# %%
top_10_2025 = works[(works["year"] == 2025) & (works["rank"] <= 10)]
top_earlier = works[(works["year"] < 2025) & (works["rank"] == 1)]
named = pd.concat([top_10_2025, top_earlier])
named = named.set_index(["year", "format", "rank"])[["title_display", "creator_display", "checkouts"]]
named.reindex(FORMATS, level="format")

# %% [markdown]
# ## Verdict
#
# The data can carry a story with a call to action, with checkable numbers at each step. Seattle
# borrows more books than ever, but fewer on paper (sections 3 and 10). Digital overtook print, which
# never came back to its 2019 level (sections 2 and 11), and the e-audiobook is becoming the largest
# format (section 9). The formats serve different readers, with children's reading still mostly in
# print (sections 4 and 6). Digital copies cost more and waiting lists drive their spending, but the
# cost per checkout is close to print's (sections 5, 8, 15, and 16). Together they support budgeting by
# reader rather than by format. Seasonality, fiction against nonfiction, and publication dates are
# too weak to use.
