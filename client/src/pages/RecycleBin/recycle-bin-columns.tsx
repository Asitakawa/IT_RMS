import type { MouseEvent as ReactMouseEvent } from 'react';
import dayjs from 'dayjs';
import type { TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';
import { Button } from '@/components/ui/button';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { PriorityTag, StatusTag } from '@client/src/components/demand-tags';
import type { RecycleBinItem } from '@shared/api.interface';

const formatDateTime = (value: string | null): string =>
  value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—';

interface RecycleBinColumnHandlers {
  isMobile: boolean;
  onRequestRestore: (record: RecycleBinItem) => void;
  onRequestPurge: (record: RecycleBinItem) => void;
  /** 恢复/彻底删除进行中，操作按钮统一禁用 */
  pending: boolean;
}

export function buildRecycleBinColumns(
  handlers: RecycleBinColumnHandlers,
): TableColumnsType<RecycleBinItem> {
  const columns: TableColumnsType<RecycleBinItem> = [
    {
      title: '需求编号',
      dataIndex: 'demandNo',
      key: 'demandNo',
      width: 150,
      fixed: handlers.isMobile ? undefined : 'left',
      render: (demandNo: string) => (
        <span className="tnum text-[13px] font-medium">{demandNo}</span>
      ),
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title',
      width: 240,
      render: (title: string, record: RecycleBinItem) => (
        <div className="max-w-[228px]">
          <span
            className={handlers.isMobile
              ? 'line-clamp-2 whitespace-normal text-sm font-medium [overflow-wrap:anywhere]'
              : 'block truncate text-sm font-medium'}
            title={title}
          >
            {title}
          </span>
          {handlers.isMobile && (
            <span className="tnum text-xs text-muted-foreground">{record.demandNo}</span>
          )}
        </div>
      ),
    },
    {
      title: '分类',
      dataIndex: 'categoryName',
      key: 'categoryName',
      width: 120,
      render: (categoryName: string | null) => (
        <span className="text-[13px] text-muted-foreground">{categoryName ?? '—'}</span>
      ),
    },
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
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (_: unknown, record: RecycleBinItem) => <StatusTag status={record.status} />,
    },
    {
      title: '优先级',
      dataIndex: 'priority',
      key: 'priority',
      width: 84,
      render: (_: unknown, record: RecycleBinItem) => (
        <PriorityTag priority={record.priority} />
      ),
    },
    {
      title: '删除人',
      dataIndex: 'deletedById',
      key: 'deletedById',
      width: 136,
      render: (deletedById: string) => (
        <UserDisplay value={[deletedById]} size="small" />
      ),
    },
    {
      title: '删除时间',
      dataIndex: 'deletedAt',
      key: 'deletedAt',
      width: 150,
      render: (deletedAt: string) => (
        <span className="tnum text-[13px]">{formatDateTime(deletedAt)}</span>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 168,
      fixed: handlers.isMobile ? undefined : 'right',
      render: (_: unknown, record: RecycleBinItem) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[13px] text-violet hover:bg-primary/10 hover:text-violet"
            aria-label={`恢复需求 ${record.demandNo}`}
            disabled={handlers.pending}
            onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              handlers.onRequestRestore(record);
            }}
          >
            恢复
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[13px] text-destructive hover:bg-destructive/10 hover:text-destructive"
            aria-label={`彻底删除需求 ${record.demandNo}`}
            disabled={handlers.pending}
            onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              handlers.onRequestPurge(record);
            }}
          >
            彻底删除
          </Button>
        </div>
      ),
    },
  ];
  if (!handlers.isMobile) return columns;
  return [
    ...columns.filter((col) => col.key === 'title'),
    ...columns.filter((col) => col.key === 'actions'),
    ...columns.filter((col) => !['demandNo', 'title', 'actions'].includes(String(col.key))),
  ];
}
