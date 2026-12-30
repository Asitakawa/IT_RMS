import type { CSSProperties, ReactNode } from 'react';
import { UserDisplay } from '@/components/business-ui/user-display';
import { currentEvaluations, SIGN_MODE_NAME } from '@client/src/utils/evaluation-policy';
import type { DemandDetail, EvaluationConclusion } from '@shared/api.interface';
import {
  EVALUATION_CONCLUSION_LABELS,
  EXECUTION_MODE_LABELS,
} from '@shared/api.interface';
import { DetailCard } from './DetailCard';
import { formatDate, formatDateTime } from './utils';

interface EvaluationCardProps {
  demand: DemandDetail;
  /** 是否展示工时评估/协同人等内部字段（管理区、管理员、评估人视角） */
  showInternals?: boolean;
}

const CONCLUSION_COLOR_VARS: Record<EvaluationConclusion, string> = {
  execute: 'var(--status-progress)',
  on_hold: 'var(--status-hold)',
  declined: 'var(--status-declined)',
};

/** 结论由各去向专属字段反推：不予执行理由 > 暂定原因 > 执行计划字段 */
const resolveConclusion = (demand: DemandDetail): EvaluationConclusion | null => {
  if (demand.declinedReason) return 'declined';
  if (demand.onHoldReason) return 'on_hold';
  if (demand.plannedLaunchDate || demand.executionMode || demand.estimatedWorkload) {
    return 'execute';
  }
  return null;
};

const MetaCell = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <div className="space-y-1">
    <p className="text-[12px] text-muted-foreground">{label}</p>
    <div className="text-[13px] text-foreground break-words">{children}</div>
  </div>
);

export const EvaluationCard = ({ demand, showInternals = false }: EvaluationCardProps) => {
  const hasEvaluation: boolean = Boolean(demand.evaluatedAt || demand.evaluationFeedback);
  if (!hasEvaluation || demand.status === 'evaluating') return null;

  const conclusion: EvaluationConclusion | null = resolveConclusion(demand);
  const tasks = currentEvaluations(demand.approvalTasks);
  // 重评保留原始任务意见，最终结论和来源以需求记录为准。
  const revisited = demand.statusLogs.some(log =>
    log.action === 'evaluate' && log.fromStatus === 'on_hold' &&
    (!tasks.length || log.createdAt >= tasks[0].createdAt),
  );
  const source = tasks.find(task =>
    task.status === 'approved' && task.approverId === demand.evaluatedById &&
    task.evaluationConclusion === conclusion,
  );
  const rank = source?.evaluationPayload?.evaluatorOrder;

  return (
    <DetailCard title="评估结论">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {conclusion ? (
            <span
              className="status-tag"
              style={{ '--status-color': CONCLUSION_COLOR_VARS[conclusion] } as CSSProperties}
            >
              {EVALUATION_CONCLUSION_LABELS[conclusion]}
            </span>
          ) : null}
          {(revisited || source) && (
            <span className="rounded bg-secondary px-2 py-1 text-xs text-violet">
              {revisited ? '挂起后重评' : source && SIGN_MODE_NAME[source.signMode]}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-muted-foreground">{revisited || source ? '采用方案来自' : '评估人'}</span>
            {demand.evaluatedById ? (
              <UserDisplay value={[demand.evaluatedById]} size="small" />
            ) : (
              <span className="text-[13px] text-muted-foreground">—</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] text-muted-foreground">定案时间</span>
            <span className="tnum text-[13px]">{formatDateTime(demand.evaluatedAt)}</span>
          </div>
        </div>

        {!revisited && source && showInternals && tasks.length > 1 && typeof rank === 'number' && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {source.signMode === 'all'
              ? `全员提交后，采用给出最终结论的评估人中排名最前者的方案（第 ${rank} 位）。`
              : '采用首个有效提交的方案，其余评估任务已跳过。'}
          </p>
        )}

        <div className="rounded-sm border border-border bg-muted/50 p-3">
          <p className="text-[12px] text-muted-foreground">需求反馈</p>
          <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed break-words">
            {demand.evaluationFeedback || '暂无需求反馈'}
          </p>
        </div>

        {conclusion === 'execute' ? (
          <div className="grid grid-cols-1 gap-3 rounded-sm border border-border bg-muted/50 p-3 sm:grid-cols-2">
            <MetaCell label="计划上线时间">
              <span className="tnum">{formatDate(demand.plannedLaunchDate)}</span>
            </MetaCell>
            <MetaCell label="执行方式">
              {demand.executionMode ? EXECUTION_MODE_LABELS[demand.executionMode] : '—'}
            </MetaCell>
            {showInternals ? (
              <>
                <MetaCell label="预期工时">
                  <span className="tnum">
                    {demand.estimatedWorkload ? `${demand.estimatedWorkload} 小时` : '—'}
                  </span>
                </MetaCell>
                <MetaCell label="协同人">
                  {demand.collaboratorIds.length > 0 ? (
                    <UserDisplay value={demand.collaboratorIds} size="small" />
                  ) : (
                    <span className="text-muted-foreground">未指定</span>
                  )}
                </MetaCell>
              </>
            ) : null}
            {demand.executionMode === 'external' ? (
              <p className="text-[12px] leading-relaxed text-muted-foreground sm:col-span-2">
                外包需求：任务完成前须在「过程材料」上传供应商资料。
              </p>
            ) : null}
          </div>
        ) : null}

        {conclusion === 'on_hold' ? (
          <div className="space-y-3 rounded-sm border border-border bg-muted/50 p-3">
            <div>
              <p className="text-[12px] text-muted-foreground">暂定原因</p>
              <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed break-words">
                {demand.onHoldReason || '—'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-[12px] text-muted-foreground">暂定对接人</p>
              {demand.onHoldContactId ? (
                <UserDisplay value={[demand.onHoldContactId]} size="small" />
              ) : (
                <p className="text-[13px] text-muted-foreground">—</p>
              )}
            </div>
          </div>
        ) : null}

        {conclusion === 'declined' ? (
          <div className="rounded-sm border border-border bg-muted/50 p-3">
            <p className="text-[12px] text-muted-foreground">不予执行理由</p>
            <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed break-words">
              {demand.declinedReason || '—'}
            </p>
          </div>
        ) : null}
      </div>
    </DetailCard>
  );
};
