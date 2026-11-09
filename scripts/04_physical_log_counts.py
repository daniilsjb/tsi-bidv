"""Step 4: physical checkouts per year, from 2016, counted on the server from the library's physical checkout log.

The log has one row per physical checkout and excludes renewals. Comparing its counts with the physical totals of
step 3 tests whether Checkouts by Title also leaves out renewals.

Writes data/raw/physical_log_by_year.csv (checkoutyear, n_checkouts).
"""

import argparse

from spl.config import RAW_DIR
from spl.socrata import PHYSICAL_LOG_ID, soql_csv

OUTPUT = RAW_DIR / "physical_log_by_year.csv"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--min-year", type=int, default=2016)
    args = parser.parse_args()

    params = {
        "$select": "checkoutyear, count(*) AS n_checkouts",
        "$where": f"checkoutyear >= {args.min_year}",
        "$group": "checkoutyear",
        "$order": "checkoutyear",
    }

    df = soql_csv(params, dataset_id=PHYSICAL_LOG_ID).astype("int64")

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUTPUT, index=False)
    print(f"{len(df)} years saved to {OUTPUT}")


if __name__ == "__main__":
    main()
