import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { Instrument } from '../instruments/instrument.js';

@Injectable()
export class WatchlistService {
  constructor(private readonly db: DatabaseService) {}

  list(): Promise<Instrument[]> {
    return this.db.query<Instrument>(
      `SELECT i.symbol, i.name, i.sector
         FROM watchlist w JOIN instruments i USING (symbol)
        ORDER BY i.symbol`,
    );
  }

  async add(symbol: string): Promise<Instrument> {
    const [instrument] = await this.db.query<Instrument>(
      'SELECT symbol, name, sector FROM instruments WHERE symbol = $1',
      [symbol],
    );
    if (!instrument) {
      throw new NotFoundException(`Unknown symbol: ${symbol}`);
    }
    const inserted = await this.db.query(
      'INSERT INTO watchlist (symbol) VALUES ($1) ON CONFLICT DO NOTHING RETURNING symbol',
      [symbol],
    );
    if (inserted.length === 0) {
      throw new ConflictException(`${symbol} is already on the watchlist`);
    }
    return instrument;
  }

  async remove(symbol: string): Promise<void> {
    const deleted = await this.db.query('DELETE FROM watchlist WHERE symbol = $1 RETURNING symbol', [
      symbol,
    ]);
    if (deleted.length === 0) {
      throw new NotFoundException(`${symbol} is not on the watchlist`);
    }
  }
}
