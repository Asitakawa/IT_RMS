import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import dayjs from 'dayjs';
import { AlertCircle, CalendarDays, Loader2, Save, Send } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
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
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { cn } from '@/lib/utils';
import {
  useDemandDraft,
  type DemandDraft,
  type DemandDraftValues,
} from '@client/src/hooks/use-demand-draft';
import { useEnabledCategories } from '@client/src/hooks/useCategories';
import { getDepartments } from '@client/src/api/admin-config';
import { getMyDepartment } from '@client/src/api/demands';
import { buildCategoryTree, type CategoryTreeNode } from '@client/src/utils/category-tree';
import { useCreateDemand } from '@client/src/hooks/use-demands';
import { useResolveFirstNode } from '@client/src/hooks/use-approvals';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  Attachment,
  CreateDemandRequest,
  DemandCategory,
  DemandPriority,
  DemandSummary,
  DepartmentNode,
  DepartmentTreeNode,
  MyDepartmentResult,
} from '@shared/api.interface';
import { DEMAND_PRIORITIES, DEMAND_PRIORITY_LABELS } from '@shared/api.interface';
import ApproverField from './approver-field';
import DepartmentCascader from './DepartmentCascader';
import AttachmentUploader from './attachment-uploader';
import type { DemandFormValues } from './demand-form-schema';
import { demandFormSchema } from './demand-form-schema';

/** 顶部校验汇总按字段顺序取第一条错误 */
const FORM_FIELD_ORDER: (keyof DemandFormValues)[] = [
  'title',
  'description',
  'departmentId',
  'categoryId',
  'priority',
  'expectedDate',
];

/** 表单初始值：新建为空，编辑由父级按需求详情回填 */
export interface DemandFormDefaultValues {
  title: string;
  description: string;
  categoryId: string | null;
  priority: DemandPriority;
  expectedDate: string | null;
  /** 所属部门 id（存量需求可能为空） */
  departmentId: string;
  attachments: Attachment[];
}

/** 表单提交值：与 CreateDemandRequest 结构一致，编辑时按 ResubmitRequest 消费 */
export interface DemandFormSubmitValues {
  title: string;
  description: string;
  categoryId: string;
  priority: DemandPriority;
  expectedDate: string | null;
  attachments: Attachment[];
  departmentId: string;
  firstApproverId: string | null;
}

interface DemandFormProps {
  /** create：自带提交与跳转；edit：提交交给 onSubmit，由弹窗接管关闭与提示 */
  mode?: 'create' | 'edit';
  defaultValues?: Partial<DemandFormDefaultValues>;
  /** 编辑模式下的保存中状态 */
  submitting?: boolean;
  onSubmit?: (values: DemandFormSubmitValues) => void;
  /** 表单是否有未提交内容，供页面注册离开提醒 */
  onDirtyChange?: (dirty: boolean) => void;
  /** 需要回填的草稿（新建页恢复草稿时传入） */
  restoreDraft?: DemandDraft | null;
  /** 草稿已回填，父级可清空 restoreDraft */
  onRestoreApplied?: () => void;
}

