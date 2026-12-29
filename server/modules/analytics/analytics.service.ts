import { BadRequestException, ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  AuthNPaasService,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, eq, or, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { demandCategories, demandExecutions, demands, demandStatusLogs } from '@server/database/schema';
import {
  DEMAND_PRIORITIES,
  DEMAND_STATUSES,
  type AnalyticsDashboardResult,
  type AnalyticsDepartmentStat,
} from '@shared/api.interface';
import { DISPATCH_DAYS, type DispatchAdvice } from '@shared/workload';
import { AdminConfigService } from '../admin-config/admin-config.service';
import type { AnalyticsDashboardQueryDto } from './analytics.dto';
import { advise, inWindow, report, type Job } from './workload';

const BATCH_USER_SIZE = 100;
type AnalyticsUserDisplay = { name: string; avatar: string };
const todayKey = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const offset = (day: string, days: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + days * 86400_000).toISOString().slice(0, 10);
const validDate = z.iso.date().refine((v) => v >= '1900-01-01' && v <= '9998-12-31');
const dispatchQuery = z
  .object({
    categoryId: z.uuid().optional(),
    demandId: z.uuid().optional(),
    hours: z.coerce.number().int().min(1).max(999).optional(),
    start: validDate.optional(),
    due: validDate.optional(),
  })
  .strict();

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly authService: AuthNPaasService,
    private readonly adminConfig: AdminConfigService,
  ) {}

  // 事件时间先按需求归并，避免一次退回或多名执行人把验收次数放大。
  private async jobs(from: string, to: string, includeCreated: boolean): Promise<Job[]> {
    const d = demands,
      t = demandExecutions,
      l = demandStatusLogs;
    const since = from + 'T00:00:00+08:00';
    const until = offset(to, 1) + 'T00:00:00+08:00';
    const last = this.db
      .select({
        key: l.demandId,
        day: sql<string>`to_char(max(${l.createdAt}) at time zone 'Asia/Shanghai','YYYY-MM-DD')`.as(
          'accepted_day',
        ),
      })
      .from(l)
      .where(and(eq(l.action, 'accept'), eq(l.toStatus, 'closed')))
      .groupBy(l.demandId)
      .as('last_accept');
    const data = await this.db
      .select({
        id: d.id,
        no: d.demandNo,
        title: d.title,
        categoryId: d.categoryId,
        category: sql<string>`coalesce((select pc.name from demand_categories pc where pc.id=${demandCategories.parentId}),${demandCategories.name},'未分类')`,
        department: d.department,
        departmentId: d.departmentId,
        status: d.status,
        priority: d.priority,
        mode: d.executionMode,
        estimate: d.estimatedWorkload,
        rating: d.rating,
        created: sql<string>`to_char(${d.createdAt} at time zone 'Asia/Shanghai','YYYY-MM-DD')`,
        accepted: last.day,
        due: d.plannedLaunchDate,
        archived: d.archived,
        user: sql<string | null>`(${t.assignee}).user_id`,
        taskCreated: sql<
          string | null
        >`to_char(${t.createdAt} at time zone 'Asia/Shanghai','YYYY-MM-DD')`,
        taskState: t.status,
        progress: t.progress,
        actual: t.actualWorkdays,
        taskDue: t.planEnd,
      })
      .from(d)
      .leftJoin(last, eq(last.key, d.id))
      .leftJoin(demandCategories, eq(d.categoryId, demandCategories.id))
      .leftJoin(t, eq(t.demandId, d.id))
      .where(
        or(
          includeCreated
            ? or(
                sql`${d.createdAt} >= ${since}::timestamptz and ${d.createdAt} < ${until}::timestamptz`,
                sql`${t.createdAt} >= ${since}::timestamptz and ${t.createdAt} < ${until}::timestamptz`,
              )
            : undefined,
          and(eq(d.status, 'closed'), sql`${last.day} between ${from} and ${to}`),
          and(eq(d.archived, false), inArray(d.status, ['scheduled', 'in_progress'])),
        ),
      );
    const map = new Map<string, Job>();
    for (const { user, taskCreated, taskState, progress, actual, taskDue, ...row } of data) {
      if (!map.has(row.id)) map.set(row.id, { ...row, tasks: [] });
      if (user && taskState)
        map.get(row.id)!.tasks.push({
          user,
          created: taskCreated,
          status: taskState,
          progress: progress ?? 0,
          actual,
          due: taskDue,
        });
    }
    return [...map.values()];
  }

  async dispatch(query: Record<string, unknown>): Promise<DispatchAdvice> {
    const parsed = dispatchQuery.safeParse(query);
    if (!parsed.success) throw new BadRequestException('请核对分类、日期及预期工时（1–999 小时整数）');
    const input = parsed.data;
    const today = todayKey();
    const from = offset(today, 1 - DISPATCH_DAYS);
    const start = input.start && input.start > today ? input.start : today;
    if (start > offset(today, 730)) throw new BadRequestException('开始日期须在两年内');
    const deadline = input.due ?? offset(start, 6);
    if (deadline > offset(start, 730) || (input.start && deadline < input.start))
      throw new BadRequestException('请核对排期，试算最长两年');
    const [jobs, owner] = await Promise.all([
      this.jobs(from, today, false),
      this.adminConfig.resolveDefaultAssignee(input.categoryId ?? null),
    ]);
    const advice = advise(jobs, input, from, today, deadline, owner);
    const displays = await this.loadUserDisplays(advice.candidates.map((c) => c.id));
    for (const c of advice.candidates) c.name = displays.get(c.id)?.name ?? '';
    if (advice.suggestedId && !displays.get(advice.suggestedId)?.name) advice.suggestedId = null;
    return advice;
  }

  async dashboard(
    query: AnalyticsDashboardQueryDto,
    viewerUserId?: string,
  ): Promise<AnalyticsDashboardResult> {
    if (query.scope === 'mine' && !viewerUserId) throw new ForbiddenException('请重新登录');
    const viewer = query.scope === 'mine' ? viewerUserId : undefined;
    const today = todayKey();
    const to = query.to ?? today;
    if (!validDate.safeParse(to).success) throw new BadRequestException('截止日期无效');
    const from = query.from ?? offset(to, -89);
    if (!validDate.safeParse(from).success || from > to || to > offset(from, 3653))
      throw new BadRequestException('请检查日期顺序，单次最多查看十年');
    const jobs = (await this.jobs(from, to, true)).filter(
      (j) => !viewer || j.tasks.some((t) => t.user === viewer),
    );
    const effort = report(jobs, from, to, today, viewer);
    const displays = await this.loadUserDisplays(effort.members.map((m) => m.id));
    const assigneeStats = effort.members.map((m) => {
      const user = displays.get(m.id);
      m.name = user?.name ?? '';
      m.avatar = user?.avatar;
      const { total, pending, inProgress, done, doneRate, actual, average } = m.tasks;
      return {
        assigneeId: m.id,
        assigneeName: m.name,
        avatar: m.avatar,
        total,
        pending,
        inProgress,
        done,
        doneRate,
        estimatedWorkload: m.estimate,
        actualWorkload: actual,
        avgWorkHours: average,
      };
    });
    const created = jobs.filter((j) => inWindow(j.created, from, to));
    const ratings = created.map((j) => j.rating).filter((r): r is number => r != null);
    const categories = new Map<string, number>();
    const departments = new Map<string, AnalyticsDepartmentStat>();
    for (const job of created) {
      categories.set(job.category, (categories.get(job.category) ?? 0) + 1);
      const key = job.departmentId ?? job.department;
      const stat = departments.get(key) ?? {
        department: job.department,
        total: 0,
        active: 0,
        rejected: 0,
        cancelled: 0,
        closed: 0,
      };
      stat.total++;
      if (job.status === 'closed') stat.closed++;
      else if (job.status === 'rejected' || job.status === 'declined') stat.rejected++;
      else if (job.status === 'cancelled') stat.cancelled++;
      else stat.active++;
      departments.set(key, stat);
    }
    const monthlyTrend: AnalyticsDashboardResult['monthlyTrend'] = [];
    for (
      let month = from.slice(0, 7);
      month <= to.slice(0, 7);
      month = offset(month + '-01', 32).slice(0, 7)
    ) {
      monthlyTrend.push({
        month,
        created: created.filter((j) => j.created.startsWith(month)).length,
        closed: effort.rows.filter((j) => j.accepted.startsWith(month)).length,
      });
    }
    return {
      effort,
      assigneeStats,
      monthlyTrend,
      kpi: {
        totalDemands: created.length,
        monthCreated: created.filter((j) => j.created.startsWith(today.slice(0, 7))).length,
        closedDemands: effort.rows.length,
        totalExecutions: effort.members.reduce((n, m) => n + m.tasks.total, 0),
        estimatedWorkloadTotal: effort.estimate,
        actualWorkloadTotal: effort.actual,
        spareWorkload: null,
        averageRating: ratings.length
          ? Math.round((ratings.reduce((s, v) => s + v, 0) * 10) / ratings.length) / 10
          : null,
        ratedCount: ratings.length,
      },
      ratingDistribution: Array.from({ length: 10 }, (_, i) => ({
        score: i + 1,
        count: ratings.filter((r) => r === i + 1).length,
      })),
      departmentStats: [...departments.values()].sort((a, b) => b.total - a.total),
      categoryStats: [...categories]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      statusStats: DEMAND_STATUSES.map((status) => ({
        status,
        count: created.filter((j) => j.status === status).length,
      })).filter((s) => s.count),
      priorityStats: DEMAND_PRIORITIES.map((priority) => ({
        priority,
        count: created.filter((j) => j.priority === priority).length,
      })).filter((s) => s.count),
    };
  }

  private async loadUserDisplays(userIds: string[]): Promise<Map<string, AnalyticsUserDisplay>> {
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
