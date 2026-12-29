import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ShoppingCart, Warehouse } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { assetApi } from '@/api/assets';
import { cn } from '@/lib/utils';
import { overlaps, type AssetCatalog, type AssetType, type TypeChange } from '@shared/assets';
import { apiError, Field } from './common';

export function TypeEditor({
  catalog,
  initial,
  close,
  saved,
}: {
  catalog: AssetCatalog;
  initial?: AssetType;
  close: () => void;
  saved: (key: string) => void;
}) {
  const client = useQueryClient();
  const [name, setName] = useState(initial?.name ?? '');
  const [buy, setBuy] = useState(initial?.buy ?? true);
  const [review, setReview] = useState(initial?.review ?? '资产审核');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [categories, setCategories] = useState(initial?.categories ?? []);
  const [additional, setAdditional] = useState('');
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const options = [...new Set(catalog.types.flatMap((t) => t.categories))];
  const all = [
    ...new Set([
      ...categories,
      ...additional
        .split(/[，,、\n]/)
        .map((c) => c.trim())
        .filter(Boolean),
    ]),
  ];
  const change: TypeChange = {
    key: initial?.key,
    name: name.trim(),
    buy,
    review: review.trim(),
    enabled,
    categories: all,
    transfer: confirmTransfer,
    version: catalog.version,
  };
  const affected = overlaps(catalog.types, change);
  const duplicate = catalog.types.some(
    (t) => t.key !== initial?.key && t.name.toLowerCase() === change.name.toLowerCase(),
  );
  const valid =
    change.name &&
    change.review &&
    !duplicate &&
    all.length &&
    all.length <= 50 &&
    all.every((c) => c.length <= 40) &&
    (!affected.length || confirmTransfer);
  const save = useMutation({
    mutationFn: () => assetApi.changeType(change),
    onSuccess: ({ key, catalog: updated }) => {
      client.setQueryData(['assets', 'types'], updated);
      void client.invalidateQueries({ queryKey: ['assets', 'preview'] });
      toast.success('类型已保存，已提交的申请保持原流程');
      saved(key);
    },
    onError: (err) => toast.error(apiError(err)),
  });
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !save.isPending) close();
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? '编辑流程类型' : '新增流程类型'}</DialogTitle>
          <DialogDescription>
            新申请按品类和申请方式匹配流程。改名会保留原审批节点、处理人和抄送名单。
          </DialogDescription>
        </DialogHeader>
        <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
          <Field label="流程类型名称">
            <Input
              maxLength={40}
              placeholder="例如 办公耗材采购"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          {duplicate && <p className="text-sm text-destructive">流程类型名称已存在</p>}
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-medium">申请方式</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-2">
              {[true, false].map((value) => {
                const Icon = value ? ShoppingCart : Warehouse;
                return (
                  <Button
                    key={String(value)}
                    variant="outline"
                    aria-pressed={buy === value}
                    className={cn(buy === value && 'border-violet bg-primary/10 text-violet')}
                    onClick={() => {
                      setBuy(value);
                      setConfirmTransfer(false);
                    }}
                  >
                    <Icon />
                    {value ? '采购' : '库存领用'}
                  </Button>
                );
              })}
            </div>
            {initial && initial.buy !== buy && (
              <p className="mt-2 text-xs text-muted-foreground">
                切换后请核对类型名称、执行人和抄送人，原申请方式不会自动补配。
              </p>
            )}
          </fieldset>
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-medium">适用品类 · 可多选</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((c) => {
                const selected = categories.includes(c);
                return (
                  <Button
                    size="sm"
                    key={c}
                    aria-pressed={selected}
                    variant="outline"
                    className={cn(
                      'max-w-full whitespace-normal break-all',
                      selected && 'border-violet bg-primary/10 text-violet',
                    )}
                    onClick={() => {
                      setCategories(selected ? categories.filter((v) => v !== c) : [...categories, c]);
                      setConfirmTransfer(false);
                    }}
                  >
                    {selected && <Check />}
                    {c}
                  </Button>
                );
              })}
            </div>
            <Input
              aria-label="添加新品类"
              value={additional}
              placeholder="添加新品类，多个用逗号分开"
              onChange={(e) => {
                setAdditional(e.target.value);
                setConfirmTransfer(false);
              }}
            />
            {(!all.length || all.length > 50 || all.some((c) => c.length > 40)) && (
              <p className="text-xs text-muted-foreground">
                请选择或输入 1–50 个品类，每个不超过 40 字。
              </p>
            )}
          </fieldset>
          <Field label="资产审核节点名称">
            <Input maxLength={40} value={review} onChange={(e) => setReview(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => {
                setEnabled(e.target.checked);
                setConfirmTransfer(false);
              }}
            />
            启用此类型供新申请使用
          </label>
          {!enabled && (
            <p className="text-xs text-muted-foreground">停用后将保留流程设置，可随时重新启用。</p>
          )}
          {!!affected.length && (
            <div className="space-y-2 rounded-md border border-border bg-muted p-3 text-sm">
              <strong>以下品类已有{buy ? '采购' : '库存'}流程</strong>
              {affected.map((t) => (
                <p className="break-words" key={t.key}>
                  {t.name} · {t.categories.filter((c) => all.includes(c)).join('、')}
                  {t.categories.every((c) => all.includes(c)) ? '（转移后原类型停用）' : ''}
                </p>
              ))}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={confirmTransfer}
                  onChange={(e) => setConfirmTransfer(e.target.checked)}
                />
                确认将以上品类转到此流程
              </label>
            </div>
          )}
          {!initial && (
            <p className="text-xs text-muted-foreground">
              新增后可继续设置审核人和执行人，留空时由管理员指派。
            </p>
          )}
        </fieldset>
        <DialogFooter>
          <Button disabled={save.isPending} variant="outline" onClick={close}>
            取消
          </Button>
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? '保存中…' : '保存类型'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
