import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import type { CSSProperties } from 'react';
import dayjs from 'dayjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ArrowRightLeft, CalendarIcon, ClipboardCheck } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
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
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { UserSelect } from '@/components/business-ui/user-select';
import { calcPlannedWorkHours } from '@client/src/utils/work-hours';
import { UserDisplay } from '@/components/business-ui/user-display';
import { useTransferApprovalTask } from '@client/src/hooks/use-approvals';
import { useEvaluateDemand } from '@client/src/hooks/use-demands';
import { useResolveExecutionAssignee } from '@client/src/hooks/use-admin-config';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import {
  currentEvaluations,
  evaluationReceipt,
  SIGN_MODE_NAME,
  SIGN_MODE_RULE,
} from '@client/src/utils/evaluation-policy';
import type {
  ApprovalTaskItem,
  ApprovalTransferRequest,
  DemandDetail,
  DemandPriority,
  EvaluationConclusion,
  EvaluationSignMode,
  EvaluateRequest,
} from '@shared/api.interface';
import {
  DEMAND_PRIORITIES,
  DEMAND_PRIORITY_LABELS,
  EVALUATION_CONCLUSIONS,
  EVALUATION_CONCLUSION_LABELS,
  EVALUATION_SIGN_MODE_LABELS,
  EXECUTION_MODES,
  EXECUTION_MODE_LABELS,
} from '@shared/api.interface';

interface EvaluateCardProps {
  demand: DemandDetail;
  /** 当前登录用户 ID（决定转交按钮指向本人的 pending 评估任务） */
  currentUserId?: string;
}

/** 三去向的说明文案，帮评估人一次选对 */
const CONCLUSION_HINTS: Record<EvaluationConclusion, string> = {
  execute: '指定执行人、预期工时和上线计划',
  on_hold: '记录暂缓原因和对接人',
  declined: '说明不予执行的理由',
};

const evaluateSchema = z
  .object({
    conclusion: z.enum(['execute', 'on_hold', 'declined']),
    evaluationFeedback: z
      .string()
      .trim()
      .min(2, '需求反馈至少 2 个字')
      .max(2000, '需求反馈不超过 2000 字'),
    priority: z.enum(['none', 'urgent', 'medium', 'low']),
    plannedLaunchDate: z.string(),
    executionMode: z.enum(['none', 'internal', 'external']),
    estimatedWorkload: z
      .number({ error: '预期工时必须是数字' })
      .int('必须为整数')
      .min(1, '至少 1 小时')
      .max(999, '不超过 999 小时')
      .optional(),
    assigneeId: z.string().nullable(),
    collaboratorIds: z.array(z.string()),
    onHoldReason: z.string().trim().max(1000, '暂定原因不超过 1000 字'),
    onHoldContactId: z.string().nullable(),
    declinedReason: z.string().trim().max(1000, '不予执行理由不超过 1000 字'),
  })
  .refine((data) => data.conclusion !== 'execute' || Boolean(data.plannedLaunchDate), {
    message: '请选择计划上线时间',
    path: ['plannedLaunchDate'],
  })
  .refine((data) => data.conclusion !== 'execute' || data.executionMode !== 'none', {
    message: '请选择执行方式',
    path: ['executionMode'],
  })
  .refine(
    (data) =>
      data.conclusion !== 'execute' ||
      (typeof data.estimatedWorkload === 'number' && data.estimatedWorkload >= 1),
    {
      message: '请填写预期工时（小时整数）',
      path: ['estimatedWorkload'],
    },
  )
  .refine((data) => data.conclusion !== 'execute' || Boolean(data.assigneeId), {
    message: '请选择执行人',
    path: ['assigneeId'],
  })
  .refine((data) => data.conclusion !== 'on_hold' || data.onHoldReason.length > 0, {
    message: '请填写暂定原因',
    path: ['onHoldReason'],
  })
  .refine((data) => data.conclusion !== 'on_hold' || Boolean(data.onHoldContactId), {
    message: '请选择暂定对接人',
    path: ['onHoldContactId'],
  })
  .refine((data) => data.conclusion !== 'declined' || data.declinedReason.length > 0, {
    message: '请填写不予执行理由',
    path: ['declinedReason'],
  });

