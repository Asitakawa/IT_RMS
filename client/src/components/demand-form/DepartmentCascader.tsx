import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { getDepartments } from '@client/src/api/admin-config';
import { cn } from '@/lib/utils';
import type {
  DepartmentNode,
  DepartmentTreeNode,
} from '@shared/api.interface';

/** 「不选小类」占位值：Select 不允许空字符串作为选项值 */
const NONE_VALUE = 'none';

export interface DepartmentCascaderProps {
  /** 部门 id（departments.id，跨大类同名小类靠 id 区分） */
  value: string;
  onChange: (departmentId: string) => void;
  disabled?: boolean;
  className?: string;
  /** 需求表单用：大类下有启用小类时必须选到具体小类，并隐藏「不选小类」选项 */
  requireLeaf?: boolean;
}

/**
 * 部门级联下拉（两级）：大类 → 小类；requireLeaf 时必须选到具体小类。
 * 输出部门 id（departments.id），与 demands 的部门 id 字段对应。
 */
const DepartmentCascader: React.FC<DepartmentCascaderProps> = ({
  value,
  onChange,
  disabled = false,
  className,
  requireLeaf = false,
}) => {
  const departmentsQuery = useQuery<DepartmentTreeNode[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
  });

  const tree = useMemo<DepartmentTreeNode[]>(
    () => (departmentsQuery.data ?? []).filter((node: DepartmentTreeNode) => node.enabled),
    [departmentsQuery.data],
  );

  /** 当前值命中大类，或命中某个大类下的小类（按 id 定位，小类 id → parentId 定大类） */
  const selectedParent = useMemo<DepartmentTreeNode | null>(() => {
    if (!value) return null;
    return (
      tree.find((node: DepartmentTreeNode) => node.id === value) ??
      tree.find((node: DepartmentTreeNode) =>
        node.children.some((child: DepartmentNode) => child.id === value),
      ) ??
      null
    );
  }, [tree, value]);

  const selectedChild = useMemo<DepartmentNode | null>(() => {
    if (!selectedParent || !value) return null;
    return (
      selectedParent.children.find((child: DepartmentNode) => child.id === value) ??
      null
    );
  }, [selectedParent, value]);

  const enabledChildren = useMemo<DepartmentNode[]>(
    () =>
      (selectedParent?.children ?? []).filter(
        (child: DepartmentNode) => child.enabled,
      ),
    [selectedParent],
  );

  /** 存量旧部门 id 在部门树里找不到（已删除/停用），提示重新选择，但不强行清空已存值 */
  const unmatched: boolean = Boolean(value) && !selectedParent;

  if (departmentsQuery.isLoading) {
    return (
      <div className={cn('flex gap-2', className)}>
        <Skeleton className="h-9 flex-1 rounded-sm" />
        <Skeleton className="h-9 flex-1 rounded-sm" />
      </div>
    );
  }

  if (departmentsQuery.isError) {
    return (
      <p className={cn('text-[12px] text-destructive', className)}>
        部门列表加载失败，请刷新页面后重试
      </p>
    );
  }

  if (tree.length === 0) {
    return (
      <p className={cn('text-[12px] text-muted-foreground', className)}>
        部门树尚未配置，请联系管理员在后台添加部门
      </p>
    );
  }

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex flex-wrap gap-2">
        <Select
          value={selectedParent?.id}
          disabled={disabled}
          onValueChange={(nextId: string) => {
            const node: DepartmentTreeNode | undefined = tree.find(
              (item: DepartmentTreeNode) => item.id === nextId,
            );
            if (node) onChange(node.id);
          }}
        >
          <SelectTrigger className="min-w-[150px] flex-1" aria-label="选择部门大类">
            <SelectValue placeholder="请选择部门大类" />
          </SelectTrigger>
          <SelectContent>
            {tree.map((node: DepartmentTreeNode) => (
              <SelectItem key={node.id} value={node.id}>
                {node.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={selectedChild?.id ?? NONE_VALUE}
          disabled={disabled || !selectedParent || enabledChildren.length === 0}
          onValueChange={(nextId: string) => {
            if (!selectedParent) return;
            if (nextId === NONE_VALUE) {
              onChange(selectedParent.id);
              return;
            }
            const child: DepartmentNode | undefined = enabledChildren.find(
              (item: DepartmentNode) => item.id === nextId,
            );
            if (child) onChange(child.id);
          }}
        >
          <SelectTrigger className="min-w-[150px] flex-1" aria-label="选择部门小类">
            <SelectValue
              placeholder={
                selectedParent
                  ? requireLeaf
                    ? '请选择具体小类'
                    : '（不选小类）'
                  : '请先选择大类'
              }
            />
          </SelectTrigger>
          <SelectContent>
            {!requireLeaf ? (
              <SelectItem value={NONE_VALUE}>（不选小类）</SelectItem>
            ) : null}
            {enabledChildren.map((child: DepartmentNode) => (
              <SelectItem key={child.id} value={child.id}>
                {child.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {unmatched ? (
        <p className="text-[12px] text-destructive">
          当前所选部门已不在部门树中，请重新选择部门
        </p>
      ) : (
        <p className="text-[12px] text-muted-foreground">
          {requireLeaf
            ? '选大类后需选到具体小类；该大类下无小类时选大类即可'
            : '可只选大类；小类用于更精确地匹配所属部门负责人'}
        </p>
      )}
    </div>
  );
};

export default DepartmentCascader;
