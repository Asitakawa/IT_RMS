import { Logger } from '@nestjs/common';
import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import type { PermissionService } from '@lark-apaas/nestjs-authzpaas';
import {
  approvalTasks,
  demandExecutionLogs,
  demandExecutions,
  demandStatusLogs,
  demands,
} from '@server/database/schema';

const visibilityLogger = new Logger('DemandVisibility');

export interface DemandViewer {
  userId: string;
  roles?: string[];
}

export function isAdminRoles(roles: string[] | undefined): boolean {
  return (
    Array.isArray(roles) && (roles.includes('admin') || roles.includes('super_admin'))
  );
}

export async function resolveViewerRoles(
  roles: string[] | null | undefined,
  permissionService: PermissionService,
): Promise<string[]> {
  if (Array.isArray(roles)) return roles;
  try {
    const data = await permissionService.getUserPermissions({});
    return data?.roles ?? [];
  } catch (error) {
    visibilityLogger.warn(
      `回源用户角色失败，按普通用户处理：${JSON.stringify(error)}`,
    );
    return [];
  }
}

export function buildDemandVisibility(
  db: PostgresJsDatabase,
  userId: string,
): SQL {
  const approvalDemandIds = db
    .select({ id: approvalTasks.demandId })
    .from(approvalTasks)
    .where(eq(approvalTasks.approverUser, userId));
  const executionDemandIds = db
    .select({ id: demandExecutions.demandId })
    .from(demandExecutions)
    .where(eq(demandExecutions.assignee, userId));
  // 任务协作人：该需求下任一任务的协作人包含当前用户
  const executionCollaboratorDemandIds = db
    .select({ id: demandExecutions.demandId })
    .from(demandExecutions)
    .where(sql`ROW(${userId})::user_profile = ANY(${demandExecutions.collaborators})`);
  // 执行日志中被 @ 提及 / 被抄送的人
  const executionLogDemandIds = db
    .select({ id: demandExecutionLogs.demandId })
    .from(demandExecutionLogs)
    .where(
      sql`ROW(${userId})::user_profile = ANY(${demandExecutionLogs.mentionedUsers}) OR ROW(${userId})::user_profile = ANY(${demandExecutionLogs.ccUsers})`,
    );
  // 需求级抄送：demand_cc 状态日志的抄送人含当前用户
  const demandCcDemandIds = db
    .select({ id: demandStatusLogs.demandId })
    .from(demandStatusLogs)
    .where(
      and(
        eq(demandStatusLogs.action, 'demand_cc'),
        sql`ROW(${userId})::user_profile = ANY(${demandStatusLogs.ccUsers})`,
      ),
    );
  const visibility = or(
    eq(demands.submitter, userId),
    sql`ROW(${userId})::user_profile = ANY(${demands.collaborators})`,
    inArray(demands.id, approvalDemandIds),
    inArray(demands.id, executionDemandIds),
    inArray(demands.id, executionCollaboratorDemandIds),
    inArray(demands.id, executionLogDemandIds),
    inArray(demands.id, demandCcDemandIds),
  );
  // 各子条件恒非空，or 实际不会返回 undefined
  return visibility!;
}

export function applyDemandVisibility(
  db: PostgresJsDatabase,
  conditions: SQL[],
  viewer: DemandViewer,
  force = false,
): void {
  if (force || !isAdminRoles(viewer.roles)) {
    conditions.push(buildDemandVisibility(db, viewer.userId));
  }
}
