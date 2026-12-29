import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Timer } from 'lucide-react';
import { TeamSummary } from './TeamSummary';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { WORK_HOURS_PER_DAY } from '@shared/workday-calendar';
import { hoursText, signedHours, ratioText, type EffortReport } from '@shared/workload';

const days = (hours: number) => Number((hours / WORK_HOURS_PER_DAY).toFixed(2)) + ' 人日';
const percent = (value: number, total: number) =>
  total > 0 ? Math.round((value / total) * 100) + '%' : '—';
const link = (id: string) => '/manage/demands/' + id;

function Comparison({ data: d, mine }: { data: EffortReport; mine: boolean }) {
  const peak = Math.max(d.estimate, d.actual, 1);
  const gap = d.actual - d.estimate;
  return (
    <Card className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Timer className="size-5 text-violet" />
          验收工时对照
        </h2>
        <span className="tnum text-xs text-muted-foreground">
          {d.from} 至 {d.to}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <strong className="tnum text-4xl tracking-tight text-violet">
          {ratioText(d.actual, d.estimate)}
        </strong>
        <div className="text-sm">
          实际 / 预期
          <p className="mt-1 text-xs text-muted-foreground">
            {d.paired
              ? `比预期${gap === 0 ? '无增减' : (gap > 0 ? '多用 ' : '少用 ') + hoursText(Math.abs(gap))}`
              : '暂无可对照的验收单'}
          </p>
        </div>
      </div>
      <div className="space-y-3">
        {(['预期', '实际'] as const).map((label, index) => {
          const value = index ? d.actual : d.estimate;
          return (
            <div key={label}>
              <div className="mb-1.5 flex items-baseline gap-2 text-sm">
                {label}
                <span className="tnum ml-auto font-semibold">{d.paired ? hoursText(value) : '—'}</span>
                <span className="tnum min-w-20 text-right text-xs text-muted-foreground">
                  {d.paired ? days(value) : '—'}
                </span>
              </div>
              <div className="h-2 rounded-full bg-secondary">
                <div
                  className={index ? 'h-full rounded bg-primary' : 'h-full rounded bg-primary/35'}
                  style={{ width: percent(value, peak) }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-auto grid grid-cols-3 gap-2 border-t pt-4">
        {[
          ['有效 / 验收', d.paired + ' / ' + d.rows.length],
          ['超预期', d.over + ' 单'],
          ['绝对偏差率', d.absoluteError == null ? '—' : d.absoluteError + '%'],
        ].map(([title, value]) => (
          <div key={title}>
            <p className="text-xs text-muted-foreground">{title}</p>
            <p className="tnum mt-1 text-lg font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <details className="text-xs leading-5 text-muted-foreground">
        <summary className="cursor-pointer">统计口径 · 1 人日 = {WORK_HOURS_PER_DAY} 小时</summary>
        <p className="mt-1">
          按北京时间最终验收日统计，取同批可对照需求。
          {mine
            ? '个人预期按执行人数均分，实际只累计本人填报。'
            : '整单预期只记一次，实际累计所有执行人的工时，含返工。'}
          缺预估、实耗不全、有人累计零工时或任务未完成时整单单列。绝对偏差率是逐单差额绝对值之和除以预期合计，避免高估和低估相互抵消。
        </p>
      </details>
    </Card>
  );
}

const filters = ['全部', '超预期', '待补数据'] as const;
function Records({ data: d }: { data: EffortReport }) {
  const [filter, setFilter] = useState<string>('全部');
  const [limit, setLimit] = useState(12);
  const rows = d.rows.filter(
    (r) =>
      filter === '全部' || (filter === '待补数据' ? !!r.reason : !r.reason && r.actual! > r.estimate!),
  );
  const names = new Map(d.members.map((m) => [m.id, m.name || '姓名暂不可用']));
  const counts = [d.rows.length, d.over, d.rows.length - d.paired];
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">逐单核对</h2>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="验收单筛选">
          {filters.map((f, i) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? 'secondary' : 'ghost'}
              aria-pressed={filter === f}
              className="px-2 text-xs"
              onClick={() => {
                setFilter(f);
                setLimit(12);
              }}
            >
              {f} {counts[i]}
            </Button>
          ))}
        </div>
      </header>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[690px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                {['需求 / 执行人', '验收日', '预期', '实际', '实际 − 预期', '实际 / 预期'].map(
                  (title, i) => (
                    <th key={title} className={'px-2 py-3 font-medium ' + (i > 1 ? 'text-right' : '')}>
                      {title}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((r) => {
                const delta = r.reason ? null : r.actual! - r.estimate!;
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted">
                    <td className="max-w-72 px-2 py-3">
                      <Link
                        className="block truncate font-medium hover:text-violet hover:underline"
                        title={r.title}
                        to={link(r.id)}
                      >
                        {r.title}
                      </Link>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {r.no} · {r.owners.map((id) => names.get(id)).join('、') || '无执行人'}
                        {r.mode === 'external' ? ' · 外包' : ''}
                        {r.people > 1 ? ' · 多人协作' : ''}
                        {r.rounds > r.people ? ' · 含多次执行' : ''}
                      </p>
                    </td>
                    <td className="tnum px-2 text-xs">{r.accepted}</td>
                    <td className="tnum px-2 text-right">{hoursText(r.estimate)}</td>
                    <td className="tnum px-2 text-right">{hoursText(r.actual)}</td>
                    <td
                      className={
                        'tnum px-2 text-right ' + (delta != null && delta > 0 ? 'text-destructive' : '')
                      }
                    >
                      {delta == null ? '—' : signedHours(delta)}
                    </td>
                    <td className="tnum px-2 text-right">
                      {r.reason ? (
                        <span className="rounded bg-muted px-1.5 py-1 text-xs">{r.reason}</span>
                      ) : (
                        ratioText(r.actual!, r.estimate!)
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-md bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
          {d.rows.length ? '当前筛选没有匹配记录' : '区间内暂无验收单，可切换统计范围。'}
        </p>
      )}
      {rows.length > limit && (
        <Button variant="ghost" onClick={() => setLimit(limit + 24)}>
          加载更多 · 已显示 {limit} / {rows.length}
        </Button>
      )}
    </Card>
  );
}
export function EffortBoard({
  data,
  mine,
  onTrial,
}: {
  data: EffortReport;
  mine: boolean;
  onTrial: () => void;
}) {
  return (
    <div className="@container space-y-5">
      <TeamSummary data={data} mine={mine} onTrial={onTrial} />
      <div className="grid items-start gap-5 @[1160px]:grid-cols-[minmax(355px,1fr)_minmax(0,2fr)]">
        <Comparison data={data} mine={mine} />
        <Records data={data} />
      </div>
    </div>
  );
}
