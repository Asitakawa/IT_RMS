import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { CornerDownRight, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { UserDisplay } from '@/components/business-ui/user-display';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useApplyFeishuSync, usePreviewFeishuSync } from '@client/src/hooks/use-admin-config';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  FeishuSyncDepartmentPreview as Department,
  FeishuSyncPreviewResult,
} from '@shared/api.interface';

const actionLabels: Record<Department['action'], string> = {
  create: '新建', bind: '补绑飞书', rename: '改名', move: '调动',
  rename_move: '改名并调动', keep: '部门不变', skip: '冲突',
};
const leaderHints: Record<Department['leaderState'], string> = {
  resolved: '保留现有负责人',
  unavailable: '飞书未返回负责人信息，保留现有设置',
  unset: '飞书未设置负责人，保留现有设置',
  unmapped: '无法匹配系统账号，保留现有设置',
};

const changesDepartment = (row: Department) => row.action !== 'keep' && row.action !== 'skip';
const changesLeader = (row: Department) => row.action !== 'skip' && row.leaderAction === 'set';
const needsBinding = (row: Department) => row.action === 'create' || row.action === 'bind';
const changed = (row: Department) => changesDepartment(row) || changesLeader(row);
type Selection = { departments: Set<string>; leaders: Set<string> };

function emptySelection(): Selection {
  return { departments: new Set(), leaders: new Set() };
}

/** 仅变更项可入选。关联依赖也会出现在第二步的完整清单中。 */
function selectRows(
  rows: Department[], current: Selection, targets: Department[], kind: keyof Selection, checked: boolean,
): Selection {
  const departments = new Set(current.departments);
  const leaders = new Set(current.leaders);
  const byId = new Map(rows.map(row => [row.openDepartmentId, row]));
  const include = (row: Department) => {
    if (!changesDepartment(row) || departments.has(row.openDepartmentId)) return;
    departments.add(row.openDepartmentId);
    for (const id of row.dependsOn) {
      const parent = byId.get(id);
      if (parent) include(parent);
    }
  };
  for (const row of targets) {
    if (kind === 'leaders') {
      if (!changesLeader(row)) continue;
      if (checked) {
        leaders.add(row.openDepartmentId);
        if (needsBinding(row)) include(row);
      } else {
        leaders.delete(row.openDepartmentId);
      }
    } else if (checked) {
      include(row);
    } else {
      departments.delete(row.openDepartmentId);
    }
  }
  if (!checked && kind === 'departments') {
    // 取消父项时，不保留无法单独提交的孩子和依赖绑定的负责人。
    for (const row of rows) {
      if (row.dependsOn.some(id => !departments.has(id))) departments.delete(row.openDepartmentId);
      if (needsBinding(row) && !departments.has(row.openDepartmentId)) leaders.delete(row.openDepartmentId);
    }
  }
  return { departments, leaders };
}

function LeaderValue({ row }: { row: Department }) {
  if (row.leader?.name) return <>{row.leader.name}</>;
  if (row.leader?.miaodaUserId) return <UserDisplay value={[row.leader.miaodaUserId]} size="small" />;
  if (row.leaderState === 'unset') return <>未设置</>;
  return <>{row.leaderState === 'unmapped' ? '账号未匹配' : '信息不可见'}</>;
}

type Toggle = (targets: Department[], kind: keyof Selection, checked: boolean) => void;

