import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface ChartCardProps {
  title: string;
  hint?: string;
  /** 数据为空时渲染卡内空态，不渲染空坐标系 */
  isEmpty: boolean;
  emptyText: string;
  /** 图表区域高度，默认 320 */
  height?: number;
  className?: string;
  children: ReactNode;
}

const ChartCard = ({
  title,
  hint,
  isEmpty,
  emptyText,
  height = 320,
  className,
  children,
}: ChartCardProps) => {
  return (
    <Card className={cn('min-w-0 p-5 md:p-6', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint ? (
          <p className="text-[12px] leading-4 text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      <div className="mt-4 w-full" style={{ height }}>
        {isEmpty ? (
          <div className="flex h-full items-center justify-center rounded-sm border border-dashed border-border px-4 text-center text-[13px] text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
};

export default ChartCard;
