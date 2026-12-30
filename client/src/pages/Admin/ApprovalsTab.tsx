import ApproverField from '../../components/demand-form/approver-field';
import { apiRequest } from '../../api/request';
import type { ResolveFirstNodeResult } from '@shared/api.interface';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GripVertical, Pencil, Plus, Trash2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { UserSelect } from '@client/src/components/business-ui/user-select';
import { useAllCategories } from '@client/src/hooks/use-admin-config';
import {
  createApprovalFlow,
  createApprovalNode,
  deleteApprovalFlow,
  deleteApprovalNode,
  getApprovalFlows,
  reorderApprovalNodes,
  updateApprovalFlow,
  updateApprovalNode,
} from '@client/src/api/approvals';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import { SIGN_MODE_NAME, SIGN_MODE_RULE } from '@client/src/utils/evaluation-policy';
import type {
  ApprovalFlowDetail,
  ApprovalNodeDetail,
  ApproverType,
  DemandCategory,
  DemandPriority,
  EvaluationSignMode,
  SaveApprovalFlowRequest,
  SaveApprovalNodeRequest,
} from '@shared/api.interface';
import {
  APPROVAL_NODE_KIND_LABELS,
  APPROVER_TYPES,
  APPROVER_TYPE_LABELS,
  DEMAND_PRIORITIES,
  DEMAND_PRIORITY_LABELS,
  EVALUATION_SIGN_MODES,
  EVALUATION_SIGN_MODE_LABELS,
  isApproverType,
} from '@shared/api.interface';
import { SectionCard, SectionEmpty, SectionSkeleton } from './AdminCommon';

/** 「全部分类 / 全部等级」占位值：Select 不允许空字符串选项 */
const NONE_VALUE = 'none';

const priorityLabel = (priority: DemandPriority | null): string =>
  priority ? `${DEMAND_PRIORITY_LABELS[priority]}优先级` : '全部等级';

const scopeLabel = (flow: ApprovalFlowDetail): string =>
  flow.categoryName ?? '全部分类';

