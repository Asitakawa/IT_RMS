import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { asc, eq } from 'drizzle-orm';
import { notificationTriggers } from '@server/database/schema';
import type { NotificationTriggerItem } from '@shared/api.interface';
import type { UpdateNotificationTriggerDto } from './notification-triggers.dto';

@Injectable()
export class NotificationTriggersService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  async list(): Promise<NotificationTriggerItem[]> {
    const rows: (typeof notificationTriggers.$inferSelect)[] = await this.db
      .select()
      .from(notificationTriggers)
      .orderBy(asc(notificationTriggers.triggerKey));

    return rows.map((row: typeof notificationTriggers.$inferSelect) => ({
      triggerKey: row.triggerKey,
      name: row.name,
      description: row.description ?? null,
      enabled: row.enabled,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async update(
    triggerKey: string,
    dto: UpdateNotificationTriggerDto,
    userId: string,
  ): Promise<NotificationTriggerItem> {
    const updated: { triggerKey: string }[] = await this.db
      .update(notificationTriggers)
      .set({
        enabled: dto.enabled,
        updatedAt: new Date(),
        updatedBy: userId,
      })
      .where(eq(notificationTriggers.triggerKey, triggerKey))
      .returning({ triggerKey: notificationTriggers.triggerKey });

    if (updated.length === 0) throw new NotFoundException('通知触发器不存在');

    const [row] = await this.db
      .select()
      .from(notificationTriggers)
      .where(eq(notificationTriggers.triggerKey, triggerKey))
      .limit(1);
    if (!row) throw new NotFoundException('通知触发器不存在');

    return {
      triggerKey: row.triggerKey,
      name: row.name,
      description: row.description ?? null,
      enabled: row.enabled,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
