import { countWorkdaysInclusive, WORK_HOURS_PER_DAY } from '@shared/workday-calendar';
import {
  MIN_CALIBRATION,
  type EffortReport,
  type EffortRow,
  type MemberLoad,
  type DispatchAdvice,
  type DispatchCandidate,
  type DispatchInput,
} from '@shared/workload';

export type Job = {
  id: string;
  no: string;
  title: string;
  categoryId: string | null;
  category: string;
  department: string;
  departmentId?: string | null;
  status: string;
  priority: string;
  mode: string | null;
  estimate: number | null;
  rating: number | null;
  created: string;
  accepted: string | null;
  due: string | null;
  archived: boolean;
  tasks: {
    user: string;
    created: string | null;
    status: string;
    progress: number;
    actual: number | null;
    due: string | null;
  }[];
};
const owners = (job: Job) => [...new Set(job.tasks.map((t) => t.user))].sort();
const round = (value: number) => Math.round(value * 100) / 100;
const active = (job: Job) => job.status === 'in_progress' && !job.archived;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};
export const inWindow = (key: string | null, from: string, to: string) =>
  !!key && key >= from && key <= to;
function reasonFor(job: Job) {
  if (!job.estimate || job.estimate <= 0) return '缺预估';
  if (!job.tasks.length) return '缺执行记录';
  if (job.tasks.some((t) => t.status !== 'done')) return '任务未完成';
  if (job.tasks.some((t) => t.actual == null || t.actual < 0)) return '缺实耗';
  if (owners(job).some((id) => actualFor(job, id) === 0)) return '零实耗';
  return null;
}
function actualFor(job: Job, id?: string) {
  const entries = id ? job.tasks.filter((t) => t.user === id) : job.tasks;
  if (!entries.length || entries.some((t) => t.actual == null || t.status !== 'done')) return null;
  return entries.reduce((sum, t) => sum + (t.actual ?? 0), 0);
}
// Allocate tenths deterministically so the shares still sum to the original budget.
function share(job: Job, id: string, ids: string[]) {
  if (!job.estimate || !ids.length) return null;
  const units = job.estimate * 10;
  return (Math.floor(units / ids.length) + (ids.indexOf(id) < units % ids.length ? 1 : 0)) / 10;
}
function blankMember(id: string): MemberLoad {
  return {
    id,
    name: '',
    tasks: { total: 0, pending: 0, inProgress: 0, done: 0, doneRate: 0, actual: null, average: null },
    items: [],
    remaining: 0,
    unknown: 0,
    overdue: 0,
    estimate: 0,
    actual: 0,
    samples: 0,
    completed: 0,
    reported: 0,
  };
}

