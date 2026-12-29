import { countWorkdaysInclusive } from '@shared/workday-calendar';

/** 日期均为上海时区日历日。estimate 是整单工时，actual 是单条执行任务的实报工时。 */
export interface HourTask {
  demandId: string;
  assigneeId: string;
  demandStatus: string;
  status: string;
  start: string;
  end: string | null;
  completed: string | null;
  estimate: number | null;
  actual: number | null;
  round: number;
}

export interface HourTotals {
  estimated: number;
  actual: number;
  reserved: number;
  /** 窗口内已完成但缺少实报的执行任务数，其预估份额暂计入预留。 */
  unreported: number;
}

interface HourResult extends HourTotals {
  byAssignee: Map<string, HourTotals>;
  byDemand: Map<string, HourTotals>;
}

const SCALE = 100;
const empty = (): HourTotals => ({ estimated: 0, actual: 0, reserved: 0, unreported: 0 });

// 重做可能继承早于本轮起始日的旧截止日期；提前完工时则将实际消耗落在完工当日。
function ranges(row: HourTask) {
  const end = row.end && row.end >= row.start ? row.end : row.start;
  const actualEnd = row.completed ?? end;
  const actualStart = actualEnd < row.start ? actualEnd : row.start;
  return { end, actualStart, actualEnd };
}

/** 计划和实际任一时间段命中即保留任务，包括提前完成或延期跨月的任务。 */
export function matchesHourWindow(row: HourTask, from: string, to: string): boolean {
  const { end, actualStart, actualEnd } = ranges(row);
  return from <= to && (
    (row.start <= to && end >= from) ||
    (actualStart <= to && actualEnd >= from)
  );
}

/**
 * 工时以百分之一小时为单位。按截止日的累计份额作差，让相邻月份相加时尾差抵消。
 * 仅在窗口截断任务时查询共享工作日日历，整段仅含非工作日时归到最后一天。
 */
function windowShare(from: string, to: string) {
  const cache = new Map<string, number>();
  const days = (start: string, end: string): number => {
    const key = start + '/' + end;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const count = countWorkdaysInclusive(start, end) ?? 0;
    cache.set(key, count);
    return count;
  };
  return (units: number, start: string, end: string): number => {
    if (!units || start > to || end < from) return 0;
    if (from <= start && to >= end) return units;
    const total = days(start, end);
    if (!total) return to >= end ? units : 0;
    const before = from <= start ? 0 : total - days(from, end);
    const through = to >= end ? total : days(start, to);
    return Math.round(units * through / total) - Math.round(units * before / total);
  };
}

/** 整单只分配一次估时。返工前已报的工时先抵扣，余量在本轮任务及历史缺报任务间均分。 */
function allocateEstimate(tasks: HourTask[]): number[] {
  const total = (tasks[0].estimate ?? 0) * SCALE;
  const latest = tasks.reduce((max, row) => Math.max(max, row.round), 1);
  const previous = tasks.map(row =>
    row.round < latest && row.actual !== null ? row.actual * SCALE : null,
  );
  const spent = previous.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const used = Math.min(total, spent);
  const count = previous.filter(value => value === null).length;
  let reported = 0;
  let index = 0;
  return previous.map(value => {
    if (value === null) {
      const left = Math.round((total - used) * index / count);
      index += 1;
      return Math.round((total - used) * index / count) - left;
    }
    if (!spent) return 0;
    const left = Math.round(used * reported / spent);
    reported += value;
    return Math.round(used * reported / spent) - left;
  });
}

function bucket(map: Map<string, HourTotals>, key: string): HourTotals {
  const value = map.get(key);
  if (value) return value;
  const fresh = empty();
  map.set(key, fresh);
  return fresh;
}

/** 必须传入每个命中需求的所有执行任务，先按整单分工时，再按窗口与执行人筛选。 */
export function calculateHours(
  rows: HourTask[], from: string, to: string, mineId?: string,
): HourResult {
  const groups = new Map<string, HourTask[]>();
  for (const row of rows) {
    const group = groups.get(row.demandId);
    if (group) group.push(row);
    else groups.set(row.demandId, [row]);
  }
  const result: HourResult = { ...empty(), byAssignee: new Map(), byDemand: new Map() };
  const share = windowShare(from, to);
  for (const tasks of groups.values()) {
    // 同一任务在不同查询中拿到相同尾差，不能依赖数据库的返回顺序。
    tasks.sort((a, b) => a.round - b.round || a.assigneeId.localeCompare(b.assigneeId)
      || a.start.localeCompare(b.start) || (a.end ?? '').localeCompare(b.end ?? '')
      || (a.completed ?? '').localeCompare(b.completed ?? '') || (a.actual ?? -1) - (b.actual ?? -1));
    const portions = allocateEstimate(tasks);
    tasks.forEach((row, index) => {
      if (mineId !== undefined && mineId !== row.assigneeId) return;
      if (!matchesHourWindow(row, from, to)) return;
      const { end, actualStart, actualEnd } = ranges(row);
      const portion = portions[index];
      const reported = (row.actual ?? 0) * SCALE;
      const estimated = share(portion, row.start, end);
      const actual = share(reported, actualStart, actualEnd);
      const missing = row.status === 'done' && row.actual === null;
      const active = row.demandStatus === 'in_progress' || row.demandStatus === 'scheduled';
      let reserved = 0;
      if (missing) {
        reserved = share(portion, actualStart, actualEnd);
      } else if (row.status !== 'done' && active) {
        reserved = share(Math.max(0, portion - reported), row.start, end);
      }
      for (const target of [
        result, bucket(result.byDemand, row.demandId), bucket(result.byAssignee, row.assigneeId),
      ]) {
        target.estimated += estimated;
        target.actual += actual;
        target.reserved += reserved;
        if (missing && actualStart <= to && actualEnd >= from) target.unreported += 1;
      }
    });
  }
  for (const target of [result, ...result.byDemand.values(), ...result.byAssignee.values()]) {
    target.estimated /= SCALE;
    target.actual /= SCALE;
    target.reserved /= SCALE;
  }
  return result;
}
