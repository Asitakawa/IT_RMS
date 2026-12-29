import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Box,
  CheckCircle2,
  ClipboardList,
  FileText,
  RotateCcw,
  Save,
  ShoppingCart,
  Warehouse,
} from 'lucide-react';
import { assetApi } from '@/api/assets';
import { getDepartments } from '@/api/admin-config';
import { getMyDepartment } from '@/api/demands';
import { UserSelect } from '@/components/business-ui/user-select';
import AttachmentUploader from '@/components/demand-form/attachment-uploader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogFooter,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  type AssetType,
  ASSET_PURPOSES,
  routeFor,
  assetTotal,
  chinaDay,
  parseCents,
  yuan,
  type AssetForm,
  type AssetStep,
} from '@shared/assets';
import { apiError, Field, fieldStyle, Loading, Mode, PageTitle, Panel, People, Steps } from './common';
import { Items, ItemSummary, blankLine, type LineDraft } from './Items';

type Draft = Omit<AssetForm, 'items'> & { items: LineDraft[] };
const blank = (): Draft => ({
  departmentId: '',
  category: '办公电子设备',
  purpose: '新增领用',
  oldAsset: '',
  returnDate: '',
  urgent: false,
  due: '',
  buy: true,
  items: [blankLine()],
  reason: '',
  link: '',
  attachments: [],
});
type Copies = Record<string, string[]>;
function CopyEditor({
  steps,
  initial,
  close,
  save,
}: {
  steps: AssetStep[];
  initial: Copies;
  close: () => void;
  save: (cc: Copies) => void;
}) {
  const [cc, setCc] = useState(initial);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent className="max-h-[88vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>设置本次抄送</DialogTitle>
          <DialogDescription>
            对应节点完成后，收件人可以查看申请详情。管理员配置的默认名单会保留，自动跳过的节点不抄送。
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 divide-y divide-border">
          {steps
            .filter((s) => !s.skip)
            .map((s) => (
              <div className="space-y-2 py-3" key={s.key}>
                <div className="flex min-w-0 flex-wrap justify-between gap-2 text-sm font-medium [overflow-wrap:anywhere]">
                  <span>{s.title}后</span>
                  <span>{cc[s.key]?.length ?? 0} / 10</span>
                </div>
                {!!s.cc.length && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    默认抄送 <People ids={s.cc} />
                  </div>
                )}
                <UserSelect
                  multiple
                  value={cc[s.key] ?? []}
                  placeholder="搜索飞书同事，可多选"
                  onChange={(ids: string[]) => setCc({ ...cc, [s.key]: ids })}
                />
              </div>
            ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            取消
          </Button>
          <Button disabled={Object.values(cc).some((ids) => ids.length > 10)} onClick={() => save(cc)}>
            确认抄送
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AssetFormPage({ base }: { base: string }) {
  const catalog = useQuery({
    queryKey: ['assets', 'types'],
    queryFn: assetApi.types,
    refetchOnWindowFocus: false,
  });
  const [query] = useSearchParams();
  const source = query.get('from') ?? '';
  const old = useQuery({
    queryKey: ['assets', 'detail', source],
    queryFn: () => assetApi.detail(source),
    enabled: !!source,
  });
  if (source && !old.data) return <Loading error={old.error} retry={() => void old.refetch()} />;
  const copy = old.data;
  if (
    source &&
    (!copy || copy.viewer !== copy.applicant || !['cancelled', 'rejected'].includes(copy.status))
  )
    return <p role="alert">仅自己的已驳回或已撤回申请可以重新发起。</p>;
  if (!catalog.data) return <Loading error={catalog.error} retry={() => void catalog.refetch()} />;
  const types = catalog.data.types.filter((t) => t.enabled);
  if (!types.length)
    return (
      <>
        <PageTitle title="新建资产申请" back={base} />
        <p>暂无可用流程，请管理员在资产申请池启用流程类型。</p>
      </>
    );
  return (
    <Editor
      key={source}
      base={base}
      previous={copy?.form}
      types={types}
      catalogVersion={catalog.data.version}
    />
  );
}

function Editor({
  base,
  previous,
  types,
  catalogVersion,
}: {
  base: string;
  previous?: AssetForm;
  types: AssetType[];
  catalogVersion: number;
}) {
  const categories = [...new Set(types.flatMap((t) => t.categories))];
  const createDraft = () => ({ ...blank(), category: types[0].categories[0], buy: types[0].buy });
  const match = (data: Draft) => routeFor(types, data)?.key;
  const navigate = useNavigate();
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() =>
    previous
      ? {
          ...previous,
          due: '',
          returnDate: '',
          attachments: [],
          items: previous.items.map(({ cents, ...line }) => ({
            ...line,
            price: cents === null ? '' : (cents / 100).toFixed(2),
          })),
        }
      : createDraft(),
  );
  const [copies, setCopies] = useState<{
    version: number;
    cc: Copies;
    catalogVersion?: number;
    typeKey?: string;
  }>({ version: 0, cc: {} });
  const [dialog, setDialog] = useState<'cc' | 'review' | 'reset' | 'restore' | null>(null);
  const [uploading, setUploading] = useState(false);
  const key = useRef(crypto.randomUUID());
  const { category, buy } = draft;
  const tree = useQuery({ queryKey: ['departments'], queryFn: getDepartments });
  const mine = useQuery({ queryKey: ['my-department'], queryFn: getMyDepartment });
  const departments = (tree.data ?? [])
    .filter((d) => d.enabled)
    .flatMap((d) => {
      const children = d.children.filter((c) => c.enabled);
      return children.length
        ? children.map((c) => ({ id: c.id, name: d.name + ' / ' + c.name }))
        : [{ id: d.id, name: d.name }];
    });
  const selected = departments.find((d) => d.id === (draft.departmentId || mine.data?.departmentId));
  const preview = useQuery({
    queryKey: ['assets', 'preview', category, buy, catalogVersion],
    enabled: !!match(draft),
    queryFn: () => assetApi.preview(category, buy),
    refetchOnWindowFocus: false,
  });
  const flow = match(draft) ? preview.data : undefined;
  const changed =
    !!flow &&
    Object.keys(copies.cc).length > 0 &&
    (flow.version !== copies.version ||
      flow.catalogVersion !== (copies.catalogVersion ?? 0) ||
      flow.typeKey !== copies.typeKey);
  const cc = changed ? {} : copies.cc;
  const steps =
    flow?.steps.map((s) => ({ ...s, cc: [...new Set([...s.cc, ...(cc[s.key] ?? [])])] })) ?? [];
  const draftKey = flow ? 'gate:assets:v1:' + flow.viewer : '';
  const form: AssetForm = {
    ...draft,
    departmentId: selected?.id ?? '',
    items: draft.items.map(({ price, ...line }) => ({ ...line, cents: buy ? parseCents(price) : null })),
  };
  const total = assetTotal(form);
  const quantity = form.items.reduce((n, i) => n + i.quantity, 0);
  const update = (part: Partial<Draft>) => {
    const next = { ...draft, ...part };
    if (match(draft) !== match(next)) {
      if (Object.keys(copies.cc).length) toast.info('已切换流程，请重新设置本次抄送');
      setCopies({ version: 0, cc: {} });
    }
    setDraft(next);
  };
  const submission = useMutation({
    mutationFn: () =>
      assetApi.submit({
        form,
        requestKey: key.current,
        cc,
        version: flow!.version,
        catalogVersion: flow!.catalogVersion,
      }),
    onSuccess: (result) => {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* Local storage may be disabled. */
      }
      client.setQueryData(['assets', 'detail', result.id], result);
      void client.invalidateQueries({ queryKey: ['assets', 'list'] });
      toast.success(result.status === 'assign' ? '申请已提交，等待管理员指派' : '申请已提交');
      if (result.delivery) toast.warning(result.delivery);
      navigate(base + '/' + result.id, { replace: true });
    },
    onError: (err) => {
      setDialog(null);
      toast.error(apiError(err));
      void client.invalidateQueries({ queryKey: ['assets', 'types'] });
      void preview.refetch();
    },
  });
  function saveDraft() {
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          draft: { ...draft, departmentId: selected?.id ?? '' },
          copies,
          requestKey: key.current,
        }),
      );
      toast.success('草稿已保存至此设备');
    } catch {
      toast.error('当前设备无法保存草稿');
    }
  }
  function restore() {
    try {
      const value = JSON.parse(localStorage.getItem(draftKey) ?? 'null');
      if (!value?.draft?.items?.length || !value.copies || !value.requestKey) {
        toast.info('没有已保存的草稿');
        return;
      }
      setDraft(value.draft);
      setCopies(value.copies);
      key.current = value.requestKey;
    } catch {
      toast.error('草稿无法读取');
    } finally {
      setDialog(null);
    }
  }
  const ready = !!flow && !uploading && !submission.isPending && !preview.isFetching;
  return (
    <>
      <PageTitle title="新建资产申请" back={base}>
        <Button variant="ghost" disabled={!ready} onClick={() => setDialog('restore')}>
          <RotateCcw />
          恢复草稿
        </Button>
        <Button variant="outline" disabled={!ready} onClick={saveDraft}>
          <Save />
          保存草稿
        </Button>
      </PageTitle>
      {previous && (
        <p className="text-sm text-muted-foreground">
          已带入原申请明细，请核对预算、日期、附件和抄送名单。提交后将按最新流程生成新单。
        </p>
      )}
      <form
        className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_330px]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          if (!selected) return toast.error('请选择申请部门');
          if (
            !form.reason.trim() ||
            form.items.some((i) => !i.name.trim() || !i.model.trim() || !i.unit.trim())
          )
            return toast.error('明细和申请原因不能为空');
          if (buy && (form.items.some((i) => !i.cents) || total > 9999999999))
            return toast.error('请检查预估单价，总额须小于一亿元');
          if (changed) return toast.error('流程已更新，请重新设置抄送');
          setDialog('review');
        }}
      >
        <div className="min-w-0 space-y-5">
          <Panel title="申请信息" icon={<ClipboardList />}>
            <div className="grid min-w-0 grid-cols-1 gap-4 @sm/panel:grid-cols-2 @2xl/panel:grid-cols-3">
              <div className="space-y-2 text-sm">
                <div className="font-medium">申请人</div>
                <div className="flex min-h-10 items-center rounded-sm bg-muted px-3">
                  {flow ? <People ids={[flow.viewer]} /> : '读取中…'}
                </div>
              </div>
              <Field label="申请部门">
                <select
                  className={fieldStyle}
                  required
                  value={selected?.id ?? ''}
                  onChange={(e) => update({ departmentId: e.target.value })}
                >
                  <option value="" disabled>
                    选择所属部门
                  </option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="资产品类">
                <select
                  className={fieldStyle}
                  value={category}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (routeFor(types, { category: value, buy })) update({ category: value });
                    else
                      update({
                        category: value,
                        buy: !buy,
                        link: '',
                        items: draft.items.map((i) => ({ ...i, price: '' })),
                      });
                  }}
                >
                  {!categories.includes(category) && (
                    <option disabled value={category}>
                      {category}（已停用，请重选）
                    </option>
                  )}
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="申请类型">
                <select
                  className={fieldStyle}
                  value={draft.purpose}
                  onChange={(e) =>
                    update({ purpose: e.target.value as Draft['purpose'], oldAsset: '', returnDate: '' })
                  }
                >
                  {ASSET_PURPOSES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="紧急程度">
                <select
                  className={fieldStyle}
                  value={draft.urgent ? 'urgent' : 'normal'}
                  onChange={(e) => update({ urgent: e.target.value === 'urgent' })}
                >
                  <option value="normal">常规</option>
                  <option value="urgent">紧急（3 天内）</option>
                </select>
              </Field>
              <Field label={buy ? '期望到货日期' : '期望领用日期'}>
                <Input
                  type="date"
                  required
                  min={chinaDay()}
                  value={draft.due}
                  onChange={(e) => update({ due: e.target.value })}
                />
              </Field>
              {draft.purpose === '以旧换新' && (
                <Field label="原资产编号">
                  <Input
                    required
                    maxLength={50}
                    value={draft.oldAsset}
                    onChange={(e) => update({ oldAsset: e.target.value })}
                  />
                </Field>
              )}
              {draft.purpose === '临时借用' && (
                <Field label="预计归还日期">
                  <Input
                    type="date"
                    required
                    min={draft.due || chinaDay()}
                    value={draft.returnDate}
                    onChange={(e) => update({ returnDate: e.target.value })}
                  />
                </Field>
              )}
            </div>
            {tree.error && <Loading error={tree.error} retry={() => void tree.refetch()} />}
            <fieldset>
              <legend className="mb-2 text-sm font-medium">是否需要购买？</legend>
              <div className="grid min-w-0 grid-cols-1 gap-3 @lg/panel:grid-cols-2">
                {[true, false].map((value) => {
                  const Icon = value ? ShoppingCart : Warehouse;
                  const available = routeFor(types, { category, buy: value });
                  return (
                    <button
                      key={String(value)}
                      type="button"
                      aria-pressed={buy === value}
                      disabled={!available}
                      className={cn(
                        'flex items-center gap-3 rounded-md border border-input p-4 text-left hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed',
                        buy === value && 'border-violet bg-primary/5 text-violet',
                      )}
                      onClick={() => {
                        if (value !== buy)
                          update({
                            buy: value,
                            link: '',
                            items: draft.items.map((i) => ({ ...i, price: '' })),
                          });
                      }}
                    >
                      <Icon className="size-5 shrink-0" />
                      <span className="flex-1">
                        <strong className="block text-sm">
                          {value ? '是，需要购买' : '否，库存领用'}
                        </strong>
                        <span className="text-xs text-muted-foreground">
                          {!available
                            ? '此品类未启用该方式'
                            : value
                              ? '填写预算，申请采购'
                              : '使用现有库存，不产生预算'}
                        </span>
                      </span>
                      {buy === value && <CheckCircle2 className="size-4" />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </Panel>
          <Items items={draft.items} buy={buy} change={(items) => update({ items })} />
          <Panel title="申请说明" icon={<FileText />}>
            <Field label="申请原因">
              <Textarea
                required
                maxLength={500}
                rows={4}
                value={draft.reason}
                onChange={(e) => update({ reason: e.target.value })}
                placeholder="请说明设备用途、使用人及申请原因"
              />
            </Field>
            {buy && (
              <Field label="采购参考链接（选填）">
                <Input
                  type="url"
                  pattern="https?://.+"
                  maxLength={1500}
                  value={draft.link}
                  placeholder="商品或报价页面链接"
                  onChange={(e) => update({ link: e.target.value })}
                />
              </Field>
            )}
            <AttachmentUploader
              onUploadingChange={setUploading}
              value={draft.attachments}
              onChange={(attachments) => setDraft((prev) => ({ ...prev, attachments }))}
              hint="可附报价单、产品图片或规格说明"
            />
          </Panel>
        </div>
        <aside className="min-w-0 space-y-4">
          <div className="relative overflow-hidden rounded-lg border border-violet/20 bg-gradient-to-br from-primary/10 to-card p-6">
            <Box className="absolute -right-4 top-4 size-28 text-violet/10" strokeWidth={1} />
            <p className="text-sm text-violet">{buy ? '预估总金额' : '领用总数量'}</p>
            <div className="tnum relative my-2 break-words text-3xl font-bold text-violet">
              {buy ? yuan(total) : quantity + ' 件'}
            </div>
            <p className="text-sm text-muted-foreground">
              {draft.items.length} 项明细 · {quantity} 件
            </p>
          </div>
          {flow && (
            <p className="break-words text-sm font-medium text-violet">流程类型 · {flow.typeName}</p>
          )}
          {!match(draft) ? (
            <p role="alert" className="text-sm text-destructive">
              原流程已停用，请重新选择品类或申请方式。
            </p>
          ) : flow ? (
            <Steps
              steps={steps}
              tools={
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-violet"
                  onClick={() => setDialog('cc')}
                >
                  设置抄送
                </Button>
              }
            />
          ) : (
            <Loading error={preview.error} retry={() => void preview.refetch()} />
          )}
          {changed && <p className="text-sm text-destructive">流程版本已更新，请重新设置抄送。</p>}
          {flow?.warning && <p className="text-sm text-muted-foreground">{flow.warning}</p>}
          {steps.some((s) => !s.skip && !s.user) && (
            <p className="text-sm text-muted-foreground">未配置处理人的节点将等待管理员指派。</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!ready} onClick={() => setDialog('reset')}>
              重置
            </Button>
            <Button type="submit" disabled={!ready} className="flex-1">
              {uploading ? '附件上传中…' : '核对并提交'}
            </Button>
          </div>
          {flow && <Mode live={flow.live} />}
        </aside>
      </form>
      {dialog === 'cc' && flow && (
        <CopyEditor
          steps={flow.steps}
          initial={cc}
          close={() => setDialog(null)}
          save={(value) => {
            setCopies({
              version: flow.version,
              cc: value,
              catalogVersion: flow.catalogVersion,
              typeKey: flow.typeKey,
            });
            setDialog(null);
          }}
        />
      )}
      <Dialog
        open={dialog === 'review'}
        onOpenChange={(open) => {
          if (!open && !submission.isPending) setDialog(null);
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>确认资产申请</DialogTitle>
            <DialogDescription>
              {selected?.name} · {form.purpose} · {buy ? '采购' : '库存领用'} · {form.due}
            </DialogDescription>
          </DialogHeader>
          <ItemSummary form={form} />
          <strong className="tnum text-right text-lg text-violet">
            {buy ? '预算合计 ' + yuan(total) : '共 ' + quantity + ' 件'}
          </strong>
          <p className="break-words text-sm">{form.reason}</p>
          <Steps steps={steps} />
          {flow && <Mode live={flow.live} />}
          <DialogFooter>
            <Button variant="outline" disabled={submission.isPending} onClick={() => setDialog(null)}>
              返回修改
            </Button>
            <Button disabled={!ready || changed} onClick={() => submission.mutate()}>
              {submission.isPending ? '提交中…' : '确认提交'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog === 'reset' || dialog === 'restore'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog === 'reset' ? '清空当前申请？' : '恢复已保存的草稿？'}</DialogTitle>
            <DialogDescription>当前未保存的内容将被替换。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              取消
            </Button>
            <Button
              onClick={() => {
                if (dialog === 'restore') return restore();
                setDraft(createDraft());
                setCopies({ version: 0, cc: {} });
                key.current = crypto.randomUUID();
                setDialog(null);
              }}
            >
              确认
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