function DepartmentRow({ row, selection, review, toggle }: {
  row: Department;
  selection: Selection;
  review: boolean;
  toggle: Toggle;
}) {
  const department = selection.departments.has(row.openDepartmentId);
  const leader = selection.leaders.has(row.openDepartmentId);
  const path = review && !department ? row.currentPath ?? row.feishuPath : row.feishuPath;
  const comparePath = row.currentPath && row.currentPath !== path;
  const conflict = row.action === 'skip';
  return (
    <li className="min-w-0 space-y-2 px-3 py-3 text-[13px] leading-relaxed [overflow-wrap:anywhere] sm:px-4">
      <div className="flex items-start gap-2">
        {!review && changesDepartment(row) ? (
          <Checkbox className="mt-0.5" checked={department} aria-label={`同步部门 ${path}`}
            onCheckedChange={v => toggle([row], 'departments', v === true)} />
        ) : row.level === 2 ? <CornerDownRight className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : null}
        <div className="min-w-0 flex-1">
          {comparePath && <div className="text-xs text-muted-foreground">原部门 {row.currentPath}</div>}
          <div className="font-medium">{comparePath && <span className="mr-1 font-normal text-muted-foreground">飞书</span>}{path}</div>
        </div>
        {(!review || department) && (
          <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${
            conflict ? 'bg-destructive/10 text-destructive' : changesDepartment(row)
              ? 'bg-primary/10 text-violet' : 'bg-muted text-muted-foreground'
          }`}>{actionLabels[row.action]}</span>
        )}
      </div>
      {conflict && <p className="text-xs text-destructive">{row.skipReason ?? '需要人工核对，暂不写入。'}</p>}
      {(!review || leader) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {changesLeader(row) && !review && (
            <Checkbox checked={leader} aria-label={`同步负责人 ${path}`}
              onCheckedChange={v => toggle([row], 'leaders', v === true)} />
          )}
          <span>当前负责人</span>
          {row.currentLeaderUserId
            ? <UserDisplay value={[row.currentLeaderUserId]} size="small" />
            : <span>{row.action === 'create' ? '—' : '未设置'}</span>}
          {row.leaderAction === 'keep' ? <span>与飞书一致</span> : (
            <>
              <span>{review ? '调整为' : '飞书负责人'}</span>
              <span className="text-foreground"><LeaderValue row={row} /></span>
            </>
          )}
          {changesLeader(row) && <span className="text-violet">{review ? '更新负责人' : '可更新'}</span>}
          {row.leaderAction === 'skip' && <span className="w-full">{row.leaderSkipReason || leaderHints[row.leaderState]}</span>}
        </div>
      )}
    </li>
  );
}

function PreviewSummary({ data }: { data: FeishuSyncPreviewResult }) {
  const { stats, departments, existingOnly, deepMerged } = data;
  const unreadable = departments.filter(row => row.leaderState === 'unavailable').length;
  return (
    <div className="space-y-2 text-xs leading-relaxed text-muted-foreground">
      <div className="flex flex-wrap gap-x-3 gap-y-1 rounded-md bg-muted/60 px-3 py-2">
        {(Object.keys(actionLabels) as Department['action'][]).map(action => stats[action] > 0 && (
          <span key={action}>{actionLabels[action]} <strong className="tnum text-foreground">{stats[action]}</strong></span>
        ))}
        <span className="w-full border-t pt-1.5">
          负责人可更新 {stats.leaderSet} · 不变 {stats.leaderKeep} · 跳过 {stats.leaderSkip}
        </span>
      </div>
      {unreadable > 0 && (
        <p role="status">有 {unreadable} 个部门未返回负责人信息。请核对应用的通讯录权限和可见范围，这些负责人将保持不变。</p>
      )}
      {[{ items: existingOnly, title: '仅系统可见，保留原记录' }, { items: deepMerged, title: '深层部门并入所属二级' }].map(({ items, title }) =>
        items.length > 0 && (
          <details key={title}>
            <summary className="cursor-pointer text-foreground">{title}（{items.length}）</summary>
            <ul className="mt-1 space-y-1 break-words rounded border px-3 py-2">
              {items.map((path, index) => <li key={index}>{path}</li>)}
            </ul>
          </details>
        ),
      )}
    </div>
  );
}

interface DepartmentSyncDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Filter = 'changes' | 'conflicts' | 'all';

function SyncChecklist({ data, onClose, refresh, apply }: {
  apply: ReturnType<typeof useApplyFeishuSync>;
  data: FeishuSyncPreviewResult;
  onClose: () => void;
  refresh: () => void;
}) {
  const { departments: rows } = data;
  const changes = rows.filter(changed);
  const conflicts = rows.filter(row => row.action === 'skip');
  const [filter, setFilter] = useState<Filter>(changes.length ? 'changes' : conflicts.length ? 'conflicts' : 'all');
  const [keyword, setKeyword] = useState('');
  const [selection, setSelection] = useState<Selection>(emptySelection);
  const [review, setReview] = useState(false);
  const toggle: Toggle = (targets, kind, checked) => {
    setSelection(current => selectRows(rows, current, targets, kind, checked));
  };
  const tabs = {
    changes: { label: '变更', items: changes },
    conflicts: { label: '冲突', items: conflicts },
    all: { label: '全部', items: rows },
  };
  const selected = rows.filter(row =>
    selection.departments.has(row.openDepartmentId) || selection.leaders.has(row.openDepartmentId));
  const query = keyword.trim().toLowerCase();
  const visible = review ? selected : tabs[filter].items.filter(row =>
    [row.currentPath, row.feishuPath, row.leader?.name].some(value => value?.toLowerCase().includes(query)));
  const departmentIds = [...selection.departments];
  const leaderDepartmentIds = [...selection.leaders];
  const summary = `部门 ${departmentIds.length} 项 · 负责人 ${leaderDepartmentIds.length} 项`;
  const pending = apply.isPending;
  const stale = apply.isError || !data.version;
  const canContinue = !pending && !stale && selected.length > 0;
  const writing = useRef(false);

  const submit = () => {
    if (!review || !canContinue || writing.current) return;
    writing.current = true;
    apply.mutate({ version: data.version, departmentIds, leaderDepartmentIds }, {
      onSuccess(result) {
        toast.success(`同步完成，新增 ${result.created} 个部门，调整 ${result.updated} 个部门，更新 ${result.leadersWritten} 项负责人设置`);
        onClose();
      },
    });
  };

  return (
    <>
      <DialogHeader className="shrink-0 gap-1 px-4 pt-4 pr-10 text-left sm:pl-6 sm:pt-5">
        <DialogTitle>{review ? '确认本次变更' : '从飞书同步部门架构'}</DialogTitle>
        <DialogDescription className="text-xs leading-relaxed">
          {review ? '仅写入下方清单，未选内容保持不变。' :
            `飞书一、二级部门共 ${rows.length} 个。优先按飞书部门标识匹配，保留原记录及历史关联。`}
        </DialogDescription>
      </DialogHeader>

      <div key={stale ? 'stale' : review ? 'review' : 'preview'} className="min-h-0 min-w-0 space-y-3 overflow-y-auto px-4 py-3 sm:px-6">
        {stale && (
          <div role="alert" className="rounded-md bg-destructive/5 p-3 text-sm text-destructive">
            {isAxiosError(apply.error) && apply.error.response?.status === 409
              ? '部门或负责人信息已变化，本次预览已过期。'
              : apply.error ? extractApiErrorMessage(apply.error, '无法确认同步结果。') : '预览版本不兼容。'}
            请刷新预览，核对最新结果后再操作。
          </div>
        )}
        {!review && (
          <>
            <PreviewSummary data={data} />
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-md bg-muted p-0.5" role="group" aria-label="部门筛选">
                {(Object.keys(tabs) as Filter[]).map(key => (
                  <Button key={key} variant="ghost" type="button" size="sm" aria-pressed={filter === key}
                    className={`px-2 ${filter === key ? 'bg-card text-violet shadow-sm' : 'text-muted-foreground'}`}
                    onClick={() => setFilter(key)}>
                    {tabs[key].label} {tabs[key].items.length}
                  </Button>
                ))}
              </div>
              <Input type="search" className="h-9 min-w-36 flex-1 text-sm" value={keyword}
                placeholder="搜索部门、路径或飞书负责人" aria-label="搜索部门、路径或飞书负责人"
                onChange={event => setKeyword(event.target.value)} />
            </div>
            {visible.some(changed) && (
              <div className="space-y-1 text-xs text-muted-foreground">
                <div className="flex flex-wrap gap-x-3">
                  {(['departments', 'leaders'] as const).map(kind => {
                    const targets = visible.filter(kind === 'departments' ? changesDepartment : changesLeader);
                    const checked = targets.every(row => selection[kind].has(row.openDepartmentId));
                    return targets.length > 0 && (
                      <Button key={kind} variant="ghost" type="button" size="sm" className="px-0 text-violet"
                        onClick={() => toggle(targets, kind, !checked)}>
                        {checked ? '取消选择' : '全选'}当前{kind === 'departments' ? '部门' : '负责人'}（{targets.length}）
                      </Button>
                    );
                  })}
                </div>
                <p>勾选时会带上必需的部门变更，取消上级时也会取消依赖它的选项。</p>
              </div>
            )}
          </>
        )}
        {visible.length ? (
          <ul className="divide-y rounded-md border">
            {visible.map(row => (
              <DepartmentRow key={row.openDepartmentId} row={row} selection={selection} review={review} toggle={toggle} />
            ))}
          </ul>
        ) : (
          <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            {query ? '没有匹配的部门' : filter === 'conflicts' ? '没有部门冲突' : '没有待同步的变更'}
          </p>
        )}
      </div>
      <DialogFooter className="shrink-0 flex-row flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
        <span aria-live="polite" className="mr-auto text-xs text-muted-foreground max-sm:w-full">
          {selected.length ? summary : changes.length ? '请勾选需要同步的变更' : '没有待同步的变更'}
        </span>
        {(!review || stale) && (
          <Button type="button" size="sm" variant="outline" onClick={refresh} disabled={pending}>
            <RefreshCw aria-hidden />刷新预览
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" disabled={pending}
          onClick={() => review && !stale ? setReview(false) : onClose()}>
          {review && !stale ? '返回调整' : '取消'}
        </Button>
        {!stale && (review ? (
          <Button key="apply" type="button" size="sm" disabled={!canContinue} onClick={submit}>
            {pending ? '同步中…' : '确认执行同步'}
          </Button>
        ) : (
          <Button key="review" type="button" size="sm" disabled={!canContinue} onClick={() => setReview(true)}>
            核对变更
          </Button>
        ))}
      </DialogFooter>
    </>
  );
}

/** 每次打开都创建新会话。关闭或刷新时，不沿用上一次的预览、选择及确认。 */
function SyncSession({ onOpenChange }: Pick<DepartmentSyncDialogProps, 'onOpenChange'>) {
  const { mutate: preview, data, isError, error } = usePreviewFeishuSync();
  const apply = useApplyFeishuSync();
  const requested = useRef(false);
  useEffect(() => {
    if (!requested.current) {
      requested.current = true;
      preview();
    }
  }, [preview]);

  return (
    <Dialog open onOpenChange={next => { if (!apply.isPending) onOpenChange(next); }}>
      <DialogContent showCloseButton={!apply.isPending}
        className="flex max-h-[calc(100dvh-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 max-sm:max-w-[calc(100%-1.5rem)]">
        {data ? (
          <SyncChecklist key={data.fetchedAt} data={data} apply={apply}
            onClose={() => onOpenChange(false)} refresh={() => { apply.reset(); preview(); }} />
        ) : (
          <div className="space-y-4 overflow-y-auto p-5">
            <DialogHeader className="pr-6 text-left">
              <DialogTitle>从飞书同步部门架构</DialogTitle>
              <DialogDescription>
                {isError ? extractApiErrorMessage(error, '读取飞书架构失败，请重试。') : '正在核对部门和负责人，尚未写入任何变更。'}
              </DialogDescription>
            </DialogHeader>
            {isError ? (
              <Button type="button" size="sm" variant="outline" onClick={() => preview()}>
                <RefreshCw aria-hidden />重试
              </Button>
            ) : (
              <div className="space-y-3" aria-busy>
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function DepartmentSyncDialog({ open, onOpenChange }: DepartmentSyncDialogProps) {
  return open ? <SyncSession onOpenChange={onOpenChange} /> : null;
}
