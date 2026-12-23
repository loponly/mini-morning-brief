import { describe, expect, it } from 'vitest';
import {
  type BriefCard,
  buildBrief,
  type DailyPrice,
  type StockHistory,
} from './brief-engine.js';

const BRIEF_DATE = '2026-12-17';
const ALPHA = { symbol: 'ALPHAENG', name: 'Alpha Engineering Ltd', sector: 'Capital Goods' };

/** 20 earlier closes: previous close 100, 20-day high 110, 20-day low 90. */
const PREVIOUS_20 = [...Array(17).fill(100), 110, 90, 100];
const USUAL_VOLUME = 1000;

/** Daily rows on consecutive dates ending on lastDate, from closes in rupees. */
function pricesEndingOn(lastDate: string, closes: number[], volumes?: number[]): DailyPrice[] {
  const lastDay = Date.parse(`${lastDate}T00:00:00Z`);
  return closes.map((close, index) => ({
    date: new Date(lastDay - (closes.length - 1 - index) * 86_400_000).toISOString().slice(0, 10),
    closePaise: Math.round(close * 100),
    volume: volumes?.[index] ?? USUAL_VOLUME,
  }));
}

function stock(symbol: string, closes: number[], volumes?: number[]): StockHistory {
  return {
    instrument: { ...ALPHA, symbol },
    prices: pricesEndingOn(BRIEF_DATE, closes, volumes),
  };
}

/** The card for a stock whose brief-date close and volume follow the given earlier closes. */
function cardFor(todayClose: number, todayVolume = USUAL_VOLUME, previous = PREVIOUS_20): BriefCard {
  const volumes = [...previous.map(() => USUAL_VOLUME), todayVolume];
  return buildBrief([stock('ALPHAENG', [...previous, todayClose], volumes)], BRIEF_DATE)[0];
}

function flagCodes(card: BriefCard): string[] {
  return card.flags.map((flag) => flag.code);
}

describe('facts', () => {
  it('calculates close, day change, volume ratio and the 20-day high and low', () => {
    expect(cardFor(103, 2600).facts).toEqual({
      close: 103,
      dayChangePct: 3,
      volumeRatio: 2.6,
      high20: 110,
      low20: 90,
    });
  });

  it('gives a negative day change when the close fell', () => {
    expect(cardFor(96).facts?.dayChangePct).toBe(-4);
  });

  it('averages the volume of the previous 20 days', () => {
    const volumes = [...Array(10).fill(500), ...Array(10).fill(1500), 1500];
    const [card] = buildBrief([stock('ALPHAENG', [...PREVIOUS_20, 100], volumes)], BRIEF_DATE);
    expect(card.facts?.volumeRatio).toBe(1.5);
  });

  it('leaves the brief date out of the 20-day high and low', () => {
    expect(cardFor(120).facts).toMatchObject({ high20: 110, low20: 90 });
  });

  it('ignores days older than the previous 20', () => {
    const card = cardFor(103, USUAL_VOLUME, [500, 5, ...PREVIOUS_20]);
    expect(card.facts).toMatchObject({ high20: 110, low20: 90 });
  });

  it('ignores days after the brief date', () => {
    const prices = pricesEndingOn('2026-12-19', [...PREVIOUS_20, 103, 150, 160]);
    const [card] = buildBrief([{ instrument: ALPHA, prices }], BRIEF_DATE);
    expect(card.facts).toMatchObject({ close: 103, dayChangePct: 3 });
  });
});

describe('flag rules', () => {
  it('flags a large move at exactly 5% up', () => {
    expect(flagCodes(cardFor(105))).toEqual(['large_move']);
  });

  it('flags a large move at exactly 5% down', () => {
    expect(flagCodes(cardFor(95))).toEqual(['large_move']);
  });

  it('flags a notable move just below 5%', () => {
    expect(flagCodes(cardFor(104.99))).toEqual(['notable_move']);
  });

  it('flags a notable move at exactly 2% up', () => {
    expect(flagCodes(cardFor(102))).toEqual(['notable_move']);
  });

  it('flags a notable move at exactly 2% down', () => {
    expect(flagCodes(cardFor(98))).toEqual(['notable_move']);
  });

  it('raises no move flag just below 2%', () => {
    expect(flagCodes(cardFor(101.99))).toEqual([]);
  });

  it('flags a volume spike at exactly 2.0 times the average', () => {
    expect(flagCodes(cardFor(100, 2000))).toEqual(['volume_spike']);
  });

  it('raises no volume flag just below 2.0 times the average', () => {
    expect(flagCodes(cardFor(100, 1999))).toEqual([]);
  });

  it('flags a new 20-day high only when the close is above the high', () => {
    const previous = [...Array(17).fill(100), 110, 90, 109.5];
    expect(flagCodes(cardFor(110.01, USUAL_VOLUME, previous))).toEqual(['new_high']);
    expect(flagCodes(cardFor(110, USUAL_VOLUME, previous))).toEqual([]);
  });

  it('flags a new 20-day low only when the close is below the low', () => {
    const previous = [...Array(17).fill(100), 110, 90, 90.5];
    expect(flagCodes(cardFor(89.99, USUAL_VOLUME, previous))).toEqual(['new_low']);
    expect(flagCodes(cardFor(90, USUAL_VOLUME, previous))).toEqual([]);
  });

  it('can raise several flags on one stock', () => {
    expect(flagCodes(cardFor(120, 3000))).toEqual(['large_move', 'volume_spike', 'new_high']);
  });

  it('gives each flag its level', () => {
    const levels = cardFor(120, 3000).flags.map((flag) => flag.level);
    expect(levels).toEqual(['critical', 'caution', 'info']);
  });
});

