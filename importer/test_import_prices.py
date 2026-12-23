import os
from pathlib import Path

import pytest

from import_prices import InvalidRow, parse_row, read_prices, save_prices

SAMPLE_FILE = Path(__file__).parent.parent / "data" / "mini_morning_brief_sample_data.csv"
HEADER = "date,symbol,name,sector,open,high,low,close,volume"
GOOD = "2026-12-17,ALPHAENG,Alpha Engineering Ltd,Capital Goods,1400.00,1420.00,1390.00,1412.71,466000"


def record(**changes: str) -> dict[str, str]:
    values = dict(zip(HEADER.split(","), GOOD.split(",")))
    return values | changes


def test_a_good_row_is_parsed():
    row = parse_row(record())
    assert (row.symbol, row.trade_date.isoformat(), str(row.close), row.volume) == (
        "ALPHAENG", "2026-12-17", "1412.71", 466000,
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"date": "2026-13-01"},
        {"date": "17/12/2026"},
        {"date": ""},
        {"symbol": ""},
        {"symbol": "alpha eng"},
        {"name": ""},
        {"sector": ""},
        {"volume": ""},
        {"volume": "0"},
        {"volume": "-5"},
        {"volume": "466000.5"},
        {"close": "-5"},
        {"close": "0"},
        {"close": "abc"},
        {"open": "NaN"},
        {"high": "1380.00"},
        {"low": "1415.00"},
    ],
)
def test_a_bad_row_is_rejected(changes):
    with pytest.raises(InvalidRow):
        parse_row(record(**changes))


def test_an_exact_duplicate_is_skipped():
    rows, skipped = read_prices([HEADER, GOOD, GOOD])
    assert (len(rows), len(skipped)) == (1, 1)


def test_the_first_valid_row_wins_when_two_rows_disagree():
    other = GOOD.replace("1412.71", "1400.00")
    rows, skipped = read_prices([HEADER, GOOD, other])
    assert ([str(row.close) for row in rows], len(skipped)) == (["1412.71"], 1)


def test_a_bad_row_does_not_block_the_valid_row_for_the_same_day():
    bad = GOOD.replace("466000", "")
    rows, skipped = read_prices([HEADER, bad, GOOD])
    assert ([row.volume for row in rows], len(skipped)) == ([466000], 1)


def test_skip_messages_name_the_line():
    _, skipped = read_prices([HEADER, GOOD, GOOD.replace("2026-12-17", "2026-13-01")])
    assert skipped == ["line 3: invalid date '2026-13-01'"]


def test_the_sample_file_has_441_valid_rows_and_4_skipped():
    with open(SAMPLE_FILE, newline="", encoding="utf-8-sig") as file:
        rows, skipped = read_prices(file)
    assert (len(rows), len(skipped)) == (441, 4)


@pytest.mark.skipif("DATABASE_URL" not in os.environ, reason="needs a migrated database")
def test_importing_twice_adds_no_rows():
    database_url = os.environ["DATABASE_URL"]
    with open(SAMPLE_FILE, newline="", encoding="utf-8-sig") as file:
        rows, _ = read_prices(file)
    save_prices(database_url, rows)
    assert save_prices(database_url, rows) == 0
