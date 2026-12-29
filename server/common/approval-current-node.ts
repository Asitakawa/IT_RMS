import { sql, type SQL } from 'drizzle-orm';
import { approvalTasks } from '@server/database/schema';

/** 待办口径：仅保留本需求当前最小 nodeOrder 的 pending 任务（同序并签任务全部保留）；外层查询须直接 from approvalTasks 本体 */
export const isCurrentPendingNode: SQL = sql`NOT EXISTS (
  SELECT 1 FROM approval_tasks p
  WHERE p.demand_id = ${approvalTasks.demandId}
    AND p.status = 'pending'
    AND p.node_order < ${approvalTasks.nodeOrder}
)`;
