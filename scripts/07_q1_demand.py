"""Step 7, question 1: how has demand shifted across print books, e-books, and e-audiobooks?

The disrupted years (the 2020-2021 closures and the 2024 cyberattack) are not used as end points. Growth is measured
over three windows instead: before the pandemic (2016 to 2019, yearly rate), recent (2023 to 2025, yearly rate), and
latest (January-August 2026 against January-August 2025), plus the total change from 2019 to 2025.

Writes to data/processed/:
- q1_annual.csv: year, format, checkouts, share, index_2019, disrupted
- q1_rolling12.csv: date, format, rolling_12m, index_2019 (12-month totals, which smooth out the seasons)
- q1_growth.csv: window, format, rate, kind
"""

import pandas as pd

from spl.config import PROCESSED_DIR
from spl.data import DISRUPTED_YEARS, FORMATS, annual, cagr, monthly

BEFORE = "Before the pandemic, 2016 to 2019"
RECENT = "Recent, 2023 to 2025 (skips 2024)"
LATEST = "Latest, Jan-Aug 2026 vs Jan-Aug 2025"
OVERALL = "Overall, 2019 to 2025"


def long(wide: pd.DataFrame, name: str) -> pd.Series:
    return wide.stack().rename(name)


def main() -> None:
    m = monthly()
    ann = annual()

    share = ann.div(ann.sum(axis=1), axis=0)
    index = ann.div(ann.loc[2019]) * 100
    yearly = pd.concat([long(ann, "checkouts"), long(share, "share"), long(index, "index_2019")], axis=1)
    yearly = yearly.reset_index()
    yearly["disrupted"] = yearly["year"].map(DISRUPTED_YEARS).fillna("")

    by_month = m.pivot_table(index="date", columns="format", values="checkouts", aggfunc="sum")[FORMATS]
    rolling = by_month.rolling(12).sum().dropna()
    rolling_index = rolling.div(ann.loc[2019]) * 100
    rolling_long = pd.concat([long(rolling, "rolling_12m"), long(rolling_index, "index_2019")], axis=1).reset_index()

    jan_aug = m[m["month"] <= 8].pivot_table(index="year", columns="format", values="checkouts", aggfunc="sum")
    latest = jan_aug.loc[2026] / jan_aug.loc[2025] - 1
    overall = ann.loc[2025] / ann.loc[2019] - 1

    rows = []
    for f in FORMATS:
        rows.append((BEFORE, f, cagr(ann.at[2016, f], ann.at[2019, f], 3), "yearly rate"))
        rows.append((RECENT, f, cagr(ann.at[2023, f], ann.at[2025, f], 2), "yearly rate"))
        rows.append((LATEST, f, latest[f], "year on year"))
        rows.append((OVERALL, f, overall[f], "total change"))
    growth = pd.DataFrame(rows, columns=["window", "format", "rate", "kind"])

    assert ann.to_numpy().sum() + m.loc[m["year"] == 2026, "checkouts"].sum() == m["checkouts"].sum()
    decembers = rolling[rolling.index.month == 12]
    assert (decembers.to_numpy() == ann.loc[decembers.index.year].to_numpy()).all(), "12-month totals are off"
    assert (m[m["month"] <= 8].groupby("year")["month"].nunique()[[2025, 2026]] == 8).all(), "a Jan-Aug gap"

    yearly.to_csv(PROCESSED_DIR / "q1_annual.csv", index=False)
    rolling_long.to_csv(PROCESSED_DIR / "q1_rolling12.csv", index=False, date_format="%Y-%m-%d")
    growth.to_csv(PROCESSED_DIR / "q1_growth.csv", index=False)
    print(f"Question 1 saved to {PROCESSED_DIR}")


if __name__ == "__main__":
    main()
