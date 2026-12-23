import { Controller, Get } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { Instrument } from './instrument.js';

@Controller('instruments')
export class InstrumentsController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  list(): Promise<Instrument[]> {
    return this.db.query<Instrument>('SELECT symbol, name, sector FROM instruments ORDER BY symbol');
  }
}
