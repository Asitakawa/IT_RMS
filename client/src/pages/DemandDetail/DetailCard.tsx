import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface DetailCardProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** 详情页统一区块卡：白底卡片 + 1px 描边 + 浅阴影，标题为无衬线加粗 */
export const DetailCard = ({
  title,
  description,
  action,
  className,
  children,
}: DetailCardProps) => {
  return (
    <Card className={cn('min-w-0 bg-card', className)}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 border-b border-border/60 p-4 sm:px-5 sm:pt-5">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-lg font-semibold leading-tight tracking-tight">
            {title}
          </CardTitle>
          {description ? (
            <p className="text-[13px] leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action ? <div className="min-w-0 max-w-full">{action}</div> : null}
      </CardHeader>
      <CardContent className="min-w-0 p-4 sm:px-5 sm:pb-5">{children}</CardContent>
    </Card>
  );
};
