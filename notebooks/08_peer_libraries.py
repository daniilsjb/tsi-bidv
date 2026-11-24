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
# # Peer Libraries
#
# A comparison of Seattle with the other large US library systems in the federal Public Libraries
# Survey, to see what it adds to a story about how Seattle borrows books. It draws on:
#
# - **The survey files:** the administrative-entity file of every library system, FY2016-FY2024, read
#   from the ZIPs in `data/raw/pls/` as step 5 reads them, and the FY2024 documentation.
# - **Step 5:** Seattle's survey rows (`pls_seattle.csv`), as a check on how the files are read.
# - **Step 7:** yearly checkouts by format (`q1_annual.csv`).
# - **The library's publications:** published totals (`spl_published.csv`).
#
# The aim is to find out whether a peer comparison does one of three jobs in a story: show that the
# shift to digital is national, not an artifact of the 2024 cyberattack or of the library's own data;
# place Seattle on the curve, as ahead, typical, or behind; or benchmark the split, by showing whether
# Seattle's digital share of spending is unusual. Seattle is `FSCSKEY` WA0064 in the survey.

# %%
import io
import zipfile

import altair as alt
import numpy as np
import pandas as pd

from spl.config import PROCESSED_DIR, RAW_DIR
from spl.data import DISRUPTED_YEARS, published, survey
from spl.plots import AXIS, INK, INK_MUTED, INK_SOFT, SURFACE, title

_ = alt.renderers.enable("png")

YEARS = list(range(2016, 2025))
SEATTLE = "WA0064"
THRESHOLD = 500_000

VALUE_COLS = [
    "POPU_LSA",
    "TOTOPEXP",
    "TOTEXPCO",
    "PRMATEXP",
    "ELMATEXP",
    "OTHMATEX",
    "TOTCIR",
    "PHYSCIR",
    "ELMATCIR",
    "EBOOK_CIR",
    "EAUDIO_CIR",
    "EVIDEO_CIR",
    "ESERIAL_CIR",
]
FLAG_FOR = {
    "POPU_LSA": "F_POPLSA",
    "TOTOPEXP": "F_TOTOPX",
    "TOTEXPCO": "F_TOCOLX",
    "PRMATEXP": "F_PRMATX",
    "ELMATEXP": "F_ELMATX",
    "OTHMATEX": "F_OTMATX",
    "TOTCIR": "F_TOTCIR",
    "ELMATCIR": "F_EMTCIR",
    "PHYSCIR": "F_PHYSCR",
}
TEXT_COLS = ["FSCSKEY", "LIBNAME", "STABR", "C_FSCS", "C_LEGBAS", "STATSTRU", "ENDDATE", "AUTORENEW"]

# %% [markdown]
# ## 1. Loading the survey
#
# Each fiscal year's ZIP holds one administrative-entity file, one row per library system, which is
# read without extracting it. Two rules apply to the values:
#
# - Negative values are the survey's codes for missing or not applicable, so they become empty.
# - Values that IMLS imputed are dropped. The imputation flags (`F_*`) start with `R_` ("reported and
#   not imputed") or `E_` ("reported and edited for logical consistency") when the library reported
#   the value, as Appendix F of the FY2024 documentation defines them; any other flag means IMLS
#   estimated it. The ZIPs contain only the imputed files, so the flags are the only way to tell.
#   `F_TOTCIR` and `F_EMTCIR` do not exist before FY2018, so for FY2016-FY2017 a non-negative
#   circulation value counts as reported.


# %%
def read_ae(year: int) -> pd.DataFrame:
    """The administrative-entity rows of one fiscal year, with negative values empty."""
    with zipfile.ZipFile(RAW_DIR / "pls" / f"pls_fy{year}_csv.zip") as z:
        members = [n for n in z.namelist() if n.lower().endswith(".csv") and "_ae_" in n.lower().rsplit("/", 1)[-1]]
        assert len(members) == 1, f"FY{year}: expected one AE file, found {members}"
        raw = pd.read_csv(io.BytesIO(z.read(members[0])), dtype=str, encoding="latin-1", keep_default_na=False)

    raw.columns = raw.columns.str.upper()
    text = raw.reindex(columns=TEXT_COLS + list(FLAG_FOR.values()))
    values = raw.reindex(columns=VALUE_COLS).apply(pd.to_numeric, errors="coerce")

    return pd.concat([text, values.where(values >= 0)], axis=1).assign(fy=year)


pls = pd.concat([read_ae(year) for year in YEARS], ignore_index=True)

flags = pls[list(FLAG_FOR.values())].set_axis(list(FLAG_FOR), axis=1)
values = pls[list(FLAG_FOR)]
reported = flags.apply(lambda flag: flag.str[:2].isin(["R_", "E_"]))
imputed = flags.notna() & ~reported & values.notna()

blanked = flags.where(imputed).stack().dropna().rename("flag")
blanked = blanked.rename_axis(["row", "column"]).reset_index(level="column")
dropped = pls[["fy", "FSCSKEY", "LIBNAME"]].join(blanked, how="inner")
pls[list(FLAG_FOR)] = values.mask(imputed)

loaded = pd.Series(
    {
        f"library-year rows, FY{YEARS[0]}-FY{YEARS[-1]}": len(pls),
        "imputed values dropped": len(dropped),
    },
    name="count",
)
loaded.map("{:,}".format)

# %% [markdown]
# The nine files hold 83,227 library-year rows. Across all libraries, 19,009 values were imputed and
# are left out, so every value below is one a library reported.

# %% [markdown]
# ### 1.1 Cross-check against step 5
#
# Step 5 already saved Seattle's rows to `pls_seattle.csv`. If this notebook reads the files the same
# way, the values match exactly:

# %%
step5 = survey()
seattle = pls[pls["FSCSKEY"] == SEATTLE].set_index("fy")
assert seattle.index.is_unique and list(seattle.index) == YEARS, "Seattle must have exactly one row per year"

shared = ["POPU_LSA", "TOTOPEXP", "TOTEXPCO", "PRMATEXP", "ELMATEXP", "OTHMATEX", "TOTCIR", "PHYSCIR", "ELMATCIR"]
diff = (seattle[shared] - step5[shared]).abs().sum().sum()
assert diff == 0, f"Seattle's values differ from step 5 by {diff}"
print(f"Seattle's values match pls_seattle.csv in {len(shared)} columns and {len(YEARS)} years")

