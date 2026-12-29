import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, CornerDownRight, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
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
  FormDescription,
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
import { Switch } from '@/components/ui/switch';
import {
  useAllCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from '@client/src/hooks/use-admin-config';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import { buildCategoryTree, type CategoryTreeNode } from '@client/src/utils/category-tree';
import type { DemandCategory, SaveCategoryRequest } from '@shared/api.interface';
import { SectionCard, SectionEmpty, SectionSkeleton } from './AdminCommon';

const categorySchema = z.object({
  name: z
    .string()
    .min(2, '分类名称至少 2 个字符')
    .max(100, '分类名称最多 100 个字符'),
  sortOrder: z.number().int('排序需为整数').min(0, '排序需为不小于 0 的整数'),
  enabled: z.boolean(),
  /** 'none' = 作为大类，否则为上级大类 id */
  parentId: z.string(),
});

type CategoryFormValues = z.infer<typeof categorySchema>;

const EMPTY_CATEGORY_FORM: CategoryFormValues = {
  name: '',
  sortOrder: 0,
  enabled: true,
  parentId: 'none',
};

interface CategoryDialogProps {
  open: boolean;
  category: DemandCategory | null;
  onOpenChange: (open: boolean) => void;
}

const CategoryDialog = ({ open, category, onOpenChange }: CategoryDialogProps) => {
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const isPending = createCategory.isPending || updateCategory.isPending;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { data: allCategories } = useAllCategories();
  const hasChildren = Boolean(
    category &&
      (allCategories ?? []).some((c: DemandCategory) => c.parentId === category.id),
  );
  const parentOptions = useMemo<DemandCategory[]>(
    () =>
      (allCategories ?? []).filter(
        (c: DemandCategory) => c.parentId === null && c.id !== category?.id,
      ),
    [allCategories, category],
  );

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: EMPTY_CATEGORY_FORM,
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    form.reset(
      category
        ? {
            name: category.name,
            sortOrder: category.sortOrder,
            enabled: category.enabled,
            parentId: category.parentId ?? 'none',
          }
        : EMPTY_CATEGORY_FORM,
    );
  }, [open, category, form]);

  const handleSubmit = form.handleSubmit((values: CategoryFormValues) => {
    setSubmitError(null);
    const body: SaveCategoryRequest = {
      name: values.name,
      sortOrder: values.sortOrder,
      enabled: values.enabled,
      parentId: values.parentId === 'none' ? null : values.parentId,
    };
    const callbacks = {
      onSuccess: () => {
        toast.success(category ? '分类已更新' : '分类已新增');
        onOpenChange(false);
      },
      onError: (error: unknown) => {
        setSubmitError(extractApiErrorMessage(error));
      },
    };
    if (category) {
      updateCategory.mutate({ id: category.id, body }, callbacks);
    } else {
      createCategory.mutate(body, callbacks);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? '编辑需求分类' : '新增需求分类'}</DialogTitle>
          <DialogDescription>
            分类用于台账筛选与提交需求时选择，排序值小的展示在前。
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
                      分类名称{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="如：系统优化" {...field} />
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

            <FormField
              control={form.control}
              name="parentId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>上级分类</FormLabel>
                  <Select
                    value={field.value}
                    disabled={hasChildren}
                    onValueChange={(value: string) => field.onChange(value)}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="作为大类" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">作为大类（顶级）</SelectItem>
                      {parentOptions.map((parent: DemandCategory) => (
                        <SelectItem key={parent.id} value={parent.id}>
                          {parent.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    {hasChildren
                      ? '该分类下已配置小类，只能作为大类'
                      : '选择上级分类即成为小类；提交需求时须选到小类'}
                  </FormDescription>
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
                    <FormLabel>启用该分类</FormLabel>
                    <p className="text-[12px] text-muted-foreground">
                      停用后新提交需求时不再可选，历史需求不受影响
                    </p>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      aria-label="启用该分类"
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

const CategoryTab = () => {
  const categoriesQuery = useAllCategories();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<DemandCategory | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DemandCategory | null>(null);
  const [collapsedRoots, setCollapsedRoots] = useState<Record<string, boolean>>({});

  const categories = useMemo<DemandCategory[]>(
    () =>
      [...(categoriesQuery.data ?? [])].sort(
        (a: DemandCategory, b: DemandCategory) => a.sortOrder - b.sortOrder,
      ),
    [categoriesQuery.data],
  );
  const categoryTree = useMemo(
    () => buildCategoryTree(categories),
    [categories],
  );

  const handleToggle = (category: DemandCategory, enabled: boolean) => {
    const body: SaveCategoryRequest = {
      name: category.name,
      sortOrder: category.sortOrder,
      enabled,
    };
    updateCategory.mutate(
      { id: category.id, body },
      {
        onSuccess: () => toast.success(enabled ? '分类已启用' : '分类已停用'),
        onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
      },
    );
  };

  const handleDelete = () => {
    if (!pendingDelete) return;
    deleteCategory.mutate(pendingDelete.id, {
      onSuccess: () => {
        toast.success('需求分类已删除');
        setPendingDelete(null);
      },
      onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
    });
  };

  return (
    <>
      <SectionCard
        title="需求分类"
        description="分类用于提交需求时选择与台账筛选，停用的分类不再出现在新需求中。"
        action={
          <Button
            onClick={() => {
              setEditingCategory(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            新增分类
          </Button>
        }
      >
        {categoriesQuery.isLoading ? (
          <SectionSkeleton rows={3} />
        ) : categories.length === 0 ? (
          <SectionEmpty
            icon={Tags}
            title="尚未配置需求分类"
            description="新增分类后，提交需求时即可选择对应类别"
          />
        ) : (
          <ul className="divide-y">
            {categoryTree.map((node: CategoryTreeNode) => {
              const isToggling =
                updateCategory.isPending &&
                updateCategory.variables?.id === node.category.id;
              const expanded = !collapsedRoots[node.category.id];
              const hasChildren = node.children.length > 0;
              return (
                <Fragment key={node.category.id}>
                  <li className="flex flex-wrap items-center gap-x-2 gap-y-2 px-3 py-3 transition-colors @lg/section:gap-x-3 @lg/section:px-5 hover:bg-accent/60">
                    {hasChildren ? (
                      <button
                        type="button"
                        className="flex min-w-0 flex-[1_1_12rem] items-center gap-2 @lg/section:gap-3 rounded-sm text-left"
                        aria-expanded={expanded}
                        aria-label={`${expanded ? '收起' : '展开'}分类「${node.category.name}」的小类`}
                        onClick={() =>
                          setCollapsedRoots((prev) => ({
                            ...prev,
                            [node.category.id]: expanded,
                          }))
                        }
                      >
                        <ChevronDown
                          className={cn(
                            'size-4 shrink-0 text-muted-foreground transition-transform',
                            !expanded && '-rotate-90'
                          )}
                          aria-hidden="true"
                        />
                        <span className="tnum flex size-7 shrink-0 items-center justify-center rounded-[4px] bg-primary/10 text-[12px] font-semibold text-violet">
                          {node.category.sortOrder}
                        </span>
                        <span className="min-w-0 flex-1 text-[13px] font-semibold [overflow-wrap:anywhere]">
                          {node.category.name}
                        </span>
                      </button>
                    ) : (
                      <div className="flex min-w-0 flex-[1_1_12rem] items-center gap-2 @lg/section:gap-3">
                        <span className="size-4 shrink-0" aria-hidden="true" />
                        <span className="tnum flex size-7 shrink-0 items-center justify-center rounded-[4px] bg-primary/10 text-[12px] font-semibold text-violet">
                          {node.category.sortOrder}
                        </span>
                        <span className="min-w-0 flex-1 text-[13px] font-semibold [overflow-wrap:anywhere]">
                          {node.category.name}
                        </span>
                      </div>
                    )}
                    {node.children.length > 0 ? (
                      <span className="rounded-[4px] bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {node.children.length} 个小类
                      </span>
                    ) : null}
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-muted-foreground">
                        {node.category.enabled ? '已启用' : '已停用'}
                      </span>
                      <Switch
                        checked={node.category.enabled}
                        onCheckedChange={(checked: boolean) =>
                          handleToggle(node.category, checked)
                        }
                        disabled={isToggling}
                        aria-label={`启用分类 ${node.category.name}`}
                      />
                    </div>
                    <div className="ml-auto flex min-w-0 flex-wrap items-center gap-1 @max-lg/section:[&_button]:gap-1 @max-lg/section:[&_button]:px-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingCategory(node.category);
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
                        onClick={() => setPendingDelete(node.category)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        删除
                      </Button>
                    </div>
                  </li>
                  {expanded &&
                    node.children.map((child: DemandCategory) => {
                    const childToggling =
                      updateCategory.isPending &&
                      updateCategory.variables?.id === child.id;
                    return (
                      <li
                        key={child.id}
                        className="flex flex-wrap items-center gap-2 bg-muted/40 py-3 pl-5 pr-3 transition-colors @lg/section:gap-3 @lg/section:pl-12 @lg/section:pr-5 hover:bg-accent/60"
                      >
                        <CornerDownRight
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-[1_1_8rem] text-[13px] [overflow-wrap:anywhere]">
                          {child.name}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] text-muted-foreground">
                            {child.enabled ? '已启用' : '已停用'}
                          </span>
                          <Switch
                            checked={child.enabled}
                            onCheckedChange={(checked: boolean) =>
                              handleToggle(child, checked)
                            }
                            disabled={childToggling}
                            aria-label={`启用分类 ${child.name}`}
                          />
                        </div>
                        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-1 @max-lg/section:[&_button]:gap-1 @max-lg/section:[&_button]:px-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingCategory(child);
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
                            onClick={() => setPendingDelete(child)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            删除
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </Fragment>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <CategoryDialog
        open={dialogOpen}
        category={editingCategory}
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
            <AlertDialogTitle>删除需求分类</AlertDialogTitle>
          <AlertDialogDescription>
            {pendingDelete?.parentId === null
              ? `删除大类「${pendingDelete?.name ?? ''}」前需先删除其下小类；已有需求引用将变为未分类。`
              : `删除小类「${pendingDelete?.name ?? ''}」后，已有需求引用将变为未分类，需求本身不会丢失。`}
          </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteCategory.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteCategory.isPending}
              onClick={(event) => {
                event.preventDefault();
                handleDelete();
              }}
            >
              {deleteCategory.isPending ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default CategoryTab;
