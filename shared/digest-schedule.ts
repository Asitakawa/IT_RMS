import { calendarYears, isWorkday, parseDate, toDayKey } from './workday-calendar';

const shanghai = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function digestClock(instant = new Date()) {
  const parts = shanghai.formatToParts(instant);
  const pick = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return {
    dateStr: `${pick('year')}-${pick('month')}-${pick('day')}`,
    minutes: Number(pick('hour')) * 60 + Number(pick('minute')),
  };
}

export function digestDay(key: string) {
  const date = parseDate(key);
  if (!date || !calendarYears.includes(date.getFullYear())) return 'missing_calendar';
  return isWorkday(date) ? 'workday' : 'rest_day';
}

export function digestTime(hour: number, minute: number) {
  return [hour, minute].map(n => String(n).padStart(2, '0')).join(':');
}

/** 按平台半小时轮询预览，过点仅在当天补发，跨日不追发。 */
export function nextDigestSlot(
  hour: number, minute: number, lastSentDate: string | null, now = digestClock(),
): string | null {
  const date = parseDate(now.dateStr);
  if (!date) return null;
  const target = hour * 60 + minute;
  for (let offset = 0; offset < 32; offset++, date.setDate(date.getDate() + 1)) {
    const key = toDayKey(date);
    const day = digestDay(key);
    if (day === 'missing_calendar') return null;
    if (day !== 'workday' || key === lastSentDate) continue;
    const slot = offset === 0 ? Math.max(target, Math.ceil(now.minutes / 30) * 30) : target;
    if (slot < 1440) return key + ' ' + digestTime(Math.floor(slot / 60), slot % 60);
  }
  return null;
}
