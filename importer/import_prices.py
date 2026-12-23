"""Load the daily price CSV into PostgreSQL.

Usage: DATABASE_URL=postgres://... python import_prices.py path/to/prices.csv

Bad rows are skipped and logged, never repaired. Running the import again changes nothing:
the table has one row per stock per day and the insert is an upsert on that key.
"""

import csv
import logging
import os
import re
import sys
from collections.abc import Iterable
from dataclasses import astuple, dataclass
from datetime import date
from decimal import Decimal, InvalidOperation

import psycopg

log = logging.getLogger("import_prices")

COLUMNS = ("date", "symbol", "name", "sector", "open", "high", "low", "close", "volume")
SYMBOL_PATTERN = re.compile(r"[A-Z0-9]{1,20}")

UPSERT_INSTRUMENT = """
    INSERT INTO instruments (symbol, name, sector) VALUES (%s, %s, %s)
    ON CONFLICT (symbol) DO UPDATE SET name = EXCLUDED.name, sector = EXCLUDED.sector
"""
UPSERT_PRICE = """
    INSERT INTO daily_prices (symbol, trade_date, open, high, low, close, volume)
    VALUES (%s, %s, %s, %s, %s, %s, %s)
    ON CONFLICT (symbol, trade_date) DO UPDATE SET
        open = EXCLUDED.open, high = EXCLUDED.high, low = EXCLUDED.low,
        close = EXCLUDED.close, volume = EXCLUDED.volume
"""


class InvalidRow(ValueError):
    """A CSV row that breaks a validation rule; the message says which one."""


@dataclass(frozen=True)
class PriceRow:
    symbol: str
    trade_date: date
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: int
    name: str
    sector: str


def parse_row(record: dict[str, str | None]) -> PriceRow:
    """Turn one CSV record into a PriceRow, or raise InvalidRow."""
    text = {column: (record.get(column) or "").strip() for column in COLUMNS}
    for column in ("name", "sector"):
        if not text[column]:
            raise InvalidRow(f"{column} is missing")
    if not SYMBOL_PATTERN.fullmatch(text["symbol"]):
        raise InvalidRow(f"invalid symbol {text['symbol']!r}")

    open_, high, low, close = (
        parse_price(column, text[column]) for column in ("open", "high", "low", "close")
    )
    if high < max(open_, close, low) or low > min(open_, close):
        raise InvalidRow(f"high {high} and low {low} do not contain open {open_} and close {close}")

    return PriceRow(
        symbol=text["symbol"],
        trade_date=parse_date(text["date"]),
        open=open_,
        high=high,
        low=low,
        close=close,
        volume=parse_volume(text["volume"]),
        name=text["name"],
        sector=text["sector"],
    )


def parse_date(text: str) -> date:
    try:
        parsed = date.fromisoformat(text)
    except ValueError:
        raise InvalidRow(f"invalid date {text!r}") from None
    # fromisoformat also accepts forms such as 20261217; the file format is YYYY-MM-DD only.
    if parsed.isoformat() != text:
        raise InvalidRow(f"invalid date {text!r}")
    return parsed


def parse_price(column: str, text: str) -> Decimal:
    try:
        price = Decimal(text)
    except InvalidOperation:
        raise InvalidRow(f"{column} is not a number: {text!r}") from None
    if not price.is_finite() or price <= 0:
        raise InvalidRow(f"{column} must be positive, got {text}")
    return price


def parse_volume(text: str) -> int:
    if not text.isdecimal() or int(text) == 0:
        raise InvalidRow(f"volume must be a positive whole number, got {text!r}")
    return int(text)


def read_prices(lines: Iterable[str]) -> tuple[list[PriceRow], list[str]]:
    """Return the valid rows, one per stock per day, and a message for every row skipped."""
    reader = csv.DictReader(lines)
    missing = set(COLUMNS) - set(reader.fieldnames or [])
    if missing:
        raise SystemExit(f"CSV is missing columns: {', '.join(sorted(missing))}")

    kept: dict[tuple[str, date], tuple[int, PriceRow]] = {}
    skipped: list[str] = []
    for record in reader:
        try:
            row = parse_row(record)
        except InvalidRow as error:
            skipped.append(f"line {reader.line_num}: {error}")
            continue
        first_line, first_row = kept.setdefault((row.symbol, row.trade_date), (reader.line_num, row))
        if first_line != reader.line_num:
            values = "the same" if row == first_row else "different"
            skipped.append(
                f"line {reader.line_num}: {row.symbol} {row.trade_date} repeats line {first_line} "
                f"with {values} values; kept line {first_line}"
            )
    return [row for _, row in kept.values()], skipped


def save_prices(database_url: str, rows: list[PriceRow]) -> int:
    """Upsert the rows in one transaction and return how many were new to the database."""
    instruments = {row.symbol: (row.symbol, row.name, row.sector) for row in rows}
    prices = [astuple(row)[:7] for row in rows]
    with psycopg.connect(database_url) as connection, connection.cursor() as cursor:
        before = count_prices(cursor)
        cursor.executemany(UPSERT_INSTRUMENT, list(instruments.values()))
        cursor.executemany(UPSERT_PRICE, prices)
        return count_prices(cursor) - before


def count_prices(cursor: psycopg.Cursor) -> int:
    return cursor.execute("SELECT count(*) FROM daily_prices").fetchone()[0]


def main(arguments: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    database_url = os.environ.get("DATABASE_URL")
    if len(arguments) != 1 or not database_url:
        print(__doc__, file=sys.stderr)
        return 2

    with open(arguments[0], newline="", encoding="utf-8-sig") as file:
        rows, skipped = read_prices(file)
    for message in skipped:
        log.warning("skipped %s", message)

    new_rows = save_prices(database_url, rows)
    log.info(
        "%d valid rows, %d skipped; %d new in the database, %d already there",
        len(rows), len(skipped), new_rows, len(rows) - new_rows,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
