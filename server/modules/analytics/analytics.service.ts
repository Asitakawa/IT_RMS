import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AuthNPaasService,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, sql, type SQL } from 'drizzle-orm';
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
  AnalyticsDepartmentStat,
  AnalyticsMonthlyPoint,
  AnalyticsPriorityCount,
  AnalyticsRatingCount,
  AnalyticsStatusCount,
  DemandStatus,
  ManagedRole,
} from '@shared/api.interface';
import { countWorkdaysInclusive, WORK_HOURS_PER_DAY } from '@shared/workday-calendar';
import type { AnalyticsDashboardQueryDto } from './analytics.dto';
import { RoleManagerService } from '../role-manager/role-manager.service';

/** 业务时区固定 Asia/Shanghai（UTC+8），与 demands 模块口径一致；SQL 内直接写字面量，保证 GROUP BY 与 SELECT 表达式一致 */
const BUSINESS_OFFSET_MS = 8 * 3600_000;
/** 月度趋势窗口：近 12 个自然月（有 from/to 时对齐窗口，最多回溯 24 个月） */
const TREND_MONTHS = 12;
const MAX_TREND_MONTHS = 24;
/** 默认统计窗口：近 90 天 */
const DEFAULT_WINDOW_DAYS = 90;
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
  totalExecutions: number;
  estimatedWorkloadTotal: number;
  averageRating: number | null;
  ratedCount: number;
}

interface WorkloadRow {
  actualWorkloadTotal: number;
}

type AssigneeAggregateRow = {
  assigneeId: string;
  total: number;
  pending: number;
  inProgress: number;
  done: number;
  workload: number;
  /** avg() 返回 numeric，驱动侧为字符串；无完成任务时为 null */
  avgWorkHours: string | null;
};

interface AssigneeEstimateRow {
  assigneeId: string;
  demandId: string;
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
    const monthStart = businessMonthStart(0);
    const monthStartIso = monthStart.toISOString();
    const { windowFrom, windowTo } = resolveWindow(query);
    const demandWindow: SQL[] = [gte(demands.createdAt, windowFrom)];
    if (windowTo !== null) demandWindow.push(lte(demands.createdAt, windowTo));
    const demandWindowWhere = and(...demandWindow);
    const executionWindow: SQL[] = [gte(demandExecutions.createdAt, windowFrom)];
    if (windowTo !== null) executionWindow.push(lte(demandExecutions.createdAt, windowTo));
    const executionWindowWhere = and(...executionWindow);
    const mineOnly =
      query.scope === 'mine' && typeof viewerUserId === 'string' && viewerUserId.length > 0;
    const mineUserId = viewerUserId ?? '';
    const myAssigneeFilter = mineOnly
      ? sql`(${demandExecutions.assignee}).user_id = ${mineUserId}`
      : null;
    const executionScopeWhere = myAssigneeFilter
      ? and(executionWindowWhere, myAssigneeFilter)
      : executionWindowWhere;
    let myDemandIds: string[] | null = null;
    if (mineOnly) {
      const myRows = await this.db
        .selectDistinct({ demandId: demandExecutions.demandId })
        .from(demandExecutions)
        .where(executionScopeWhere);
      myDemandIds = myRows.map((row: { demandId: string }) => row.demandId);
      if (myDemandIds.length === 0) {
        return {
          kpi: {
            totalDemands: 0,
            monthCreated: 0,
            closedDemands: 0,
            totalExecutions: 0,
            estimatedWorkloadTotal: 0,
            actualWorkloadTotal: 0,
            spareWorkload: await this.buildSpareWorkload(query, 0, true),
            averageRating: null,
            ratedCount: 0,
          },
          assigneeStats: [],
          departmentStats: [],
          statusStats: [],
          priorityStats: [],
          monthlyTrend: await this.buildMonthlyTrend(windowFrom, windowTo, []),
          categoryStats: [],
          ratingDistribution: [],
        };
      }
    }
    const demandScopeWhere: SQL | undefined =
      mineOnly && myDemandIds !== null ? inArray(demands.id, myDemandIds) : demandWindowWhere;
    const activeStatusSql = sql.join(
      ACTIVE_DEMAND_STATUSES.map((status: DemandStatus) => sql`${status}`),
      sql`, `,
    );
    // 按大类聚合：挂小类的需求归入其大类（parent 名），挂大类/未分类保持原名
    const categoryNameExpr = sql<string>`coalesce(
      (SELECT pc.name FROM demand_categories pc WHERE pc.id = ${demandCategories.parentId}),
      ${demandCategories.name}, ${UNCATEGORIZED_NAME}::text
    )`;

    const workloadPromise: Promise<WorkloadRow[]> = mineOnly
      ? Promise.resolve([])
      : this.db
          .select({
            actualWorkloadTotal: sql<number>`(coalesce(sum(${demandExecutions.actualWorkdays}), 0))::int`,
          })
          .from(demandExecutions)
          .innerJoin(demands, eq(demandExecutions.demandId, demands.id))
          .where(and(demandWindowWhere, eq(demands.status, 'closed')));

