import type { Instrument } from '../instruments/instrument.js';

/** How many earlier trading days the volume average and the high/low look back over. */
export const LOOKBACK_DAYS = 20;

const LARGE_MOVE_PCT = 5;
const NOTABLE_MOVE_PCT = 2;
const VOLUME_SPIKE_RATIO = 2;

export type FlagLevel = 'critical' | 'caution' | 'info';

export interface Flag {
  code: 'large_move' | 'notable_move' | 'volume_spike' | 'new_high' | 'new_low';
  label: string;
  level: FlagLevel;
}

const LARGE_MOVE: Flag = { code: 'large_move', label: 'Large move', level: 'critical' };
const NOTABLE_MOVE: Flag = { code: 'notable_move', label: 'Notable move', level: 'caution' };
const VOLUME_SPIKE: Flag = { code: 'volume_spike', label: 'Volume spike', level: 'caution' };
const NEW_HIGH: Flag = { code: 'new_high', label: 'New 20-day high', level: 'info' };
const NEW_LOW: Flag = { code: 'new_low', label: 'New 20-day low', level: 'info' };

/** One trading day of one stock. The close is in paise (₹ × 100) so comparisons use whole numbers. */
export interface DailyPrice {
  date: string;
  closePaise: number;
  volume: number;
}

export interface Facts {
  close: number;
  dayChangePct: number;
  volumeRatio: number;
  high20: number;
  low20: number;
}

export interface BriefCard extends Instrument {
  status: 'ok' | 'not_enough_history' | 'no_trade';
  facts: Facts | null;
  flags: Flag[];
  sentence: string;
}

export interface StockHistory {
  instrument: Instrument;
  /** Rows for this stock, oldest first. */
  prices: DailyPrice[];
}

interface RankedCard {
  card: BriefCard;
  /** Unrounded size of the day change, or -1 when the card has no facts. */
  moveSize: number;
}

const LEVEL_RANK: Record<FlagLevel, number> = { critical: 0, caution: 1, info: 2 };
const NO_FLAG_RANK = 3;

const rupees = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function buildBrief(stocks: StockHistory[], briefDate: string): BriefCard[] {
  return stocks
    .map((stock) => buildCard(stock, briefDate))
    .sort(compareCards)
    .map((ranked) => ranked.card);
}

function buildCard({ instrument, prices }: StockHistory, briefDate: string): RankedCard {
  const upToBriefDate = prices.filter((price) => price.date <= briefDate);
  if (upToBriefDate.length < LOOKBACK_DAYS + 1) {
    return withoutFacts(
      instrument,
      'not_enough_history',
      `Not enough history: ${upToBriefDate.length} of the ${LOOKBACK_DAYS + 1} trading days needed.`,
    );
  }

  const today = upToBriefDate[upToBriefDate.length - 1];
  if (today.date !== briefDate) {
    return withoutFacts(instrument, 'no_trade', `${instrument.symbol} did not trade on this date.`);
  }

  const previous = upToBriefDate.slice(-(LOOKBACK_DAYS + 1), -1);
  const previousClose = previous[previous.length - 1].closePaise;
  const totalVolume = previous.reduce((sum, price) => sum + price.volume, 0);
  const high = Math.max(...previous.map((price) => price.closePaise));
  const low = Math.min(...previous.map((price) => price.closePaise));

  const change = today.closePaise - previousClose;
  const dayChangePct = (change / previousClose) * 100;
  const volumeRatio = today.volume / (totalVolume / LOOKBACK_DAYS);

  // The rules are checked on whole numbers (paise and share counts), not on the rounded
  // percentages shown to the user, so a move of exactly 5% cannot fall short through float error.
  const flags: Flag[] = [];
  if (Math.abs(change) * 100 >= LARGE_MOVE_PCT * previousClose) {
    flags.push(LARGE_MOVE);
  } else if (Math.abs(change) * 100 >= NOTABLE_MOVE_PCT * previousClose) {
    flags.push(NOTABLE_MOVE);
  }
  if (today.volume * LOOKBACK_DAYS >= VOLUME_SPIKE_RATIO * totalVolume) {
    flags.push(VOLUME_SPIKE);
  }
  if (today.closePaise > high) {
    flags.push(NEW_HIGH);
  }
  if (today.closePaise < low) {
    flags.push(NEW_LOW);
  }

  const card: BriefCard = {
    ...instrument,
    status: 'ok',
    facts: {
      close: today.closePaise / 100,
      dayChangePct: roundTo2(dayChangePct),
      volumeRatio: roundTo2(volumeRatio),
      high20: high / 100,
      low20: low / 100,
    },
    flags,
    sentence: buildSentence(instrument.symbol, today.closePaise, dayChangePct, volumeRatio),
  };
  return { card, moveSize: Math.abs(dayChangePct) };
}

function withoutFacts(
  instrument: Instrument,
  status: BriefCard['status'],
  sentence: string,
): RankedCard {
  return { card: { ...instrument, status, facts: null, flags: [], sentence }, moveSize: -1 };
}

function buildSentence(
  symbol: string,
  closePaise: number,
  dayChangePct: number,
  volumeRatio: number,
): string {
  // The direction follows the rounded figure, so a move too small to show reads as unchanged
  // instead of "up 0.00%".
  const rounded = roundTo2(dayChangePct);
  const size = `${Math.abs(rounded).toFixed(2)}%`;
  const change = rounded > 0 ? `up ${size}` : rounded < 0 ? `down ${size}` : 'unchanged';
  return (
    `${symbol} closed at ₹${rupees.format(closePaise / 100)}, ${change}, ` +
    `on ${volumeRatio.toFixed(1)} times its 20-day average volume.`
  );
}

/** Highest flag level first, then the biggest day change, then symbol so the order is stable. */
function compareCards(a: RankedCard, b: RankedCard): number {
  return (
    levelRank(a.card) - levelRank(b.card) ||
    b.moveSize - a.moveSize ||
    a.card.symbol.localeCompare(b.card.symbol)
  );
}

function levelRank(card: BriefCard): number {
  return Math.min(NO_FLAG_RANK, ...card.flags.map((flag) => LEVEL_RANK[flag.level]));
}

function roundTo2(value: number): number {
  return Number(value.toFixed(2));
}
