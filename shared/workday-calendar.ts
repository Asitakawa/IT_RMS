/** 每个工作日按 8 小时核算（前后端工时口径共用） */
export const WORK_HOURS_PER_DAY = 8;

/** 法定节假日数据来源：国务院办公厅当年放假安排通知；无数据年份自动回落「仅跳周六日」 */
const HOLIDAYS: Record<number, string[]> = {
  2026: [
    '2026-01-01', '2026-01-02', '2026-01-03',
    '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
    '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
    '2026-04-04', '2026-04-05', '2026-04-06',
    '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
    '2026-06-19', '2026-06-20', '2026-06-21',
    '2026-09-25', '2026-09-26', '2026-09-27',
    '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05',
    '2026-10-06', '2026-10-07',
  ],
  2027: [
    '2027-01-01', '2027-01-02', '2027-01-03',
    '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09',
    '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13',
    '2027-04-03', '2027-04-04', '2027-04-05',
    '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05',
    '2027-06-09',
    '2027-09-15',
    '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04', '2027-10-05',
    '2027-10-06', '2027-10-07',
  ],
};

/** 调休补班日：周末上班，算工作日 */
const MAKEUP_WORKDAYS: Record<number, string[]> = {
  2026: [
    '2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09',
    '2026-09-20', '2026-10-10',
  ],
  2027: ['2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09'],
};

const holidaySet: Set<string> = new Set(Object.values(HOLIDAYS).flat());
const makeupSet: Set<string> = new Set(Object.values(MAKEUP_WORKDAYS).flat());

/** 自动提醒不能把缺少调休日历的年份直接当成普通周。工时统计仍沿用原有回退规则。 */
export const calendarYears = Object.keys(HOLIDAYS)
  .map(Number)
  .filter(year => MAKEUP_WORKDAYS[year] !== undefined);

export const toDayKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseDate = (key: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (match === null) return null;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toDayKey(parsed) === key ? parsed : null;
};

/** 工作日判定：跳过周六日与法定节假日，调休补班日计入 */
export const isWorkday = (date: Date): boolean => {
  const key = toDayKey(date);
  if (makeupSet.has(key)) return true;
  if (holidaySet.has(key)) return false;
  const day = date.getDay();
  return day !== 0 && day !== 6;
};

/**
 * 统计日期区间（闭区间）内的工作日数。
 * 与计划上线估算共用同一套工作日日历（跳周六日与法定节假日、调休补班计入）；
 * 任一日期非法或起始晚于结束时返回 null。
 */
export const countWorkdaysInclusive = (
  from: string,
  to: string,
): number | null => {
  const start = parseDate(from);
  const end = parseDate(to);
  if (start === null || end === null) return null;
  if (start.getTime() > end.getTime()) return null;

  // 整周批量计数。按 UTC 日历日求天数，夏令时切换不会让某一天多算或漏算。
  const span = (Date.parse(to) - Date.parse(from)) / 86400_000 + 1;
  const weeks = Math.floor(span / 7);
  let workdays = weeks * 5;
  for (let i = 0; i < span % 7; i++) {
    const weekday = (start.getDay() + i) % 7;
    if (weekday !== 0 && weekday !== 6) workdays++;
  }
  for (const key of holidaySet) {
    if (key < from || key > to) continue;
    const day = new Date(key).getUTCDay();
    if (day !== 0 && day !== 6) workdays--;
  }
  for (const key of makeupSet) {
    if (key < from || key > to) continue;
    const day = new Date(key).getUTCDay();
    if (day === 0 || day === 6 || holidaySet.has(key)) workdays++;
  }
  return workdays;
};
