import dayjs from 'dayjs';
import {
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Hammer,
  Stamp,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { DashboardTodo } from '@shared/api.interface';

/** 驳回 / 逾期类提醒用记号红强调 */
const ALERT_PATTERN = /驳回|逾期|延期/;

const KIND_META: Record<
  DashboardTodo['kind'],
  { label: string; icon: LucideIcon }
> = {
  approval: { label: '待审批', icon: Stamp },
  evaluation: { label: '待评估', icon: ClipboardCheck },
  execution: { label: '待更新进度', icon: Hammer },
  acceptance: { label: '待验收', icon: CheckCircle2 },
};

interface TodoListProps {
  todos: DashboardTodo[] | undefined;
  isLoading: boolean;
}

const TodoList = ({ todos, isLoading }: TodoListProps) => {
  const items: DashboardTodo[] = todos ?? [];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row items-center justify-between space-y-0 p-6 pb-4">
        <h3 className="text-lg font-semibold leading-6">我的待办</h3>
        {items.length > 0 ? (
          <span className="tnum text-[12px] text-muted-foreground">
            共 {items.length} 项
          </span>
        ) : null}
      </CardHeader>
      <CardContent className="flex-1 p-6 pt-0">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((index) => (
              <div key={index} className="space-y-2 rounded-sm p-3">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <Empty className="border-0 py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Stamp className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>暂无待办，一切就绪</EmptyTitle>
              <EmptyDescription>
                需要你审批、评估、更新进度或验收的需求会出现在这里
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
            {items.map((item) => {
              const meta = KIND_META[item.kind];
              const isAlert = ALERT_PATTERN.test(item.note);
              return (
                <li key={`${item.kind}-${item.refId}`}>
                  <Link
                    to={`/demands/${item.demandId}`}
                    className="group flex items-start gap-3 rounded-sm border border-transparent px-3 py-2.5 transition-colors hover:border-border hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                      <meta.icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block truncate text-[13px] font-medium',
                          isAlert ? 'text-destructive' : 'text-foreground',
                        )}
                      >
                        {item.note}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="rounded-[4px] bg-muted px-1.5 py-0.5">
                          {meta.label}
                        </span>
                        <span className="tnum">{item.demandNo}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tnum">
                          {dayjs(item.createdAt).format('YYYY-MM-DD HH:mm')}
                        </span>
                      </span>
                    </span>
                    <ChevronRight
                      className="mt-1 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-violet"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};

export default TodoList;
