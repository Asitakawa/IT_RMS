import type {
  DemandListQuery,
  DemandPriority,
  DemandStatus,
  DemandStatusGroup,
} from '@shared/api.interface';
import {
  DEMAND_STATUS_GROUPS,
  isDemandPriority,
  isDemandStatus,
} from '@shared/api.interface';

export const DEFAULT_PAGE_SIZE = 20;

/** 台账视角：mine=用户区「我的需求」，all=后台区全量台账 */
export type DemandPerspective = 'mine' | 'all';

const isDemandStatusGroup = (v: string): v is DemandStatusGroup =>
  (DEMAND_STATUS_GROUPS as readonly string[]).includes(v);

/** 台账筛选状态（URL searchParams 为唯一数据源，刷新不丢筛选） */
export interface DemandFilterState {
  keyword: string;
  /** 状态归组筛选（台账主入口；默认「全部」不含不予执行） */
  statusGroup: DemandStatusGroup | 'all';
  /** 单状态精筛（与 statusGroup 互斥） */
  status: DemandStatus | 'all';
  priority: DemandPriority | 'all';
  categoryId: string;
  /** 部门 id 筛选（URL 重复键多值：选大类=大类 id+其下启用小类 id，选小类=单个小类 id） */
  departmentIds: string[];
  mine: boolean;
  submitterId: string;
  assigneeId: string;
  rangeStart: string;
  rangeEnd: string;
  /** 显示已归档：默认关（不传 archived 参数，服务端只返回未归档） */
  archived: boolean;
  page: number;
  pageSize: number;
}

export type DemandFilterPatch = Partial<DemandFilterState>;

const PARAM_KEYS: Record<keyof DemandFilterState, string> = {
  keyword: 'q',
  statusGroup: 'statusGroup',
  status: 'status',
  priority: 'priority',
  categoryId: 'category',
  departmentIds: 'departmentIds',
  mine: 'mine',
  submitterId: 'submitter',
  assigneeId: 'assignee',
  rangeStart: 'from',
  rangeEnd: 'to',
  archived: 'archived',
  page: 'page',
  pageSize: 'pageSize',
};

const isBlankValue = (value: DemandFilterState[keyof DemandFilterState]): boolean =>
  value === undefined ||
  value === '' ||
  value === false ||
  value === 'all' ||
  (Array.isArray(value) && value.length === 0);

/** 把筛选补丁写回 URL 参数；未显式改页码时回到第一页 */
export function applyFilterPatch(
  current: URLSearchParams,
  patch: DemandFilterPatch,
): URLSearchParams {
  const next = new URLSearchParams(current);
  (Object.keys(patch) as (keyof DemandFilterState)[]).forEach(
    (key: keyof DemandFilterState) => {
      const urlKey = PARAM_KEYS[key];
      const value = patch[key];
      if (value === undefined || isBlankValue(value)) {
        next.delete(urlKey);
        return;
      }
      if (Array.isArray(value)) {
        next.delete(urlKey);
        value.forEach((item: string) => next.append(urlKey, item));
        return;
      }
      next.set(urlKey, String(value));
    },
  );
  // 状态归组与单状态互斥：写入其中一项时清空另一项
  const hasKey = (key: keyof DemandFilterState): boolean =>
    Object.prototype.hasOwnProperty.call(patch, key);
  if (hasKey('status') && patch.status !== undefined && patch.status !== 'all') {
    next.delete(PARAM_KEYS.statusGroup);
  }
  if (
    hasKey('statusGroup') &&
    patch.statusGroup !== undefined &&
    patch.statusGroup !== 'all'
  ) {
    next.delete(PARAM_KEYS.status);
  }
  if (!hasKey('page')) {
    next.delete(PARAM_KEYS.page);
  }
  return next;
}

export function parseFilterState(params: URLSearchParams): DemandFilterState {
  const rawStatus = params.get(PARAM_KEYS.status);
  const rawStatusGroup = params.get(PARAM_KEYS.statusGroup);
  const rawPriority = params.get(PARAM_KEYS.priority);
  const rawPage = Number(params.get(PARAM_KEYS.page) ?? '1');
  const rawPageSize = Number(params.get(PARAM_KEYS.pageSize) ?? String(DEFAULT_PAGE_SIZE));

  return {
    keyword: params.get(PARAM_KEYS.keyword) ?? '',
    statusGroup:
      rawStatusGroup && isDemandStatusGroup(rawStatusGroup) ? rawStatusGroup : 'all',
    status: rawStatus && isDemandStatus(rawStatus) ? rawStatus : 'all',
    priority: rawPriority && isDemandPriority(rawPriority) ? rawPriority : 'all',
    categoryId: params.get(PARAM_KEYS.categoryId) ?? '',
    departmentIds: params
      .getAll(PARAM_KEYS.departmentIds)
      .filter((id: string) => id.length > 0),
    mine: params.get(PARAM_KEYS.mine) === 'true',
    submitterId: params.get(PARAM_KEYS.submitterId) ?? '',
    assigneeId: params.get(PARAM_KEYS.assigneeId) ?? '',
    rangeStart: params.get(PARAM_KEYS.rangeStart) ?? '',
    rangeEnd: params.get(PARAM_KEYS.rangeEnd) ?? '',
    archived: params.get(PARAM_KEYS.archived) === 'true',
    page: Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1,
    pageSize:
      Number.isFinite(rawPageSize) && rawPageSize > 0
        ? Math.floor(rawPageSize)
        : DEFAULT_PAGE_SIZE,
  };
}

/** 转成后端查询：'all' 与空串在发请求前剔除；mine 视角仅看本人提出（related 保留归档显示豁免） */
export function toListQuery(
  state: DemandFilterState,
  perspective: DemandPerspective,
): DemandListQuery {
  const query: DemandListQuery = {
    page: state.page,
    pageSize: state.pageSize,
  };
  if (perspective === 'mine') {
    query.mine = true;
    query.related = true;
  }
  const keyword = state.keyword.trim();
  if (keyword) query.keyword = keyword;
  if (state.statusGroup !== 'all') query.statusGroup = state.statusGroup;
  else if (state.status !== 'all') query.status = state.status;
  if (state.priority !== 'all') query.priority = state.priority;
  if (state.categoryId) query.categoryId = state.categoryId;
  if (perspective === 'all' && state.departmentIds.length > 0) {
    query.departmentIds = state.departmentIds;
  }
  if (state.mine) query.mine = true;
  if (perspective === 'all' && state.submitterId) query.submitterId = state.submitterId;
  if (perspective === 'all' && state.assigneeId) query.assigneeId = state.assigneeId;
  if (state.rangeStart) query.rangeStart = state.rangeStart;
  if (state.rangeEnd) query.rangeEnd = state.rangeEnd;
  if (state.archived) query.archived = true;
  return query;
}

export function hasActiveFilters(state: DemandFilterState): boolean {
  return Boolean(
    state.keyword.trim() ||
      state.statusGroup !== 'all' ||
      state.status !== 'all' ||
      state.priority !== 'all' ||
      state.categoryId ||
      state.departmentIds.length > 0 ||
      state.mine ||
      state.submitterId ||
      state.assigneeId ||
      state.rangeStart ||
      state.rangeEnd ||
      state.archived,
  );
}
