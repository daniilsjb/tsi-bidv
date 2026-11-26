"""Step 12: build the data behind the story page, story/index.html.

The page reads one object, window.STORY_DATA, from story/data/story-data.js. Every number in it is computed here
from data/processed/ and the October title rows, or taken from the library's published figures in data/external/,
with the definitions of the earlier steps:
- demand and momentum: the cleaned monthly checkouts and question 1's growth rates and 12-month totals. Print counts
  first checkouts; the "renewals" basis uses the library's published print totals (2023, 2025), and for
  January-August 2026 scales print first checkouts by the 2025 ratio of the two
- "of every 100": largest-remainder rounding, so every row adds up to exactly 100
- children's and teen books, picture books, and comics: subject-heading markers on the October 2019 and October 2025
  title rows
- cost per checkout and price multiples: question 2; loans per copy: checkouts over copies or print volumes
- scenarios: question 4, with children's print protected. Picture books keep their 2025 print spending and the rest
  of print follows question 4. The levy's added money for e-books and e-audiobooks ($9.4M) is spread evenly over
  2027-2033; each year's money available is that share plus that year's print savings against 2025, and each year's
  need is that year's digital spending minus 2025's
- policy: what the queue rule is worth (half of digital spending, the library's 2024 share, scaling with licenses per
  hold against 10 holds per license), the holds per license the high path's money buys, and a price sensitivity (book
  prices rising 1% a year, an assumption)

Then every number that the page states is checked against the computed values; a number that does not match fails the
step, and the page itself is never changed here. The page's fonts are embedded in a stylesheet, so that the page also
works when opened from disk.

Writes to story/:
- data/story-data.js: window.STORY_DATA = {...};
- data/hundred_books.csv: the "of every 100 books" rows, with counts and exact shares
- data/monthly_checkouts.csv: first checkouts per month and format, with the event windows
- data/cost.csv: prices, multiples, cost per checkout, and loans per copy
- data/scenarios_annual.csv: need, money available, and gap per scenario and year, 2027-2033
- data/levy.csv: levy money, vote, and materials budget
- css/fonts.css: the fonts in assets/fonts/, inlined
"""

import base64
import html
import json
import math
import re
import sys
from datetime import date
from html.parser import HTMLParser

import duckdb
import numpy as np
import pandas as pd

from spl.config import EXTERNAL_DIR, PROCESSED_DIR, PROJECT_ROOT, RAW_DIR
from spl.data import FORMATS, FULL_YEARS, MATERIALS, annual, monthly, survey

STORY = PROJECT_ROOT / "story"
STORY_DATA_DIR = STORY / "data"
PAGE = STORY / "index.html"
FONTS_DIR = STORY / "assets" / "fonts"
FONTS_CSS = STORY / "css" / "fonts.css"

BASE_YEAR = 2025
LEVY_YEARS = list(range(2027, 2034))
SCENARIOS = ["Low", "Central", "High"]
DIGITAL = ["E-book", "E-audiobook"]
LATEST = "Latest, Jan-Aug 2026 vs Jan-Aug 2025"
KEY = {"Print": "print", "E-book": "ebook", "E-audiobook": "eaudiobook"}  # format names in spl_published.csv
QUEUE_RULES = (10, 5)  # people waiting per license on the cost and levers steps: an illustration, not library policy
QUEUE_TARGETS = (5, 9, 12)  # holds per license compared with the reference of 10
PRICE_RISE = 0.01  # book prices rising 1% a year, an assumption for scale: the library publishes no price index
BREAK_EVEN = 50_000  # a year whose money exceeds its need by less than this counts as break-even
CURBSIDE = "curbside_pickup"  # when print borrowing restarted in 2020
PARTS = ("theo", "demand", "cost", "peers", "children", "levy", "scen", "policy")  # the computed sections

# The disruptions shaded on the chart, with the last month each one affected: the buildings stayed mostly closed
# through 2020, and the cyberattack paused digital purchases for two months from late May 2024.
EVENT_ENDS = {"covid_closure": "2020-12", "cyberattack": "2024-07"}

# Children's and teen books, picture books, and comics, as in the story notebook. Print records carry Library of
# Congress headings and OverDrive records BISAC-style categories, so each has its own children's marker; adult
# headings about juvenile delinquency and justice are excluded.
KIDS_PRINT = re.compile(
    r"juvenile(?!\s+(?:delinquen|detention|justice|homicide|court|offend|correction|parole|prison))"
    r"|picture books|young adult|readers publications|stories in rhyme|board books",
    re.I,
)
KIDS_DIGITAL = re.compile(r"juvenile|young adult|picture book|beginning reader", re.I)
COMICS_PRINT = re.compile(r"graphic novels|comic books|comics\b|cartoons and comics", re.I)
PICTURE_BOOK = re.compile(r"picture book", re.I)

NUMBER_WORDS = "zero one two three four five six seven eight nine ten eleven twelve".split()

FONT_FACES = [  # family, file, weight range, style
    ("Inter Story", "inter-latin-wght.woff2", "100 900", "normal"),
    ("Source Serif Story", "source-serif-4-latin-wght.woff2", "200 900", "normal"),
    ("Source Serif Story", "source-serif-4-latin-wght-italic.woff2", "200 900", "italic"),
]


class Published:
    """The library's published figures and their sources, recording which sources the story uses."""

    def __init__(self) -> None:
        figures = pd.read_csv(EXTERNAL_DIR / "spl_published.csv", dtype={"period": str})
        self.figures = figures.set_index(["period", "metric"])
        sources = pd.read_csv(EXTERNAL_DIR / "sources.csv", dtype=str, keep_default_na=False)
        events = pd.read_csv(EXTERNAL_DIR / "events.csv", dtype=str, keep_default_na=False)
        self.sources = sources.set_index("source_id")
        self.events = events.set_index("event_id")
        self.used = {"socrata_checkouts_metadata", "imls_pls"}  # the checkouts data and the federal survey

    def row(self, period: str, metric: str) -> pd.Series:
        """The figure's row: value, unit, source_id, location, and quote."""
        row = self.figures.loc[(period, metric)]
        self.used.add(row["source_id"])

        return row

    def value(self, period: str, metric: str) -> float:
        """The figure's value."""
        return float(self.row(period, metric)["value"])

    def event(self, event_id: str) -> pd.Series:
        """The event's row: start, end, label, description, and source_id."""
        row = self.events.loc[event_id]
        self.used.add(row["source_id"])

        return row

    def date(self, source_id: str) -> pd.Timestamp:
        """The source's publication date."""
        return pd.Timestamp(self.sources.at[source_id, "published"])


class Checks:
    """Named pass-or-fail checks, printed at the end."""

    def __init__(self) -> None:
        self.items: list[tuple[str, bool, str]] = []

    def add(self, name: str, ok: bool, detail: str = "") -> None:
        self.items.append((name, bool(ok), detail))

    def failed(self) -> int:
        """The number of failed checks."""
        return sum(not ok for _, ok, _ in self.items)

    def print(self) -> None:
        for name, ok, detail in self.items:
            result = "PASS" if ok else "FAIL"
            print(f"{result}  {name}" + (f"  [{detail}]" if detail else ""))

        print(f"{len(self.items) - self.failed()} of {len(self.items)} checks passed")


def per_100(values: pd.Series) -> pd.Series:
    """Whole-number shares out of 100, rounded by largest remainder so that they add up to exactly 100."""
    exact = values / values.sum() * 100
    whole = np.floor(exact).astype(int)
    largest = (exact - whole).sort_values(ascending=False, kind="stable").index[: 100 - whole.sum()]
    whole[largest] += 1

    return whole


def word(n: float) -> str:
    """A whole number up to twelve in words."""
    return NUMBER_WORDS[int(round(n))]


def long_date(d: date | pd.Timestamp, month_format: str = "%B") -> str:
    """An American long date: June 26, 2026, or Aug 18, 2026 with month_format="%b"."""
    return f"{d.strftime(month_format)} {d.day}, {d.year}"


def millions(x: float, digits: int = 1) -> str:
    """Dollars in millions: $9.4 million."""
    return f"${x / 1e6:.{digits}f} million"


def dollars(x: float) -> str:
    """Whole dollars: $24,297."""
    return f"${x:,.0f}"


def cents(x: float) -> str:
    """Dollars and cents: $12.40."""
    return f"${x:,.2f}"


def true_or(condition: bool, text: str, why: str) -> str:
    """The text if the condition holds; otherwise a marker that can never match the page."""
    return text if condition else f"[not supported: {why}]"


def theo_queue(pub: Published) -> dict:
    """The holds queue for Theo of Golden (June 2026): holds, prices, and what each queue rule costs."""
    holds = {f: int(pub.value("2026-06", f"example_{KEY[f]}_holds")) for f in FORMATS}
    price = {f: pub.value("2026-06", f"example_{KEY[f]}_price") for f in FORMATS}
    holds_row = pub.row("2026-06", "example_print_holds")
    price_row = pub.row("2026-06", "example_ebook_price")

    month, day, year = re.search(r"(\d{1,2})-(\d{1,2})-(\d{2})\)", holds_row["location"]).groups()
    holds_date = date(2000 + int(year), int(month), int(day))
    license_months = int(re.search(r"(\d+)-month", price_row["unit"]).group(1))
    loan_days = int(pub.value("2026-11", "digital_loan_days"))

    copies = {n: {f: math.ceil(holds[f] / n) for f in FORMATS} for n in QUEUE_RULES}
    cost = {n: {f: copies[n][f] * price[f] for f in FORMATS} for n in QUEUE_RULES}

    return {
        "holds": holds,
        "price": price,
        "multiple": {f: price[f] / price["Print"] for f in DIGITAL},
        "holds_date": holds_date,
        "license_months": license_months,
        "loan_days": loan_days,
        "total": sum(holds.values()),
        "digital_share": sum(holds[f] for f in DIGITAL) / sum(holds.values()),
        "copies": copies,
        "cost": cost,
        "wait_weeks": {n: n * loan_days / 7 for n in QUEUE_RULES},  # the last person waits up to n loan periods
        "source": holds_row["source_id"],
        "blog_date": pub.date(holds_row["source_id"]),
    }


