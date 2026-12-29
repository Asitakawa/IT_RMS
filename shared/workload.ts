/** All effort and capacity fields use hours, never elapsed days. */
export type EffortRow = {
  id: string;
  no: string;
  title: string;
  category: string;
  accepted: string;
  estimate: number | null;
  actual: number | null;
  reason: string | null;
  people: number;
  rounds: number;
  mode: string | null;
  owners: string[];
};
export type LoadItem = {
  id: string;
  no: string;
  title: string;
  due: string | null;
  remaining: number | null;
  progress: number;
  overdue: boolean;
  categoryId: string | null;
};
export type MemberLoad = {
  id: string;
  name: string;
  avatar?: string;
  /** 按执行任务创建日期选取，状态为当前值。实耗及平均只计完成且填报过工时的任务。 */
  tasks: {
    total: number;
    pending: number;
    inProgress: number;
    done: number;
    doneRate: number;
    actual: number | null;
    average: number | null;
  };
  items: LoadItem[];
  remaining: number;
  unknown: number;
  overdue: number;
  estimate: number;
  actual: number;
  samples: number;
  completed: number;
  reported: number;
};
export type EffortReport = {
  from: string;
  to: string;
  asOf: string;
  rows: EffortRow[];
  members: MemberLoad[];
  estimate: number;
  actual: number;
  paired: number;
  over: number;
  absoluteError: number | null;
  open: number;
  overdue: number;
  unknown: number;
};
export type DispatchInput = {
  categoryId?: string;
  hours?: number;
  start?: string;
  due?: string;
  demandId?: string;
};
export type DispatchCandidate = {
  id: string;
  name: string;
  defaultOwner: boolean;
  experience: number;
  open: number;
  overdue: number;
  remaining: number;
  unknown: number;
  balance: number | null;
  fit: 'fits' | 'over' | 'unknown';
};
export type DispatchAdvice = {
  sampleScope: 'category' | 'team' | 'none';
  samples: number;
  matched: number;
  meanError: number | null;
  medianRatio: number | null;
  categorySamples: number;
  typical: number | null;
  typicalEstimate: number | null;
  factor: number;
  forecast: number | null;
  capacity: number;
  start: string;
  deadline: string;
  today: string;
  candidates: DispatchCandidate[];
  suggestedId: string | null;
  unassigned: number;
  historyCount: number;
};
export const hoursText = (hours: number | null | undefined) =>
  hours == null ? '—' : Number(hours.toFixed(1)).toLocaleString('zh-CN') + ' h';
export const ratioText = (part: number, total: number) =>
  total > 0 ? (part / total).toFixed(2) + '×' : '—';
export const signedHours = (hours: number) => (hours > 0 ? '+' : '') + hoursText(hours);
export const MIN_CALIBRATION = 3;
export const DISPATCH_DAYS = 180;
