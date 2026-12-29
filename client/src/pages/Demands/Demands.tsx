import { useCallback, useEffect, useMemo, useState } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import type { Key, MouseEvent as ReactMouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { Archive, ClipboardList, Loader2, Plus, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { Table } from '@lark-apaas/client-toolkit/antd-table';
import type { TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';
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
import { Card, CardContent } from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { PriorityTag, StatusTag } from '@client/src/components/demand-tags';
import {
  useArchiveDemand,
  useBatchDeleteDemands,
  useDeleteDemand,
  useUnarchiveDemand,
} from '@client/src/hooks/use-demands';
import { listDemands } from '@client/src/api/demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  BatchDeleteResponse,
  DemandListQuery,
  DemandStatus,
  DemandSummary,
} from '@shared/api.interface';
import { DEMAND_STATUS_LABELS } from '@shared/api.interface';
import DemandFilters from './demands-filters';
import { BatchCcDialog } from './BatchCcDialog';
import DeleteConfirm from './delete-confirm';
import EditDemandDialog from './EditDemandDialog';
import { applyFilterPatch, hasActiveFilters, parseFilterState, toListQuery } from './demands-search-params';
import type {
  DemandFilterPatch,
  DemandFilterState,
  DemandPerspective,
} from './demands-search-params';

const KEYWORD_DEBOUNCE_MS = 400;
/** 窄视口（< 1440px）隐藏的低优先列（当前审批节点仅台账宽屏展示） */
const COMPACT_QUERY = '(max-width: 1439px)';
const COMPACT_HIDDEN_COLUMN_KEYS: string[] = [
  'priority',
  'evaluationAssigneeIds',
  'department',
  'expectedDate',
  'currentApprovalNodeName',
];

interface DeleteTarget {
  ids: string[];
  title: string;
  description: string;
}

/** 各状态每页至多 100 条，归档池沿用普通列表的每页条数。 */
const POOL_PAGE_SIZE = 100;

/** 池 preset 同名映射 mineStage（阶段池=该阶段需要我操作的需求） */
type DemandPoolPreset =
  | 'approving'
  | 'evaluating'
  | 'executing'
  | 'acceptance'
  | 'finished'
  | 'archived';

interface DemandPoolConfig {
  title: string;
  statuses: DemandStatus[];
  /** 池视角锁定归档开关：true=归档池（只看已归档），false/缺省=排除已归档 */
  archived?: boolean;
  /** 池内状态标签文案（缺省时用 statuses 拼） */
  lockedLabel?: string;
}

/** 需求池的状态范围（后端契约：审批池含待指派与审批中；执行池仅执行中） */
const DEMAND_POOL_CONFIG: Record<DemandPoolPreset, DemandPoolConfig> = {
  approving: {
    title: '审批池',
    statuses: ['pending_assignment', 'new'],
  },
  evaluating: {
    title: '评估池',
    statuses: ['evaluating'],
  },
  executing: {
    title: '执行池',
    statuses: ['in_progress'],
  },
  acceptance: {
    title: '验收池',
    statuses: ['pending_acceptance'],
  },
  finished: {
    title: '完成池',
    statuses: ['closed'],
  },
  archived: {
    title: '归档池',
    statuses: [],
    archived: true,
    lockedLabel: '全部状态（已归档）',
  },
};

const formatDate = (value: string | null): string =>
  value ? dayjs(value).format('YYYY-MM-DD') : '—';

export interface DemandsProps {
  /** 用户区「我的需求」传 mine（服务端按 related 过滤），管理区「需求台账」传 all（全量） */
  perspective?: DemandPerspective;
  /** 管理区需求池预设视角：锁定状态筛选并切换标题 */
  preset?: DemandPoolPreset;
}

/** 池 preset → mineStage（阶段池「只看我的」语义） */
const POOL_MINE_STAGE: Partial<Record<DemandPoolPreset, 'approving' | 'evaluating' | 'executing'>> = {
  approving: 'approving',
  evaluating: 'evaluating',
  executing: 'executing',
};

const Demands: React.FC<DemandsProps> = ({ perspective = 'mine', preset }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo<DemandFilterState>(
    () => parseFilterState(searchParams),
    [searchParams],
  );
  const pool: DemandPoolConfig | null = preset ? DEMAND_POOL_CONFIG[preset] : null;
  /** 归档池 statuses 为空数组（不限状态），归一为 null 走单路查询，避免空 map 产生零请求 */
  const poolStatuses: DemandStatus[] | null =
    pool && pool.statuses.length > 0 ? pool.statuses : null;

  /** 池视角下状态与归档由 preset 锁定，不透传 URL 里的状态/归档参数 */
  const baseQuery = useMemo<DemandListQuery>(() => {
    const next: DemandListQuery = toListQuery(filters, perspective);
    if (!pool) return next;
    delete next.status;
    delete next.statusGroup;
    const mineStage = preset ? POOL_MINE_STAGE[preset] : undefined;
    if (mineStage && next.mine) {
      delete next.mine;
      next.mineStage = mineStage;
    }
    delete next.archived;
    if (pool.archived === true) next.archived = true;
    return next;
  }, [filters, perspective, pool, preset]);

  const initialQueries = useMemo<DemandListQuery[]>(() => {
    if (!pool) return [baseQuery];
    if (!poolStatuses) return [{ ...baseQuery, page: 1 }];
    return poolStatuses.map((status: DemandStatus) => ({
      ...baseQuery,
      page: 1,
      pageSize: POOL_PAGE_SIZE,
      status,
    }));
  }, [baseQuery, pool, poolStatuses]);

  // 按当前筛选隔离已展开页，切换池或筛选时首帧就只查询首页。
  const [expanded, setExpanded] = useState<{
    initial: DemandListQuery[];
    pages: DemandListQuery[];
  } | null>(null);
  const queryList = expanded?.initial === initialQueries ? expanded.pages : initialQueries;

  const results = useQueries({
    queries: queryList.map((query: DemandListQuery) => ({
      queryKey: ['demands', query],
      queryFn: () => listDemands(query),
    })),
  });

  const failed = results.filter((result) => result.isError);
  const isLoading: boolean = results.some((result) => result.isLoading);
  const isFetching: boolean = results.some((result) => result.isFetching);
  const viewerIsAdmin: boolean = results.some(
    (result) => result.data?.viewerIsAdmin === true,
  );

  /** 池视角下多路状态查询合并去重，按提交时间倒序 */
  const items: DemandSummary[] = useMemo(() => {
    if (!pool) return results[0]?.data?.items ?? [];
    const merged = new Map<string, DemandSummary>();
    results.forEach((result) => {
      (result.data?.items ?? []).forEach((item: DemandSummary) => {
        merged.set(item.id, item);
      });
    });
    return [...merged.values()].sort((first: DemandSummary, second: DemandSummary) =>
      first.createdAt < second.createdAt ? 1 : first.createdAt > second.createdAt ? -1 : 0,
    );
  }, [results, pool]);

  // 每页都携带本状态的总数，只取该状态最后一页。审批池两种状态可各自到达末页。
  const lastPage = new Map<DemandStatus | undefined, number>();
  queryList.forEach((query, index) => lastPage.set(query.status, index));
  let total = 0;
  const nextPages: DemandListQuery[] = [];
  for (const index of lastPage.values()) {
    const page = results[index]?.data;
    if (!page) continue;
    total += page.total;
    if (pool && page.page * page.pageSize < page.total) {
      nextPages.push({ ...queryList[index], page: page.page + 1 });
    }
  }

  const [keywordInput, setKeywordInput] = useState<string>(filters.keyword);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [ccTargets, setCcTargets] = useState<DemandSummary[]>([]);
  const canBatchCc = Boolean(pool && perspective === 'all' && viewerIsAdmin);
  const selectedDemands = items.filter(item => selectedRowKeys.includes(item.id));
  const selectedDeletableIds = selectedDemands.filter(item => item.canDelete).map(item => item.id);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<DemandSummary | null>(null);
  const isMobile = useIsMobile();
  const [isCompact, setIsCompact] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia(COMPACT_QUERY).matches,
  );

  const deleteOne = useDeleteDemand();
  const batchDelete = useBatchDeleteDemands();
  const archiveOne = useArchiveDemand();
  const unarchiveOne = useUnarchiveDemand();

  const commitParams = useCallback(
    (patch: DemandFilterPatch) => {
      setSearchParams(applyFilterPatch(searchParams, patch), { replace: true });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    setKeywordInput(filters.keyword);
  }, [filters.keyword]);

  useEffect(() => {
    setSelectedRowKeys([]);
    setCcTargets([]);
    setExpanded(null);
  }, [preset, perspective, searchParams]);

  useEffect(() => {
    if (keywordInput === filters.keyword) return undefined;
    const timer = window.setTimeout(() => {
      setSearchParams(applyFilterPatch(searchParams, { keyword: keywordInput }), {
        replace: true,
      });
    }, KEYWORD_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [keywordInput, filters.keyword, searchParams, setSearchParams]);

  // 窄视口隐藏低优先列，宽视口恢复完整列
  useEffect(() => {
    const mql: MediaQueryList = window.matchMedia(COMPACT_QUERY);
    const handleChange = (event: MediaQueryListEvent): void => {
      setIsCompact(event.matches);
    };
    setIsCompact(mql.matches);
    mql.addEventListener('change', handleChange);
    return () => {
      mql.removeEventListener('change', handleChange);
    };
  }, []);

  const handleFilterChange = useCallback(
    (patch: DemandFilterPatch) => {
      commitParams(patch);
    },
    [commitParams],
  );

  const handleKeywordCommit = useCallback(() => {
    commitParams({ keyword: keywordInput });
  }, [commitParams, keywordInput]);

  const handleReset = useCallback(() => {
    setKeywordInput('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const handlePageChange = useCallback(
    (page: number, pageSize: number) => {
      commitParams({ page, pageSize });
    },
    [commitParams],
  );

  const handleRequestDelete = useCallback((record: DemandSummary): void => {
    setDeleteTarget({
      ids: [record.id],
      title: '删除这条需求？',
      description: `即将删除 ${record.demandNo}「${record.title}」。`,
    });
  }, []);

  const handleBatchDeleteClick = useCallback((): void => {
    if (selectedDeletableIds.length === 0) return;
    setDeleteTarget({
      ids: selectedDeletableIds,
      title: `删除选中的 ${selectedDeletableIds.length} 条需求？`,
      description: `已选中 ${selectedDeletableIds.length} 条可删除的需求，确认后将一并删除。`,
    });
  }, [selectedDeletableIds]);

  const handleConfirmDelete = useCallback((): void => {
    if (!deleteTarget) return;
    const ids: string[] = deleteTarget.ids;

    if (ids.length === 1) {
      deleteOne.mutate(ids[0], {
        onSuccess: () => {
          toast.success('需求已删除');
          setDeleteTarget(null);
          setSelectedRowKeys((keys: string[]) =>
            keys.filter((key: string) => key !== ids[0]),
          );
        },
        onError: (error: unknown) => {
          logger.error('删除需求失败', error);
          toast.error(extractApiErrorMessage(error, '删除失败，请稍后重试'));
        },
      });
      return;
    }

    batchDelete.mutate(
      { ids },
      {
        onSuccess: (result: BatchDeleteResponse) => {
          if (result.skippedCount > 0) {
            toast.success(
              `已删除 ${result.deletedCount} 条，${result.skippedCount} 条无权限被跳过`,
            );
          } else {
            toast.success(`已删除 ${result.deletedCount} 条需求`);
          }
          setDeleteTarget(null);
          setSelectedRowKeys([]);
        },
        onError: (error: unknown) => {
          logger.error('批量删除需求失败', error);
          toast.error(extractApiErrorMessage(error, '批量删除失败，请稍后重试'));
        },
      },
    );
  }, [deleteTarget, deleteOne, batchDelete]);

  const handleConfirmArchive = useCallback((): void => {
    if (!archiveTarget) return;
    archiveOne.mutate(archiveTarget.id, {
      onSuccess: () => {
        toast.success('已归档');
        setArchiveTarget(null);
      },
      onError: (error: unknown) => {
        logger.error('归档需求失败', error);
        toast.error(extractApiErrorMessage(error, '归档失败，请稍后重试'));
      },
    });
  }, [archiveTarget, archiveOne]);

  const handleUnarchive = useCallback(
    (record: DemandSummary): void => {
      unarchiveOne.mutate(record.id, {
        onSuccess: () => {
          toast.success('已恢复');
        },
        onError: (error: unknown) => {
          logger.error('取消归档失败', error);
          toast.error(extractApiErrorMessage(error, '取消归档失败，请稍后重试'));
        },
      });
    },
    [unarchiveOne],
  );

  const columns = useMemo<TableColumnsType<DemandSummary>>(
    () => [
      {
        title: isMobile ? '需求 / 编号' : '编号',
        dataIndex: 'demandNo',
        key: 'demandNo',
        width: isMobile ? 236 : 150,
        fixed: isMobile ? undefined : 'left',
        render: (demandNo: string, record: DemandSummary) => (
          <Link
            to={perspective === 'all' ? `/manage/demands/${record.id}` : `/demands/${record.id}`}
            className="flex min-w-0 flex-col gap-0.5"
          >
            {isMobile && (
              <span className="line-clamp-2 whitespace-normal text-sm font-medium [overflow-wrap:anywhere]">
                {record.title}
              </span>
            )}
            <span className="tnum text-[13px] font-medium text-violet transition-colors hover:underline">
              {demandNo}
            </span>
            <span className="tnum text-[11px] text-muted-foreground">
              {formatDate(record.createdAt)}
            </span>
          </Link>
        ),
      },
      {
        title: '标题',
        dataIndex: 'title',
        key: 'title',
        width: 260,
        render: (title: string, record: DemandSummary) => (
          <Link
            to={perspective === 'all' ? `/manage/demands/${record.id}` : `/demands/${record.id}`}
            title={title}
            className="block max-w-[248px] truncate text-[14px] font-medium transition-colors hover:text-violet"
          >
            {title}
          </Link>
        ),
      },
      {
        title: '分类',
        dataIndex: 'categoryName',
        key: 'categoryName',
        width: 110,
        render: (categoryName: string | null) => (
          <span className="text-[14px] text-muted-foreground">
            {categoryName ?? '未分类'}
          </span>
        ),
      },
      {
        title: '优先级',
        dataIndex: 'priority',
        key: 'priority',
        width: 84,
        render: (_: unknown, record: DemandSummary) => (
          <PriorityTag priority={record.priority} />
        ),
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 168,
        render: (_: unknown, record: DemandSummary) => (
          <div className="flex items-center gap-1.5">
            <StatusTag status={record.status} />
            {record.archived && perspective === 'all' ? (
              <Badge
                variant="secondary"
                className="gap-1 whitespace-nowrap bg-muted text-[11px] font-normal text-muted-foreground"
              >
                <Archive className="size-3" aria-hidden="true" />
                已归档
              </Badge>
            ) : null}
          </div>
        ),
      },
      {
        title: '当前审批节点',
        dataIndex: 'currentApprovalNodeName',
        key: 'currentApprovalNodeName',
        width: 170,
        render: (nodeName: string | null, record: DemandSummary) =>
          nodeName ? (
            <span className="flex items-center gap-1.5">
              <span className="text-[13px]">{nodeName}</span>
              {record.currentNodeApproverId ? (
                <UserDisplay value={[record.currentNodeApproverId]} size="small" />
              ) : null}
            </span>
          ) : (
            <span className="text-[13px] text-muted-foreground">—</span>
          ),
      },
      // 以下评估人/部门/提交人三列仅台账（all）视角展示，我的需求均为本人需求无需重复
      ...(perspective === 'all'
        ? [
            {
              title: '评估人',
              dataIndex: 'evaluationAssigneeIds',
              key: 'evaluationAssigneeIds',
              width: 150,
              render: (assigneeIds: string[], record: DemandSummary) => {
                const showEvaluation: boolean =
                  (record.status === 'evaluating' || record.status === 'on_hold') &&
                  (assigneeIds?.length ?? 0) > 0;
                if (!showEvaluation) {
                  return (
                    <span className="text-[13px] text-muted-foreground">—</span>
                  );
                }
                return <UserDisplay value={assigneeIds} size="small" />;
              },
            },
          ]
        : []),
      ...(perspective === 'all'
        ? [
            {
              title: '部门',
              dataIndex: 'department',
              key: 'department',
              width: 128,
              ellipsis: true,
              render: (department: string) => (
                <span className="text-[13px]" title={department}>
                  {department}
                </span>
              ),
            },
            {
              title: '提交人',
              dataIndex: 'submitterId',
              key: 'submitterId',
              width: 136,
              render: (submitterId: string) => (
                <UserDisplay value={[submitterId]} size="small" />
              ),
            },
          ]
        : []),
      // 执行池/验收池展示执行人列，其余视角不重复（台账可经执行人筛选定位）
      ...(preset === 'executing' || preset === 'acceptance'
        ? [
            {
              title: '执行人',
              dataIndex: 'executionAssigneeIds',
              key: 'executionAssigneeIds',
              width: 150,
              render: (assigneeIds: string[]) =>
                (assigneeIds?.length ?? 0) > 0 ? (
                  <UserDisplay value={assigneeIds} size="small" />
                ) : (
                  <span className="text-[13px] text-muted-foreground">—</span>
                ),
            },
          ]
        : []),
      {
        title: '期望上线',
        dataIndex: 'expectedDate',
        key: 'expectedDate',
        width: 112,
        render: (expectedDate: string | null) => (
          <span className="tnum text-[14px]">{formatDate(expectedDate)}</span>
        ),
      },
      {
        title: '操作',
        key: 'actions',
        width: 168,
        fixed: isMobile ? undefined : 'right',
        render: (_: unknown, record: DemandSummary) => {
          const showArchive: boolean =
            record.canArchive && !record.archived && perspective === 'all';
          const showUnarchive: boolean =
            record.archived && viewerIsAdmin && perspective === 'all';
          if (
            !record.canEdit &&
            !record.canDelete &&
            !showArchive &&
            !showUnarchive
          ) {
            return <span className="text-[13px] text-muted-foreground">—</span>;
          }
          return (
            <div className="flex flex-wrap items-center gap-1">
              {showArchive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="归档需求"
                  title="归档需求"
                  onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                    event.stopPropagation();
                    setArchiveTarget(record);
                  }}
                >
                  归档
                </Button>
              ) : null}
              {showUnarchive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[13px] text-violet hover:bg-primary/10 hover:text-violet"
                  aria-label="取消归档"
                  title="取消归档"
                  disabled={unarchiveOne.isPending}
                  onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                    event.stopPropagation();
                    handleUnarchive(record);
                  }}
                >
                  取消归档
                </Button>
              ) : null}
              {record.canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[13px] text-violet hover:bg-primary/10 hover:text-violet"
                  aria-label="编辑需求"
                  title="编辑需求"
                  onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                    event.stopPropagation();
                    setEditingId(record.id);
                  }}
                >
                  编辑
                </Button>
              ) : null}
              {record.canDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[13px] font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label="删除需求"
                  title="删除需求"
                  onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                    event.stopPropagation();
                    handleRequestDelete(record);
                  }}
                >
                  删除
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [handleRequestDelete, handleUnarchive, viewerIsAdmin, perspective, preset, isMobile],
  );

  /** 池页面列少且关键（评估人/执行人等），窄视口不做隐藏，仅台账收敛低优先列 */
  const visibleColumns: TableColumnsType<DemandSummary> = useMemo(
    () => {
      const visible = isCompact && !pool
        ? columns.filter((column) => !COMPACT_HIDDEN_COLUMN_KEYS.includes(String(column.key)))
        : columns;
      if (!isMobile) return visible;
      // 窄屏把标题并入编号列，并将状态和操作放在其后，保留各池的人员列。
      return [
        ...visible.filter((col) => col.key === 'demandNo' || col.key === 'status'),
        ...visible.filter((col) => col.key === 'actions'),
        ...visible.filter((col) => !['demandNo', 'title', 'status', 'actions'].includes(String(col.key))),
      ];
    },
    [columns, isCompact, isMobile, pool],
  );

  return (
    <div className="mx-auto w-full max-w-[1300px] space-y-8 px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl font-bold tracking-tight md:text-6xl">
            {pool
              ? pool.title
              : perspective === 'all'
                ? '需求台账'
                : '我的需求'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canBatchCc && (
            <Button type="button" variant="outline" disabled={selectedDemands.length === 0}
              onClick={() => setCcTargets(selectedDemands)}>
              <Send className="size-4" aria-hidden="true" />
              批量抄送{selectedDemands.length > 0 ? `（${selectedDemands.length}）` : ''}
            </Button>
          )}
          {selectedDeletableIds.length > 0 ? (
            <Button
              type="button"
              variant="destructive"
              className="gap-1.5"
              onClick={handleBatchDeleteClick}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              批量删除 ({selectedDeletableIds.length})
            </Button>
          ) : null}
          {perspective !== 'all' ? (
            <Button asChild>
              <Link to="/demands/new">
                <Plus className="size-4" aria-hidden="true" />
                提交需求
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      <Card>
        <CardContent className="p-4">
          <DemandFilters
            filters={filters}
            perspective={perspective}
            lockedStatusLabel={
              pool
                ? pool.lockedLabel ??
                  pool.statuses
                    .map((status: DemandStatus) => DEMAND_STATUS_LABELS[status])
                    .join(' / ')
                : undefined
            }
            poolMineStage={preset ? POOL_MINE_STAGE[preset] ?? null : null}
            poolLockedArchived={pool ? true : false}
            viewerIsAdmin={viewerIsAdmin}
            showRecycleBin={perspective === 'all' && !preset}
            keywordInput={keywordInput}
            onKeywordInputChange={setKeywordInput}
            onKeywordCommit={handleKeywordCommit}
            onFilterChange={handleFilterChange}
            onReset={handleReset}
          />
        </CardContent>
      </Card>

      {pool ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-1.5">
            <span>池内状态</span>
            {pool.statuses.map((status: DemandStatus) => (
              <span
                key={status}
                className="rounded-sm bg-primary/10 px-1.5 py-0.5 text-[12px] font-medium text-violet"
              >
                {DEMAND_STATUS_LABELS[status]}
              </span>
            ))}
          </div>
          <span className="tnum" aria-live="polite">
            {failed.length || isLoading
              ? `已显示 ${items.length} 项`
              : nextPages.length
                ? `已显示 ${items.length} / ${total} 项`
                : `共 ${items.length} 项`}
          </span>
        </div>
      ) : null}

      {failed.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-card p-4 text-sm">
          <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
            <p className="font-medium text-destructive">
              {items.length ? '部分需求加载失败，当前列表可能不完整' : '需求加载失败'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {extractApiErrorMessage(failed[0].error, '请稍后重试')}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" disabled={isFetching}
            onClick={() => failed.forEach((result) => { void result.refetch(); })}>
            {isFetching ? '正在重试…' : '重试'}
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="min-w-0 overflow-hidden rounded-lg p-0">
          {isMobile && items.length > 0 && (
            <p className="border-b px-3 py-2 text-xs text-muted-foreground">
              左右滑动查看状态、操作和更多字段
            </p>
          )}
          <Table<DemandSummary>
            columns={visibleColumns}
            dataSource={items}
            rowKey="id"
            loading={isLoading || isFetching}
            rowSelection={{
              selectedRowKeys,
              onChange: (keys: Key[]) => {
                setSelectedRowKeys(keys.map((key: Key) => String(key)));
              },
              getCheckboxProps: (record: DemandSummary) => ({
                disabled: !canBatchCc && !record.canDelete,
              }),
            }}
            scroll={{
              x:
                isCompact && !pool
                  ? 1160
                  : preset === 'executing' || preset === 'acceptance'
                    ? 1790
                    : 1640,
              y: 520,
            }}
            pagination={
              pool
                ? false
                : {
                    current: filters.page,
                    pageSize: filters.pageSize,
                    total,
                    showLessItems: true,
                    responsive: true,
                    showSizeChanger: true,
                    showTotal: (count: number) => (
                      <span className="tnum">共 {count} 条</span>
                    ),
                    onChange: handlePageChange,
                  }
            }
            onRow={(record: DemandSummary) => ({
              onClick: (event: ReactMouseEvent<HTMLElement>) => {
                const target = event.target as HTMLElement;
                // 勾选行时保持停留，避免误跳详情
                if (target.closest('.ant-table-selection-column')) return;
                navigate(
                  perspective === 'all'
                    ? `/manage/demands/${record.id}`
                    : `/demands/${record.id}`,
                );
              },
              className: 'cursor-pointer',
            })}
            locale={{
              emptyText: failed.length > 0 ? (
                <p className="py-8 text-sm text-muted-foreground">加载未完成，请重试</p>
              ) : isLoading ? (
                <p className="py-8 text-sm text-muted-foreground">正在加载需求…</p>
              ) : (
                <Empty className="py-12">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ClipboardList className="size-6" aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>{pool ? `${pool.title}暂无需求` : '暂无需求'}</EmptyTitle>
                    <EmptyDescription>
                      {hasActiveFilters(filters)
                        ? '没有符合当前筛选条件的需求，调整筛选后再试'
                        : pool
                          ? '当前没有落在该池的需求'
                          : '暂无需求，提交第一笔需求'}
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    {perspective !== 'all' ? (
                      <Button asChild size="sm">
                        <Link to="/demands/new">提交需求</Link>
                      </Button>
                    ) : null}
                  </EmptyContent>
                </Empty>
              ),
            }}
          />
          {pool && !failed.length && nextPages.length > 0 && (
            <div className="flex justify-center border-t p-3">
              <Button type="button" variant="outline" size="sm" disabled={isFetching}
                onClick={() => setExpanded({ initial: initialQueries, pages: [...queryList, ...nextPages] })}>
                {isFetching ? '正在加载…' : '加载更多需求'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {canBatchCc && ccTargets.length > 0 && (
        <BatchCcDialog
          demands={ccTargets}
          onClose={() => setCcTargets([])}
          onComplete={() => {
            setCcTargets([]);
            setSelectedRowKeys([]);
          }}
        />
      )}

      <AlertDialog
        open={archiveTarget !== null}
        onOpenChange={(nextOpen: boolean) => {
          if (!nextOpen) setArchiveTarget(null);
        }}
      >
        <AlertDialogContent className="transition-all duration-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 font-semibold">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
                <Archive className="size-4 text-muted-foreground" aria-hidden="true" />
              </span>
              归档这条需求？
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className="block">
                {archiveTarget
                  ? `即将归档 ${archiveTarget.demandNo}「${archiveTarget.title}」。`
                  : ''}
              </span>
              <span className="mt-2 block text-[13px] text-muted-foreground">
                归档后该需求从默认列表隐藏，可在「显示已归档」中查看并取消归档。
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiveOne.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="gap-1.5"
              disabled={archiveOne.isPending}
              aria-label="确认归档需求"
              onClick={(event) => {
                // 保持弹窗打开，由调用方在成功后关闭
                event.preventDefault();
                if (archiveOne.isPending) return;
                handleConfirmArchive();
              }}
            >
              {archiveOne.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Archive className="size-4" aria-hidden="true" />
              )}
              {archiveOne.isPending ? '归档中…' : '确认归档'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editingId ? (
        <EditDemandDialog
          open
          demandId={editingId}
          onOpenChange={(nextOpen: boolean) => {
            if (!nextOpen) setEditingId(null);
          }}
        />
      ) : null}

      <DeleteConfirm
        open={deleteTarget !== null}
        onOpenChange={(nextOpen: boolean) => {
          if (!nextOpen) setDeleteTarget(null);
        }}
        title={deleteTarget?.title ?? '删除需求？'}
        description={deleteTarget?.description ?? ''}
        onConfirm={handleConfirmDelete}
        pending={deleteOne.isPending || batchDelete.isPending}
      />
    </div>
  );
};

export default Demands;
