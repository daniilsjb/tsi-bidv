# Print and Digital Borrowing at The Seattle Public Library

This repository contains the data pipeline and analysis of book borrowing at The Seattle Public Library across print books, e-books, and e-audiobooks. The work was done for the Business Intelligence and Data Visualization course of the master's program in Data Analytics and Artificial Intelligence at Transport and Telecommunication Institute.

## Questions

The library levy that Seattle voters approved in August 2026 funds the library's collections from 2027 to 2033. The analysis takes the view of the library's collections management, which has to decide how to split that budget across print books, e-books, and e-audiobooks, and which rules for digital access should come with the split. It asks four questions:

1. How has demand shifted across print books, e-books, and e-audiobooks?
2. What does each format cost per checkout, compared with its price per copy?
3. How concentrated is digital demand?
4. What would current trends cost by 2033, compared with the levy?

## Data

The main source is the City of Seattle's [Checkouts by Title](https://data.seattle.gov/Community/Checkouts-by-Title/tmmm-ytt6) (public domain): monthly checkouts per title at The Seattle Public Library since 2005, totaling about 52 million rows. The scripts query its API and aggregate the records on the server where possible to avoid downloading the entire dataset.

The following are other sources of data used in this analysis:

| Source                                                                                   | What it gives                                     |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------- |
| [Checkouts By Title (Physical Items)][physical-log] (City of Seattle)                    | One row per physical checkout, excluding renewals |
| [Public Libraries Survey][pls] (Institute of Museum and Library Services), FY2016-FY2024 | Yearly print and electronic materials spending    |
| The Seattle Public Library's reports, fact sheets, and blog posts                        | Published totals, spending, prices, and dates     |

Figures from the library's publications are entered by hand in `data/external/`, each with its source and a verbatim quote.

[physical-log]: <https://data.seattle.gov/Community/Checkouts-By-Title-Physical-Items-/5src-czff>
[pls]: <https://www.imls.gov/research-evaluation/surveys/public-libraries-survey-pls>

## Setup

Requires Python 3.14.

```sh
python3.14 -m venv .venv
.venv/bin/pip install -e . --group dev --group notebooks
```

On Windows, use `py -3.14 -m venv .venv` and `.venv\Scripts\...` instead of `.venv/bin/...`.

## Steps

Run the scripts in `scripts/` in order with `.venv/bin/python`.

| Script                                  | What it does                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `01_aggregate_by_year_materialtype.py`  | Total checkouts by year and material type since 2016                                             |
| `02_download_title_rows.py --months 10` | Every October title row for print books, e-books, and e-audiobooks, 2016-2025                    |
| `03_aggregate_by_month.py`              | Total checkouts by month, vendor, usage class, and material type since 2016                      |
| `04_physical_log_counts.py`             | Physical checkouts per year from the physical checkout log                                       |
| `05_federal_survey.py`                  | Seattle's rows from the Public Libraries Survey                                                  |
| `06_clean_book_checkouts.py`            | Cleaned monthly checkouts of print books, e-books, and e-audiobooks, January 2016 to August 2026 |
| `07_q1_demand.py`                       | Question 1: yearly checkouts, 12-month totals, and growth by format                              |
| `08_q2_cost.py`                         | Question 2: cost per checkout and price per copy, digital against print                          |
| `09_q3_concentration.py`                | Question 3: how much of each format's borrowing goes to its most borrowed titles                 |
| `10_q4_scenarios.py`                    | Question 4: spending to 2033 under three scenarios, against the levy                             |
| `11_build_dashboard.py`                 | The dashboard, `dashboard/index.html`                                                            |
| `12_build_story_data.py`                | The story's data, CSV files, and fonts                                                           |

Setting the optional `SOCRATA_APP_TOKEN` environment variable raises the API's rate limits.

## Dashboard

Open `dashboard/index.html` in a browser. It works from disk, without an internet connection.

## Story

Open `story/index.html` in a browser. It works from disk, without an internet connection.

## Notebooks

The notebooks in `notebooks/` are paired with percent-format scripts by [Jupytext](https://jupytext.readthedocs.io/), so either file can be edited.

| Notebook                 | What it covers                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `01_initial_exploration` | A first look at the downloads: material types, missing values, and text fields               |
| `02_data_quality`        | Checks against published figures: spellings, October, renewals, spending, and unusual months |
| `03_demand`              | Question 1: how demand shifted across formats, and how to chart it                           |
| `04_cost`                | Question 2: cost per checkout and price per copy, and how to chart them                      |
| `05_concentration`       | Question 3: how concentrated demand is, and how to chart it                                  |
| `06_scenarios`           | Question 4: spending to 2033 against the levy, and how to chart it                           |
| `07_story_exploration`   | Candidate beats for the story, each checked against the data                                 |
| `08_peer_libraries`      | Seattle against other large US library systems in the federal survey                         |