/** 需求表单：字段校验 + 附件上传 + 一级审批人解析，新建与编辑共用 */
const DemandForm: React.FC<DemandFormProps> = ({
  mode = 'create',
  defaultValues,
  submitting = false,
  onSubmit,
  onDirtyChange,
  restoreDraft = null,
  onRestoreApplied,
}) => {
  const isEdit = mode === 'edit';
  const navigate = useNavigate();
  const createDemand = useCreateDemand();
  const { data: categories, isLoading: categoriesLoading } = useEnabledCategories();

  const form = useForm<DemandFormValues>({
    resolver: zodResolver(demandFormSchema),
    defaultValues: {
      title: defaultValues?.title ?? '',
      description: defaultValues?.description ?? '',
      categoryId: defaultValues?.categoryId ?? '',
      priority: defaultValues?.priority ?? 'medium',
      expectedDate: defaultValues?.expectedDate ?? null,
      departmentId: defaultValues?.departmentId ?? '',
    },
  });

  const departmentId = form.watch('departmentId');
  const categoryId = form.watch('categoryId');
  const priority = form.watch('priority');
  const watchedValues = form.watch();

  const categoryTree = useMemo(
    () => buildCategoryTree(categories ?? []),
    [categories],
  );
  const selectedCategory = useMemo(
    () => (categories ?? []).find((c: DemandCategory) => c.id === categoryId) ?? null,
    [categories, categoryId],
  );
  const parentCategoryId: string | null = selectedCategory
    ? selectedCategory.parentId ?? selectedCategory.id
    : null;
  const childCategories = useMemo(
    () =>
      categoryTree.find(
        (node: CategoryTreeNode) => node.category.id === parentCategoryId,
      )?.children ?? [],
    [categoryTree, parentCategoryId],
  );
  const { data: departmentTree } = useQuery<DepartmentTreeNode[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
  });
  /** 当前用户所属部门（按飞书通讯录自动匹配，查不到为 null 手选） */
  const { data: myDepartment } = useQuery<MyDepartmentResult>({
    queryKey: ['my-department'],
    queryFn: getMyDepartment,
    enabled: !isEdit && !defaultValues?.departmentId,
  });
  /** departmentId 命中部门大类即「只选了大类」，其下有启用小类时须补选 */
  const enabledDeptTree = useMemo<DepartmentTreeNode[]>(
    () => (departmentTree ?? []).filter((node: DepartmentTreeNode) => node.enabled),
    [departmentTree],
  );
  const selectedDeptParent = useMemo<DepartmentTreeNode | null>(
    () =>
      enabledDeptTree.find((node: DepartmentTreeNode) => node.id === departmentId) ??
      null,
    [enabledDeptTree, departmentId],
  );
  /** 选中部门 id 对应的展示名（小类取所在大类下的小类名），供审批流提示文案用 */
  const deptChildCount = useMemo<number>(
    () =>
      (selectedDeptParent?.children ?? []).filter(
        (child: DepartmentNode) => child.enabled,
      ).length,
    [selectedDeptParent],
  );
  const [attachments, setAttachments] = useState<Attachment[]>(
    defaultValues?.attachments ?? [],
  );
  const [submitError, setSubmitError] = useState<string>('');
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const topRef = useRef<HTMLDivElement | null>(null);
  /** 今天 0 点：期望日期只有今天及以后可选 */
  const todayStart = useMemo(() => dayjs().startOf('day').toDate(), []);
  // 新建时按当前用户所属部门自动预填（不覆盖草稿恢复值与用户已选项）
  const deptPrefillAppliedRef = useRef<boolean>(false);
  useEffect(() => {
    if (isEdit || deptPrefillAppliedRef.current || !myDepartment?.departmentId) {
      return;
    }
    deptPrefillAppliedRef.current = true;
    if (form.getValues('departmentId')) return;
    form.setValue('departmentId', myDepartment.departmentId, { shouldDirty: false });
  }, [isEdit, myDepartment, form]);

  const { data: firstNode, isLoading: isResolvingFirstNode } = useResolveFirstNode({
    categoryId,
    priority,
    departmentId,
  });
  const pending = isEdit ? submitting : createDemand.isPending;

  // 草稿自动保存（新建场景）：字段变化防抖写入 localStorage
  const draftValues = useMemo<DemandDraftValues>(
    () => ({
      title: watchedValues.title ?? '',
      description: watchedValues.description ?? '',
      categoryId: watchedValues.categoryId ?? null,
      priority: watchedValues.priority,
      departmentId: watchedValues.departmentId ?? '',
      expectedDate: watchedValues.expectedDate ?? null,
      firstApproverId: null,
      attachments,
    }),
    [
      watchedValues.title,
      watchedValues.description,
      watchedValues.categoryId,
      watchedValues.priority,
      watchedValues.departmentId,
      watchedValues.expectedDate,
      attachments,
    ],
  );
  const { clearDraft } = useDemandDraft({ enabled: !isEdit, values: draftValues });

  const isDirty: boolean =
    form.formState.isDirty || attachments.length > 0;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // 字段被修正后收起顶部校验汇总
  useEffect(() => {
    const subscription = form.watch(() => {
      setSubmitError('');
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [form]);

  // 恢复草稿：回填字段、附件与手动指定审批人
  useEffect(() => {
    if (!restoreDraft) return;
    form.reset({
      title: restoreDraft.title,
      description: restoreDraft.description,
      categoryId: restoreDraft.categoryId ?? '',
      priority: restoreDraft.priority,
      expectedDate: restoreDraft.expectedDate,
      departmentId: restoreDraft.departmentId,
    });
    setAttachments(restoreDraft.attachments);
    onRestoreApplied?.();
  }, [restoreDraft, form, onRestoreApplied]);

  /** 校验不通过：顶部汇总第一条错误并滚回表单顶部 */
  const handleInvalid = (errors: FieldErrors<DemandFormValues>): void => {
    const firstMessage: string = FORM_FIELD_ORDER.reduce<string>(
      (acc: string, name: keyof DemandFormValues): string => {
        if (acc) return acc;
        const message: unknown = errors[name]?.message;
        return typeof message === 'string' ? message : '';
      },
      '',
    );
    setSubmitError(firstMessage || '请检查表单内容后再提交');
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const onSubmitForm = form.handleSubmit((data: DemandFormValues): void => {
    setSubmitError('');
    if (pending) return;

    // 挂大类且其下已配置小类时，必须选到具体小类
    if (selectedCategory?.parentId === null && childCategories.length > 0) {
      form.setError('categoryId', {
        message: '该分类下已配置小类，请选择具体小类',
      });
      return;
    }
    // 挂部门大类且其下已配置启用小类时，必须选到具体小类
    if (selectedDeptParent && deptChildCount > 0) {
      form.setError('departmentId', {
        message: '该部门下已配置小类，请选择具体小类',
      });
      return;
    }
    const firstApproverId = null;

    const values: DemandFormSubmitValues = {
      title: data.title,
      description: data.description,
      categoryId: data.categoryId,
      priority: data.priority,
      expectedDate: data.expectedDate,
      attachments,
      departmentId: data.departmentId,
      firstApproverId,
    };

    if (isEdit) {
      onSubmit?.(values);
      return;
    }

    const request: CreateDemandRequest = { ...values };

    createDemand.mutate(request, {
      onSuccess: (result: DemandSummary) => {
        clearDraft();
        form.reset();
        toast.success('提交成功，请在详情中查看流程进度');
        navigate(`/demands/${result.id}`);
      },
      onError: (error: unknown) => {
        logger.error('提交需求失败', error);
        toast.error(extractApiErrorMessage(error, '提交失败，请稍后重试'));
      },
    });
  }, handleInvalid);

  const handleCancel = (): void => {
    if (isDirty) {
      setConfirmOpen(true);
      return;
    }
    navigate('/demands');
  };

  return (
    <Form {...form}>
      <form onSubmit={onSubmitForm} className="space-y-6">
        <div ref={topRef} aria-hidden="true" />
        {submitError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-[13px] text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        ) : null}

        <section className="space-y-4">
          <h3 className="text-[15px] font-semibold tracking-tight">需求信息</h3>

          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  需求标题 <span aria-hidden="true" className="text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <Input
                    placeholder="一句话说明需求，例如：新增月度销售看板"
                    maxLength={100}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  需求描述 <span aria-hidden="true" className="text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <Textarea
                    rows={5}
                    maxLength={2000}
                    placeholder="写清现状问题、期望达成的效果、涉及的系统或数据，便于 IT 评估"
                    {...field}
                  />
                </FormControl>
                <FormDescription>10-2000 字，越具体越便于 IT 评估工作量</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="flex flex-wrap gap-4">
            <FormField
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <Fragment>
                  <FormItem className="min-w-[180px] flex-1">
                    <FormLabel>
                      需求大类 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      value={parentCategoryId ?? undefined}
                      disabled={categoriesLoading}
                      onValueChange={(value: string) => field.onChange(value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="请选择大类" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {categoryTree.map((node: CategoryTreeNode) => (
                          <SelectItem key={node.category.id} value={node.category.id}>
                            {node.category.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>

                  <FormItem className="min-w-[180px] flex-1">
                    <FormLabel>
                      需求小类 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      value={selectedCategory?.parentId ? selectedCategory.id : undefined}
                      disabled={!parentCategoryId || childCategories.length === 0}
                      onValueChange={(value: string) => field.onChange(value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={
                              parentCategoryId ? '请选择具体小类' : '请先选择大类'
                            }
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {childCategories.map((child: DemandCategory) => (
                          <SelectItem key={child.id} value={child.id}>
                            {child.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {parentCategoryId && childCategories.length === 0 ? (
                      <FormDescription>该大类暂无小类</FormDescription>
                    ) : null}
                    <FormMessage />
                  </FormItem>
                </Fragment>
              )}
            />

            <FormField
              control={form.control}
              name="expectedDate"
              render={({ field }) => (
                <FormItem className="min-w-[200px] flex-1">
                  <FormLabel>期望上线日期</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          type="button"
                          variant="outline"
                          className={cn(
                            'w-full justify-start gap-2 font-normal',
                            field.value ? 'text-foreground' : 'text-muted-foreground',
                          )}
                        >
                          <CalendarDays className="size-4" aria-hidden="true" />
                          <span className="tnum">{field.value || '请选择日期'}</span>
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value ? dayjs(field.value).toDate() : undefined}
                        onSelect={(date: Date | undefined) =>
                          field.onChange(date ? dayjs(date).format('YYYY-MM-DD') : null)
                        }
                        disabled={{ before: todayStart }}
                      />
                      {field.value ? (
                        <div className="border-t p-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="w-full"
                            onClick={() => field.onChange(null)}
                          >
                            清空日期
                          </Button>
                        </div>
                      ) : null}
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name="priority"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  优先级 <span aria-hidden="true" className="text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <RadioGroup
                    value={field.value}
                    onValueChange={field.onChange}
                    className="grid gap-2 sm:grid-cols-3"
                  >
                    {DEMAND_PRIORITIES.map((priority: DemandPriority) => (
                      <label
                        key={priority}
                        htmlFor={`demand-priority-${priority}`}
                        className={cn(
                          'flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-2.5 transition-colors',
                          field.value === priority
                            ? 'border-primary/50 bg-primary/10 text-violet'
                            : 'border-input hover:border-primary/40 hover:bg-accent',
                        )}
                      >
                        <RadioGroupItem value={priority} id={`demand-priority-${priority}`} />
                        <span className="text-[13px] font-medium">
                          {DEMAND_PRIORITY_LABELS[priority]}优先级
                        </span>
                        {priority === 'urgent' ? (
                          <span className="ml-auto rounded-[4px] bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive">
                            加急
                          </span>
                        ) : null}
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
            name="departmentId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  所属部门 <span aria-hidden="true" className="text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <DepartmentCascader
                    value={field.value}
                    onChange={(id: string) => field.onChange(id)}
                    disabled={pending}
                    requireLeaf
                  />
                </FormControl>
                <p className="text-[12px] text-muted-foreground">
                  选大类后需选到具体小类；审批按提交人的飞书组织关系匹配
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
        </section>

        <section className="space-y-4 border-t border-border pt-5">
          <h3 className="text-[15px] font-semibold tracking-tight">审批与附件</h3>

          <div className="space-y-2">
            <Label>审批流程</Label>

            <ApproverField flowName={firstNode?.flowName ?? null} nodes={firstNode?.nodes ?? []}
              resolving={isResolvingFirstNode} warning={firstNode?.warning} />

            <p className="text-[12px] text-muted-foreground">
              审批流程按需求分类与优先级自动匹配；全部节点通过后进入 IT 评估
            </p>
          </div>

          <div className="space-y-2">
            <Label>附件</Label>
            <div className="rounded-lg border border-dashed border-border p-3">
              <AttachmentUploader value={attachments} onChange={setAttachments} />
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-5">
          <Button type="submit" disabled={pending} className="gap-1.5">
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : isEdit ? (
              <Save className="size-4" aria-hidden="true" />
            ) : (
              <Send className="size-4" aria-hidden="true" />
            )}
            {pending
              ? isEdit
                ? '保存中…'
                : '提交中…'
              : isEdit
                ? '保存修改'
                : '提交需求'}
          </Button>
          {isEdit ? null : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={handleCancel}
              >
                取消
              </Button>
              <span className="text-[12px] text-muted-foreground">
                提交后需求进入审批流，审批人将收到飞书通知
              </span>
            </>
          )}
        </div>
      </form>

      {isEdit ? null : (
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>放弃未保存的内容？</AlertDialogTitle>
              <AlertDialogDescription>
                当前表单还有未提交的内容，返回台账后这些内容不会保留。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>继续填写</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  navigate('/demands');
                }}
              >
                放弃并返回台账
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Form>
  );
};

export default DemandForm;
