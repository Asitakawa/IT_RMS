import { ConflictException } from '@nestjs/common';
import { and, asc, count, eq, inArray, lt, notInArray } from 'drizzle-orm';
import type { PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { approvalTasks, demands, queueConfig } from '@server/database/schema';
import { writeDemandStatusLog } from '@server/common/demand-status-log';
import { NotifyService } from '@server/modules/notify/notify.service';
import { DEMAND_STATUS_LABELS } from '@shared/api.interface';

type TxClient = Parameters<Parameters<PostgresJsDatabase['transaction']>[0]>[0];

/** 占位口径：这些状态的需求占用「同时处理」名额（排队/暂定不占） */
export const QUEUE_OCCUPIED_STATUSES = [
  'evaluating',
  'scheduled',
  'in_progress',
  'pending_acceptance',
] as const;

interface QueueConfigValue {
  enabled: boolean;
  threshold: number;
}

interface ReleasedDemand {
  id: string;
  demandNo: string;
  title: string;
  submitter: string;
  department: string;
}

const DEFAULT_QUEUE_CONFIG: QueueConfigValue = { enabled: false, threshold: 5 };

export async function loadQueueConfig(
  db: PostgresJsDatabase,
): Promise<QueueConfigValue> {
  const [row] = await db
    .select({ enabled: queueConfig.enabled, threshold: queueConfig.threshold })
    .from(queueConfig)
    .limit(1);
  if (!row) return DEFAULT_QUEUE_CONFIG;
  return { enabled: row.enabled, threshold: row.threshold };
}

export async function countQueueOccupied(db: PostgresJsDatabase): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(demands)
    .where(inArray(demands.status, [...QUEUE_OCCUPIED_STATUSES]));
  return row?.total ?? 0;
}

export async function countQueued(db: PostgresJsDatabase): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(demands)
    .where(eq(demands.status, 'queued'));
  return row?.total ?? 0;
}

/**
 * 入队闸门：审批全部通过、即将进入评估时调用。
 * 机制启用且占位已满 → 应排队（置 queued，评估任务保持 pending 等放行）。
 * 必须在事务内调用，保证与状态更新同快照。
 */
export async function shouldEnqueueForEvaluation(tx: TxClient): Promise<boolean> {
  const [config] = await tx
    .select({ enabled: queueConfig.enabled, threshold: queueConfig.threshold })
    .from(queueConfig)
    .limit(1);
  if (!config || !config.enabled) return false;
  const [occupied] = await tx
    .select({ total: count() })
    .from(demands)
    .where(inArray(demands.status, [...QUEUE_OCCUPIED_STATUSES]));
  return (occupied?.total ?? 0) >= config.threshold;
}

async function releaseDemandInTx(
  tx: TxClient,
  demandId: string,
  operatorId: string | null,
  note: string,
  action: 'queue_release' | 'queue_priority_release',
): Promise<ReleasedDemand> {
  const updated = await tx
    .update(demands)
    .set({
      status: 'evaluating',
      updatedAt: new Date(),
      ...(operatorId ? { updatedBy: operatorId } : {}),
    })
    .where(and(eq(demands.id, demandId), eq(demands.status, 'queued')))
    .returning({
      id: demands.id,
      demandNo: demands.demandNo,
      title: demands.title,
      submitter: demands.submitter,
      department: demands.department,
    });
  if (updated.length === 0) {
    throw new ConflictException('该需求不在排队中，无法放行');
  }
  const demand: ReleasedDemand = updated[0];
  await writeDemandStatusLog(tx, {
    demandId: demand.id,
    action,
    fromStatus: 'queued',
    toStatus: 'evaluating',
    operator: operatorId,
    note,
  });
  return demand;
}

async function notifyReleasedDemand(
  notify: NotifyService,
  demand: ReleasedDemand,
  evaluators: string[],
  operatorName: string | null,
  origin: string | null,
): Promise<void> {
  if (evaluators.length > 0) {
    await notify.sendDemandNotification('demand_approved_to_evaluate', {
      receiverIds: evaluators,
      title: '需求已进入评估，待您处理',
      demandNo: demand.demandNo,
      statusText: DEMAND_STATUS_LABELS.evaluating,
      demandTitle: demand.title,
      fields: [
        { label: '申请部门', value: demand.department },
        ...(operatorName
          ? [{ label: '放行方式', value: `管理员插队（${operatorName}）` }]
          : [{ label: '放行方式', value: '排队自然放行' }]),
      ],
      note: '需求排队结束，请在需求详情页提交评估结论。',
      linkPath: `/demands/${demand.id}`,
      origin,
    });
  }
  await notify.sendDemandNotification('demand_entered_evaluation', {
    receiverIds: [demand.submitter],
    title: '需求已进入 IT 评估',
    demandNo: demand.demandNo,
    statusText: DEMAND_STATUS_LABELS.evaluating,
    demandTitle: demand.title,
    fields: [{ label: '申请部门', value: demand.department }],
    note: '排队结束，IT 部门开始评估，可在需求详情页跟进评估进度。',
    linkPath: `/demands/${demand.id}`,
    origin,
  });
}

