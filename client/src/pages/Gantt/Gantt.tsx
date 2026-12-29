import type React from 'react';
import { useMemo, useState } from 'react';
import { AlertCircle, CalendarRange } from 'lucide-react';
import dayjs from 'dayjs';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useGanttExecutions } from '@client/src/hooks/use-executions';
import { useDemandTimeline } from '@client/src/hooks/use-demand-timeline';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  DemandTimelineQuery,
  ExecutionItem,
  GanttQuery,
} from '@shared/api.interface';
import DemandPhaseChart from './DemandPhaseChart';
import GanttFilters from './GanttFilters';
import type { DemandStatusFilter } from './GanttFilters';

export interface GanttProps {
  /** 用户区传 mine（仅看我提出的需求），管理区传 all（全量） */
  perspective?: 'mine' | 'all';
}

const Gantt: React.FC<GanttProps> = ({ perspective = 'mine' }) => {
  const [demandStatus, setDemandStatus] = useState<DemandStatusFilter>('all');
  const [from, setFrom] = useState<Date | undefined>(undefined);
  const [to, setTo] = useState<Date | undefined>(undefined);
  const [includeFinished, setIncludeFinished] = useState<boolean>(false);

  const fromText = from ? dayjs(from).format('YYYY-MM-DD') : undefined;
  const toText = to ? dayjs(to).format('YYYY-MM-DD') : undefined;

  /** 用户区（mine）只看我提出的需求，admin 视角（all）不过滤 */
  const isUserZone = perspective === 'mine';

  /** 执行任务仅用于标出超期未完成的需求（默认只取未完成任务，已归档需求始终排除） */
  const executionQuery = useMemo<GanttQuery>(
    () => ({
      mine: isUserZone ? true : undefined,
    }),
    [isUserZone],
  );

  /** 需求阶段视图默认只显示未完结需求，开关打开后含全部 */
  const timelineQuery = useMemo<DemandTimelineQuery>(
    () => ({
      statusGroup: demandStatus === 'all' ? undefined : demandStatus,
      from: fromText,
      to: toText,
      includeFinished: includeFinished ? true : undefined,
      mine: isUserZone ? true : undefined,
    }),
    [demandStatus, fromText, toText, includeFinished, isUserZone],
  );

  const executionsQuery = useGanttExecutions(executionQuery);
  const demandTimelineQuery = useDemandTimeline(timelineQuery, true);

  const executions = useMemo<ExecutionItem[]>(
    () => executionsQuery.data ?? [],
    [executionsQuery.data],
  );
  const timelineItems = useMemo(
    () => demandTimelineQuery.data ?? [],
    [demandTimelineQuery.data],
  );

  const overdueDemandIds = useMemo<ReadonlySet<string>>(() => {
    const todayMs = dayjs().startOf('day').valueOf();
    const ids = executions
      .filter(
        (item: ExecutionItem) =>
          item.status !== 'done' &&
          item.actualEnd === null &&
          Boolean(item.planEnd) &&
          dayjs(`${item.planEnd}T00:00:00`).valueOf() < todayMs,
      )
      .map((item: ExecutionItem) => item.demandId);
    return new Set<string>(ids);
  }, [executions]);

  const handleReset = () => {
    setDemandStatus('all');
    setFrom(undefined);
    setTo(undefined);
    setIncludeFinished(false);
  };

  const hasFilters =
    demandStatus !== 'all' || Boolean(from) || Boolean(to);

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight">
            {perspective === 'all' ? '需求甘特图（全量）' : '我的甘特图'}
          </h1>
        </div>
      </header>

      <div className="mt-8 space-y-8">
        <GanttFilters
          perspective={perspective}
          demandStatus={demandStatus}
          onDemandStatusChange={setDemandStatus}
          from={from}
          onFromChange={setFrom}
          to={to}
          onToChange={setTo}
          includeFinished={includeFinished}
          onIncludeFinishedChange={setIncludeFinished}
          onReset={handleReset}
        />

        {demandTimelineQuery.isLoading ? (
          <Card className="p-6">
            <Skeleton className="h-[420px] w-full rounded-lg" />
          </Card>
        ) : demandTimelineQuery.isError ? (
          <Alert variant="destructive">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertTitle>甘特图数据加载失败</AlertTitle>
            <AlertDescription>
              {extractApiErrorMessage(demandTimelineQuery.error)}
            </AlertDescription>
          </Alert>
        ) : timelineItems.length === 0 ? (
          <Card className="p-6">
            <Empty>
              <EmptyMedia variant="icon">
                <CalendarRange className="size-10" aria-hidden="true" />
              </EmptyMedia>
              <EmptyHeader>
                <EmptyTitle>
                  {hasFilters ? '当前筛选下没有需求' : '暂无需求可展示'}
                </EmptyTitle>
                <EmptyDescription>
                  {hasFilters
                    ? '调整或重置筛选条件后再试'
                    : '提交需求并进入流转后，这里会展示每个需求的全流程阶段'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </Card>
        ) : (
          <DemandPhaseChart
            items={timelineItems}
            perspective={perspective}
            overdueDemandIds={overdueDemandIds}
          />
        )}
      </div>
    </div>
  );
};

export default Gantt;
