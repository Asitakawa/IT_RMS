import { History } from 'lucide-react';
import { cn } from '@/lib/utils';
import { UserDisplay } from '@/components/business-ui/user-display';
import { StatusTag } from '@client/src/components/demand-tags';
import type { DemandStatus, StatusLogItem } from '@shared/api.interface';
import { DetailCard } from './DetailCard';
import { formatDateTime, getStatusActionLabel } from './utils';

interface StatusTimelineProps {
  logs: StatusLogItem[];
}

/** 节点圆点：活跃=草绿、驳回=红、终态=灰阶 */
const DOT_CLASSES: Record<DemandStatus, string> = {
  new: 'bg-status-pending',
  pending_assignment: 'bg-status-scheduled',
  rejected: 'bg-status-rejected',
  queued: 'bg-status-pending',
  evaluating: 'bg-status-evaluating',
  on_hold: 'bg-status-hold',
  scheduled: 'bg-status-scheduled',
  in_progress: 'bg-status-progress',
  pending_acceptance: 'bg-status-acceptance',
  closed: 'bg-status-closed',
  declined: 'bg-status-declined',
  cancelled: 'bg-status-cancelled',
};

/** 终态：不再继续流转（驳回可由提交人重新提交，但当前停留不再推进） */
const TERMINAL_STATUSES: DemandStatus[] = ['closed', 'cancelled', 'declined', 'rejected'];

export const StatusTimeline = ({ logs }: StatusTimelineProps) => {
  const orderedLogs: StatusLogItem[] = [...logs].sort(
    (a: StatusLogItem, b: StatusLogItem) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  // 调整计划等操作不产生新的流程阶段，当前标记跟随最近一次状态流转。
  const currentIndex = orderedLogs.findIndex((log) => log.toStatus !== null);

  return (
    <DetailCard title="状态动态">
      {orderedLogs.length === 0 ? (
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <History className="size-4" aria-hidden="true" />
          暂无流转记录
        </div>
      ) : (
        <ol className="space-y-0">
          {orderedLogs.map((log: StatusLogItem, index: number) => {
            const isLast: boolean = index === orderedLogs.length - 1;
            const isCurrent: boolean =
              index === currentIndex &&
              log.toStatus !== null &&
              !TERMINAL_STATUSES.includes(log.toStatus);
            return (
              <li key={log.id} className="relative flex gap-3 pb-4 last:pb-0">
                {!isLast ? (
                  <span
                    className="absolute bottom-0 left-[4px] top-4 w-px bg-border"
                    aria-hidden="true"
                  />
                ) : null}
                <span
                  className={cn(
                    'relative mt-1.5 size-2.5 shrink-0 rounded-full',
                    log.toStatus ? DOT_CLASSES[log.toStatus] : 'bg-border',
                    isCurrent && 'ring-4 ring-violet/25',
                  )}
                  aria-hidden="true"
                />

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span
                      className={cn(
                        'text-[13px] font-semibold',
                        isCurrent ? 'text-violet' : 'text-foreground',
                      )}
                    >
                      {getStatusActionLabel(log.action)}
                    </span>
                    <span className="tnum text-[11px] text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>

                  {isCurrent ? (
                    <div>
                      <span className="rounded-sm bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-violet">
                        当前
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {log.toStatus ? <StatusTag status={log.toStatus} /> : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] text-muted-foreground">操作人</span>
                    {log.operatorId ? (
                      <UserDisplay value={[log.operatorId]} size="small" />
                    ) : (
                      <span className="text-[12px] text-muted-foreground">系统</span>
                    )}
                  </div>

                  {log.note ? (
                    <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-muted-foreground break-words">
                      {log.note}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </DetailCard>
  );
};