def demand(wide: pd.DataFrame, ann: pd.DataFrame, pub: Published) -> dict:
    """Yearly totals, the "of every 100" rows on both counting bases, and 2026's momentum."""
    growth = pd.read_csv(PROCESSED_DIR / "q1_growth.csv").set_index(["window", "format"])["rate"]
    rolling = pd.read_csv(PROCESSED_DIR / "q1_rolling12.csv", parse_dates=["date"])
    rolling = rolling.pivot(index="date", columns="format", values="rolling_12m")[FORMATS]

    jan_aug_26 = wide.loc["2026-01-01":"2026-08-01"].sum()
    jan_aug_25 = wide.loc["2025-01-01":"2025-08-01"].sum()
    renewals_ratio = pub.value("2025", "checkouts_print") / ann.at[2025, "Print"]

    def with_renewals(first: pd.Series, print_total: float) -> pd.Series:
        return first.astype(float).where(first.index != "Print", print_total)

    counts = {
        ("2016", "first"): ann.loc[2016],
        ("2019", "first"): ann.loc[2019],
        ("2020", "first"): ann.loc[2020],
        ("2023", "first"): ann.loc[2023],
        ("2023", "renewals"): with_renewals(ann.loc[2023], pub.value("2023", "checkouts_print")),
        ("2025", "first"): ann.loc[2025],
        ("2025", "renewals"): with_renewals(ann.loc[2025], pub.value("2025", "checkouts_print")),
        ("2026 Jan-Aug", "first"): jan_aug_26,
        ("2026 Jan-Aug", "renewals"): with_renewals(jan_aug_26, jan_aug_26["Print"] * renewals_ratio),
    }
    hundred = {key: per_100(values).to_dict() for key, values in counts.items()}
    exact = {key: (values / values.sum()).to_dict() for key, values in counts.items()}

    leader = wide.idxmax(axis=1)
    leader_2026 = leader[leader.index.year == 2026]
    aug_26, aug_25 = pd.Timestamp("2026-08-01"), pd.Timestamp("2025-08-01")

    return {
        "totals": {y: int(ann.loc[y].sum()) for y in FULL_YEARS},
        "jan_aug": {2025: int(jan_aug_25.sum()), 2026: int(jan_aug_26.sum())},
        "renewals_ratio": renewals_ratio,
        "counts": counts,
        "hundred": hundred,
        "exact": exact,
        "momentum": {f: growth[LATEST, f] for f in FORMATS},
        "momentum_direct": {f: jan_aug_26[f] / jan_aug_25[f] - 1 for f in FORMATS},
        "rolling": rolling,
        "rolling12": {f: rolling.at[aug_26, f] / rolling.at[aug_25, f] - 1 for f in FORMATS},
        "eaudio_lead_months": int((leader_2026 == "E-audiobook").sum()),
    }


def readers_context(wide: pd.DataFrame, ann: pd.DataFrame, pub: Published) -> dict:
    """The figures behind where readers went: before, during, and after the closures."""
    digital = ann[DIGITAL].sum(axis=1)
    apr_jul_2020 = wide.loc["2020-04-01":"2020-07-01", "Print"]
    june_2024 = wide.at[pd.Timestamp("2024-06-01"), "Print"]
    june_2023 = wide.at[pd.Timestamp("2023-06-01"), "Print"]

    return {
        "print_2016": int(ann.at[2016, "Print"]),
        "print_2019": int(ann.at[2019, "Print"]),
        "print_min_2016_2019": int(ann.loc[2016:2019, "Print"].min()),
        "print_max_2016_2019": int(ann.loc[2016:2019, "Print"].max()),
        "digital_growth_2016_2019": round(float(digital[2019] / digital[2016] - 1), 4),
        "print_max_month_apr_jul_2020": int(apr_jul_2020.max()),
        "ebook_growth_2019_2020": round(float(ann.at[2020, "E-book"] / ann.at[2019, "E-book"] - 1), 4),
        "curbside_start": pub.event(CURBSIDE)["start"],
        "print_2025_vs_2019": round(float(ann.at[2025, "Print"] / ann.at[2019, "Print"]), 4),
        "digital_2025_vs_2019": round(float(digital[2025] / digital[2019] - 1), 4),
        "print_june_2024_vs_2023": round(float(june_2024 / june_2023 - 1), 4),
    }


def event_windows(pub: Published) -> list[dict]:
    """The disruptions shaded on the monthly chart, from their start month to their last."""
    windows = []
    for event_id, end in EVENT_ENDS.items():
        event = pub.event(event_id)
        window = {"id": event_id, "start": event["start"][:7], "end": end, "label": event["label"]}
        windows.append(window | {"note": event["description"]})

    return windows


def cost(wide: pd.DataFrame, ann: pd.DataFrame, sv: pd.DataFrame, pub: Published) -> dict:
    """Cost per checkout (2023), the price multiples, loans per copy, and spending on high-demand titles."""
    per_checkout = pd.read_csv(PROCESSED_DIR / "q2_cost_per_checkout.csv").set_index(["measure", "year"])
    per_checkout = per_checkout["cost_per_checkout"]
    multiples = pd.read_csv(PROCESSED_DIR / "q2_multiples.csv").set_index(["comparison", "item"])
    per_loan = ("Cost per checkout (2023)", "Digital books")

    twelve_months = wide.loc["2025-07-01":"2026-06-01"]
    copies = {f: pub.value("2026-06", f"collection_{KEY[f]}_copies") for f in DIGITAL}
    print_volumes = sv.at[2024, "BKVOL"]
    print_with_renewals = pub.value("2025", "checkouts_print")
    loans_per_copy = {f: twelve_months[f].sum() / copies[f] for f in DIGITAL}
    loans_per_copy["print_first"] = ann.at[2025, "Print"] / print_volumes
    loans_per_copy["print_renewals"] = print_with_renewals / print_volumes

    holds_spend = []
    for year in ("2023", "2024"):
        row = pub.row(year, "overdrive_holds_spend")
        share = pub.value(year, "overdrive_holds_share")
        cited = {"quote": row["quote"], "source": row["source_id"]}
        holds_spend.append({"year": int(year), "usd": float(row["value"]), "share": share, **cited})

    national_row = pub.row("2022", "national_median_cost_per_circulation_print")

    return {
        "per_checkout": {
            "digital": per_checkout["Digital books, OverDrive spending", 2023],
            "print_first": per_checkout["Print, per first checkout", 2023],
            "print_renewals": per_checkout["Print, per checkout including renewals", 2023],
        },
        "per_checkout_multiple": {"low": multiples.at[per_loan, "low"], "high": multiples.at[per_loan, "high"]},
        "per_copy_multiple": {f: multiples.at[("Price per copy, one title (June 2026)", f), "low"] for f in DIGITAL},
        "twelve_months": len(twelve_months),
        "loans_per_copy": loans_per_copy,
        "loans_per_license": twelve_months[DIGITAL].to_numpy().sum() / sum(copies.values()),  # both formats together
        "national": {
            "print": float(national_row["value"]),
            "electronic": pub.value("2022", "national_median_cost_per_circulation_electronic"),
            "source": national_row["source_id"],
        },
        "holds_spend": holds_spend,
    }


def peers_and_licenses(pub: Published) -> dict:
    """Peer libraries' holds targets and two titles with other license models."""
    multnomah = pub.row("2025", "holds_per_license_adult_audiobooks_multnomah")
    jax_low = pub.row("2026-05", "holds_per_copy_digital_low_jacksonville")
    jax_high = pub.value("2026-05", "holds_per_copy_digital_high_jacksonville")
    jax_print = pub.value("2026-05", "holds_per_copy_print_jacksonville")
    multnomah_note = (
        "Holds per license the library tries to maintain; it says this is not possible for its most popular titles."
    )
    jax_note = (
        f"Holds per copy, per a library spokesperson quoted by Jacksonville Today; about {jax_print:.0f} for print."
    )
    peers = [
        {
            "library": "Multnomah County Library",
            "low": int(multnomah["value"]),
            "high": int(multnomah["value"]),
            "scope": "adult audiobooks",
            "note": multnomah_note,
            "source": multnomah["source_id"],
        },
        {
            "library": "Jacksonville Public Library",
            "low": int(jax_low["value"]),
            "high": int(jax_high),
            "scope": "digital",
            "note": jax_note,
            "source": jax_low["source_id"],
        },
    ]

    rivalry = pub.row("2026-06", "eaudiobook_checkouts_heated_rivalry")
    rivalry_years = int(pub.value("2025", "unlimited_access_years_heated_rivalry"))
    rivalry_through = pub.date(rivalry["source_id"])  # the 2026 list runs to the post's date
    rivalry_access = "one year" if rivalry_years == 1 else f"{rivalry_years} years"
    sweetgrass = pub.row("2025", "eaudiobook_checkouts_braiding_sweetgrass")
    sweetgrass_years = int(pub.value("2023-2025", "top_book_years_braiding_sweetgrass"))
    sweetgrass_rank = pub.row("2025", "eaudiobook_rank_braiding_sweetgrass")
    sweetgrass_model = "Always Available" if "(Always Available)" in sweetgrass_rank["quote"] else "unknown"
    sweetgrass_note = (
        f"E-audiobook. Excludes renewals. Top checked-out book of any format for the past {word(sweetgrass_years)} "
        "years; Always Available per SPL's Q1 2026 Levy Report."
    )
    licenses = {
        "heated_rivalry": {
            "checkouts": int(rivalry["value"]),
            "period": f"January 1 to {rivalry_through:%B} {rivalry_through.day}, 2026",
            "model": f"Unlimited access for {rivalry_access}, bought in 2025",
            "source": rivalry["source_id"],
        },
        "braiding_sweetgrass": {
            "checkouts": int(sweetgrass["value"]),
            "period": "Jan 1-Nov 30, 2025",
            "model": sweetgrass_model,
            "note": sweetgrass_note,
            "source": sweetgrass["source_id"],
        },
    }

    return {
        "peers": peers,
        "licenses": licenses,
        "rivalry_rank": int(pub.value("2026-06", "eaudiobook_rank_heated_rivalry")),
        "rivalry_years": rivalry_years,
        "rivalry_through": rivalry_through,
        "multnomah_quote": multnomah["quote"],
        "sweetgrass_quote": sweetgrass["quote"],
    }


def children(m: pd.DataFrame) -> dict:
    """Children's and teen books against adults', picture books, and comics, in the October 2019 and 2025 titles."""
    files = [(RAW_DIR / f"checkouts_{year}_m10.parquet").as_posix() for year in (2019, 2025)]
    query = f"""
        SELECT checkoutyear AS year, upper(materialtype) AS material, subjects, checkouts
        FROM read_parquet({files})
        WHERE upper(materialtype) IN ('BOOK', 'EBOOK', 'AUDIOBOOK')
    """
    titles = duckdb.sql(query).df()
    titles["format"] = titles["material"].map(MATERIALS)

    subjects = titles["subjects"].fillna("")
    is_print = titles["format"] == "Print"
    titles["kids"] = np.where(is_print, subjects.str.contains(KIDS_PRINT), subjects.str.contains(KIDS_DIGITAL))
    titles["picture"] = subjects.str.contains(PICTURE_BOOK)
    titles["comics"] = subjects.str.contains(COMICS_PRINT)

    keys = ["year", "format"]
    total = titles.groupby(keys)["checkouts"].sum()
    kids = titles.assign(checkouts=titles["checkouts"].where(titles["kids"], 0)).groupby(keys)["checkouts"].sum()
    adults = total - kids
    kids_100 = per_100(kids[2025][FORMATS]).to_dict()
    adults_100 = per_100(adults[2025][FORMATS]).to_dict()

    print_2025 = titles[(titles["year"] == 2025) & (titles["format"] == "Print")]
    print_total = print_2025["checkouts"].sum()
    october = m[m["month"] == 10].set_index(keys)["checkouts"]

    return {
        "rows": len(titles),
        "matches_monthly": all(total[k] == october[k] for k in total.index),
        "adds_up": all(kids[k] + adults[k] == total[k] for k in total.index),
        "kids_100": kids_100,
        "adults_100": adults_100,
        "kids_share_of_print": kids[2025, "Print"] / total[2025, "Print"],
        "picture_share": print_2025.loc[print_2025["picture"], "checkouts"].sum() / print_total,
        "comics_share": print_2025.loc[print_2025["comics"], "checkouts"].sum() / print_total,
        "kids_print_change": kids[2025, "Print"] / kids[2019, "Print"] - 1,
        "adults_print_change": adults[2025, "Print"] / adults[2019, "Print"] - 1,
    }


