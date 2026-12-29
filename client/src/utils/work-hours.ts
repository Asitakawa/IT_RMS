import {
  WORK_HOURS_PER_DAY,
  isWorkday,
  parseDate,
  toDayKey,
} from '@shared/workday-calendar';

export { WORK_HOURS_PER_DAY, isWorkday } from '@shared/workday-calendar';

/**
 * 按计划上线日期估算预期工时（小时）。
 * 起点今天、终点计划上线日（均含当日），工作日数 × 8，封顶 999；
 * 区间内无任何工作日时按 8 小时兜底；上线日在今天之前返回 null（不自动填）。
 */
export const calcPlannedWorkHours = (plannedLaunchDate: string): number | null => {
  const launch = parseDate(plannedLaunchDate);
  if (launch === null) return null;
  const today = parseDate(toDayKey(new Date()));
  if (today === null) return null;
  if (launch.getTime() < today.getTime()) return null;

  let workdays = 0;
  const cursor = new Date(today);
  while (cursor.getTime() <= launch.getTime()) {
    if (isWorkday(cursor)) workdays += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  if (workdays === 0) {
    return WORK_HOURS_PER_DAY;
  }
  return Math.min(workdays * WORK_HOURS_PER_DAY, 999);
};
