import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import type { RecycleBinItem } from '@shared/api.interface';

interface RecycleBinConfirmProps {
  target: RecycleBinItem | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

/** 恢复确认：恢复后台账可见，记录一并还原 */
export const RestoreConfirm: React.FC<RecycleBinConfirmProps> = ({
  target,
  pending,
  onOpenChange,
  onConfirm,
}) => {
  return (
    <AlertDialog open={target !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent className="transition-all duration-200">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <RotateCcw className="size-4 text-violet" aria-hidden="true" />
            </span>
            恢复这条需求？
          </AlertDialogTitle>
          <AlertDialogDescription>
            <span className="block">
              {target ? `即将恢复 ${target.demandNo}「${target.title}」。` : ''}
            </span>
            <span className="mt-2 block text-[13px] text-muted-foreground">
              恢复后需求连同审批、执行、评论记录一并还原，可在需求台账中查看。
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>取消</AlertDialogCancel>
          <AlertDialogAction
            className="gap-1.5"
            disabled={pending}
            aria-label="确认恢复需求"
            onClick={(event) => {
              // 保持弹窗打开，由调用方在成功后关闭
              event.preventDefault();
              if (pending) return;
              onConfirm();
            }}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="size-4" aria-hidden="true" />
            )}
            {pending ? '恢复中…' : '确认恢复'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

/** 彻底删除确认：永久删除，不可恢复 */
export const PurgeConfirm: React.FC<RecycleBinConfirmProps> = ({
  target,
  pending,
  onOpenChange,
  onConfirm,
}) => {
  return (
    <AlertDialog open={target !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent className="transition-all duration-200">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destructive/10">
              <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />
            </span>
            彻底删除这条需求？
          </AlertDialogTitle>
          <AlertDialogDescription>
            <span className="block">
              {target ? `即将彻底删除 ${target.demandNo}「${target.title}」。` : ''}
            </span>
            <span className="mt-2 block text-[13px] text-destructive">
              彻底删除后该需求及其关联记录将被永久清除，不可恢复。
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>取消</AlertDialogCancel>
          <AlertDialogAction
            className={cn(buttonVariants({ variant: 'destructive' }), 'gap-1.5')}
            disabled={pending}
            aria-label="确认彻底删除需求"
            onClick={(event) => {
              event.preventDefault();
              if (pending) return;
              onConfirm();
            }}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <AlertTriangle className="size-4" aria-hidden="true" />
            )}
            {pending ? '删除中…' : '确认彻底删除'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
