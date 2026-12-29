import { useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { ChevronLeft, ChevronRight, Inbox, RotateCcw } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import { Card } from '@client/src/components/ui/card';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { CC_INBOX_PAGE_SIZE, useCcInbox } from '@client/src/hooks/use-ccs';
import {
  CC_INBOX_TYPE_LABELS,
  type CcInboxItem,
} from '@shared/api.interface';

const TYPE_CHIP_CLASS =
  'shrink-0 rounded-sm bg-primary/10 px-2 py-0.5 text-xs font-medium text-violet';

function CcInboxCard({ item }: { item: CcInboxItem }) {
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className={TYPE_CHIP_CLASS}>
            {CC_INBOX_TYPE_LABELS[item.type]}
          </span>
          {item.taskTitle && (
            <span className="truncate text-[13px] text-muted-foreground">
              任务：{item.taskTitle}
            </span>
          )}
        </div>
        <span className="tnum shrink-0 text-[13px] text-muted-foreground">
          {dayjs(item.createdAt).format('YYYY-MM-DD HH:mm')}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {item.operatorId ? (
          <UserDisplay value={[item.operatorId]} size="small" />
        ) : (
          <span className="text-muted-foreground">系统</span>
        )}
        <span className="text-muted-foreground">抄送给你</span>
      </div>
      <Link
        to={`/demands/${item.demandId}`}
        className="mt-2 line-clamp-2 [overflow-wrap:anywhere] text-sm font-medium text-violet hover:underline"
      >
        {item.demandNo} {item.demandTitle}
      </Link>
      {item.note && (
        <p className="mt-2 break-words text-sm leading-relaxed text-muted-foreground">
          {item.note}
        </p>
      )}
    </Card>
  );
}

const CcInboxSkeleton = () => (
  <div className="space-y-4">
    {Array.from({ length: 5 }, (_, index) => (
      <Card key={index} className="space-y-3 p-5">
        <div className="flex justify-between">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-4 w-28" />
        </div>
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-4 w-2/3" />
      </Card>
    ))}
  </div>
);

export default function CcInbox() {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error, refetch } = useCcInbox(page);

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / CC_INBOX_PAGE_SIZE));

  const goToPage = (next: number) => {
    setPage(next);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <h1 className="text-5xl md:text-6xl font-bold tracking-tight">抄送我</h1>
      </header>

      <div className="mt-8">
        {isLoading ? (
          <CcInboxSkeleton />
        ) : isError ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-10 text-center sm:p-12">
            <p className="text-sm text-destructive">
              {error instanceof Error ? error.message : '抄送消息加载失败'}
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RotateCcw className="size-4" aria-hidden="true" />
              重试
            </Button>
          </div>
        ) : (data?.items.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center sm:p-12">
            <Inbox className="size-8 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm font-medium">还没有收到抄送</p>
            <p className="text-[13px] text-muted-foreground">
              需求抄送、执行结果抄送与进度抄送的消息会归总到这里
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              {data.items.map((item) => (
                <CcInboxCard key={`${item.type}-${item.id}`} item={item} />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => goToPage(page - 1)}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  上一页
                </Button>
                <span className="tnum text-[13px] text-muted-foreground">
                  第 {page} 页，共 {totalPages} 页（{total} 条）
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => goToPage(page + 1)}
                >
                  下一页
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
