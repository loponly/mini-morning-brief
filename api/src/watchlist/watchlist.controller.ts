import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { Instrument } from '../instruments/instrument.js';
import { AddToWatchlistDto } from './add-to-watchlist.dto.js';
import { WatchlistService } from './watchlist.service.js';

@Controller('watchlist')
export class WatchlistController {
  constructor(private readonly watchlist: WatchlistService) {}

  @Get()
  list(): Promise<Instrument[]> {
    return this.watchlist.list();
  }

  @Post()
  add(@Body() body: AddToWatchlistDto): Promise<Instrument> {
    return this.watchlist.add(body.symbol);
  }

  @Delete(':symbol')
  @HttpCode(204)
  remove(@Param('symbol') symbol: string): Promise<void> {
    return this.watchlist.remove(symbol.trim().toUpperCase());
  }
}
