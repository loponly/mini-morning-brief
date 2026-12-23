import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { Instrument } from '../instruments/instrument.js';
import { isIsoDate } from './brief-date.js';
import { type BriefCard, buildBrief, LOOKBACK_DAYS, type StockHistory } from './brief-engine.js';

export interface Brief {
  date: string;
  earliestDate: string;
  latestDate: string;
  cards: BriefCard[];
}

interface DateRange {
  earliest: string | null;
  latest: string | null;
}

/** The price columns are null for a watchlist stock that has no rows up to the date. */
interface PriceRow extends Instrument {
  trade_date: string | null;
  close: string | null;
  volume: string | null;
}

@Injectable()
export class BriefService {
  constructor(private readonly db: DatabaseService) {}

  async getBrief(requestedDate?: string): Promise<Brief> {
    if (requestedDate !== undefined && !isIsoDate(requestedDate)) {
      throw new BadRequestException('date must be a real date in the form YYYY-MM-DD');
    }
    const { earliest, latest } = await this.findDateRange();
    if (!earliest || !latest) {
      throw new NotFoundException('No price data has been imported yet');
    }
    const date = requestedDate ?? latest;
    if (!(await this.hasDataOn(date))) {
      throw new NotFoundException(
        `No price data for ${date}. Data covers trading days from ${earliest} to ${latest}.`,
      );
    }
    const stocks = await this.loadWatchlistHistory(date);
    return { date, earliestDate: earliest, latestDate: latest, cards: buildBrief(stocks, date) };
  }

  private async findDateRange(): Promise<DateRange> {
    const [range] = await this.db.query<DateRange>(
      'SELECT min(trade_date)::text AS earliest, max(trade_date)::text AS latest FROM daily_prices',
    );
    return range;
  }

  private async hasDataOn(date: string): Promise<boolean> {
    const rows = await this.db.query('SELECT 1 FROM daily_prices WHERE trade_date = $1 LIMIT 1', [
      date,
    ]);
    return rows.length > 0;
  }

  /** Each watchlist stock with its latest rows up to the date: the brief day plus the lookback. */
  private async loadWatchlistHistory(date: string): Promise<StockHistory[]> {
    const rows = await this.db.query<PriceRow>(
      `SELECT i.symbol, i.name, i.sector, p.trade_date::text, p.close::text, p.volume::text
         FROM watchlist w
         JOIN instruments i USING (symbol)
         LEFT JOIN LATERAL (
           SELECT trade_date, close, volume
             FROM daily_prices
            WHERE symbol = w.symbol AND trade_date <= $1
            ORDER BY trade_date DESC
            LIMIT $2
         ) p ON true
        ORDER BY i.symbol, p.trade_date`,
      [date, LOOKBACK_DAYS + 1],
    );

    const bySymbol = new Map<string, StockHistory>();
    for (const row of rows) {
      const { symbol, name, sector } = row;
      const stock = bySymbol.get(symbol) ?? { instrument: { symbol, name, sector }, prices: [] };
      if (row.trade_date !== null) {
        stock.prices.push({
          date: row.trade_date,
          closePaise: Math.round(Number(row.close) * 100),
          volume: Number(row.volume),
        });
      }
      bySymbol.set(symbol, stock);
    }
    return [...bySymbol.values()];
  }
}