export function report(
  jobs: Job[],
  from: string,
  to: string,
  asOf: string,
  viewer?: string,
): EffortReport {
  const staff = new Map<string, MemberLoad>();
  const reportedTasks = new Map<string, number>();
  const rows: EffortRow[] = [];
  const member = (id: string) => {
    if (!staff.has(id)) staff.set(id, blankMember(id));
    return staff.get(id)!;
  };
  let estimate = 0,
    actual = 0,
    paired = 0,
    over = 0,
    absolute = 0,
    open = 0,
    overdue = 0,
    unknown = 0;
  for (const job of jobs) {
    const ids = owners(job);
    if (viewer && !ids.includes(viewer)) continue;
    const eligible = viewer ? [viewer] : ids;
    // 任务按创建日逐条计数。验收和当前负荷分别在下方按需求与分工汇总。
    for (const task of job.tasks) {
      if ((viewer && task.user !== viewer) || !inWindow(task.created, from, to)) continue;
      const stats = member(task.user).tasks;
      stats.total++;
      if (task.status === 'pending') stats.pending++;
      if (task.status === 'in_progress') stats.inProgress++;
      if (task.status === 'done') {
        stats.done++;
        if (task.actual != null && task.actual >= 0) {
          stats.actual = (stats.actual ?? 0) + task.actual;
          reportedTasks.set(task.user, (reportedTasks.get(task.user) ?? 0) + 1);
        }
      }
    }
    if (job.status === 'closed' && inWindow(job.accepted, from, to)) {
      const planned = viewer ? share(job, viewer, ids) : job.estimate;
      const hours = actualFor(job, viewer);
      const reason = reasonFor(job) ?? (!planned ? '缺预估' : hours === 0 ? '零实耗' : null);
      rows.push({
        id: job.id,
        no: job.no,
        title: job.title,
        category: job.category,
        accepted: job.accepted!,
        estimate: planned,
        actual: hours,
        reason,
        people: ids.length,
        rounds: job.tasks.length,
        mode: job.mode,
        owners: eligible,
      });
      if (!reason && planned && hours != null) {
        estimate += planned;
        actual += hours;
        paired++;
        absolute += Math.abs(hours - planned);
        if (hours > planned) over++;
      }
      for (const id of eligible) {
        const person = member(id);
        const spent = actualFor(job, id);
        person.completed++;
        person.reported += spent ?? 0;
        if (reason || spent == null) continue;
        person.samples++;
        person.estimate += share(job, id, ids) ?? 0;
        person.actual += spent;
      }
    }
    if (!active(job)) continue;
    for (const id of eligible) {
      const own = job.tasks.filter(
        (t) => t.user === id && ['in_progress', 'pending'].includes(t.status),
      );
      if (!own.length) continue;
      const person = member(id);
      const due = [job.due, ...own.map((t) => t.due)].filter((v): v is string => !!v).sort()[0] ?? null;
      const progress =
        own.reduce((n, t) => n + Math.max(0, Math.min(100, t.progress ?? 0)), 0) / own.length;
      const budget = share(job, id, ids);
      const remaining =
        budget == null
          ? null
          : Math.max(0.1, Math.ceil((Math.round(budget * 10) * (100 - progress)) / 100 - 1e-9) / 10);
      const late = !!due && due < asOf;
      person.items.push({
        id: job.id,
        no: job.no,
        title: job.title,
        categoryId: job.categoryId,
        due,
        remaining,
        progress: Math.round(progress),
        overdue: late,
      });
      person.remaining += remaining ?? 0;
      open++;
      if (late) {
        person.overdue++;
        overdue++;
      }
      if (remaining === null) {
        person.unknown++;
        unknown++;
      }
    }
  }
  for (const person of staff.values()) {
    const stats = person.tasks;
    const filled = reportedTasks.get(person.id) ?? 0;
    stats.doneRate = stats.total ? Math.round((stats.done / stats.total) * 1000) / 10 : 0;
    stats.average =
      filled && stats.actual != null ? Math.round((stats.actual / filled) * 10) / 10 : null;
    person.estimate = round(person.estimate);
    person.remaining = round(person.remaining);
    person.items.sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));
  }
  rows.sort((a, b) => b.accepted.localeCompare(a.accepted) || a.no.localeCompare(b.no));
  return {
    from,
    to,
    asOf,
    rows,
    members: [...staff.values()].sort((a, b) => b.remaining - a.remaining || b.overdue - a.overdue),
    estimate: round(estimate),
    actual,
    paired,
    over,
    absoluteError: estimate ? round((absolute / estimate) * 100) : null,
    open,
    overdue,
    unknown,
  };
}

