import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Plus, Save, Trash2, Workflow, Pencil, ShoppingCart, Warehouse } from 'lucide-react';
import { toast } from 'sonner';
import { UserSelect } from '@/components/business-ui/user-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { assetApi } from '@/api/assets';
import { TypeEditor } from './TypeEditor';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { stepLabels, type AssetConfig, type AssetType, type AssetCatalog } from '@shared/assets';
import { apiError, Loading, PageTitle, Panel } from './common';

function Editor({
  config,
  type,
  onDirty,
}: {
  config: AssetConfig;
  type: AssetType;
  onDirty: (dirty: boolean) => void;
}) {
  const [draft, setValue] = useState(config.settings);
  const setDraft = (next: AssetConfig['settings']) => {
    onDirty(true);
    setValue(next);
  };
  const client = useQueryClient();
  const steps = stepLabels(type, draft.extra);
  const save = useMutation({
    mutationFn: () => assetApi.save({ ...config, settings: draft }),
    onSuccess: (next) => {
      onDirty(false);
      client.setQueryData(['assets', 'settings', config.key], next);
      void client.invalidateQueries({ queryKey: ['assets', 'preview'] });
      toast.success('已保存，仅新提交的申请使用新流程');
    },
    onError: (err) => toast.error(apiError(err)),
  });
  function rearrange(order: number[]) {
    const cc = { ...draft.cc };
    draft.extra.forEach((_, i) => delete cc['extra' + i]);
    order.forEach((old, i) => {
      cc['extra' + i] = draft.cc['extra' + old] ?? [];
    });
    setDraft({ ...draft, extra: order.map((i) => draft.extra[i]), cc });
  }
  const disabled =
    draft.extra.some((s) => !s.name.trim() || !s.user) ||
    Object.values(draft.cc).some((ids) => ids.length > 10);
  return (
    <Panel
      title={type.name}
      icon={<Workflow />}
      tools={
        <span className="text-xs text-muted-foreground">
          {config.version ? '当前版本 V' + config.version : '未配置 · 默认待指派'}
        </span>
      }
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <strong className="text-violet">
          {type.enabled ? (type.buy ? '采购' : '库存领用') : '已停用'}
        </strong>
        {type.categories.map((c) => (
          <span className="rounded-sm bg-muted px-2 py-1 text-xs" key={c}>
            {c}
          </span>
        ))}
      </div>
      <p className="text-sm leading-6 text-muted-foreground">
        直属上级和一级部门负责人由飞书确定。资产审核后可增加最多 5
        个审批节点。审核人或执行人留空时，流程到达该节点将等待管理员指派。各节点完成后自动抄送，可选采购、行政或财务等同事，每个节点最多
        10 人。
      </p>
      <fieldset disabled={save.isPending} className="min-w-0 divide-y divide-border">
        {steps.map(({ key, title }, i) => {
          const index = i - 4;
          const extra = key.startsWith('extra');
          const order = draft.extra.map((_, j) => j);
          return (
            <div className="grid min-w-0 items-center gap-3 py-4 @xl/panel:grid-cols-2 @4xl/panel:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.2fr)] @4xl/panel:gap-4" key={key}>
              <div className="col-span-full flex min-w-0 items-center gap-2 @4xl/panel:col-span-1">
                <span className="tnum flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm text-violet">
                  {i + 1}
                </span>
                {extra ? (
                  <>
                    <Input
                      maxLength={40}
                      aria-label="自定义节点名称"
                      value={draft.extra[index].name}
                      placeholder="如 财务审批"
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          extra: draft.extra.map((s, j) =>
                            j === index ? { ...s, name: e.target.value } : s,
                          ),
                        })
                      }
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="上移节点"
                      disabled={!index}
                      onClick={() => {
                        [order[index - 1], order[index]] = [order[index], order[index - 1]];
                        rearrange(order);
                      }}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="删除节点"
                      onClick={() => rearrange(order.filter((n) => n !== index))}
                    >
                      <Trash2 />
                    </Button>
                  </>
                ) : (
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{title}</span>
                )}
              </div>
              <div className="min-w-0 space-y-1 text-sm">
                {key === 'check' || key === 'execute' || extra ? (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {key === 'execute' ? '执行人' : '审批人'}
                    </p>
                    <UserSelect
                      value={
                        extra
                          ? draft.extra[index].user || null
                          : key === 'check'
                            ? draft.reviewer
                            : draft.executor
                      }
                      onChange={(id: string | null) =>
                        setDraft(
                          extra
                            ? {
                                ...draft,
                                extra: draft.extra.map((s, j) =>
                                  index === j ? { ...s, user: id ?? '' } : s,
                                ),
                              }
                            : { ...draft, [key === 'check' ? 'reviewer' : 'executor']: id },
                        )
                      }
                      placeholder={extra ? '请选择审批人' : '留空则由管理员指派'}
                    />
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {key === 'manager' || key === 'head' ? '飞书组织架构' : '申请人本人'}
                  </span>
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-muted-foreground">
                  完成后抄送 · {draft.cc[key]?.length ?? 0} / 10
                </p>
                <UserSelect
                  multiple
                  value={draft.cc[key] ?? []}
                  onChange={(ids: string[]) => setDraft({ ...draft, cc: { ...draft.cc, [key]: ids } })}
                  placeholder="选择默认抄送人"
                />
              </div>
            </div>
          );
        })}
      </fieldset>
      <div className="flex flex-wrap justify-between gap-3">
        <Button
          variant="outline"
          disabled={draft.extra.length >= 5 || save.isPending}
          onClick={() => setDraft({ ...draft, extra: [...draft.extra, { name: '', user: '' }] })}
        >
          <Plus />
          增加审批节点
        </Button>
        <Button disabled={save.isPending || disabled} onClick={() => save.mutate()}>
          <Save />
          {save.isPending ? '保存中…' : '保存流程'}
        </Button>
      </div>
    </Panel>
  );
}

