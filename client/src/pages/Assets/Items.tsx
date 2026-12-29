import { Copy, Package, Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { parseCents, yuan, type AssetForm, type AssetLine } from '@shared/assets';
import { Field, Panel } from './common';

export type LineDraft = Omit<AssetLine, 'cents'> & { price: string };
export const blankLine = (): LineDraft => ({ name: '', model: '', quantity: 1, unit: '台', price: '' });

export function Items({
  buy,
  items,
  change,
}: {
  buy: boolean;
  items: LineDraft[];
  change: (next: LineDraft[]) => void;
}) {
  const update = (index: number, part: Partial<LineDraft>) =>
    change(items.map((line, i) => (index === i ? { ...line, ...part } : line)));
  return (
    <Panel
      title="申请明细"
      icon={<Package />}
      tools={
        <span className="text-xs text-muted-foreground">
          {buy ? '金额单位 · 人民币（元）' : '库存调拨'} · {items.length} / 30 项
        </span>
      }
    >
      <div className="space-y-4">
        {items.map((line, i) => (
          <div key={i} className="@container/line min-w-0 space-y-3 rounded-md border border-border p-3 sm:p-4">
            <div
              className={cn(
                'grid min-w-0 grid-cols-2 gap-3 @max-sm/line:[&>label:nth-child(-n+2)]:col-span-full',
                buy
                  ? '@max-2xl/line:[&>label:last-child]:col-span-full @2xl/line:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_5.5rem_5rem_minmax(8rem,1fr)]'
                  : '@xl/line:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_5.5rem_5rem]',
              )}
            >
              <Field label="物品名称">
                <Input
                  required
                  maxLength={100}
                  placeholder="如 笔记本电脑"
                  value={line.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
              </Field>
              <Field label="型号 / 规格">
                <Input
                  required
                  maxLength={120}
                  placeholder="如 14 英寸，16 GB"
                  value={line.model}
                  onChange={(e) => update(i, { model: e.target.value })}
                />
              </Field>
              <Field label="数量">
                <Input
                  required
                  type="number"
                  min={1}
                  max={9999}
                  step={1}
                  value={line.quantity || ''}
                  onChange={(e) => update(i, { quantity: Number(e.target.value) })}
                />
              </Field>
              <Field label="单位">
                <Input
                  required
                  maxLength={8}
                  value={line.unit}
                  onChange={(e) => update(i, { unit: e.target.value })}
                />
              </Field>
              {buy && (
                <Field label="预估单价">
                  <Input
                    required
                    inputMode="decimal"
                    type="number"
                    min="0.01"
                    step="0.01"
                    max="99999999.99"
                    value={line.price}
                    placeholder="0.00"
                    onChange={(e) => update(i, { price: e.target.value })}
                  />
                </Field>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="tnum min-w-0 break-all text-sm font-semibold text-violet">
                {buy
                  ? '小计 ' + yuan((parseCents(line.price) ?? 0) * line.quantity)
                  : '第 ' + (i + 1) + ' 项'}
              </span>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={items.length >= 30}
                  onClick={() => change([...items, { ...line }])}
                >
                  <Copy />
                  复制
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={items.length === 1}
                  onClick={() => change(items.filter((_, n) => n !== i))}
                >
                  <Trash2 />
                  删除
                </Button>
              </div>
            </div>
          </div>
        ))}
        <Button
          variant="outline"
          type="button"
          className="w-full border-dashed text-violet"
          disabled={items.length >= 30}
          onClick={() => change([...items, blankLine()])}
        >
          <Plus />
          添加明细
        </Button>
      </div>
    </Panel>
  );
}

export function ItemSummary({ form }: { form: AssetForm }) {
  return (
    <ul className="divide-y divide-border">
      {form.items.map((line, i) => (
        <li key={i} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-3 text-sm">
          <div className="min-w-0 flex-[1_1_10rem] [overflow-wrap:anywhere]">
            <div className="font-medium">{line.name}</div>
            <div className="text-muted-foreground">{line.model}</div>
          </div>
          <div className="tnum ml-auto min-w-0 text-right [overflow-wrap:anywhere]">
            <p>
              {form.buy ? yuan(line.cents ?? 0) + ' × ' : ''}
              {line.quantity} {line.unit}
            </p>
            {form.buy && (
              <strong className="text-violet">{yuan((line.cents ?? 0) * line.quantity)}</strong>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
