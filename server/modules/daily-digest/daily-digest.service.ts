import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import {
  approvalTasks,
  dailyDigestConfig,
  demandExecutions,
  demands,
} from '@server/database/schema';
import { isCurrentPendingNode } from '@server/common/approval-current-node';
import { digestClock, digestDay } from '@shared/digest-schedule';
import { NotifyService } from '@server/modules/notify/notify.service';
import type {
  DailyDigestConfigResult,
  DailyDigestSendResult,
  UpdateDailyDigestConfigRequest,
} from '@shared/api.interface';

const LOCAL_ORIGIN_PATTERN: RegExp = /(localhost|127\.0\.0\.1)/iu;
/** 逐人批量发送的并发上限 */
const SEND_BATCH_SIZE: number = 10;

/** 四类待办计数（审批/评估/执行/验收） */
type TodoRow = { userId: string; id: string; no: string; title: string; launch: string | null };
const todoColumns = { id: demands.id, no: demands.demandNo, title: demands.title, launch: demands.plannedLaunchDate };
const stages = { approve: '待审批', evaluate: '待评估', execute: '待执行', accept: '待验收' };

interface UserTodoCounts {
  items: (Omit<TodoRow, 'userId'> & { stage: string })[];
  approve: number;
  evaluate: number;
  execute: number;
  accept: number;
}

interface DigestConfigRow {
  id: string;
  enabled: boolean;
  sendHour: number;
  sendMinute: number;
  baseUrl: string | null;
  lastSentDate: string | null;
}

@Injectable()
export class DailyDigestService {
  private readonly logger = new Logger(DailyDigestService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly notifyService: NotifyService,
  ) {}

  async getConfig(): Promise<DailyDigestConfigResult> {
    const [config, triggerEnabled] = await Promise.all([
      this.loadConfigRow(),
      this.notifyService.isTriggerEnabled('daily_digest'),
    ]);
    return {
      enabled: config?.enabled ?? false,
      sendHour: config?.sendHour ?? 9,
      sendMinute: config?.sendMinute ?? 0,
      baseUrl: config?.baseUrl ?? null,
      lastSentDate: config?.lastSentDate ?? null,
      triggerEnabled,
    };
  }

  async updateConfig(
    dto: UpdateDailyDigestConfigRequest,
    baseUrl: string,
    operatorId: string,
  ): Promise<DailyDigestConfigResult> {
    const settings = {
      enabled: dto.enabled,
      sendHour: dto.sendHour,
      sendMinute: dto.sendMinute,
      ...(LOCAL_ORIGIN_PATTERN.test(baseUrl) ? {} : { baseUrl }),
      updatedBy: operatorId,
    };
    const [saved] = await this.db.insert(dailyDigestConfig)
      .values({ singleton: true, ...settings })
      .onConflictDoUpdate({
        target: dailyDigestConfig.singleton,
        set: { ...settings, updatedAt: new Date() },
      })
      .returning({ id: dailyDigestConfig.id });
    if (!saved) throw new ConflictException('每日待办设置未保存，请刷新后重试');
    return this.getConfig();
  }

