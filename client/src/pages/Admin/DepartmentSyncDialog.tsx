import { useEffect } from 'react';
import { CornerDownRight, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useApplyFeishuSync,
  usePreviewFeishuSync,
} from '@client/src/hooks/use-admin-config';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  FeishuSyncDepartmentPreview,
  FeishuSyncPreviewResult,
} from '@shared/api.interface';

/** 部门动作徽标：新建紫 / 回填灰 / 跳过红 */
const DeptActionBadge = ({ item }: { item: FeishuSyncDepartmentPreview }) => {
  if (item.action === 'create') {
    return (
      <span className="rounded-[4px] bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-violet">
        新建
      </span>
    );
  }
  if (item.action === 'update') {
    return (
      <span className="rounded-[4px] bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
        回填
      </span>
    );
  }
  return (
    <span className="rounded-[4px] bg-destructive/10 px-1.5 py-0.5 text-[11px] text-destructive">
      跳过
    </span>
  );
};

/** 负责人行：飞书姓名 + 写入动作说明 */
const LeaderLine = ({ item }: { item: FeishuSyncDepartmentPreview }) => {
  const leader = item.leader;
  if (!leader) {
    return (
      <span className="text-[12px] text-muted-foreground">
        负责人：未设置（跳过写入）
      </span>
    );
  }
  if (item.leaderAction === 'set') {
    return (
      <span className="text-[12px] text-muted-foreground">
        负责人：<span className="text-foreground">{leader.name ?? '未设置'}</span>
        （{leader.miaodaUserId ? '将写入' : '无法映射，跳过'}）
      </span>
    );
  }
  if (item.leaderAction === 'skip') {
    return (
      <span className="text-[12px] text-muted-foreground">
        负责人：{leader.name ?? '未设置'}
        （{item.leaderSkipReason ?? '跳过'}）
      </span>
    );
  }
  return (
    <span className="text-[12px] text-muted-foreground">
      负责人：{leader.name ?? '未设置'}（与系统一致）
    </span>
  );
};

/** 预览列表骨架：与最终部门行同构 */
const PreviewSkeleton = () => (
  <div className="divide-y">
    {Array.from({ length: 8 }).map((_, index: number) => (
      <div key={index} className="flex items-center gap-3 px-4 py-3">
        <Skeleton className="size-4 shrink-0 rounded-[4px]" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="ml-auto h-5 w-14 rounded-[4px]" />
        <Skeleton className="h-4 w-40" />
      </div>
    ))}
  </div>
);

interface DepartmentSyncDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** 从飞书同步部门架构与负责人：打开自动拉预览报告，确认后执行写入 */
const DepartmentSyncDialog = ({
  open,
  onOpenChange,
}: DepartmentSyncDialogProps) => {
  const preview = usePreviewFeishuSync();
  const apply = useApplyFeishuSync();
  const data = preview.data as FeishuSyncPreviewResult | undefined;

  useEffect(() => {
    if (!open || preview.isPending) return;
    preview.mutate();
    // 打开时重新拉取预览；mutate 引用稳定
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApply = () => {
    apply.mutate(undefined, {
      onSuccess: (result) => {
        const parts = [
          `新建 ${result.created} 个部门`,
          `回填 ${result.updated} 个部门`,
          `负责人写入 ${result.leadersWritten} 个`,
        ];
        if (result.skipped.length > 0 || result.leadersSkipped.length > 0) {
          toast.warning(`同步完成：${parts.join('，')}；部分条目跳过（详见预览）`);
        } else {
          toast.success(`同步完成：${parts.join('，')}`);
        }
        onOpenChange(false);
      },
      onError: (error: unknown) =>
        toast.error(extractApiErrorMessage(error)),
    });
  };

  const isPending = preview.isPending || apply.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>从飞书同步部门架构</DialogTitle>
          <DialogDescription>
            拉取飞书通讯录的部门树与负责人：一级部门映射大类、二级映射小类、更深层级并入直属二级；确认后写入系统，已有部门按名称续用，不会删除系统现有部门。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {preview.isError ? (
            <div className="rounded-sm border border-destructive/30 bg-destructive/5 px-3 py-2.5">
              <p className="text-[13px] text-destructive">
                {extractApiErrorMessage(preview.error)}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                disabled={isPending}
                onClick={() => preview.mutate()}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                重试
              </Button>
            </div>
          ) : preview.isPending ? (
            <PreviewSkeleton />
          ) : data ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                <span>
                  飞书部门共
                  <span className="tnum font-semibold text-foreground">
                    {data.stats.feishuCount}
                  </span>
                  个
                </span>
                <span>
                  新建
                  <span className="tnum font-semibold text-violet">
                    {data.stats.create}
                  </span>
                </span>
                <span>
                  回填
                  <span className="tnum font-semibold text-foreground">
                    {data.stats.update}
                  </span>
                </span>
                <span>
                  跳过
                  <span className="tnum font-semibold text-destructive">
                    {data.stats.skip}
                  </span>
                </span>
                <span>
                  负责人写入
                  <span className="tnum font-semibold text-violet">
                    {data.stats.leaderSet}
                  </span>
                  /保持
                  <span className="tnum font-semibold text-foreground">
                    {data.stats.leaderKeep}
                  </span>
                  /跳过
                  <span className="tnum font-semibold text-destructive">
                    {data.stats.leaderSkip}
                  </span>
                </span>
              </div>

              <ul className="max-h-[320px] divide-y overflow-y-auto rounded-sm border border-border">
                {data.departments.map((item) => (
                  <li
                    key={item.openDepartmentId}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5"
                  >
                    {item.level === 2 ? (
                      <CornerDownRight
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[13px]">
                      {item.name}
                    </span>
                    <DeptActionBadge item={item} />
                    {item.action === 'skip' && item.skipReason ? (
                      <span className="text-[11px] text-destructive">
                        {item.skipReason}
                      </span>
                    ) : null}
                    <LeaderLine item={item} />
                  </li>
                ))}
              </ul>

              {data.deepMerged.length > 0 ? (
                <p className="text-[12px] text-muted-foreground">
                  更深层级已并入直属二级：{data.deepMerged.join('；')}
                </p>
              ) : null}
              {data.existingOnly.length > 0 ? (
                <p className="text-[12px] text-muted-foreground">
                  仅系统存在（不删除）：{data.existingOnly.join('、')}
                </p>
              ) : null}
            </>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={isPending || !data}
            onClick={handleApply}
          >
            {apply.isPending ? '同步中…' : '确认执行同步'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DepartmentSyncDialog;
