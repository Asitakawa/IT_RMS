import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CalendarIcon } from 'lucide-react';
import { toast } from 'sonner';
import { UserSelect } from '@/components/business-ui/user-select';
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
import { useAddExecutionAssignee } from '@client/src/hooks/use-executions';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  AddExecutionAssigneeRequest,
  ExecutionItem,
  ExecutionMutationResult,
} from '@shared/api.interface';
import { showNotificationWarning } from './notify-feedback';
import { addBusinessDays, todayDateString } from './utils';

interface AddAssigneeDialogProps {
  execution: ExecutionItem;
  /** 未完成任务的执行人集合：防呆禁选（已完成任务执行人可复用） */
  existingAssigneeIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface DateFieldProps {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel: string;
}

/** 表单内统一日期选择：Calendar Popover，可清除（禁用原生 date 输入） */
const DateField = ({ value, onChange, placeholder, ariaLabel }: DateFieldProps) => {
  const [open, setOpen] = useState<boolean>(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-start font-normal"
          aria-label={ariaLabel}
        >
          <CalendarIcon aria-hidden="true" />
          <span className="tnum">
            {value ? dayjs(value).format('YYYY-MM-DD') : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value ? new Date(value) : undefined}
          onSelect={(date: Date | undefined) => {
            onChange(date ? dayjs(date).format('YYYY-MM-DD') : '');
            setOpen(false);
          }}
        />
        <div className="border-t border-border/60 p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
          >
            清除日期
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

const assigneeSchema = z
  .object({
    assigneeId: z.string().min(1, '请选择执行人'),
    taskTitle: z
      .string()
      .trim()
      .min(1, '请填写任务名称')
      .max(200, '任务名称不超过 200 字'),
    planStart: z.string(),
    planEnd: z.string(),
    estimatedWorkdays: z.string().trim(),
    estimatedHours: z.string().trim().regex(/^([1-9]\d{0,2})?$/, '请填写 1 至 999 的整数或留空'),
  })
  .refine(
    (data) =>
      !data.planStart ||
      !data.planEnd ||
      !dayjs(data.planEnd).isBefore(dayjs(data.planStart)),
    { message: '计划完成日不能早于计划开始日', path: ['planEnd'] },
  )
  .refine(
    (data) =>
      data.estimatedWorkdays === '' ||
      (/^\d+$/.test(data.estimatedWorkdays) &&
        Number(data.estimatedWorkdays) >= 1 && Number(data.estimatedWorkdays) <= 365),
    { message: '预计工作日请填写 1 至 365 的整数', path: ['estimatedWorkdays'] },
  );

type AssigneeFormData = z.infer<typeof assigneeSchema>;

/** 增加执行人：新建一条并行任务记录，与现有执行人互不干涉；已有执行人不可重复指派 */
export const AddAssigneeDialog = ({
  execution,
  existingAssigneeIds,
  open,
  onOpenChange,
}: AddAssigneeDialogProps) => {
  const addAssignee = useAddExecutionAssignee();

  const form = useForm<AssigneeFormData>({
    resolver: zodResolver(assigneeSchema),
    defaultValues: {
      assigneeId: '',
      taskTitle: '',
      planStart: todayDateString(),
      planEnd: '',
      estimatedWorkdays: '',
      estimatedHours: '',
    },
  });

  const planStartValue: string = form.watch('planStart');
  const planEndValue: string = form.watch('planEnd');
  const workdaysValue: string = form.watch('estimatedWorkdays');

  /** 交付日预览：显式计划完成日优先，否则按工作日推算（跳过周末） */
  const previewPlanEnd: string | null = useMemo(() => {
    if (planEndValue) return planEndValue;
    if (!/^\d+$/.test(workdaysValue)) return null;
    const workdays: number = Number(workdaysValue);
    if (workdays < 1 || workdays > 365) return null;
    return addBusinessDays(planStartValue || todayDateString(), workdays);
  }, [planStartValue, planEndValue, workdaysValue]);

  const onSubmit = form.handleSubmit(async (data: AssigneeFormData) => {
    if (existingAssigneeIds.includes(data.assigneeId)) {
      form.setError('assigneeId', {
        message: '该成员已是本需求的执行人，不可重复指派',
      });
      return;
    }
    const body: AddExecutionAssigneeRequest = {
      assigneeId: data.assigneeId,
      taskTitle: data.taskTitle.trim(),
      estimatedHours: data.estimatedHours ? Number(data.estimatedHours) : null,
      planStart: data.planStart ? data.planStart : null,
      planEnd: data.planEnd ? data.planEnd : null,
      estimatedWorkdays:
        data.estimatedWorkdays !== '' ? Number(data.estimatedWorkdays) : null,
    };
    try {
      const result: ExecutionMutationResult = await addAssignee.mutateAsync({
        id: execution.id,
        body,
      });
      toast.success('已增加执行人，并为其创建独立任务');
      showNotificationWarning(result);
      onOpenChange(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '增加执行人失败，请稍后重试'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>增加执行人</DialogTitle>
          <DialogDescription>
            新增执行人将获得独立任务，与现有执行人并行推进；已有执行人不可重复指派
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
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
                      value={field.value || null}
                      onChange={(value: string | null) => field.onChange(value ?? '')}
                      placeholder="搜索并选择执行人"
                      getOptionDisabled={user => existingAssigneeIds.includes(user.id)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="taskTitle"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    任务名称 <span aria-hidden="true" className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      maxLength={200}
                      placeholder="如：完成需求管理模块开发"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="estimatedHours"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>个人预期工时（小时）</FormLabel>
                  <FormControl>
                    <Input type="number" min={1} max={999} placeholder="留空自动分配" {...field} />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    从整单预期中分配，不增加总工时。可在「调整计划」重新分配。
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex flex-wrap gap-3">
              <FormField
                control={form.control}
                name="planStart"
                render={({ field }) => (
                  <FormItem className="min-w-[150px] flex-1">
                    <FormLabel>计划开始日</FormLabel>
                    <FormControl>
                      <DateField
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="选择日期（可选）"
                        ariaLabel="选择计划开始日期"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="planEnd"
                render={({ field }) => (
                  <FormItem className="min-w-[150px] flex-1">
                    <FormLabel>计划完成日</FormLabel>
                    <FormControl>
                      <DateField
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="留空按工作日推算"
                        ariaLabel="选择计划完成日期"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="estimatedWorkdays"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>预计工作日（仅用于排期）</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={1}
                      max={365}
                      placeholder="如：5（跳过周末）"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <p className="rounded-sm bg-muted/50 px-2.5 py-1.5 text-[12px] leading-relaxed text-muted-foreground">
              {previewPlanEnd
                ? `预计交付日：${previewPlanEnd}（跳过周末）`
                : '计划完成日留空时，按计划开始日 + 预计工作日推算交付日'}
            </p>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={addAssignee.isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={addAssignee.isPending}>
                {addAssignee.isPending ? '提交中…' : '确认增加'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
