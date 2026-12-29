import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { PriorityTag, StatusTag } from '@client/src/components/demand-tags';
import type { DemandSummary } from '@shared/api.interface';

interface DemandMiniCardProps {
  demand: DemandSummary;
}

const DemandMiniCard = ({ demand }: DemandMiniCardProps) => (
  <Link
    to={`/demands/${demand.id}`}
    className="flex h-full min-w-0 flex-col rounded-lg border border-border bg-background p-4 shadow-sm transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-border"
  >
    <div className="flex min-w-0 items-center justify-between gap-2">
      <span className="tnum min-w-0 truncate text-[12px] text-muted-foreground">
        {demand.demandNo}
      </span>
      <span className="tnum shrink-0 text-[12px] text-muted-foreground">
        {dayjs(demand.createdAt).format('YYYY-MM-DD')}
      </span>
    </div>
    <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-[13px] font-medium leading-5 text-foreground">
      {demand.title}
    </p>
    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
      <StatusTag status={demand.status} />
      <PriorityTag priority={demand.priority} />
    </div>
  </Link>
);

const DemandMiniCardSkeleton = () => (
  <div className="flex h-full flex-col rounded-lg border border-border p-4">
    <div className="flex items-center justify-between gap-2">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-3 w-16" />
    </div>
    <Skeleton className="mt-2.5 h-4 w-full" />
    <Skeleton className="mt-1.5 h-4 w-2/3" />
    <div className="mt-auto flex gap-1.5 pt-3">
      <Skeleton className="h-5 w-14 rounded-full" />
      <Skeleton className="h-5 w-12 rounded-full" />
    </div>
  </div>
);

export { DemandMiniCardSkeleton };
export default DemandMiniCard;