def levy(pub: Published) -> dict:
    """The 2026 levy: its money, what it adds for materials, the vote, and the 2025 materials budget."""
    added_metrics = [
        ("E-books and e-audiobooks", "levy_added_digital_books"),
        ("Physical books", "levy_added_physical_books"),
        ("Peak Picks", "levy_added_peak_picks"),
        ("Collections staffing", "levy_added_collections_staffing"),
    ]
    added = {item: pub.value("2027-2033", metric) for item, metric in added_metrics}
    yes, no = pub.value("2026-08", "levy_vote_yes"), pub.value("2026-08", "levy_vote_no")
    digital = added["E-books and e-audiobooks"]

    return {
        "total": pub.value("2027-2033", "levy_total"),
        "collections": pub.value("2027-2033", "levy_collections"),
        "added": added,
        "added_materials": sum(v for item, v in added.items() if item != "Collections staffing"),
        "digital": digital,
        "digital_year": digital / len(LEVY_YEARS),
        "vote_yes_n": yes,
        "vote_no_n": no,
        "vote_yes": yes / (yes + no),
        "vote_date": pd.Timestamp(pub.event("levy_vote")["start"]),
        "kc_date": pub.date("kc_elections_2026_08"),
        "materials_budget_2025": pub.value("2025", "budget_books_materials"),
        "levies_share": pub.value("2025", "levies_share_books_materials"),
    }


def first_year(series: pd.Series, test) -> int | None:
    """The first year whose value passes the test, if any."""
    years = [year for year, value in series.items() if test(value)]

    return years[0] if years else None


def scenarios(protected_share: float, levy_digital: float) -> dict:
    """Question 4's paths with picture books held at their 2025 spending, year by year against the levy's money.

    Question 4 lets all print spending follow print borrowing. Here the picture books' share of print (their share of
    October 2025 print loans, assumed equal to their share of print spending) stays at the 2025 level, and only the
    rest follows question 4's print path.
    """
    inputs = pd.read_csv(PROCESSED_DIR / "q4_inputs.csv")
    projection = pd.read_csv(PROCESSED_DIR / "q4_projection.csv")
    summary = pd.read_csv(PROCESSED_DIR / "q4_summary.csv").set_index("scenario")

    rates = {s: inputs[inputs["scenario"] == s].set_index("format")["growth_rate"].to_dict() for s in SCENARIOS}
    cost_by_format = inputs.groupby("format")["cost_per_checkout"]
    raw = projection.pivot_table(index=["scenario", "year"], columns="format", values="spend")[FORMATS]
    spend = raw.copy()
    print_2025 = {s: raw.at[(s, BASE_YEAR), "Print"] for s in SCENARIOS}
    held = [protected_share * print_2025[s] + (1 - protected_share) * v for (s, _), v in raw["Print"].items()]
    spend["Print"] = held

    levy_year = levy_digital / len(LEVY_YEARS)
    extra, savings_total, savings_raw, gaps, cumulative, annual_rows, share_rows = {}, {}, {}, {}, {}, [], []
    for s in SCENARIOS:
        path = spend.loc[s]
        base = path.loc[BASE_YEAR]
        extra[s] = {f: (path.loc[LEVY_YEARS, f] - base[f]).sum() for f in DIGITAL}
        extra[s]["total"] = sum(extra[s][f] for f in DIGITAL)
        savings_raw[s] = (print_2025[s] - raw.loc[s].loc[LEVY_YEARS, "Print"]).sum()

        need = path.loc[LEVY_YEARS, DIGITAL].sum(axis=1) - base[DIGITAL].sum()
        savings = base["Print"] - path.loc[LEVY_YEARS, "Print"]
        savings_total[s] = savings.sum()
        available = levy_year + savings
        gaps[s] = available - need
        cumulative[s] = gaps[s].cumsum()

        for y in LEVY_YEARS:
            row = {"need": need[y], "print_savings": savings[y], "levy_digital": levy_year, "available": available[y]}
            annual_rows.append({"scenario": s, "year": y, **row, "gap": gaps[s][y], "cumulative": cumulative[s][y]})

        shares = path.div(path.sum(axis=1), axis=0)
        for y in range(BASE_YEAR, LEVY_YEARS[-1] + 1):
            share_rows.append({"scenario": s, "year": y, **shares.loc[y].to_dict()})

    share_of = {(row["scenario"], row["year"]): row for row in share_rows}

    def split(year: int) -> dict:
        shares = pd.Series({f: share_of["Central", year][f] for f in FORMATS})
        return per_100(shares).to_dict()

    return {
        "rates": rates,
        "cost_by_format": cost_by_format,
        "summary": summary,
        "spend": spend,
        "spend_raw": raw,
        "extra": extra,
        "print_savings": savings_total,
        "print_savings_raw": savings_raw,
        "gaps": gaps,
        "cumulative": cumulative,
        "annual_rows": annual_rows,
        "share_rows": share_rows,
        "share_of": share_of,
        "high_short": first_year(gaps["High"], lambda g: g < -BREAK_EVEN),  # first year clearly short
        "covered_years": {s: [y for y in LEVY_YEARS if gaps[s][y] > 0] for s in SCENARIOS},
        "short_years": {s: [y for y in LEVY_YEARS if gaps[s][y] < 0] for s in SCENARIOS},
        "split": {year: split(year) for year in (BASE_YEAR, LEVY_YEARS[0], LEVY_YEARS[-1])},
    }


def central_margin(scen: dict, levy_digital: float, rate: float, protected: bool = True) -> float:
    """The levy's digital money plus print savings minus the extra digital need, 2027-2033, on the central path,
    with book prices rising by `rate` a year from 2025."""
    path = (scen["spend"] if protected else scen["spend_raw"]).loc["Central"]
    factor = pd.Series({y: (1 + rate) ** (y - BASE_YEAR) for y in LEVY_YEARS})
    digital = path.loc[LEVY_YEARS, DIGITAL].sum(axis=1) * factor
    need = digital.sum() - len(LEVY_YEARS) * path.loc[BASE_YEAR, DIGITAL].sum()
    savings = len(LEVY_YEARS) * path.loc[BASE_YEAR, "Print"] - (path.loc[LEVY_YEARS, "Print"] * factor).sum()

    return levy_digital + savings - need


def policy(scen: dict, levy_digital: float, queue_share: float, loan_days: int) -> dict:
    """What the queue rule and book prices do to the money.

    The library says about half of its 2024 OverDrive spending filled holds on popular titles. If that half of each
    year's digital spending scales with licenses bought per hold, a target of N holds per license instead of the
    reference 10 multiplies it by 10 / N (the library publishes no current ratio, so 10 is the reference).
    """
    base = QUEUE_RULES[0]
    digital_spend = {s: scen["spend"].loc[s].loc[LEVY_YEARS, DIGITAL].to_numpy().sum() for s in SCENARIOS}
    queue_spend = {s: queue_share * digital_spend[s] for s in SCENARIOS}
    change = {n: queue_spend["Central"] * (base / n - 1) for n in QUEUE_TARGETS}

    # The high path's shortfall, if it all came out of queue buying: the holds per license the money would buy.
    shortfall = scen["extra"]["High"]["total"] - levy_digital - scen["print_savings"]["High"]
    target_exact = base * queue_spend["High"] / (queue_spend["High"] - shortfall)
    target = int(round(target_exact))

    no_rise = central_margin(scen, levy_digital, 0.0)
    rise = central_margin(scen, levy_digital, PRICE_RISE)

    # The yearly price rise that uses up the unprotected margin, by bisection.
    low, high = 0.0, 0.05
    for _ in range(60):
        mid = (low + high) / 2
        low, high = (mid, high) if central_margin(scen, levy_digital, mid, protected=False) > 0 else (low, mid)

    return {
        "share": queue_share,
        "base": base,
        "digital_spend": digital_spend,
        "queue_spend": queue_spend,
        "change": change,
        "shortfall": shortfall,
        "target_exact": target_exact,
        "target": target,
        "wait": target * loan_days / 7,
        "margin": {"none": no_rise, "rise": rise},
        "break_even_rise": low,
    }


