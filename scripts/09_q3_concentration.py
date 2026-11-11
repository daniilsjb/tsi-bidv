"""Step 9, question 3: how concentrated is demand on a few titles, by format?

Uses the October title rows of step 2, one complete month per year from 2016 to 2025. For each October and format,
titles are ranked by checkouts, and these measures are computed:
- top1_share, top10_share: the share of checkouts that goes to the top 1% and top 10% of titles
- titles_for_half: how many titles account for half of all checkouts
- one_checkout_share: the share of titles borrowed only once that month
- gini: 0 when every title is borrowed equally, close to 1 when a few titles take nearly everything
A title is one catalog record, not a work: one book can have several records.

Writes to data/processed/:
- q3_concentration.csv: year, format, titles, checkouts, top1_share, top10_share, titles_for_half,
  one_checkout_share, share_of_titles_for_half, gini
- q3_curves.csv: year, format, share_of_titles, share_of_checkouts (every October, in steps of 0.5% of titles)
"""

import duckdb
import numpy as np
import pandas as pd

from spl.config import PROCESSED_DIR, RAW_DIR
from spl.data import FORMATS, MATERIALS, monthly

MEASURES = """
    WITH ranked AS (
        SELECT year, format, checkouts,
               row_number() OVER w AS rank,
               count(*) OVER (PARTITION BY year, format) AS n,
               sum(checkouts) OVER (PARTITION BY year, format) AS total,
               sum(checkouts) OVER (w ROWS UNBOUNDED PRECEDING) AS running
        FROM titles
        WINDOW w AS (PARTITION BY year, format ORDER BY checkouts DESC, row_id)
    )
    SELECT year, format, max(n) AS titles, max(total) AS checkouts,
           sum(checkouts) FILTER (WHERE rank <= n * 0.01) / max(total) AS top1_share,
           sum(checkouts) FILTER (WHERE rank <= n * 0.10) / max(total) AS top10_share,
           min(rank) FILTER (WHERE running >= total * 0.5) AS titles_for_half,
           count(*) FILTER (WHERE checkouts = 1) / max(n) AS one_checkout_share
    FROM ranked
    GROUP BY year, format
"""


def load_titles() -> pd.DataFrame:
    files = [str(path) for path in sorted(RAW_DIR.glob("checkouts_*_m10.parquet"))]
    query = f"""
        SELECT checkoutyear AS year, upper(materialtype) AS material, row_id, checkouts
        FROM read_parquet({files})
        WHERE upper(materialtype) IN ('BOOK', 'EBOOK', 'AUDIOBOOK')
    """
    titles = duckdb.sql(query).df()
    titles["format"] = titles["material"].map(MATERIALS)

    return titles


def gini(checkouts: pd.Series) -> float:
    x = np.sort(checkouts.to_numpy().astype(float))
    n = len(x)

    return 2 * np.sum(np.arange(1, n + 1) * x) / (n * x.sum()) - (n + 1) / n


def curve(checkouts: pd.Series, points: int = 201) -> pd.DataFrame:
    """The cumulative share of checkouts against the share of titles, most borrowed first.

    The top x of n titles are the first floor(x * n), as in top1_share and top10_share.
    """
    values = np.sort(checkouts.to_numpy())[::-1]
    running = np.concatenate([[0], np.cumsum(values) / values.sum()])
    x = np.linspace(0, 1, points)
    top = np.floor(x * len(values) + 1e-9).astype(int)  # the small margin keeps 0.1 * 1000 at 100, not 99

    return pd.DataFrame({"share_of_titles": x, "share_of_checkouts": running[top]})


def main() -> None:
    titles = load_titles()
    assert titles["row_id"].is_unique, "duplicate rows across the October files"

    summary = duckdb.sql(MEASURES).df()
    summary["share_of_titles_for_half"] = summary["titles_for_half"] / summary["titles"]
    ginis = titles.groupby(["year", "format"])["checkouts"].apply(gini).rename("gini").reset_index()
    summary = summary.merge(ginis)
    summary["format"] = pd.Categorical(summary["format"], FORMATS, ordered=True)
    summary = summary.sort_values(["year", "format"]).reset_index(drop=True)

    by_october = titles.groupby(["year", "format"])["checkouts"]
    curves = pd.concat([curve(group).assign(year=year, format=f) for (year, f), group in by_october])
    curves = curves[["year", "format", "share_of_titles", "share_of_checkouts"]]

    m = monthly()
    october = m[m["month"] == 10].set_index(["year", "format"])["checkouts"]
    measured = summary.set_index(["year", "format"])
    assert len(measured) == 30, "an October is missing for a format"
    assert (measured["checkouts"] == october[measured.index]).all(), "October totals differ from the monthly series"

    # The top-10% share again, computed separately in pandas.
    eaudiobooks = titles[(titles["year"] == 2025) & (titles["format"] == "E-audiobook")]["checkouts"]
    ranked = np.sort(eaudiobooks.to_numpy())[::-1]
    top10 = ranked[: int(len(ranked) * 0.10)].sum() / ranked.sum()
    assert abs(top10 - measured.at[(2025, "E-audiobook"), "top10_share"]) < 1e-12, "the SQL ranking is off"
    at = curves.set_index(["year", "format", "share_of_titles"])["share_of_checkouts"]
    for share, column in ((0.01, "top1_share"), (0.10, "top10_share")):
        from_curves = at.xs(share, level="share_of_titles")[measured.index]
        assert np.allclose(from_curves, measured[column]), f"the curves disagree with {column}"

    summary.to_csv(PROCESSED_DIR / "q3_concentration.csv", index=False)
    curves.to_csv(PROCESSED_DIR / "q3_curves.csv", index=False)
    print(f"Question 3 saved to {PROCESSED_DIR}")


if __name__ == "__main__":
    main()
