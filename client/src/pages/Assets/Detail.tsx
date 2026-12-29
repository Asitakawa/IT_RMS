import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, History, Link2, Paperclip, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { UserSelect } from '@/components/business-ui/user-select';
import AttachmentUploader from '@/components/demand-form/attachment-uploader';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { assetApi } from '@/api/assets';
import type { Attachment } from '@shared/api.interface';
import { assetNo, yuan, parseCents, type AssetAction, type AssetDetail } from '@shared/assets';
import { ItemSummary } from './Items';
import {
  Field,
  Loading,
  Mode,
  PageTitle,
  Panel,
  People,
  Steps,
  Status,
  apiError,
  dateText,
} from './common';

function Files({ files }: { files?: Attachment[] }) {
  return files?.length ? (
    <div className="flex flex-wrap gap-1">
      {files.map((file, i) => (
        <Button
          key={i}
          variant="outline"
          size="sm"
          className="max-w-full"
          onClick={() => window.open(file.url, '_blank', 'noopener,noreferrer')}
        >
          <Paperclip />
          <span className="truncate">{file.name}</span>
        </Button>
      ))}
    </div>
  ) : null;
}

type Command = AssetAction['action'];
const labels: Record<Command, string> = {
  approve: '审批通过',
  reject: '驳回申请',
  assign: '指定处理人',
  execute: '完成执行',
  accept: '确认验收',
  return: '退回执行',
  cancel: '撤回申请',
  receipt: '补充报账凭证',
};