  /** 定时入口：到达配置时刻且今日未发送时补发（catch-up 语义，跨天不补） */
  async sendIfDue(): Promise<{ sent: boolean; reason: string }> {
    const config: DigestConfigRow | null = await this.loadConfigRow();
    if (!config || !config.enabled) return { sent: false, reason: 'disabled' };
    const now = digestClock();
    const day = digestDay(now.dateStr);
    if (day !== 'workday') {
      if (day === 'missing_calendar') this.logger.warn('缺少当年节假日日历，已暂停每日待办自动通知');
      return { sent: false, reason: day };
    }
    const minutesDue: number = config.sendHour * 60 + config.sendMinute;
    if (now.minutes < minutesDue) return { sent: false, reason: 'not_due' };
    if (config.lastSentDate === now.dateStr) {
      return { sent: false, reason: 'already_sent' };
    }

    if (!(await this.notifyService.isTriggerEnabled('daily_digest'))) {
      return { sent: false, reason: 'trigger_disabled' };
    }
    const todos = await this.aggregateTodoCounts();
    // 聚合后按原排期和上次日期原子占用当日批次，避免并发回调或管理员改期导致误发。
    if (digestClock().dateStr !== now.dateStr) return { sent: false, reason: 'expired' };
    const [claimed] = await this.db.update(dailyDigestConfig)
      .set({ lastSentDate: now.dateStr, updatedAt: new Date() })
      .where(and(
        eq(dailyDigestConfig.id, config.id),
        eq(dailyDigestConfig.enabled, true),
        eq(dailyDigestConfig.sendHour, config.sendHour),
        eq(dailyDigestConfig.sendMinute, config.sendMinute),
        config.lastSentDate === null
          ? isNull(dailyDigestConfig.lastSentDate)
          : eq(dailyDigestConfig.lastSentDate, config.lastSentDate),
      ))
      .returning({ id: dailyDigestConfig.id });
    if (!claimed) return { sent: false, reason: 'claimed_or_changed' };
    const summary = await this.dispatchDigest(todos, config.baseUrl);
    // 若整个批次都被开关拦截，可在恢复后补发。部分已发时不自动整批重试。
    if (summary.skippedDisabled && !summary.sentCount && !summary.failedCount) {
      const [released] = await this.db.update(dailyDigestConfig)
        .set({ lastSentDate: config.lastSentDate, updatedAt: new Date() })
        .where(and(eq(dailyDigestConfig.id, config.id), eq(dailyDigestConfig.lastSentDate, now.dateStr)))
        .returning({ id: dailyDigestConfig.id });
      if (!released) this.logger.warn('每日待办批次日期已改变，未重置');
      return { sent: false, reason: 'trigger_disabled' };
    }
    this.logger.log(
      `每日待办汇总定时发送完成 users=${summary.userCount} sent=${summary.sentCount} ` +
        `failed=${summary.failedCount} skippedDisabled=${summary.skippedDisabled}`,
    );
    if (summary.failedCount || summary.skippedDisabled) {
      return { sent: summary.sentCount > 0, reason: summary.sentCount ? 'partial' : 'failed' };
    }
    return summary.sentCount ? { sent: true, reason: 'sent' } : { sent: false, reason: 'empty' };
  }

  /** 手动立即发送：不影响定时发送的当日标记 */
  async sendNow(baseUrl: string): Promise<DailyDigestSendResult> {
    const config: DigestConfigRow | null = await this.loadConfigRow();
    let effectiveBase: string | null = config?.baseUrl ?? null;
    if (!LOCAL_ORIGIN_PATTERN.test(baseUrl)) {
      effectiveBase = baseUrl;
      if (config) {
        await this.db
          .update(dailyDigestConfig)
          .set({ baseUrl, updatedAt: new Date() })
          .where(eq(dailyDigestConfig.id, config.id));
      }
    }
    const summary = await this.dispatchDigest(
      await this.aggregateTodoCounts(),
      effectiveBase,
    );
    this.logger.log(
      `每日待办汇总手动发送完成 users=${summary.userCount} sent=${summary.sentCount} ` +
        `failed=${summary.failedCount} skippedDisabled=${summary.skippedDisabled}`,
    );
    return { ...summary, sentAt: new Date().toISOString() };
  }

  async myTodos(userId: string) {
    if (!userId?.trim()) return [];
    return (await this.aggregateTodoCounts(userId)).get(userId)?.items ?? [];
  }