    const [kpiRows, workloadRows, assigneeRows, estimateRows, departmentRows, statusRows, priorityRows, categoryRows, ratingRows] =
      await Promise.all([
        this.db
          .select({
            totalDemands: sql<number>`(count(*))::int`,
            monthCreated:
              sql<number>`(count(*) filter (where ${demands.createdAt} >= ${monthStartIso}::timestamptz))::int`,
            closedDemands:
              sql<number>`(count(*) filter (where ${demands.status} = 'closed'))::int`,
            estimatedWorkloadTotal:
              sql<number>`(coalesce(sum(${demands.estimatedWorkload}), 0))::int`,
            totalExecutions: sql<number>`(select (count(*))::int from ${demandExecutions} where ${executionScopeWhere})`,
            averageRating: sql<number | null>`(round(avg(${demands.rating}), 1))::float`,
            ratedCount: sql<number>`(count(${demands.rating}))::int`,
          })
          .from(demands)
          .where(demandScopeWhere),
        workloadPromise,
        this.db
          .select({
            assigneeId: sql<string>`(${demandExecutions.assignee}).user_id`,
            total: sql<number>`(count(*))::int`,
            pending:
              sql<number>`(count(*) filter (where ${demandExecutions.status} = 'pending'))::int`,
            inProgress:
              sql<number>`(count(*) filter (where ${demandExecutions.status} = 'in_progress'))::int`,
            done: sql<number>`(count(*) filter (where ${demandExecutions.status} = 'done'))::int`,
            workload: sql<number>`(coalesce(sum(${demandExecutions.actualWorkdays}), 0))::int`,
            avgWorkHours: sql<string | null>`avg(${demandExecutions.actualWorkdays})
              filter (where ${demandExecutions.status} = 'done')`,
          })
          .from(demandExecutions)
          .where(executionScopeWhere)
          .groupBy(sql`(${demandExecutions.assignee}).user_id`)
          .orderBy(desc(sql`count(*)`)),
        this.db
          .selectDistinct({
            assigneeId: sql<string>`(${demandExecutions.assignee}).user_id`,
            demandId: demandExecutions.demandId,
          })
          .from(demandExecutions)
          .where(executionScopeWhere),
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

    const [assigneeStats, monthlyTrend] = await Promise.all([
      this.buildAssigneeStats(assigneeRows, estimateRows),
      this.buildMonthlyTrend(windowFrom, windowTo, myDemandIds),
    ]);

    const kpiRow: KpiRow | undefined = kpiRows[0];
    const workloadRow: WorkloadRow | undefined = workloadRows[0];
    const estimatedWorkloadTotal = kpiRow?.estimatedWorkloadTotal ?? 0;
    const actualWorkloadTotal = mineOnly
      ? assigneeRows[0]?.workload ?? 0
      : workloadRow?.actualWorkloadTotal ?? 0;
    const spareWorkload = await this.buildSpareWorkload(
      query,
      actualWorkloadTotal,
      mineOnly,
    );
    const kpi = {
      totalDemands: kpiRow?.totalDemands ?? 0,
      monthCreated: kpiRow?.monthCreated ?? 0,
      closedDemands: kpiRow?.closedDemands ?? 0,
      totalExecutions: kpiRow?.totalExecutions ?? 0,
      estimatedWorkloadTotal,
      actualWorkloadTotal,
      spareWorkload,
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

  /** 空余工时：窗口工作日数×8×人数−实际；mine=1 人口径，all=角色管理成员去重数；窗口不全或人数不可得返回 null */
  private async buildSpareWorkload(
    query: AnalyticsDashboardQueryDto,
    actualWorkloadTotal: number,
    mineOnly: boolean,
  ): Promise<number | null> {
    if (typeof query.from !== 'string' || typeof query.to !== 'string') {
      return null;
    }
    const workdays = countWorkdaysInclusive(query.from, query.to);
    if (workdays === null) return null;
    let headcount = 1;
    if (!mineOnly) {
      const managedCount = await this.countManagedMembers();
      if (managedCount === null) return null;
      headcount = managedCount;
    }
    return workdays * WORK_HOURS_PER_DAY * headcount - actualWorkloadTotal;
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

  private async buildAssigneeStats(
    rows: AssigneeAggregateRow[],
    estimateRows: AssigneeEstimateRow[],
  ): Promise<AnalyticsAssigneeStat[]> {
    const demandIds = Array.from(
      new Set(estimateRows.map((row: AssigneeEstimateRow) => row.demandId)),
    );
    const demandWorkloads = new Map<string, number>();
    if (demandIds.length > 0) {
      const demandRows = await this.db
        .select({ id: demands.id, workload: demands.estimatedWorkload })
        .from(demands)
        .where(inArray(demands.id, demandIds));
      demandRows.forEach((row: { id: string; workload: number | null }) => {
        if (row.workload !== null) demandWorkloads.set(row.id, row.workload);
      });
    }
    const estimateByAssignee = new Map<string, number>();
    estimateRows.forEach((row: AssigneeEstimateRow) => {
      const workload = demandWorkloads.get(row.demandId);
      if (workload === undefined) return;
      estimateByAssignee.set(
        row.assigneeId,
        (estimateByAssignee.get(row.assigneeId) ?? 0) + workload,
      );
    });

    const users = await this.loadUserDisplays(
      rows.map((row: AssigneeAggregateRow) => row.assigneeId),
    );

    return rows.map((row: AssigneeAggregateRow): AnalyticsAssigneeStat => {
      const user = users.get(row.assigneeId);
      const avgWorkHoursRaw = row.avgWorkHours === null ? null : Number(row.avgWorkHours);
      const stat: AnalyticsAssigneeStat = {
        assigneeId: row.assigneeId,
        assigneeName: user?.name ?? '',
        total: row.total,
        pending: row.pending,
        inProgress: row.inProgress,
        done: row.done,
        doneRate: row.total > 0 ? roundOneDecimal((row.done / row.total) * 100) : 0,
        estimatedWorkload: estimateByAssignee.get(row.assigneeId) ?? 0,
        avgWorkHours:
          avgWorkHoursRaw !== null && Number.isFinite(avgWorkHoursRaw)
            ? roundOneDecimal(avgWorkHoursRaw)
            : null,
        actualWorkload: row.workload,
      };
      if (user && user.avatar) stat.avatar = user.avatar;
      return stat;
    });
  }

  private async buildMonthlyTrend(
    windowFrom: Date,
    windowTo: Date | null,
    demandIds: string[] | null,
  ): Promise<AnalyticsMonthlyPoint[]> {
    const nowShifted = new Date(Date.now() + BUSINESS_OFFSET_MS);
    const currentMonthStart = businessMonthStart(0);
    const earliestAllowed = businessMonthStart(-(MAX_TREND_MONTHS - 1));
    const rawStart = businessMonthFloor(windowFrom);
    const trendStart = rawStart < earliestAllowed ? earliestAllowed : rawStart;
    const trendStartFinal = trendStart < currentMonthStart ? trendStart : currentMonthStart;

    const endRef = windowTo !== null ? windowTo : nowShifted;
    const endMonth = businessMonthFloor(endRef);
    const trendEnd = endMonth < currentMonthStart ? endMonth : currentMonthStart;

    const months: MonthWindow[] = []
    for (let cursor = new Date(trendStartFinal); cursor <= trendEnd; cursor = businessNextMonth(cursor)) {
      months.push({ key: businessMonthKey(cursor), start: new Date(cursor) });
      if (months.length >= MAX_TREND_MONTHS) break;
    }
    if (months.length === 0) {
      months.push({ key: businessMonthKey(trendEnd), start: trendEnd });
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
    const trendWindow: SQL[] = [gte(demands.createdAt, trendStartFinal)];
    const [createdRows, closedRows] = await Promise.all([
      this.db
        .select({
          month: monthExprCreated,
          total: sql<number>`(count(*))::int`,
        })
        .from(demands)
        .where(
          and(
            ...trendWindow,
            ...(windowTo !== null ? [lte(demands.createdAt, windowTo)] : []),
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
            gte(demandStatusLogs.createdAt, trendStartFinal),
            ...(windowTo !== null ? [lte(demandStatusLogs.createdAt, windowTo)] : []),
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

/** 业务时区（UTC+8）下偏移 offsetMonths 个月的自然月 1 号 00:00（返回 UTC 时刻） */
function businessMonthStart(offsetMonths: number): Date {
  const shifted = new Date(Date.now() + BUSINESS_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + offsetMonths, 1) - BUSINESS_OFFSET_MS,
  );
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

/** 解析统计窗口：from 缺省近 90 天，to 缺省不限；返回 Date（Drizzle helper）与 ISO 字符串（raw SQL） */
function resolveWindow(query: AnalyticsDashboardQueryDto): {
  windowFrom: Date;
  windowTo: Date | null;
  windowToIso: string | null;
} {
  const nowShifted = new Date(Date.now() + BUSINESS_OFFSET_MS);
  const todayKey = nowShifted.toISOString().slice(0, 10);
  const windowTo = query.to ? new Date(`${query.to}T23:59:59.999+08:00`) : null;
  const windowToIso = query.to ? `${query.to}T23:59:59.999+08:00` : null;
  if (query.from) {
    return {
      windowFrom: new Date(`${query.from}T00:00:00+08:00`),
      windowTo,
      windowToIso,
    };
  }
  const windowFrom = new Date(
    new Date(`${todayKey}T00:00:00+08:00`).getTime() - (DEFAULT_WINDOW_DAYS - 1) * 86400_000,
  );
  return { windowFrom, windowTo, windowToIso };
}
