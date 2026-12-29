import { Body, Controller, Get, Post, Put, Req } from '@nestjs/common';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type {
  DailyDigestConfigResult,
  DailyDigestSendResult,
} from '@shared/api.interface';
import { UpdateDailyDigestConfigDto } from './daily-digest.dto';
import { DailyDigestService } from './daily-digest.service';

@Controller('api/daily-digest')
@NeedLogin()
export class DailyDigestController {
  constructor(private readonly dailyDigestService: DailyDigestService) {}

  @Get('mine')
  async mine(@Req() req: Request) {
    return this.dailyDigestService.myTodos(req.userContext.userId);
  }

  @Get('config')
  @CanRole(['admin', 'super_admin'])
  async getConfig(): Promise<DailyDigestConfigResult> {
    return this.dailyDigestService.getConfig();
  }

  @Put('config')
  @CanRole(['admin', 'super_admin'])
  async updateConfig(
    @Req() req: Request,
    @Body() dto: UpdateDailyDigestConfigDto,
  ): Promise<DailyDigestConfigResult> {
    return this.dailyDigestService.updateConfig(
      dto,
      `https://${req.hostname}`,
      req.userContext.userId,
    );
  }

  @Post('send')
  @CanRole(['admin', 'super_admin'])
  async sendNow(@Req() req: Request): Promise<DailyDigestSendResult> {
    return this.dailyDigestService.sendNow(`https://${req.hostname}`);
  }
}