# %% [markdown]
# The values match, so the loader reads the files as the pipeline does, and none of Seattle's values
# in these columns was imputed.

# %% [markdown]
# ## 2. Which fields, and what they mean
#
# The definitions come from Appendix E of the FY2024 documentation:
#
# | Field      | Item | What it counts                                                               |
# | ---------- | ---- | ---------------------------------------------------------------------------- |
# | `TOTEXPCO` | 356  | Total collection spending, `PRMATEXP` + `ELMATEXP` + `OTHMATEX`              |
# | `PRMATEXP` | 353  | Print: "books, current serial subscriptions, government documents"           |
# | `ELMATEXP` | 354  | "Electronic content": e-books, e-serials, e-audio, e-video, databases        |
# | `OTHMATEX` | 355  | Other physical materials: DVDs, audio and video units, devices               |
# | `TOTCIR`   | 550  | Total circulation, `ELMATCIR` + `PHYSCIR`, summed by the web portal          |
# | `PHYSCIR`  | 553  | All physical items, "including renewals"                                     |
# | `ELMATCIR` | 552  | "Use of electronic material" with authentication and a limited loan period   |
# | `POPU_LSA` | -    | Population of the legal service area, residents only                         |
#
# What the definitions mean for a comparison:
#
# - Print spending includes magazines and newspapers.
# - Electronic spending is not e-books only. It also pays for research databases, online learning
#   platforms, and reference tools, so it is an upper bound on spending for digital books.
# - Physical circulation includes renewals, so renewal and auto-renewal policies inflate it, which
#   pulls the electronic share down.
# - Which platforms count as electronic circulation is each library's own choice.
# - Per-resident measures leave out users who are not residents.
#
# Table 8 of the documentation (p. 19) lists `ELMATEXP`, `OTHMATEX`, `TOTCIR`, and `ELMATCIR` as
# changed in FY2024, and adds circulation items by format (`EBOOK_CIR`, `EAUDIO_CIR`, `EVIDEO_CIR`,
# and `ESERIAL_CIR`). The imputation section says `ELMATCIR` and `TOTCIR` "were not imputed in FY24
# because their underlying source variables changed". Section 4 tests what this does to the numbers.
#
# First, whether the documented sums hold in the files:

# %%
circ = pls.dropna(subset=["TOTCIR", "PHYSCIR", "ELMATCIR"])
circ_holds = circ["TOTCIR"] == circ["PHYSCIR"] + circ["ELMATCIR"]

spend = pls.dropna(subset=["TOTEXPCO", "PRMATEXP", "ELMATEXP", "OTHMATEX"])
spend_holds = spend["TOTEXPCO"] == spend["PRMATEXP"] + spend["ELMATEXP"] + spend["OTHMATEX"]

identities = pd.DataFrame(
    {
        "circulation rows": circ.groupby("fy").size(),
        "TOTCIR = PHYSCIR + ELMATCIR": circ_holds.groupby(circ["fy"]).mean().map("{:.1%}".format),
        "spending rows": spend.groupby("fy").size(),
        "TOTEXPCO = PR + EL + OTH": spend_holds.groupby(spend["fy"]).mean().map("{:.1%}".format),
    }
)
identities

# %%
circ_breaks = circ[~circ_holds]

breaks_by_state = pd.crosstab(circ_breaks["STABR"], circ_breaks["fy"], margins=True, margins_name="all")
breaks_by_state = breaks_by_state.sort_values("all", ascending=False)
breaks_by_state.head(6)

# %% [markdown]
# Spending adds up in every row, and circulation in every row from FY2018. In FY2016-FY2017, 944
# rows (904 and 40), mostly in Illinois (396) and Massachusetts (347), reported a `TOTCIR` that is
# not the sum of its parts, so the measures below use the sum of the parts instead:
#
# - **E-circulation share** = `ELMATCIR / (PHYSCIR + ELMATCIR)`, which equals `ELMATCIR / TOTCIR`
#   wherever the documented sum holds.
# - **E-spending share** = `ELMATEXP / TOTEXPCO`.
# - **Collection spending per resident** = `TOTEXPCO / POPU_LSA`, in nominal dollars.
# - **E-circulations per resident** = `ELMATCIR / POPU_LSA`, which does not depend on how renewals
#   are counted.
# - Two supporting measures: collections' share of the operating budget (`TOTEXPCO / TOTOPEXP`), and
#   electronic spending per electronic circulation (`ELMATEXP / ELMATCIR`), which is rough because the
#   spending includes databases.

# %%
pls = pls.assign(
    e_circ_share=pls["ELMATCIR"] / (pls["PHYSCIR"] + pls["ELMATCIR"]),
    e_spend_share=pls["ELMATEXP"] / pls["TOTEXPCO"],
    coll_per_cap=pls["TOTEXPCO"] / pls["POPU_LSA"],
    e_circ_per_cap=pls["ELMATCIR"] / pls["POPU_LSA"],
    coll_share_opex=pls["TOTEXPCO"] / pls["TOTOPEXP"],
    e_spend_per_e_circ=pls["ELMATEXP"] / pls["ELMATCIR"],
)
MEASURES = {
    "e_circ_share": "E-circulation share",
    "e_spend_share": "E-spending share",
    "coll_per_cap": "Collection $ per resident",
    "e_circ_per_cap": "E-circulations per resident",
    "coll_share_opex": "Collections share of operating budget",
    "e_spend_per_e_circ": "Electronic $ per e-circulation",
}

# %% [markdown]
# ## 3. The peer group
#
# **Large systems** are administrative entities that meet the federal definition of a public library
# (`C_FSCS = Y`), are not temporarily closed (`STATSTRU != 23`), and serve a legal service area of at
# least 500,000 people in that fiscal year. The first filter removes, e.g., the Maryland Library for
# the Blind and Print Disabled, whose "population" is the whole state. Section 6 tries other cut-offs.


