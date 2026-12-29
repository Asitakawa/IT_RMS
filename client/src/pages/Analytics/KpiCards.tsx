import type { ReactElement } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Hammer,
  Star,
  type LucideIcon,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { AnalyticsKpi } from '@shared/api.interface';

interface KpiCardItem {
  key: string;
  label: string;
  icon: LucideIcon;
  value: string;
  /** 卡底动态数据小字 */
  footnote?: string;
}

const formatCount = (value: number | undefined): string =>
  typeof value === 'number' ? String(value) : '—';

const buildItems = (kpi: AnalyticsKpi | undefined): KpiCardItem[] => [
  {
    key: 'totalDemands',
    label: '需求总数',
    icon: ClipboardList,
    value: formatCount(kpi?.totalDemands),
  },
  {
    key: 'monthCreated',
    label: '本月新增',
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
    footnote: kpi ? `已评 ${kpi.ratedCount} 个` : undefined,
  },
];

interface KpiCardsProps {
  kpi: AnalyticsKpi | undefined;
  isLoading: boolean;
}

const KpiCards = ({ kpi, isLoading }: KpiCardsProps) => {
  const items: KpiCardItem[] = buildItems(kpi);
  const leadingItems: KpiCardItem[] = items.slice(0, 3);
  const trailingItems: KpiCardItem[] = items.slice(3);
  const estimated: number | undefined = kpi?.estimatedWorkloadTotal;
  const actual: number | undefined = kpi?.actualWorkloadTotal;
  const spare: number | undefined = kpi?.spareWorkload ?? undefined;

  const renderCard = (item: KpiCardItem): ReactElement => (
    <Card key={item.key} className="bg-card p-5 md:p-6">
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-16" />
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <p className="text-[13px] leading-4 text-muted-foreground">
              {item.label}
            </p>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
              <item.icon className="size-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-4 text-3xl font-bold leading-9 text-foreground tnum">
            {item.value}
          </p>
          {item.footnote ? (
            <p className="mt-1.5 text-[12px] leading-4 text-muted-foreground tnum">
              {item.footnote}
            </p>
          ) : null}
        </>
      )}
    </Card>
  );

  return (
    <div
      data-ai-section-type="card-stat"
      className="grid grid-cols-2 gap-6 lg:grid-cols-3 xl:grid-cols-6"
    >
      {leadingItems.map(renderCard)}
      <Card className="bg-card col-span-2 p-5 md:p-6">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <p className="text-[13px] leading-4 text-muted-foreground">
                累计工时
              </p>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                <Clock className="size-5" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div>
                <p className="text-[12px] leading-4 text-muted-foreground">
                  空余工时
                </p>
                <p className="mt-1.5 text-2xl font-bold leading-7 text-foreground tnum">
                  {formatCount(spare)}
                </p>
              </div>
              <div>
                <p className="text-[12px] leading-4 text-muted-foreground">
                  预期
                </p>
                <p className="mt-1.5 text-2xl font-bold leading-7 text-foreground tnum">
                  {formatCount(estimated)}
                </p>
              </div>
              <div>
                <p className="text-[12px] leading-4 text-muted-foreground">
                  实际
                </p>
                <p className="mt-1.5 text-2xl font-bold leading-7 text-foreground tnum">
                  {formatCount(actual)}
                </p>
              </div>
            </div>
          </>
        )}
      </Card>
      {trailingItems.map(renderCard)}
    </div>
  );
};

export default KpiCards;
