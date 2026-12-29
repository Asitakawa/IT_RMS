import type { ReactNode } from 'react';
import {
  ArrowLeft,
  Check,
  CircleDashed,
  PackageOpen,
  Send,
  Truck,
  UserRound,
  Workflow,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { UserDisplay } from '@/components/business-ui/user-display';
import { cn } from '@/lib/utils';
import { extractApiErrorMessage } from '@/utils/api-error';
import { ASSET_STATUS, type AssetStep, type AssetStatus } from '@shared/assets';

export const fieldStyle =
  'w-full min-w-0 rounded-sm border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
export const apiError = (err: unknown) => extractApiErrorMessage(err, '加载失败，请稍后重试');
export const dateText = (value: string) =>
  new Date(value).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' });
export function Panel({
  title,
  icon,
  tools,
  children,
}: {
  title: string;
  icon?: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="@container/panel min-w-0 space-y-5 p-4 hover:translate-y-0 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold [overflow-wrap:anywhere]">
          <span className="text-violet [&_svg]:size-5">{icon}</span>
          {title}
        </h2>
        {tools}
      </div>
      {children}
    </Card>
  );
}
export function PageTitle({
  title,
  back,
  children,
}: {
  title: string;
  back?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-2">
        {back && (
          <Button asChild variant="ghost" size="icon">
            <Link aria-label="返回资产申请列表" to={back}>
              <ArrowLeft />
            </Link>
          </Button>
        )}
        <h1 className="min-w-0 text-4xl font-bold [overflow-wrap:anywhere] md:text-5xl">{title}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-2 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
export function People({ ids }: { ids: string[] }) {
  return ids.length ? (
    <UserDisplay value={ids} size="small" />
  ) : (
    <span className="text-sm text-muted-foreground">待管理员指派</span>
  );
}
export function Status({ status }: { status: AssetStatus }) {
  return (
    <span
      className={cn(
        'inline-flex w-fit max-w-full rounded-sm bg-primary/10 px-2 py-1 text-xs font-medium text-violet',
        (status === 'assign' || status === 'rejected') && 'bg-destructive/10 text-destructive',
        (status === 'cancelled' || status === 'closed') && 'bg-muted text-muted-foreground',
      )}
    >
      {ASSET_STATUS[status]}
    </span>
  );
}
export function Loading({ error, retry }: { error?: unknown; retry?: () => void }) {
  return (
    <div className="space-y-3 py-10 text-center text-sm text-muted-foreground">
      {error ? (
        <>
          <p role="alert">{apiError(error)}</p>
          <Button variant="outline" onClick={retry}>
            重试
          </Button>
        </>
      ) : (
        '正在加载…'
      )}
    </div>
  );
}
export function Mode({ live }: { live: boolean }) {
  return !live ? (
    <p className="text-xs leading-5 text-muted-foreground">
      飞书外发已关闭，流程和抄送记录仅在应用内保存。
    </p>
  ) : null;
}
export function Steps({
  steps,
  current,
  status,
  tools,
}: {
  steps: AssetStep[];
  current?: number;
  status?: AssetStatus;
  tools?: ReactNode;
}) {
  return (
    <Panel title="审批流程" icon={<Workflow />} tools={tools}>
      <ol>
        {steps.map((s, i) => {
          const finished = current !== undefined && i < current;
          const active = current === i && status !== 'rejected' && status !== 'cancelled';
          const Icon =
            finished && !s.skip
              ? Check
              : s.skip
                ? CircleDashed
                : s.kind === 'start'
                  ? Send
                  : s.kind === 'execute'
                    ? Truck
                    : s.kind === 'accept'
                      ? PackageOpen
                      : UserRound;
          return (
            <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
              {i < steps.length - 1 && (
                <span aria-hidden className="absolute left-4 top-8 h-[calc(100%-2rem)] w-px bg-border" />
              )}
              <span
                className={cn(
                  'relative flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground',
                  (finished || current === undefined) && !s.skip && 'bg-primary/10 text-violet',
                  active && 'bg-primary text-primary-foreground',
                )}
              >
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <strong className="min-w-0 font-medium [overflow-wrap:anywhere]">{s.title}</strong>
                  {active && <span className="text-xs text-violet">当前</span>}
                </div>
                {s.skip ? (
                  <span className="text-xs text-muted-foreground">跳过 · {s.skip}</span>
                ) : (
                  <People ids={s.user ? [s.user] : []} />
                )}
                {!!s.cc.length && !s.skip && (
                  <div className="space-y-1 rounded-sm bg-muted px-2 py-1.5 text-xs text-muted-foreground">
                    <div>{finished ? '已抄送' : '完成后抄送'}</div>
                    <People ids={s.cc} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
