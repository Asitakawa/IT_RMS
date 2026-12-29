import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calculator, ChevronDown, UserRoundCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getDispatchAdvice } from '@client/src/api/analytics';
import { useEnabledCategories } from '@client/src/hooks/useCategories';
import { buildCategoryTree } from '@client/src/utils/category-tree';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import {
  DISPATCH_DAYS,
  MIN_CALIBRATION,
  hoursText,
  signedHours,
  type DispatchInput,
} from '@shared/workload';

type Props = {
  input: DispatchInput;
  selected?: string | null;
  onChoose?: (id: string) => void;
  onEstimate?: (value: number) => void;
};
export function DispatchPanel({ input, selected, onChoose, onEstimate }: Props) {
  const key = JSON.stringify(input);
  const [ready, setReady] = useState(key);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(key), 320);
    return () => window.clearTimeout(timer);
  }, [key]);
  const invalid =
    input.hours != null && (!Number.isInteger(input.hours) || input.hours < 1 || input.hours > 999);
  const result = useQuery({
    queryKey: ['dispatch-advice', input],
    queryFn: () => getDispatchAdvice(input),
    enabled: ready === key && !invalid,
    retry: false,
    staleTime: 15000,
  });
  const data = result.data;
  if (invalid)
    return (
      <p className="min-w-0 text-sm text-destructive [overflow-wrap:anywhere]">
        试算需要 1–999 的整数小时。
      </p>
    );
  if (result.isError)
    return (
      <div role="alert" className="col-span-full text-sm text-destructive">
        {extractApiErrorMessage(result.error, '暂时无法试算，可继续手动指派。')}
        <Button type="button" variant="ghost" onClick={() => void result.refetch()}>
          重试
        </Button>
      </div>
    );
  if (!data || ready !== key)
    return (
      <div role="status" className="rounded-lg bg-muted p-4 text-sm">
        正在核对工时和在手任务…
      </div>
    );
  const suggested = data.candidates.find((c) => c.id === data.suggestedId);
  const preset = data.typicalEstimate == null ? null : Math.round(data.typicalEstimate);
  const chosen = data.candidates.find((c) => c.id === selected);
  const visible = showAll ? data.candidates : data.candidates.slice(0, onChoose ? 2 : 6);
  const scope = data.sampleScope === 'team' ? '团队' : data.sampleScope === 'category' ? '同类' : '';
  const embedded = Boolean(onChoose);
  return (
    <section
      aria-label="派单参考"
      className={
        embedded
          ? '@container/advice min-w-0 space-y-3 rounded-sm border bg-card p-3 text-sm'
          : '@container/advice min-w-0 space-y-4 text-sm'
      }
    >
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className={'flex items-center gap-2 font-semibold ' + (embedded ? 'text-sm' : 'text-lg')}>
          <UserRoundCheck aria-hidden className="size-5 shrink-0 text-violet" />
          派单参考
        </h3>
        <span className="text-xs text-muted-foreground">
          {embedded ? '选用仅回填，提交后生效' : '按团队当前负荷试算'}
        </span>
      </header>
      <dl className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-y-3 rounded-sm bg-primary/5 py-3 @xl/advice:py-4">
        <div className="min-w-0 px-3 @lg/advice:px-5">
          <dt className="text-xs text-muted-foreground">本单预计占用</dt>
          <dd className="tnum my-1 break-words text-xl font-bold text-violet @sm/advice:text-2xl @xl/advice:text-3xl">
            {data.forecast == null ? '待填工时' : hoursText(data.forecast)}
          </dd>
          <dd className="flex flex-wrap gap-x-2 text-xs leading-5 text-muted-foreground">
            {data.samples ? (
              <>
                <span className="tnum">
                  {input.hours ? hoursText(input.hours) + ' × ' : '系数 '}
                  {data.factor.toFixed(2)}
                </span>
                <span>
                  {scope} {data.samples} 单
                </span>
              </>
            ) : (
              <>
                <span>有效样本 {data.historyCount} 单</span>
                <span>暂按原预估</span>
              </>
            )}
          </dd>
        </div>
        <div className="min-w-0 px-3 @min-[16rem]/advice:border-l @lg/advice:px-5">
          <dt className="text-xs text-muted-foreground">单人排期上限</dt>
          <dd className="tnum my-1 break-words text-xl font-bold @sm/advice:text-2xl @xl/advice:text-3xl">
            {hoursText(data.capacity)}
          </dd>
          <dd className="flex flex-wrap gap-x-2 text-xs leading-5 text-muted-foreground">
            {data.deadline < data.start ? (
              <span className="text-destructive">交付日已过</span>
            ) : (
              <span className="tnum" title={data.start + ' 至 ' + data.deadline}>
                {data.start.slice(0, 4) === data.deadline.slice(0, 4) ? data.start.slice(5) : data.start}{' '}
                至{' '}
                {data.start.slice(0, 4) === data.deadline.slice(0, 4)
                  ? data.deadline.slice(5)
                  : data.deadline}
              </span>
            )}
            {!input.due && <span>默认 7 个自然日</span>}
          </dd>
        </div>
      </dl>
      {data.typical != null && preset != null ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap gap-x-3 text-xs leading-5 text-muted-foreground">
            <span>同类 {data.categorySamples} 单</span>
            <span>
              原预估中位数{' '}
              <b className="tnum font-medium text-foreground">{hoursText(data.typicalEstimate)}</b>
            </span>
            <span>
              实耗中位数 <b className="tnum font-medium text-foreground">{hoursText(data.typical)}</b>
            </span>
          </div>
          {onEstimate && preset >= 1 && preset <= 999 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="max-w-full flex-wrap whitespace-normal px-2 text-violet"
              onClick={() => onEstimate(preset)}
            >
              填入预期工时 <span className="tnum">{hoursText(preset)}</span>
            </Button>
          )}
        </div>
      ) : null}
      <div aria-live="polite" className="space-y-1 text-[13px] leading-5 [overflow-wrap:anywhere]">
        {data.forecast === null ? (
          <p className="text-muted-foreground">填入预期工时，查看每人接单后的余量。</p>
        ) : suggested ? (
          <p>
            优先考虑 <strong className="text-violet">{suggested.name}</strong>，
            {suggested.defaultOwner ? '符合执行人规则' : `同类完成 ${suggested.experience} 单`}，
            <span className="inline-block">
              接单后余 <strong className="tnum text-violet">{hoursText(suggested.balance)}</strong>
            </span>
          </p>
        ) : (
          <p className="text-muted-foreground">暂无可靠人选，请核对排期和同类经验。</p>
        )}
        {selected &&
        data.forecast !== null &&
        (!chosen || chosen.fit !== 'fits' || chosen.overdue > 0) ? (
          <p className="text-xs text-destructive">
            当前所选人员
            {!chosen
              ? '暂无负荷记录'
              : chosen.overdue
                ? '有逾期分工'
                : chosen.unknown
                  ? '有分工缺预估'
                  : `预计缺口 ${hoursText(Math.abs(chosen.balance ?? 0))}`}
            ，请确认后再提交。
          </p>
        ) : null}
      </div>
      <div className="min-w-0 divide-y border-y">
        {visible.map((c) => (
          <div
            key={c.id}
            className="grid min-w-0 items-center gap-x-3 gap-y-2 py-3 @sm/advice:grid-cols-[minmax(0,1fr)_auto]"
          >
            <div className="min-w-0 @xl/advice:grid @xl/advice:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] @xl/advice:items-center @xl/advice:gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 font-medium">
                <span className="max-w-full [overflow-wrap:anywhere]" title={c.name}>
                  {c.name || '姓名暂不可用'}
                </span>
                {c.defaultOwner && (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                    规则默认
                  </span>
                )}
                {c.id === suggested?.id && (
                  <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs text-violet">
                    建议
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-xs leading-5 text-muted-foreground @xl/advice:mt-0">
                <span>同类 {c.experience} 单</span>
                <span>在手 {c.open} 项</span>
                <span>
                  {c.unknown ? '已知剩余' : '剩余'}{' '}
                  <span className="tnum">{hoursText(c.remaining)}</span>
                </span>
                {c.unknown > 0 && <span className="text-destructive">{c.unknown} 项缺预估</span>}
                {c.overdue > 0 && <span className="text-destructive">{c.overdue} 项逾期</span>}
              </div>
            </div>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="flex flex-wrap items-baseline gap-x-2 @sm/advice:block @sm/advice:min-w-20 @sm/advice:text-right">
                <div className="text-xs text-muted-foreground">接单后余量</div>
                <strong className={c.fit === 'over' ? 'tnum text-destructive' : 'tnum'}>
                  {signedOrUnknown(c.balance)}
                </strong>
              </div>
              {onChoose && (
                <Button
                  type="button"
                  size="sm"
                  variant={c.id === suggested?.id ? 'default' : 'outline'}
                  disabled={!c.name || selected === c.id}
                  onClick={() => onChoose(c.id)}
                >
                  {selected === c.id ? '已选' : '选用'}
                </Button>
              )}
            </div>
          </div>
        ))}
        {!visible.length && (
          <p className="py-4 text-center text-xs text-muted-foreground">暂无匹配规则或内部执行记录。</p>
        )}
      </div>
      {data.candidates.length > visible.length || showAll ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="w-full text-violet"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? '收起' : `查看全部 ${data.candidates.length} 人`}
          <ChevronDown aria-hidden className={showAll ? 'size-4 rotate-180' : 'size-4'} />
        </Button>
      ) : null}
      {!!data.unassigned && (
        <p className="text-xs text-muted-foreground">
          另有 {data.unassigned} 单待分派，暂未扣减个人余量。
        </p>
      )}
      {data.samples > 0 && (
        <p className="flex flex-wrap gap-x-3 text-xs leading-5 text-muted-foreground">
          <span>
            预估与实耗一致 {data.matched} / {data.samples} 单
          </span>
          <span>平均相差 {hoursText(data.meanError)}</span>
          <span>历史倍率中位数 {data.medianRatio?.toFixed(2)}×</span>
        </p>
      )}
      <details className="group text-xs leading-5 text-muted-foreground">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1 font-medium text-violet">
          工时和人选怎么算 <ChevronDown aria-hidden className="size-3.5 group-open:rotate-180" />
        </summary>
        <dl className="mt-3 grid gap-x-4 gap-y-2 rounded-sm bg-muted p-3 @sm/advice:grid-cols-[auto_minmax(0,1fr)] [&>dt]:font-medium [&>dt]:text-foreground">
          <dt>样本</dt>
          <dd>
            近 {DISPATCH_DAYS} 天内部单人验收且工时完整的 {data.historyCount} 单中，同类{' '}
            {data.categorySamples} 单。优先同类，少于 {MIN_CALIBRATION}{' '}
            单时用团队数据。团队也不足时保留原预估。
          </dd>
          <dt>校准</dt>
          <dd>
            实耗与预估的比值取中位数，限在 0.5–2。偏离 1 的幅度乘以样本数 ÷（样本数 +
            5）。回填取同类原预估中位数，四舍五入到整小时。旧版自动填值可能影响历史预估。
          </dd>
          <dt>余量</dt>
          <dd>工作日 × 8 小时 − 所有在手剩余 − 本单预计占用。按整日估算，未扣请假和会议。</dd>
          <dt>人选</dt>
          <dd>
            从规则默认人及近期或在手的内部执行人中，优先建议命中规则或有同类经验、无逾期且已知余量足够的人。同等条件优先默认执行人，再看在手剩余和同类经验。
          </dd>
          <dt>逾期</dt>
          <dd>任务截止日和整单上线日取较早一天，截止当天不算逾期。</dd>
        </dl>
      </details>
    </section>
  );
}
function signedOrUnknown(value: number | null) {
  return value == null ? '待核实' : signedHours(value);
}

