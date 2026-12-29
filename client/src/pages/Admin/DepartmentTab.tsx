import { useEffect, useMemo, useState } from 'react';
import { useWatch } from 'react-hook-form';
import {
  Building2,
  ChevronDown,
  CloudDownload,
  CornerDownRight,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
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
import { Badge } from '@/components/ui/badge';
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
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { UserSelect } from '@client/src/components/business-ui/user-select';
import { getDepartments } from '@client/src/api/admin-config';
import {
  useCreateDepartment,
  useDeleteDepartment,
  useUpdateDepartment,
} from '@client/src/hooks/use-admin-config';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  DepartmentNode,
  DepartmentTreeNode,
  SaveDepartmentRequest,
} from '@shared/api.interface';
import { SectionCard, SectionEmpty } from './AdminCommon';
import DepartmentSyncDialog from './DepartmentSyncDialog';

const departmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, '部门名称必填')
    .max(100, '部门名称最多 100 个字符'),
  sortOrder: z.number().int('排序需为整数').min(0, '排序需为不小于 0 的整数'),
  enabled: z.boolean(),
  leaderUserId: z.string().nullable(),
  leaderEnabled: z.boolean(),
});

type DepartmentFormValues = z.infer<typeof departmentSchema>;

const EMPTY_DEPARTMENT_FORM: DepartmentFormValues = {
  name: '',
  sortOrder: 0,
  enabled: true,
  leaderUserId: null,
  leaderEnabled: true,
};

/** 新增 / 编辑部门（大类或小类）的表单弹窗 */
interface DepartmentDialogProps {
  open: boolean;
  department: DepartmentNode | null;
  parent: DepartmentNode | null;
  onOpenChange: (open: boolean) => void;
}

