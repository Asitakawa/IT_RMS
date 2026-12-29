import { Controller, Get, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { AnalyticsDashboardResult } from '@shared/api.interface';
import { AnalyticsService } from './analytics.service';
import { AnalyticsDashboardQueryDto } from './analytics.dto';

@Controller('api/analytics')
@NeedLogin()
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('dispatch')
  @CanRole(['admin', 'super_admin'])
  dispatch(@Query() query: Record<string, unknown>) {
    return this.analyticsService.dispatch(query);
  }

  @Get('dashboard')
  @CanRole(['admin', 'super_admin'])
  async dashboard(
    @Req() req: Request,
    @Query() query: AnalyticsDashboardQueryDto,
  ): Promise<AnalyticsDashboardResult> {
    return this.analyticsService.dashboard(query, req.userContext.userId);
  }
}
