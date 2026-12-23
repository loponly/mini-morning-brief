import { Controller, Get, Query } from '@nestjs/common';
import { type Brief, BriefService } from './brief.service.js';

@Controller('brief')
export class BriefController {
  constructor(private readonly brief: BriefService) {}

  @Get()
  get(@Query('date') date?: string): Promise<Brief> {
    return this.brief.getBrief(date);
  }
}