/** 新建审批流：分类范围 + 优先级范围，同组合唯一 */
interface CreateFlowDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CreateFlowDialog = ({ open, onOpenChange }: CreateFlowDialogProps) => {
  const queryClient = useQueryClient();
  const { data: categories } = useAllCategories();
  const createFlow = useMutation({
    mutationFn: (body: SaveApprovalFlowRequest) => createApprovalFlow(body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['approvalFlows'] });
    },
  });

  const [categoryId, setCategoryId] = useState<string>(NONE_VALUE);
  const [priority, setPriority] = useState<string>(NONE_VALUE);
  const [submitError, setSubmitError] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setCategoryId(NONE_VALUE);
    setPriority(NONE_VALUE);
    setSubmitError('');
  }, [open]);

  /** 分类下拉：大类 + 「大类 / 小类」路径 */
  const categoryOptions = useMemo<{ id: string; label: string }[]>(() => {
    const all: DemandCategory[] = categories ?? [];
    return all
      .map((category: DemandCategory) => {
        const parent: DemandCategory | undefined =
          category.parentId === null
            ? undefined
            : all.find((item: DemandCategory) => item.id === category.parentId);
        return {
          id: category.id,
          label: parent ? `${parent.name} / ${category.name}` : category.name,
        };
      })
      .sort((a: { label: string }, b: { label: string }) =>
        a.label.localeCompare(b.label, 'zh-CN'),
      );
  }, [categories]);

  const handleSubmit = (): void => {
    setSubmitError('');
    const priorityValue: DemandPriority | null =
      DEMAND_PRIORITIES.find((item: DemandPriority) => item === priority) ?? null;
    const body: SaveApprovalFlowRequest = {
      categoryId: categoryId === NONE_VALUE ? null : categoryId,
      priority: priorityValue,
    };
    createFlow.mutate(body, {
      onSuccess: () => {
        toast.success('审批流程已创建，可按需添加审批节点或配置评估人');
        onOpenChange(false);
      },
      onError: (error: unknown) => setSubmitError(extractApiErrorMessage(error)),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>新建审批流程</DialogTitle>
          <DialogDescription>
            同一「分类 + 优先级」组合只能有一条流程；双项都选「全部」即默认流程。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="approval-flow-category">适用分类</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger id="approval-flow-category" className="w-full">
                <SelectValue placeholder="全部分类" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>全部分类</SelectItem>
                {categoryOptions.map((option: { id: string; label: string }) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="approval-flow-priority">适用优先级</Label>
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger id="approval-flow-priority" className="w-full">
                <SelectValue placeholder="全部等级" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>全部等级</SelectItem>
                {DEMAND_PRIORITIES.map((item: DemandPriority) => (
                  <SelectItem key={item} value={item}>
                    {DEMAND_PRIORITY_LABELS[item]}优先级
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {submitError ? (
            <p className="text-[12px] text-destructive">{submitError}</p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={createFlow.isPending}
          >
            取消
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={createFlow.isPending}>
            {createFlow.isPending ? '创建中…' : '创建流程'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/**
 * 评估节点更新请求：后端 Update DTO 的 approverType 只收 'dept_leader' | 'specified'，
 * 评估节点更新时不能带 approverType / approverUserId / enabled。
 */
interface EvaluationNodeUpdateRequest {
  name: string;
  signMode: EvaluationSignMode;
  evaluatorIds: string[];
}

type NodeSaveBody = SaveApprovalNodeRequest | EvaluationNodeUpdateRequest;

/** 节点编辑：指定审批人即「IT 评估人」等固定人选，可随时更换；顺序由列表拖拽调整 */
interface NodeDialogProps {
  open: boolean;
  flowId: string | null;
  node: ApprovalNodeDetail | null;
  /** 该流程是否已有评估节点（新增弹窗决定是否提供 IT 评估选项） */
  evaluationOnly?: boolean;
  onOpenChange: (open: boolean) => void;
}

const NodeDialog = ({
  open,
  flowId,
  node,
  evaluationOnly,
  onOpenChange,
}: NodeDialogProps) => {
  const queryClient = useQueryClient();
  const isEdit = Boolean(node);
  /** 评估节点固定链尾：编辑已有节点，或新增时选择 IT 评估类型 */
  const isEvaluationNode = isEdit && node?.nodeKind === 'evaluation';
  const saveNode = useMutation({
    mutationFn: async (body: NodeSaveBody): Promise<ApprovalNodeDetail> => {
      if (node) return updateApprovalNode(node.id, body);
      if (!flowId) throw new Error('缺少审批流程 ID');
      if (!('approverType' in body)) {
        throw new Error('新建节点缺少审批人类型');
      }
      return createApprovalNode(flowId, body);
    },
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['approvalFlows'] });
    },
  });

  const [name, setName] = useState<string>('');
  const [approverType, setApproverType] = useState<ApproverType | 'evaluation'>(
    'specified',
  );
  const [approverUserId, setApproverUserId] = useState<string>('');
  const [enabled, setEnabled] = useState<boolean>(true);
  const [evaluatorIds, setEvaluatorIds] = useState<string[]>([]);
  const moveEvaluator = (index: number, offset: -1 | 1) => {
    setEvaluatorIds(ids => {
      const next = index + offset;
      if (next < 0 || next >= ids.length) return ids;
      const ordered = [...ids];
      [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
      return ordered;
    });
  };
  const [signMode, setSignMode] = useState<EvaluationSignMode>('any');
  const [submitError, setSubmitError] = useState<string>('');
  /** 评估表单：编辑评估人配置，或新增时选择 IT 评估类型 */
  const isEvaluationForm =
    isEvaluationNode || evaluationOnly;

  useEffect(() => {
    if (!open) return;
    setName(evaluationOnly ? 'IT 评估' : node?.name ?? '');
    setApproverType(
      node && isApproverType(node.approverType) ? node.approverType : 'specified',
    );
    setApproverUserId(node?.approverUserId ?? '');
    setEnabled(node?.enabled ?? true);
    setEvaluatorIds(node?.evaluatorIds ?? []);
    setSignMode(node?.signMode ?? 'any');
    setSubmitError('');
  }, [open, node, evaluationOnly]);

  const handleSubmit = (): void => {
    setSubmitError('');
    if (name.trim().length < 2) {
      setSubmitError('请填写节点名称（至少 2 个字符）');
      return;
    }
    if (isEvaluationForm) {
      const body: NodeSaveBody = isEvaluationNode
        ? { name: name.trim(), signMode, evaluatorIds }
        : {
            name: name.trim(),
            approverType: 'evaluation',
            approverUserId: null,
            signMode,
            evaluatorIds,
          };
      saveNode.mutate(body, {
        onSuccess: () => {
          toast.success('评估人配置已保存');
          onOpenChange(false);
        },
        onError: (error: unknown) => setSubmitError(extractApiErrorMessage(error)),
      });
      return;
    }
    if (approverType === 'specified' && !approverUserId) {
      setSubmitError('「指定审批人」类型必须选择审批人');
      return;
    }
    const body: SaveApprovalNodeRequest = {
      name: name.trim(),
      approverType,
      approverUserId: approverType === 'specified' ? approverUserId : null,
      enabled,
    };
    saveNode.mutate(body, {
      onSuccess: () => {
        toast.success(isEdit ? '审批节点已更新' : '审批节点已创建');
        onOpenChange(false);
      },
      onError: (error: unknown) => setSubmitError(extractApiErrorMessage(error)),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEvaluationForm
              ? isEdit
                ? '编辑评估节点'
                : '设置评估人'
              : isEdit
                ? '编辑审批节点'
                : '新增审批节点'}
          </DialogTitle>
          <DialogDescription>
            {isEvaluationForm
              ? '建立审批链时锁定评估人、签批模式和顺序。调整仅影响之后建立的审批链。'
              : '指定审批人按配置顺序处理，IT 评估请在「评估人配置」中维护。'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div hidden={isEvaluationForm} className="space-y-1.5">
            <Label htmlFor="approval-node-name">节点名称</Label>
            <Input
              id="approval-node-name"
              value={name}
              maxLength={100}
              placeholder="例如：业务复核"
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setName(event.target.value)
              }
            />
          </div>

          {isEvaluationForm ? (
            <>
              <div className="space-y-1.5">
                <Label>评估人</Label>
                <UserSelect
                  multiple
                  value={evaluatorIds}
                  onChange={(ids: string[]) => setEvaluatorIds([...new Set(ids)])}
                  placeholder="选择评估人，可多选"
                />
                {!evaluatorIds.length && <p className="text-[12px] text-muted-foreground">
                  未选择评估人，默认由数字化运营部负责人评估。
                </p>}
              </div>

              <div className="space-y-1.5">
                <Label id="evaluation-mode-label">签批模式</Label>
                <RadioGroup
                  aria-labelledby="evaluation-mode-label"
                  value={signMode}
                  onValueChange={(value: string) => {
                    const next: EvaluationSignMode | undefined =
                      EVALUATION_SIGN_MODES.find(
                        (item: EvaluationSignMode) => item === value,
                      );
                    if (next) setSignMode(next);
                  }}
                >
                  {EVALUATION_SIGN_MODES.map((mode: EvaluationSignMode) => (
                    <div key={mode} className="flex items-center gap-2">
                      <RadioGroupItem
                        value={mode}
                        id={`evaluation-sign-mode-${mode}`}
                      />
                      <Label
                        htmlFor={`evaluation-sign-mode-${mode}`}
                        className="text-[13px] font-normal"
                      >
                        {EVALUATION_SIGN_MODE_LABELS[mode]}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
                <p className="rounded-md bg-secondary p-2.5 text-xs leading-relaxed" aria-live="polite">
                  {SIGN_MODE_RULE[signMode]}
                </p>
              </div>
              {signMode === 'all' && evaluatorIds.length > 1 && (
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">方案采用顺序</p>
                  <p className="text-xs text-muted-foreground">
                    第 1 位优先。所有人可同时评估，提交先后不影响排名。
                  </p>
                  <ol className="divide-y divide-border rounded-md border border-border">
                    {evaluatorIds.map((id, index) => (
                      <li key={id} className="flex items-center gap-2 px-2 py-1">
                        <span className="tnum w-5 shrink-0 text-center text-sm font-medium text-violet">{index + 1}</span>
                        <UserDisplay className="min-w-0 flex-1" value={[id]} size="small" />
                        <div className="flex shrink-0 gap-1">
                          <Button type="button" variant="ghost" size="sm" className="px-2"
                            aria-label={`上移第 ${index + 1} 位评估人`} disabled={index === 0 || saveNode.isPending}
                            onClick={() => moveEvaluator(index, -1)}>上移</Button>
                          <Button type="button" variant="ghost" size="sm" className="px-2"
                            aria-label={`下移第 ${index + 1} 位评估人`} disabled={index === evaluatorIds.length - 1 || saveNode.isPending}
                            onClick={() => moveEvaluator(index, 1)}>下移</Button>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="approval-node-type">节点类型</Label>
                <Select
                  value={approverType}
                  onValueChange={(value: string) => {
                    const next: ApproverType | 'evaluation' | undefined =
                      value === 'evaluation'
                        ? 'evaluation'
                        : APPROVER_TYPES.find(
                            (item: ApproverType) => item === value,
                          );
                    if (next) setApproverType(next);
                  }}
                >
                  <SelectTrigger id="approval-node-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {APPROVER_TYPES.map((type: ApproverType) => (
                      <SelectItem key={type} value={type}>
                        {APPROVER_TYPE_LABELS[type]}
                      </SelectItem>
                    ))}

                  </SelectContent>
                </Select>
              </div>

              {approverType === 'specified' ? (
                <div className="space-y-1.5">
                  <Label>指定审批人</Label>
                  <UserSelect
                    value={approverUserId || null}
                    onChange={(value: string | null) =>
                      setApproverUserId(value ?? '')
                    }
                    placeholder="请选择审批人"
                  />
                </div>
              ) : (
                <p className="rounded-sm border border-border bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
                  按需求所属部门的负责人匹配；小部门未配置负责人时自动使用所属大部门负责人。
                </p>
              )}

              <div className="flex items-center justify-between rounded-sm border border-input bg-secondary/40 px-3 py-2.5">
                <div>
                  <Label htmlFor="approval-node-enabled">启用该节点</Label>
                  <p className="text-[12px] text-muted-foreground">
                    停用后新提交流程会跳过该节点，已生成的审批任务不受影响
                  </p>
                </div>
                <Switch
                  id="approval-node-enabled"
                  checked={enabled}
                  onCheckedChange={setEnabled}
                  aria-label="启用该节点"
                />
              </div>
            </>
          )}

          {submitError ? (
            <p className="text-[12px] text-destructive">{submitError}</p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saveNode.isPending}
          >
            取消
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={saveNode.isPending}>
            {saveNode.isPending ? '保存中…' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** 审批流配置：分类+优先级 → 节点序列，节点审批人可随时更换（IT 评估人） */
function Simulation({flow}: {flow: ApprovalFlowDetail}) {
  const [person, setPerson] = useState<string | null>(null);
  const simulation = useMutation({
    mutationFn: (submitter: string) => apiRequest<ResolveFirstNodeResult>({
      url: '/api/approvals/simulate', method: 'GET',
      params: {submitter, categoryId: flow.categoryId ?? undefined, priority: flow.priority ?? undefined},
    }),
  });
  return <details className="px-5 py-2 text-sm">
    <summary className="cursor-pointer text-primary">模拟审批 · 仅预览，不发送消息</summary>
    <div className="my-3 flex flex-wrap gap-2">
      <UserSelect value={person} onChange={id => {setPerson(id);simulation.reset();}} placeholder="选择需求提交人" />
      <Button disabled={!person || simulation.isPending} onClick={() => person && simulation.mutate(person)}>开始模拟</Button>
    </div>
    {simulation.isError && <p>模拟失败，请核对审批流和应用权限。</p>}
    {simulation.data && <ApproverField {...simulation.data} resolving={false} />}
  </details>;
}

const ApprovalsTab = ({ evaluationOnly = false }: {evaluationOnly?: boolean}) => {
  const queryClient = useQueryClient();
  const flowsQuery = useQuery<ApprovalFlowDetail[]>({
    queryKey: ['approvalFlows'],
    queryFn: getApprovalFlows,
  });

  const invalidateFlows = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['approvalFlows'] });
  };

  const updateFlow = useMutation({
    mutationFn: (params: { id: string; enabled: boolean }) =>
      updateApprovalFlow(params.id, { enabled: params.enabled }),
    retry: false,
    onSuccess: invalidateFlows,
  });
  const updateNode = useMutation({
    mutationFn: (params: { id: string; enabled: boolean }) =>
      updateApprovalNode(params.id, { enabled: params.enabled }),
    retry: false,
    onSuccess: invalidateFlows,
  });
  const removeFlow = useMutation({
    mutationFn: (id: string) => deleteApprovalFlow(id),
    retry: false,
    onSuccess: invalidateFlows,
  });
  const removeNode = useMutation({
    mutationFn: (id: string) => deleteApprovalNode(id),
    retry: false,
    onSuccess: invalidateFlows,
  });

  const reorderNodes = useMutation({
    mutationFn: (params: { flowId: string; nodeIds: string[] }) =>
      reorderApprovalNodes(params.flowId, { nodeIds: params.nodeIds }),
    retry: false,
    onSuccess: invalidateFlows,
  });

  const [createFlowOpen, setCreateFlowOpen] = useState<boolean>(false);
  const [nodeDialogOpen, setNodeDialogOpen] = useState<boolean>(false);
  const [nodeFlowId, setNodeFlowId] = useState<string | null>(null);
  const [editingNode, setEditingNode] = useState<ApprovalNodeDetail | null>(null);

  const [pendingDeleteFlow, setPendingDeleteFlow] = useState<ApprovalFlowDetail | null>(
    null,
  );
  const [pendingDeleteNode, setPendingDeleteNode] = useState<{
    node: ApprovalNodeDetail;
    flowName: string;
  } | null>(null);

  const flows = useMemo<ApprovalFlowDetail[]>(() => flowsQuery.data ?? [], [
    flowsQuery.data,
  ]);

  /** 拖拽排序状态：正在拖拽的节点 + 当前插入位置指示 */
  const [dragNode, setDragNode] = useState<{
    flowId: string;
    nodeId: string;
  } | null>(null);
  const [dropIndex, setDropIndex] = useState<{
    flowId: string;
    index: number;
  } | null>(null);

  const clearDragState = (): void => {
    setDragNode(null);
    setDropIndex(null);
  };

  const openNodeDialog = (
    flow: ApprovalFlowDetail,
    node: ApprovalNodeDetail | null,
  ): void => {
    setNodeFlowId(flow.id);
    setEditingNode(node);

    setNodeDialogOpen(true);
  };

  const handleToggleFlow = (flow: ApprovalFlowDetail, enabled: boolean): void => {
    updateFlow.mutate(
      { id: flow.id, enabled },
      {
        onSuccess: () => toast.success(enabled ? '流程已启用' : '流程已停用'),
        onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
      },
    );
  };

  const handleToggleNode = (node: ApprovalNodeDetail, enabled: boolean): void => {
    updateNode.mutate(
      { id: node.id, enabled },
      {
        onSuccess: () => toast.success(enabled ? '节点已启用' : '节点已停用'),
        onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
      },
    );
  };

  const handleDeleteFlow = (): void => {
    if (!pendingDeleteFlow) return;
    removeFlow.mutate(pendingDeleteFlow.id, {
      onSuccess: () => {
        toast.success('审批流程已删除');
        setPendingDeleteFlow(null);
      },
      onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
    });
  };

  const handleDeleteNode = (): void => {
    if (!pendingDeleteNode) return;
    removeNode.mutate(pendingDeleteNode.node.id, {
      onSuccess: () => {
        toast.success('审批节点已删除');
        setPendingDeleteNode(null);
      },
      onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
    });
  };

  const handleNodeDragStart = (
    flow: ApprovalFlowDetail,
    node: ApprovalNodeDetail,
    event: React.DragEvent<HTMLLIElement>,
  ): void => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', node.id);
    setDragNode({ flowId: flow.id, nodeId: node.id });
  };

  /** 插入位置不能超过评估节点（评估固定末尾） */
  const handleNodeDragOver = (
    flow: ApprovalFlowDetail,
    index: number,
    event: React.DragEvent<HTMLLIElement>,
  ): void => {
    if (!dragNode || dragNode.flowId !== flow.id) return;
    event.preventDefault();
    const rect: DOMRect = event.currentTarget.getBoundingClientRect();
    const insertAfter: boolean = event.clientY > rect.top + rect.height / 2;
    let next: number = index + (insertAfter ? 1 : 0);
    setDropIndex({ flowId: flow.id, index: next });
  };

  const handleNodeDrop = (
    flow: ApprovalFlowDetail,
    event: React.DragEvent<HTMLLIElement>,
  ): void => {
    event.preventDefault();
    const dragState = dragNode;
    const dropState = dropIndex;
    clearDragState();
    if (!dragState || dragState.flowId !== flow.id || !dropState) return;

    const fromIndex: number = flow.nodes.findIndex(
      (item: ApprovalNodeDetail): boolean => item.id === dragState.nodeId,
    );
    if (fromIndex < 0) return;
    if (dropState.index === fromIndex || dropState.index === fromIndex + 1) return;

    const nodes: ApprovalNodeDetail[] = [...flow.nodes];
    const [moved] = nodes.splice(fromIndex, 1);
    const insertAt: number =
      dropState.index > fromIndex ? dropState.index - 1 : dropState.index;
    nodes.splice(insertAt, 0, moved);
    const reordered: ApprovalNodeDetail[] = nodes.map(
      (item: ApprovalNodeDetail, index: number): ApprovalNodeDetail => ({
        ...item,
        nodeOrder: index + 1,
      }),
    );

    // 乐观更新：拖拽落手即重排，失败时回滚
    queryClient.setQueryData<ApprovalFlowDetail[]>(['approvalFlows'], (
      old: ApprovalFlowDetail[] | undefined,
    ) =>
      old
        ? old.map((item: ApprovalFlowDetail): ApprovalFlowDetail =>
            item.id === flow.id ? { ...item, nodes: reordered } : item,
          )
        : old,
    );

    reorderNodes.mutate(
      { flowId: flow.id, nodeIds: reordered.map((item: ApprovalNodeDetail) => item.id) },
      {
        onSuccess: () => toast.success('节点顺序已更新'),
        onError: (error: unknown) => {
          toast.error(extractApiErrorMessage(error));
          invalidateFlows();
        },
      },
    );
  };

  if (evaluationOnly) return (
    <>
      <SectionCard title="IT 评估人配置"
        description="所有需求在业务审批结束后进入 IT 评估。优先使用匹配分类和优先级的设置，未配置时依次匹配上级分类、通用设置，最后由数字化运营部负责人评估。">
        {flowsQuery.isLoading && <SectionSkeleton rows={3} />}
        {flowsQuery.isError && <p role="alert">加载失败，请刷新重试。</p>}
        <div className="divide-y rounded-lg border">
          {flows.map(flow => {
            const policy = flow.evaluation;
            return <div key={flow.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 space-y-2">
                <p className="font-medium">{scopeLabel(flow)} · {priorityLabel(flow.priority)}{flow.enabled ? '' : '（已停用）'}</p>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  {policy && <span className="rounded bg-secondary px-2 py-1 text-xs text-violet" title={SIGN_MODE_RULE[policy.signMode]}>
                    {SIGN_MODE_NAME[policy.signMode]} · {policy.signMode === 'all' ? '全员提交' : '首个有效提交生效'}
                  </span>}
                  {policy?.evaluatorIds.length ? (
                    policy.signMode === 'all' && policy.evaluatorIds.length > 1
                      ? policy.evaluatorIds.map((id, index) => (
                        <span key={id} className="inline-flex items-center gap-1">
                          <span className="tnum text-xs">{index + 1}.</span>
                          <UserDisplay value={[id]} size="small" />
                        </span>
                      ))
                      : <UserDisplay value={policy.evaluatorIds} size="small" />
                  ) :
                    policy || (!flow.categoryId && !flow.priority) ? '数字化运营部负责人' : '继承匹配范围的评估设置'}
                </div>
              </div>
              <Button variant="outline" onClick={() => openNodeDialog(flow, policy ?? null)}>
                {policy ? '编辑评估人' : '设置评估人'}
              </Button>
            </div>;
          })}
        </div>
      </SectionCard>
      <NodeDialog open={nodeDialogOpen} flowId={nodeFlowId} node={editingNode}
        evaluationOnly onOpenChange={setNodeDialogOpen} />
    </>
  );
  return (
    <>
      <SectionCard
        title="审批流程"
        description="直属上级 → 一级部门负责人 → 自定义审批。本人和重复审批自动跳过。业务审批结束后统一进入 IT 评估，请在「评估人配置」中维护。"
        action={
          <Button onClick={() => setCreateFlowOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            新建流程
          </Button>
        }
      >
        {flowsQuery.isLoading ? (
          <SectionSkeleton rows={4} />
        ) : flows.length === 0 ? (
          <SectionEmpty
            icon={Workflow}
            title="尚未配置审批流程"
            description="新建流程并添加审批节点后，新提交的需求才会按节点流转"
          />
        ) : (
          <div>
            {flows.map((flow: ApprovalFlowDetail) => {
              const isTogglingFlow =
                updateFlow.isPending && updateFlow.variables?.id === flow.id;
              return (
                <div
                  key={flow.id}
                  className="border-b border-border last:border-b-0"
                >
                  {flow.enabled && <Simulation flow={flow} />}
                  <div className="flex flex-wrap items-center gap-3 bg-secondary/40 px-5 py-3.5">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="truncate text-[13px] font-semibold">
                        {scopeLabel(flow)}
                      </span>
                      <span className="rounded-[4px] bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {priorityLabel(flow.priority)}
                      </span>
                      <span className="tnum text-[12px] text-muted-foreground">
                        {flow.nodes.length} 个节点
                      </span>
                      {flow.enabled ? null : (
                        <span className="rounded-[4px] bg-destructive/10 px-1.5 py-0.5 text-[11px] text-destructive">
                          已停用
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] text-muted-foreground">启用</span>
                      <Switch
                        checked={flow.enabled}
                        onCheckedChange={(checked: boolean) =>
                          handleToggleFlow(flow, checked)
                        }
                        disabled={isTogglingFlow}
                        aria-label={`启用 ${scopeLabel(flow)} ${priorityLabel(flow.priority)} 流程`}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openNodeDialog(flow, null)}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        新增节点
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setPendingDeleteFlow(flow)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        删除流程
                      </Button>
                    </div>
                  </div>

                  {flow.nodes.length === 0 ? (
                    <p className="px-5 py-4 text-[12px] text-muted-foreground">
                      仅使用直属上级和一级部门负责人审批，没有额外审批人。
                    </p>
                  ) : (
                    <ul className="divide-y">
                      {flow.nodes.map((node: ApprovalNodeDetail, index: number) => {
                        const isTogglingNode =
                          updateNode.isPending &&
                          updateNode.variables?.id === node.id;
                        /** 评估节点：固定流程末端，不可删除、不可停用、不可拖拽 */
                        const isEvaluationNode = node.nodeKind === 'evaluation';
                        const approverTypeLabel: string = isApproverType(
                          node.approverType,
                        )
                          ? APPROVER_TYPE_LABELS[node.approverType]
                          : APPROVAL_NODE_KIND_LABELS.evaluation;
                        const fromIndex: number = dragNode
                          ? flow.nodes.findIndex(
                              (item: ApprovalNodeDetail): boolean =>
                                item.id === dragNode.nodeId,
                            )
                          : -1;
                        const isDragging: boolean =
                          dragNode?.flowId === flow.id &&
                          dragNode.nodeId === node.id;
                        const showIndicatorBefore: boolean =
                          dragNode?.flowId === flow.id &&
                          dropIndex?.flowId === flow.id &&
                          dropIndex.index === index &&
                          index !== fromIndex &&
                          index !== fromIndex + 1;
                        return (
                          <li
                            key={node.id}
                            draggable={!isEvaluationNode}
                            onDragStart={(event: React.DragEvent<HTMLLIElement>) =>
                              handleNodeDragStart(flow, node, event)
                            }
                            onDragOver={(event: React.DragEvent<HTMLLIElement>) =>
                              handleNodeDragOver(flow, index, event)
                            }
                            onDrop={(event: React.DragEvent<HTMLLIElement>) =>
                              handleNodeDrop(flow, event)
                            }
                            onDragEnd={clearDragState}
                            className={`relative flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-accent/60 ${
                              isDragging ? 'opacity-40' : ''
                            }`}
                          >
                            {showIndicatorBefore ? (
                              <span
                                className="absolute inset-x-0 top-0 z-10 h-0.5 rounded-full bg-primary"
                                aria-hidden="true"
                              />
                            ) : null}
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={
                                  isEvaluationNode
                                    ? 'cursor-not-allowed text-muted-foreground/40'
                                    : 'cursor-grab text-muted-foreground/70 active:cursor-grabbing'
                                }
                                title={
                                  isEvaluationNode
                                    ? '评估节点固定在流程末端'
                                    : '拖拽调整节点顺序'
                                }
                              >
                                <GripVertical className="size-4" aria-hidden="true" />
                              </span>
                              <span
                                className={`tnum flex size-6 items-center justify-center rounded-full text-[12px] font-semibold ${
                                  isEvaluationNode
                                    ? 'bg-muted text-muted-foreground'
                                    : 'bg-primary/10 text-violet'
                                }`}
                              >
                                {index + 1}
                              </span>
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-[13px] font-medium">
                                  {node.name}
                                </p>
                                {isEvaluationNode ? (
                                  <Badge
                                    variant="secondary"
                                    className="rounded-[4px] px-1.5 text-[11px]"
                                  >
                                    评估
                                  </Badge>
                                ) : null}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                                {isEvaluationNode ? (
                                  <>
                                    <span className="tnum">
                                      {node.evaluatorIds.length > 0
                                        ? `${node.evaluatorIds.length} 位评估人`
                                        : '默认数字化运营部负责人'}
                                    </span>
                                    <span>
                                      {SIGN_MODE_NAME[node.signMode]}
                                    </span>
                                    {node.evaluatorIds.length > 0 ? (
                                      <UserDisplay
                                        value={node.evaluatorIds}
                                        size="small"
                                      />
                                    ) : null}
                                  </>
                                ) : (
                                  <>
                                    <span>{approverTypeLabel}</span>
                                    {node.approverType === 'specified' &&
                                    node.approverUserId ? (
                                      <UserDisplay
                                        value={[node.approverUserId]}
                                        size="small"
                                      />
                                    ) : node.approverType === 'dept_leader' ? (
                                      <span>按提交人飞书组织关系</span>
                                    ) : (
                                      <span className="text-destructive">
                                        未指定审批人
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[12px] text-muted-foreground">
                                {isEvaluationNode
                                  ? '固定启用'
                                  : node.enabled
                                    ? '已启用'
                                    : '已停用'}
                              </span>
                              <Switch
                                checked={node.enabled}
                                onCheckedChange={(checked: boolean) =>
                                  handleToggleNode(node, checked)
                                }
                                disabled={isEvaluationNode || isTogglingNode}
                                aria-label={`启用节点 ${node.name}`}
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openNodeDialog(flow, node)}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                编辑
                              </Button>
                              {isEvaluationNode ? null : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-destructive hover:text-destructive"
                                  onClick={() =>
                                    setPendingDeleteNode({
                                      node,
                                      flowName: `${scopeLabel(flow)} · ${priorityLabel(flow.priority)}`,
                                    })
                                  }
                                >
                                  <Trash2
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                  删除
                                </Button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      <CreateFlowDialog open={createFlowOpen} onOpenChange={setCreateFlowOpen} />

      <NodeDialog
        open={nodeDialogOpen}
        flowId={nodeFlowId}
        node={editingNode}
        evaluationOnly={evaluationOnly}
        onOpenChange={setNodeDialogOpen}
      />

      <AlertDialog
        open={Boolean(pendingDeleteFlow)}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingDeleteFlow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除审批流程</AlertDialogTitle>
            <AlertDialogDescription>
              将删除「{pendingDeleteFlow ? scopeLabel(pendingDeleteFlow) : ''} ·{' '}
              {pendingDeleteFlow ? priorityLabel(pendingDeleteFlow.priority) : ''}
              」及其全部审批节点和该范围的评估设置。已生成的任务不受影响。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeFlow.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={removeFlow.isPending}
              onClick={(event) => {
                event.preventDefault();
                handleDeleteFlow();
              }}
            >
              {removeFlow.isPending ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(pendingDeleteNode)}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingDeleteNode(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除审批节点</AlertDialogTitle>
            <AlertDialogDescription>
              将从「{pendingDeleteNode?.flowName ?? ''}」中删除节点「
              {pendingDeleteNode?.node.name ?? ''}」；已生成的审批任务不受影响。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeNode.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={removeNode.isPending}
              onClick={(event) => {
                event.preventDefault();
                handleDeleteNode();
              }}
            >
              {removeNode.isPending ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default ApprovalsTab;
