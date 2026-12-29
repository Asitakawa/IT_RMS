import dayjs from 'dayjs';

const WEEK_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

const buildGreetingWord = (hour: number): string => {
  if (hour >= 5 && hour < 11) return '早上好';
  if (hour >= 11 && hour < 13) return '中午好';
  if (hour >= 13 && hour < 18) return '下午好';
  if (hour >= 18 && hour < 23) return '晚上好';
  return '夜深了';
};

/** 时段问候，带名字时拼接称呼 */
export const buildGreeting = (viewerName: string | null | undefined): string => {
  const word: string = buildGreetingWord(dayjs().hour());
  return viewerName ? `${word}，${viewerName}` : word;
};

/** 中文短日期：11月18日 周三 */
export const formatCnDate = (now: dayjs.Dayjs): string =>
  `${now.format('M月D日')} ${WEEK_LABELS[now.day()]}`;
