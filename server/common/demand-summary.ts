import { BadRequestException } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import {
  approvalTasks,
  demandCategories,
  demandExecutions,
  demands,
} from '@server/database/schema';
import {
  isDemandPriority,
  isDemandStatus,
  type DemandPriority,
  type DemandStatus,
  type DemandSummary,
} from '@shared/api.interface';
import { computeDemandPermissions } from './demand-permissions';

const LEGACY_STATUS_MAP: Record<string, DemandStatus> = {
  pending_approval: 'new',
};

/** 使用该列集时须 .from(demands).leftJoin(demandCategories, eq(demands.categoryId, demandCategories.id)) */
export const demandSummaryColumns = {
  id: demands.id,
  demandNo: demands.demandNo,
  title: demands.title,
  categoryId: demands.categoryId,
  categoryName: sql<
    string | null
  >`coalesce((SELECT pc.name FROM demand_categories pc WHERE pc.id = ${demandCategories.parentId}) || ' / ' || ${demandCategories.name}, ${demandCategories.name})`,
  priority: demands.priority,
  expectedDate: demands.expectedDate,
  department: demands.department,
  departmentId: demands.departmentId,
  submitter: demands.submitter,
  status: demands.status,
  archived: demands.archived,
  rating: demands.rating,
  createdAt: demands.createdAt,
  updatedAt: demands.updatedAt,
};

export interface DemandSummaryRow {
  id: string;
  demandNo: string;
  title: string;
  categoryId: string | null;
  categoryName: string | null;
  priority: string;
  expectedDate: string | null;
  department: string;
  departmentId: string | null;
  submitter: string;
  status: string;
  archived: boolean;
  rating: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PendingNodeRef {
  nodeName: string;
  approverUser: string;
}

export interface DemandSummaryViewer {
  userId: string;
  roles?: string[];
}

interface PendingTaskRow {
  demandId: string;
  nodeOrder: number;
  nodeName: string;
  approverUser: string;
  approverType: string;
}

function toStatus(value: string): DemandStatus {
  if (isDemandStatus(value)) return value;
  const legacy = LEGACY_STATUS_MAP[value];
  if (legacy) return legacy;
  throw new BadRequestException(`未知的需求状态：${value}`);
}

function toPriority(value: string): DemandPriority {
  if (!isDemandPriority(value)) {
    throw new BadRequestException(`未知的需求优先级：${value}`);
  }
  return value;
}

export function mapDemandSummary(
  row: DemandSummaryRow,
  pendingNode: PendingNodeRef | null,
  evaluationAssigneeIds: string[],
  executionAssigneeIds: string[],
  viewer: DemandSummaryViewer,
): DemandSummary {
  const permissions = computeDemandPermissions({
    submitterId: row.submitter,
    status: row.status,
    archived: row.archived,
    viewerId: viewer.userId,
    viewerRoles: viewer.roles,
  });
  return {
    id: row.id,
    demandNo: row.demandNo,
    title: row.title,
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    priority: toPriority(row.priority),
    expectedDate: row.expectedDate,
    department: row.department,
    departmentId: row.departmentId,
    submitterId: row.submitter,
    status: toStatus(row.status),
    archived: row.archived,
    rating: row.rating,
    currentApprovalNodeName: pendingNode?.nodeName ?? null,
    currentNodeApproverId: pendingNode?.approverUser ?? null,
    evaluationAssigneeIds,
    executionAssigneeIds,
    canEdit: permissions.canEdit,
    canDelete: permissions.canDelete,
    canArchive: permissions.canArchive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function assembleDemandSummaries(
  db: PostgresJsDatabase,
  viewer: DemandSummaryViewer,
  rows: DemandSummaryRow[],
): Promise<DemandSummary[]> {
  if (rows.length === 0) return [];

  const demandIds: string[] = rows.map((row: DemandSummaryRow): string => row.id);
  const taskRows: PendingTaskRow[] = await db
    .select({
      demandId: approvalTasks.demandId,
      nodeOrder: approvalTasks.nodeOrder,
      nodeName: approvalTasks.nodeName,
      approverUser: approvalTasks.approverUser,
      approverType: approvalTasks.approverType,
    })
    .from(approvalTasks)
    .where(and(inArray(approvalTasks.demandId, demandIds), eq(approvalTasks.status, 'pending')))
    .orderBy(asc(approvalTasks.nodeOrder), asc(approvalTasks.createdAt));

  const executionRows: { demandId: string; assignee: string }[] = await db
    .select({ demandId: demandExecutions.demandId, assignee: demandExecutions.assignee })
    .from(demandExecutions)
    .where(inArray(demandExecutions.demandId, demandIds));
  const executionAssignees = new Map<string, Set<string>>();
  for (const execution of executionRows) {
    const ids = executionAssignees.get(execution.demandId) ?? new Set<string>();
    ids.add(execution.assignee);
    executionAssignees.set(execution.demandId, ids);
  }

  const currentNodes = new Map<string, PendingNodeRef>();
  const evaluationAssignees = new Map<string, Set<string>>();
  for (const task of taskRows) {
    if (!currentNodes.has(task.demandId)) {
      currentNodes.set(task.demandId, {
        nodeName: task.nodeName,
        approverUser: task.approverUser,
      });
    }
    if (task.approverType === 'evaluation') {
      const ids = evaluationAssignees.get(task.demandId) ?? new Set<string>();
      ids.add(task.approverUser);
      evaluationAssignees.set(task.demandId, ids);
    }
  }

  return rows.map(
    (row: DemandSummaryRow): DemandSummary =>
      mapDemandSummary(
        row,
        currentNodes.get(row.id) ?? null,
        Array.from(evaluationAssignees.get(row.id) ?? []),
        Array.from(executionAssignees.get(row.id) ?? []),
        viewer,
      ),
  );
}

export async function loadDemandSummary(
  db: PostgresJsDatabase,
  viewer: DemandSummaryViewer,
  id: string,
): Promise<DemandSummary | null> {
  const [row] = await db
    .select(demandSummaryColumns)
    .from(demands)
    .leftJoin(demandCategories, eq(demands.categoryId, demandCategories.id))
    .where(eq(demands.id, id))
    .limit(1);
  if (!row) return null;
  const summaries: DemandSummary[] = await assembleDemandSummaries(db, viewer, [row]);
  return summaries[0] ?? null;
}
