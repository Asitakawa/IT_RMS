import { Table } from '@lark-apaas/client-toolkit/antd-table';
import type { TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';
import { UserDisplay } from '@/components/business-ui/user-display';
import { Card } from '@/components/ui/card';
import type { AnalyticsAssigneeStat } from '@shared/api.interface';

const renderCount = (value: number) => (
  <span className="tnum text-[13px]">{value}</span>
);

const renderOptionalCount = (value: number) =>
  value > 0 ? (
    <span className="tnum text-[13px]">{value}</span>
  ) : (
    <span className="tnum text-[13px] text-muted-foreground">0</span>
  );

const COLUMNS: TableColumnsType<AnalyticsAssigneeStat> = [
  {
    title: '姓名',
    dataIndex: 'assigneeId',
    key: 'assigneeId',
    width: 180,
    fixed: 'left',
    render: (assigneeId: string) => (
      <UserDisplay value={[assigneeId]} size="small" />
    ),
  },
  {
    title: '任务总数',
    dataIndex: 'total',
    key: 'total',
    width: 110,
    align: 'right',
    render: (total: number) => (
      <span className="tnum text-[13px] font-semibold">{total}</span>
    ),
  },
  {
    title: '待开始',
    dataIndex: 'pending',
    key: 'pending',
    width: 100,
    align: 'right',
    render: (pending: number) => renderOptionalCount(pending),
  },
  {
    title: '进行中',
    dataIndex: 'inProgress',
    key: 'inProgress',
    width: 100,
    align: 'right',
    render: (inProgress: number) => renderOptionalCount(inProgress),
  },
  {
    title: '已完成',
    dataIndex: 'done',
    key: 'done',
    width: 100,
    align: 'right',
    render: (done: number) => renderCount(done),
  },
  {
    title: '预期工时',
    dataIndex: 'estimatedWorkload',
    key: 'estimatedWorkload',
    width: 110,
    align: 'right',
    render: (estimatedWorkload: number) =>
      estimatedWorkload > 0 ? (
        <span className="tnum text-[13px]">{`${estimatedWorkload} 小时`}</span>
      ) : (
        <span className="text-[13px] text-muted-foreground">—</span>
      ),
  },
  {
    title: '实际工时',
    dataIndex: 'actualWorkload',
    key: 'actualWorkload',
    width: 110,
    align: 'right',
    render: (actualWorkload: number) =>
      actualWorkload > 0 ? (
        <span className="tnum text-[13px]">{`${actualWorkload} 小时`}</span>
      ) : (
        <span className="text-[13px] text-muted-foreground">—</span>
      ),
  },
  {
    title: '完成率',
    dataIndex: 'doneRate',
    key: 'doneRate',
    width: 110,
    align: 'right',
    render: (doneRate: number) => (
      <span className="tnum text-[13px] font-medium text-violet">
        {`${doneRate.toFixed(1)}%`}
      </span>
    ),
  },
  {
    title: '平均执行工时',
    dataIndex: 'avgWorkHours',
    key: 'avgWorkHours',
    width: 130,
    align: 'right',
    render: (avgWorkHours: number | null) =>
      avgWorkHours === null ? (
        <span className="text-[13px] text-muted-foreground">—</span>
      ) : (
        <span className="tnum text-[13px]">
          {`${avgWorkHours.toFixed(1)} 小时`}
        </span>
      ),
  },
];

interface AssigneeTableProps {
  stats: AnalyticsAssigneeStat[];
  isLoading: boolean;
}

/** 执行人量化明细表 */
const AssigneeTable = ({ stats, isLoading }: AssigneeTableProps) => {
  return (
    <Card className="min-w-0 p-5 md:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">执行人量化明细</h2>
        <p className="text-[12px] leading-4 text-muted-foreground">
          完成率 = 已完成 / 任务总数；预期工时为任务所属需求的预期合计；实际工时与平均执行工时为任务填报小时数
        </p>
      </div>
      <div className="mt-4 overflow-hidden">
        <Table<AnalyticsAssigneeStat>
          columns={COLUMNS}
          dataSource={stats}
          rowKey="assigneeId"
          loading={isLoading}
          pagination={false}
          scroll={{ x: 1120, y: 480 }}
          locale={{
            emptyText: (
              <span className="text-[13px] text-muted-foreground">
                暂无执行任务数据
              </span>
            ),
          }}
        />
      </div>
    </Card>
  );
};

export default AssigneeTable;
