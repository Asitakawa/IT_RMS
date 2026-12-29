import {
  CheckCircle2,
  CirclePause,
  CircleX,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { DashboardStats } from '@shared/api.interface';

interface StatCardItem {
  key: keyof DashboardStats;
  label: string;
  icon: LucideIcon;
  to: string;
  /** 数量 > 0 时用强调色（需要个人处理的卡） */
  emphasize: boolean;
}

const CARDS: StatCardItem[] = [
  {
    key: 'rejectedCount',
    label: '被驳回',
    icon: Undo2,
    to: '/demands?status=rejected',
    emphasize: true,
  },
  {
    key: 'declinedCount',
    label: '评估不通过',
    icon: CircleX,
    to: '/demands?statusGroup=declined',
    emphasize: true,
  },
  {
    key: 'onHoldCount',
    label: '暂时挂起',
    icon: CirclePause,
    to: '/demands?statusGroup=on_hold',
    emphasize: false,
  },
  {
    key: 'closedCount',
    label: '已验收完成',
    icon: CheckCircle2,
    to: '/demands?statusGroup=closed',
    emphasize: false,
  },
];

interface StatCardsProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
}

const StatCards = ({ stats, isLoading }: StatCardsProps) => {
  return (
    <div
      data-ai-section-type="card-stat"
      className="grid grid-cols-2 gap-4 xl:grid-cols-4"
    >
      {CARDS.map((item) => {
        const rawValue = stats ? stats[item.key] : null;
        const value = rawValue === null ? '—' : String(rawValue);
        const highlight =
          item.emphasize && typeof rawValue === 'number' && rawValue > 0;

        return (
          <Link
            key={item.key}
            to={item.to}
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
          >
            <Card className="h-full bg-card p-3.5 sm:p-5">
              {isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-16" />
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-1.5">
                    <p className="text-[13px] font-medium leading-4">
                      {item.label}
                    </p>
                    <span className="flex size-7 sm:size-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                      <item.icon className="size-4 sm:size-5" aria-hidden="true" />
                    </span>
                  </div>
                  <p
                    className={cn(
                      'mt-2 text-3xl font-bold leading-9 tnum',
                      highlight ? 'text-destructive' : 'text-foreground',
                    )}
                  >
                    {value}
                  </p>
                </>
              )}
            </Card>
          </Link>
        );
      })}
    </div>
  );
};

export default StatCards;