describe('not enough history', () => {
  it('shows "Not enough history" and no flags with 20 trading days', () => {
    const [card] = buildBrief([stock('ALPHAENG', [...Array(19).fill(100), 120])], BRIEF_DATE);
    expect(card).toMatchObject({
      status: 'not_enough_history',
      facts: null,
      flags: [],
      sentence: 'Not enough history: 20 of the 21 trading days needed.',
    });
  });

  it('builds the brief with exactly 21 trading days', () => {
    expect(cardFor(103).status).toBe('ok');
  });

  it('does not count days after the brief date towards the 21', () => {
    const prices = pricesEndingOn('2026-12-27', Array(30).fill(100));
    const [card] = buildBrief([{ instrument: ALPHA, prices }], BRIEF_DATE);
    expect(card.status).toBe('not_enough_history');
  });

  it('handles a stock with no rows at all', () => {
    const [card] = buildBrief([{ instrument: ALPHA, prices: [] }], BRIEF_DATE);
    expect(card.sentence).toBe('Not enough history: 0 of the 21 trading days needed.');
  });
});

describe('a stock that did not trade on the brief date', () => {
  it('gets a card with no facts and no flags', () => {
    const prices = pricesEndingOn('2026-12-16', Array(25).fill(100));
    const [card] = buildBrief([{ instrument: ALPHA, prices }], BRIEF_DATE);
    expect(card).toMatchObject({
      status: 'no_trade',
      facts: null,
      flags: [],
      sentence: 'ALPHAENG did not trade on this date.',
    });
  });
});

describe('ordering', () => {
  const quiet = [...Array(17).fill(100), 110, 90];

  it('puts the highest flag level first, then the biggest day change', () => {
    const stocks = [
      stock('NOHISTORY', [100, 120]),
      stock('NOFLAGSMALL', [...PREVIOUS_20, 100.5]),
      stock('INFO', [...quiet, 109.5, 110.01]),
      stock('CAUTIONSMALL', [...PREVIOUS_20, 103]),
      stock('NOFLAGBIG', [...PREVIOUS_20, 99]),
      stock('CRITICAL', [...PREVIOUS_20, 105]),
      stock('CAUTIONBIG', [...PREVIOUS_20, 96]),
    ];
    expect(buildBrief(stocks, BRIEF_DATE).map((card) => card.symbol)).toEqual([
      'CRITICAL',
      'CAUTIONBIG',
      'CAUTIONSMALL',
      'INFO',
      'NOFLAGBIG',
      'NOFLAGSMALL',
      'NOHISTORY',
    ]);
  });

  it('ranks a stock by its highest flag, not its first', () => {
    const stocks = [
      stock('SPIKEONLY', [...PREVIOUS_20, 100], [...Array(20).fill(USUAL_VOLUME), 5000]),
      stock('HIGHANDLARGE', [...PREVIOUS_20, 120]),
    ];
    expect(buildBrief(stocks, BRIEF_DATE).map((card) => card.symbol)).toEqual([
      'HIGHANDLARGE',
      'SPIKEONLY',
    ]);
  });
});

describe('sentence', () => {
  it('is built from the facts, with Indian digit grouping', () => {
    const previous = [...Array(17).fill(1300), 1400, 1300, 1368.9];
    expect(cardFor(1412.71, 2600, previous).sentence).toBe(
      'ALPHAENG closed at ₹1,412.71, up 3.20%, on 2.6 times its 20-day average volume.',
    );
  });

  it('says "down" for a fall', () => {
    expect(cardFor(96).sentence).toBe(
      'ALPHAENG closed at ₹96.00, down 4.00%, on 1.0 times its 20-day average volume.',
    );
  });

  it('says "unchanged" when the move is too small to show at two decimals', () => {
    const previous = [...Array(17).fill(1800), 1900, 1800, 1827.47];
    expect(cardFor(1827.5, USUAL_VOLUME, previous).sentence).toBe(
      'ALPHAENG closed at ₹1,827.50, unchanged, on 1.0 times its 20-day average volume.',
    );
  });

  it('says "unchanged" when the close did not move', () => {
    expect(cardFor(100).sentence).toBe(
      'ALPHAENG closed at ₹100.00, unchanged, on 1.0 times its 20-day average volume.',
    );
  });
});
