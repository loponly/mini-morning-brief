import { Module } from '@nestjs/common';
import { BriefController } from './brief/brief.controller.js';
import { BriefService } from './brief/brief.service.js';
import { DatabaseService } from './database/database.service.js';
import { InstrumentsController } from './instruments/instruments.controller.js';
import { WatchlistController } from './watchlist/watchlist.controller.js';
import { WatchlistService } from './watchlist/watchlist.service.js';

@Module({
  controllers: [InstrumentsController, WatchlistController, BriefController],
  providers: [DatabaseService, WatchlistService, BriefService],
})
export class AppModule {}