# %%
def libraries(year: int) -> pd.DataFrame:
    """Public libraries open in a fiscal year."""
    in_year = pls[pls["fy"] == year]

    return in_year[(in_year["C_FSCS"] == "Y") & (in_year["STATSTRU"] != "23")]


def peers(year: int, threshold: int = THRESHOLD) -> pd.DataFrame:
    """Public libraries open in a fiscal year that serve at least `threshold` people."""
    open_libraries = libraries(year)

    return open_libraries[open_libraries["POPU_LSA"] >= threshold]


def coverage(year: int) -> dict:
    """How many large systems report circulation and spending, and Seattle's size among them."""
    large = peers(year)
    seattle_population = large.loc[large["FSCSKEY"] == SEATTLE, "POPU_LSA"].iloc[0]

    return {
        "large systems": len(large),
        "with e-circulation": large["ELMATCIR"].notna().sum(),
        "with collection spending": large["TOTEXPCO"].notna().sum(),
        "Seattle population": int(seattle_population),
        "Seattle's size rank": int((large["POPU_LSA"] > seattle_population).sum() + 1),
    }


pd.DataFrame({year: coverage(year) for year in YEARS}).T

# %%
large_rows = pd.concat([peers(year)[["fy", "FSCSKEY"]] for year in YEARS])
dropped.merge(large_rows).sort_values(["column", "fy"]).reset_index(drop=True)

# %%
large_breaks = circ_breaks.merge(large_rows)
large_breaks["LIBNAME"] = large_breaks["LIBNAME"].str.title()

breaks_large = large_breaks.groupby("fy")["LIBNAME"].agg(systems="size", names=", ".join)
breaks_large

# %% [markdown]
# Seattle, with 779,200 residents in FY2023, is 60th of 96 by size, in the lower half of the group.
# FY2016-FY2023 circulation is complete: every large system reports it, and none of it is imputed.
# Collection spending was imputed for three system-years (Chicago in FY2016, Phoenix in FY2017 and
# FY2021), and those are left out. Los Angeles's FY2023 `OTHMATEX` is imputed but its reported total
# is kept. The broken circulation sums of FY2016-FY2017 include 9 large systems in FY2016, Boston and
# Chicago among them, and 4 in FY2017.
#
# **FY2024 is not complete.** Large systems without electronic circulation that year, with their flag
# (`U_24`: missing and not imputed, because the definition changed):

# %%
large24 = peers(2024)
missing24 = large24[large24["ELMATCIR"].isna()]
missing24[["FSCSKEY", "LIBNAME", "STABR", "POPU_LSA", "F_EMTCIR"]].sort_values("POPU_LSA", ascending=False)

# %%
missing24["STABR"].value_counts().rename("large systems without e-circulation, FY2024")

# %% [markdown]
# 17 large systems have no electronic circulation in FY2024. Twelve of them are in Florida, and the
# rest include Chicago, Multnomah County (Portland), and Boston. So FY2016-FY2023 can be compared
# across the whole group, but FY2024 circulation cannot.

# %% [markdown]
# ## 4. Are the definitions consistent?
#
# Three things could make the comparison unfair: the FY2024 change in definitions, the way Seattle
# filled in the new FY2024 items, and differences in how libraries count renewals and residents.
#
# ### 4.1 FY2024 breaks the electronic circulation series
#
# Electronic circulation grew fast before FY2024 too, so a big rise alone proves nothing. The first
# table gives the median change each year for large systems.


# %%
def yoy(col: str, before: int, after: int) -> pd.Series:
    """Change in a column from one fiscal year to the next, for the large systems of the later year."""
    current = peers(after).set_index("FSCSKEY")[col]
    previous = pls[pls["fy"] == before].set_index("FSCSKEY")[col]

    return current / previous.reindex(current.index) - 1


def median_changes(before: int, after: int) -> dict:
    """Median yearly change in circulation and electronic spending among large systems."""
    return {
        "electronic circulation": yoy("ELMATCIR", before, after).median(),
        "physical circulation": yoy("PHYSCIR", before, after).median(),
        "electronic spending": yoy("ELMATEXP", before, after).median(),
        "systems": yoy("ELMATCIR", before, after).notna().sum(),
    }


history = pd.DataFrame({f"FY{a} to FY{b}": median_changes(a, b) for a, b in zip(YEARS[:-1], YEARS[1:])}).T
rates = history.drop(columns="systems").map("{:+.1%}".format)
rates.assign(systems=history["systems"].astype(int))

# %% [markdown]
# The second test is sharper. FY2024 added a separate item for e-serials (digital magazines and
# newspapers). If e-serials were newly counted in `ELMATCIR`, libraries with more e-serial
# circulation should show a bigger jump, by about the size of that circulation. The jump is measured
# against each library's FY2023 growth, and the e-serials relative to its FY2023 e-circulation.

# %%
k22 = pls[pls["fy"] == 2022].set_index("FSCSKEY")
k23 = pls[pls["fy"] == 2023].set_index("FSCSKEY")


def jumps(threshold: int) -> pd.DataFrame:
    """FY2024 and FY2023 growth in e-circulation, and FY2024 e-serials relative to FY2023 e-circulation."""
    current = peers(2024, threshold).set_index("FSCSKEY")
    base = k23["ELMATCIR"].reindex(current.index)
    prior = k23["ELMATCIR"] / k22["ELMATCIR"] - 1

    frame = pd.DataFrame(
        {
            "jump": current["ELMATCIR"] / base - 1,
            "prior": prior.reindex(current.index),
            "eserial_rel": current["ESERIAL_CIR"] / base,
        }
    )

    return frame.replace([np.inf, -np.inf], np.nan).dropna()


def excess_slope(frame: pd.DataFrame) -> tuple[float, float]:
    """Slope and intercept of the excess FY2024 jump against relative e-serials."""
    excess = frame["jump"] - frame["prior"].median()
    slope, intercept = np.polyfit(frame["eserial_rel"], excess, 1)

    return slope, intercept


dr = jumps(THRESHOLD)
SLOPE, INTERCEPT = excess_slope(dr)

dr100 = jumps(100_000)
SLOPE100, INTERCEPT100 = excess_slope(dr100)

