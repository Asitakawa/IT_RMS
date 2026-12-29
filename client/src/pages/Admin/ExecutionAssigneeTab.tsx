import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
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
import { Switch } from '@/components/ui/switch';
import { TreeSelect } from '@/components/ui/tree-select';
import type { TreeSelectOption } from '@/components/ui/tree-select';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { UserSelect } from '@client/src/components/business-ui/user-select';
import {
  useAllCategories,
  useCreateExecutionAssigneeRule,
  useDeleteExecutionAssigneeRule,
  useExecutionAssigneeRules,
  useUpdateExecutionAssigneeRule,
} from '@client/src/hooks/use-admin-config';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import { buildCategoryTree } from '@client/src/utils/category-tree';
import type {
  DemandCategory,
  ExecutionAssigneeRule,
  SaveExecutionAssigneeRequest,
  UpdateExecutionAssigneeRequest,
} from '@shared/api.interface';
import { SectionCard, SectionEmpty, SectionSkeleton } from './AdminCommon';

const assigneeRuleSchema = z.object({
  /** null = 全部分类通配 */
  categoryId: z.string().nullable(),
  assigneeId: z.string().min(1, '请选择执行人'),
  enabled: z.boolean(),
});

type AssigneeRuleFormValues = z.infer<typeof assigneeRuleSchema>;

const EMPTY_RULE_FORM: AssigneeRuleFormValues = {
  categoryId: null,
  assigneeId: '',
  enabled: true,
};

/** 分类树 → TreeSelect 选项（大类可展开小类） */
const toCategoryOptions = (categories: DemandCategory[]): TreeSelectOption[] =>
  [...buildCategoryTree(categories)]
    .sort(
      (a, b) =>
        a.category.sortOrder - b.category.sortOrder ||
        a.category.name.localeCompare(b.category.name, 'zh-CN'),
    )
    .map(({ category, children }) => ({
      value: category.id,
      label: category.name,
      children:
        children.length === 0
          ? undefined
          : children.map((child: DemandCategory) => ({
              value: child.id,
              label: child.name,
            })),
    }));

const ruleCategoryLabel = (rule: ExecutionAssigneeRule): string =>
  rule.categoryId === null ? '全部分类' : (rule.categoryName ?? '未知分类');

/** 新增 / 编辑执行人划分规则的表单弹窗 */
interface ExecutionAssigneeDialogProps {
  open: boolean;
  rule: ExecutionAssigneeRule | null;
  categoryOptions: TreeSelectOption[];
  onOpenChange: (open: boolean) => void;
}

