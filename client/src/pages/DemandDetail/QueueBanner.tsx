import { Hourglass } from 'lucide-react';
import type { DemandDetail } from '@shared/api.interface';

interface QueueBannerProps {
  demand: DemandDetail;
}

/** 排队中信息条：仅 status==='queued' 时渲染，提示前面还有多少个需求在等名额 */
export const QueueBanner = ({ demand }: QueueBannerProps) => {
  if (demand.status !== 'queued') {
    return null;
  }

  const aheadCount: number | null = demand.queueAheadCount;

  return (
    <div
      role="status"
      className="rounded-sm border border-primary/20 bg-primary/10 px-3 py-2.5"
    >
      <p className="flex items-start gap-1.5 text-[13px] leading-relaxed text-foreground">
        <Hourglass className="mt-0.5 size-4 shrink-0 text-violet" aria-hidden="true" />
        <span className="break-words">
          排队中：当前 IT 评估通道已满，
          {aheadCount === null ? (
            '前面还有未完成的需求。'
          ) : (
            <>
              前面还有{' '}
              <span className="tnum font-semibold text-violet">{aheadCount}</span>{' '}
              个需求。
            </>
          )}
          名额空出后自动按顺序进入评估。
        </span>
      </p>
    </div>
  );
};
