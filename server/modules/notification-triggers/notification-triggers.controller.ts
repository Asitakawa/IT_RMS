import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { NotifyService } from '../notify/notify.service';
import type { Request } from 'express';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { NotificationTriggerItem } from '@shared/api.interface';
import { UpdateNotificationTriggerDto } from './notification-triggers.dto';
import { NotificationTriggersService } from './notification-triggers.service';

@Controller('api/notification-triggers')
@NeedLogin()
export class NotificationTriggersController {
  constructor(
    private readonly notificationTriggersService: NotificationTriggersService,
    private readonly notify: NotifyService,
  ) {}

  @Post('test-self')
  @CanRole(['admin', 'super_admin'])
  async testSelf(@Req() req: Request) {
    return this.notify.testSelf(req.userContext.userId, 'https://' + req.hostname);
  }

  @Get()
  @CanRole(['admin', 'super_admin'])
  async list(): Promise<NotificationTriggerItem[]> {
    return this.notificationTriggersService.list();
  }

  @Patch(':key')
  @CanRole(['admin', 'super_admin'])
  async update(
    @Param('key') key: string,
    @Req() req: Request,
    @Body() dto: UpdateNotificationTriggerDto,
  ): Promise<NotificationTriggerItem> {
    return this.notificationTriggersService.update(key, dto, req.userContext.userId);
  }
}
