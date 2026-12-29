import type { PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { demandStatusLogs } from '@server/database/schema';

export type DemandStatusLogDb = Pick<PostgresJsDatabase, 'insert'>;

export interface DemandStatusLogEntry {
  demandId: string;
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  operator: string;
  note?: string | null;
  /** 抄送收件人（知会类日志使用，普通状态日志缺省空） */
  ccUsers?: string[];
}

export interface DemandStatusLogSnapshotItem {
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  operator: string | null;
  note: string | null;
  createdAt: string;
  /** 抄送收件人（旧快照缺省为空） */
  ccUsers?: string[];
}

export async function writeDemandStatusLog(
  executor: DemandStatusLogDb,
  entry: DemandStatusLogEntry,
): Promise<void> {
  await executor.insert(demandStatusLogs).values(toLogRow(entry));
}

function toLogRow(entry: DemandStatusLogEntry) {
  return {
    demandId: entry.demandId,
    action: entry.action,
    fromStatus: entry.fromStatus ?? null,
    toStatus: entry.toStatus ?? null,
    operator: entry.operator,
    note: entry.note ?? null,
    ccUsers: entry.ccUsers ?? [],
  };
}

/** 首条记录使用本次请求 ID，重试不会重复写入或发送通知。 */
export async function writeDemandStatusLogBatch(
  executor: DemandStatusLogDb,
  requestId: string,
  first: DemandStatusLogEntry,
  remaining: DemandStatusLogEntry[],
): Promise<boolean> {
  const inserted = await executor.insert(demandStatusLogs)
    .values({ id: requestId, ...toLogRow(first) })
    .onConflictDoNothing({ target: demandStatusLogs.id })
    .returning({ id: demandStatusLogs.id });
  if (!inserted.length) return false;
  if (remaining.length) await executor.insert(demandStatusLogs).values(remaining.map(toLogRow));
  return true;
}

/** 回收站恢复：按删除时快照批量回写历史状态日志（id 重新生成，createdAt 保真） */
export async function restoreDemandStatusLogs(
  executor: DemandStatusLogDb,
  demandId: string,
  items: DemandStatusLogSnapshotItem[],
): Promise<void> {
  if (items.length === 0) return;
  await executor.insert(demandStatusLogs).values(
    items.map((item: DemandStatusLogSnapshotItem) => ({
      demandId,
      action: item.action,
      fromStatus: item.fromStatus,
      toStatus: item.toStatus,
      operator: item.operator,
      note: item.note,
      ccUsers: item.ccUsers ?? [],
      createdAt: new Date(item.createdAt),
    })),
  );
}