fits = pd.DataFrame(
    {
        "systems": [len(dr), len(dr100)],
        "intercept": [INTERCEPT, INTERCEPT100],
        "slope": [SLOPE, SLOPE100],
    },
    index=pd.Index(["serving 500,000+", "serving 100,000+"], name="excess FY2024 jump against e-serials"),
)
fits.round({"intercept": 3, "slope": 2})

# %%
k24 = large24.set_index("FSCSKEY")
base23 = k23["ELMATCIR"].reindex(k24.index)
chg = pd.DataFrame(
    {
        "physical": k24["PHYSCIR"] / k23["PHYSCIR"].reindex(k24.index),
        "electronic (as reported)": k24["ELMATCIR"] / base23,
        "electronic minus e-serials": (k24["ELMATCIR"] - k24["ESERIAL_CIR"]) / base23,
    }
)
chg = chg - 1

median_chg = chg.median().rename("median change, FY2023 to FY2024")
median_chg.map("{:+.1%}".format)

# %%
thirds = pd.qcut(dr["eserial_rel"], 3, labels=["fewest third", "middle third", "most third"])
terciles = dr.groupby(thirds.rename("e-serials, relative to FY2023 e-circulation"), observed=True).agg(
    eserials=("eserial_rel", "median"),
    jump_FY2024=("jump", "median"),
    growth_FY2023=("prior", "median"),
    systems=("jump", "size"),
)
terciles.drop(columns="systems").map("{:+.1%}".format).assign(systems=terciles["systems"])

# %% [markdown]
# Before COVID-19, large systems' electronic circulation grew 14-21% a year, and in FY2023 it grew
# about 13.5%. The FY2024 median of about +22% is not extreme on its own, but its pattern is telling.
# Systems with the fewest e-serials grew at roughly their previous rate (about 12%, against 11%).
# Systems with the most e-serials jumped about 28%, against 16% the year before. Across large
# systems, the extra rise grows almost one-for-one with each library's e-serial circulation (slope
# about 1.0), which is what newly counting e-serials in `ELMATCIR` would produce. Without them, the
# median FY2024 rise is about 9%.
#
# This is strong evidence of a definition break for most large systems, although the FY2023
# documentation is not among the downloaded files to confirm it. Across all systems serving 100,000
# or more, the slope is somewhat flatter (about 0.8), which fits most libraries counting e-serials
# for the first time and some having counted them already, an inconsistency in itself. **FY2024
# electronic circulation is not comparable with earlier years, so FY2023 is the latest usable year
# for circulation.**

# %% [markdown]
# ### 4.2 Seattle's FY2024 e-book figure appears to include e-audiobooks
#
# The data quality notebook found that the survey's FY2024 electronic circulation for Seattle
# disagrees with the library's published figure by about 2 million checkouts. The new format items
# help explain the gap. The table compares them with the project's own 2024 checkouts (step 7) and the
# library's published figures.

# %%
sea24 = pls[(pls["fy"] == 2024) & (pls["FSCSKEY"] == SEATTLE)].iloc[0]

q1 = pd.read_csv(PROCESSED_DIR / "q1_annual.csv")
own = q1[q1["year"] == 2024].set_index("format")["checkouts"]
own_digital = own["E-book"] + own["E-audiobook"]

pub = published()
pub_share = pub["2024", "checkouts_e_materials"] / pub["2024", "checkouts_total"]

rows = {
    "EBOOK_CIR vs e-books + e-audiobooks (project data)": (sea24["EBOOK_CIR"], own_digital),
    "EBOOK_CIR vs e-books + e-audiobooks (published)": (sea24["EBOOK_CIR"], pub["2024", "checkouts_digital_books"]),
    "EAUDIO_CIR vs e-audiobooks (project data)": (sea24["EAUDIO_CIR"], own["E-audiobook"]),
    "ELMATCIR vs published e-materials": (sea24["ELMATCIR"], pub["2024", "checkouts_e_materials"]),
    "TOTCIR vs published total checkouts": (sea24["TOTCIR"], pub["2024", "checkouts_total"]),
}
cmp = pd.DataFrame.from_dict(rows, orient="index", columns=["survey FY2024", "project data / published"])
cmp["ratio"] = (cmp["survey FY2024"] / cmp["project data / published"]).round(3)

corrected_el = sea24["ELMATCIR"] - sea24["EAUDIO_CIR"]
corrected_tot = sea24["TOTCIR"] - sea24["EAUDIO_CIR"]
SEA24_CORRECTED_SHARE = corrected_el / corrected_tot

cmp.astype({"survey FY2024": int, "project data / published": int})

# %%
corrected = pd.Series(
    {
        "e-share as reported": f"{sea24['e_circ_share']:.1%}",
        "electronic circulation, e-audiobooks counted once": f"{corrected_el:,.0f}",
        "total circulation, e-audiobooks counted once": f"{corrected_tot:,.0f}",
        "total, as a share of published total": f"{corrected_tot / pub['2024', 'checkouts_total']:.1%}",
        "e-share, e-audiobooks counted once": f"{SEA24_CORRECTED_SHARE:.1%}",
        "published e-materials share": f"{pub_share:.1%}",
    },
    name="Seattle, FY2024",
)
corrected

# %% [markdown]
# Seattle's `EBOOK_CIR` (5.43 million) is within about 1% of e-books **plus** e-audiobooks in the
# project's data (5.37 million), and matches the library's published 5.4 million e-books and
# e-audiobooks for 2024. `EAUDIO_CIR` (2.55 million) then counts the e-audiobooks a second time.
# Removing that second count brings total circulation to within about 5% of the published 10.8
# million (95.6%), and the e-share to 56.8%, against the published 58.3%. This explains most of the
# gap the data quality notebook found. It is strongly supported, but the library has not confirmed
# it.
#
# Other systems also seem to have filled in the new format items in different ways, so the items
# cannot be used to compare e-books with e-audiobooks across libraries. The screen below flags
# systems whose `EBOOK_CIR` alone is close to or above their whole FY2023 electronic circulation:

