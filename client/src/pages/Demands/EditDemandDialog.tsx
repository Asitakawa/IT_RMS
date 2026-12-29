import { toast } from 'sonner';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import DemandForm from '@client/src/components/demand-form/demand-form';
import type {
  DemandFormDefaultValues,
  DemandFormSubmitValues,
} from '@client/src/components/demand-form/demand-form';
import { useDemandDetail, useUpdateDemand } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { DemandDetail, DemandSummary } from '@shared/api.interface';

interface EditDemandDialogProps {
  open: boolean;
  demandId: string;
  onOpenChange: (open: boolean) => void;
}

const toDefaultValues = (detail: DemandDetail): DemandFormDefaultValues => ({
  title: detail.title,
  description: detail.description,
  categoryId: detail.categoryId,
  priority: detail.priority,
  expectedDate: detail.expectedDate,
  /** 存量孤儿行可能无部门 id，按空处理让用户重新选择 */
  departmentId: detail.departmentId ?? '',
  attachments: detail.attachments,
});

/** 台账编辑需求：拉全量字段回填，保存后重新进入审批流程 */
const EditDemandDialog: React.FC<EditDemandDialogProps> = ({
  open,
  demandId,
  onOpenChange,
}) => {
  const { data: detail, isLoading, isError, refetch } = useDemandDetail(
    open ? demandId : undefined,
  );
  const updateDemand = useUpdateDemand();

  const handleSubmit = (values: DemandFormSubmitValues): void => {
    if (updateDemand.isPending) return;
    updateDemand.mutate(
      { id: demandId, body: values },
      {
        onSuccess: (_result: DemandSummary) => {
          toast.success('修改已保存');
          onOpenChange(false);
        },
        onError: (error: unknown) => {
          logger.error('保存需求修改失败', error);
          toast.error(extractApiErrorMessage(error, '保存失败，请稍后重试'));
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto transition-all duration-200 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-semibold">编辑需求</DialogTitle>
          <DialogDescription>
            {detail
              ? `修改 ${detail.demandNo} 的需求信息，保存后将重新进入审批流程`
              : '修改需求信息，保存后将重新进入审批流程'}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-4" aria-busy="true" aria-label="正在加载需求详情">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-24 w-full" />
            <div className="flex gap-4">
              <Skeleton className="h-9 flex-1" />
              <Skeleton className="h-9 flex-1" />
            </div>
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-40" />
          </div>
        ) : isError || !detail ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-10 text-center">
            <AlertTriangle className="size-6 text-destructive" aria-hidden="true" />
            <p className="text-[13px] text-muted-foreground">
              需求详情加载失败，请重试或先关闭弹窗
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
              重新加载
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <DemandForm
              key={demandId}
              mode="edit"
              defaultValues={toDefaultValues(detail)}
              submitting={updateDemand.isPending}
              onSubmit={handleSubmit}
            />
            <p className="flex items-start gap-1.5 rounded-sm border border-dashed border-border bg-muted/50 px-3 py-2 text-[13px] text-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              保存后将重新开始审批流程
            </p>
            {updateDemand.isPending ? (
              <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                正在保存修改…
              </p>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default EditDemandDialog;
