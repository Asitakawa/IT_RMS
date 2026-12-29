import { Fragment, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CalendarIcon, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import { useResubmitDemand } from '@client/src/hooks/use-demands';
import { useEnabledCategories } from '@client/src/hooks/useCategories';
import { buildCategoryTree, type CategoryTreeNode } from '@client/src/utils/category-tree';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  DemandCategory,
  DemandDetail,
  DemandPriority,
  ResubmitRequest,
} from '@shared/api.interface';
import {
  DEMAND_PRIORITIES,
  DEMAND_PRIORITY_LABELS,
} from '@shared/api.interface';
import { parseAttachmentLines, stringifyAttachments } from './utils';

interface ResubmitDialogProps {
  demand: DemandDetail;
}

const resubmitSchema = z.object({
  title: z.string().trim().min(2, '标题至少 2 个字').max(100, '标题不超过 100 字'),
  description: z
    .string()
    .trim()
    .min(5, '需求描述至少 5 个字')
    .max(2000, '需求描述不超过 2000 字'),
  categoryId: z.string().min(1, '请选择需求大类与小类'),
  priority: z.enum(['urgent', 'medium', 'low']),
  expectedDate: z.string(),
  attachmentsText: z.string(),
  firstApproverId: z.string().nullable(),
});

type ResubmitFormData = z.infer<typeof resubmitSchema>;

export const ResubmitDialog = ({ demand }: ResubmitDialogProps) => {
  const [open, setOpen] = useState<boolean>(false);
  const [dateOpen, setDateOpen] = useState<boolean>(false);
  const { data: categories } = useEnabledCategories();
  const resubmit = useResubmitDemand();

  const form = useForm<ResubmitFormData>({
    resolver: zodResolver(resubmitSchema),
    defaultValues: {
      title: demand.title,
      description: demand.description,
      categoryId: demand.categoryId ?? '',
      priority: demand.priority,
      expectedDate: demand.expectedDate ?? '',
      attachmentsText: stringifyAttachments(demand.attachments),
      firstApproverId: null,
    },
  });

  const categoryId = form.watch('categoryId');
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

  const onSubmit = form.handleSubmit(async (data: ResubmitFormData) => {
    if (selectedCategory?.parentId === null && childCategories.length > 0) {
      form.setError('categoryId', {
        message: '该分类下已配置小类，请选择具体小类',
      });
      return;
    }

    const body: ResubmitRequest = {
      title: data.title,
      description: data.description,
      categoryId: data.categoryId,
      priority: data.priority,
      expectedDate: data.expectedDate ? data.expectedDate : null,
      attachments: parseAttachmentLines(data.attachmentsText),
      firstApproverId: data.firstApproverId,
    };
    try {
      await resubmit.mutateAsync({ id: demand.id, body });
      toast.success('已重新提交，需求进入审批流程');
      setOpen(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '重新提交失败，请稍后重试'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full">
          <RotateCcw aria-hidden="true" />
          重新提交需求
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>重新提交需求</DialogTitle>
          <DialogDescription>
            修改后重新提交，审批将按当前审批流重新发起。
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    需求标题 <span aria-hidden="true" className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <Input maxLength={100} placeholder="一句话说明需要 IT 做什么" {...field} />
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
                      placeholder="说明背景、期望效果与使用场景"
                      {...field}
                    />
                  </FormControl>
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
                    <FormItem className="min-w-[170px] flex-1">
                      <FormLabel>
                        需求大类 <span aria-hidden="true" className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={parentCategoryId ?? undefined}
                        onValueChange={(value: string) => field.onChange(value)}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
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
                    <FormItem className="min-w-[170px] flex-1">
                      <FormLabel>
                        需求小类 <span aria-hidden="true" className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        value={selectedCategory?.parentId ? selectedCategory.id : 'none'}
                        disabled={!parentCategoryId || childCategories.length === 0}
                        onValueChange={(value: string) => field.onChange(value)}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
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
                        <FormDescription>该大类暂无小类，可直接提交</FormDescription>
                      ) : null}
                      <FormMessage />
                    </FormItem>
                  </Fragment>
                )}
              />

              <FormField
                control={form.control}
                name="priority"
                render={({ field }) => (
                  <FormItem className="min-w-[160px] flex-1">
                    <FormLabel>
                      优先级 <span aria-hidden="true" className="text-destructive">*</span>
                    </FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="请选择优先级" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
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
            </div>

            <div className="flex flex-wrap gap-4">
              <FormField
                control={form.control}
                name="expectedDate"
                render={({ field }) => (
                  <FormItem className="min-w-[180px] flex-1">
                    <FormLabel>期望上线日期</FormLabel>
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
                                : '选择日期（可选）'}
                            </span>
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value ? new Date(field.value) : undefined}
                          onSelect={(date: Date | undefined) => {
                            field.onChange(date ? dayjs(date).format('YYYY-MM-DD') : '');
                            setDateOpen(false);
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <p className="text-xs text-muted-foreground">重新提交后按最新组织关系匹配审批人。</p>
            </div>

            <FormField
              control={form.control}
              name="attachmentsText"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>附件链接</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder={'每行一个附件，格式：文件名|链接\n也可只填链接'}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    重新提交暂以文本维护附件，原附件链接已自动带出。
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={resubmit.isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={resubmit.isPending}>
                {resubmit.isPending ? '提交中…' : '重新提交'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
