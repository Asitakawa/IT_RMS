import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TreeSelect, type TreeSelectOption } from '@/components/ui/tree-select';
import { useEnabledCategories } from '@client/src/hooks/useCategories';
import { useAllDepartments } from '@client/src/hooks/use-admin-config';
import { buildCategoryTree, type CategoryTreeNode } from '@client/src/utils/category-tree';
import { UserSelect } from '@client/src/components/business-ui/user-select';
import type {
  DemandCategory,
  DemandStatusGroup,
  DepartmentNode,
  DepartmentTreeNode,
} from '@shared/api.interface';
import {
  DEMAND_PRIORITIES,
  DEMAND_PRIORITY_LABELS,
  DEMAND_STATUS_GROUPS,
  DEMAND_STATUS_GROUP_LABELS,
  isDemandPriority,
} from '@shared/api.interface';
import DateFilterButton from '@client/src/components/date-filter-button';
import type {
  DemandFilterPatch,
  DemandFilterState,
  DemandPerspective,
} from './demands-search-params';
import { hasActiveFilters } from './demands-search-params';

interface DemandFiltersProps {
  filters: DemandFilterState;
  /** mine=我的需求（仅看本人提出，不提供部门/提出人/执行人筛选与「只看我的」开关） */
  perspective: DemandPerspective;
  /** 需求池视角：状态范围由页面锁定，用只读标签代替状态选择器 */
  lockedStatusLabel?: string;
  /** 阶段池视角非空时，「只看我的」开关发 mineStage（该阶段需要我操作的需求）；台账维持提交人语义 */
  poolMineStage?: 'approving' | 'evaluating' | 'executing' | null;
  /** 池视角锁定归档开关，不渲染「显示已归档」 */
  poolLockedArchived?: boolean;
  /** 归档能力仅限 admin+super_admin，普通用户不显示已归档开关 */
  viewerIsAdmin?: boolean;
  /** 仅管理区台账视角渲染「回收站」入口按钮（用户区与各池页面不渲染） */
  showRecycleBin?: boolean;
  keywordInput: string;
  onKeywordInputChange: (value: string) => void;
  /** 回车立即查询（输入过程为 400ms 防抖） */
  onKeywordCommit: () => void;
  onFilterChange: (patch: DemandFilterPatch) => void;
  onReset: () => void;
}