  /** 四类待办按人聚合：审批（当前节点+审批中）/ 评估（评估中）/ 执行（执行中任务）/ 验收（待验收需求提交人） */
  private async aggregateTodoCounts(viewer?: string): Promise<Map<string, UserTodoCounts>> {
    const [approveRows, evaluateRows, executeRows, acceptRows]: TodoRow[][] = await Promise.all([
      this.db
        .select({
          userId: sql<string>`(${approvalTasks.approverUser}).user_id`,
          ...todoColumns,
        })
        .from(approvalTasks)
        .innerJoin(demands, eq(demands.id, approvalTasks.demandId))
        .where(
          and(
            eq(approvalTasks.status, 'pending'),
            ne(approvalTasks.approverType, 'evaluation'),
            eq(demands.status, 'new'),
            eq(demands.archived, false),
            viewer ? eq(approvalTasks.approverUser, viewer) : undefined,
            isCurrentPendingNode,
          ),
        )
        .groupBy(sql`(${approvalTasks.approverUser}).user_id`, demands.id)
        .orderBy(desc(demands.demandNo)),
      this.db
        .select({
          userId: sql<string>`(${approvalTasks.approverUser}).user_id`,
          ...todoColumns,
        })
        .from(approvalTasks)
        .innerJoin(demands, eq(demands.id, approvalTasks.demandId))
        .where(
          and(
            eq(approvalTasks.status, 'pending'),
            eq(approvalTasks.approverType, 'evaluation'),
            eq(demands.status, 'evaluating'),
            eq(demands.archived, false),
            viewer ? eq(approvalTasks.approverUser, viewer) : undefined,
          ),
        )
        .groupBy(sql`(${approvalTasks.approverUser}).user_id`, demands.id)
        .orderBy(desc(demands.demandNo)),
      this.db
        .select({
          userId: sql<string>`(${demandExecutions.assignee}).user_id`,
          ...todoColumns,
        })
        .from(demandExecutions)
        .innerJoin(demands, eq(demands.id, demandExecutions.demandId))
        .where(
          and(
            inArray(demandExecutions.status, ['pending', 'in_progress']),
            eq(demands.status, 'in_progress'),
            eq(demands.archived, false),
            viewer ? eq(demandExecutions.assignee, viewer) : undefined,
          ),
        )
        .groupBy(sql`(${demandExecutions.assignee}).user_id`, demands.id)
        .orderBy(desc(demands.demandNo)),
      this.db
        .select({
          userId: sql<string>`(${demands.submitter}).user_id`,
          ...todoColumns,
        })
        .from(demands)
        .where(
          and(
            eq(demands.status, 'pending_acceptance'),
            eq(demands.archived, false),
            viewer ? eq(demands.submitter, viewer) : undefined,
          ),
        )
        .groupBy(sql`(${demands.submitter}).user_id`, demands.id)
        .orderBy(desc(demands.demandNo)),
    ]);

    const countsByUser: Map<string, UserTodoCounts> = new Map();
    const merge = (
      rows: TodoRow[],
      key: keyof typeof stages,
    ): void => {
      for (const row of rows) {
        const entry: UserTodoCounts =
          countsByUser.get(row.userId) ??
          { approve: 0, evaluate: 0, execute: 0, accept: 0, items: [] };
        entry[key]++;
        if (viewer || entry.items.length < 5) {
          entry.items.push({ id: row.id, no: row.no, title: row.title, launch: row.launch, stage: stages[key] });
        }
        countsByUser.set(row.userId, entry);
      }
    };
    merge(approveRows, 'approve');
    merge(evaluateRows, 'evaluate');
    merge(executeRows, 'execute');
    merge(acceptRows, 'accept');
    return countsByUser;
  }

  /** 逐人发送（每人内容不同），分批限并发；汇总成功/失败计数 */
  private async dispatchDigest(
    countsByUser: Map<string, UserTodoCounts>,
    baseUrl: string | null,
  ): Promise<Omit<DailyDigestSendResult, 'sentAt'>> {
    const userIds: string[] = Array.from(countsByUser.keys());
    let sentCount: number = 0;
    let failedCount: number = 0;
    let skippedDisabled: boolean = false;
    for (let i = 0; i < userIds.length; i += SEND_BATCH_SIZE) {
      const batch: string[] = userIds.slice(i, i + SEND_BATCH_SIZE);
      const results = await Promise.all(
        batch.map(
          (userId: string): Promise<{ status: string }> =>
            this.sendUserDigest(
              userId,
              countsByUser.get(userId) ?? {
                approve: 0,
                evaluate: 0,
                execute: 0,
                accept: 0,
                items: [],
              },
              baseUrl,
            ).catch(() => {
              this.logger.warn('单人待办提醒发生异常，继续处理其他待办人');
              return { status: 'failed' };
            }),
        ),
      );
      for (const result of results) {
        if (result.status === 'sent') sentCount += 1;
        else if (result.status === 'failed') failedCount += 1;
        else if (result.status === 'skipped_disabled') skippedDisabled = true;
      }
    }
    return { userCount: userIds.length, sentCount, failedCount, skippedDisabled };
  }

  private async sendUserDigest(
    userId: string,
    counts: UserTodoCounts,
    baseUrl: string | null,
  ): Promise<{ status: string }> {
    const total = counts.approve + counts.evaluate + counts.execute + counts.accept;
    if (!total) return { status: 'skipped_empty' };
    const parts = (Object.keys(stages) as (keyof typeof stages)[])
      .filter(key => counts[key] > 0)
      .map(key => stages[key] + ' ' + counts[key] + ' 条');
    return this.notifyService.sendDemandNotification('daily_digest', {
      receiverIds: [userId],
      title: '每日待办提醒 · ' + digestClock().dateStr.slice(5),
      note: '你有 ' + total + ' 条待办，' + parts.join('、') + '。',
      todos: counts.items,
      total,
      linkPath: '/todos',
      origin: baseUrl,
    });
  }

  private async loadConfigRow(): Promise<DigestConfigRow | null> {
    const [row] = await this.db
      .select({
        id: dailyDigestConfig.id,
        enabled: dailyDigestConfig.enabled,
        sendHour: dailyDigestConfig.sendHour,
        sendMinute: dailyDigestConfig.sendMinute,
        baseUrl: dailyDigestConfig.baseUrl,
        lastSentDate: dailyDigestConfig.lastSentDate,
      })
      .from(dailyDigestConfig)
      .limit(1);
    return row ?? null;
  }
}
