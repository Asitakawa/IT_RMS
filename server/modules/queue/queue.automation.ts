import { Inject, Logger } from '@nestjs/common';
import {
  Automation,
  BindTrigger,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { releaseQueuedDemands } from '@server/common/queue-release';
import { NotifyService } from '@server/modules/notify/notify.service';

@Automation()
export class QueueAutomationTasksService {
  private readonly logger = new Logger(QueueAutomationTasksService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly notifyService: NotifyService,
  ) {}

  /** 排队放行定时兜底：补齐业务触发点遗漏的自然放行（机制关闭时自动空跑） */
  @BindTrigger('queue_release_cron_fallback')
  async releaseQueueFallback(): Promise<void> {
    const released: number = await releaseQueuedDemands(
      this.db,
      this.notifyService,
      null,
    );
    if (released > 0) {
      this.logger.log(`排队兜底放行 ${released} 个需求进入评估`);
    }
  }
}
