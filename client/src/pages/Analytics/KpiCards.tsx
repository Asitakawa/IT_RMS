import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Hammer,
  Star,
  type LucideIcon,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { WORK_HOURS_PER_DAY } from '@shared/workday-calendar';
import type { AnalyticsKpi } from '@shared/api.interface';

interface KpiCardItem {
  key: string;
  label: string;
  icon: LucideIcon;
  value: string;
  footnote?: string;
}

const formatCount = (value: number | undefined): string =>
  typeof value === 'number' ? String(value) : '—';

const buildItems = (kpi: AnalyticsKpi | undefined): KpiCardItem[] => [
  {
    key: 'totalDemands',
    label: '涉及需求',
    icon: ClipboardList,
    value: formatCount(kpi?.totalDemands),
  },
  {
    key: 'monthCreated',
    label: '本期新增',
    icon: CalendarDays,
    value: formatCount(kpi?.monthCreated),
  },
  {
    key: 'closedDemands',
    label: '已完结',
    icon: CheckCircle2,
    value: formatCount(kpi?.closedDemands),
  },
  {
    key: 'totalExecutions',
    label: '执行任务总数',
    icon: Hammer,
    value: formatCount(kpi?.totalExecutions),
  },
  {
    key: 'averageRating',
    label: '满意度',
    icon: Star,
    value: kpi && kpi.averageRating !== null ? `${kpi.averageRating} / 10` : '—',
    footnote: kpi ? `${kpi.ratedCount} 人次评分` : undefined,
  },
];

interface KpiCardsProps {
  kpi: AnalyticsKpi | undefined;
  isLoading: boolean;
}

const KpiCards = ({ kpi, isLoading }: KpiCardsProps) => {
  const items: KpiCardItem[] = buildItems(kpi);
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (!kpi) return null;
  const { capacity, spareWorkload, actualWorkloadTotal: actual, reservedWorkload: reserved } = kpi;
  const occupied = Math.round((actual + reserved) * 100) / 100;
  const over = spareWorkload !== null && spareWorkload < 0;
  const denominator = Math.max(occupied, capacity ?? 0, 1);
  const percent = capacity ? Math.round(occupied * 1000 / capacity) / 10 : null;
  const blocks = [
    { key: 'capacity', label: '总工时', value: capacity, color: 'bg-border' },
    { key: 'actual', label: '实际消耗', value: actual, color: 'bg-primary' },
    { key: 'reserved', label: '计划占用', value: reserved, color: 'bg-primary/40' },
  ];

  return (
    <div className="space-y-4">
      <Card className="@container min-w-0 overflow-hidden border-border/80 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Clock3 className="size-5 text-violet" aria-hidden="true" />
            工时概览
          </h2>
          <p className="text-xs text-muted-foreground tnum">
            {kpi.headcount === null ? '团队人数读取失败，暂时无法计算总工时' :
              `${kpi.headcount} 人 × ${kpi.workdays} 个工作日 × ${WORK_HOURS_PER_DAY} 小时 = ${capacity} 小时`}
          </p>
        </div>
        <div className="mt-5 grid grid-cols-2 items-start gap-x-3 gap-y-5 @min-[33rem]:grid-cols-4">
          {blocks.map(block => (
            <div key={block.key} className="min-w-0">
              <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <span className={`size-2 shrink-0 rounded-full ${block.color}`} aria-hidden="true" />
                {block.label}
              </p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-1 break-words text-xl font-semibold tnum @min-[40rem]:text-[26px]">
                {block.value ?? '—'}
                <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">小时</span>
              </p>
            </div>
          ))}
          <div className="min-w-0">
            <p className="text-[13px] font-medium">{over ? '超出工时' : '剩余工时'}</p>
            <p className={`mt-1 flex flex-wrap items-baseline gap-x-1 break-words text-xl font-semibold tnum @min-[40rem]:text-[26px] ${over ? 'text-destructive' : 'text-violet'}`}>
              {spareWorkload === null ? '—' : Math.abs(spareWorkload)}
              <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">小时</span>
            </p>
          </div>
        </div>
        {capacity !== null && (
          <div className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
            <div className="bg-primary" style={{ width: `${actual / denominator * 100}%` }} />
            <div className="bg-primary/40" style={{ width: `${reserved / denominator * 100}%` }} />
          </div>
        )}
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs leading-5 text-muted-foreground">
          <span className="tnum">本期预期 {kpi.estimatedWorkloadTotal} 小时 · 实际与计划合计 {occupied} 小时</span>
          {percent !== null && <span className={over ? 'font-semibold text-destructive' : 'tnum'}>占用率 {percent}%</span>}
        </div>
        {over && (
          <p className="mt-2 text-xs font-medium text-destructive">
            已超出本期可用工时 {Math.abs(spareWorkload)} 小时
          </p>
        )}
        {kpi.unreportedCount > 0 && (
          <p className="mt-2 text-xs text-destructive">{kpi.unreportedCount} 个已完成任务缺少实报，暂按预期占用。</p>
        )}
        <details className="mt-3 border-t border-border/60 pt-3 text-xs leading-5 text-muted-foreground">
          <summary className="w-fit cursor-pointer font-medium text-violet">工时如何计算？</summary>
          <div className="mt-2 space-y-1">
            <p>剩余工时 = 总工时 − 实际消耗 − 计划占用。预期仅作对照，不重复扣减。</p>
            <p>执行中按预期预留，完成后按实报结算，验收和归档不会返还已消耗的工时。没有逐日报工时，按开始到完工之间的工作日分摊实报。</p>
            <p>跨月只算选中时段的份额。返工先扣前轮实报，再按任务分配个人预期。未指定的任务共享剩余工时，完成后按个人实报结算。团队人数按管理员和超级管理员去重，个人视角按 1 人计算。</p>
          </div>
        </details>
      </Card>
      <div className="gate-kpi-strip grid overflow-hidden rounded-lg border border-border/80 bg-card shadow-sm" data-ai-section-type="card-stat">
        {items.map(item => (
          <div key={item.key} className="min-w-0 px-3 py-1 sm:px-4">
            <div className="flex items-center justify-between gap-1 text-[13px] text-muted-foreground">
              {item.label}
              <item.icon className="size-4 shrink-0 text-violet" aria-hidden="true" />
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
              <span className="text-xl font-semibold tnum">{item.value}</span>
              {item.footnote && <span className="text-xs text-muted-foreground">{item.footnote}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default KpiCards;
