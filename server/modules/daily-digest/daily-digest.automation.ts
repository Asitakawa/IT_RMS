import { Logger } from '@nestjs/common';
import { Automation, BindTrigger } from '@lark-apaas/fullstack-nestjs-core';
import { DailyDigestService } from './daily-digest.service';

@Automation()
export class DailyDigestAutomationTasksService {
  private readonly logger = new Logger(DailyDigestAutomationTasksService.name);

  constructor(private readonly dailyDigestService: DailyDigestService) {}

  /** 每日待办汇总兜底定时：每 30 分钟检查，到点且当日未发送时补发 */
  @BindTrigger('daily_digest_cron')
  async sendDailyDigest(): Promise<void> {
    try {
      const result = await this.dailyDigestService.sendIfDue();
      if (result.reason === 'failed' || result.reason === 'partial') {
        this.logger.warn('每日待办汇总有通知未发出，请检查本次发送统计');
      } else if (result.sent) {
        this.logger.log('每日待办汇总已发送');
      }
    } catch (error) {
      this.logger.error(
        '每日待办汇总发送失败',
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      );
    }
  }
}
