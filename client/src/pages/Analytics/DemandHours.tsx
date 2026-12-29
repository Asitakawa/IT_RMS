import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { DEMAND_STATUS_LABELS, type AnalyticsDemandHours } from '@shared/api.interface';

const PAGE_SIZE = 6;

/** 整单计划和窗口内占用分列，跨月或只看自己时两者可能不同。 */
const DemandHours = ({ rows }: { rows: AnalyticsDemandHours[] }) => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const term = search.trim().toLowerCase();
  const filtered = rows.filter(row => !term || `${row.no} ${row.title}`.toLowerCase().includes(term));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE_SIZE;
  return (
    <Card className="min-w-0 p-5 hover:translate-y-0 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">需求工时明细 <span className="ml-1 text-sm font-normal text-muted-foreground">{filtered.length} 条</span></h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">按最近更新排序。打开执行中需求，可在详情页调整计划。</p>
        </div>
        <div className="relative w-full sm:w-60">
          <Search aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="搜索需求名称或编号" placeholder="搜索需求名称或编号" value={search}
            className="pl-9" onChange={event => { setSearch(event.target.value); setPage(0); }} />
        </div>
      </div>
      <div className="mt-4 hidden grid-cols-[minmax(0,1fr)_7rem_6rem_6rem_6rem] gap-3 rounded-sm bg-muted/60 px-3 py-2 text-right text-xs text-muted-foreground lg:grid">
        <span className="text-left">需求</span><span>计划上线</span><span>整单预期</span><span>本期实报</span><span>本期预留</span>
      </div>
      <div className="divide-y divide-border/60">
        {filtered.slice(start, start + PAGE_SIZE).map(row => (
          <Link key={row.id} to={`/manage/demands/${row.id}`}
            className="group grid min-w-0 grid-cols-2 items-center gap-x-3 gap-y-2 py-4 text-[13px] hover:bg-muted/30 focus-visible:outline-primary sm:grid-cols-4 lg:grid-cols-[minmax(0,1fr)_7rem_6rem_6rem_6rem] lg:px-3 lg:text-right">
            <div className="col-span-full min-w-0 text-left lg:col-span-1">
              <p className="flex items-center gap-1 font-medium group-hover:text-violet">
                <span className="truncate" title={row.title}>{row.title}</span>
                <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </p>
              <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                <span>{row.no}</span><span>{DEMAND_STATUS_LABELS[row.status]}</span>
                {row.unreported > 0 && <span className="text-destructive">缺少实报</span>}
              </p>
            </div>
            <span className="tnum"><span className="block text-xs text-muted-foreground lg:hidden">计划上线</span>{row.plannedLaunchDate ?? '未设置'}</span>
            <span className="tnum"><span className="block text-xs text-muted-foreground lg:hidden">整单预期</span>{row.estimatedWorkload === null ? '—' : `${row.estimatedWorkload} 小时`}</span>
            <span className="tnum"><span className="block text-xs text-muted-foreground lg:hidden">本期实报</span>{row.actual} 小时</span>
            <span className="font-medium text-violet tnum"><span className="block text-xs font-normal text-muted-foreground lg:hidden">本期预留</span>{row.reserved} 小时</span>
          </Link>
        ))}
      </div>
      {filtered.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{term ? '没有匹配的需求' : '本期暂无执行任务'}</p>}
      {pages > 1 && <div className="flex items-center justify-end gap-3 border-t border-border/60 pt-3">
        <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>上一页</Button>
        <span className="text-xs text-muted-foreground tnum">{current + 1} / {pages}</span>
        <Button variant="outline" size="sm" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>下一页</Button>
      </div>}
    </Card>
  );
};

export default DemandHours;
