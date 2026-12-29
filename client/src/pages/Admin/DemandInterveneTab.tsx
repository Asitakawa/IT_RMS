import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ShieldAlert } from 'lucide-react';
import { Table } from '@lark-apaas/client-toolkit/antd-table';
import type { TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { StatusTag } from '@client/src/components/demand-tags';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { useDemandList } from '@client/src/hooks/use-demands';
import {
  DEMAND_STATUSES,
  DEMAND_STATUS_LABELS,
  isDemandStatus,
} from '@shared/api.interface';
import type {
  DemandListQuery,
  DemandStatus,
  DemandSummary,
} from '@shared/api.interface';
import { SkipDialog, StatusDialog, TerminateDialog, TransferDialog } from './InterveneDialogs';

const PAGE_SIZE = 20;

type StatusFilter = DemandStatus | 'all';

type ActiveAction = 'transfer' | 'skip' | 'change_status' | null;

const isStatusFilter = (value: string): value is StatusFilter =>
  value === 'all' || isDemandStatus(value);

const DemandInterveneTab = () => {
  const [keywordInput, setKeywordInput] = useState('');
  const [statusInput, setStatusInput] = useState<StatusFilter>('all');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [appliedStatus, setAppliedStatus] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);

  const [action, setAction] = useState<ActiveAction>(null);
  const [targetDemand, setTargetDemand] = useState<DemandSummary | null>(null);
  const [terminateTarget, setTerminateTarget] = useState<DemandSummary | null>(null);

  const query = useMemo<DemandListQuery>(
    () => ({
      page,
      pageSize: PAGE_SIZE,
      keyword: appliedKeyword ? appliedKeyword : undefined,
      status: appliedStatus === 'all' ? undefined : appliedStatus,
    }),
    [page, appliedKeyword, appliedStatus],
  );

  const { data, isLoading } = useDemandList(query);
  const items = data?.items ?? [];

  const handleSearch = () => {
    setAppliedKeyword(keywordInput.trim());
    setAppliedStatus(statusInput);
    setPage(1);
  };

  const openAction = (demand: DemandSummary, next: ActiveAction) => {
    setTargetDemand(demand);
    setAction(next);
  };

  const closeAction = (open: boolean) => {
    if (!open) {
      setAction(null);
      setTargetDemand(null);
    }
  };

  const columns: TableColumnsType<DemandSummary> = [
    {
      title: '编号',
      dataIndex: 'demandNo',
      width: 150,
      render: (value: string) => <span className="tnum text-[12px]">{value}</span>,
    },
    {
      title: '标题',
      dataIndex: 'title',
      width: 260,
      ellipsis: true,
      render: (value: string, record: DemandSummary) => (
        <Link
          to={`/manage/demands/${record.id}`}
          className="underline-offset-2 hover:text-violet hover:underline"
        >
          {value}
        </Link>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (_value: unknown, record: DemandSummary) => (
        <StatusTag status={record.status} />
      ),
    },
    {
      title: '当前审批节点',
      dataIndex: 'currentApprovalNodeName',
      width: 150,
      render: (value: string | null) =>
        value ?? <span className="text-muted-foreground">—</span>,
    },
    {
      title: '提交人',
      dataIndex: 'submitterId',
      width: 140,
      render: (value: string) => <UserDisplay value={[value]} size="small" />,
    },
    {
      title: '操作',
      key: 'action',
      width: 260,
      fixed: 'right',
      render: (_value: unknown, record: DemandSummary) => (
        <div className="flex flex-wrap gap-1">
          {record.status === 'new' ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => openAction(record, 'transfer')}
              >
                改审批人
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => openAction(record, 'skip')}
              >
                跳过节点
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => setTerminateTarget(record)}
              >
                终止
              </Button>
            </>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openAction(record, 'change_status')}
          >
            改状态
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-[1_1_13rem] space-y-1.5">
            <Label htmlFor="intervene-keyword">关键词</Label>
            <Input
              id="intervene-keyword"
              placeholder="需求编号或标题"
              value={keywordInput}
              onChange={(event) => setKeywordInput(event.target.value)}
            />
          </div>
          <div className="min-w-0 flex-[1_1_9rem] space-y-1.5 sm:max-w-44">
            <Label htmlFor="intervene-status">需求状态</Label>
            <Select
              value={statusInput}
              onValueChange={(value: string) => {
                if (isStatusFilter(value)) setStatusInput(value);
              }}
            >
              <SelectTrigger id="intervene-status" className="w-full">
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {DEMAND_STATUSES.map((status: DemandStatus) => (
                  <SelectItem key={status} value={status}>
                    {DEMAND_STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleSearch}>
            <Search className="size-4" aria-hidden="true" />
            搜索
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border bg-secondary/60 px-5 py-4">
          <h3 className="text-lg font-semibold">需求列表</h3>
          <span className="tnum text-[12px] text-muted-foreground">
            共 {data?.total ?? 0} 条
          </span>
        </div>
        {!isLoading && items.length === 0 ? (
          <Empty className="py-14">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldAlert className="size-6" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>没有匹配的需求</EmptyTitle>
              <EmptyDescription>可调整关键词或状态后重新搜索</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table<DemandSummary>
            columns={columns}
            dataSource={items}
            rowKey="id"
            loading={isLoading}
            scroll={{ x: 1080, y: 520 }}
            pagination={{
              current: page,
              pageSize: PAGE_SIZE,
              total: data?.total ?? 0,
              showSizeChanger: false,
              onChange: (nextPage: number) => setPage(nextPage),
            }}
          />
        )}
      </Card>

      <TransferDialog
        open={action === 'transfer'}
        demand={targetDemand}
        onOpenChange={closeAction}
      />
      <SkipDialog
        open={action === 'skip'}
        demand={targetDemand}
        onOpenChange={closeAction}
      />
      <StatusDialog
        open={action === 'change_status'}
        demand={targetDemand}
        onOpenChange={closeAction}
      />
      <TerminateDialog
        demand={terminateTarget}
        onOpenChange={(open: boolean) => {
          if (!open) setTerminateTarget(null);
        }}
      />
    </div>
  );
};

export default DemandInterveneTab;
