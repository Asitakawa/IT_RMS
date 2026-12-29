import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';

interface SectionCardProps {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}

/** 后台各 tab 统一的卡片：带说明的表头 + 右侧主操作 */
export const SectionCard = ({
  title,
  description,
  action,
  children,
}: SectionCardProps) => (
  <Card className="overflow-hidden p-0">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/60 px-5 py-4">
      <div className="min-w-0">
        <h3 className="text-lg font-semibold">{title}</h3>
        {description ? (
          <p className="mt-0.5 text-[12px] text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
    {children}
  </Card>
);

interface SectionEmptyProps {
  icon: LucideIcon;
  title: string;
  description: string;
}

export const SectionEmpty = ({ icon: Icon, title, description }: SectionEmptyProps) => (
  <Empty className="py-14">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <Icon className="size-6" aria-hidden="true" />
      </EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
  </Empty>
);

interface SectionSkeletonProps {
  rows?: number;
}

export const SectionSkeleton = ({ rows = 3 }: SectionSkeletonProps) => (
  <div className="space-y-3 p-5">
    {Array.from({ length: rows }).map((_, index: number) => (
      <Skeleton key={index} className="h-12 w-full rounded-sm" />
    ))}
  </div>
);