function Actions({ item }: { item: AssetDetail }) {
  const { viewer, admin, applicant, handler, status, workflow, form } = item;
  const [action, setAction] = useState<Command | null>(null);
  const [note, setNote] = useState('');
  const [user, setUser] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const client = useQueryClient();
  const current = workflow.steps[workflow.current];
  const available: Command[] = [];
  if (status === 'assign' && admin) available.push('assign');
  if (handler === viewer) {
    if (status === 'approval') available.push('approve', 'reject');
    if (status === 'execute') available.push('execute', 'reject');
    if (status === 'accept') available.push('accept', 'return');
  }
  if (
    applicant === viewer &&
    (status === 'approval' || (status === 'assign' && current?.kind === 'approval'))
  )
    available.push('cancel');
  if (
    form.buy &&
    ['accept', 'closed'].includes(status) &&
    (viewer === applicant || admin || workflow.steps.find((s) => s.kind === 'execute')?.user === viewer)
  )
    available.push('receipt');
  const act = useMutation({
    mutationFn: (command: Command) =>
      assetApi.act(item.id, {
        action: command,
        note,
        version: item.version,
        user: command === 'assign' && user ? user : undefined,
        amount: command === 'execute' && form.buy ? (parseCents(amount) ?? undefined) : undefined,
        receipts: files.length ? files : undefined,
      }),
    onSuccess: (next) => {
      setAction(null);
      client.setQueryData(['assets', 'detail', item.id], next);
      void client.invalidateQueries({ queryKey: ['assets', 'list'] });
      toast.success('操作已记录');
      if (next.delivery) toast.warning(next.delivery);
    },
    onError: (error) => {
      toast.error(apiError(error));
      void client.invalidateQueries({ queryKey: ['assets', 'detail', item.id] });
    },
  });
  const actionLabel = (command: Command) =>
    command === 'reject' && status === 'execute' ? '退回重新申请' : labels[command];
  const required = action === 'return' || action === 'reject' || action === 'execute';
  const busy = uploading || act.isPending;
  const cents = parseCents(amount);
  const actual = action === 'execute' && form.buy;
  const canConfirm =
    action &&
    !busy &&
    (!required || note.trim()) &&
    (action !== 'assign' || user) &&
    (!actual || (cents && cents <= workflow.total)) &&
    (action !== 'receipt' || files.length);
  return (
    <Panel title="处理申请" icon={<UserCheck />}>
      {status === 'assign' && (
        <p className="text-sm text-muted-foreground">
          {current?.title}尚未指定处理人，请管理员在资产申请池指派。
        </p>
      )}
      {!!handler && (
        <div className="space-y-2 text-sm">
          <div className="font-medium">{current?.title}</div>
          <People ids={[handler]} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {available.map((command, i) => (
          <Button
            key={command}
            variant={i ? 'outline' : 'default'}
            onClick={() => {
              setUser(null);
              setNote('');
              setFiles([]);
              setAmount('');
              setAction(command);
            }}
          >
            {command === 'execute' ? (form.buy ? '登记采购完成' : '确认库存调拨') : actionLabel(command)}
          </Button>
        ))}
        {!available.length && <span className="text-sm text-muted-foreground">当前无需你处理</span>}
      </div>
      <Mode live={item.live} />
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!busy && !open) setAction(null);
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{action ? actionLabel(action) : ''}</DialogTitle>
            <DialogDescription>
              {assetNo(item.id)} · {form.items[0].name} ·{' '}
              {form.buy ? '申请预算 ' + yuan(workflow.total) : '库存领用'}
            </DialogDescription>
          </DialogHeader>
          {action === 'assign' && (
            <UserSelect value={user} onChange={setUser} placeholder="选择下一位处理人" />
          )}
          {actual && (
            <>
              <Field label="实际采购金额（元）">
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </Field>
              {!!cents && cents > workflow.total && (
                <p className="text-sm text-destructive">实际金额超过预算，请重新申请。</p>
              )}
            </>
          )}
          <Field label={action === 'execute' ? '执行记录' : required ? '原因' : '处理意见（选填）'}>
            <Textarea
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={action === 'execute' ? '请记录订单、交付或资产编号等信息' : '填写说明'}
            />
          </Field>
          {(actual || action === 'receipt') && (
            <AttachmentUploader
              value={files}
              onChange={setFiles}
              onUploadingChange={setUploading}
              hint="发票、订单等报账材料，仅申请人、执行人和管理员可见"
            />
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setAction(null)}>
              取消
            </Button>
            <Button
              disabled={!canConfirm}
              onClick={() => {
                if (action) act.mutate(action);
              }}
            >
              {busy ? '处理中…' : '确认操作'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

export default function Detail({ base }: { base: string }) {
  const { id = '' } = useParams();
  const { search } = useLocation();
  const result = useQuery({
    queryKey: ['assets', 'detail', id],
    queryFn: () => assetApi.detail(id),
    refetchOnWindowFocus: false,
  });
  const item = result.data;
  if (!item) return <Loading error={result.error} retry={() => void result.refetch()} />;
  const { form, workflow } = item;
  return (
    <>
      <PageTitle title={assetNo(id)} back={base + search}>
        <Status status={item.status} />
        {item.applicant === item.viewer && ['cancelled', 'rejected'].includes(item.status) && (
          <Button asChild>
            <Link to={base + '/new?from=' + item.id}>重新申请</Link>
          </Button>
        )}
        <Button variant="outline" onClick={() => void result.refetch()}>
          刷新
        </Button>
      </PageTitle>
      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-5">
          <Panel
            title={form.category + ' · ' + form.purpose}
            icon={<ClipboardList />}
            tools={
              <strong className="tnum text-lg text-violet">
                {form.buy ? '采购预算 ' + yuan(workflow.total) : '库存领用'}
              </strong>
            }
          >
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <People ids={[item.applicant]} />
              {workflow.department}
              <span className="tnum text-xs text-muted-foreground">{dateText(item.createdAt)}</span>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              <span>{form.urgent ? '紧急' : '常规'}</span>
              <span>
                {form.buy ? '期望到货' : '期望领用'} · {form.due}
              </span>
              {form.returnDate && <span>预计归还 · {form.returnDate}</span>}
              {form.oldAsset && <span>原资产编号 · {form.oldAsset}</span>}
            </div>
            <ItemSummary form={form} />
            <p className="whitespace-pre-wrap break-words text-sm">{form.reason}</p>
            {form.link && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.open(form.link, '_blank', 'noopener,noreferrer')}
              >
                <Link2 />
                采购参考链接
              </Button>
            )}
            <Files files={form.attachments} />
          </Panel>
          <Panel
            title="处理记录"
            icon={<History />}
            tools={
              <span className="text-xs text-muted-foreground">
                {workflow.typeName ? workflow.typeName + ' · ' : ''}流程版本 V{workflow.routeVersion}
              </span>
            }
          >
            <ol className="divide-y divide-border">
              {workflow.history.map((event, i) => (
                <li key={i} className="min-w-0 space-y-2 py-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>
                      {event.step} · {event.result}
                    </strong>
                    <span className="tnum text-xs text-muted-foreground">{dateText(event.at)}</span>
                  </div>
                  {event.result !== '自动跳过' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <People ids={[event.by]} />
                      {event.assignedTo && (
                        <>
                          指派给 <People ids={[event.assignedTo]} />
                        </>
                      )}
                    </div>
                  )}
                  {event.amount !== undefined && (
                    <div className="tnum text-violet">实际采购金额 {yuan(event.amount)}</div>
                  )}
                  {event.note && (
                    <p className="whitespace-pre-wrap break-words text-muted-foreground">{event.note}</p>
                  )}
                  {!!event.cc.length && (
                    <div className="flex flex-wrap items-center gap-2">
                      抄送 <People ids={event.cc} />
                    </div>
                  )}
                  <Files files={event.receipts} />
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <aside className="min-w-0 space-y-5 xl:sticky xl:top-4">
          <Actions key={item.id + item.version} item={item} />
          <Steps steps={workflow.steps} current={workflow.current} status={item.status} />
        </aside>
      </div>
    </>
  );
}
