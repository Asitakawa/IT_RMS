import { ClipboardList, RefreshCw, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import DemandMiniCard, { DemandMiniCardSkeleton } from './DemandMiniCard';
import type { DemandSummary } from '@shared/api.interface';

interface RecentDemandListProps {
  demands: DemandSummary[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

const RecentDemandList = ({
  demands,
  isLoading,
  isError,
  onRetry,
}: RecentDemandListProps) => {
  const items: DemandSummary[] = demands ?? [];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row items-center justify-between space-y-0 p-6 pb-4">
        <h3 className="text-lg font-semibold leading-6">最近需求</h3>
        <Link
          to="/demands"
          className="text-[13px] font-medium text-violet transition-colors hover:underline"
        >
          查看我的需求
        </Link>
      </CardHeader>
      <CardContent className="flex-1 p-6 pt-0">
        {isError ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border py-10 text-center">
            <TriangleAlert className="size-5 text-destructive" aria-hidden="true" />
            <p className="text-[13px] text-muted-foreground">
              最近需求加载失败，请重试
            </p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="size-4" aria-hidden="true" />
              重试
            </Button>
          </div>
        ) : isLoading ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,185px),1fr))] gap-4">
            {[0, 1, 2, 3, 4].map((index) => (
              <DemandMiniCardSkeleton key={index} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <Empty className="border-0 py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ClipboardList className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>还没有需求记录</EmptyTitle>
              <EmptyDescription>
                提交第一条 IT 需求，提交后即可在台账与甘特图中跟进
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild size="sm">
                <Link to="/demands/new">提交需求</Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,185px),1fr))] gap-4">
            {items.map((demand) => (
              <DemandMiniCard key={demand.id} demand={demand} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default RecentDemandList;