# %%
fmt = large24.assign(
    eaudio_per_ebook=large24["EAUDIO_CIR"] / large24["EBOOK_CIR"],
    ebook_vs_prior_total=large24["EBOOK_CIR"] / large24["FSCSKEY"].map(k23["ELMATCIR"]),
)
no_audio = fmt[fmt["EBOOK_CIR"].notna() & fmt["EAUDIO_CIR"].isna()]
middle = fmt["eaudio_per_ebook"].quantile([0.25, 0.75])

format_items = pd.Series(
    {
        "large systems": len(fmt),
        "EBOOK_CIR reported, EAUDIO_CIR missing": len(no_audio),
        "  of which in Florida": (no_audio["STABR"] == "FL").sum(),
        "e-audio per e-book, 25th percentile": f"{middle[0.25]:.2f}",
        "e-audio per e-book, 75th percentile": f"{middle[0.75]:.2f}",
    },
    name="FY2024",
)
format_items

# %%
screen_cols = ["LIBNAME", "STABR", "EBOOK_CIR", "EAUDIO_CIR", "eaudio_per_ebook", "ebook_vs_prior_total"]
suspicious = fmt[fmt["ebook_vs_prior_total"] > 0.9][screen_cols]
suspicious.sort_values("ebook_vs_prior_total", ascending=False).round(2)

# %% [markdown]
# Twelve large systems (eleven in Florida, plus Multnomah County) report e-books but no e-audio, so
# all their digital loans probably sit in `EBOOK_CIR`. Timberland reports 0.08 e-audio loans per
# e-book loan, and Nashville 0.44, against a middle half of about 0.75-1.08. Seattle's 0.47 looks low
# for the same reason. The format items are therefore left out of the comparison.

# %% [markdown]
# ### 4.3 Renewals, residents, and fiscal years differ between libraries
#
# Physical circulation includes renewals, and FY2024 added a field saying whether a library renews
# loans automatically (`AUTORENEW`). Each automatic renewal adds to physical circulation, which makes
# a library look less digital than it is. The FY2024 field is the only record of the policy, and
# policies may have changed over time.

# %%
large23 = peers(2023)
p23 = large23.set_index("FSCSKEY")
auto = large24.set_index("FSCSKEY")["AUTORENEW"]
renew = pd.DataFrame({"AUTORENEW (FY2024)": auto, "e-share FY2023": p23["e_circ_share"].reindex(auto.index)})

by_policy = renew.groupby("AUTORENEW (FY2024)")["e-share FY2023"].agg(["count", "median"])
by_policy["Seattle's policy"] = by_policy.index == auto[SEATTLE]
by_policy.assign(median=by_policy["median"].map("{:.1%}".format))

# %%
ends = large23["ENDDATE"].str[:5].value_counts(normalize=True)
ends.rename_axis("FY2023 year ends (MM/DD)").rename("share of large systems").map("{:.0%}".format)

# %%
LEGAL_BASIS = {
    "CO": "county",
    "CI": "city",
    "LD": "library district",
    "MJ": "multi-jurisdictional",
    "CC": "city-county",
    "NP": "non-profit",
    "OT": "other",
}
legal = large23["C_LEGBAS"].map(LEGAL_BASIS).value_counts()
legal.rename_axis("legal basis").rename("large systems, FY2023")

# %% [markdown]
# In FY2023, large systems that do not auto-renew had a median e-share about 6 points higher than
# those that do. Seattle auto-renews, so its e-share is, if anything, understated against peers that
# do not. Other differences cannot be adjusted for:
#
# - **Population** counts residents of the legal service area only. County systems usually leave out
#   cities that have their own library, and a library that issues cards to non-residents looks busier
#   per resident.
# - **Fiscal years** differ. Among large systems in FY2023, the year ends in June for about half, in
#   December for under a third (Seattle among them), and in September for about a fifth.
# - **Dollars** are nominal and not adjusted for local costs, and Seattle and San Francisco are
#   expensive cities.
#
# E-circulations per resident avoid the renewals problem but not the population one, and the e-share
# avoids the population problem but not the renewals one. Where both put Seattle in the same place,
# the conclusion does not depend on either definition.

# %% [markdown]
# ## 5. Where Seattle ranks
#
# Rank 1 is the highest value. The FY2024 circulation measures are shown for completeness but are
# not comparable (section 4), and Seattle's FY2024 e-share is also given with the e-audiobooks
# counted once.


# %%
def with_seattle(group: pd.DataFrame, year: int) -> pd.DataFrame:
    """A peer group with Seattle's row added if it is not already in it."""
    seattle_row = pls[(pls["fy"] == year) & (pls["FSCSKEY"] == SEATTLE)]

    return pd.concat([group, seattle_row]).drop_duplicates("FSCSKEY").set_index("FSCSKEY")


def rank_table(year: int) -> pd.DataFrame:
    """Seattle's value and rank on each measure among large systems, with the median, 90th percentile, and top."""
    group = with_seattle(peers(year), year)
    measures = group[list(MEASURES)]
    leaders = group.loc[measures.idxmax(), "LIBNAME"].str.title()

    table = pd.DataFrame(
        {
            "Seattle": measures.loc[SEATTLE],
            "rank": measures.rank(ascending=False, method="min").loc[SEATTLE].astype(int),
            "of": measures.count(),
            "median": measures.median(),
            "Seattle / median": measures.loc[SEATTLE] / measures.median(),
            "90th pct": measures.quantile(0.9),
            "highest": measures.max(),
            "highest is": leaders.to_numpy(),
        }
    )

    return table.rename(index=MEASURES)


ranks = pd.concat({f"FY{year}": rank_table(year) for year in [2019, 2023, 2024]})
ranks.round(3)

# %%
shares24 = large24["e_circ_share"].dropna()
corrected_rank = pd.Series(
    {
        "e-share": f"{SEA24_CORRECTED_SHARE:.1%}",
        "rank": (shares24 > SEA24_CORRECTED_SHARE).sum() + 1,
        "of": len(shares24),
    },
    name="Seattle FY2024, e-audiobooks counted once",
)
corrected_rank

# %%
show_cols = ["LIBNAME", "STABR", "POPU_LSA", "e_circ_share", "e_spend_share", "coll_per_cap", "e_circ_per_cap"]
leading = {
    MEASURES[measure]: large23.nlargest(12, measure)[show_cols].reset_index(drop=True)
    for measure in ["e_circ_share", "e_circ_per_cap", "e_spend_share", "coll_per_cap"]
}
pd.concat(leading, names=["FY2023, highest", None]).round(3)

