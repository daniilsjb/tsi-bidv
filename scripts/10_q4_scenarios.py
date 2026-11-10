"""Step 10, question 4: what would current trends cost by 2033, compared with the levy?

Starting from 2025 checkouts, each format grows at a fixed yearly rate, and spending is checkouts times the 2023 cost
per checkout of question 2 (print per first checkout; digital books from OverDrive spending). Costs stay at 2023 levels
in nominal dollars, so price rises are not included.

Scenarios, with growth rates from question 1:
- central: the recent yearly rates, 2023 to 2025
- high: the latest rates, January-August 2026 against January-August 2025
- low: the central rates with digital growth halved (an assumption, not an observed rate)

Levy reference: the 2026 levy has $69.4M for collections over 2027-2033. In 2024 the 2019 levy paid $6.2M towards
collections, so seven more years at that level would have given $43.4M. The difference is the extra money for
collections, assuming other funding stays the same.

Writes to data/processed/:
- q4_inputs.csv: scenario, format, growth_rate, cost_per_checkout, checkouts_2025
- q4_projection.csv: scenario, year, format, checkouts, spend
- q4_summary.csv: scenario, spend_2025, spend_2033, change_2033, extra_2027_2033, levy_extra, share_of_levy_extra
"""

import pandas as pd

from spl.config import PROCESSED_DIR
from spl.data import FORMATS, annual, published, survey

BASE_YEAR, END_YEAR = 2025, 2033
LEVY_YEARS = list(range(2027, 2034))
RECENT = "Recent, 2023 to 2025 (skips 2024)"
LATEST = "Latest, Jan-Aug 2026 vs Jan-Aug 2025"


def project(ann: pd.DataFrame, scenarios: dict, cost: dict) -> pd.DataFrame:
    rows = []
    for scenario, rates in scenarios.items():
        for f in FORMATS:
            for year in range(BASE_YEAR, END_YEAR + 1):
                checkouts = ann.at[BASE_YEAR, f] * (1 + rates[f]) ** (year - BASE_YEAR)
                rows.append((scenario, year, f, checkouts, checkouts * cost[f]))

    return pd.DataFrame(rows, columns=["scenario", "year", "format", "checkouts", "spend"])


def main() -> None:
    ann = annual()
    pub = published()
    sv = survey()
    growth = pd.read_csv(PROCESSED_DIR / "q1_growth.csv").set_index(["window", "format"])["rate"]
    q2 = pd.read_csv(PROCESSED_DIR / "q2_cost_per_checkout.csv").set_index(["measure", "year"])["cost_per_checkout"]

    digital_cost = q2["Digital books, OverDrive spending", 2023]
    cost_exact = {"Print": q2["Print, per first checkout", 2023], "E-book": digital_cost, "E-audiobook": digital_cost}
    recent = {f: growth[RECENT, f] for f in FORMATS}
    rates_exact = {
        "Low": {"Print": recent["Print"], "E-book": recent["E-book"] / 2, "E-audiobook": recent["E-audiobook"] / 2},
        "Central": recent,
        "High": {f: growth[LATEST, f] for f in FORMATS},
    }

    # Inputs are rounded to the precision they are reported at (0.1 percentage points of growth, whole cents of
    # cost), so every figure here can be reproduced from the inputs as shown.
    cost = {f: round(value, 2) for f, value in cost_exact.items()}
    scenarios = {s: {f: round(rate, 3) for f, rate in rates.items()} for s, rates in rates_exact.items()}

    rows = [(s, f, rates[f], cost[f], ann.at[BASE_YEAR, f]) for s, rates in scenarios.items() for f in FORMATS]
    inputs = pd.DataFrame(rows, columns=["scenario", "format", "growth_rate", "cost_per_checkout", "checkouts_2025"])

    projection = project(ann, scenarios, cost)
    total = projection.groupby(["scenario", "year"])["spend"].sum().unstack("scenario")[list(scenarios)]

    levy_extra = pub["2027-2033", "levy_collections"] - len(LEVY_YEARS) * pub["2024", "levy_collections_funding"]
    columns = {
        "spend_2025": total.loc[BASE_YEAR],
        "spend_2033": total.loc[END_YEAR],
        "change_2033": total.loc[END_YEAR] / total.loc[BASE_YEAR] - 1,
        "extra_2027_2033": (total.loc[LEVY_YEARS] - total.loc[BASE_YEAR]).sum(),
    }
    summary = pd.DataFrame(columns).rename_axis("scenario").reset_index()
    summary["levy_extra"] = levy_extra
    summary["share_of_levy_extra"] = summary["extra_2027_2033"] / levy_extra

    # The unrounded costs give back 2023's actual print and OverDrive spending.
    digital = ann["E-book"] + ann["E-audiobook"]
    spend_2023 = ann.at[2023, "Print"] * cost_exact["Print"] + digital[2023] * digital_cost
    overdrive_2023 = pub["2023", "overdrive_holds_spend"] / pub["2023", "overdrive_holds_share"]
    assert abs(spend_2023 - (sv.at[2023, "PRMATEXP"] + overdrive_2023)) < 1, "costs do not reproduce 2023 spending"

    unrounded = project(ann, rates_exact, cost_exact).query("scenario == 'Central' and year == @END_YEAR")
    assert abs(unrounded["spend"].sum() - total.at[END_YEAR, "Central"]) < 100_000, "rounding moves 2033 too much"
    assert ((total["Low"] < total["Central"]) & (total["Central"] < total["High"])).loc[BASE_YEAR + 1 :].all()

    inputs.to_csv(PROCESSED_DIR / "q4_inputs.csv", index=False)
    projection.to_csv(PROCESSED_DIR / "q4_projection.csv", index=False)
    summary.to_csv(PROCESSED_DIR / "q4_summary.csv", index=False)
    print(f"Question 4 saved to {PROCESSED_DIR}")


if __name__ == "__main__":
    main()
