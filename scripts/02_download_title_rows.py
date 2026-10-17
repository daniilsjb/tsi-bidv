"""Step 2: download title-level rows for print books, e-books, and e-audiobooks, one Parquet file per year.

With --months, only those months are downloaded, in full (e.g., --months 10 gives every October row).
Rows are paged in :id order, so no page skips or repeats a row. Existing files are skipped unless
--overwrite is given, so an interrupted run can be resumed.

Writes data/raw/checkouts_<year>[_m<months>].parquet, e.g., checkouts_2016_m10.parquet.
"""

import argparse
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

from spl.config import RAW_DIR
from spl.socrata import soql_csv

MATERIAL_TYPES = ["BOOK", "EBOOK", "AUDIOBOOK", "Ebook", "Audiobook"]
PAGE_SIZE = 50_000

# Only the counts become integers; every other column stays exactly as published.
COLUMNS = [
    ("row_id", pa.string()),  # the API's :id, to check for duplicate rows
    ("usageclass", pa.string()),
    ("checkouttype", pa.string()),
    ("materialtype", pa.string()),
    ("checkoutyear", pa.int16()),
    ("checkoutmonth", pa.int8()),
    ("checkouts", pa.int32()),
    ("title", pa.string()),
    ("isbn", pa.string()),
    ("creator", pa.string()),
    ("subjects", pa.string()),
    ("publisher", pa.string()),
    ("publicationyear", pa.string()),
]
SCHEMA = pa.schema(COLUMNS)


def output_path(year: int, months: list[int] | None) -> Path:
    suffix = f"_m{'-'.join(f'{m:02d}' for m in months)}" if months else ""
    return RAW_DIR / f"checkouts_{year}{suffix}.parquet"


def where_clause(year: int, months: list[int] | None) -> str:
    types = ", ".join(f"'{t}'" for t in MATERIAL_TYPES)
    clause = f"checkoutyear = {year} AND materialtype in ({types})"

    if months:
        clause += f" AND checkoutmonth in ({', '.join(str(m) for m in months)})"

    return clause


def download_year(year: int, months: list[int] | None) -> pd.DataFrame:
    pages, offset = [], 0

    while True:
        params = {
            "$select": "*, :id",
            "$where": where_clause(year, months),
            "$order": ":id",
            "$limit": PAGE_SIZE,
            "$offset": offset,
        }

        page = soql_csv(params)
        print(f"  {year}, offset {offset:,}: {len(page):,} rows")

        if len(page):
            pages.append(page)
        if len(page) < PAGE_SIZE:
            break
        offset += PAGE_SIZE

    df = pd.concat(pages, ignore_index=True).rename(columns={":id": "row_id"})
    assert df["row_id"].is_unique, f"{year}: duplicate rows across pages"

    for col in ("checkoutyear", "checkoutmonth", "checkouts"):
        df[col] = df[col].astype("int64")

    return df


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start-year", type=int, default=2016)
    parser.add_argument("--end-year", type=int, default=2025)
    parser.add_argument("--months", type=int, nargs="+", help="months to keep (default: all)")
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()
    months = sorted(args.months) if args.months else None

    RAW_DIR.mkdir(parents=True, exist_ok=True)

    for year in range(args.start_year, args.end_year + 1):
        path = output_path(year, months)
        if path.exists() and not args.overwrite:
            print(f"{year}: {path.name} exists ({pq.read_metadata(path).num_rows:,} rows), skipped")
            continue

        df = download_year(year, months)

        table = pa.Table.from_pandas(df[SCHEMA.names], schema=SCHEMA, preserve_index=False)
        tmp = path.with_suffix(".parquet.tmp")  # renamed only once complete, so a crash leaves no partial file
        pq.write_table(table, tmp, compression="zstd")
        tmp.replace(path)

        print(f"{year}: saved {path.name} ({len(df):,} rows)")


if __name__ == "__main__":
    main()
