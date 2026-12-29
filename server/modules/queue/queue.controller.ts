import { Controller, Get, Inject } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import type { QueueStatusResult } from '@shared/api.interface';
import {
  countQueued,
  countQueueOccupied,
  loadQueueConfig,
} from '@server/common/queue-release';

@Controller('api/queue')
export class QueueController {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /** 排队实时状态（提交表单提示条用）：机制开关 + 当前占位数 + 排队数 */
  @Get('status')
  async status(): Promise<QueueStatusResult> {
    const config = await loadQueueConfig(this.db);
    const [processingCount, queuedCount] = await Promise.all([
      countQueueOccupied(this.db),
      countQueued(this.db),
    ]);
    return {
      enabled: config.enabled,
      processingCount,
      queuedCount,
    };
  }
}
