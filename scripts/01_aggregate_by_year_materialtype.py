"""Step 1: total checkouts by year and material type, from 2016, aggregated on the server.

Writes data/raw/checkouts_by_year_materialtype.csv
(checkoutyear, materialtype, total_checkouts, n_rows). Material types are kept exactly as published.
"""

import argparse

from spl.config import RAW_DIR
from spl.socrata import soql_csv

OUTPUT = RAW_DIR / "checkouts_by_year_materialtype.csv"
LIMIT = 50_000  # the API silently truncates at its default of 1,000 rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--min-year", type=int, default=2016)
    args = parser.parse_args()

    params = {
        "$select": "checkoutyear, materialtype, sum(checkouts) AS total_checkouts, count(*) AS n_rows",
        "$where": f"checkoutyear >= {args.min_year}",
        "$group": "checkoutyear, materialtype",
        "$order": "checkoutyear, materialtype",
        "$limit": LIMIT,
    }

    df = soql_csv(params)
    assert len(df) < LIMIT, "the result reached $limit, so groups may be missing"

    for col in ("checkoutyear", "total_checkouts", "n_rows"):
        df[col] = df[col].astype("int64")

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUTPUT, index=False)
    print(f"{len(df)} groups saved to {OUTPUT}")


if __name__ == "__main__":
    main()
