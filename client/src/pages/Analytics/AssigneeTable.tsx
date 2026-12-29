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
    width: 136,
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
    render: (actualWorkload: number) => (
      <span className="tnum text-[13px]">{actualWorkload} 小时</span>
    ),
  },
  {
    title: '计划占用',
    dataIndex: 'reservedWorkload',
    key: 'reservedWorkload',
    width: 110,
    align: 'right',
    render: (value: number) => <span className="tnum text-[13px] text-violet">{value} 小时</span>,
  },
  {
    title: '完成率',
    dataIndex: 'doneRate',
    key: 'doneRate',
    width: 132,
    align: 'right',
    render: (doneRate: number) => (
      <span className="tnum inline-flex items-center gap-2 text-[13px] font-medium text-violet">
        <span aria-hidden="true" className="block h-1.5 w-9 overflow-hidden rounded-full bg-secondary">
          <span className="block h-full rounded-full bg-primary" style={{ width: `${doneRate}%` }} />
        </span>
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
    <Card className="@container min-w-0 p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">执行人量化明细</h2>
        <p className="text-[12px] leading-4 text-muted-foreground">
          任务按计划或实际执行区间统计，工时按本期分摊。平均执行工时取已完成任务的完整实报。
        </p>
      </div>
      <div className="mt-4 grid gap-3 @min-[40rem]:grid-cols-2 @min-[48rem]:hidden">
        {stats.length === 0 && <p className="py-4 text-sm text-muted-foreground">暂无执行任务数据</p>}
        {stats.map(row => (
          <section key={row.assigneeId} className="min-w-0 rounded-md border border-border/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <UserDisplay value={[row.assigneeId]} size="small" />
              <span className="text-xs text-violet tnum">完成率 {row.doneRate.toFixed(1)}%</span>
            </div>
            <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-primary" style={{ width: `${row.doneRate}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs @min-[25rem]:grid-cols-4">
              {[
                ['任务总数', row.total],
                ['待开始', row.pending],
                ['进行中', row.inProgress],
                ['已完成', row.done],
                ['预期工时', `${row.estimatedWorkload} 小时`],
                ['实际工时', `${row.actualWorkload} 小时`],
                ['计划占用', `${row.reservedWorkload} 小时`],
                ['平均执行工时', row.avgWorkHours === null ? '—' : `${row.avgWorkHours.toFixed(1)} 小时`],
              ].map(([title, value]) => (
                <div key={title}>
                  <dt className="text-muted-foreground">{title}</dt>
                  <dd className="mt-1 text-sm font-medium tnum">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="mt-4 hidden overflow-hidden rounded-sm border border-border/70 @min-[48rem]:block">
        <Table<AnalyticsAssigneeStat>
          columns={COLUMNS}
          dataSource={stats}
          rowKey="assigneeId"
          loading={isLoading}
          pagination={false}
          scroll={{ x: 1162, y: 480 }}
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
