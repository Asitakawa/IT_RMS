import { countWorkdaysInclusive, WORK_HOURS_PER_DAY } from '@shared/workday-calendar';

export { WORK_HOURS_PER_DAY, isWorkday } from '@shared/workday-calendar';

/** 排期内单人理论容量，仅供提示。业务日按北京时间计算。 */
export const calcPlannedWorkHours = (plannedLaunchDate: string): number | null => {
  if (!plannedLaunchDate) return null;
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  if (plannedLaunchDate < today) return 0;
  if (Date.parse(plannedLaunchDate) - Date.parse(today) > 730 * 86400_000) return null;
  const days = countWorkdaysInclusive(today, plannedLaunchDate);
  return days === null ? null : days * WORK_HOURS_PER_DAY;
};