type EvaluateFormData = z.infer<typeof evaluateSchema>;

/* ===== 评估状态行 + 转交评估 ===== */

interface TransferEvaluationDialogProps {
  task: ApprovalTaskItem;
  evaluatorIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const transferSchema = z.object({
  toUserId: z.string().min(1, '请选择新评估人'),
  comment: z.string().trim().max(500, '转交说明不超过 500 字'),
});

type TransferFormData = z.infer<typeof transferSchema>;

const TransferEvaluationDialog = ({
  task,
  evaluatorIds,
  open,
  onOpenChange,
}: TransferEvaluationDialogProps) => {
  const transfer = useTransferApprovalTask();

  const form = useForm<TransferFormData>({
    resolver: zodResolver(transferSchema),
    defaultValues: { toUserId: '', comment: '' },
  });

  const onSubmit = form.handleSubmit(async (data: TransferFormData) => {
    if (evaluatorIds.includes(data.toUserId)) {
      form.setError('toUserId', { message: '请选择未参加本轮评估的同事' });
      return;
    }
    const body: ApprovalTransferRequest = { toUserId: data.toUserId };
    if (data.comment.trim()) {
      body.comment = data.comment.trim();
    }
    try {
      await transfer.mutateAsync({ taskId: task.id, body });
      toast.success('评估任务已转交');
      form.reset({ toUserId: '', comment: '' });
      onOpenChange(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '转交失败，请稍后重试'));
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) form.reset({ toUserId: '', comment: '' });
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>转交评估</DialogTitle>
          <DialogDescription>
            新评估人接手本次评估，原评估人将无法提交。
            {task.signMode === 'all' && '转交后保留原有的方案采用顺序。'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="toUserId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    新评估人 <span aria-hidden="true" className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <UserSelect
                      value={field.value ? field.value : null}
                      onChange={(value: string | null) => field.onChange(value ?? '')}
                      placeholder="请选择新评估人"
                      getOptionDisabled={user => evaluatorIds.includes(user.id)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="comment"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>转交说明</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      maxLength={500}
                      placeholder="说明为什么转交、需要接手评估人注意什么"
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
                disabled={transfer.isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={transfer.isPending}>
                {transfer.isPending ? '转交中…' : '确认转交'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

/** 评估状态行：全部评估人 + 各自任务状态 + 签批模式 + 转交入口（评估人本人 ∨ admin） */
export const EvaluationStatusRow = ({
  demand,
  currentUserId,
}: EvaluateCardProps) => {
  const [transferId, setTransferId] = useState<string | null>(null);
  const evaluationTasks = currentEvaluations(demand.approvalTasks);
  const pending = evaluationTasks.filter(task => task.status === 'pending');
  const transferTask = pending.find(task => task.id === transferId);
  const submitted = evaluationTasks.filter(task => task.status === 'approved').length;
  if (!pending.length || demand.status !== 'evaluating') return null;

  const signMode: EvaluationSignMode = pending[0].signMode;

  return (
    <div className="space-y-2 rounded-sm border border-border bg-muted/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-medium text-muted-foreground">
            评估人
          </span>
          <Badge
            variant="outline"
            className="text-[11px] font-normal"
            title={EVALUATION_SIGN_MODE_LABELS[signMode]}
          >
            {SIGN_MODE_NAME[signMode]}
          </Badge>
        </div>
        {signMode === 'all' && <span className="tnum text-xs text-violet">
          已提交 {submitted}/{submitted + pending.length}
        </span>}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{SIGN_MODE_RULE[signMode]}</p>
      <ul className="space-y-1.5">
        {evaluationTasks.map((item: ApprovalTaskItem, index) => {
          const statusColorVar: string =
            item.status === 'pending'
              ? 'var(--status-pending)'
              : 'var(--status-acceptance)';
          return (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex min-w-0 items-center gap-1">
                {signMode === 'all' && <span className="tnum text-xs text-violet">{index + 1}.</span>}
                <UserDisplay value={[item.approverId]} size="small" />
              </div>
              <span className="flex items-center gap-1.5">
                <span
                  className="status-tag"
                  style={
                    { '--status-color': statusColorVar } as CSSProperties
                  }
                >
                  {item.status === 'pending' ? '待评估' : item.status === 'skipped' ? '已跳过' : '已提交'}
                </span>
                {item.evaluationConclusion ? (
                  <span className="text-[11px] text-muted-foreground">
                    {EVALUATION_CONCLUSION_LABELS[item.evaluationConclusion]}
                  </span>
                ) : null}
                {item.status === 'pending' && !demand.archived &&
                  (demand.viewerIsAdmin || currentUserId === item.approverId) && (
                    <Button type="button" variant="outline" size="sm" className="px-2"
                      aria-label={`转交第 ${index + 1} 位评估人的任务`}
                      onClick={() => setTransferId(item.id)}>
                      <ArrowRightLeft className="size-3.5" aria-hidden="true" />
                      转交
                    </Button>
                  )}
              </span>
            </li>
          );
        })}
      </ul>

      {transferTask ? (
        <TransferEvaluationDialog
          task={transferTask}
          evaluatorIds={evaluationTasks.map(task => task.approverId)}
          open
          onOpenChange={open => { if (!open) setTransferId(null); }}
        />
      ) : null}
    </div>
  );
};

export const EvaluateCard = ({
  demand,
  currentUserId,
}: EvaluateCardProps) => {
  const evaluate = useEvaluateDemand();
  const queryClient = useQueryClient();
  const [dateOpen, setDateOpen] = useState<boolean>(false);

  /** 按分类自动匹配默认执行人（后台执行人划分规则） */
  const suggestedAssignee = useResolveExecutionAssignee(demand.categoryId);
  const [assigneePrefilled, setAssigneePrefilled] = useState<boolean>(false);
  const prefilledRef = useRef<boolean>(false);

  /** 暂定挂起中重新评估：预填上次评估内容，可改判其他去向 */
  const isReevaluate: boolean = demand.status === 'on_hold';

  const form = useForm<EvaluateFormData>({
    resolver: zodResolver(evaluateSchema),
    defaultValues: {
      conclusion: isReevaluate ? 'on_hold' : 'execute',
      evaluationFeedback: demand.evaluationFeedback ?? '',
      priority: 'none',
      plannedLaunchDate: demand.plannedLaunchDate ?? '',
      executionMode: demand.executionMode ?? 'internal',
      estimatedWorkload: demand.estimatedWorkload ?? undefined,
      assigneeId: null,
      collaboratorIds: demand.collaboratorIds,
      onHoldReason: demand.onHoldReason ?? '',
      onHoldContactId: demand.onHoldContactId,
      declinedReason: demand.declinedReason ?? '',
    },
  });

  const conclusion: EvaluationConclusion = form.watch('conclusion');
  const executionMode: EvaluateFormData['executionMode'] = form.watch('executionMode');

  /** 预填只发生一次，且不覆盖评估人已手选的执行人 */
  useEffect(() => {
    if (prefilledRef.current) return;
    const suggestedId: string | null = suggestedAssignee.data?.assigneeId ?? null;
    if (!suggestedId) return;
    prefilledRef.current = true;
    if (form.getValues('assigneeId') === null) {
      form.setValue('assigneeId', suggestedId);
      setAssigneePrefilled(true);
    }
  }, [suggestedAssignee.data, form]);

  const onSubmit = form.handleSubmit(async (data: EvaluateFormData) => {
    const myTask = currentEvaluations(demand.approvalTasks).find(
      task => task.status === 'pending' && task.approverId === currentUserId,
    );
    const body: EvaluateRequest = {
      expectedStatus: isReevaluate ? 'on_hold' : 'evaluating',
      expectedTaskId: isReevaluate ? undefined : myTask?.id,
      expectedEvaluatedAt: isReevaluate ? demand.evaluatedAt ?? undefined : undefined,
      conclusion: data.conclusion,
      evaluationFeedback: data.evaluationFeedback.trim(),
    };
    if (data.priority !== 'none') {
      body.priority = data.priority;
    }
    if (data.conclusion === 'execute') {
      body.plannedLaunchDate = data.plannedLaunchDate;
      body.executionMode = data.executionMode === 'external' ? 'external' : 'internal';
      body.estimatedWorkload = data.estimatedWorkload;
      body.assigneeId = data.assigneeId ?? undefined;
      body.collaboratorIds = data.collaboratorIds;
    } else if (data.conclusion === 'on_hold') {
      body.onHoldReason = data.onHoldReason.trim();
      body.onHoldContactId = data.onHoldContactId ?? undefined;
    } else {
      body.declinedReason = data.declinedReason.trim();
    }

    try {
      const result = await evaluate.mutateAsync({ id: demand.id, body });
      toast.success(evaluationReceipt(result.status));
    } catch (error) {
      if (isAxiosError(error) && [403, 409].includes(error.response?.status ?? 0)) {
        void queryClient.invalidateQueries({ queryKey: ['demand', demand.id] });
      }
      toast.error(extractApiErrorMessage(error, '评估提交失败，请稍后重试'));
    }
  });

  return (
    <section className="space-y-3">
      <EvaluationStatusRow demand={demand} currentUserId={currentUserId} />

      <div className="space-y-1">
        <h3 className="flex items-center gap-1.5 text-[14px] font-semibold">
          <ClipboardCheck className="size-4 text-violet" aria-hidden="true" />
          {isReevaluate ? '重新评估' : 'IT 评估'}
        </h3>
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          {isReevaluate
            ? '上次方案的评估人或管理员可重新评估。提交后直接采用本次方案，保留原评估记录。'
            : '给出评估结论与需求反馈，按去向补充必填信息。仅 IT 评估人可提交。'}
        </p>
      </div>

      <Form {...form}>
        <form onSubmit={onSubmit} className="space-y-3">
          <FormField
            control={form.control}
            name="conclusion"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  评估结论 <span aria-hidden="true" className="text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <RadioGroup
                    value={field.value}
                    onValueChange={(value: string) =>
                      field.onChange(value as EvaluationConclusion)
                    }
                    className="gap-2"
                  >
                    {EVALUATION_CONCLUSIONS.map((item: EvaluationConclusion) => (
                      <label
                        key={item}
                        htmlFor={`conclusion-${item}`}
                        className={cn(
                          'flex cursor-pointer items-start gap-2 rounded-sm border px-2.5 py-2 transition-colors',
                          field.value === item
                            ? 'border-primary/60 bg-primary/10'
                            : 'border-border hover:bg-muted/50',
                        )}
                      >
                        <RadioGroupItem
                          id={`conclusion-${item}`}
                          value={item}
                          className="mt-0.5"
                          aria-label={EVALUATION_CONCLUSION_LABELS[item]}
                        />
                        <span className="min-w-0 space-y-0.5">
                          <span
                            className={cn(
                              'block text-[13px] font-semibold',
                              field.value === item ? 'text-violet' : 'text-foreground',
                            )}
                          >
                            {EVALUATION_CONCLUSION_LABELS[item]}
                          </span>
                          <span className="block text-[11px] leading-relaxed text-muted-foreground">
                            {CONCLUSION_HINTS[item]}
                          </span>
                        </span>
                      </label>
                    ))}
                  </RadioGroup>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="evaluationFeedback"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  需求反馈 <span aria-hidden="true" className="text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <Textarea
                    rows={3}
                    maxLength={2000}
                    placeholder="给提需人的说明：结论依据、实现思路与风险"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {conclusion === 'execute' ? (
            <div className="space-y-3 rounded-sm border border-dashed border-border p-3">
              <FormField
                control={form.control}
                name="plannedLaunchDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      计划上线时间 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <Popover open={dateOpen} onOpenChange={setDateOpen}>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full justify-start font-normal"
                          >
                            <CalendarIcon aria-hidden="true" />
                            <span className="tnum">
                              {field.value
                                ? dayjs(field.value).format('YYYY-MM-DD')
                                : '选择日期'}
                            </span>
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value ? new Date(field.value) : undefined}
                          onSelect={(date: Date | undefined) => {
                            const formatted = date ? dayjs(date).format('YYYY-MM-DD') : '';
                            field.onChange(formatted);
                            if (formatted !== '') {
                              const autoHours = calcPlannedWorkHours(formatted);
                              if (autoHours !== null) {
                                form.setValue('estimatedWorkload', autoHours, {
                                  shouldValidate: true,
                                });
                              }
                            }
                            setDateOpen(false);
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="executionMode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      执行方式 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="请选择执行方式" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {EXECUTION_MODES.map((mode: 'internal' | 'external') => (
                          <SelectItem key={mode} value={mode}>
                            {EXECUTION_MODE_LABELS[mode]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {executionMode === 'external' ? (
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        外包需求在任务完成前须在「过程材料」上传供应商资料。
                      </p>
                    ) : null}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="estimatedWorkload"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      预期工时 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={999}
                        step={1}
                        placeholder="小时整数"
                        name={field.name}
                        ref={field.ref}
                        onBlur={field.onBlur}
                        value={field.value ?? ''}
                        onChange={(event) => {
                          const raw: string = event.target.value;
                          field.onChange(raw === '' ? undefined : Number(raw));
                        }}
                      />
                    </FormControl>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      选定上线时间后按 8 小时/工作日自动估算（跳过周末与法定节假日），可手动调整
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="assigneeId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      执行人 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <UserSelect
                        value={field.value}
                        onChange={(value: string | null) => field.onChange(value)}
                        placeholder="选择负责执行此需求的人员"
                      />
                    </FormControl>
                    {assigneePrefilled ? (
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        已按分类自动匹配，可手动更改
                      </p>
                    ) : null}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="collaboratorIds"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>协同人</FormLabel>
                    <FormControl>
                      <UserSelect
                        multiple
                        value={field.value}
                        onChange={(value: string[]) => field.onChange(value)}
                        placeholder="选择参与的协同人（可选）"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          ) : null}

          {conclusion === 'on_hold' ? (
            <div className="space-y-3 rounded-sm border border-dashed border-border p-3">
              <FormField
                control={form.control}
                name="onHoldReason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      暂定原因 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Textarea
                        rows={2}
                        maxLength={1000}
                        placeholder="说明为什么暂缓推进，例如等业务方确认方案"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="onHoldContactId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      暂定对接人 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <UserSelect
                        value={field.value}
                        onChange={(value: string | null) => field.onChange(value)}
                        placeholder="选择跟进此暂定需求的对接人"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          ) : null}

          {conclusion === 'declined' ? (
            <div className="rounded-sm border border-dashed border-border p-3">
              <FormField
                control={form.control}
                name="declinedReason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      不予执行理由 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Textarea
                        rows={2}
                        maxLength={1000}
                        placeholder="说明不做的原因，建议给出替代方案"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          ) : null}

          <FormField
            control={form.control}
            name="priority"
            render={({ field }) => (
              <FormItem>
                <FormLabel>优先级修正</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="保持原优先级" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">保持原优先级</SelectItem>
                    {DEMAND_PRIORITIES.map((priority: DemandPriority) => (
                      <SelectItem key={priority} value={priority}>
                        {DEMAND_PRIORITY_LABELS[priority]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button type="submit" className="w-full" disabled={evaluate.isPending}>
            {evaluate.isPending ? '提交中…' : isReevaluate ? '提交重评结果' : '提交评估'}
          </Button>
        </form>
      </Form>
    </section>
  );
};
