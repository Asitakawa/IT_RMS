import { UserDisplay } from '@/components/business-ui/user-display';
import { cn } from '@/lib/utils';
import type { ExecutionLogItem } from '@shared/api.interface';
import {
  EXECUTION_LOG_ACTION_LABELS,
  EXECUTION_STATUS_LABELS,
  isExecutionStatus,
} from '@shared/api.interface';
import { formatDateTime } from './utils';

interface ExecutionLogListProps {
  logs: ExecutionLogItem[];
  className?: string;
}

const statusLabel = (value: string | null): string | null =>
  value && isExecutionStatus(value) ? EXECUTION_STATUS_LABELS[value] : null;

const progressLabel = (value: number | null): string =>
  value === null ? '—' : `${value}%`;

/** 任务更新记录：进度 / 转交 / 任务调整逐次留痕，倒序由接口返回 */
export const ExecutionLogList = ({ logs, className }: ExecutionLogListProps) => {
  if (!logs || logs.length === 0) return null;

  return (
    <div className={cn('space-y-2 border-t border-border/60 pt-2.5', className)}>
      <span className="text-[12px] font-semibold text-muted-foreground">更新记录</span>
      <ol className="space-y-0">
        {logs.map((log: ExecutionLogItem, index: number) => {
          const isLast: boolean = index === logs.length - 1;
          const fromLabel: string | null = statusLabel(log.fromStatus);
          const toLabel: string | null = statusLabel(log.toStatus);
          const showProgress: boolean =
            log.action === 'progress' &&
            (log.fromProgress !== null || log.toProgress !== null);
          const showStatus: boolean =
            log.action === 'progress' &&
            fromLabel !== null &&
            toLabel !== null &&
            fromLabel !== toLabel;
          const notifiedIds: string[] = [
            ...new Set([...log.mentionedUserIds, ...log.ccUserIds]),
          ].filter((id: string) => id !== log.operatorId);

          return (
            <li key={log.id} className="relative flex gap-2.5 pb-3 last:pb-0">
              {!isLast ? (
                <span
                  className="absolute bottom-0 left-[3px] top-3 w-px bg-border"
                  aria-hidden="true"
                />
              ) : null}
              <span
                className="relative mt-1.5 size-1.5 shrink-0 rounded-full bg-border"
                aria-hidden="true"
              />

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {log.operatorId ? (
                      <UserDisplay value={[log.operatorId]} size="small" />
                    ) : (
                      <span className="text-[12px] text-muted-foreground">系统</span>
                    )}
                    <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {EXECUTION_LOG_ACTION_LABELS[log.action]}
                    </span>
                  </div>
                  <span className="tnum text-[11px] text-muted-foreground">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>

                {showProgress ? (
                  <p className="tnum text-[12px] text-muted-foreground">
                    {progressLabel(log.fromProgress)} → {progressLabel(log.toProgress)}
                  </p>
                ) : null}

                {showStatus ? (
                  <p className="text-[12px] text-muted-foreground">
                    {fromLabel} → {toLabel}
                  </p>
                ) : null}

                {log.note ? (
                  <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-muted-foreground break-words">
                    {log.note}
                  </p>
                ) : null}

                {notifiedIds.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] text-muted-foreground">已通知</span>
                    <UserDisplay value={notifiedIds} size="small" />
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
