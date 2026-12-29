import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { PriorityTag, StatusTag } from '@client/src/components/demand-tags';
import type {
  DashboardInProgressItem,
  DemandStatus,
} from '@shared/api.interface';

interface InProgressPanelProps {
  items: DashboardInProgressItem[] | undefined;
  total: number | undefined;
  isLoading: boolean;
}

const SECTION_STAGES: { title: string; statuses: DemandStatus[] }[] = [
  {
    title: '审批中',
    statuses: ['new', 'pending_assignment'],
  },
  {
    title: '排队中',
    statuses: ['queued'],
  },
  {
    title: '评估中',
    statuses: ['evaluating', 'on_hold'],
  },
  {
    title: '执行中',
    statuses: ['scheduled', 'in_progress'],
  },
  {
    title: '验收中',
    statuses: ['pending_acceptance'],
  },
];

const DemandRow = ({ demand }: { demand: DashboardInProgressItem }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-sm px-2.5 py-2 transition-colors hover:bg-muted">
    <StatusTag status={demand.status} />
    <PriorityTag priority={demand.priority} />
    <Link
      to={`/demands/${demand.demandId}`}
      className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground transition-colors hover:text-violet hover:underline"
    >
      {demand.title}
    </Link>
    <span className="tnum shrink-0 text-[12px] text-muted-foreground">
      {demand.demandNo}
    </span>
    <span className="tnum text-[12px] text-muted-foreground">
      {dayjs(demand.updatedAt).format('YYYY-MM-DD HH:mm')}
    </span>
  </div>
);

const InProgressPanel = ({ items, total, isLoading }: InProgressPanelProps) => {
  const list: DashboardInProgressItem[] = items ?? [];

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0 p-6 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="text-lg font-semibold leading-6">进行中</h3>
            {total !== undefined ? (
              <span className="tnum rounded-sm bg-primary/10 px-2 py-0.5 text-[12px] font-semibold text-violet">
                共 {total} 条
              </span>
            ) : null}
          </div>
        </div>
        <Link
          to="/demands?statusGroup=processing"
          className="shrink-0 text-[13px] font-medium text-violet transition-colors hover:underline"
        >
          查看全部
        </Link>
      </CardHeader>
      <CardContent className="p-6 pt-0">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((index) => (
              <div
                key={index}
                className="flex items-center gap-3 rounded-sm px-2.5 py-2"
              >
                <Skeleton className="h-5 w-16" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            {SECTION_STAGES.map((stage) => {
              const stageItems = list.filter((demand) =>
                stage.statuses.includes(demand.status),
              );
              return (
                <section key={stage.title} aria-label={stage.title}>
                  <div className="flex items-center gap-2 px-2.5">
                    <h4 className="text-[14px] font-semibold text-foreground">
                      {stage.title}
                    </h4>
                    <span className="tnum rounded-sm bg-primary/10 px-1.5 py-0.5 text-[12px] font-semibold text-violet">
                      {stageItems.length}
                    </span>
                  </div>
                  {stageItems.length === 0 ? (
                    <p className="px-2.5 pt-1.5 text-[12px] text-muted-foreground">
                      暂无{stage.title}的需求
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-0.5">
                      {stageItems.map((demand) => (
                        <li key={demand.demandId}>
                          <DemandRow demand={demand} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default InProgressPanel;
