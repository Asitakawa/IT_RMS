import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { ArrowLeft, History, Hourglass, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getQueueStatus } from '@client/src/api/queue';
import DemandForm from '@client/src/components/demand-form/demand-form';
import {
  clearDemandDraft,
  isDemandDraftEmpty,
  readDemandDraft,
  type DemandDraft,
} from '@client/src/hooks/use-demand-draft';

const DemandNew: React.FC = () => {
  const [draft, setDraft] = useState<DemandDraft | null>(null);
  const [restoreDraft, setRestoreDraft] = useState<DemandDraft | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // 排队机制提示条：启用且有数据时才渲染，加载失败静默不展示
  const { data: queueStatus } = useQuery({
    queryKey: ['queue-status'],
    queryFn: getQueueStatus,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // 挂载时检测本地草稿，非空才提示恢复
  useEffect(() => {
    const stored: DemandDraft | null = readDemandDraft();
    if (stored && !isDemandDraftEmpty(stored)) {
      setDraft(stored);
    }
  }, []);

  const handleRestoreDraft = useCallback((): void => {
    setRestoreDraft(draft);
    setDraft(null);
  }, [draft]);

  const handleDiscardDraft = useCallback((): void => {
    clearDemandDraft();
    setDraft(null);
  }, []);

  const handleRestoreApplied = useCallback((): void => {
    setRestoreDraft(null);
  }, []);

  const handleBeforeUnload = useCallback((event: BeforeUnloadEvent): void => {
    event.preventDefault();
    event.returnValue = '';
  }, []);

  // 表单有未保存内容时，关闭 / 刷新标签页给出原生确认
  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedChanges, handleBeforeUnload]);

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl font-bold tracking-tight md:text-6xl">
            提交需求
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/assets/new">申请办公资产</Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link to="/demands">
              <ArrowLeft className="size-4" aria-hidden="true" />
              返回台账
            </Link>
          </Button>
        </div>
      </header>

      {draft ? (
        <div
          role="status"
          className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/60 px-4 py-3"
        >
          <History className="size-4 shrink-0 text-violet" aria-hidden="true" />
          <div className="min-w-0 flex-1 basis-[180px]">
            <p className="text-[13px] font-medium">检测到未提交的草稿</p>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              {draft.savedAt
                ? `上次保存于 ${dayjs(draft.savedAt).format('YYYY-MM-DD HH:mm')}`
                : '可以恢复上次填写的内容继续编辑'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={handleDiscardDraft}>
              丢弃草稿
            </Button>
            <Button type="button" size="sm" onClick={handleRestoreDraft}>
              恢复草稿
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="关闭草稿提示"
              onClick={() => setDraft(null)}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {queueStatus?.enabled === true ? (
        <div
          role="status"
          className="mt-6 flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/10 px-4 py-3"
        >
          <Hourglass
            className="mt-0.5 size-4 shrink-0 text-violet"
            aria-hidden="true"
          />
          <p className="text-[13px] leading-6 text-violet">
            当前 IT 评估通道繁忙：正在处理{' '}
            <span className="tnum font-semibold">
              {queueStatus.processingCount}
            </span>{' '}
            个需求，另有{' '}
            <span className="tnum font-semibold">{queueStatus.queuedCount}</span>{' '}
            个排队中。需求审批通过后若通道已满将自动排队，按顺序进入评估。
          </p>
        </div>
      ) : null}

      <div className="mt-8">
        <Card>
          <CardContent className="min-w-0 p-4 sm:p-6">
            <DemandForm
              restoreDraft={restoreDraft}
              onRestoreApplied={handleRestoreApplied}
              onDirtyChange={setHasUnsavedChanges}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default DemandNew;