# %% [markdown]
# Reading the FY2023 ranks:
#
# - **E-circulation share:** Seattle 49%, 9th of 96, against a median of 35%. Seattle is in the top
#   tenth, but Boston, Los Angeles, Buffalo, Broward County, Philadelphia, LA County, Detroit, and
#   Hillsborough County are further along. **Seattle is not the frontier.**
# - **E-circulations per resident:** Seattle 7.5, 1st, against a median of 1.8, so Seattle is about
#   four times the typical large system. Boston (7.4) and Multnomah County (7.2) are close behind, so
#   the honest description is "one of the top three".
# - **Collection spending per resident:** $13.21, 4th, about three times the $4.51 median. Only San
#   Francisco, Cuyahoga County, and Jefferson County spend more. Collections are an ordinary share of
#   Seattle's operating budget (11%, close to the median), so the high figure reflects a well-funded
#   library overall.
# - **E-spending share:** 62%, 18th, against a median of 51%. Several large systems already spend
#   more than 70% of their collection budget on electronic content, e.g., Gwinnett County, Harris
#   County, and Los Angeles.
# - **Electronic spending per e-circulation:** about $1.10, a little below the $1.23 median. This is
#   rough because `ELMATEXP` includes databases, but Seattle is not paying unusually much per digital
#   loan. Its digital bill is high because its digital demand is high.

# %% [markdown]
# ## 6. Does the picture depend on the peer group?
#
# The cut-off of 500,000 is a choice. Seattle's ranks for cut-offs of 250,000 and 1,000,000, and
# among the 25 most populous systems, with Seattle added where it falls outside the group:


# %%
def seattle_ranks(group: pd.DataFrame, year: int) -> dict:
    """Seattle's rank on the four main measures within a group, as 'rank of n'."""
    measures = with_seattle(group, year)[["e_circ_share", "e_circ_per_cap", "e_spend_share", "coll_per_cap"]]
    ranks = measures.rank(ascending=False, method="min").loc[SEATTLE]

    return {MEASURES[m]: f"{int(ranks[m])} of {measures[m].count()}" for m in measures}


groups = {}
for year in [2019, 2023]:
    groups[(f"FY{year}", ">= 250,000")] = peers(year, 250_000)
    groups[(f"FY{year}", ">= 500,000")] = peers(year)
    groups[(f"FY{year}", ">= 1,000,000 (+ Seattle)")] = peers(year, 1_000_000)
    groups[(f"FY{year}", "top 25 by population (+ Seattle)")] = libraries(year).nlargest(25, "POPU_LSA")

pd.DataFrame({key: seattle_ranks(group, int(key[0][2:])) for key, group in groups.items()}).T

# %%
smallest_top25 = groups[("FY2023", "top 25 by population (+ Seattle)")]["POPU_LSA"].min()
populations = pd.Series(
    {"Seattle": seattle.loc[2023, "POPU_LSA"], "smallest of the 25 most populous": smallest_top25},
    name="residents, FY2023",
)
populations.map("{:,.0f}".format)

# %% [markdown]
# Seattle's place holds whichever group is used:
#
# - **E-circulations per resident:** 1st in every FY2023 group, and 1st-3rd in FY2019.
# - **E-circulation share:** 7th-11th in the two broader groups, within the top tenth in each. It is
#   4th-6th among the largest systems, and never 1st.
# - **Collection spending per resident:** 1st-10th.
#
# Seattle (779,200 residents) is smaller than any of the 25 most populous systems, the smallest of
# which serves 1,293,651 people. Among those 25 it is the top spender per resident, because San
# Francisco and the other systems that spend more are left out.
#
# Is higher spending simply buying a higher digital share? A rank correlation among the FY2023 large
# systems:

# %%
rho = large23[["coll_per_cap", "e_circ_share", "e_circ_per_cap"]].corr(method="spearman")["coll_per_cap"]
correlations = rho.drop("coll_per_cap").rename(index=MEASURES)
correlations.rename("Spearman correlation with collection $ per resident, FY2023").round(2)

# %% [markdown]
# Spending per resident is only weakly related to digital share (rank correlation 0.31), and
# strongly to digital loans per resident (0.82): libraries that spend more per resident also
# lend more digital items per resident. This is a correlation within one year and says nothing about
# cause, so a story should not claim that money buys digital use.

# %% [markdown]
# ## 7. Is Seattle ahead of the curve? The trend, FY2016-FY2023
#
# The trend uses a fixed panel: the FY2023 large systems that report e-circulation in every year
# from FY2016 to FY2023, so systems entering or leaving the group cannot move the median.

# %%
TREND_YEARS = list(range(2016, 2024))

keys23 = large23["FSCSKEY"]
in_window = pls[pls["FSCSKEY"].isin(keys23) & pls["fy"].isin(TREND_YEARS)]
years_reported = in_window.dropna(subset=["e_circ_share"]).groupby("FSCSKEY")["fy"].nunique()
panel_keys = years_reported[years_reported == len(TREND_YEARS)].index

fixed = in_window[in_window["FSCSKEY"].isin(panel_keys)].copy()
fixed["rank"] = fixed.groupby("fy")["e_circ_share"].rank(ascending=False, method="min")

panel_size = pd.Series({"FY2023 large systems": len(keys23), "in the fixed panel": len(panel_keys)}, name="systems")
panel_size

# %%
by_year = fixed.groupby("fy")
trend = by_year["e_circ_share"].quantile([0.25, 0.5, 0.75]).unstack()
trend.columns = ["q25", "median", "q75"]
trend["median_spend_share"] = by_year["e_spend_share"].median()
trend["median_coll_per_cap"] = by_year["coll_per_cap"].median()

sea_t = fixed[fixed["FSCSKEY"] == SEATTLE].set_index("fy")
trend["seattle"] = sea_t["e_circ_share"]
trend["seattle_rank"] = sea_t["rank"].astype(int)
trend["gap_points"] = (trend["seattle"] - trend["median"]) * 100
trend["seattle_spend_share"] = sea_t["e_spend_share"]

