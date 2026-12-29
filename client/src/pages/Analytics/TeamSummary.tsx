import { useState } from 'react';
import { ArrowUpRight, ChevronDown, UsersRound, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { hoursText, type EffortReport, type MemberLoad } from '@shared/workload';

const rowColumns =
  'grid-cols-[minmax(132px,1.5fr)_repeat(4,minmax(48px,.6fr))_minmax(108px,1.15fr)_repeat(2,minmax(78px,1fr))_minmax(104px,1.25fr)_minmax(94px,1.1fr)]';
function MemberName({ member: m }: { member: MemberLoad }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar className="size-8 shrink-0">
        {m.avatar && <AvatarImage src={m.avatar} alt="" referrerPolicy="no-referrer" />}
        <AvatarFallback className="bg-primary/10 text-xs font-semibold text-violet">
          {m.name?.slice(-2) || '?'}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 text-left">
        <span className="block truncate font-semibold" title={m.name}>
          {m.name || '姓名暂不可用'}
        </span>
        <span className="block text-xs font-normal text-muted-foreground">验收 {m.completed} 单</span>
      </span>
    </span>
  );
}
function ActiveItems({ member: m }: { member: MemberLoad }) {
  return (
    <div className="divide-y border-t bg-muted/60 px-4 sm:px-6">
      {m.items.map((i) => (
        <Link
          key={i.id}
          to={'/manage/demands/' + i.id}
          className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-3 text-xs hover:text-violet"
        >
          <span className="min-w-32 flex-1 truncate font-medium" title={i.title}>
            {i.title}
          </span>
          <span className={i.overdue ? 'tnum text-destructive' : 'tnum text-muted-foreground'}>
            {i.due ? i.due + ' 到期' : '未设交期'} · {i.progress}% ·{' '}
            {i.remaining == null ? '缺预估' : '余 ' + hoursText(i.remaining)}
          </span>
        </Link>
      ))}
    </div>
  );
}

function Completion({ member: m }: { member: MemberLoad }) {
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="h-1.5 w-10 shrink-0 overflow-hidden rounded-full bg-secondary">
        <span
          className="block h-full rounded-full bg-primary"
          style={{ width: m.tasks.doneRate + '%' }}
        />
      </span>
      <span className="tnum">{m.tasks.total ? m.tasks.doneRate + '%' : '—'}</span>
    </span>
  );
}