def story_data(d: dict, pub: Published) -> dict:
    """The object the page reads as window.STORY_DATA, rounded as the page shows it."""

    def r(x: float, n: int) -> float:
        return round(float(x), n)

    def usd(x: float) -> int:
        return int(round(float(x)))

    theo, dem, cst, pl, kids, lv, scen, pol = (d[k] for k in PARTS)
    wide = d["wide"]
    cost_first = scen["cost_by_format"].first()
    note = (
        "Built by scripts/12_build_story_data.py; every number is computed from the pipeline or quoted in "
        "data/external. Print counts first checkouts (the open data has no renewals) unless a row's basis is "
        "'renewals'. Title-level results use the October title files. Scenarios are illustrative: constant growth "
        "from 2025 at 2023 cost per checkout, at 2023 prices with no inflation added."
    )
    used = pub.sources[pub.sources.index.isin(pub.used)][["title", "publisher", "published", "url"]]
    sources = {sid: row | {"published": row["published"] or None} for sid, row in used.to_dict("index").items()}

    hundred = []
    for p, b in dem["counts"]:
        exact = {f: r(v, 4) for f, v in dem["exact"][(p, b)].items()}
        hundred.append({"period": p, "basis": b, **dem["hundred"][(p, b)], "exact": exact})

    rolling12 = {"window": "12 months to Aug 2026 vs to Aug 2025", **{f: r(dem["rolling12"][f], 4) for f in FORMATS}}
    print_change = {"children": r(kids["kids_print_change"], 3), "adults": r(kids["adults_print_change"], 3)}
    share_rows = scen["share_rows"]
    shares = [{"scenario": x["scenario"], "year": x["year"], **{f: r(x[f], 4) for f in FORMATS}} for x in share_rows]
    high_target = {"shortfall": usd(pol["shortfall"]), "per_license": pol["target"], "weeks": r(pol["wait"], 1)}
    annual_keys = ("need", "print_savings", "levy_digital", "available", "gap", "cumulative")

    return {
        "meta": {"data_through": f"{wide.index.max():%Y-%m}", "note": note},
        "sources": sources,
        "theo": {
            "title": "Theo of Golden",
            "holds_date": theo["holds_date"].isoformat(),
            "holds": theo["holds"],
            "price": {f: r(theo["price"][f], 2) for f in FORMATS},
            "multiple": {f: r(theo["multiple"][f], 2) for f in DIGITAL},
            "license_months": theo["license_months"],
            "loan_days": theo["loan_days"],
            "source": theo["source"],
        },
        "totals": [{"year": y, "checkouts": n} for y, n in dem["totals"].items()],
        "totals_ytd": {"2025": dem["jan_aug"][2025], "2026": dem["jan_aug"][2026], "months": "Jan-Aug"},
        "hundred": hundred,
        "monthly": [{"date": f"{t:%Y-%m}", **{f: int(wide.at[t, f]) for f in FORMATS}} for t in wide.index],
        "events": d["events"],
        "readers_context": d["readers"],
        "momentum": {
            "window": "Jan-Aug 2026 vs Jan-Aug 2025",
            **{f: r(dem["momentum"][f], 4) for f in FORMATS},
            "rolling12": rolling12,
            "eaudio_lead_months_2026": dem["eaudio_lead_months"],
        },
        "cost": {
            "year": 2023,
            "per_checkout": {k: r(v, 4) for k, v in cst["per_checkout"].items()},
            "per_checkout_multiple": {k: r(v, 3) for k, v in cst["per_checkout_multiple"].items()},
            "per_copy_multiple": {f: r(v, 2) for f, v in cst["per_copy_multiple"].items()},
            "loans_per_copy": {k: r(v, 2) for k, v in cst["loans_per_copy"].items()},
            "national": {
                "print": r(cst["national"]["print"], 2),
                "electronic": r(cst["national"]["electronic"], 2),
                "source": cst["national"]["source"],
            },
        },
        "holds_spend": cst["holds_spend"],
        "peers": pl["peers"],
        "licenses": pl["licenses"],
        "children": {
            "period": "October 2025",
            "per100": {"Children and teens": kids["kids_100"], "Adults": kids["adults_100"]},
            "share_of_print": r(kids["kids_share_of_print"], 3),
            "picture_books_share_of_print": r(kids["picture_share"], 3),
            "comics_share_of_print": r(kids["comics_share"], 3),
            "print_change_2019_2025": print_change,
            "adult_digital_per100": kids["adults_100"]["E-book"] + kids["adults_100"]["E-audiobook"],
        },
        "levy": {
            "total": lv["total"],
            "collections": lv["collections"],
            "years": f"{LEVY_YEARS[0]}-{LEVY_YEARS[-1]}",
            "vote_date": f"{lv['vote_date']:%Y-%m-%d}",
            "vote_yes": r(lv["vote_yes"], 3),
            "added": [{"item": item, "usd": v} for item, v in lv["added"].items()],
            "materials_budget_2025": lv["materials_budget_2025"],
            "levies_share_of_materials": lv["levies_share"],
        },
        "scenarios": {
            "rates": scen["rates"],
            "cost_per_checkout": {"Print": float(cost_first["Print"]), "digital": float(cost_first["E-book"])},
            "extra_digital": {
                s: {"total": usd(v["total"]), **{f: usd(v[f]) for f in DIGITAL}} for s, v in scen["extra"].items()
            },
            "print_savings": {s: usd(v) for s, v in scen["print_savings"].items()},
            "annual": [
                {"scenario": a["scenario"], "year": a["year"], **{k: usd(a[k]) for k in annual_keys}}
                for a in scen["annual_rows"]
            ],
            "shares": shares,
        },
        "policy": {
            "protect": {
                "share_of_print": r(kids["picture_share"], 3),
                "what": "picture books, held at their 2025 spending",
                "print_savings_unprotected": {s: usd(v) for s, v in scen["print_savings_raw"].items()},
            },
            "queue": {
                "share_of_digital": r(pol["share"], 2),
                "share_year": 2024,
                "base_target": pol["base"],
                "digital_spend": {s: usd(v) for s, v in pol["digital_spend"].items()},
                "queue_spend": {s: usd(v) for s, v in pol["queue_spend"].items()},
                "change": {str(n): usd(v) for n, v in pol["change"].items()},
            },
            "high_target": high_target,
            "prices": {
                "rise": PRICE_RISE,
                "margin": {k: usd(v) for k, v in pol["margin"].items()},
                "break_even_unprotected": r(pol["break_even_rise"], 4),
            },
        },
    }


# The fields the page reads: a dict has exactly these keys, [shape] is a list of such items, and None is a value.
V = None
F3, D2, S3 = dict.fromkeys(FORMATS), dict.fromkeys(DIGITAL), dict.fromkeys(SCENARIOS)
ANNUAL_FIELDS = ("scenario", "year", "need", "print_savings", "levy_digital", "available", "gap", "cumulative")
CONTRACT = {
    "meta": {"data_through": V, "note": V},
    "sources": {"*": {"title": V, "publisher": V, "published": V, "url": V}},
    "theo": {
        "title": V,
        "holds_date": V,
        "holds": F3,
        "price": F3,
        "multiple": D2,
        "license_months": V,
        "loan_days": V,
        "source": V,
    },
    "totals": [{"year": V, "checkouts": V}],
    "totals_ytd": {"2025": V, "2026": V, "months": V},
    "hundred": [{"period": V, "basis": V, **F3, "exact": F3}],
    "monthly": [{"date": V, **F3}],
    "events": [{"id": V, "start": V, "end": V, "label": V, "note": V}],
    "readers_context": dict.fromkeys(
        [
            "print_2016",
            "print_2019",
            "print_min_2016_2019",
            "print_max_2016_2019",
            "digital_growth_2016_2019",
            "print_max_month_apr_jul_2020",
            "ebook_growth_2019_2020",
            "curbside_start",
            "print_2025_vs_2019",
            "digital_2025_vs_2019",
            "print_june_2024_vs_2023",
        ]
    ),
    "momentum": {"window": V, **F3, "rolling12": {"window": V, **F3}, "eaudio_lead_months_2026": V},
    "cost": {
        "year": V,
        "per_checkout": {"digital": V, "print_first": V, "print_renewals": V},
        "per_checkout_multiple": {"low": V, "high": V},
        "per_copy_multiple": D2,
        "loans_per_copy": {**D2, "print_first": V, "print_renewals": V},
        "national": {"print": V, "electronic": V, "source": V},
    },
    "holds_spend": [{"year": V, "usd": V, "share": V, "quote": V, "source": V}],
    "peers": [{"library": V, "low": V, "high": V, "scope": V, "note": V, "source": V}],
    "licenses": {
        "heated_rivalry": {"checkouts": V, "period": V, "model": V, "source": V},
        "braiding_sweetgrass": {"checkouts": V, "period": V, "model": V, "note": V, "source": V},
    },
    "children": {
        "period": V,
        "per100": {"Children and teens": F3, "Adults": F3},
        "share_of_print": V,
        "picture_books_share_of_print": V,
        "comics_share_of_print": V,
        "print_change_2019_2025": {"children": V, "adults": V},
        "adult_digital_per100": V,
    },
    "levy": {
        "total": V,
        "collections": V,
        "years": V,
        "vote_date": V,
        "vote_yes": V,
        "added": [{"item": V, "usd": V}],
        "materials_budget_2025": V,
        "levies_share_of_materials": V,
    },
    "scenarios": {
        "rates": dict.fromkeys(SCENARIOS, F3),
        "cost_per_checkout": {"Print": V, "digital": V},
        "extra_digital": dict.fromkeys(SCENARIOS, {"total": V, **D2}),
        "print_savings": S3,
        "annual": [dict.fromkeys(ANNUAL_FIELDS)],
        "shares": [{"scenario": V, "year": V, **F3}],
    },
    "policy": {
        "protect": {"share_of_print": V, "what": V, "print_savings_unprotected": S3},
        "queue": {
            "share_of_digital": V,
            "share_year": V,
            "base_target": V,
            "digital_spend": S3,
            "queue_spend": S3,
            "change": dict.fromkeys(map(str, QUEUE_TARGETS)),
        },
        "high_target": {"shortfall": V, "per_license": V, "weeks": V},
        "prices": {"rise": V, "margin": {"none": V, "rise": V}, "break_even_unprotected": V},
    },
}


def shape_errors(obj, shape, path: str = "STORY_DATA") -> list[str]:
    """Where the object differs from the shape: missing or extra keys, and values where objects belong."""
    if shape is None:
        return [f"{path}: expected a value"] if isinstance(obj, (dict, list)) else []

    if isinstance(shape, list):
        if not isinstance(obj, list) or not obj:
            return [f"{path}: expected a non-empty list"]
        return [e for i, item in enumerate(obj) for e in shape_errors(item, shape[0], f"{path}[{i}]")]

    if not isinstance(obj, dict):
        return [f"{path}: expected an object"]

    if list(shape) == ["*"]:
        return [e for k, v in obj.items() for e in shape_errors(v, shape["*"], f"{path}.{k}")]

    errors = [f"{path}: missing {k}" for k in shape if k not in obj]
    errors += [f"{path}: extra {k}" for k in obj if k not in shape]

    return errors + [e for k in shape if k in obj for e in shape_errors(obj[k], shape[k], f"{path}.{k}")]


def to_js(obj, indent: int = 0, width: int = 118) -> str:
    """JSON, which is also a JavaScript expression: a record of plain values, or anything that fits, on one line;
    otherwise one item per line."""
    flat = json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(", ", ": "))
    record = isinstance(obj, dict) and not any(isinstance(v, (dict, list)) for v in obj.values())
    if record or len(flat) + indent <= width or not isinstance(obj, (dict, list)) or not obj:
        return flat

    pad, close = " " * (indent + 2), " " * indent
    if isinstance(obj, dict):
        items = [f"{pad}{json.dumps(k, ensure_ascii=False)}: {to_js(v, indent + 2, width)}" for k, v in obj.items()]
        return "{\n" + ",\n".join(items) + "\n" + close + "}"

    return "[\n" + ",\n".join(pad + to_js(v, indent + 2, width) for v in obj) + "\n" + close + "]"


APOSTROPHE = re.compile(r"(?<=[A-Za-z0-9])'(?=[A-Za-z])|(?<=\s)'(?=\d\d\b)|(?<=[a-z]s)'(?=[\s.,;:!?)]|$)")
# Quotation marks only in pairs, the opening one after a space, a bracket, or a dash, so markup is never touched.
DOUBLE_PAIR = re.compile(
    r'(?:^|(?<=[\s(\[\u2014\u2013/-]))"([^"\n<>{}=]{1,120}?)"(?=[\s.,;:!?)\]\u2019\u2014\u2013-]|$)'
)
SINGLE_PAIR = re.compile(r"(?:^|(?<=[\s(\[\u2014\u2013]))'([A-Za-z][^'\n<>{}=]{0,80}?)'(?=[\s.,;:!?)\]]|$)")


def typographic(text: str) -> str:
    """The text with typographic apostrophes and quotation marks, as the page uses them."""
    text = APOSTROPHE.sub("\u2019", text)
    text = SINGLE_PAIR.sub(lambda m: "\u2018" + m.group(1) + "\u2019", text)

    return DOUBLE_PAIR.sub(lambda m: "\u201c" + m.group(1) + "\u201d", text)