trend.round(3)

# %% [markdown]
# How many years behind Seattle is the median? Each recent median is matched with the closest of
# Seattle's own shares in earlier years, leaving out the COVID-19 years:

# %%
normal_years = [year for year in TREND_YEARS if year not in DISRUPTED_YEARS]


def closest_seattle_year(year: int) -> dict:
    """The earlier normal year in which Seattle's e-share was closest to the median of a given year."""
    target = trend.loc[year, "median"]
    candidates = trend.loc[[y for y in normal_years if y < year], "seattle"]
    best = (candidates - target).abs().idxmin()

    return {
        "median year": year,
        "median share": f"{target:.1%}",
        "closest Seattle year": best,
        "Seattle share then": f"{candidates[best]:.1%}",
        "years behind": year - best,
    }


lag = pd.DataFrame([closest_seattle_year(year) for year in [2022, 2023]])
lag

# %% [markdown]
# The whole field moves in the same direction. The fixed panel keeps 93 of the 96 FY2023 large
# systems. Its median e-share went from 12% in FY2016 to 19% in FY2019 and 35% in FY2023, and
# Seattle's lead over the median grew from about 8 to about 14 points. Its rank stayed between 7th
# and 12th in normal years. The COVID-19 years scramble it: Seattle was 1st in FY2020, when its
# branches were closed for longer, and 19th in FY2021. The median system in FY2022-FY2023 looked like
# Seattle in FY2019. So **Seattle is about three to four years ahead of the typical large system,
# and behind a handful.** "Seattle previews the future" is true for most large libraries, but not as
# a claim that Seattle leads the country.

# %% [markdown]
# ## 8. Charts
#
# Exploratory versions in the project's chart style. Peers are in a neutral grey and Seattle in ink
# with a direct label, so no new color competes with the colors of print, e-books, and
# e-audiobooks. The titles state the takeaway and are built from the numbers.

# %%
t = trend.reset_index()
n_panel = len(panel_keys)
last = t[t["fy"] == 2023].iloc[0]

x = alt.X("fy:O", title=None, axis=alt.Axis(labelAngle=0, labelExpr="'FY' + datum.value"))
y = alt.Y("q25:Q", title="Electronic share of circulation", axis=alt.Axis(format="%", values=[0, 0.2, 0.4, 0.6]))
band = alt.Chart(t).mark_area(color=AXIS, opacity=0.45).encode(x=x, y=y, y2="q75:Q")

med_line = alt.Chart(t).mark_line(color=INK_SOFT, strokeWidth=2, strokeDash=[4, 3]).encode(x="fy:O", y="median:Q")
sea_point = alt.OverlayMarkDef(color=INK, size=50)
sea_line = alt.Chart(t).mark_line(color=INK, strokeWidth=2.5, point=sea_point).encode(x="fy:O", y="seattle:Q")

labels = pd.DataFrame(
    [
        {"fy": 2023, "y": last["seattle"], "text": f"Seattle {last['seattle']:.0%}", "c": INK},
        {"fy": 2023, "y": last["median"], "text": f"Median {last['median']:.0%}", "c": INK_SOFT},
        {"fy": 2023, "y": (last["q25"] + last["median"]) / 2 - 0.02, "text": "Middle half", "c": INK_MUTED},
    ]
)
lab = alt.Chart(labels).mark_text(align="left", dx=8, fontSize=12)
lab = lab.encode(x="fy:O", y="y:Q", text="text:N", color=alt.Color("c:N", scale=None))

covid_label = pd.DataFrame({"fy": [2020], "y": [0.72], "text": ["COVID-19 closures"]})
covid = alt.Chart(covid_label).mark_text(fontSize=11, color=INK_MUTED).encode(x="fy:O", y="y:Q", text="text:N")

heading = f"Every large library is going digital; Seattle has stayed about {round(last['gap_points'])} points ahead"
subtitle = [
    f"Electronic share of total circulation, {n_panel} US public library systems serving 500,000+ people, "
    "FY2016-FY2023.",
    "FY2024 left out: the survey changed its definitions. Physical circulation includes renewals.",
]
trend_chart = band + med_line + sea_line + lab + covid
trend_chart.properties(width=560, height=300, title=title(heading, subtitle))

# %%
rng = np.random.default_rng(7)
strip_cols = ["fy", "row", "FSCSKEY", "LIBNAME", "STABR", "e_circ_per_cap", "e_circ_share"]
strip = pd.concat([peers(year).assign(row=i) for i, year in enumerate([2023, 2019])])[strip_cols]
strip = strip.dropna(subset=["e_circ_per_cap"])
is_seattle = strip["FSCSKEY"] == SEATTLE
jitter = rng.uniform(-0.28, 0.28, len(strip))
strip["y"] = strip["row"] + np.where(is_seattle, 0, jitter)
strip["name"] = strip["LIBNAME"].str.title()

meds = strip.groupby(["fy", "row"])["e_circ_per_cap"].median().reset_index()
sea = strip[is_seattle]
s23 = sea.loc[sea["fy"] == 2023, "e_circ_per_cap"].iloc[0]
m23 = meds.loc[meds["fy"] == 2023, "e_circ_per_cap"].iloc[0]
assert len(sea) == 2 and sea.set_index("fy")["e_circ_per_cap"].idxmax() == 2023

runners_up = strip[(strip["fy"] == 2023) & ~is_seattle].nlargest(2, "e_circ_per_cap")
short_names = runners_up["LIBNAME"].str.title().str.replace(r" (Public )?Library$", "", regex=True)
runners_up_values = runners_up.set_index(short_names)["e_circ_per_cap"]
runners_up_text = " and ".join(f"{name} ({value:.1f})" for name, value in runners_up_values.items())

row_labels = "datum.value == 1 ? 'FY2019' : 'FY2023'"
y_axis = alt.Axis(values=[0, 1], labelExpr=row_labels, grid=False, ticks=False, domain=False, labelFontSize=12)
yax = alt.Y("y:Q", scale=alt.Scale(domain=[-0.55, 1.6]), title=None, axis=y_axis)
x_axis = alt.Axis(values=list(range(9)), format="d")
x_title = "Electronic circulations per resident"
xax = alt.X("e_circ_per_cap:Q", title=x_title, scale=alt.Scale(domain=[0, 8]), axis=x_axis)

