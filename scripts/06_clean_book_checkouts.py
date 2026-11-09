"""Step 6: clean the monthly checkouts of print books, e-books, and e-audiobooks.

- Keep the three book formats (BOOK, EBOOK, AUDIOBOOK).
- Merge the mixed-case spellings Ebook and Audiobook into EBOOK and AUDIOBOOK.
- Keep January 2016 to August 2026, the last month available when the data was frozen.

Writes data/processed/book_checkouts_by_month.csv (date, year, month, material, format, checkouts, n_rows).
"""

import pandas as pd

from spl.config import PROCESSED_DIR, RAW_DIR

OUTPUT = PROCESSED_DIR / "book_checkouts_by_month.csv"
START, FREEZE = 201601, 202608  # year * 100 + month
FORMATS = {"BOOK": "Print", "EBOOK": "E-book", "AUDIOBOOK": "E-audiobook"}
CASE_VARIANTS = {"Ebook": "EBOOK", "Audiobook": "AUDIOBOOK"}


def load() -> tuple[pd.DataFrame, pd.DataFrame]:
    text = {"materialtype": str, "checkouttype": str, "usageclass": str}
    monthly = pd.read_csv(RAW_DIR / "checkouts_by_month.csv", dtype=text, keep_default_na=False)
    yearly = pd.read_csv(RAW_DIR / "checkouts_by_year_materialtype.csv", dtype=text, keep_default_na=False)

    return monthly, yearly


def check_inputs(monthly: pd.DataFrame, yearly: pd.DataFrame) -> None:
    columns = ["total_checkouts", "n_rows"]
    summed = monthly.groupby(["checkoutyear", "materialtype"])[columns].sum()
    queried = yearly.set_index(["checkoutyear", "materialtype"])[columns]
    assert summed.sort_index().equals(queried.sort_index()), "the monthly and yearly downloads disagree"

    period = monthly["checkoutyear"] * 100 + monthly["checkoutmonth"]
    assert period.max() >= FREEZE, f"the data ends before {FREEZE}"

    spellings = set(monthly["materialtype"][monthly["materialtype"].str.upper().isin(FORMATS)])
    assert spellings <= set(FORMATS) | set(CASE_VARIANTS), f"unknown spellings: {spellings}"

    # A mixed-case value in the same month as its upper-case one would be counted twice by the merge.
    keys = ["checkoutyear", "checkoutmonth", "materialtype"]
    variants = monthly[monthly["materialtype"].isin(CASE_VARIANTS)]
    variants = variants.assign(materialtype=variants["materialtype"].map(CASE_VARIANTS))
    assert variants[keys].merge(monthly[keys]).empty, "a mixed-case value shares a month with its upper-case one"


def clean(monthly: pd.DataFrame) -> pd.DataFrame:
    period = monthly["checkoutyear"] * 100 + monthly["checkoutmonth"]
    window = monthly[(period >= START) & (period <= FREEZE)]
    window = window.assign(material=window["materialtype"].replace(CASE_VARIANTS))
    books = window[window["material"].isin(FORMATS)]

    by_month = books.groupby(["checkoutyear", "checkoutmonth", "material"], as_index=False)
    df = by_month[["total_checkouts", "n_rows"]].sum()
    df = df.rename(columns={"checkoutyear": "year", "checkoutmonth": "month", "total_checkouts": "checkouts"})

    assert df["checkouts"].sum() == books["total_checkouts"].sum(), "the merge lost or added checkouts"
    n_months = (FREEZE // 100 - START // 100) * 12 + FREEZE % 100 - START % 100 + 1
    assert (df.groupby("material").size() == n_months).all(), "a format is missing months"
    assert (df["checkouts"] > 0).all(), "a month has no checkouts"

    df["date"] = pd.to_datetime(dict(year=df["year"], month=df["month"], day=1)).dt.strftime("%Y-%m-%d")
    df["format"] = df["material"].map(FORMATS)
    order = df["material"].map(list(FORMATS).index)
    df = df.assign(order=order).sort_values(["year", "month", "order"])

    return df[["date", "year", "month", "material", "format", "checkouts", "n_rows"]].reset_index(drop=True)


def main() -> None:
    monthly, yearly = load()
    check_inputs(monthly, yearly)
    df = clean(monthly)

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUTPUT, index=False)
    print(f"{len(df)} monthly values saved to {OUTPUT}")


if __name__ == "__main__":
    main()
