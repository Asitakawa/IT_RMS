import type { PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, eq } from 'drizzle-orm';
import { demandExecutions as e, demandStatusLogs as logs } from '@server/database/schema';

type Transaction = Parameters<Parameters<PostgresJsDatabase['transaction']>[0]>[0];

/** 调用方已锁需求。已完成任务也要读取，避免遗漏其计划份额或返工前的实报。 */
export async function lockExecutionPlan(tx: Transaction, demandId: string) {
  const tasks = await tx.select({
    id: e.id, assignee: e.assignee, status: e.status, taskTitle: e.taskTitle,
    planStart: e.planStart, planEnd: e.planEnd, createdAt: e.createdAt,
    actualWorkdays: e.actualWorkdays, estimatedHours: e.estimatedHours,
  }).from(e).where(eq(e.demandId, demandId)).for('update', { noWait: true });
  const rejections = await tx.select({ createdAt: logs.createdAt }).from(logs)
    .where(and(eq(logs.demandId, demandId), eq(logs.action, 'accept_rejected')))
    .orderBy(asc(logs.createdAt));
  return tasks.map(task => ({
    ...task,
    round: 1 + rejections.filter(log => log.createdAt <= task.createdAt).length,
  }));
}
