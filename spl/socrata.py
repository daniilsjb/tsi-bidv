"""A small SoQL client for the Seattle open data portal (data.seattle.gov)."""

import io
import os

import pandas as pd
import requests
from requests.adapters import HTTPAdapter, Retry

DATASET_ID = "tmmm-ytt6"  # Checkouts by Title: monthly checkouts per title
PHYSICAL_LOG_ID = "5src-czff"  # Checkouts By Title (Physical Items): one row per physical checkout

# An optional app token raises the API's rate limits.
APP_TOKEN = os.environ.get("SOCRATA_APP_TOKEN")

# Aggregates over the whole dataset can take minutes on the server.
TIMEOUT_S = 600


def _session() -> requests.Session:
    retry = Retry(total=5, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504])

    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=retry))

    if APP_TOKEN:
        session.headers["X-App-Token"] = APP_TOKEN

    return session


SESSION = _session()


def soql_csv(params: dict[str, str | int], dataset_id: str = DATASET_ID) -> pd.DataFrame:
    """Run one SoQL query and return the result with every column as a string.

    Reading strings keeps values such as "[2000]" in publicationyear exactly as published.
    """
    endpoint = f"https://data.seattle.gov/resource/{dataset_id}.csv"
    response = SESSION.get(endpoint, params=params, timeout=TIMEOUT_S)
    response.raise_for_status()

    return pd.read_csv(io.StringIO(response.text), dtype=str, keep_default_na=False, na_values=[""])
