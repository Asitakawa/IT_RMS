/** 与数据库字段保持一致。actualWorkdays 的业务单位为小时，旧 estimatedWorkdays 为排期天数。 */
interface TaskPlan {
  id: string;
  round: number;
  status: string;
  estimatedHours?: number | null;
  actualWorkdays: number | null;
}

/** 整单先分到任务，再切月和筛人。计算过程使用百分之一小时，尾差按稳定的任务 ID 分配。 */
export function allocateTaskHours(total: number, tasks: TaskPlan[]) {
  const latest = tasks.reduce((n, task) => Math.max(n, task.round), 1);
  const sorted = [...tasks].sort((a, b) => a.id.localeCompare(b.id));
  const shares = new Map<string, number>();
  let left = total * 100;
  const distribute = (rows: TaskPlan[], weight: (row: TaskPlan) => number, limit = left) => {
    const sum = rows.reduce((n, row) => n + weight(row), 0);
    const units = Math.min(left, limit);
    let cumulative = 0;
    let previous = 0;
    for (const row of rows) {
      cumulative += weight(row);
      const through = sum ? Math.round(units * cumulative / sum) : 0;
      shares.set(row.id, (through - previous) / 100);
      previous = through;
    }
    left -= previous;
  };
  const actual = (task: TaskPlan) => task.actualWorkdays ?? 0;
  const planned = (task: TaskPlan) => task.estimatedHours ?? 0;
  const sumHours = (rows: TaskPlan[], value: (task: TaskPlan) => number) =>
    rows.reduce((n, row) => n + value(row), 0);

  // 返工只扣旧轮实报，旧轮的指定计划绝不带入新一轮。
  const previous = sorted.filter(row => row.round < latest && row.actualWorkdays != null);
  const spent = sumHours(previous, actual);
  distribute(previous, actual, spent * 100);
  const available = left / 100;
  const fixed = sorted.filter(row => row.round === latest && row.estimatedHours != null);
  const specified = sumHours(fixed, planned);
  distribute(fixed, planned, specified * 100);
  const automatic = sorted.filter(row => !shares.has(row.id));
  // 未指定个人计划时，已完成的实报先从自动分配池中扣除，防止继续占用相同份额。
  const pending = automatic.filter(row => row.status !== 'done' || row.actualWorkdays == null);
  if (pending.length) {
    const settled = automatic.filter(row => row.status === 'done' && row.actualWorkdays != null);
    distribute(settled, actual, sumHours(settled, actual) * 100);
    distribute(pending, () => 1);
  } else {
    distribute(automatic, () => 1);
  }
  const error = specified > available
    ? `指定工时合计 ${specified} 小时，超过本轮可分配的 ${available} 小时。请调整分工或整单预期。`
    : !automatic.length && specified < available && tasks.length
      ? `还有 ${available - specified} 小时未分配。请分完，或留空一项自动分配。`
      : null;
  return { shares, error, spent, available, specified, latest };
}
