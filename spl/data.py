"""Access to the processed data."""

import pandas as pd

from spl.config import EXTERNAL_DIR, PROCESSED_DIR

FORMATS = ["Print", "E-book", "E-audiobook"]
MATERIALS = {"BOOK": "Print", "EBOOK": "E-book", "AUDIOBOOK": "E-audiobook"}
FULL_YEARS = list(range(2016, 2026))  # 2026 runs only to August
DISRUPTED_YEARS = {2020: "COVID-19 closures", 2021: "COVID-19 reopening", 2024: "cyberattack"}


def monthly() -> pd.DataFrame:
    """Cleaned monthly checkouts per format."""
    return pd.read_csv(PROCESSED_DIR / "book_checkouts_by_month.csv", parse_dates=["date"])


def annual() -> pd.DataFrame:
    """Checkouts per full calendar year (rows) and format (columns)."""
    full_years = monthly().query("year in @FULL_YEARS")

    return full_years.pivot_table(index="year", columns="format", values="checkouts", aggfunc="sum")[FORMATS]


def published() -> pd.Series:
    """The library's published figures, indexed by (period, metric)."""
    figures = pd.read_csv(EXTERNAL_DIR / "spl_published.csv", dtype={"period": str})

    return figures.set_index(["period", "metric"])["value"]


def survey() -> pd.DataFrame:
    """Seattle's Public Libraries Survey rows, indexed by fiscal year (the calendar year)."""
    return pd.read_csv(PROCESSED_DIR / "pls_seattle.csv").set_index("fiscal_year")


def cagr(start: float, end: float, years: float) -> float:
    """Compound annual growth rate."""
    return (end / start) ** (1 / years) - 1
