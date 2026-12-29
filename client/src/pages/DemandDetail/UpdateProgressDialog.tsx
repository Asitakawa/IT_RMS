import { useState } from 'react';
import { Plus } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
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
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { useUpdateExecution } from '@client/src/hooks/use-executions';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  Attachment,
  ExecutionItem,
  ExecutionMutationResult,
  UpdateExecutionRequest,
} from '@shared/api.interface';
import { EXECUTION_STATUS_LABELS } from '@shared/api.interface';
import { UserSelect } from '@/components/business-ui/user-select';
import AttachmentUploader from '@client/src/components/demand-form/attachment-uploader';
import { MentionInput, type MentionedUser } from './MentionInput';
import { showNotificationWarning } from './notify-feedback';
import { formatDate } from './utils';

interface UpdateProgressDialogProps {
  execution: ExecutionItem;
  /** 需求级预期工时（小时，评估阶段填写），参照行展示 */
  estimatedWorkload?: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const positiveInteger = (value: string): boolean => /^\d+$/.test(value);

const progressSchema = z
  .object({
    status: z.enum(['in_progress', 'done']),
    progress: z.string().trim(),
    progressNote: z.string().max(1000, '进度说明不超过 1000 字'),
    actualWorkdays: z
      .number()
      .int('实际工时请填写小时整数')
      .min(0, '实际工时不能小于 0')
      .max(999, '实际工时不能超过 999')
      .optional(),
  })
  .refine(
    (data) =>
      data.progress === '' ||
      (positiveInteger(data.progress) && Number(data.progress) <= 100),
    { message: '进度请填写 0-100 的整数', path: ['progress'] },
  )
  .refine(
    (data) => data.status !== 'done' || data.actualWorkdays !== undefined,
    { message: '任务已完成，请填写实际工时', path: ['actualWorkdays'] },
  );

type ProgressFormData = z.infer<typeof progressSchema>;

interface StatusOption {
  value: 'in_progress' | 'done';
  label: string;
}

const clampPercent = (value: string): number => {
  const parsed: number = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(100, Math.max(0, Math.round(parsed)));
};

/** 合法流转：待开始/进行中 → 进行中 / 已完成，默认保持进行中 */
const buildStatusOptions = (current: ExecutionItem['status']): StatusOption[] => {
  if (current === 'done') {
    return [{ value: 'done', label: EXECUTION_STATUS_LABELS.done }];
  }
  return [
    { value: 'in_progress', label: EXECUTION_STATUS_LABELS.in_progress },
    { value: 'done', label: EXECUTION_STATUS_LABELS.done },
  ];
};

export const UpdateProgressDialog = ({
  execution,
  estimatedWorkload = null,
  open,
  onOpenChange,
}: UpdateProgressDialogProps) => {
  const [mentionedUsers, setMentionedUsers] = useState<MentionedUser[]>([]);
  const [ccUserIds, setCcUserIds] = useState<string[]>([]);
  const [deliverables, setDeliverables] = useState<Attachment[]>([]);
  const updateExecution = useUpdateExecution();
  const statusOptions: StatusOption[] = buildStatusOptions(execution.status);

  const form = useForm<ProgressFormData>({
    resolver: zodResolver(progressSchema),
    defaultValues: {
      status: statusOptions[0].value,
      progress: String(execution.progress ?? 0),
      progressNote: execution.progressNote ?? '',
      actualWorkdays: execution.actualWorkdays ?? undefined,
    },
  });

  const currentStatus = useWatch({ control: form.control, name: 'status' });

  const canToggleStatus: boolean = statusOptions.some(
    (option: StatusOption) => option.value === 'in_progress',
  );
  const syncStatusWithProgress = (nextProgress: string): void => {
    if (!canToggleStatus) return;
    const percent: number = clampPercent(nextProgress);
    if (percent >= 100) {
      form.setValue('status', 'done');
    } else if (form.getValues('status') === 'done') {
      form.setValue('status', 'in_progress');
    }
  };

  const onSubmit = form.handleSubmit(async (data: ProgressFormData) => {
    const body: UpdateExecutionRequest = { status: data.status };
    const note: string = data.progressNote.trim();
    if (note) body.progressNote = note;
    if (data.progress !== '' && Number(data.progress) !== execution.progress) {
      body.progress = Number(data.progress);
    }
    if (data.status === 'done') {
      body.actualWorkdays = data.actualWorkdays;
      if (deliverables.length > 0) {
        body.deliverables = deliverables;
      }
    }
    if (mentionedUsers.length > 0) {
      body.mentionedUserIds = mentionedUsers.map((item: MentionedUser) => item.id);
    }
    if (ccUserIds.length > 0) {
      body.ccUserIds = ccUserIds;
    }
    try {
      const result: ExecutionMutationResult = await updateExecution.mutateAsync({
        id: execution.id,
        body,
      });
      toast.success('执行进度已更新');
      showNotificationWarning(result);
      onOpenChange(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '进度更新失败，请稍后重试'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>更新执行进度</DialogTitle>
          <DialogDescription>
            {execution.taskTitle} · 当前状态 {EXECUTION_STATUS_LABELS[execution.status]}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    更新为 <span aria-hidden="true" className="text-destructive">*</span>
                  </FormLabel>
                  <Select
                    value={field.value}
                    onValueChange={(value: string) => {
                      field.onChange(value);
                      if (value === 'done') {
                        const currentProgress: string = form.getValues('progress');
                        if (clampPercent(currentProgress) < 100) {
                          form.setValue('progress', '100');
                        }
                      }
                    }}
                  >
                    <SelectTrigger className="w-full" aria-label="选择任务状态">
                      <SelectValue placeholder="请选择任务状态" />
                    </SelectTrigger>
                    <SelectContent>
                      {statusOptions.map((option: StatusOption) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="progress"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>完成进度</FormLabel>
                  <div className="flex items-center gap-3">
                    <Slider
                      className="flex-1"
                      min={0}
                      max={100}
                      step={5}
                      value={[clampPercent(field.value)]}
                      onValueChange={(next: number[]) => {
                        const value: string = String(next[0] ?? 0);
                        field.onChange(value);
                        syncStatusWithProgress(value);
                      }}
                      aria-label="完成进度滑条"
                    />
                    <div className="flex items-center gap-1">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        className="w-16"
                        value={field.value}
                        aria-label="完成进度百分比"
                        onChange={(event) => {
                          field.onChange(event.target.value);
                          syncStatusWithProgress(event.target.value);
                        }}
                      />
                      <span className="text-[12px] text-muted-foreground">%</span>
                    </div>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {currentStatus === 'done' ? (
              <FormField
                control={form.control}
                name="actualWorkdays"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      实际工时 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="number"
                        min={0}
                        max={999}
                        step={1}
                        className="tnum w-24"
                        placeholder="小时整数"
                        aria-label="实际工时，小时整数"
                        value={field.value === undefined ? '' : String(field.value)}
                        onBlur={field.onBlur}
                        onChange={(event) => {
                          const raw: string = event.target.value;
                          field.onChange(raw === '' ? undefined : Number(raw));
                        }}
                      />
                      <span className="text-[13px] text-muted-foreground">小时</span>
                      {typeof estimatedWorkload === 'number' ? (
                        <span className="tnum rounded-sm bg-primary/10 px-2 py-1 text-[12px] font-medium text-violet">
                          整单预期工时 {estimatedWorkload} 小时
                        </span>
                      ) : null}
                      {execution.planEnd ? (
                        <span className="tnum rounded-sm bg-primary/10 px-2 py-1 text-[12px] font-medium text-violet">
                          预计上线 {formatDate(execution.planEnd)}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">
                      仅填写本人本次实际投入，不含等待时间、他人投入和已填报的上轮工时。
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : null}

            {currentStatus === 'done' ? (
              <div className="space-y-1.5">
                <p className="text-[13px] font-medium">需求产物（选填）</p>
                <AttachmentUploader
                  value={deliverables}
                  onChange={setDeliverables}
                  hint="上传本次交付的产物文件，保存后归入过程材料「需求产物」"
                />
              </div>
            ) : null}

            <FormField
              control={form.control}
              name="progressNote"
              render={({ field }) => (
                <FormItem>
                  <FormLabel htmlFor="execution-progress-note">进度说明</FormLabel>
                  <MentionInput
                    id="execution-progress-note"
                    ariaLabel="进度说明，输入 @ 选择要通知的人员"
                    multiline
                    rows={3}
                    maxLength={1000}
                    placeholder="说明当前完成到哪里、遇到什么问题"
                    value={field.value}
                    onChange={(next: string) => field.onChange(next)}
                    mentioned={mentionedUsers}
                    onMentionedChange={setMentionedUsers}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />

            <div>
              <UserSelect
                multiple
                value={ccUserIds}
                onChange={setCcUserIds}
                triggerType="custom"
                renderTrigger={({ selectedValue, open }) => (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-expanded={open}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      抄送
                    </Button>
                    {Array.isArray(selectedValue) && selectedValue.length > 0
                      ? selectedValue.map((item) => (
                          <span
                            key={item.id}
                            className="rounded-sm bg-muted px-2 py-1 text-[12px] text-muted-foreground"
                          >
                            {item.name}
                          </span>
                        ))
                      : null}
                  </div>
                )}
              />
            </div>

            <p className="rounded-sm bg-muted/50 px-2.5 py-1.5 text-[12px] leading-relaxed text-muted-foreground">
              提交后将自动通知需求提交人与任务协助人，@提及与抄送的人员也会收到飞书通知
            </p>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={updateExecution.isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={updateExecution.isPending}>
                {updateExecution.isPending ? '保存中…' : '保存进度'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