function Manager({ catalog, base }: { catalog: AssetCatalog; base: string }) {
  const [key, select] = useState(catalog.types[0].key);
  const [dirty, setDirty] = useState(false);
  const [reset, setReset] = useState(0);
  const [editing, setEditing] = useState<'new' | 'edit' | null>(null);
  const [destination, setDestination] = useState<string | null>(null);
  const type = catalog.types.find((t) => t.key === key) ?? catalog.types[0];
  const config = useQuery({
    queryKey: ['assets', 'settings', type.key],
    queryFn: () => assetApi.settings(type.key),
    refetchOnWindowFocus: false,
  });
  function switchTo(next: string) {
    if (next === type.key) return;
    if (dirty) {
      setDestination(next);
      return;
    }
    if (next === 'new' || next === 'edit') setEditing(next);
    else select(next);
  }
  return (
    <>
      <PageTitle back={base} title="资产流程设置">
        <Button variant="outline" onClick={() => switchTo('edit')}>
          <Pencil />
          编辑类型
        </Button>
        <Button onClick={() => switchTo('new')}>
          <Plus />
          新增类型
        </Button>
      </PageTitle>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {catalog.types.map((t) => {
          const Icon = t.buy ? ShoppingCart : Warehouse;
          return (
            <button
              type="button"
              key={t.key}
              aria-pressed={t.key === type.key}
              onClick={() => switchTo(t.key)}
              className={cn(
                'min-w-0 space-y-2 rounded-lg border border-border bg-card p-4 text-left shadow-sm hover:border-violet/50',
                type.key === t.key && 'border-violet bg-primary/10 text-violet',
              )}
            >
              <span className="flex items-center gap-2 font-semibold">
                <Icon className="size-4 shrink-0" />
                <span className="break-all">{t.name}</span>
              </span>
              <span className="block text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                {t.enabled ? (t.buy ? '采购' : '库存') : '已停用'} · {t.categories.join('、')}
              </span>
            </button>
          );
        })}
      </div>
      {config.data ? (
        <Editor
          key={type.key + ':' + config.data.version + ':' + reset}
          config={config.data}
          type={type}
          onDirty={setDirty}
        />
      ) : (
        <Loading error={config.error} retry={() => void config.refetch()} />
      )}
      {editing && (
        <TypeEditor
          catalog={catalog}
          initial={editing === 'edit' ? type : undefined}
          close={() => setEditing(null)}
          saved={(id) => {
            setEditing(null);
            select(id);
          }}
        />
      )}
      <Dialog
        open={!!destination}
        onOpenChange={(open) => {
          if (!open) setDestination(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>还有未保存的流程设置</DialogTitle>
            <DialogDescription>继续会放弃本次对审批节点、处理人和抄送的调整。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDestination(null)}>
              返回编辑
            </Button>
            <Button
              onClick={() => {
                if (!destination) return;
                if (destination === 'new' || destination === 'edit') {
                  setDirty(false);
                  setReset((n) => n + 1);
                  setEditing(destination);
                  setDestination(null);
                  return;
                }
                select(destination);
                setDirty(false);
                setDestination(null);
              }}
            >
              放弃并切换
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function AssetSettings({ base }: { base: string }) {
  const catalog = useQuery({
    queryKey: ['assets', 'types'],
    queryFn: assetApi.types,
    refetchOnWindowFocus: false,
  });
  return catalog.data ? (
    <Manager catalog={catalog.data} base={base} />
  ) : (
    <Loading error={catalog.error} retry={() => void catalog.refetch()} />
  );
}
