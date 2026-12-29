import { Skeleton } from '@/components/ui/skeleton';

/** 详情页首屏骨架：按最终两列布局占位 */
export const DetailSkeleton = () => {
  return (
    <div className="mx-auto w-full max-w-[1300px] space-y-8 px-6 py-10">
      <div className="space-y-3 border-b border-border/60 pb-6">
        <Skeleton className="h-4 w-28 bg-secondary/60" />
        <Skeleton className="h-10 w-2/3 bg-secondary/60" />
        <Skeleton className="h-4 w-2/5 bg-secondary/60" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {[0, 1, 2].map((index: number) => (
            <div
              key={index}
              className="space-y-3 rounded-lg border border-border bg-card p-6 shadow-sm"
            >
              <Skeleton className="h-5 w-28 bg-secondary/60" />
              <Skeleton className="h-4 w-full bg-secondary/60" />
              <Skeleton className="h-4 w-5/6 bg-secondary/60" />
              <Skeleton className="h-4 w-2/3 bg-secondary/60" />
            </div>
          ))}
        </div>

        <div className="space-y-6">
          {[0, 1].map((index: number) => (
            <div
              key={index}
              className="space-y-3 rounded-lg border border-border bg-card p-6 shadow-sm"
            >
              <Skeleton className="h-5 w-24 bg-secondary/60" />
              <Skeleton className="h-4 w-full bg-secondary/60" />
              <Skeleton className="h-4 w-4/5 bg-secondary/60" />
              <Skeleton className="h-4 w-3/5 bg-secondary/60" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
