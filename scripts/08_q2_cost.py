"""Step 8, question 2: what does each format cost per checkout, compared with its price per copy?

Spending is divided by checkouts counted the same way:
- print spending (from the survey) per first checkout, 2016-2024, and per checkout including renewals (using the
  library's published print figure), 2023
- OverDrive spending per digital book checkout, 2023-2024, derived from the library's levy reports
- all electronic spending per digital book checkout, 2016-2024, an upper bound, since it also pays for databases,
  video, and other e-content
E-books and e-audiobooks share one figure, because the library does not publish the split.

Writes to data/processed/:
- q2_cost_per_checkout.csv: year, measure, spend, checkouts, kind, cost_per_checkout
- q2_prices.csv: format, price, unit, holds, multiple_of_print (one title, June 2026)
- q2_multiples.csv: comparison, item, low, high (digital as a multiple of print)
"""

import pandas as pd

from spl.config import PROCESSED_DIR
from spl.data import annual, published, survey

PRINT_FIRST = "Print, per first checkout"
PRINT_RENEWALS = "Print, per checkout including renewals"
DIGITAL_OVERDRIVE = "Digital books, OverDrive spending"
DIGITAL_UPPER = "Digital books, all electronic spending (upper bound)"


def cost_per_checkout(ann: pd.DataFrame, pub: pd.Series, sv: pd.DataFrame) -> pd.DataFrame:
    digital = ann["E-book"] + ann["E-audiobook"]
    years = [year for year in sv.index if year in ann.index]
    assert years == list(range(2016, 2025)), "survey spending is missing for a year"

    rows = []
    for year in years:
        rows.append((year, PRINT_FIRST, sv.at[year, "PRMATEXP"], ann.at[year, "Print"], "estimate"))
        rows.append((year, DIGITAL_UPPER, sv.at[year, "ELMATEXP"], digital[year], "upper bound"))
    rows.append((2023, PRINT_RENEWALS, sv.at[2023, "PRMATEXP"], pub["2023", "checkouts_print"], "estimate"))
    for year in (2023, 2024):
        overdrive = pub[str(year), "overdrive_holds_spend"] / pub[str(year), "overdrive_holds_share"]
        rows.append((year, DIGITAL_OVERDRIVE, overdrive, digital[year], "estimate"))

    cost = pd.DataFrame(rows, columns=["year", "measure", "spend", "checkouts", "kind"])
    cost["cost_per_checkout"] = cost["spend"] / cost["checkouts"]

    return cost.sort_values(["measure", "year"]).reset_index(drop=True)


def prices(pub: pd.Series) -> pd.DataFrame:
    example = pub["2026-06"]
    per_license = "per 24-month license, one reader at a time"
    rows = [
        ("Print", example["example_print_price"], "per copy, kept", example["example_print_holds"]),
        ("E-book", example["example_ebook_price"], per_license, example["example_ebook_holds"]),
        ("E-audiobook", example["example_eaudiobook_price"], per_license, example["example_eaudiobook_holds"]),
    ]

    df = pd.DataFrame(rows, columns=["format", "price", "unit", "holds"])
    df["multiple_of_print"] = df["price"] / example["example_print_price"]

    return df


def main() -> None:
    ann = annual()
    pub = published()
    sv = survey()

    cost = cost_per_checkout(ann, pub, sv)
    c = cost.set_index(["measure", "year"])["cost_per_checkout"]
    for year in (2023, 2024):
        assert c[DIGITAL_OVERDRIVE, year] < c[DIGITAL_UPPER, year], "the OverDrive estimate exceeds its upper bound"
    assert c[PRINT_RENEWALS, 2023] < c[PRINT_FIRST, 2023], "counting renewals must lower print's cost"

    price = prices(pub)
    multiple = price.set_index("format")["multiple_of_print"]
    low, high = pub["2026", "ebook_price_multiple_low"], pub["2026", "ebook_price_multiple_high"]
    assert low <= multiple["E-book"] <= high, "the example e-book is outside the library's stated price range"

    digital_2023 = c[DIGITAL_OVERDRIVE, 2023]
    per_checkout = [digital_2023 / c[PRINT_FIRST, 2023], digital_2023 / c[PRINT_RENEWALS, 2023]]
    rows = [
        ("Price per copy, one title (June 2026)", "E-book", multiple["E-book"], multiple["E-book"]),
        ("Price per copy, one title (June 2026)", "E-audiobook", multiple["E-audiobook"], multiple["E-audiobook"]),
        ("Price per copy, SPL's general statement", "E-book", low, high),
        ("Cost per checkout (2023)", "Digital books", min(per_checkout), max(per_checkout)),
    ]
    multiples = pd.DataFrame(rows, columns=["comparison", "item", "low", "high"])

    cost.to_csv(PROCESSED_DIR / "q2_cost_per_checkout.csv", index=False)
    price.to_csv(PROCESSED_DIR / "q2_prices.csv", index=False)
    multiples.to_csv(PROCESSED_DIR / "q2_multiples.csv", index=False)
    print(f"Question 2 saved to {PROCESSED_DIR}")


if __name__ == "__main__":
    main()
