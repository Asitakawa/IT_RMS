import { useCallback, useEffect, useMemo, useState } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import { AlertCircle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { Table } from '@lark-apaas/client-toolkit/antd-table';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import {
  usePurgeRecycleBinItem,
  useRecycleBinList,
  useRestoreRecycleBinItem,
} from '@client/src/hooks/use-recycle-bin';
import type {
  RecycleBinItem,
  RecycleBinListQuery,
  RecycleBinMutationResponse,
} from '@shared/api.interface';
import RecycleBinFilters from './recycle-bin-filters';
import type { RecycleBinStatusFilter } from './recycle-bin-filters';
import { buildRecycleBinColumns } from './recycle-bin-columns';
import { PurgeConfirm, RestoreConfirm } from './recycle-bin-confirm';
import RecycleBinSkeleton from './recycle-bin-skeleton';

const KEYWORD_DEBOUNCE_MS = 400;
const DEFAULT_PAGE_SIZE = 20;

/** 回收站：已删除需求的快照列表，可恢复至台账或彻底删除（admin+super_admin） */
const RecycleBin: React.FC = () => {
  const [keywordInput, setKeywordInput] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [status, setStatus] = useState<RecycleBinStatusFilter>('all');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [restoreTarget, setRestoreTarget] = useState<RecycleBinItem | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<RecycleBinItem | null>(null);

  useEffect(() => {
    if (keywordInput === keyword) return undefined;
    const timer = window.setTimeout(() => {
      setKeyword(keywordInput.trim());
      setPage(1);
    }, KEYWORD_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [keywordInput, keyword]);

  const query = useMemo<RecycleBinListQuery>(() => {
    const next: RecycleBinListQuery = { page, pageSize };
    if (keyword) next.keyword = keyword;
    // shadcn Select 不允许空串值，'all' 表示不带 status 参数
    if (status !== 'all') next.status = status;
    return next;
  }, [keyword, page, pageSize, status]);

  const { data, isLoading, isFetching, isError, error, refetch } = useRecycleBinList(query);
  const items: RecycleBinItem[] = data?.items ?? [];
  const total: number = data?.total ?? 0;

  const restoreOne = useRestoreRecycleBinItem();
  const purgeOne = usePurgeRecycleBinItem();

  const handleKeywordCommit = useCallback((): void => {
    setKeyword(keywordInput.trim());
    setPage(1);
  }, [keywordInput]);

  const handleStatusChange = useCallback((value: RecycleBinStatusFilter): void => {
    setStatus(value);
    setPage(1);
  }, []);

  /** 删除当页最后一条时回退一页，避免停留在空页 */
  const goBackIfLastOnPage = useCallback((): void => {
    if (items.length === 1 && page > 1) setPage(page - 1);
  }, [items.length, page]);

  const handleConfirmRestore = useCallback((): void => {
    if (!restoreTarget) return;
    restoreOne.mutate(restoreTarget.id, {
      onSuccess: (result: RecycleBinMutationResponse) => {
        toast.success(`已恢复 ${result.demandNo}`);
        setRestoreTarget(null);
        goBackIfLastOnPage();
      },
      onError: (mutationError: unknown) => {
        logger.error('恢复回收站需求失败', mutationError);
        toast.error(extractApiErrorMessage(mutationError, '恢复失败，请稍后重试'));
      },
    });
  }, [goBackIfLastOnPage, restoreOne, restoreTarget]);

  const handleConfirmPurge = useCallback((): void => {
    if (!purgeTarget) return;
    purgeOne.mutate(purgeTarget.id, {
      onSuccess: (result: RecycleBinMutationResponse) => {
        toast.success(`已彻底删除 ${result.demandNo}`);
        setPurgeTarget(null);
        goBackIfLastOnPage();
      },
      onError: (mutationError: unknown) => {
        logger.error('彻底删除回收站需求失败', mutationError);
        toast.error(extractApiErrorMessage(mutationError, '彻底删除失败，请稍后重试'));
      },
    });
  }, [goBackIfLastOnPage, purgeOne, purgeTarget]);

  const isMobile = useIsMobile();
  const columns = useMemo(
    () =>
      buildRecycleBinColumns({
        isMobile,
        onRequestRestore: setRestoreTarget,
        onRequestPurge: setPurgeTarget,
        pending: restoreOne.isPending || purgeOne.isPending,
      }),
    [isMobile, purgeOne.isPending, restoreOne.isPending],
  );

  return (
    <div className="mx-auto w-full max-w-[1300px] space-y-8 px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl font-bold tracking-tight md:text-6xl">回收站</h1>
        </div>
      </header>

      <Card>
        <CardContent className="p-4">
          <RecycleBinFilters
            keywordInput={keywordInput}
            onKeywordInputChange={setKeywordInput}
            onKeywordCommit={handleKeywordCommit}
            status={status}
            onStatusChange={handleStatusChange}
          />
        </CardContent>
      </Card>

      {isLoading ? (
        <RecycleBinSkeleton />
      ) : isError ? (
        <Card>
          <CardContent className="p-0">
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <AlertCircle className="size-6" aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>回收站加载失败</EmptyTitle>
                <EmptyDescription>
                  {extractApiErrorMessage(error, '回收站加载失败，请稍后重试')}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void refetch();
                  }}
                >
                  重试
                </Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="min-w-0 overflow-hidden rounded-lg p-0">
            {isMobile && items.length > 0 && (
              <p className="border-b px-3 py-2 text-xs text-muted-foreground">
                左右滑动查看详情、恢复或彻底删除
              </p>
            )}
            <Table<RecycleBinItem>
              columns={columns}
              dataSource={items}
              rowKey="id"
              loading={isFetching}
              scroll={{ x: 1440, y: 520 }}
              pagination={{
                current: page,
                pageSize,
                total,
                showLessItems: true,
                responsive: true,
                showSizeChanger: true,
                showTotal: (count: number) => (
                  <span className="tnum">共 {count} 条</span>
                ),
                onChange: (nextPage: number, nextPageSize: number) => {
                  setPage(nextPage);
                  setPageSize(nextPageSize);
                },
              }}
              locale={{
                emptyText: (
                  <Empty className="py-12">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Trash2 className="size-6" aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>暂无已删除的需求</EmptyTitle>
                      <EmptyDescription>
                        {keyword || status !== 'all'
                          ? '没有符合当前筛选条件的需求，调整筛选后再试'
                          : '删除的需求会进入回收站，可在此恢复或彻底删除'}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ),
              }}
            />
          </CardContent>
        </Card>
      )}

      <RestoreConfirm
        target={restoreTarget}
        pending={restoreOne.isPending}
        onOpenChange={(nextOpen: boolean) => {
          if (!nextOpen) setRestoreTarget(null);
        }}
        onConfirm={handleConfirmRestore}
      />

      <PurgeConfirm
        target={purgeTarget}
        pending={purgeOne.isPending}
        onOpenChange={(nextOpen: boolean) => {
          if (!nextOpen) setPurgeTarget(null);
        }}
        onConfirm={handleConfirmPurge}
      />
    </div>
  );
};

export default RecycleBin;
