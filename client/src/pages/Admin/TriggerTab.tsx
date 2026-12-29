import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { BellRing } from 'lucide-react';
import { testGateBot } from '@client/src/api/notify';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import {
  useNotificationTriggers,
  useUpdateNotificationTrigger,
} from '@client/src/hooks/use-notification-triggers';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { NotificationTriggerItem } from '@shared/api.interface';
import { SectionCard, SectionEmpty, SectionSkeleton } from './AdminCommon';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface TriggerGroup {
  prefix: 'demand_' | 'approval_' | 'execution_' | 'other';
  title: string;
  description: string;
}

/** 按 triggerKey 前缀分组：需求流转 / 审批 / 执行任务 */
const TRIGGER_GROUPS: TriggerGroup[] = [
  {
    prefix: 'demand_',
    title: '需求流转',
    description: '需求提交、指派、审批结论、评估结果、评论互动与关闭归档',
  },
  {
    prefix: 'approval_',
    title: '审批流转',
    description: '审批节点流转、审批人转办与后台干预',
  },
  {
    prefix: 'execution_',
    title: '执行任务',
    description: '进度更新、执行人转交、新增执行人与协助人退出',
  },
  {
    prefix: 'other',
    title: '其他通知',
    description: '未归入上面三类的通知场景',
  },
];

const resolveGroup = (triggerKey: string): TriggerGroup => {
  const matched: TriggerGroup | undefined = TRIGGER_GROUPS.find(
    (group: TriggerGroup) => group.prefix !== 'other' && triggerKey.startsWith(group.prefix),
  );
  return matched ?? (TRIGGER_GROUPS[TRIGGER_GROUPS.length - 1] as TriggerGroup);
};

interface TriggerRowProps {
  item: NotificationTriggerItem;
  enabled: boolean;
  busy: boolean;
  onToggle: (item: NotificationTriggerItem, enabled: boolean) => void;
}

const TriggerRow = ({ item, enabled, busy, onToggle }: TriggerRowProps) => (
  <li className="flex flex-wrap items-start justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40">
    <div className="min-w-0 flex-[1_1_15rem]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-medium break-words">{item.name}</span>
        <span className="tnum min-w-0 break-all rounded-sm bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
          {item.triggerKey}
        </span>
      </div>
      {item.description ? (
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground break-words">
          {item.description}
        </p>
      ) : null}
      <p className="tnum mt-1 text-[11px] text-muted-foreground">
        最近更新 {dayjs(item.updatedAt).format('YYYY-MM-DD HH:mm')}
      </p>
    </div>
    <div className="flex shrink-0 items-center gap-2">
      <span className="text-[12px] text-muted-foreground">
        {enabled ? '已开启' : '已关闭'}
      </span>
      <Switch
        checked={enabled}
        disabled={busy}
        aria-label={`${item.name}通知开关`}
        onCheckedChange={(checked: boolean) => onToggle(item, checked)}
      />
    </div>
  </li>
);

/** 通知触发器：全站飞书通知归口，可逐个场景开关 */
const TriggerTab = () => {
  const [previewUrl, setPreviewUrl] = useState('');
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const testSelf = async () => {
    if (testing) return;
    setTesting(true);
    setPreviewUrl('');
    setFeedback('');
    try {
      const result = await testGateBot();
      if (result.status === 'sent') setPreviewUrl(result.previewUrl ?? '');
      setFeedback(result.status === 'sent' ? '飞书已确认发送，请查看「登机口」私聊。'
        : result.failedReason || '未发送，请核对当前登录账号。');
    } catch {
      setFeedback('未获取发送结果，请先查看「登机口」私聊，避免重复发送。');
    } finally {
      setTesting(false);
    }
  };
  const { data, isLoading, isError, error, refetch } = useNotificationTriggers();
  const updateTrigger = useUpdateNotificationTrigger();
  /** 乐观开关态：开关即时生效，失败回滚到服务端值 */
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const items: NotificationTriggerItem[] = data ?? [];
    return TRIGGER_GROUPS.map((group: TriggerGroup) => ({
      group,
      items: items.filter(
        (item: NotificationTriggerItem) => resolveGroup(item.triggerKey) === group,
      ),
    })).filter((entry) => entry.items.length > 0);
  }, [data]);

  const handleToggle = (item: NotificationTriggerItem, enabled: boolean): void => {
    const key: string = item.triggerKey;
    setPending((previous: Record<string, boolean>) => ({ ...previous, [key]: enabled }));
    setBusyKey(key);
    updateTrigger.mutate(
      { key, enabled },
      {
        onSuccess: () => {
          toast.success(`${item.name}已${enabled ? '开启' : '关闭'}`);
        },
        onError: (mutationError: unknown) => {
          setPending((previous: Record<string, boolean>) => {
            const next: Record<string, boolean> = { ...previous };
            delete next[key];
            return next;
          });
          toast.error(
            extractApiErrorMessage(mutationError, '开关更新失败，请稍后重试'),
          );
        },
        onSettled: () => setBusyKey(null),
      },
    );
  };

  if (isError) {
    return (
      <Card className="p-6">
        <p className="text-[13px] text-destructive">
          {extractApiErrorMessage(error, '通知触发器加载失败，请稍后重试')}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            void refetch();
          }}
        >
          重新加载
        </Button>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Card>
          <SectionSkeleton rows={5} />
        </Card>
        <Card>
          <SectionSkeleton rows={4} />
        </Card>
      </div>
    );
  }

  if (grouped.length === 0) {
    return (
      <SectionCard title="通知触发器">
        <SectionEmpty
          icon={BellRing}
          title="暂无通知触发器"
          description="触发器由服务端初始化，请稍后重新加载"
        />
      </SectionCard>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="flex items-start gap-3 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
          <BellRing className="size-4.5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-[14px] font-medium">登机口 · 飞书机器人通知</p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            流程通知和每日待办仅通过「登机口」私聊发送。发送失败不会改用妙搭助手。每日待办可单独配置。
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={testing} onClick={testSelf}>
              {testing ? '发送中…' : '发给我测试'}
            </Button>
            {previewUrl && <UniversalLink to={previewUrl} className="text-xs text-primary underline">核对卡片详情链接</UniversalLink>}
            <span role="status" className="text-xs text-muted-foreground">{feedback || '仅本人试发，优先预览你最近提交的未归档需求。'}</span>
          </div>
        </div>
      </Card>

      {grouped.map((entry) => (
        <SectionCard
          key={entry.group.prefix}
          title={entry.group.title}
          description={entry.group.description}
          action={
            <span className="tnum text-[12px] text-muted-foreground">
              共 {entry.items.length} 项
            </span>
          }
        >
          <ul className="divide-y divide-border/60">
            {entry.items.map((item: NotificationTriggerItem) => (
              <TriggerRow
                key={item.triggerKey}
                item={item}
                enabled={pending[item.triggerKey] ?? item.enabled}
                busy={busyKey === item.triggerKey}
                onToggle={handleToggle}
              />
            ))}
          </ul>
        </SectionCard>
      ))}
    </div>
  );
};

export default TriggerTab;