/** 台账筛选栏：关键词 / 状态归组 / 优先级 / 分类 / 部门 / 提出人 / 执行人 / 提交时间区间 */
const DemandFilters: React.FC<DemandFiltersProps> = ({
  filters,
  perspective,
  lockedStatusLabel,
  poolMineStage,
  poolLockedArchived,
  viewerIsAdmin,
  showRecycleBin = false,
  keywordInput,
  onKeywordInputChange,
  onKeywordCommit,
  onFilterChange,
  onReset,
}) => {
  const navigate = useNavigate();
  const { data: categories } = useEnabledCategories();
  const { data: departments } = useAllDepartments();
  const categoryTree = useMemo(
    () => buildCategoryTree(categories ?? []),
    [categories],
  );
  /** 分类树：大类为顶层项（选中即命中其下全部小类），小类为 children（精确命中） */
  const categoryOptions = useMemo<TreeSelectOption[]>(
    () =>
      categoryTree.map((node: CategoryTreeNode) => ({
        value: node.category.id,
        label: node.category.name,
        children:
          node.children.length > 0
            ? node.children.map((child: DemandCategory) => ({
                value: child.id,
                label: child.name,
              }))
            : undefined,
      })),
    [categoryTree],
  );
  /** 部门树（仅启用项）：大类为顶层项，小类为其下启用子部门；值均为部门 id */
  const departmentOptions = useMemo<TreeSelectOption[]>(
    () =>
      (departments ?? [])
        .filter((node: DepartmentTreeNode) => node.enabled)
        .map((node: DepartmentTreeNode) => {
          const enabledChildren: DepartmentNode[] = (node.children ?? []).filter(
            (child: DepartmentNode) => child.enabled,
          );
          return {
            value: node.id,
            label: node.name,
            children:
              enabledChildren.length > 0
                ? enabledChildren.map((child: DepartmentNode) => ({
                    value: child.id,
                    label: child.name,
                  }))
                : undefined,
          };
        }),
    [departments],
  );
  /** 选中大类 → 大类 id + 其下启用小类 id；选中/选中小类 → 仅自身 */
  const resolveDepartmentIds = useCallback(
    (id: string): string[] => {
      const root = departmentOptions.find(
        (option: TreeSelectOption) => option.value === id,
      );
      if (!root) return [id];
      return [
        root.value,
        ...(root.children ?? []).map((child: TreeSelectOption) => child.value),
      ];
    },
    [departmentOptions],
  );
  const active = hasActiveFilters(filters);

  return (
    <div className="grid min-w-0 grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
      <Input
        aria-label="按编号或标题搜索"
        placeholder="编号/标题搜索"
        value={keywordInput}
        className="col-span-2 h-9 w-full sm:w-52"
        onChange={(event) => onKeywordInputChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onKeywordCommit();
          }
        }}
      />

      {lockedStatusLabel ? (
        <span
          className="flex min-h-9 min-w-0 flex-wrap items-center gap-1.5 rounded-sm border border-border bg-primary/10 px-2.5 text-[13px] font-medium text-violet"
          aria-label={`状态筛选已锁定为 ${lockedStatusLabel}`}
        >
          状态：{lockedStatusLabel}
        </span>
      ) : (
        <Select
          value={filters.statusGroup}
          onValueChange={(value: string) =>
            onFilterChange({
              statusGroup: (DEMAND_STATUS_GROUPS as readonly string[]).includes(value)
                ? (value as DemandStatusGroup)
                : 'all',
            })
          }
        >
          <SelectTrigger className="h-9 w-full min-w-0 sm:w-auto sm:min-w-[124px]" aria-label="按状态归组筛选">
            <SelectValue placeholder="全部状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            {DEMAND_STATUS_GROUPS.map((group: DemandStatusGroup) => (
              <SelectItem key={group} value={group}>
                {DEMAND_STATUS_GROUP_LABELS[group]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <Select
        value={filters.priority}
        onValueChange={(value: string) =>
          onFilterChange({ priority: isDemandPriority(value) ? value : 'all' })
        }
      >
        <SelectTrigger className="h-9 w-full min-w-0 sm:w-auto sm:min-w-[124px]" aria-label="按优先级筛选">
          <SelectValue placeholder="全部优先级" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">全部优先级</SelectItem>
          {DEMAND_PRIORITIES.map((priority) => (
            <SelectItem key={priority} value={priority}>
              {DEMAND_PRIORITY_LABELS[priority]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="min-w-0 sm:w-[150px]">
        <TreeSelect
          options={categoryOptions}
          value={filters.categoryId || null}
          onChange={(value: string | null) =>
            onFilterChange({ categoryId: value ?? '' })
          }
          placeholder="全部分类"
          allLabel="全部分类"
          ariaLabel="按分类筛选"
          triggerClassName="h-9 px-3"
        />
      </div>

      {perspective === 'all' ? (
        <div className="min-w-0 sm:w-[150px]">
          <TreeSelect
            options={departmentOptions}
            value={filters.departmentIds[0] ?? null}
            onChange={(value: string | null) =>
              onFilterChange({
                departmentIds: value === null ? [] : resolveDepartmentIds(value),
              })
            }
            placeholder="全部部门"
            allLabel="全部部门"
            ariaLabel="按部门筛选"
            triggerClassName="h-9 px-3"
          />
        </div>
      ) : null}

      {showRecycleBin ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5"
          aria-label="打开回收站"
          onClick={() => navigate('/manage/demands/recycle-bin')}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          回收站
        </Button>
      ) : null}

      {perspective === 'all' ? (
        <div className="col-span-2 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:flex sm:flex-wrap">
          <span className="text-[13px] text-muted-foreground">提出人</span>
          <div className="min-w-0 sm:w-[170px]">
            <UserSelect
              value={filters.submitterId || null}
              onChange={(value: string | null) =>
                onFilterChange({ submitterId: value ?? '' })
              }
              placeholder="全部提出人"
            />
          </div>
          <span className="text-[13px] text-muted-foreground">执行人</span>
          <div className="min-w-0 sm:w-[170px]">
            <UserSelect
              value={filters.assigneeId || null}
              onChange={(value: string | null) =>
                onFilterChange({ assigneeId: value ?? '' })
              }
              placeholder="全部执行人"
            />
          </div>
        </div>
      ) : null}

      {perspective === 'all' && poolMineStage !== null ? (
        <div className="flex items-center gap-1.5 pl-1">
          <Checkbox
            id="demand-filter-mine"
            checked={filters.mine}
            onCheckedChange={(checked) => onFilterChange({ mine: checked === true })}
          />
          <Label
            htmlFor="demand-filter-mine"
            className="cursor-pointer text-[13px] font-normal text-muted-foreground"
          >
            只看我的
          </Label>
        </div>
      ) : null}

      {perspective === 'all' && !poolLockedArchived && viewerIsAdmin ? (
        <div className="flex items-center gap-1.5 pl-1">
          <Switch
            id="demand-filter-archived"
            checked={filters.archived}
            onCheckedChange={(checked: boolean) =>
              onFilterChange({ archived: checked })
            }
          />
          <Label
            htmlFor="demand-filter-archived"
            className="flex cursor-pointer items-center gap-1 text-[13px] font-normal text-muted-foreground"
          >
            <Archive className="size-3.5" aria-hidden="true" />
            显示已归档
          </Label>
        </div>
      ) : null}

      <div className="col-span-2 grid min-w-0 grid-cols-[1fr_auto_1fr] items-center gap-1 sm:flex sm:flex-wrap sm:gap-2">
        <span className="col-span-3 text-[13px] text-muted-foreground">提交时间</span>
        <DateFilterButton
          className="min-w-0 max-sm:px-1 max-sm:gap-1 max-sm:justify-center max-sm:[&_svg]:hidden"
          label="提交时间起"
          placeholder="起始日期"
          value={filters.rangeStart}
          onChange={(value: string) => onFilterChange({ rangeStart: value })}
        />
        <span className="text-[13px] text-muted-foreground">至</span>
        <DateFilterButton
          className="min-w-0 max-sm:px-1 max-sm:gap-1 max-sm:justify-center max-sm:[&_svg]:hidden"
          label="提交时间止"
          placeholder="结束日期"
          value={filters.rangeEnd}
          onChange={(value: string) => onFilterChange({ rangeEnd: value })}
        />
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-9 gap-1.5 text-muted-foreground"
        disabled={!active}
        onClick={onReset}
      >
        <RotateCcw className="size-3.5" aria-hidden="true" />
        重置
      </Button>
    </div>
  );
};

export default DemandFilters;
