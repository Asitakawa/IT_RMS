import type { ReactNode } from 'react';
import { Archive, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { UserDisplay } from '@/components/business-ui/user-display';
import { PriorityTag, StatusTag } from '@client/src/components/demand-tags';
import type { DemandDetail, DemandStatus } from '@shared/api.interface';
import { CcDemandDialog } from './CcDemandDialog';
import { formatDate, formatDateTime } from './utils';

interface DetailHeaderProps {
  demand: DemandDetail;
  /** 归档提示仅管理区详情（/manage/demands/:id）显示，用户区不暴露归档状态 */
  isManageZone: boolean;
}

/** 各状态下一句说明，帮用户判断现在该由谁推进 */
const STATUS_HINTS: Record<DemandStatus, string> = {
  new: '需求已提交，等待部门负责人审批。',
  pending_assignment: '所属部门暂未配置负责人，等待管理员指派审批人。',
  rejected: '审批被驳回，需求提交人可修改后重新提交。',
  queued: '需求在排队中，IT 评估通道名额空出后自动进入评估。',
  evaluating: '部门审批已通过，等待 IT 负责人完成评估。',
  on_hold: '需求暂定挂起，IT 会与对接人同步进展，可重新评估继续推进。',
  scheduled: '评估已完成，等待 IT 分派执行任务。',
  in_progress: '执行任务进行中，执行人可更新进度，全部完成后进入验收。',
  pending_acceptance: '执行已完成，等待需求提交人验收。',
  closed: '需求已验收结束，归档可查。',
  declined: '评估结论为不予执行，需求不再推进。',
  cancelled: '需求已取消，不再继续流转。',
};

const MetaItem = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
    <span className="text-[12px] text-muted-foreground">{label}</span>
    <span className="min-w-0 text-[13px] text-foreground [overflow-wrap:anywhere]">{children}</span>
  </div>
);

export const DetailHeader = ({ demand, isManageZone }: DetailHeaderProps) => {
  const navigate = useNavigate();

  return (
    <div className="space-y-4">
      <Button
        variant="ghost"
        size="sm"
        aria-label="返回上一页"
        className="-ml-2 text-muted-foreground"
        onClick={() => navigate(-1)}
      >
        <ArrowLeft aria-hidden="true" />
        返回
      </Button>

      <header className="border-b border-border/60 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tnum text-[13px] font-medium text-muted-foreground">
              {demand.demandNo}
            </span>
            <StatusTag status={demand.status} />
            <PriorityTag priority={demand.priority} />
          </div>
          <CcDemandDialog demand={demand} />
        </div>

        <h1 className="mt-3 text-4xl font-bold leading-[1.15] tracking-tight text-foreground line-clamp-2 break-words md:text-5xl">
          {demand.title}
        </h1>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          <MetaItem label="部门">{demand.department || '—'}</MetaItem>
          <MetaItem label="提交人">
            <UserDisplay value={[demand.submitterId]} size="small" />
          </MetaItem>
          <MetaItem label="提交时间">
            <span className="tnum">{formatDateTime(demand.createdAt)}</span>
          </MetaItem>
          <MetaItem label="期望上线">
            <span className="tnum">{formatDate(demand.expectedDate)}</span>
          </MetaItem>
          <MetaItem label="分类">{demand.categoryName ?? '未分类'}</MetaItem>
        </div>

        <p
          className={cn(
            'mt-3 text-[13px] leading-relaxed',
            demand.status === 'rejected' || demand.status === 'declined'
              ? 'font-medium text-destructive'
              : 'text-muted-foreground',
          )}
        >
          {STATUS_HINTS[demand.status]}
        </p>
      </header>

      {demand.archived && isManageZone ? (
        <div className="rounded-sm border border-border bg-muted/60 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-[13px] leading-relaxed text-muted-foreground">
            <Archive className="size-4 shrink-0" aria-hidden="true" />
            该需求已归档，归档与恢复操作在管理后台台账进行
          </p>
        </div>
      ) : null}
    </div>
  );
};
