import { BadRequestException, ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  AuthNPaasService,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, or, sql } from 'drizzle-orm';
import {
  demandCategories,
  demandExecutions,
  demands,
  demandStatusLogs,
} from '@server/database/schema';
import { isDemandPriority, isDemandStatus } from '@shared/api.interface';
import type {
  AnalyticsAssigneeStat,
  AnalyticsCategoryCount,
  AnalyticsDashboardResult,
  AnalyticsDemandHours,
  AnalyticsDepartmentStat,
  AnalyticsMonthlyPoint,
  AnalyticsPriorityCount,
  AnalyticsRatingCount,
  AnalyticsStatusCount,
  DemandStatus,
  ManagedRole,
} from '@shared/api.interface';
import { countWorkdaysInclusive, WORK_HOURS_PER_DAY } from '@shared/workday-calendar';
import { calculateHours, matchesHourWindow } from './hours';
import type { AnalyticsDashboardQueryDto } from './analytics.dto';
import { RoleManagerService } from '../role-manager/role-manager.service';

/** 业务时区固定 Asia/Shanghai（UTC+8），与 demands 模块口径一致；SQL 内直接写字面量，保证 GROUP BY 与 SELECT 表达式一致 */
const BUSINESS_OFFSET_MS = 8 * 3600_000;
const MAX_TREND_MONTHS = 24;
const UNCATEGORIZED_NAME = '未分类';
const BATCH_USER_SIZE = 100;
const ACTIVE_DEMAND_STATUSES: DemandStatus[] = [
  'new',
  'evaluating',
  'on_hold',
  'scheduled',
  'in_progress',
  'pending_acceptance',
];

interface AnalyticsUserDisplay {
  name: string;
  avatar: string;
}

interface KpiRow {
  totalDemands: number;
  monthCreated: number;
  closedDemands: number;
  averageRating: number | null;
  ratedCount: number;
}

interface DepartmentAggregateRow {
  department: string;
  total: number;
  active: number;
  rejected: number;
  cancelled: number;
  closed: number;
}

interface StatusAggregateRow {
  status: string;
  total: number;
}

interface PriorityAggregateRow {
  priority: string;
  total: number;
}

interface MonthCountRow {
  month: string;
  total: number;
}

