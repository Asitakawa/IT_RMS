import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { FileQuestion } from 'lucide-react';
import { useCurrentUserProfile } from '@lark-apaas/client-toolkit/hooks/useCurrentUserProfile';
import { UserDisplay } from '@/components/business-ui/user-display';
import { SIGN_MODE_NAME } from '@client/src/utils/evaluation-policy';
import { EVALUATION_CONCLUSION_LABELS } from '@shared/api.interface';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { isValidDemandId, useDemandDetail } from '@client/src/hooks/use-demands';
import { DetailHeader } from './DetailHeader';
import { QueueBanner } from './QueueBanner';
import { DescriptionCard } from './DescriptionCard';
import { AttachmentCard } from './AttachmentCard';
import { EvaluationCard } from './EvaluationCard';
import { ClosureMaterialsCard } from './ClosureMaterialsCard';
import { CommentPanel } from './CommentPanel';
import { StatusTimeline } from './StatusTimeline';
import { ActionPanel } from './ActionPanel';
import { DetailSkeleton } from './DetailSkeleton';

const DetailErrorState = () => {
  const navigate = useNavigate();

  return (
    <div className="gate-page rise">
      <Card className="bg-card">
        <Empty className="py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileQuestion className="size-6" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>未找到该需求</EmptyTitle>
            <EmptyDescription>
              需求可能已被删除或你无权查看，请从需求台账重新进入
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="outline" onClick={() => navigate(-1)}>
                返回上一页
              </Button>
              <Button onClick={() => navigate('/demands')}>去我的需求</Button>
            </div>
          </EmptyContent>
        </Empty>
      </Card>
    </div>
  );
};

const DemandDetail = () => {
  const { id } = useParams<{ id: string }>();
  const isManageZone: boolean = useLocation().pathname.startsWith('/manage');
  const userInfo = useCurrentUserProfile();
  const currentUserId: string | undefined = userInfo?.user_id;
  const { data, isLoading, error } = useDemandDetail(id);

  if (!isValidDemandId(id)) {
    return <DetailErrorState />;
  }

  if (isLoading) {
    return (
      <div className="rise">
        <DetailSkeleton />
      </div>
    );
  }

  if (error || !data) {
    return <DetailErrorState />;
  }

  const isSubmitter: boolean = data.viewerIsSubmitter;
  /** 工时评估/协同人属内部字段：管理区、管理员、评估人（当前评估人或历史评估人）可见，普通需求人不可见 */
  const showEvaluationInternals: boolean =
    isManageZone ||
    data.viewerIsAdmin ||
    (Boolean(currentUserId) &&
      (data.evaluationAssigneeIds.includes(currentUserId) ||
        data.evaluatedById === currentUserId));

  return (
    <div className="gate-page gate-stack rise">
      <DetailHeader demand={data} isManageZone={isManageZone} />

      <QueueBanner demand={data} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <DescriptionCard demand={data} />
          {data.attachments.length > 0 ? (
            <AttachmentCard attachments={data.attachments} />
          ) : null}
          <EvaluationCard demand={data} showInternals={showEvaluationInternals} />
          <CommentPanel demandId={data.id} comments={data.comments} />
          <ClosureMaterialsCard demand={data} currentUserId={currentUserId} />
        </div>

        <div className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          <ActionPanel
            demand={data}
            isSubmitter={isSubmitter}
            currentUserId={currentUserId}
            isManageZone={isManageZone}
          />
          {data.approvalTasks.length > 0 && <section className="space-y-3 rounded-lg border bg-card p-4 text-sm">
            <strong>审批记录</strong>
            {data.approvalTasks.map(t => <div key={t.id}>
              {t.approverType === 'evaluation' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>{t.nodeName} · {SIGN_MODE_NAME[t.signMode]}</span>
                  {(showEvaluationInternals || currentUserId === t.approverId) &&
                    <UserDisplay value={[t.approverId]} size="small" />}
                  <span className="text-xs text-muted-foreground">
                    {({pending:data.status === 'evaluating' ? '待评估' : '未开始',approved:'已提交',rejected:'已驳回',skipped:'已跳过'})[t.status]}
                    {t.evaluationConclusion && (showEvaluationInternals || currentUserId === t.approverId) &&
                      ` · ${EVALUATION_CONCLUSION_LABELS[t.evaluationConclusion]}`}
                  </span>
                </div>
              ) : <div>{t.nodeName} · {({pending:'待处理',approved:'已通过',rejected:'已驳回',skipped:'已跳过'})[t.status]}</div>}
              {t.status === 'skipped' && t.comment && <p className="text-xs text-muted-foreground">{t.comment}</p>}
            </div>)}
          </section>}
          <StatusTimeline logs={data.statusLogs} />
        </div>
      </div>
    </div>
  );
};

export default DemandDetail;
