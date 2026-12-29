import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { UserSelect } from '@/components/business-ui/user-select';
import { UserDisplay } from '@/components/business-ui/user-display';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Textarea } from '@/components/ui/textarea';
import { useAddExecutionCollaborator } from '@client/src/hooks/use-executions';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  AddExecutionCollaboratorRequest,
  ExecutionItem,
  ExecutionMutationResult,
} from '@shared/api.interface';
import { showNotificationWarning } from './notify-feedback';

interface AddCollaboratorDialogProps {
  execution: ExecutionItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const collaboratorSchema = z.object({
  collaboratorIds: z.array(z.string()).min(1, '请至少选择一名协助人'),
  note: z.string().max(500, '安排说明不超过 500 字'),
});

type CollaboratorFormData = z.infer<typeof collaboratorSchema>;

/** 增加协助人：仅可查看任务与接收通知，不跟进进度 */
export const AddCollaboratorDialog = ({
  execution,
  open,
  onOpenChange,
}: AddCollaboratorDialogProps) => {
  const addCollaborator = useAddExecutionCollaborator();
  const existingIds: string[] = execution.collaboratorIds;

  const form = useForm<CollaboratorFormData>({
    resolver: zodResolver(collaboratorSchema),
    defaultValues: { collaboratorIds: [], note: '' },
  });

  const onSubmit = form.handleSubmit(async (data: CollaboratorFormData) => {
    const body: AddExecutionCollaboratorRequest = {
      collaboratorIds: data.collaboratorIds,
      note: data.note.trim() ? data.note.trim() : null,
    };
    try {
      const result: ExecutionMutationResult = await addCollaborator.mutateAsync({
        id: execution.id,
        body,
      });
      toast.success('已增加协助人');
      showNotificationWarning(result);
      onOpenChange(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '增加协助人失败，请稍后重试'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>增加协助人</DialogTitle>
          <DialogDescription>
            协助人仅可查看任务与接收通知，无需跟进进度
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            {existingIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-sm bg-muted/50 px-2.5 py-2">
                <span className="text-[12px] text-muted-foreground">当前协助人</span>
                <UserDisplay value={existingIds} size="small" />
              </div>
            ) : null}

            <FormField
              control={form.control}
              name="collaboratorIds"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    协助人 <span aria-hidden="true" className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <UserSelect
                      multiple
                      value={field.value}
                      onChange={(value: string[]) => field.onChange(value)}
                      placeholder="搜索并选择协助人（可多选）"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="note"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>安排说明</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      maxLength={500}
                      placeholder="如：协助复核测试用例与上线检查（可选）"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={addCollaborator.isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={addCollaborator.isPending}>
                {addCollaborator.isPending ? '提交中…' : '确认增加'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