interface MonthWindow {
  key: string;
  start: Date;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly authService: AuthNPaasService,
    private readonly roleManagerService: RoleManagerService,
  ) {}

  async dashboard(
    query: AnalyticsDashboardQueryDto,
    viewerUserId?: string,
  ): Promise<AnalyticsDashboardResult> {
    const { windowFrom, windowTo, from, to, workdays } = resolveWindow(query);
    if (query.scope === 'mine' && !viewerUserId) throw new ForbiddenException('未识别当前用户');
    const mineId = query.scope === 'mine' ? viewerUserId : undefined;
    const [{ totals, assigneeStats, demandHours }, headcount] = await Promise.all([
      this.readHours(from, to, mineId),
      mineId ? Promise.resolve(1) : this.countManagedMembers(),
    ]);
    const capacity = headcount === null ? null : workdays * WORK_HOURS_PER_DAY * headcount;
    // 团队覆盖本期新建及跨期执行的需求，个人仅覆盖本期参与的需求。
    const involvedIds = demandHours.map(item => item.id);
    const myDemandIds = mineId ? involvedIds : null;
    const involved = involvedIds.length ? inArray(demands.id, involvedIds) : sql`false`;
    const createdInWindow = and(gte(demands.createdAt, windowFrom), lte(demands.createdAt, windowTo));
    const demandScopeWhere = mineId ? involved : or(createdInWindow, involved);
    const activeStatusSql = sql.join(
      ACTIVE_DEMAND_STATUSES.map((status: DemandStatus) => sql`${status}`),
      sql`, `,
    );
    // 按大类聚合：挂小类的需求归入其大类（parent 名），挂大类/未分类保持原名
    const categoryNameExpr = sql<string>`coalesce(
      (SELECT pc.name FROM demand_categories pc WHERE pc.id = ${demandCategories.parentId}),
      ${demandCategories.name}, ${UNCATEGORIZED_NAME}::text
    )`;

    const [kpiRows, monthlyTrend, departmentRows, statusRows, priorityRows, categoryRows, ratingRows] =
      await Promise.all([
        this.db
          .select({
            totalDemands: sql<number>`(count(*))::int`,
            monthCreated:
              sql<number>`(count(*) filter (where ${createdInWindow}))::int`,
            closedDemands:
              sql<number>`(count(*) filter (where ${demands.status} = 'closed'))::int`,
            averageRating: sql<number | null>`(round(avg(${demands.rating}), 1))::float`,
            ratedCount: sql<number>`(count(${demands.rating}))::int`,
          })
          .from(demands)
          .where(demandScopeWhere),
        this.buildMonthlyTrend(windowFrom, windowTo, myDemandIds),
        this.db
          .select({
            department: demands.department,
            total: sql<number>`(count(*))::int`,
            active:
              sql<number>`(count(*) filter (where ${demands.status} in (${activeStatusSql})))::int`,
            rejected:
              sql<number>`(count(*) filter (where ${demands.status} = 'rejected'))::int`,
            cancelled:
              sql<number>`(count(*) filter (where ${demands.status} = 'cancelled'))::int`,
            closed:
              sql<number>`(count(*) filter (where ${demands.status} = 'closed'))::int`,
          })
          .from(demands)
          .where(demandScopeWhere)
          .groupBy(demands.departmentId, demands.department)
          .orderBy(desc(sql`count(*)`)),
        this.db
          .select({
            status: demands.status,
            total: sql<number>`(count(*))::int`,
          })
          .from(demands)
          .where(demandScopeWhere)
          .groupBy(demands.status)
          .orderBy(desc(sql`count(*)`)),
        this.db
          .select({
            priority: demands.priority,
            total: sql<number>`(count(*))::int`,
          })
          .from(demands)
          .where(demandScopeWhere)
          .groupBy(demands.priority)
          .orderBy(desc(sql`count(*)`)),
        this.db
          .select({
            name: categoryNameExpr,
            total: sql<number>`(count(*))::int`,
          })
          .from(demands)
          .leftJoin(demandCategories, eq(demands.categoryId, demandCategories.id))
          .where(demandScopeWhere)
          // 按第 1 个选择列（分类名表达式）分组，避免表达式重复绑定参数导致分组不匹配
          .groupBy(sql`1`)
          .orderBy(desc(sql`count(*)`)),
        this.db
          .select({
            rating: demands.rating,
            count: sql<number>`(count(*))::int`,
          })
          .from(demands)
          .where(and(demandScopeWhere, isNotNull(demands.rating)))
          .groupBy(demands.rating)
          .orderBy(asc(demands.rating)),
      ]);

    const kpiRow: KpiRow | undefined = kpiRows[0];
    const kpi = {
      totalDemands: kpiRow?.totalDemands ?? 0,
      monthCreated: kpiRow?.monthCreated ?? 0,
      closedDemands: kpiRow?.closedDemands ?? 0,
      totalExecutions: assigneeStats.reduce((count, item) => count + item.total, 0),
      estimatedWorkloadTotal: totals.estimated,
      actualWorkloadTotal: totals.actual,
      reservedWorkload: totals.reserved,
      unreportedCount: totals.unreported,
      workdays,
      headcount,
      capacity,
      spareWorkload: capacity === null ? null : Math.round((capacity - totals.actual - totals.reserved) * 100) / 100,
      averageRating: kpiRow?.averageRating ?? null,
      ratedCount: kpiRow?.ratedCount ?? 0,
    };

    const departmentStats: AnalyticsDepartmentStat[] = departmentRows.map(
      (row: DepartmentAggregateRow) => ({
        department: row.department,
        total: row.total,
        active: row.active,
        rejected: row.rejected,
        cancelled: row.cancelled,
        closed: row.closed,
      }),
    );

    return {
      kpi,
      demandHours,
      assigneeStats,
      departmentStats,
      statusStats: this.mapStatusStats(statusRows),
      priorityStats: this.mapPriorityStats(priorityRows),
      monthlyTrend,
      categoryStats: categoryRows.map(
        (row: { name: string; total: number }): AnalyticsCategoryCount => ({
          name: row.name,
          count: row.total,
        }),
      ),
      ratingDistribution: ratingRows
        .filter((row: { rating: number | null }): boolean => row.rating !== null)
        .map(
          (row: { rating: number; count: number }): AnalyticsRatingCount => ({
            score: row.rating,
            count: row.count,
          }),
        ),
    };
  }

  /** 先查与窗口相交的需求，再拿整单任务。先按人或任务起始日裁切会漏掉跨月任务，或放大多人估时。 */
  private async readHours(from: string, to: string, mineId?: string) {
    const e = demandExecutions;
    const created = sql<string>`(${e.createdAt} at time zone 'Asia/Shanghai')::date`;
    const start = sql<string>`coalesce(${e.planStart}, ${created})`;
    const end = sql<string | null>`coalesce(${e.planEnd}, ${demands.plannedLaunchDate})`;
    const assignee = sql<string>`(${e.assignee}).user_id`;
    const candidates = this.db
      .selectDistinct({ demandId: e.demandId })
      .from(e)
      .innerJoin(demands, eq(e.demandId, demands.id))
      .where(and(
        mineId ? sql`${assignee} = ${mineId}` : undefined,
        sql`least(${start}, ${e.actualEnd}) <= ${to}::date`,
        sql`greatest(${start}, ${end}, ${e.actualEnd}, ${created}) >= ${from}::date`,
      ));
    const rows = await this.db
      .select({
        demandId: e.demandId,
        no: demands.demandNo,
        title: demands.title,
        demandStatus: demands.status,
        plannedLaunchDate: demands.plannedLaunchDate,
        estimate: demands.estimatedWorkload,
        id: e.id,
        estimatedHours: e.estimatedHours,
        assigneeId: assignee,
        status: e.status,
        actual: e.actualWorkdays,
        start: sql<string>`(${start})::text`,
        end: sql<string | null>`(${end})::text`,
        completed: e.actualEnd,
        created: sql<string>`(${created})::text`,
        round: sql<number>`(select 1 + count(*)::int from ${demandStatusLogs}
          where ${demandStatusLogs.demandId} = ${e.demandId}
            and ${demandStatusLogs.action} = 'accept_rejected'
            and ${demandStatusLogs.createdAt} <= ${e.createdAt})`,
      })
      .from(e)
      .innerJoin(demands, eq(e.demandId, demands.id))
      .where(inArray(e.demandId, candidates))
      .orderBy(desc(demands.updatedAt), asc(e.id));

    // 验收退回会复制首轮排期，不能把本轮工作倒算进首轮。
    for (const row of rows) {
      if (row.round > 1 && row.start < row.created) row.start = row.created;
    }
    const totals = calculateHours(rows, from, to, mineId);
    const counts = new Map<string, {
      total: number; pending: number; inProgress: number; done: number;
      reported: number; completedHours: number;
    }>();
    const demandsInWindow = new Map<string, AnalyticsDemandHours>();
    for (const row of rows) {
      if (mineId && row.assigneeId !== mineId) continue;
      if (!matchesHourWindow(row, from, to)) continue;
      const count = counts.get(row.assigneeId) ?? {
        total: 0, pending: 0, inProgress: 0, done: 0, reported: 0, completedHours: 0,
      };
      count.total += 1;
      if (row.status === 'pending') count.pending += 1;
      if (row.status === 'in_progress') count.inProgress += 1;
      if (row.status === 'done') {
        count.done += 1;
        if (row.actual !== null) {
          count.reported += 1;
          count.completedHours += row.actual;
        }
      }
      counts.set(row.assigneeId, count);
      const hours = totals.byDemand.get(row.demandId);
      if (hours && !demandsInWindow.has(row.demandId) && isDemandStatus(row.demandStatus)) {
        demandsInWindow.set(row.demandId, {
          id: row.demandId, no: row.no, title: row.title, status: row.demandStatus,
          plannedLaunchDate: row.plannedLaunchDate, estimatedWorkload: row.estimate,
          actual: hours.actual, reserved: hours.reserved, unreported: hours.unreported,
        });
      }
    }
    const assigneeStats: AnalyticsAssigneeStat[] = [];
    const users = await this.loadUserDisplays([...counts.keys()]);
    for (const [assigneeId, count] of counts) {
      const user = users.get(assigneeId);
      const value = totals.byAssignee.get(assigneeId);
      assigneeStats.push({
        assigneeId,
        assigneeName: user?.name || '未获取姓名',
        avatar: user?.avatar,
        total: count.total,
        pending: count.pending,
        inProgress: count.inProgress,
        done: count.done,
        doneRate: roundOneDecimal(count.done * 100 / count.total),
        estimatedWorkload: value?.estimated ?? 0,
        actualWorkload: value?.actual ?? 0,
        reservedWorkload: value?.reserved ?? 0,
        avgWorkHours: count.reported ? roundOneDecimal(count.completedHours / count.reported) : null,
      });
    }
    assigneeStats.sort((a, b) => b.total - a.total);
    return { totals, assigneeStats, demandHours: [...demandsInWindow.values()] };
  }

  /** 角色管理（super_admin∪admin）成员去重数；查询失败或为零时返回 null（空余工时显示「—」） */
  private async countManagedMembers(): Promise<number | null> {
    try {
      const roles: ManagedRole[] = await this.roleManagerService.listManagedRoles();
      const ids = new Set<string>();
      for (const role of roles) {
        for (const user of role.users) {
          ids.add(user.userID);
        }
      }
      return ids.size > 0 ? ids.size : null;
    } catch (error) {
      this.logger.error(
        '查询角色管理成员数失败',
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    }
  }

  private async buildMonthlyTrend(
    windowFrom: Date,
    windowTo: Date,
    demandIds: string[] | null,
  ): Promise<AnalyticsMonthlyPoint[]> {
    const trendEnd = businessMonthFloor(windowTo);
    const earliest = new Date(trendEnd.getTime() + BUSINESS_OFFSET_MS);
    earliest.setUTCMonth(earliest.getUTCMonth() - MAX_TREND_MONTHS + 1);
    const trendStart = new Date(Math.max(earliest.getTime() - BUSINESS_OFFSET_MS, windowFrom.getTime()));
    const months: MonthWindow[] = [];
    for (let cursor = businessMonthFloor(trendStart); cursor <= trendEnd; cursor = businessNextMonth(cursor)) {
      months.push({ key: businessMonthKey(cursor), start: cursor });
    }

    const monthExprCreated = sql<string>`to_char(
      ${demands.createdAt} at time zone 'Asia/Shanghai', 'YYYY-MM'
    )`;
    const monthExprClosed = sql<string>`to_char(
      ${demandStatusLogs.createdAt} at time zone 'Asia/Shanghai', 'YYYY-MM'
    )`;

    if (demandIds !== null && demandIds.length === 0) {
      return months.map(
        (month: MonthWindow): AnalyticsMonthlyPoint => ({
          month: month.key,
          created: 0,
          closed: 0,
        }),
      );
    }
    const [createdRows, closedRows] = await Promise.all([
      this.db
        .select({
          month: monthExprCreated,
          total: sql<number>`(count(*))::int`,
        })
        .from(demands)
        .where(
          and(
            gte(demands.createdAt, trendStart),
            lte(demands.createdAt, windowTo),
            ...(demandIds !== null ? [inArray(demands.id, demandIds)] : []),
          ),
        )
        .groupBy(sql`1`),
      this.db
        .select({
          month: monthExprClosed,
          total: sql<number>`(count(distinct ${demandStatusLogs.demandId}))::int`,
        })
        .from(demandStatusLogs)
        .where(
          and(
            eq(demandStatusLogs.toStatus, 'closed'),
            eq(demandStatusLogs.action, 'accept'),
            gte(demandStatusLogs.createdAt, trendStart),
            lte(demandStatusLogs.createdAt, windowTo),
            ...(demandIds !== null
              ? [inArray(demandStatusLogs.demandId, demandIds)]
              : []),
          ),
        )
        .groupBy(sql`1`),
    ]);

    const createdMap = new Map<string, number>();
    createdRows.forEach((row: MonthCountRow) => {
      createdMap.set(row.month, Number(row.total));
    });
    const closedMap = new Map<string, number>();
    closedRows.forEach((row: MonthCountRow) => {
      closedMap.set(row.month, Number(row.total));
    });

    return months.map(
      (month: MonthWindow): AnalyticsMonthlyPoint => ({
        month: month.key,
        created: createdMap.get(month.key) ?? 0,
        closed: closedMap.get(month.key) ?? 0,
      }),
    );
  }

  private mapStatusStats(rows: StatusAggregateRow[]): AnalyticsStatusCount[] {
    const result: AnalyticsStatusCount[] = [];
    rows.forEach((row: StatusAggregateRow) => {
      if (!isDemandStatus(row.status)) {
        this.logger.warn(`统计时跳过未知的需求状态：${row.status}`);
        return;
      }
      result.push({ status: row.status, count: Number(row.total) });
    });
    return result;
  }

  private mapPriorityStats(rows: PriorityAggregateRow[]): AnalyticsPriorityCount[] {
    const result: AnalyticsPriorityCount[] = [];
    rows.forEach((row: PriorityAggregateRow) => {
      if (!isDemandPriority(row.priority)) {
        this.logger.warn(`统计时跳过未知的需求优先级：${row.priority}`);
        return;
      }
      result.push({ priority: row.priority, count: Number(row.total) });
    });
    return result;
  }

  /** 批量回填执行人姓名/头像：null（查无此人）保留空字符串，不丢项不错位 */
  private async loadUserDisplays(
    userIds: string[],
  ): Promise<Map<string, AnalyticsUserDisplay>> {
    const result = new Map<string, AnalyticsUserDisplay>();
    const uniqueIds = Array.from(new Set(userIds));

    for (let start = 0; start < uniqueIds.length; start += BATCH_USER_SIZE) {
      const batch = uniqueIds.slice(start, start + BATCH_USER_SIZE);
      try {
        const users = await this.authService.listUsersByIds(batch);
        batch.forEach((id: string, index: number) => {
          const user = users[index];
          if (!user) return;
          const name = user.name?.zh_cn ?? user.name?.en_us ?? '';
          result.set(id, { name, avatar: user.avatar?.image?.large ?? '' });
        });
      } catch (error) {
        this.logger.error(
          '查询执行人姓名头像失败',
          error instanceof Error ? error.stack : String(error),
        );
        break;
      }
    }

    return result;
  }
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function businessMonthKey(date: Date): string {
  const shifted = new Date(date.getTime() + BUSINESS_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** 业务时区下任意时刻所在自然月的 1 号 00:00（返回 UTC 时刻） */
function businessMonthFloor(date: Date): Date {
  const shifted = new Date(date.getTime() + BUSINESS_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) - BUSINESS_OFFSET_MS,
  );
}

function businessNextMonth(date: Date): Date {
  const shifted = new Date(date.getTime() + BUSINESS_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 1) - BUSINESS_OFFSET_MS,
  );
}

/** 默认整个月，包含本月尚未到来的工作日。边界按上海时间校验。 */
function resolveWindow(query: AnalyticsDashboardQueryDto) {
  const from = query.from ?? `${(query.to ?? businessMonthKey(new Date())).slice(0, 7)}-01`;
  const windowFrom = new Date(`${from}T00:00:00+08:00`);
  const valid = (key: string, date: Date) => Number.isFinite(date.getTime())
    && new Date(date.getTime() + BUSINESS_OFFSET_MS).toISOString().slice(0, 10) === key;
  if (!valid(from, windowFrom)) throw new BadRequestException('起始日期无效');
  const to = query.to ?? new Date(businessNextMonth(windowFrom).getTime() - 1 + BUSINESS_OFFSET_MS)
    .toISOString().slice(0, 10);
  const windowTo = new Date(`${to}T23:59:59.999+08:00`);
  if (!valid(to, windowTo)) throw new BadRequestException('截止日期无效');
  if (from > to) throw new BadRequestException('起始日期不能晚于截止日期');
  const workdays = countWorkdaysInclusive(from, to);
  if (workdays === null) throw new BadRequestException('统计日期无效');
  return { windowFrom, windowTo, from, to, workdays };
}
