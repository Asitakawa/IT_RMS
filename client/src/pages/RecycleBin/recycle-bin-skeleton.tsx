import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const SKELETON_ROWS = 5;

/** 回收站表格同构骨架：与真实列位对齐，避免数据到达时布局跳动 */
const RecycleBinSkeleton: React.FC = () => {
  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex items-center gap-4 border-b border-border bg-muted px-4 py-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-14" />
        </div>
        {Array.from({ length: SKELETON_ROWS }).map((_, index: number) => (
          <div
            key={index}
            className="flex items-center gap-4 border-b border-border px-4 py-3.5 last:border-b-0"
          >
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-6 w-14 rounded-sm" />
            <Skeleton className="h-6 w-14 rounded-sm" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

export default RecycleBinSkeleton;