/** Completion dates define the calibration cohort. All active work counts, regardless of its start date. */
export function advise(
  jobs: Job[],
  input: DispatchInput,
  from: string,
  today: string,
  deadline: string,
  defaultOwner: string | null,
): DispatchAdvice {
  const cohort = jobs.filter((j) => j.id !== input.demandId);
  const history = cohort.filter(
    (j) =>
      j.status === 'closed' &&
      j.mode === 'internal' &&
      inWindow(j.accepted, from, today) &&
      owners(j).length === 1 &&
      !reasonFor(j) &&
      (actualFor(j) ?? 0) > 0,
  );
  const same = history.filter((j) => !!input.categoryId && j.categoryId === input.categoryId);
  const base = same.length >= MIN_CALIBRATION ? same : history.length >= MIN_CALIBRATION ? history : [];
  const sampleScope = !base.length ? 'none' : base === same ? 'category' : 'team';
  const typical = same.length >= MIN_CALIBRATION ? median(same.map((j) => actualFor(j)!)) : null;
  // Only the original estimates can serve as an input to the ratio adjustment.
  const typicalEstimate = same.length >= MIN_CALIBRATION ? median(same.map((j) => j.estimate!)) : null;
  // Shrink towards 1 with five neutral observations. Cap influence of very large estimation errors.
  const observed = base.length ? median(base.map((j) => actualFor(j)! / j.estimate!)) : 1;
  const factor = round(
    1 + ((Math.min(2, Math.max(0.5, observed)) - 1) * base.length) / (base.length + 5),
  );
  const forecast = input.hours ? Math.ceil((input.hours * Math.round(factor * 100)) / 10) / 10 : null;
  const start = input.start && input.start > today ? input.start : today;
  const capacity = (countWorkdaysInclusive(start, deadline) ?? 0) * WORK_HOURS_PER_DAY;
  const load = new Map(report(cohort.filter(active), from, today, today).members.map((m) => [m.id, m]));
  const experience = new Map<string, number>();
  for (const j of same) {
    const id = j.tasks[0].user;
    experience.set(id, (experience.get(id) ?? 0) + 1);
  }
  const ids = new Set<string>();
  if (defaultOwner) ids.add(defaultOwner);
  for (const j of cohort) {
    if (
      j.mode !== 'internal' ||
      !(active(j) || (j.status === 'closed' && inWindow(j.accepted, from, today)))
    )
      continue;
    for (const id of owners(j)) ids.add(id);
  }
  const candidates: DispatchCandidate[] = [...ids].map((id): DispatchCandidate => {
    const person = load.get(id) ?? blankMember(id);
    const balance =
      person.unknown || forecast == null ? null : round(capacity - person.remaining - forecast);
    return {
      id,
      name: '',
      defaultOwner: id === defaultOwner,
      experience: experience.get(id) ?? 0,
      open: person.items.length,
      overdue: person.overdue,
      remaining: person.remaining,
      unknown: person.unknown,
      balance,
      fit: balance == null ? 'unknown' : balance >= 0 ? 'fits' : 'over',
    };
  });
  const rank = { fits: 0, unknown: 1, over: 2 };
  const matches = (c: DispatchCandidate) => c.defaultOwner || c.experience > 0;
  candidates.sort(
    (a, b) =>
      Number(matches(b)) - Number(matches(a)) ||
      rank[a.fit] - rank[b.fit] ||
      a.overdue - b.overdue ||
      Number(b.defaultOwner) - Number(a.defaultOwner) ||
      a.remaining - b.remaining ||
      b.experience - a.experience ||
      a.id.localeCompare(b.id),
  );
  const best = candidates.find((c) => matches(c) && c.fit === 'fits' && !c.overdue);
  return {
    sampleScope,
    samples: base.length,
    matched: base.filter((j) => actualFor(j) === j.estimate).length,
    meanError: base.length
      ? round(base.reduce((n, j) => n + Math.abs(actualFor(j)! - j.estimate!), 0) / base.length)
      : null,
    medianRatio: base.length ? round(observed) : null,
    categorySamples: same.length,
    typical,
    typicalEstimate,
    factor,
    forecast,
    capacity,
    start,
    deadline,
    today,
    historyCount: history.length,
    candidates,
    suggestedId: best?.id ?? null,
    unassigned: cohort.filter(
      (j) => !j.archived && (j.status === 'scheduled' || active(j)) && !j.tasks.length,
    ).length,
  };
}