const ExecutionAssigneeDialog = ({
  open,
  rule,
  categoryOptions,
  onOpenChange,
}: ExecutionAssigneeDialogProps) => {
  const createRule = useCreateExecutionAssigneeRule();
  const updateRule = useUpdateExecutionAssigneeRule();
  const isPending = createRule.isPending || updateRule.isPending;
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<AssigneeRuleFormValues>({
    resolver: zodResolver(assigneeRuleSchema),
    defaultValues: EMPTY_RULE_FORM,
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    form.reset(
      rule
        ? {
            categoryId: rule.categoryId,
            assigneeId: rule.assigneeId,
            enabled: rule.enabled,
          }
        : EMPTY_RULE_FORM,
    );
  }, [open, rule, form]);

  const handleSubmit = form.handleSubmit((values: AssigneeRuleFormValues) => {
    setSubmitError(null);
    const callbacks = {
      onSuccess: () => {
        toast.success(rule ? '执行人划分已更新' : '执行人划分已新增');
        onOpenChange(false);
      },
      onError: (error: unknown) => {
        setSubmitError(extractApiErrorMessage(error));
      },
    };
    if (rule) {
      // 只提交改动过的字段，适用分类不可在编辑时修改
      const body: UpdateExecutionAssigneeRequest = {};
      if (values.assigneeId !== rule.assigneeId) body.assigneeId = values.assigneeId;
      if (values.enabled !== rule.enabled) body.enabled = values.enabled;
      if (body.assigneeId === undefined && body.enabled === undefined) {
        onOpenChange(false);
        return;
      }
      updateRule.mutate({ id: rule.id, body }, callbacks);
      return;
    }
    const body: SaveExecutionAssigneeRequest = {
      categoryId: values.categoryId,
      assigneeId: values.assigneeId,
      enabled: values.enabled,
    };
    createRule.mutate(body, callbacks);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {rule ? '编辑执行人划分' : '新增执行人划分'}
          </DialogTitle>
          <DialogDescription>
            按需求分类预设默认执行人，IT 评估分配执行人时自动匹配；同一分类只能配置一条规则，
            未命中具体分类时回退到「全部分类」。
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>适用分类</FormLabel>
                  <FormControl>
                    <TreeSelect
                      options={categoryOptions}
                      value={field.value}
                      onChange={(value: string | null) => field.onChange(value)}
                      placeholder="请选择适用分类"
                      ariaLabel="适用分类"
                      allLabel="全部分类"
                      triggerClassName="w-full"
                    />
                  </FormControl>
                  <p className="text-[12px] text-muted-foreground">
                    选「全部分类」表示通配所有分类；编辑时不可调整适用分类。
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
                    执行人{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <UserSelect
                    value={field.value ? field.value : null}
                    onChange={(value: string | null) =>
                      field.onChange(value ?? '')
                    }
                    placeholder="请选择执行人"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="enabled"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-sm border border-input bg-secondary/40 px-3 py-2.5">
                  <div>
                    <FormLabel>启用该规则</FormLabel>
                    <p className="text-[12px] text-muted-foreground">
                      停用后评估分配执行人时不再自动匹配该规则
                    </p>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      aria-label="启用该规则"
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            {submitError ? (
              <p className="text-[12px] text-destructive">{submitError}</p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? '保存中…' : '保存'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

/** 执行人划分：按需求分类预设默认执行人，供 IT 评估时自动匹配 */
const ExecutionAssigneeTab = () => {
  const rulesQuery = useExecutionAssigneeRules();
  const categoriesQuery = useAllCategories();
  const updateRule = useUpdateExecutionAssigneeRule();
  const deleteRule = useDeleteExecutionAssigneeRule();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<ExecutionAssigneeRule | null>(
    null,
  );
  const [pendingDelete, setPendingDelete] =
    useState<ExecutionAssigneeRule | null>(null);

  const categoryOptions = useMemo<TreeSelectOption[]>(
    () => toCategoryOptions(categoriesQuery.data ?? []),
    [categoriesQuery.data],
  );

  /** 全部分类通配规则置顶，其余按分类路径名排序 */
  const rules = useMemo<ExecutionAssigneeRule[]>(
    () =>
      [...(rulesQuery.data ?? [])].sort((a: ExecutionAssigneeRule, b) => {
        if (a.categoryId === null) return b.categoryId === null ? 0 : -1;
        if (b.categoryId === null) return 1;
        return (a.categoryName ?? '').localeCompare(
          b.categoryName ?? '',
          'zh-CN',
        );
      }),
    [rulesQuery.data],
  );

  const handleToggle = (rule: ExecutionAssigneeRule, enabled: boolean) => {
    const body: UpdateExecutionAssigneeRequest = { enabled };
    updateRule.mutate(
      { id: rule.id, body },
      {
        onSuccess: () =>
          toast.success(enabled ? '规则已启用' : '规则已停用'),
        onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
      },
    );
  };

  const handleDelete = () => {
    if (!pendingDelete) return;
    deleteRule.mutate(pendingDelete.id, {
      onSuccess: () => {
        toast.success('执行人划分已删除');
        setPendingDelete(null);
      },
      onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
    });
  };

  return (
    <>
      <SectionCard
        title="执行人划分"
        description="按需求分类预设执行人，IT 评估分配执行人时自动匹配；同一分类只能配置一条规则，重复配置会被拒绝。"
        action={
          <Button
            onClick={() => {
              setEditingRule(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            新增划分
          </Button>
        }
      >
        {rulesQuery.isLoading ? (
          <SectionSkeleton rows={5} />
        ) : rules.length === 0 ? (
          <div className="p-5">
            <div className="rounded-lg border border-dashed border-border">
              <SectionEmpty
                icon={Users}
                title="尚未划分执行人"
                description="新增规则后，IT 评估分配执行人时会按需求分类自动带出执行人"
              />
            </div>
          </div>
        ) : (
          <ul className="divide-y">
            {rules.map((rule: ExecutionAssigneeRule) => {
              const isToggling =
                updateRule.isPending && updateRule.variables?.id === rule.id;
              const categoryLabel: string = ruleCategoryLabel(rule);
              return (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center gap-3 px-5 py-3.5 transition-colors hover:bg-accent/60"
                >
                  <div className="min-w-0 flex-[1_1_13rem]">
                    <div className="flex flex-wrap items-center gap-2">
                      {rule.categoryId === null ? (
                        <span className="rounded-[4px] bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-violet">
                          全部分类
                        </span>
                      ) : (
                        <p className="min-w-0 text-[13px] font-semibold [overflow-wrap:anywhere]">
                          {categoryLabel}
                        </p>
                      )}
                    </div>
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                      <span>执行人</span>
                      <UserDisplay value={[rule.assigneeId]} size="small" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] text-muted-foreground">
                      {rule.enabled ? '已启用' : '已停用'}
                    </span>
                    <Switch
                      checked={rule.enabled}
                      onCheckedChange={(checked: boolean) =>
                        handleToggle(rule, checked)
                      }
                      disabled={isToggling}
                      aria-label={`启用 ${categoryLabel} 的执行人划分`}
                    />
                  </div>
                  <div className="ml-auto flex flex-wrap items-center gap-1 @max-lg/section:[&_button]:gap-1 @max-lg/section:[&_button]:px-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingRule(rule);
                        setDialogOpen(true);
                      }}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      编辑
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setPendingDelete(rule)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      删除
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <ExecutionAssigneeDialog
        open={dialogOpen}
        rule={editingRule}
        categoryOptions={categoryOptions}
        onOpenChange={setDialogOpen}
      />

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除执行人划分</AlertDialogTitle>
            <AlertDialogDescription>
              删除「
              {pendingDelete ? ruleCategoryLabel(pendingDelete) : ''}
              」的执行人划分后不可恢复，该分类的需求评估时将不再自动带出执行人。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRule.isPending}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteRule.isPending}
              onClick={(event) => {
                event.preventDefault();
                handleDelete();
              }}
            >
              {deleteRule.isPending ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default ExecutionAssigneeTab;
