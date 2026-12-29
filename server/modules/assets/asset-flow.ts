import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { businessSteps, type Reporting } from '../approvals/reporting';
import {
  stepLabels,
  assetTotal,
  type AssetStep,
  type AssetSettings,
  type AssetStatus,
  type AssetWorkflow,
  type AssetAction,
  type AssetEvent,
  type AssetForm,
  type AssetType,
} from '@shared/assets';

type State = {
  status: AssetStatus;
  handler: string | null;
  participants: string[];
  copied: string[];
  workflow: AssetWorkflow;
};
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

export function assetSteps(
  type: AssetType,
  settings: AssetSettings,
  owner: string,
  org: Reporting,
  cc: Record<string, string[]> = {},
): AssetStep[] {
  const labels = stepLabels(type, settings.extra);
  if (Object.keys(cc).some((id) => !labels.some((label) => label.key === id)))
    throw new ConflictException('抄送节点已变更，请刷新流程');
  const business = businessSteps(owner, org, []);
  return labels.map(({ key: id, title }, i) => {
    const base = { key: id, title, cc: union(settings.cc[id] ?? [], cc[id] ?? []) };
    if (id === 'start' || id === 'accept') return { ...base, kind: id, user: owner };
    if (id === 'execute') return { ...base, kind: 'execute', user: settings.executor };
    if (i < 3) {
      const node = business[i - 1];
      return { ...base, kind: 'approval', user: node.id ?? null, skip: node.reason };
    }
    const reviewer = id === 'check' ? settings.reviewer : settings.extra[i - 4].user;
    // A specialist review is mandatory even when the applicant is the configured reviewer.
    return { ...base, kind: 'approval', user: reviewer === owner ? null : reviewer };
  });
}

function move(state: State, by: string, at: string) {
  const flow = state.workflow;
  while (flow.steps[flow.current]?.skip) {
    const step = flow.steps[flow.current++];
    flow.history.push({ by, at, step: step.title, result: '自动跳过', note: step.skip!, cc: [] });
  }
  const step = flow.steps[flow.current];
  state.handler = step?.user ?? null;
  state.status = !step
    ? 'closed'
    : !step.user
      ? 'assign'
      : step.kind === 'execute'
        ? 'execute'
        : step.kind === 'accept'
          ? 'accept'
          : 'approval';
  if (state.handler) state.participants = union(state.participants, [state.handler]);
}

export function startAsset(
  owner: string,
  department: string,
  form: AssetForm,
  steps: AssetStep[],
  routeVersion: number,
): State {
  const at = new Date().toISOString();
  const start = steps[0];
  const state: State = {
    status: 'approval',
    handler: null,
    participants: [owner],
    copied: start.cc,
    workflow: {
      department,
      total: assetTotal(form),
      steps,
      current: 1,
      routeVersion,
      history: [{ at, by: owner, step: start.title, result: '已提交', note: '', cc: start.cc }],
    },
  };
  move(state, owner, at);
  return state;
}

export function applyAction(
  current: State & { applicant: string; form: AssetForm; version: number },
  by: string,
  admin: boolean,
  command: AssetAction,
): State {
  if (current.version !== command.version) throw new ConflictException('单据已有更新，请刷新后操作');
  const { status, handler, participants, copied, workflow, applicant, form } = current;
  const state: State = { status, handler, participants, copied, workflow: structuredClone(workflow) };
  const flow = state.workflow;
  const step = flow.steps[flow.current];
  const { action, note, amount, receipts, user } = command;
  const at = new Date().toISOString();
  const event: AssetEvent = { by, at, step: step?.title ?? '报账凭证', result: '', note, cc: [] };
  const denied = () => {
    throw new ForbiddenException('当前节点无此操作权限');
  };
  if (action === 'receipt') {
    if (
      !form.buy ||
      !['accept', 'closed'].includes(status) ||
      !(admin || by === applicant || flow.steps.find((s) => s.kind === 'execute')?.user === by)
    )
      denied();
    if (!receipts?.length) throw new BadRequestException('请上传报账凭证');
    event.step = '报账凭证';
    event.result = '已补充';
    event.receipts = receipts;
  } else if (action === 'cancel') {
    if (
      by !== applicant ||
      !(status === 'approval' || (status === 'assign' && step.kind === 'approval'))
    )
      denied();
    event.result = '已撤回';
    state.status = 'cancelled';
    state.handler = null;
  } else if (action === 'assign') {
    if (!admin || status !== 'assign' || !user)
      throw new ForbiddenException('仅管理员可为待指派节点指定处理人');
    if (user === applicant && step.kind === 'approval')
      throw new BadRequestException('不能由申请人审批本人申请');
    step.user = user;
    event.result = '已指派';
    event.assignedTo = user;
    move(state, by, at);
  } else {
    if (
      handler !== by ||
      !step ||
      step.user !== by ||
      !['approval', 'execute', 'accept'].includes(status)
    )
      denied();
    if (action === 'reject' || action === 'return') {
      if (!note) throw new BadRequestException('请说明原因');
      if (action === 'reject') {
        if (status !== 'approval' && status !== 'execute') denied();
        event.result = status === 'execute' ? '退回重新申请' : '已驳回';
        state.handler = null;
        state.status = 'rejected';
      } else {
        if (status !== 'accept') denied();
        event.result = '验收退回';
        flow.current--;
        move(state, by, at);
      }
    } else {
      if (status === 'approval' && action === 'approve' && by !== applicant) event.result = '已通过';
      else if (status === 'execute' && action === 'execute') {
        if (!note) throw new BadRequestException('请填写执行记录，如资产编号或订单编号');
        if (form.buy) {
          if (!amount || amount > flow.total)
            throw new BadRequestException('请填写实际金额，超出预算须重新申请');
          event.amount = amount;
          event.receipts = receipts;
        }
        event.result = form.buy ? '采购完成' : '已调拨';
      } else if (status === 'accept' && action === 'accept' && by === applicant) event.result = '已验收';
      else denied();
      event.cc = step.cc;
      state.copied = union(state.copied, event.cc);
      flow.history.push(event);
      flow.current++;
      move(state, by, at);
      return state;
    }
  }
  flow.history.push(event);
  return state;
}

export function allowAssetDelivery(origin: string) {
  return (
    origin === process.env.APP_PUBLIC_ORIGIN &&
    process.env.NODE_ENV === 'production' &&
    process.env.ASSET_NOTIFICATIONS === 'enabled'
  );
}
