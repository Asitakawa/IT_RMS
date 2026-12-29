import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AuthNPaasService,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  demandExecutionLogs,
  demandExecutions,
  demandStatusLogs,
  demands,
} from '@server/database/schema';
import { resolveUserNames } from '@server/common/user-names';
import type {
  CcInboxItem,
  CcInboxItemType,
  CcInboxResult,
} from '@shared/api.interface';
import type { CcInboxQueryDto } from './ccs.dto';

interface CcInboxRow {
  id: string;
  type: CcInboxItemType;
  demandId: string;
  demandNo: string;
  demandTitle: string;
  taskTitle: string | null;
  operatorId: string | null;
  note: string | null;
  createdAt: Date;
}

const DEFAULT_PAGE_SIZE = 20;

@Injectable()
export class CcsService {
  private readonly logger = new Logger(CcsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly authService: AuthNPaasService,
  ) {}

  /**
   * 抄送收件箱：归总当前用户作为收件人（抄送或@提及）的消息。
   * 数据源：demand_status_logs（demand_cc）+ demand_execution_logs（cc / progress），
   * 两路各取前 page*pageSize 条后内存合并，保证浅分页下的全局时间序。
   */
  async listMine(userId: string, query: CcInboxQueryDto): Promise<CcInboxResult> {
    const page: number = query.page ?? 1;
    const pageSize: number = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const fetchCount: number = page * pageSize;

    const [
      demandRows,
      executionRows,
      demandCountRows,
      executionCountRows,
    ] = await Promise.all([
      this.fetchDemandCcRows(userId, fetchCount),
      this.fetchExecutionCcRows(userId, fetchCount),
      this.db
        .select({ value: count() })
        .from(demandStatusLogs)
        .where(this.demandCcCondition(userId)),
      this.db
        .select({ value: count() })
        .from(demandExecutionLogs)
        .where(this.executionCcCondition(userId)),
    ]);

    const merged: CcInboxRow[] = [
      ...demandRows.map((row) => ({
        id: row.id,
        type: 'demand_cc' as const,
        demandId: row.demandId,
        demandNo: row.demandNo,
        demandTitle: row.demandTitle,
        taskTitle: null,
        operatorId: row.operatorId,
        note: row.note,
        createdAt: row.createdAt,
      })),
      ...executionRows.map((row) => ({
        id: row.id,
        type: (row.action === 'cc' ? 'execution_cc' : 'execution_progress') as CcInboxItemType,
        demandId: row.demandId,
        demandNo: row.demandNo,
        demandTitle: row.demandTitle,
        taskTitle: row.taskTitle,
        operatorId: row.operatorId,
        note: row.note,
        createdAt: row.createdAt,
      })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total: number =
      (demandCountRows[0]?.value ?? 0) + (executionCountRows[0]?.value ?? 0);
    const pageRows: CcInboxRow[] = merged.slice(
      (page - 1) * pageSize,
      page * pageSize,
    );

    const operatorIds: string[] = Array.from(
      new Set(
        pageRows
          .map((row) => row.operatorId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    );
    let nameMap: Map<string, string> = new Map();
    if (operatorIds.length > 0) {
      try {
        nameMap = await resolveUserNames(this.authService, operatorIds);
      } catch (error) {
        this.logger.warn(`抄送收件箱回填发起人姓名失败：${String(error)}`);
      }
    }

    const items: CcInboxItem[] = pageRows.map((row) => ({
      id: row.id,
      type: row.type,
      demandId: row.demandId,
      demandNo: row.demandNo,
      demandTitle: row.demandTitle,
      taskTitle: row.taskTitle,
      operatorId: row.operatorId,
      operatorName: row.operatorId ? nameMap.get(row.operatorId) ?? null : null,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    }));

    return { items, total, page, pageSize };
  }

  private demandCcCondition(userId: string) {
    return and(
      eq(demandStatusLogs.action, 'demand_cc'),
      sql`EXISTS (SELECT 1 FROM unnest(${demandStatusLogs.ccUsers}) u WHERE (u).user_id = ${userId})`,
    );
  }

  private executionCcCondition(userId: string) {
    return and(
      inArray(demandExecutionLogs.action, ['cc', 'progress']),
      or(
        sql`EXISTS (SELECT 1 FROM unnest(${demandExecutionLogs.ccUsers}) u WHERE (u).user_id = ${userId})`,
        sql`EXISTS (SELECT 1 FROM unnest(${demandExecutionLogs.mentionedUsers}) u WHERE (u).user_id = ${userId})`,
      ),
    );
  }

  private fetchDemandCcRows(userId: string, limitCount: number) {
    return this.db
      .select({
        id: demandStatusLogs.id,
        demandId: demands.id,
        demandNo: demands.demandNo,
        demandTitle: demands.title,
        operatorId: demandStatusLogs.operator,
        note: demandStatusLogs.note,
        createdAt: demandStatusLogs.createdAt,
      })
      .from(demandStatusLogs)
      .innerJoin(demands, eq(demands.id, demandStatusLogs.demandId))
      .where(this.demandCcCondition(userId))
      .orderBy(desc(demandStatusLogs.createdAt))
      .limit(limitCount);
  }

  private fetchExecutionCcRows(userId: string, limitCount: number) {
    return this.db
      .select({
        id: demandExecutionLogs.id,
        action: demandExecutionLogs.action,
        demandId: demands.id,
        demandNo: demands.demandNo,
        demandTitle: demands.title,
        taskTitle: demandExecutions.taskTitle,
        operatorId: demandExecutionLogs.operator,
        note: demandExecutionLogs.note,
        createdAt: demandExecutionLogs.createdAt,
      })
      .from(demandExecutionLogs)
      .innerJoin(demands, eq(demands.id, demandExecutionLogs.demandId))
      .innerJoin(
        demandExecutions,
        eq(demandExecutions.id, demandExecutionLogs.executionId),
      )
      .where(this.executionCcCondition(userId))
      .orderBy(desc(demandExecutionLogs.createdAt))
      .limit(limitCount);
  }
}
