"""Step 5: The Seattle Public Library's rows from the IMLS Public Libraries Survey, FY2016-FY2024.

The survey is the only source of yearly print and electronic materials spending. Each fiscal year is a ZIP of CSV
files, saved in data/raw/pls/ and read in place. Seattle is FSCSKEY WA0064 in the administrative-entity ("AE") file.
Negative values are the survey's codes for missing or not applicable, so they become empty.

Writes data/processed/pls_seattle.csv, one row per fiscal year.
"""

import io
import zipfile
from pathlib import Path

import pandas as pd
import requests

from spl.config import PROCESSED_DIR, RAW_DIR

PLS_DIR = RAW_DIR / "pls"
OUTPUT = PROCESSED_DIR / "pls_seattle.csv"

BASE_URL = "https://www.imls.gov/sites/default/files/"
FILES = {  # fiscal year -> path under BASE_URL, as linked from the survey's page
    2016: "pls_fy2016_data_files_csv.zip",
    2017: "pls_fy2017_data_files_csv.zip",
    2018: "pls_fy2018_data_files_csv.zip",
    2019: "2021-05/pls_fy2019_csv.zip",
    2020: "2022-07/pls_fy2020_csv.zip",
    2021: "2023-06/pls_fy2021_csv.zip",
    2022: "2024-06/pls_fy2022_csv.zip",
    2023: "2025-08/pls_fy2023_csv.zip",
    2024: "2026-06/pls_fy2024_csv.zip",
}
DOCUMENTATION = "2026-06/PublicLibrariesSurvey_FiscalYear2024_DataDocumentationandUsersGuide.pdf"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; coursework-data-pull)"}

SEATTLE = "WA0064"
ID_COLS = ["FSCSKEY", "LIBNAME", "STARTDAT", "ENDDATE"]
VALUE_COLS = [
    "POPU_LSA",  # population of the legal service area
    "TOTOPEXP",  # total operating expenditure
    "TOTEXPCO",  # total collection expenditure
    "PRMATEXP",  # print materials expenditure
    "ELMATEXP",  # electronic materials expenditure
    "OTHMATEX",  # other materials expenditure
    "TOTCIR",  # total circulation
    "PHYSCIR",  # physical circulation, including renewals
    "ELMATCIR",  # electronic circulation
    "BKVOL",  # print volumes
    "EBOOK",  # e-books held
    "AUDIO_DL",  # downloadable audio held
    "VIDEO_DL",  # downloadable video held
    "REGBOR",  # registered borrowers
    "VISITS",  # library visits
]
FLAG_COLS = ["F_PRMATX", "F_ELMATX", "F_OTMATX", "F_TOTCIR"]  # whether IMLS imputed a value


def download(path_under_base: str, dest: Path) -> Path:
    if dest.exists():
        return dest

    response = requests.get(BASE_URL + path_under_base, headers=HEADERS, timeout=300)
    response.raise_for_status()
    assert dest.suffix != ".zip" or response.content.startswith(b"PK"), f"{dest.name} is not a ZIP file"

    tmp = dest.with_suffix(dest.suffix + ".tmp")  # renamed only once complete
    tmp.write_bytes(response.content)
    tmp.replace(dest)

    return dest


def seattle_row(year: int, zip_path: Path) -> dict:
    with zipfile.ZipFile(zip_path) as z:
        members = [n for n in z.namelist() if n.lower().endswith(".csv") and "_ae_" in Path(n).name.lower()]
        assert len(members) == 1, f"FY{year}: expected one AE file, found {members}"
        df = pd.read_csv(io.BytesIO(z.read(members[0])), dtype=str, encoding="latin-1", keep_default_na=False)

    df.columns = [c.upper() for c in df.columns]
    rows = df[df["FSCSKEY"] == SEATTLE]
    assert len(rows) == 1, f"FY{year}: expected one row for {SEATTLE}, found {len(rows)}"
    row = rows.iloc[0]

    out = {"fiscal_year": year, **{c: row.get(c) for c in ID_COLS}}
    for c in VALUE_COLS:
        value = pd.to_numeric(row.get(c), errors="coerce")
        out[c] = value if pd.notna(value) and value >= 0 else None
    for c in FLAG_COLS:
        out[c] = row.get(c)  # None when the column does not exist that year

    return out


def main() -> None:
    PLS_DIR.mkdir(parents=True, exist_ok=True)
    download(DOCUMENTATION, PLS_DIR / Path(DOCUMENTATION).name)

    rows = [seattle_row(year, download(path, PLS_DIR / f"pls_fy{year}_csv.zip")) for year, path in FILES.items()]
    df = pd.DataFrame(rows)

    # Seattle's fiscal year is the calendar year, so survey years line up with checkout years.
    years = df["fiscal_year"].astype(str)
    starts_in_january = df["STARTDAT"] == "01/01/" + years
    ends_in_december = df["ENDDATE"] == "12/31/" + years
    assert (starts_in_january & ends_in_december).all(), "a fiscal year is not the calendar year"

    parts = df["PRMATEXP"] + df["ELMATEXP"] + df["OTHMATEX"]
    assert (parts == df["TOTEXPCO"]).all(), "collection spending is not print + electronic + other"

    complete = [c for c in VALUE_COLS if df[c].notna().all()]
    df[complete] = df[complete].astype("int64")

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUTPUT, index=False)
    print(f"{len(df)} fiscal years saved to {OUTPUT}")


if __name__ == "__main__":
    main()
