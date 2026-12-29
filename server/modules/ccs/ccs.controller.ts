import { Controller, Get, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type { CcInboxResult } from '@shared/api.interface';
import { CcInboxQueryDto } from './ccs.dto';
import { CcsService } from './ccs.service';

@Controller('api/ccs')
@NeedLogin()
export class CcsController {
  constructor(private readonly ccsService: CcsService) {}

  /** 抄送收件箱：当前用户作为收件人（抄送或@提及）的消息归总 */
  @Get('mine')
  async mine(
    @Req() req: Request,
    @Query() query: CcInboxQueryDto,
  ): Promise<CcInboxResult> {
    return this.ccsService.listMine(req.userContext.userId, query);
  }
}