const DepartmentDialog = ({
  open,
  department,
  parent,
  onOpenChange,
}: DepartmentDialogProps) => {
  const createDepartment = useCreateDepartment();
  const updateDepartment = useUpdateDepartment();
  const isPending = createDepartment.isPending || updateDepartment.isPending;
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<DepartmentFormValues>({
    resolver: zodResolver(departmentSchema),
    defaultValues: EMPTY_DEPARTMENT_FORM,
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    form.reset(
      department
        ? {
            name: department.name,
            sortOrder: department.sortOrder,
            enabled: department.enabled,
            leaderUserId: department.leaderUserId ?? null,
            leaderEnabled: department.leaderEnabled ?? true,
          }
        : EMPTY_DEPARTMENT_FORM,
    );
  }, [open, department, form]);

  const leaderUserId = useWatch({ control: form.control, name: 'leaderUserId' });

  const handleSubmit = form.handleSubmit((values: DepartmentFormValues) => {
    setSubmitError(null);
    const callbacks = {
      onSuccess: () => {
        toast.success(department ? '部门已更新' : '部门已新增');
        onOpenChange(false);
      },
      onError: (error: unknown) => {
        setSubmitError(extractApiErrorMessage(error));
      },
    };
    const leaderFields =
      values.leaderUserId !== null
        ? { leaderUserId: values.leaderUserId, leaderEnabled: values.leaderEnabled }
        : { leaderUserId: null };
    if (department) {
      // 编辑不改上级，只提交名称 / 排序 / 启停 / 负责人（null = 清空负责人）
      updateDepartment.mutate(
        {
          id: department.id,
          body: {
            name: values.name,
            sortOrder: values.sortOrder,
            enabled: values.enabled,
            ...leaderFields,
          },
        },
        callbacks,
      );
    } else {
      const body: SaveDepartmentRequest = {
        name: values.name,
        parentId: parent ? parent.id : null,
        sortOrder: values.sortOrder,
        enabled: values.enabled,
        ...leaderFields,
      };
      createDepartment.mutate(body, callbacks);
    }
  });

  const dialogTitle = department
    ? '编辑部门'
    : parent
      ? '新增小类'
      : '新增大类';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>
            部门为「大类 + 小类」两级结构，排序值小的展示在前；部门名称在同级内不可重复。
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-wrap gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-[1_1_180px]">
                    <FormLabel>
                      部门名称{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="如：数字化运营部" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="sortOrder"
                render={({ field }) => (
                  <FormItem className="w-28">
                    <FormLabel>
                      排序{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        className="tnum"
                        value={field.value}
                        onChange={(event) =>
                          field.onChange(Number(event.target.value))
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {!department && parent ? (
              <div className="rounded-sm border border-input bg-secondary/40 px-3 py-2.5">
                <p className="text-[12px] text-muted-foreground">
                  所属大类：
                  <span className="font-semibold text-foreground">
                    {parent.name}
                  </span>
                </p>
              </div>
            ) : null}

            <FormField
              control={form.control}
              name="leaderUserId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>部门负责人</FormLabel>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <UserSelect
                        value={field.value ?? null}
                        onChange={(value: string | null) =>
                          field.onChange(value ?? null)
                        }
                        placeholder="选择部门负责人（可选）"
                      />
                    </div>
                    {leaderUserId ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          form.setValue('leaderUserId', null, {
                            shouldDirty: true,
                          })
                        }
                      >
                        清空
                      </Button>
                    ) : null}
                  </div>
                  <p className="text-[12px] text-muted-foreground">
                    需求提交后的一级审批人按该负责人解析；小部门未设置时升到大部门负责人
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            {leaderUserId ? (
              <FormField
                control={form.control}
                name="leaderEnabled"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-sm border border-input bg-secondary/40 px-3 py-2.5">
                    <div>
                      <FormLabel>负责人生效</FormLabel>
                      <p className="text-[12px] text-muted-foreground">
                        停用后该部门的审批节点不再自动解析负责人
                      </p>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        aria-label="负责人生效"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            ) : null}

            <FormField
              control={form.control}
              name="enabled"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-sm border border-input bg-secondary/40 px-3 py-2.5">
                  <div>
                    <FormLabel>启用该部门</FormLabel>
                    <p className="text-[12px] text-muted-foreground">
                      停用后需求提交的部门下拉不再显示该部门
                    </p>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      aria-label="启用该部门"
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

/** 列表加载骨架：与最终「大类行」布局同构 */
const DepartmentListSkeleton = () => (
  <div className="divide-y">
    {Array.from({ length: 5 }).map((_, index: number) => (
      <div key={index} className="flex items-center gap-3 px-5 py-3.5">
        <Skeleton className="size-7 shrink-0 rounded-[4px]" />
        <Skeleton className="h-4 w-36" />
        <div className="ml-auto flex items-center gap-2">
          <Skeleton className="h-5 w-16 rounded-[4px]" />
          <Skeleton className="h-8 w-16 rounded-sm" />
          <Skeleton className="h-8 w-16 rounded-sm" />
        </div>
      </div>
    ))}
  </div>
);

/** 停用状态：灰阶 Badge */
const DisabledBadge = () => (
  <Badge
    variant="secondary"
    className="rounded-[4px] bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground"
  >
    已停用
  </Badge>
);

/** 行内负责人展示：无配置灰字，有配置展示姓名头像，停用加标记 */
const DepartmentLeaderCell = ({ node }: { node: DepartmentNode }) => {
  if (node.leaderUserId === null) {
    return (
      <span className="text-[12px] text-muted-foreground">未设置负责人</span>
    );
  }
  return (
    <span className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 [overflow-wrap:anywhere]">
      <UserDisplay value={[node.leaderUserId]} size="small" />
      {node.leaderEnabled === false ? (
        <span className="text-[11px] text-muted-foreground">（停用）</span>
      ) : null}
    </span>
  );
};

const sortByOrderAndName = (a: DepartmentNode, b: DepartmentNode): number => {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.name.localeCompare(b.name, 'zh-CN');
};

/** 部门架构：两级部门树手工维护，列表支持展开 / 收起小类 */
const DepartmentTab = () => {
  const departmentsQuery = useQuery<DepartmentTreeNode[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
  });
  const deleteDepartment = useDeleteDepartment();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] =
    useState<DepartmentNode | null>(null);
  const [parentDepartment, setParentDepartment] =
    useState<DepartmentNode | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DepartmentNode | null>(
    null,
  );
  const [syncOpen, setSyncOpen] = useState(false);
  /** 已展开的大类 id；初始为空 = 全部收起，列表只显示大类行 */
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpanded = (id: string): void => {
    setExpandedIds((prev: Set<string>) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const tree = useMemo<DepartmentTreeNode[]>(
    () =>
      [...(departmentsQuery.data ?? [])]
        .sort(sortByOrderAndName)
        .map((root: DepartmentTreeNode) => ({
          ...root,
          children: [...root.children].sort(sortByOrderAndName),
        })),
    [departmentsQuery.data],
  );

  const handleDelete = () => {
    if (!pendingDelete) return;
    deleteDepartment.mutate(pendingDelete.id, {
      onSuccess: () => {
        toast.success('部门已删除');
        setPendingDelete(null);
      },
      onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
    });
  };

  const openCreateRoot = () => {
    setEditingDepartment(null);
    setParentDepartment(null);
    setDialogOpen(true);
  };

  const openCreateChild = (root: DepartmentNode) => {
    setEditingDepartment(null);
    setParentDepartment(root);
    setDialogOpen(true);
  };

  const openEdit = (node: DepartmentNode) => {
    setEditingDepartment(node);
    setParentDepartment(null);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title="部门列表"
        description="部门用于需求提交的部门下拉与一级审批人匹配；大类下可挂小类，最多两级；负责人在新增 / 编辑弹窗中设置。"
        action={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setSyncOpen(true)}>
              <CloudDownload className="size-4" aria-hidden="true" />
              从飞书同步
            </Button>
            <Button onClick={openCreateRoot}>
              <Plus className="size-4" aria-hidden="true" />
              新增大类
            </Button>
          </div>
        }
      >
        {departmentsQuery.isLoading ? (
          <DepartmentListSkeleton />
        ) : tree.length === 0 ? (
          <SectionEmpty
            icon={Building2}
            title="暂无部门"
            description="点击右上角「新增大类」开始维护部门结构，大类下可继续添加小类"
          />
        ) : (
          <ul className="divide-y">
            {tree.map((root: DepartmentTreeNode) => (
              <li key={root.id}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-3 py-3 transition-colors @lg/section:gap-x-3 @lg/section:px-5 hover:bg-accent/60">
                  {root.children.length > 0 ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 shrink-0 text-muted-foreground"
                      aria-label={`${expandedIds.has(root.id) ? '收起' : '展开'} ${root.name}`}
                      aria-expanded={expandedIds.has(root.id)}
                      onClick={() => toggleExpanded(root.id)}
                    >
                      <ChevronDown
                        className={`size-4 transition-transform ${
                          expandedIds.has(root.id) ? '' : '-rotate-90'
                        }`}
                        aria-hidden="true"
                      />
                    </Button>
                  ) : (
                    <span className="size-7 shrink-0" aria-hidden="true" />
                  )}
                  <span className="tnum flex size-7 shrink-0 items-center justify-center rounded-[4px] bg-primary/10 text-[12px] font-semibold text-violet">
                    {root.sortOrder}
                  </span>
                  <span className="min-w-0 flex-[1_1_9rem] text-[13px] font-semibold [overflow-wrap:anywhere]">
                    {root.name}
                  </span>
                  <DepartmentLeaderCell node={root} />
                  {root.children.length > 0 ? (
                    <span className="rounded-[4px] bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                      {root.children.length} 个小类
                    </span>
                  ) : null}
                  {root.enabled ? null : <DisabledBadge />}
                  <div className="ml-auto flex min-w-0 flex-wrap items-center gap-1 @max-lg/section:[&_button]:gap-1 @max-lg/section:[&_button]:px-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openCreateChild(root)}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      新增小类
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openEdit(root)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      编辑
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setPendingDelete(root)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      删除
                    </Button>
                  </div>
                </div>

                {expandedIds.has(root.id)
                  ? root.children.map((child: DepartmentNode) => (
                  <div
                    key={child.id}
                    className="flex flex-wrap items-center gap-2 bg-muted/40 py-3 pl-5 pr-3 transition-colors @lg/section:gap-3 @lg/section:pl-12 @lg/section:pr-5 hover:bg-accent/60"
                  >
                    <CornerDownRight
                      className="size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="tnum flex size-7 shrink-0 items-center justify-center rounded-[4px] bg-secondary text-[12px] text-muted-foreground">
                      {child.sortOrder}
                    </span>
                    <span className="min-w-0 flex-[1_1_8rem] text-[13px] [overflow-wrap:anywhere]">
                      {child.name}
                    </span>
                    <DepartmentLeaderCell node={child} />
                    {child.enabled ? null : <DisabledBadge />}
                    <div className="ml-auto flex min-w-0 flex-wrap items-center gap-1 @max-lg/section:[&_button]:gap-1 @max-lg/section:[&_button]:px-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEdit(child)}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                        编辑
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setPendingDelete(child)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        删除
                      </Button>
                    </div>
                  </div>
                  ))
                  : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <DepartmentDialog
        open={dialogOpen}
        department={editingDepartment}
        parent={parentDepartment}
        onOpenChange={setDialogOpen}
      />

      <DepartmentSyncDialog
        open={syncOpen}
        onOpenChange={setSyncOpen}
      />

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除部门</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.parentId === null
                ? `删除大类「${pendingDelete?.name ?? ''}」后不可恢复；若其下仍有小类，需先删除小类；已配置的部门负责人将一并删除。`
                : `删除小类「${pendingDelete?.name ?? ''}」后不可恢复，该部门将不再出现在需求提交的部门下拉中；已配置的部门负责人将一并删除。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteDepartment.isPending}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteDepartment.isPending}
              onClick={(event) => {
                event.preventDefault();
                handleDelete();
              }}
            >
              {deleteDepartment.isPending ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default DepartmentTab;
