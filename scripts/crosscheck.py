"""Recompute every brief straight from the CSV and compare it with the running API.

Usage: python scripts/crosscheck.py http://localhost:3001 data/mini_morning_brief_sample_data.csv

This is a second, independent implementation of the brief rules (plain Decimal arithmetic on the
raw file, no database). It expects every stock to be on the watchlist and exits 1 on a difference.
"""

import csv
import json
import sys
from collections import defaultdict
from decimal import Decimal
from urllib.request import urlopen

LEVEL_OF = {"large_move": 0, "notable_move": 1, "volume_spike": 1, "new_high": 2, "new_low": 2}
TOLERANCE = Decimal("0.005")  # the API rounds percentages and ratios to two decimals


def load_history(path):
    """Valid rows per symbol, oldest first: {symbol: [(date, close, volume), ...]}."""
    first_valid = {}
    with open(path, newline="", encoding="utf-8-sig") as file:
        for row in csv.DictReader(file):
            try:
                year, month, day = (int(part) for part in row["date"].split("-"))
                open_, high, low, close = (Decimal(row[k]) for k in ("open", "high", "low", "close"))
                volume = int(row["volume"])
                valid = 1 <= month <= 12 and volume > 0 and min(open_, high, low, close) > 0
                valid = valid and high >= max(open_, close, low) and low <= min(open_, close)
            except (ValueError, ArithmeticError):
                valid = False
            if valid:
                first_valid.setdefault((row["symbol"], row["date"]), (close, volume))
    history = defaultdict(list)
    for (symbol, date), (close, volume) in sorted(first_valid.items()):
        history[symbol].append((date, close, volume))
    return history


def expected_cards(history, brief_date):
    """(symbol, status, flags, facts) for every stock, in brief order."""
    cards = []
    for symbol, rows in history.items():
        up_to_date = [row for row in rows if row[0] <= brief_date]
        if len(up_to_date) < 21:
            cards.append((3, Decimal(-1), symbol, "not_enough_history", [], None))
            continue
        if up_to_date[-1][0] != brief_date:
            cards.append((3, Decimal(-1), symbol, "no_trade", [], None))
            continue
        previous, (_, close, volume) = up_to_date[-21:-1], up_to_date[-1]
        change = (close - previous[-1][1]) / previous[-1][1] * 100
        ratio = Decimal(volume) / (Decimal(sum(row[2] for row in previous)) / 20)
        high = max(row[1] for row in previous)
        low = min(row[1] for row in previous)
        flags = []
        if abs(change) >= 5:
            flags.append("large_move")
        elif abs(change) >= 2:
            flags.append("notable_move")
        if ratio >= 2:
            flags.append("volume_spike")
        if close > high:
            flags.append("new_high")
        if close < low:
            flags.append("new_low")
        level = min([LEVEL_OF[flag] for flag in flags], default=3)
        cards.append((level, abs(change), symbol, "ok", flags, (close, change, ratio, high, low)))
    cards.sort(key=lambda card: (card[0], -card[1], card[2]))
    return [card[2:] for card in cards]


def matches(expected, actual):
    symbol, status, flags, facts = expected
    if (symbol, status, flags) != (
        actual["symbol"], actual["status"], [flag["code"] for flag in actual["flags"]],
    ):
        return False
    if facts is None:
        return actual["facts"] is None
    close, change, ratio, high, low = facts
    got = {name: Decimal(str(value)) for name, value in actual["facts"].items()}
    return (
        got["close"] == close and got["high20"] == high and got["low20"] == low
        and abs(got["dayChangePct"] - change) <= TOLERANCE
        and abs(got["volumeRatio"] - ratio) <= TOLERANCE
    )


def main(api_url, csv_path):
    history = load_history(csv_path)
    dates = sorted({date for rows in history.values() for date, _, _ in rows})
    differences = 0
    for brief_date in dates:
        with urlopen(f"{api_url}/brief?date={brief_date}") as response:
            actual = json.load(response)["cards"]
        expected = expected_cards(history, brief_date)
        if len(actual) != len(expected):
            sys.exit(f"{brief_date}: {len(actual)} cards from the API, expected {len(expected)}. "
                     "Put every stock on the watchlist first.")
        for want, got in zip(expected, actual):
            if not matches(want, got):
                differences += 1
                print(f"{brief_date}: expected {want}, got {got}")
    print(f"{len(dates)} dates checked, {differences} differences")
    return 1 if differences else 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