export function DispatchLab() {
  const categories = useEnabledCategories();
  const [category, setCategory] = useState('');
  const [hours, setHours] = useState('');
  const [due, setDue] = useState('');
  return (
    <Card className="@container/lab min-w-0 p-4 sm:p-5 lg:p-6">
      <div className="grid min-w-0 items-start gap-5 @4xl/lab:grid-cols-[minmax(15rem,28%)_minmax(0,1fr)] @4xl/lab:gap-6">
        <div className="grid min-w-0 gap-4 border-b pb-5 @4xl/lab:border-r @4xl/lab:border-b-0 @4xl/lab:pr-6 @4xl/lab:pb-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Calculator className="size-5 text-violet" />
            内部需求试算
          </h2>
          <div className="grid min-w-0 gap-3 @2xl/lab:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] @4xl/lab:grid-cols-1">
            <label className="grid min-w-0 gap-1.5 text-[13px] font-medium">
              需求分类
              <select
                className="h-9 w-full min-w-0 truncate rounded-sm border border-input bg-card px-2 text-sm font-normal focus-visible:ring-1 focus-visible:ring-violet"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">不限分类 · 团队基准</option>
                {buildCategoryTree(categories.data ?? []).map(({ category: parent, children }) =>
                  children.length ? (
                    <optgroup key={parent.id} label={parent.name}>
                      {children.map((c) => (
                        <option key={c.id} value={c.id}>
                          {parent.name} / {c.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    <option key={parent.id} value={parent.id}>
                      {parent.name}
                    </option>
                  ),
                )}
              </select>
            </label>
            {categories.isError && (
              <p className="text-sm text-destructive">
                分类加载失败，当前可按团队试算。
                <Button type="button" variant="ghost" onClick={() => void categories.refetch()}>
                  重新加载
                </Button>
              </p>
            )}
            <label className="grid min-w-0 gap-1.5 text-[13px] font-medium">
              预期工时（小时）
              <Input
                className="tnum font-normal"
                type="number"
                min={1}
                max={999}
                step={1}
                placeholder="例如 8"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              />
            </label>
            <label className="grid min-w-0 gap-1.5 text-[13px] font-medium">
              计划交付日
              <Input
                className="tnum font-normal"
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs leading-5 text-muted-foreground">不创建任务，不发送通知。</p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-violet"
              onClick={() => {
                setHours('');
                setDue('');
                setCategory('');
              }}
            >
              重置试算
            </Button>
          </div>
        </div>
        <DispatchPanel
          input={{
            categoryId: category || undefined,
            hours: hours ? Number(hours) : undefined,
            due: due || undefined,
          }}
          onEstimate={(v) => setHours(String(v))}
        />
      </div>
    </Card>
  );
}