/**
 * 自然放行：占位有空缺时按创建时间放行最早的排队需求，循环直到占位满或队列空。
 * 返回放行的需求数。用于验收完结/评估不予执行/暂定/撤销/干预离场/阈值调整后触发。
 */
export async function releaseQueuedDemands(
  db: PostgresJsDatabase,
  notify: NotifyService,
  origin: string | null,
): Promise<number> {
  const config = await loadQueueConfig(db);
  if (!config.enabled) return 0;

  const released: { demand: ReleasedDemand; evaluators: string[] }[] = [];
  await db.transaction(async (tx: TxClient): Promise<void> => {
    for (;;) {
      const [occupied] = await tx
        .select({ total: count() })
        .from(demands)
        .where(inArray(demands.status, [...QUEUE_OCCUPIED_STATUSES]));
      if ((occupied?.total ?? 0) >= config.threshold) break;
      const [oldest] = await tx
        .select({ id: demands.id })
        .from(demands)
        .where(eq(demands.status, 'queued'))
        .orderBy(asc(demands.createdAt), asc(demands.id))
        .limit(1);
      if (!oldest) break;
      const demand = await releaseDemandInTx(
        tx,
        oldest.id,
        null,
        '排队结束，按创建顺序放行进入评估',
        'queue_release',
      );
      const evaluatorRows = await tx
        .select({ approverUser: approvalTasks.approverUser })
        .from(approvalTasks)
        .where(
          and(
            eq(approvalTasks.demandId, demand.id),
            eq(approvalTasks.approverType, 'evaluation'),
            eq(approvalTasks.status, 'pending'),
          ),
        );
      released.push({
        demand,
        evaluators: Array.from(
          new Set(
            evaluatorRows.map(
              (row: { approverUser: string }): string => row.approverUser,
            ),
          ),
        ),
      });
    }
  });

  for (const item of released) {
    await notifyReleasedDemand(notify, item.demand, item.evaluators, null, origin);
  }
  return released.length;
}

/**
 * 插队放行：管理员指定某排队需求优先进入评估，跳过占位检查。
 * 调用方负责存在性/状态/权限校验；返回需求信息供响应构造。
 */
export async function priorityReleaseQueuedDemand(
  db: PostgresJsDatabase,
  notify: NotifyService,
  params: {
    demandId: string;
    operatorId: string;
    operatorName: string;
    note: string | null;
    origin: string | null;
  },
): Promise<ReleasedDemand> {
  const demand = await db.transaction(async (tx: TxClient): Promise<ReleasedDemand> =>
    releaseDemandInTx(
      tx,
      params.demandId,
      params.operatorId,
      params.note ?? `管理员 ${params.operatorName} 插队放行，优先进入评估`,
      'queue_priority_release',
    ),
  );
  const evaluatorRows = await db
    .select({ approverUser: approvalTasks.approverUser })
    .from(approvalTasks)
    .where(
      and(
        eq(approvalTasks.demandId, demand.id),
        eq(approvalTasks.approverType, 'evaluation'),
        eq(approvalTasks.status, 'pending'),
      ),
    );
  const evaluators: string[] = Array.from(
    new Set(
      evaluatorRows.map((row: { approverUser: string }): string => row.approverUser),
    ),
  );
  await notifyReleasedDemand(
    notify,
    demand,
    evaluators,
    params.operatorName,
    params.origin,
  );
  return demand;
}

/** 排队位次：创建早于该需求且未完结的需求数（含排队中的同伴） */
export async function countQueueAhead(
  db: PostgresJsDatabase,
  demandId: string,
  createdAt: Date,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(demands)
    .where(
      and(
        lt(demands.createdAt, createdAt),
        notInArray(demands.status, ['closed', 'declined', 'cancelled']),
        eq(demands.archived, false),
      ),
    );
  return row?.total ?? 0;
}