dots = alt.Chart(strip[~is_seattle]).mark_circle(size=70, color=AXIS, opacity=0.85, stroke=SURFACE, strokeWidth=1)
dots = dots.encode(x=xax, y=yax)
sea_dot = alt.Chart(sea).mark_circle(size=150, color=INK, opacity=1, stroke=SURFACE, strokeWidth=2).encode(x=xax, y=yax)

sea_text = sea.assign(text="Seattle " + sea["e_circ_per_cap"].round(1).astype(str))
sea_lab = alt.Chart(sea_text).mark_text(dy=-16, fontSize=12, fontWeight=600, color=INK)
sea_lab = sea_lab.encode(x=xax, y=yax, text="text:N")

med_tick = alt.Chart(meds.assign(y=meds["row"])).mark_tick(color=INK_SOFT, thickness=2, size=44).encode(x=xax, y=yax)
med_text = meds.assign(y=meds["row"] + 0.42, text="median " + meds["e_circ_per_cap"].round(1).astype(str))
med_lab = alt.Chart(med_text).mark_text(fontSize=11, color=INK_SOFT).encode(x=xax, y="y:Q", text="text:N")

n23 = (strip["fy"] == 2023).sum()
n19 = (strip["fy"] == 2019).sum()
heading = f"Seattle lends about {s23 / m23:.0f} times the typical large system's digital items per resident"
subtitle = [
    f"Electronic circulation per resident, {n23} US public library systems serving 500,000+ people (FY2023) "
    f"and {n19} (FY2019).",
    f"{runners_up_text} are close behind. Each dot is one library system.",
]
strip_chart = dots + med_tick + med_lab + sea_dot + sea_lab
strip_chart.properties(width=640, height=220, title=title(heading, subtitle))

# %% [markdown]
# The trend chart shows the field moving together with Seattle ahead of the middle half, and the dot
# strip shows how far Seattle stands out per resident. Of the two, the dot strip carries the clearer
# result.

# %% [markdown]
# ## 9. Peer table (FY2023)
#
# The 25 most populous systems, plus Seattle and four systems that people would expect to see (San
# Francisco, Boston, Denver, and Multnomah County). FY2023 is the latest year in which circulation is
# comparable.

# %%
d23 = libraries(2023)
top25 = d23.nlargest(25, "POPU_LSA")["FSCSKEY"]
extra = [SEATTLE, "CA0114", "MA0035", "CO0034", "OR0063"]  # Seattle, San Francisco, Boston, Denver, Multnomah County

table_cols = ["LIBNAME", "STABR", "POPU_LSA", "e_circ_share", "e_spend_share", "coll_per_cap", "e_circ_per_cap"]
tbl = d23[d23["FSCSKEY"].isin(set(top25) | set(extra))].sort_values("POPU_LSA", ascending=False)
peer_table = tbl[table_cols].assign(LIBNAME=tbl["LIBNAME"].str.title(), in_top_25=tbl["FSCSKEY"].isin(top25))
peer_table.round({"e_circ_share": 3, "e_spend_share": 3, "coll_per_cap": 2, "e_circ_per_cap": 2}).reset_index(drop=True)

# %% [markdown]
# The table is the backup for questions about a particular library: every figure the verdict uses
# can be looked up in it.

# %% [markdown]
# ## 10. Key facts
#
# The figures the verdict rests on, from the tables above:
#
# - **E-circulation share, FY2023:** Seattle 49.3%, 9th of 96 large systems, against a median of
#   34.8%; the highest is Boston at 69.1%. In FY2019 Seattle was 32.3%, 7th of 92, against a median
#   of 18.7%.
# - **E-circulations per resident, FY2023:** Seattle 7.46, 1st, against a median of 1.82, a ratio
#   of 4.1.
# - **Collection spending per resident, FY2023:** Seattle $13.21, 4th, against a median of $4.51, a
#   ratio of 2.9.
# - **E-spending share, FY2023:** Seattle 62.3%, 18th, against a median of 50.5% and a 90th
#   percentile of 66.1%.
# - **Collections share of the operating budget, FY2023:** Seattle 11.1%, against a median of
#   10.9%.
# - **Electronic spending per e-circulation, FY2023:** Seattle $1.10, against a median of $1.23.
# - **Fixed panel of 93 systems:** the median e-share was 11.6% in FY2016, 18.6% in FY2019, and
#   34.9% in FY2023; Seattle's was 20.0%, 32.3%, and 49.3%, so the gap grew from 8.4 to 14.4
#   points.
# - **FY2023 to FY2024, large systems:** the median change in electronic circulation is +21.9%
#   (+9.2% without e-serials), against +13.5% from FY2022 to FY2023; physical circulation changed
#   +0.8%.
# - **The FY2024 jump against e-serials:** slope 1.03; by third of e-serials the jumps were +11.9%,
#   +22.3%, and +27.6%, against +10.5%, +14.7%, and +15.9% the year before. Across systems serving
#   100,000 or more, the slope is 0.76.
# - **FY2024 coverage:** 17 of 98 large systems have no electronic circulation.
# - **Spearman correlations, FY2023:** collection spending per resident against e-share 0.31, and
#   against e-circulations per resident 0.82.
# - **Seattle, FY2024:** `EBOOK_CIR` is 5,425,793, against 5,366,644 e-books and e-audiobooks in
#   the project's data; the e-share is 65.3% as reported, and 56.8% with e-audiobooks counted once.

# %% [markdown]
# ## Verdict
#
# The comparison gives context but does not change the decision. The shift to digital is national:
# among the same 93 large systems, the median e-share roughly tripled, from 12% in FY2016 to 35% in
# FY2023. Seattle is ahead of most but not the leader: 9th of 96 on e-share, three to four years
# ahead of the median, and its residents borrow about 7.5 digital items each a year, about four times
# the median. The split, though, depends on Seattle's own demand and costs, which the other notebooks
# measure from better data, and the latest survey year cannot be compared: FY2024 changed the
# definitions, and Seattle's figure counts e-audiobooks twice. At most, the comparison can frame why
# Seattle matters.