def native(obj):
    """The object in plain Python types, so that the output never depends on numpy's repr."""
    if isinstance(obj, dict):
        return {str(k): native(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [native(v) for v in obj]
    if isinstance(obj, np.generic):
        return native(obj.item())
    if isinstance(obj, str) and " " in obj:  # prose, as opposed to keys, file names, and links
        return typographic(obj)
    if isinstance(obj, float) and obj.is_integer() and abs(obj) >= 1:
        return int(obj)

    return obj


def tidy(v: float) -> int | float:
    """Whole numbers as integers, everything else to 4 decimals, so the downloads have no scientific notation."""
    v = float(v)

    return int(round(v)) if abs(v) >= 100 or v.is_integer() else round(v, 4)


def downloads(d: dict) -> dict[str, pd.DataFrame]:
    """The full datasets linked from the charts' data tables, by file name."""
    theo, dem, cst, lv, scen = (d[k] for k in ("theo", "demand", "cost", "levy", "scen"))
    wide, events = d["wide"], d["events"]

    rows = []
    for p, b in dem["counts"]:
        counts = dem["counts"][(p, b)]
        shares = {f"share_{f}": round(dem["exact"][(p, b)][f], 4) for f in FORMATS}
        checkouts = {f"checkouts_{f}": int(round(counts[f])) for f in FORMATS}
        rows.append({"period": p, "basis": b, **dem["hundred"][(p, b)], **shares, **checkouts})
    hundred = pd.DataFrame(rows)
    scaled = f"Print first checkouts x {dem['renewals_ratio']:.3f} (2025 ratio of SPL print to first checkouts)"
    published = "SPL's published print, including renewals"
    notes = {"first": "Print first checkouts", "renewals": published}
    hundred["note"] = [scaled if (p, b) == ("2026 Jan-Aug", "renewals") else notes[b] for p, b in dem["counts"]]

    def event_label(t: pd.Timestamp) -> str:
        return next((e["label"] for e in events if e["start"] <= f"{t:%Y-%m}" <= e["end"]), "")

    by_month = []
    for t in wide.index:
        by_month.append({"date": f"{t:%Y-%m}", **{f: int(wide.at[t, f]) for f in FORMATS}, "event": event_label(t)})

    price_measure = "Price per copy, Theo of Golden (June 2026)"
    pc, mult = cst["per_checkout"], cst["per_checkout_multiple"]
    loans, national = cst["loans_per_copy"], cst["national"]
    cost_rows = []
    license_unit = f"USD per {theo['license_months']}-month license, one reader at a time"
    for f in FORMATS:
        unit = "USD per copy, kept" if f == "Print" else license_unit
        cost_rows.append((price_measure, f, theo["price"][f], unit, theo["source"]))
    for f in DIGITAL:
        cost_rows.append(("Times print, per copy (Theo of Golden)", f, theo["multiple"][f], "x", theo["source"]))
    for n in QUEUE_RULES:
        measure = f"Queue cost at 1 copy per {n} holds (illustration)"
        for f in FORMATS:
            unit = f"USD for {theo['copies'][n][f]:,} copies, {theo['holds'][f]:,} holds"
            cost_rows.append((measure, f, theo["cost"][n][f], unit, theo["source"]))

    per_loan, per_year = "Cost per checkout, 2023", "Loans per copy per year"
    median = "National median cost per circulation, 2022"
    digital_unit = "checkouts Jul 2025-Jun 2026 per copy (June 2026)"
    overdrive_unit = "USD per e-book or e-audiobook checkout (OverDrive spending)"
    renewals_unit = "USD per checkout including renewals (SPL's print figure)"
    volume_unit = "2025 first checkouts per print volume (survey BKVOL 2024)"
    cost_rows += [
        (per_loan, "Digital books", pc["digital"], overdrive_unit, "spl_levy_report_2024"),
        (per_loan, "Print", pc["print_first"], "USD per first checkout (survey print spending)", "imls_pls"),
        (per_loan, "Print", pc["print_renewals"], renewals_unit, "imls_pls; spl_summary_2023"),
        ("Times print, per checkout, 2023", "Digital books", mult["low"], "x, against print per first checkout", ""),
        ("Times print, per checkout, 2023", "Digital books", mult["high"], "x, against print including renewals", ""),
        (per_year, "E-book", loans["E-book"], digital_unit, "spl_blog_audio_2026"),
        (per_year, "E-audiobook", loans["E-audiobook"], digital_unit, "spl_blog_audio_2026"),
        (per_year, "Print", loans["print_first"], volume_unit, "imls_pls"),
        (per_year, "Print", loans["print_renewals"], "2025 checkouts including renewals per print volume", "imls_pls"),
        (median, "Print", national["print"], "USD (Public Libraries Survey 2022)", "coffman_2025"),
        (median, "Electronic", national["electronic"], "USD (Public Libraries Survey 2022)", "coffman_2025"),
    ]
    for h in cst["holds_spend"]:
        measure = f"OverDrive spending on high-demand titles and holds, {h['year']}"
        cost_rows.append((measure, "Digital books", h["usd"], "USD", h["source"]))
        cost_rows.append((measure, "Digital books", h["share"], "share of OverDrive spending", h["source"]))
    cost_table = pd.DataFrame(cost_rows, columns=["measure", "format", "value", "unit", "source"])

    money = ["need", "print_savings", "levy_digital", "available", "gap", "cumulative"]
    by_year = pd.DataFrame(scen["annual_rows"])
    by_year[money] = by_year[money].round(0).astype(int)
    for f in FORMATS:
        by_year[f"spend_share_{f}"] = [scen["share_of"][(a["scenario"], a["year"])][f] for a in scen["annual_rows"]]

    factsheet, proposal = "spl_levy_factsheet_2026", "spl_levy_proposal_2026"
    materials = "Added for materials (e-books and e-audiobooks, physical books, and Peak Picks)"
    levies = "Share of the books and materials budget funded by the 2012 and 2019 levies, 2025"
    levy_rows = [
        ("Levy total, 2027-2033", lv["total"], "USD", factsheet),
        ("Levy collections, 2027-2033", lv["collections"], "USD", factsheet),
        *[(f"Added: {item}", v, "USD", proposal) for item, v in lv["added"].items()],
        (materials, lv["added_materials"], "USD", "computed"),
        ("Levy digital money per year (added e-books and e-audiobooks / 7)", lv["digital_year"], "USD", "computed"),
        ("Vote, yes", lv["vote_yes_n"], "votes", "kc_elections_2026_08"),
        ("Vote, no", lv["vote_no_n"], "votes", "kc_elections_2026_08"),
        ("Vote, yes share", lv["vote_yes"], "share", "computed"),
        ("Books and materials budget, 2025", lv["materials_budget_2025"], "USD", "spl_summary_2025"),
        (levies, lv["levies_share"], "share", "spl_levy_report_2025_q4"),
    ]
    levy_table = pd.DataFrame(levy_rows, columns=["item", "value", "unit", "source"])

    return {
        "hundred_books.csv": hundred,
        "monthly_checkouts.csv": pd.DataFrame(by_month),
        "cost.csv": cost_table.assign(value=cost_table["value"].map(lambda v: str(tidy(v)))),
        "scenarios_annual.csv": by_year,
        "levy.csv": levy_table.assign(value=levy_table["value"].map(lambda v: str(tidy(v)))),
    }


def data_checks(d: dict, pub: Published, data: dict, checks: Checks) -> None:
    """The computed values against the earlier steps and each other."""
    m, ann, sv, wide = d["m"], d["ann"], d["sv"], d["wide"]
    theo, dem, cst, pl, kids, lv, scen, pol = (d[k] for k in PARTS)
    totals, hundred, exact = dem["totals"], dem["hundred"], dem["exact"]

    q1_annual = pd.read_csv(PROCESSED_DIR / "q1_annual.csv").groupby("year")["checkouts"].sum()
    checks.add(
        "Yearly totals 2016-2025 equal question 1's annual table",
        all(totals[y] == q1_annual[y] for y in FULL_YEARS),
        f"2025: {totals[2025]:,}",
    )

    complete = len(wide) == 128 and wide.notna().all().all()
    span = wide.index.min() == pd.Timestamp("2016-01-01") and wide.index.max() == pd.Timestamp("2026-08-01")
    series = "Monthly series runs January 2016 to August 2026 with every month present"
    checks.add(series, complete and span, f"{len(wide)} months")

    whole = all(sum(v.values()) == 100 for v in hundred.values())
    sums = whole and all(abs(sum(v.values()) - 1) < 1e-9 for v in exact.values())
    checks.add("Every 'of every 100' row sums to exactly 100 and its exact shares to 1", sums, f"{len(hundred)} rows")
    close = all(abs(hundred[k][f] - exact[k][f] * 100) < 1 for k in hundred for f in FORMATS)
    checks.add("Largest-remainder whole numbers are within 1 of the exact shares", close)

    months = {y: m[(m["year"] == y) & (m["month"] <= 8)]["month"].nunique() for y in (2025, 2026)}
    ytd = m[(m["year"] == 2026) & (m["month"] <= 8)]["checkouts"].sum()
    checks.add(
        "Jan-Aug totals contain 8 months in both years and match the monthly file",
        months == {2025: 8, 2026: 8} and ytd == dem["jan_aug"][2026],
        f"2025 {dem['jan_aug'][2025]:,}, 2026 {dem['jan_aug'][2026]:,}",
    )

    momentum = dem["momentum"]
    same = all(abs(momentum[f] - dem["momentum_direct"][f]) < 1e-12 for f in FORMATS)
    checks.add(
        "Momentum equals question 1's Jan-Aug growth and the direct monthly computation",
        same,
        ", ".join(f"{f} {momentum[f]:+.1%}" for f in FORMATS),
    )

    rolling = dem["rolling"]
    sums_12 = [
        abs(rolling.at[pd.Timestamp(f"{y}-08-01"), f] - wide.loc[f"{y - 1}-09-01" : f"{y}-08-01", f].sum()) < 1e-6
        for y in (2025, 2026)
        for f in FORMATS
    ]
    checks.add("Rolling 12-month totals to August match the monthly file", all(sums_12))

    first, last = f"{wide.index.min():%Y-%m}", f"{wide.index.max():%Y-%m}"
    in_series = all(first <= e["start"] <= e["end"] <= last for e in d["events"])
    checks.add(
        "Event windows run forward in time, inside the monthly series",
        in_series,
        "; ".join(f"{e['id']} {e['start']}..{e['end']}" for e in d["events"]),
    )

    pc = cst["per_checkout"]
    overdrive_2023 = pub.value("2023", "overdrive_holds_spend") / pub.value("2023", "overdrive_holds_share")
    digital_2023 = ann.at[2023, "E-book"] + ann.at[2023, "E-audiobook"]
    spending = abs(pc["digital"] * digital_2023 - overdrive_2023) < 1
    spending &= abs(pc["print_first"] * ann.at[2023, "Print"] - sv.at[2023, "PRMATEXP"]) < 1
    checks.add("Cost per checkout times checkouts gives back question 2's 2023 spending", spending)

    per_copy = all(abs(cst["per_copy_multiple"][f] - theo["multiple"][f]) < 1e-12 for f in DIGITAL)
    checks.add("Per-copy multiples equal price / print price", per_copy)
    mult = cst["per_checkout_multiple"]
    per_loan = abs(mult["low"] - pc["digital"] / pc["print_first"]) < 1e-12
    per_loan &= abs(mult["high"] - pc["digital"] / pc["print_renewals"]) < 1e-12
    checks.add("Per-checkout multiples are digital / print under both print definitions", per_loan)
    checks.add("Loans per copy use 12 complete months (July 2025 to June 2026)", cst["twelve_months"] == 12)

    october = "October 2019 and 2025 title files match the monthly file exactly"
    checks.add(october, kids["matches_monthly"], f"{kids['rows']:,} title rows")
    checks.add("Children's and adults' rows add up to all October checkouts", kids["adds_up"])

    cost_by_format = scen["cost_by_format"]
    per_format = cost_by_format.first()
    shared = (cost_by_format.nunique() == 1).all() and per_format["E-book"] == per_format["E-audiobook"]
    checks.add(
        "Scenario inputs: one cost per checkout per format, shared by both digital formats",
        shared,
        f"print ${per_format['Print']:.2f}, digital ${per_format['E-book']:.2f}",
    )

    extra, savings, savings_raw = scen["extra"], scen["print_savings"], scen["print_savings_raw"]
    summary, share = scen["summary"], kids["picture_share"]
    q4_extra = all(abs(extra[s]["total"] - savings_raw[s] - summary.at[s, "extra_2027_2033"]) < 1 for s in SCENARIOS)
    checks.add("Extra digital need minus unprotected print savings equals question 4's extra spending", q4_extra)
    kept = all(abs(savings[s] - (1 - share) * savings_raw[s]) < 1 for s in SCENARIOS)
    before, after = savings_raw["Central"] / 1e6, savings["Central"] / 1e6
    checks.add(
        "Protecting picture books keeps their share of print savings: savings = (1 - share) x question 4's savings",
        kept,
        f"picture books {share:.1%} of print; central ${before:.2f}M -> ${after:.2f}M",
    )

    queue, change, base = pol["queue_spend"], pol["change"], pol["base"]
    scales = all(abs(queue["Central"] + change[n] - queue["Central"] * base / n) < 1e-6 for n in QUEUE_TARGETS)
    checks.add(
        "Queue rule: spending at N holds per license is 10/N times spending at 10, and 10 changes nothing",
        scales and change[9] > 0 > change[12],
        ", ".join(f"{n}: {change[n] / 1e6:+.2f}M" for n in QUEUE_TARGETS),
    )
    buys = abs(queue["High"] * (1 - base / pol["target_exact"]) - pol["shortfall"]) < 1 and pol["target"] > base
    checks.add(
        "High path: at the holds per license the money buys, queue spending falls by exactly the shortfall",
        buys,
        f"{pol['target_exact']:.2f} holds per license, up to {pol['wait']:.0f} weeks",
    )

    levy_digital = lv["digital"]
    plain = levy_digital + savings["Central"] - extra["Central"]["total"]
    no_rise = abs(central_margin(scen, levy_digital, 0.0) - plain) < 1
    at_break_even = abs(central_margin(scen, levy_digital, pol["break_even_rise"], protected=False)) < 1_000
    rising = central_margin(scen, levy_digital, PRICE_RISE)
    checks.add(
        "Prices: no rise gives back the plain central margin; the break-even rise is where the unprotected margin is 0",
        no_rise and at_break_even and rising < central_margin(scen, levy_digital, 0.0),
        f"break-even {pol['break_even_rise']:.2%} a year; at {PRICE_RISE:.0%}, {rising / 1e6:+.2f}M",
    )

    rows = scen["annual_rows"]
    adds_up = []
    for s in SCENARIOS:
        need = sum(a["need"] for a in rows if a["scenario"] == s)
        saved = sum(a["print_savings"] for a in rows if a["scenario"] == s)
        last = scen["cumulative"][s][LEVY_YEARS[-1]]
        totals = abs(need - extra[s]["total"]) < 1 and abs(saved - savings[s]) < 1
        adds_up.append(totals and abs(last - scen["gaps"][s].sum()) < 1e-6)
    annual = "The annual table adds up: needs and savings sum to the 2027-2033 totals, and cumulative to the gaps"
    checks.add(annual, all(adds_up))

    checks.add(
        "Seven years of levy digital money give back the $9.4M",
        abs(lv["digital_year"] * len(LEVY_YEARS) - levy_digital) < 1e-6,
        f"${lv['digital_year']:,.0f} a year",
    )
    one = all(abs(sum(x[f] for f in FORMATS) - 1) < 1e-9 for x in scen["share_rows"])
    checks.add("Spending shares sum to 1 in every scenario and year", one, f"{len(scen['share_rows'])} rows")
    ordered = extra["Low"]["total"] < extra["Central"]["total"] < extra["High"]["total"]
    checks.add("Low < central < high extra digital need", ordered)

    added = sum(lv["added"].values())
    checks.add(
        "The levy's added items are inside its collections total",
        added <= lv["collections"],
        f"${added / 1e6:.1f}M of ${lv['collections'] / 1e6:.1f}M",
    )
    vote = "The vote counts are the yes and no of one contest"
    checks.add(vote, lv["vote_yes_n"] > lv["vote_no_n"] > 0, f"{lv['vote_yes']:.1%} yes")

    months_label = f"{theo['license_months']}-month"
    quoted = all(months_label in pub.row("2026-06", f"example_{KEY[f]}_price")["quote"] for f in DIGITAL)
    checks.add(
        "The Theo holds date and the license length come from the quoted table, before the post's date",
        theo["holds_date"] <= theo["blog_date"].date() and quoted,
        f"holds {theo['holds_date']}, post {theo['blog_date'].date()}, {months_label} licenses",
    )
    sweetgrass = pl["licenses"]["braiding_sweetgrass"]
    checks.add(
        "Braiding Sweetgrass: Jan 1-Nov 30, 2025 and Always Available, as quoted",
        "Jan. 1 through Nov. 30" in pl["sweetgrass_quote"] and sweetgrass["model"] == "Always Available",
    )

    missing = sorted(pub.used - set(pub.sources.index))
    resolved = ", ".join(missing) or f"{len(pub.used)} sources"
    checks.add("Every source behind STORY_DATA resolves in sources.csv", not missing, resolved)
    errors = shape_errors(data, CONTRACT)
    checks.add("STORY_DATA has exactly the fields the page reads", not errors, "; ".join(errors[:5]) or "all fields")


def page_claims(d: dict, pub: Published) -> list[tuple[str, str]]:
    """Every sentence on the page that states a number, rebuilt from the computed values: (where, sentence)."""
    sv, wide = d["sv"], d["wide"]
    theo, dem, cst, pl, kids, lv, scen, pol = (d[k] for k in PARTS)
    rc = d["readers"]
    claims = []

    def claim(where: str, text: str) -> None:
        claims.append((where, typographic(text)))

    holds, price, totals, hundred = theo["holds"], theo["price"], dem["totals"], dem["hundred"]
    you = f"{holds['E-audiobook']:,}"
    blog = long_date(theo["blog_date"])
    last_month = wide.index.max()
    years = f"{LEVY_YEARS[0]}-{LEVY_YEARS[-1]}"
    h16, h19, h20 = hundred[("2016", "first")], hundred[("2019", "first")], hundred[("2020", "first")]
    h25, h26 = hundred[("2025", "first")], hundred[("2026 Jan-Aug", "first")]
    r26 = hundred[("2026 Jan-Aug", "renewals")]
    n, n2 = QUEUE_RULES
    copies, queue_cost, wait = theo["copies"], theo["cost"], theo["wait_weeks"]
    digital_holds = holds["E-book"] + holds["E-audiobook"]
    digital_cost = queue_cost[n]["E-book"] + queue_cost[n]["E-audiobook"]
    digital_licenses = copies[n]["E-book"] + copies[n]["E-audiobook"]
    pc, mult = cst["per_checkout"], cst["per_checkout_multiple"]
    hs23, hs24 = cst["holds_spend"]
    levy_digital = lv["digital"]

    # Title and hook
    claim("title", f"You are number {you}")
    claim("title and appendix", f"data through {last_month:%B %Y}")
    held = long_date(theo["holds_date"])
    claim("1.1 card", f"If you placed a hold on this audiobook on {held}, you were number {you} in line.")
    share = f"{theo['digital_share']:.0%}"
    holds_total = f"{theo['total']:,}"
    claim("1.2 card", f"In all, this one book had {holds_total} holds, and {share} of them were for a digital copy.")
    claim("1.2 source", f"Holds at The Seattle Public Library on {held}, from SPL's Shelf Talk blog ({blog}).")

    # The decision
    claim(
        "2.1 card",
        f"In {lv['vote_date']:%B}, Seattle voters renewed the library levy, with {millions(lv['collections'])} for "
        f"collections from {LEVY_YEARS[0]} to {LEVY_YEARS[-1]}.",
    )
    three_in_four = true_or(round(lv["vote_yes"] * 4) == 3, "three in four voters", "voters")
    claim(
        "2.1 card",
        f"The levy is the {word(len(LEVY_YEARS))}-year measure that pays for part of the library, and {three_in_four} "
        f"({lv['vote_yes']:.0%}) said yes.",
    )
    claim(
        "2.1 card",
        f"Its new money for e-books and e-audiobooks is {millions(levy_digital)}, about {millions(lv['digital_year'])} "
        f"a year next to a books-and-materials budget of {millions(lv['materials_budget_2025'])}.",
    )
    claim("2.1 source", f"King County Elections, certified {long_date(lv['kc_date'], '%b')}")

    # Where readers went
    claim("3.1 card", f"In 2016, {h16['Print']} of every 100 books Seattle borrowed were print.")
    claim("3.1 card", f"That year, Seattle borrowed {totals[2016] / 1e6:.1f} million books.")
    most = f"the most of any year since {min(totals)}."
    most = true_or(totals[2025] == max(totals.values()), most, "not the highest year")
    claim("3.4 card", f"In all, Seattle borrowed {totals[2025] / 1e6:.2f} million books in 2025, {most}")
    claim("3.4 source", f"print checkouts in June 2024 were {-rc['print_june_2024_vs_2023']:.0%} below June 2023")

    spread = rc["print_max_2016_2019"] / rc["print_min_2016_2019"]
    steady = true_or(spread < 1.03, "held steady.", "changed by more than 3%")
    in_range = 3.85e6 <= rc["print_min_2016_2019"] and rc["print_max_2016_2019"] < 4.0e6
    about_39 = true_or(in_range, "about 3.9 million", f"{rc['print_min_2016_2019']:,}-{rc['print_max_2016_2019']:,}")
    claim("3.2 card", f"By 2019, print had fallen to {h19['Print']} of every 100, though print borrowing {steady}")
    claim("3.2 card", f"Print stayed at {about_39} checkouts a year from 2016 to 2019.")
    grew = f"{rc['digital_growth_2016_2019']:.0%}"
    claim("3.2 card", f"The change came from digital borrowing, which grew {grew} over those three years.")

    curbside = pd.Timestamp(rc["curbside_start"] + "-01")
    closed = pd.Timestamp(pub.event("covid_closure")["start"])
    peak = rc["print_max_month_apr_jul_2020"]
    below_100 = true_or(peak < 100, "fell below 100 a month", f"peaked at {peak}")
    claim("3.3 card", f"In 2020, the pandemic closed the branches and cut print to {h20['Print']} of every 100.")
    claim(
        "3.3 card",
        f"From April to July, print checkouts {below_100}, and e-book borrowing for the year rose "
        f"{rc['ebook_growth_2019_2020']:.0%} over 2019.",
    )
    claim("3.3 card", f"Print restarted in {curbside:%B} with curbside pickup.")
    claim("3.3 source", f"SPL closed its buildings on {long_date(closed)}")
    claim("3.3 source", f"No-contact curbside pickup began in {curbside:%B %Y}.")

    partial = h20["Print"] < h25["Print"] < h19["Print"]
    recovered = f"By 2025, print had recovered to {h25['Print']} of every 100, well below its 2019 share."
    claim("3.4 card", true_or(partial, recovered, "no partial recovery"))
    claim(
        "3.4 card",
        f"Print checkouts in 2025 were {rc['print_2025_vs_2019']:.0%} of their 2019 level, while digital checkouts "
        f"were {rc['digital_2025_vs_2019']:.0%} higher than in 2019.",
    )

    momentum = dem["momentum"]
    fastest = max(momentum, key=momentum.get) == "E-audiobook" and momentum["Print"] < 0
    growing = (
        f"In 2026, e-audiobooks are growing fastest, up {momentum['E-audiobook']:.1%} this year while print fell "
        f"{-momentum['Print']:.1%}."
    )
    claim("3.5 card", true_or(fastest, growing, "e-audiobooks are not the fastest-growing format"))
    largest = f"On first checkouts, the e-audiobook became the largest format, with {h26['E-audiobook']} of every 100."
    claim("3.5 card", true_or(max(h26, key=h26.get) == "E-audiobook", largest, "not the largest format"))
    leads = f"Counting renewals, as SPL does, print still leads with an estimated {r26['Print']} of every 100."
    claim("3.5 card", true_or(max(r26, key=r26.get) == "Print", leads, "print does not lead with renewals"))
    claim("3.5 source", f"Growth: January-{last_month:%B} 2026 against January-{last_month:%B} 2025, first checkouts.")
    claim("3.5 credit", f"Jan-{last_month:%b} 2026 vs 2025")

    # What a queue costs
    claim(
        "4.1 card",
        f"One copy for every {n} people waiting means {copies[n]['Print']} print copies and {digital_licenses} digital "
        "licenses.",
    )
    claim(
        "4.1 card",
        f"The digital queues are {word(round(digital_holds / holds['Print']))} times as long, {digital_holds:,} holds "
        f"against {holds['Print']:,}.",
    )
    claim(
        "4.2 card",
        f"Buying one copy for every {n} people waiting would cost {dollars(queue_cost[n]['Print'])} in print and "
        f"{dollars(digital_cost)} in digital.",
    )
    claim(
        "4.2 card",
        f"A print copy costs {cents(price['Print'])} and the library keeps it, while an e-book license costs "
        f"{cents(price['E-book'])} and an audiobook license {cents(price['E-audiobook'])}, each for one reader at a "
        f"time for {word(theo['license_months'] / 12)} years.",
    )
    claim("4.2 source", f"from SPL's Shelf Talk blog ({blog}). One copy per {n} holds")
    multiple = theo["multiple"]
    lowest, highest = min(multiple.values()), max(multiple.values())
    claim("4.3 card", f"Per copy, digital costs {lowest:.0f} to {highest:.0f} times as much as print.")

    about_same = 2 / 3 <= mult["low"] and mult["high"] <= 4 / 3
    same_text = "On average, a digital loan costs about the same as a print loan."
    claim("4.4 card", true_or(about_same, same_text, f"{mult['low']:.2f}x to {mult['high']:.2f}x"))
    loans = cst["loans_per_copy"]
    claim(
        "4.4 card",
        f"A license goes straight to the next person in line, about {cst['loans_per_license']:.0f} loans a year, while "
        f"a print volume averages fewer than {math.ceil(loans['print_first'])}, or fewer than "
        f"{math.ceil(loans['print_renewals'])} with renewals.",
    )
    per_person = queue_cost[n]["E-audiobook"] / holds["E-audiobook"]  # Theo's audiobook licenses per person queued
    higher = (
        f"For a new hit the cost is higher, since the {copies[n]['E-audiobook']} audiobook licenses for Theo of Golden "
        f"come to ${per_person:.0f} for each person in its queue."
    )
    claim("4.4 card", true_or(per_person > pc["print_first"], higher, "not higher than the print average"))
    claim(
        "4.4 source",
        f"2023: digital books {cents(pc['digital'])} per checkout; print {cents(pc['print_first'])} per first checkout "
        f"or {cents(pc['print_renewals'])} including renewals.",
    )

    about_half_24 = true_or(round(hs24["share"] * 2) / 2 == 0.5, "about half", f"{hs24['share']:.0%}")
    follows = "In digital, spending follows the queues, so a rule for the wait is also a budget rule."
    at_least_half = min(hs23["share"], round(hs24["share"] * 2) / 2) >= 0.5
    claim("4.5 card", true_or(at_least_half, follows, "under half of OverDrive spending went to queues in one year"))
    claim(
        "4.5 card",
        f"In 2023, SPL spent almost ${hs23['usd'] / 1e6:.0f} million, {hs23['share']:.0%} of its OverDrive spending, "
        f"on high-demand titles. In 2024, {about_half_24} went to filling holds on popular titles.",
    )
    page = pub.row("2023", "overdrive_holds_share")["location"][1:]
    claim("4.5 source and credit", f"SPL 2024 Annual Levy Report, p. {page}")

    # Two levers on the wait
    licenses_10, licenses_5 = copies[n]["E-audiobook"], copies[n2]["E-audiobook"]
    cost_10 = queue_cost[n]["E-audiobook"]
    claim(
        "5.1 card",
        f"At {n} people per license, the audiobook needs {licenses_10} licenses, which cost {dollars(cost_10)}, and "
        f"the last person waits up to about {wait[n]:.0f} weeks.",
    )
    claim("5.1 source", f"Waits assume SPL's {theo['loan_days']}-day loans")
    claim("5.1 credit", f"Illustrative; waits assume {theo['loan_days']}-day loans")

    q_half = pol["change"][n2]  # the extra cost of halving every wait (5 per license)
    q_range = pol["change"][9] - pol["change"][12]  # the spread across the peer range, 9 to 12
    half_word = true_or(pol["share"] == 0.5, "half", f"{pol['share']:.0%}")
    halving = f"Halving every wait would cost about ${q_half / 1e6:.0f} million more over {years}."
    claim("5.2 card", true_or(n == 2 * n2, halving, "5 per license is not half of 10"))
    claim(
        "5.2 card",
        f"At {n2} people per license, the Theo of Golden audiobook needs {licenses_5} licenses and the longest wait is "
        f"about {wait[n2]:.0f} weeks.",
    )
    times = "Across all of SPL's queues, that costs more than two and a half times the levy's new digital money."
    claim("5.2 card", true_or(2.5 < q_half / levy_digital < 3, times, f"{q_half / levy_digital:.2f} times"))
    claim("5.2 source", f"Assumes about {half_word} of digital spending goes to queues (SPL, 2024)")
    peers = pl["peers"]
    not_possible = "isn’t possible for our most popular titles" in pl["multnomah_quote"]
    caveat = true_or(not_possible, "(not achievable for its top titles)", "no caveat")
    claim(
        "5.2 source",
        f"Multnomah County Library about {peers[0]['low']} per license for adult audiobooks {caveat}; Jacksonville "
        f"{peers[1]['low']}-{peers[1]['high']} for digital.",
    )

    rivalry = pl["licenses"]["heated_rivalry"]
    rank = pl["rivalry_rank"]
    most_borrowed = true_or(rank == 1, "Seattle's most-borrowed audiobook of 2026", f"rank {rank}")
    bought = true_or(pl["rivalry_years"] == 1, "a year", f"{pl['rivalry_years']} years")
    claim(
        "5.3 card",
        f"{most_borrowed}, Heated Rivalry, has no queue because SPL bought {bought} of unlimited access. It had "
        f"{rivalry['checkouts']:,} loans by the end of {pl['rivalry_through']:%B}.",
    )
    claim("5.3 source", f"SPL Shelf Talk blog, {blog}")
    claim("credits", f"SPL Shelf Talk, {blog}")
    claim("credits", "Projection by the author, at 2023 costs")

    # Who reads in print
    kids_100, adults_100 = kids["kids_100"], kids["adults_100"]
    picture_100 = round(kids["picture_share"] * 100)
    most_print = "Most children's and teen books are still borrowed in print."
    claim("6.1 card", true_or(kids_100["Print"] > 50, most_print, "not most"))
    claim(
        "6.1 card",
        f"Print accounts for {kids_100['Print']} of every 100 children's and teen books borrowed, against "
        f"{adults_100['Print']} of every 100 adult books.",
    )
    claim("6.1 card", f"Picture books alone are {picture_100} of every 100 print loans.")
    claim("6.1 source", "October 2025 title-level checkouts")

    # What the levy can pay for
    digital_part = levy_digital / lv["added_materials"]
    two_thirds = true_or(round(digital_part * 3) == 2, "Two-thirds", f"{digital_part:.0%}")
    claim("7.1 card", f"{two_thirds} of the levy's new materials money is for digital.")
    inside = sum(lv["added"].values()) <= lv["collections"]
    materials = (
        f"Of the {millions(lv['added_materials'])} the levy adds for materials, {millions(levy_digital)} is for "
        "e-books and e-audiobooks."
    )
    claim("7.1 card", true_or(inside, materials, "the added items exceed the collections total"))
    claim("7.1 source", f"it also adds {millions(lv['added']['Collections staffing'])} for collections staff")

    central, high = scen["extra"]["Central"], scen["extra"]["High"]
    savings = scen["print_savings"]
    central_money = levy_digital + savings["Central"]
    claim("7.2 card", f"At recent growth, digital needs {millions(central['total'])} more over {years}.")
    claim(
        "7.2 card",
        f"Of that, {millions(central['E-audiobook'])} is for e-audiobooks. The total is "
        f"{millions(central['total'] - levy_digital)} more than the levy's digital money.",
    )

    margin = central_money - central["total"]
    about_level = abs(margin) < 250_000 and margin < 100_000  # within a quarter of a million over seven years
    price_short = -pol["margin"]["rise"]
    level = "Print savings bring the money about level with recent growth, with nothing to spare."
    claim("7.3 card", true_or(about_level, level, f"margin {margin / 1e6:+.2f}M"))
    claim(
        "7.3 card",
        f"With picture books kept at their {BASE_YEAR} level, print spending falls by about "
        f"{millions(savings['Central'])} as print borrowing falls. Added to the levy's {millions(levy_digital)}, that "
        f"makes {millions(central_money)} against the {millions(central['total'])} needed.",
    )
    short = (
        f"With book prices rising {PRICE_RISE:.0%} a year, an assumption, digital would be about "
        f"{millions(price_short)} short."
    )
    claim("7.3 source", true_or(price_short > 0, short, "not short"))

    high_short = round(pol["shortfall"] / 1e6)
    needs = millions(high["total"])
    pace = f"At 2026's pace, digital needs {needs}, and the money falls about ${high_short} million short."
    claim("7.4 card", pace)
    claim(
        "7.4 card",
        f"If that shortfall came out of queue buying, the library could afford one license per about {pol['target']} "
        f"holds instead of {n}. Number {you} would wait up to about {pol['wait']:.0f} weeks.",
    )

    gaps, cumulative = scen["gaps"], scen["cumulative"]
    covered, short_years = scen["covered_years"]["Central"], scen["short_years"]["Central"]
    central_split = covered + short_years == LEVY_YEARS and covered == LEVY_YEARS[: len(covered)]
    runs_ahead = f"On the central path, money runs ahead through {max(covered)} and falls short from {short_years[0]}."
    claim("7.5 card", true_or(central_split, runs_ahead, "years do not split cleanly"))
    late_gap = -sum(g for g in gaps["Central"] if g < 0)  # the central path's 2031-2033 shortfall
    early_surplus = cumulative["Central"][max(covered)]
    covers = true_or(0.85 <= early_surplus / late_gap < 1, "almost covers", f"is {early_surplus / late_gap:.0%} of")
    claim(
        "7.5 card",
        f"The early surplus, about {millions(early_surplus)}, {covers} the late gap of about {millions(late_gap)} if "
        "it is kept for those years.",
    )
    first_short = scen["high_short"]
    one_run = first_short is not None
    one_run = one_run and all(gaps["High"][y] < 0 for y in LEVY_YEARS if y >= first_short)
    one_run = one_run and all(gaps["High"][y] > 0 for y in LEVY_YEARS if y < first_short)
    high_path = f"On the high path, the money falls short from {first_short}"
    claim("7.5 card", true_or(one_run, high_path, "short years are not one run"))
    claim("7.5 source", f"the levy's {millions(levy_digital)} spread evenly over {word(len(LEVY_YEARS))} years")
    claim("close", f"Today, number {you} waits for whatever the remaining budget buys.")

    # Four rules
    split = scen["split"]
    split_2025, split_2027, split_2033 = split[BASE_YEAR], split[LEVY_YEARS[0]], split[LEVY_YEARS[-1]]
    reaches_half = round(scen["share_of"]["Central", LEVY_YEARS[-1]]["E-audiobook"] * 100) == 50
    half_2033 = true_or(reaches_half, "half", f"{split_2033['E-audiobook']}%")
    claim(
        "8.1 card",
        f"Print goes from {split_2025['Print']}% of book spending in {BASE_YEAR} to {split_2027['Print']}% in "
        f"{LEVY_YEARS[0]}, and e-audiobooks reach {half_2033} by {LEVY_YEARS[-1]}.",
    )
    low_peer, high_peer = min(p["low"] for p in peers), max(p["high"] for p in peers)
    weeks_low, weeks_high = round(low_peer * theo["loan_days"] / 7), round(high_peer * theo["loan_days"] / 7)
    claim(
        "8.2 card",
        f"in the peer range of {low_peer} to {high_peer}, so the longest wait for a hit is known in advance, about "
        f"{weeks_low} to {weeks_high} weeks. Within that range, the target moves digital spending by about "
        f"${q_range / 1e6:.0f} million over {years}.",
    )
    claim("8.2 talk", f"a target of {low_peer} to {high_peer} holds per license")
    claim("8.3 card", f"For Theo of Golden, a year of unlimited access pays if it costs less than {dollars(cost_10)}.")
    bank = f"{covered[0]}-{covered[-1]} doesn't need for {short_years[0]}-{short_years[-1]}"
    claim("8.4 card", f"Keep what {bank}")
    claim("8.4 talk", f"keep what {bank}")

    # About the data
    claim("appendix", f"FY{sv.index.min()}-FY{sv.index.max()}")
    claim("appendix", f"(Shelf Talk, {blog})")
    claim("appendix", f"Jacksonville Today, {long_date(pub.date(peers[1]['source']))}")

    return claims


# Text on the page with numbers that are not computed figures, removed before the check that no other number is left.
CONTEXT = [
    "UFCEB1-12-M",  # the course code
    "2026/27",  # the academic year
    "Student code 78242",  # the author's details on the title
    "4503MDA",
    "st78242@students.tsi.lv",
    "self-published in 2023",  # Theo of Golden's publishing history, from the Deseret News, cited on the page
    "One copy per 10 holds is an illustration",  # the queue rule is an illustration (QUEUE_RULES)
    "Q1 2026 Levy Report",
    "monthly checkouts per title since 2005",
    "100 books",
    "August 21, 2026",  # publication dates in source lines
    "December 23, 2025",
    "Queue buying as in Part 3",  # a cross-reference to the levers chapter
]


class TextOnly(HTMLParser):
    """The visible text of the page; inline tags join without a space."""

    INLINE = {"a", "abbr", "b", "code", "em", "i", "kbd", "small", "span", "strong", "sub", "sup"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        self.skip += tag in ("script", "style")
        if tag not in self.INLINE:
            self.parts.append(" ")

    def handle_endtag(self, tag):
        self.skip -= tag in ("script", "style")
        if tag not in self.INLINE:
            self.parts.append(" ")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def page_text() -> str:
    """The page's visible text, with whitespace collapsed."""
    parser = TextOnly()
    parser.feed(PAGE.read_text(encoding="utf-8"))

    return re.sub(r"\s+", " ", html.unescape("".join(parser.parts)))


def page_checks(claims: list[tuple[str, str]], checks: Checks) -> None:
    """Each claim appears on the page word for word, and no other number is left on it but a year."""
    text = page_text()
    for where, sentence in claims:
        detail = "" if sentence in text else f"not on the page: {sentence}"
        checks.add(f"Page {where}: {sentence[:70]}", sentence in text, detail)

    rest = text
    for known in sorted({sentence for _, sentence in claims} | set(CONTEXT), key=len, reverse=True):
        rest = rest.replace(known, " ")

    numbers = [m for m in re.finditer(r"\$?\d[\d,.]*\d|\$?\d", rest) if not re.fullmatch(r"(19|20)\d\d", m.group())]
    stray = []
    for m in numbers[:5]:
        around = rest[max(0, m.start() - 50) : m.end() + 25].strip()
        stray.append(f"{m.group()} in '...{around}...'")
    only_years = "Page: every other number is a year (all others are checked above or listed as context)"
    checks.add(only_years, not numbers, "; ".join(stray) or "none left")


def embed_fonts() -> None:
    """Writes css/fonts.css with the fonts inlined as data URIs.

    Chromium blocks @font-face files over file://, where the page's origin is null, so a page opened from disk would
    fall back to system fonts. Fonts inlined as data URIs load from disk, from a web server, and offline.
    """
    header = (
        "/* Generated by scripts/12_build_story_data.py - do not edit. Fonts: Inter and Source Serif 4, SIL Open Font\n"
        "   License 1.1 (see assets/fonts/LICENSE-*.txt). Inlined so the page also works from file://. */\n"
    )
    faces = []
    for family, file, weight, style in FONT_FACES:
        data = base64.b64encode((FONTS_DIR / file).read_bytes()).decode("ascii")
        faces.append(
            f'@font-face {{ font-family: "{family}"; font-weight: {weight}; font-style: {style}; font-display: swap;\n'
            f'  src: url("data:font/woff2;base64,{data}") format("woff2"); }}\n'
        )

    FONTS_CSS.write_text(header + "".join(faces), encoding="utf-8", newline="\n")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    m, ann, sv, pub = monthly(), annual(), survey(), Published()
    wide = m.pivot_table(index="date", columns="format", values="checkouts", aggfunc="sum")[FORMATS].sort_index()

    theo = theo_queue(pub)
    dem = demand(wide, ann, pub)
    kids = children(m)
    lv = levy(pub)
    scen = scenarios(kids["picture_share"], lv["digital"])
    queue_share = pub.value("2024", "overdrive_holds_share")
    d = {
        "m": m,
        "ann": ann,
        "sv": sv,
        "wide": wide,
        "theo": theo,
        "demand": dem,
        "events": event_windows(pub),
        "readers": readers_context(wide, ann, pub),
        "cost": cost(wide, ann, sv, pub),
        "peers": peers_and_licenses(pub),
        "children": kids,
        "levy": lv,
        "scen": scen,
        "policy": policy(scen, lv["digital"], queue_share, theo["loan_days"]),
    }

    claims = page_claims(d, pub)
    data = native(story_data(d, pub))
    js_body = to_js(data).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    js_text = "/* Generated by scripts/12_build_story_data.py. Do not edit by hand. */\n"
    js_text += f"window.STORY_DATA = {js_body};\n"

    checks = Checks()
    data_checks(d, pub, data, checks)
    page_checks(claims, checks)

    STORY_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (STORY_DATA_DIR / "story-data.js").write_text(js_text, encoding="utf-8", newline="\n")
    tables = downloads(d)
    for name, table in tables.items():
        decimals = "%.4f" if name == "scenarios_annual.csv" else None
        table.to_csv(STORY_DATA_DIR / name, index=False, float_format=decimals, lineterminator="\n")
    embed_fonts()

    written = (STORY_DATA_DIR / "story-data.js").read_text(encoding="utf-8")
    body = re.fullmatch(r"/\*[^\n]*\*/\nwindow\.STORY_DATA = (.*);\n", written, re.S)
    checks.add(
        "story-data.js is one assignment of valid JSON (so valid JavaScript) that reads back identically",
        body is not None and json.loads(body.group(1)) == data,
        f"{len(written.encode('utf-8')) / 1024:.0f} KB",
    )
    scripts = "".join(path.read_text(encoding="utf-8") for path in (STORY / "js").rglob("*.js"))
    linked = set(re.findall(r"""['"]data/([\w-]+\.csv)['"]""", PAGE.read_text(encoding="utf-8") + scripts))
    checks.add(
        "The CSV files linked from the page are exactly those written",
        linked == set(tables),
        ", ".join(sorted(linked)),
    )

    checks.print()
    print(f"Story data saved to {STORY_DATA_DIR}")
    sys.exit(1 if checks.failed() else 0)


if __name__ == "__main__":
    main()
