import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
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

interface DeleteConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  pending?: boolean;
}

/** 删除确认弹窗：单条删除与批量删除共用 */
const DeleteConfirm: React.FC<DeleteConfirmProps> = ({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  pending = false,
}) => {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="transition-all duration-200">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destructive/10">
              <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />
            </span>
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <span className="block">{description}</span>
            <span className="mt-2 block text-[13px] text-destructive">
              删除后该需求的审批、执行、评论记录将一并清除，需求进入回收站，可在回收站恢复。
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>取消</AlertDialogCancel>
          <AlertDialogAction
            className={cn(buttonVariants({ variant: 'destructive' }), 'gap-1.5')}
            disabled={pending}
            aria-label="确认删除需求"
            onClick={(event) => {
              // 保持弹窗打开，由调用方在成功后关闭，避免删除中途弹窗消失
              event.preventDefault();
              if (pending) return;
              onConfirm();
            }}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            {pending ? '删除中…' : '确认删除'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default DeleteConfirm;