function Remaining({ member: m }: { member: MemberLoad }) {
  return (
    <span>
      <span className="tnum font-semibold">
        {m.unknown && m.unknown === m.items.length
          ? '—'
          : (m.unknown ? '≥ ' : '') + hoursText(m.remaining)}
      </span>
      {!!(m.overdue || m.unknown) && (
        <span className="block text-xs font-normal text-destructive">
          {[m.overdue ? '逾期 ' + m.overdue : '', m.unknown ? '缺估 ' + m.unknown : '']
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
    </span>
  );
}

function TeamRow({ member: m }: { member: MemberLoad }) {
  const [expanded, setExpanded] = useState(false);
  const t = m.tasks;
  const show = expanded && m.items.length > 0;
  const label = (show ? '收起' : '查看') + (m.name || '该成员') + '的在手任务';
  return (
    <div className="text-sm">
      <div
        className={
          rowColumns +
          ' hidden min-h-[68px] items-center gap-2 px-5 py-3 text-right hover:bg-muted/70 @[920px]:grid'
        }
      >
        <MemberName member={m} />
        <span className="tnum font-semibold">{t.total}</span>
        <span className="tnum">{t.pending}</span>
        <span className="tnum">{t.inProgress}</span>
        <span className="tnum">{t.done}</span>
        <Completion member={m} />
        <span className="tnum">{hoursText(t.actual)}</span>
        <span className="tnum">{hoursText(t.average)}</span>
        <span className="tnum text-xs">
          {m.samples ? hoursText(m.estimate) + ' / ' + hoursText(m.actual) : '—'}
        </span>
        <button
          type="button"
          className="flex items-center justify-end gap-1 text-violet disabled:cursor-default disabled:text-muted-foreground"
          disabled={!m.items.length}
          aria-label={label}
          aria-expanded={show}
          onClick={() => setExpanded(!show)}
        >
          <Remaining member={m} />
          <ChevronDown
            className={'size-4 shrink-0 ' + (!m.items.length ? 'invisible' : show ? 'rotate-180' : '')}
          />
        </button>
      </div>
      <div className="space-y-3 px-4 py-4 @[920px]:hidden">
        <div className="flex items-center justify-between gap-3">
          <MemberName member={m} />
          <span className="shrink-0 text-xs text-muted-foreground">
            完成率 <Completion member={m} />
          </span>
        </div>
        <dl className="grid grid-cols-4 gap-x-2 gap-y-3 rounded-md bg-muted p-3 text-xs @[600px]:grid-cols-8">
          {[
            ['总任务', t.total],
            ['待开始', t.pending],
            ['进行中', t.inProgress],
            ['已完成', t.done],
            ['已报工时', hoursText(t.actual)],
            ['平均用时', hoursText(t.average)],
            ['验收预期', m.samples ? hoursText(m.estimate) : '—'],
            ['验收实际', m.samples ? hoursText(m.actual) : '—'],
          ].map(([key, value]) => (
            <div key={key}>
              <dt className="text-muted-foreground">{key}</dt>
              <dd className="tnum mt-1 break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          className="flex w-full items-center justify-between text-xs text-violet disabled:text-muted-foreground"
          aria-expanded={show}
          disabled={!m.items.length}
          aria-label={label}
          onClick={() => setExpanded(!show)}
        >
          <span>当前在手 {m.items.length} 项</span>
          <span className="flex items-center gap-1">
            剩余 <Remaining member={m} />
            {m.items.length > 0 && <ChevronDown className={'size-4 ' + (show ? 'rotate-180' : '')} />}
          </span>
        </button>
      </div>
      {show && <ActiveItems member={m} />}
    </div>
  );
}

export function TeamSummary({
  data: d,
  mine,
  onTrial,
}: {
  data: EffortReport;
  mine: boolean;
  onTrial: () => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [order, setOrder] = useState('load');
  const members = d.members
    .filter((m) => m.name.toLowerCase().includes(keyword.trim().toLowerCase()))
    .sort((a, b) =>
      order === 'count'
        ? b.tasks.total - a.tasks.total
        : order === 'done'
          ? b.tasks.done - a.tasks.done
          : order === 'late'
            ? b.overdue - a.overdue
            : b.remaining - a.remaining,
    );
  const total = d.members.reduce((n, m) => n + m.tasks.total, 0);
  const finished = d.members.reduce((n, m) => n + m.tasks.done, 0);
  const remaining = d.members.reduce((n, m) => n + m.remaining, 0);
  return (
    <Card className="@container min-w-0 overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <UsersRound className="size-5 text-violet" />
          {mine ? '我的任务汇总' : '团队人员汇总'}
          {!mine && (
            <span className="tnum rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-violet">
              {d.members.length} 人
            </span>
          )}
        </h2>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {!mine && (d.members.length > 4 || !!keyword) && (
            <label className="relative min-w-0">
              <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
              <Input
                aria-label="搜索执行人"
                placeholder="搜索执行人"
                className="h-8 w-36 max-w-full pl-8 text-xs"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </label>
          )}
          {!mine && d.members.length > 1 && (
            <select
              aria-label="人员排序"
              className="h-8 rounded-md border border-input bg-card px-2 text-xs"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            >
              <option value="load">剩余工时优先</option>
              <option value="count">任务数优先</option>
              <option value="done">完成数优先</option>
              <option value="late">逾期优先</option>
            </select>
          )}
          <Button variant="outline" size="sm" onClick={onTrial}>
            去派单试算
            <ArrowUpRight className="size-3.5" />
          </Button>
        </div>
      </header>
      <div className="mx-4 mb-4 grid grid-cols-2 gap-y-4 rounded-lg border border-primary/10 bg-primary/[0.035] px-1 py-3 sm:mx-5 @[550px]:grid-cols-4">
        {[
          ['区间任务', total + ' 项'],
          ['已完成', finished + ' 项'],
          ['当前在手', d.open + ' 项'],
          [
            d.unknown ? '已知剩余' : '剩余工时',
            d.open && d.unknown === d.open ? '—' : hoursText(remaining),
          ],
        ].map(([label, value], idx) => (
          <div
            key={label}
            className="min-w-0 border-border px-3 odd:border-0 even:border-l @[550px]:[&:not(:first-child)]:border-l"
          >
            <p className="text-xs text-muted-foreground">{label}</p>
            <p
              className={
                'tnum mt-1 break-words text-xl font-semibold tracking-tight ' +
                (idx === 3 ? 'text-violet' : '')
              }
            >
              {value}
            </p>
          </div>
        ))}
      </div>
      <div
        className={
          rowColumns +
          ' hidden items-center gap-2 border-y bg-muted px-5 py-2.5 text-right text-xs font-medium text-muted-foreground @[920px]:grid'
        }
      >
        {[
          '执行人',
          '总任务',
          '待开始',
          '进行中',
          '已完成',
          '完成率',
          '已报工时',
          '平均用时',
          '验收预期 / 实际',
          '在手剩余',
        ].map((v) => (
          <span key={v} className="first:text-left">
            {v}
          </span>
        ))}
      </div>
      <div className="@[920px]:max-h-[min(65dvh,36rem)] divide-y @[920px]:overflow-y-auto border-t @[920px]:border-t-0">
        {members.map((m) => (
          <TeamRow member={m} key={m.id} />
        ))}
        {!members.length && (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            {keyword ? '没有匹配的执行人' : '当前范围暂无执行、验收或在手任务'}
          </p>
        )}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-t px-4 py-3 text-xs leading-5 text-muted-foreground sm:px-5">
        <details className="min-w-0 flex-1 basis-64">
          <summary className="cursor-pointer">
            {d.from} 至 {d.to} · 任务、验收和在手口径
          </summary>
          <p className="mt-2">
            任务按创建日统计，显示当前状态。已报工时和平均用时仅计其中已完成且有填报的任务，未填显示
            —。验收按最终验收日统计，预期按执行人数均分，实际累计本人各轮工时。两组数据可能来自不同需求。
          </p>
          <p>
            在手按 {d.asOf}{' '}
            的未完成分工计算，独立于所选区间。剩余工时按分摊预期乘未完成比例估算。点击剩余工时查看在手需求，缺预估时只展示已知部分。
          </p>
        </details>
        <span className={d.overdue || d.unknown ? 'text-destructive' : ''}>
          当前逾期 {d.overdue} 项 · 缺预估 {d.unknown} 项
        </span>
      </footer>
    </Card>
  );
}
