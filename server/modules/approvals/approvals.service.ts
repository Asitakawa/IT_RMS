import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuthNPaasService,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq, inArray, max, ne, or } from 'drizzle-orm';
import {
  approvalFlows,
  approvalNodes,
  approvalTasks,
  demandCategories,
  demands,
  departments,
  deptLeaders,
} from '@server/database/schema';
import { isCurrentPendingNode } from '@server/common/approval-current-node';
import { isAdminRoles } from '@server/common/demand-visibility';
import { writeDemandStatusLog } from '@server/common/demand-status-log';
import {
  releaseQueuedDemands,
  shouldEnqueueForEvaluation,
} from '@server/common/queue-release';
import { resolveUserNames } from '@server/common/user-names';
import { loadDemandSummary } from '@server/common/demand-summary';
import {
  resolveDeptLeader,
  type DepartmentRow,
  type DeptLeaderRow,
} from '@server/common/dept-leader-resolver';
import {
  DEMAND_PRIORITY_LABELS,
  DEMAND_STATUS_LABELS,
  isApprovalTaskStatus,
  isApproverType,
  isDemandPriority,
  isDemandStatus,
  isEvaluationConclusion,
} from '@shared/api.interface';
import type {
  ApprovalTaskStatus,
  ApproverType,
  DemandStatus,
  DemandSummary,
  MyApprovalsResult,
  MyApprovalTask,
  ResolveFirstNodeResult,
} from '@shared/api.interface';
import { FeishuService } from '../feishu/feishu.service';
import { businessSteps, reporting } from './reporting';
import { NotifyService } from '../notify/notify.service';
import type {
  ApprovalActDto,
  ApprovalTransferDto,
  InterveneDto,
} from './approvals.dto';

type ApprovalTaskRow = typeof approvalTasks.$inferSelect;
type DemandRow = typeof demands.$inferSelect;
type TxClient = Parameters<Parameters<PostgresJsDatabase['transaction']>[0]>[0];

/** 默认评估人兜底部门名（该名在部门树中全局唯一） */
const DEFAULT_EVALUATOR_DEPARTMENT_NAME = '数字化运营部';

interface MatchedFlowNode {
  nodeOrder: number;
  nodeName: string;
  approverType: string;
  approverUserId: string | null;
  nodeKind: string;
  signMode: string;
  evaluatorUsers: string[] | null;
}

interface MatchedFlow {
  evaluationScopes: string[];
  flowId: string;
  flowName: string;
  nodes: MatchedFlowNode[];
}

/** 运行时审批链：提交/编辑时解析，一次性生成全部节点任务；评估节点展开为 N 个同序任务 */
export interface ApprovalChainNode {
  skip?: string;
  /** 同一评估节点内的配置顺序，任务转交后沿用原位次。 */
  evaluationPayload?: { evaluatorOrder: number };
  nodeOrder: number;
  nodeName: string;
  approverType: ApproverType | 'evaluation';
  approverUserId: string;
  signMode: 'any' | 'all';
}

export interface ApprovalChain {
  flowName: string;
  /** 组织关系缺失时需管理员补齐 */
  pendingAssignment: boolean;
  nodes: ApprovalChainNode[];
  warning?: string;
}

interface CallerContext {
  userId: string;
  origin: string;
  /** 当前操作人平台角色（canArchive 判定用） */
  roles?: string[];
}

@Injectable()
export class ApprovalsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly notify: NotifyService,
    private readonly authService: AuthNPaasService,
    private readonly feishu: FeishuService,
  ) {}

  async previewFirstNode(params: {
    categoryId: string | null; priority: string | null; submitter: string;
  }): Promise<ResolveFirstNodeResult> {
    const chain = await this.resolveApprovalChain({ ...params, preview: true });
    const first = chain.nodes.find(n => !n.skip);
    return {
      flowName: chain.flowName, warning: chain.warning,
      approverId: first?.approverUserId || null,
      firstNodeApproverType: first && first.approverType !== 'evaluation' ? first.approverType : null,
      nodes: chain.nodes.map(n => ({
        nodeName: n.nodeName, approverType: n.approverType, approverUserId: n.approverUserId || null,
        nodeKind: n.approverType === 'evaluation' ? 'evaluation' : 'approval',
        signMode: n.signMode, skip: n.skip,
        evaluatorIds: n.approverType === 'evaluation' ? [n.approverUserId] : [],
      })),
    };
  }

  async resolveApprovalChain(params: {
    categoryId: string | null; priority: string | null; submitter: string;
    preview?: boolean; evaluationOnly?: boolean; manual?: {manager: string; head?: string};
  }): Promise<ApprovalChain> {
    const flow = await this.matchApprovalFlow(params.categoryId, params.priority);
    if (!flow) throw new BadRequestException('没有可用的审批流程，请联系管理员');
    if (params.evaluationOnly) return {flowName: flow.flowName, pendingAssignment: false,
      nodes: await this.evaluationPlan(flow, 1)};
    const org = await reporting(params.submitter, this.authService, this.feishu);
    // Only trust the synced top-level department reached from the submitter's own Feishu IDs.
    if (!org.highest && !org.head && org.path?.length) {
      const rows = await this.db.select({ id: departments.id, parent: departments.parentId,
        open: departments.openDepartmentId, name: departments.name }).from(departments)
        .where(eq(departments.enabled, true));
      const anchor = rows.find(r => r.open && r.open === org.topId) ??
        (!org.topId ? rows.find(r => r.open && org.path?.includes(r.open)) : undefined);
      const top = anchor?.parent ? rows.find(r => r.id === anchor.parent) : anchor;
      if (top?.open && !top.parent && (!org.topId || org.topId === top.open)) {
        org.head = await this.findDeptLeader(top.id) ?? undefined;
        org.department = top.name;
        if (!org.head && org.manager) org.warning = top.name + '：请在部门架构配置一级部门负责人';
      }
    }
    const manual = params.manual;
    if (manual && !org.highest) {
      if (!org.manager) org.manager = manual.manager.trim();
      if (!org.head) org.head = manual.head?.trim();
      if (!org.manager || !org.head || org.manager === params.submitter || manual.head === params.submitter)
        throw new BadRequestException('请补齐直属上级和一级部门负责人，不可指派提交人本人');
    }
    const fixed = flow.nodes.filter(n => n.nodeKind !== 'evaluation' && n.approverType === 'specified')
      .map(n => {
        if (!n.approverUserId) throw new BadRequestException('指定审批人为空，请修正流程');
        return { name: n.nodeName, id: n.approverUserId };
      });
    const steps = businessSteps(params.submitter, org, fixed);
    const nodes: ApprovalChainNode[] = steps.map((s, i) => ({
      nodeOrder: i + 1, nodeName: s.name, approverType: i < 2 ? 'dept_leader' : 'specified',
      approverUserId: s.id ?? '', skip: s.reason, signMode: 'any',
    }));
    const missing = nodes.some(n => !n.approverUserId);
    let issue: string | undefined;
    // Snapshot the independent evaluation policy with the approval tasks so that
    // a pre-upgrade runtime can still activate it. Demand status gates the inbox
    // and evaluation actions until the business approvals finish.
    if (!missing || params.preview) {
      try {
        nodes.push(...await this.evaluationPlan(flow, steps.length + 1));
      } catch (error) {
        if (!params.preview) throw error;
        issue = '未能解析 IT 评估人，请核对评估人配置';
      }
    }
    return { flowName: flow.flowName, pendingAssignment: missing,
      warning: issue ?? (missing ? org.warning ?? '组织关系缺失，需管理员指派' : undefined),
      nodes: missing && !params.preview ? [] : nodes };
  }

  // Legacy evaluation rows store policy only. Approval order never controls evaluation.
  private async evaluationPlan(flow: MatchedFlow, order: number, reader: Pick<TxClient, "select"> = this.db): Promise<ApprovalChainNode[]> {
    const policies = await reader.select({
      scope: approvalNodes.flowId, ids: approvalNodes.evaluatorUsers, mode: approvalNodes.signMode,
    }).from(approvalNodes).where(and(
      inArray(approvalNodes.flowId, flow.evaluationScopes),
      eq(approvalNodes.nodeKind, 'evaluation'), eq(approvalNodes.enabled, true),
    ));
    const policy = flow.evaluationScopes.map(id => policies.find(p => p.scope === id)).find(Boolean);
    const users = [...new Set(policy?.ids?.length ? policy.ids : await this.resolveDefaultEvaluators(reader))];
    if (!users.length) throw new BadRequestException('没有可用的 IT 评估人，请在后台「评估人配置」中设置后重试');
    return users.map((id, index) => ({
      nodeOrder: order, nodeName: 'IT 评估', approverType: 'evaluation',
      approverUserId: id, signMode: policy?.mode === 'all' ? 'all' : 'any',
      evaluationPayload: { evaluatorOrder: index + 1 },
    }));
  }

  private async enterEvaluation(tx: TxClient, demand: DemandRow): Promise<ApprovalTaskRow[]> {
    const [last] = await tx.select({order: max(approvalTasks.nodeOrder)}).from(approvalTasks)
      .where(eq(approvalTasks.demandId, demand.id));
    const flow = await this.matchApprovalFlow(demand.categoryId, demand.priority, tx);
    if (!flow) throw new BadRequestException('请先配置可用的评估范围');
    const plan = await this.evaluationPlan(flow, (last?.order ?? 0) + 1, tx);
    return tx.insert(approvalTasks).values(plan.map(n => ({
      demandId: demand.id, nodeOrder: n.nodeOrder, nodeName: n.nodeName,
      approverType: n.approverType, approverUser: n.approverUserId, signMode: n.signMode, status: 'pending',
      evaluationPayload: n.evaluationPayload,
    }))).returning();
  }

  async getMyApprovals(
    userId: string,
    roles?: string[],
  ): Promise<MyApprovalsResult> {
    const pendingRows = await this.db
      .select({ task: approvalTasks, demand: demands })
      .from(approvalTasks)
      .innerJoin(demands, eq(approvalTasks.demandId, demands.id))
      .where(
        and(
          eq(approvalTasks.approverUser, userId),
          eq(approvalTasks.status, 'pending'),
          isCurrentPendingNode,
          or(
            and(
              ne(approvalTasks.approverType, 'evaluation'),
              eq(demands.status, 'new'),
            ),
            and(
              eq(approvalTasks.approverType, 'evaluation'),
              eq(demands.status, 'evaluating'),
            ),
          ),
        ),
      )
      .orderBy(asc(approvalTasks.createdAt));

    const doneRows = await this.db
      .select({ task: approvalTasks, demand: demands })
      .from(approvalTasks)
      .innerJoin(demands, eq(approvalTasks.demandId, demands.id))
      .where(
        and(
          eq(approvalTasks.approverUser, userId),
          or(
            ne(approvalTasks.status, 'pending'),
            or(
              and(
                ne(approvalTasks.approverType, 'evaluation'),
                ne(demands.status, 'new'),
              ),
              and(
                eq(approvalTasks.approverType, 'evaluation'),
                ne(demands.status, 'evaluating'),
              ),
            ),
          ),
        ),
      )
      .orderBy(desc(approvalTasks.createdAt))
      .limit(100);

    return {
      pending: pendingRows.map((row) => this.mapMyTask(row.task, row.demand)),
      done: doneRows.map((row) => this.mapMyTask(row.task, row.demand)),
      viewerIsAdmin: isAdminRoles(roles),
    };
  }

  async act(taskId: string, caller: CallerContext, dto: ApprovalActDto): Promise<DemandSummary> {
    const { task, demand } = await this.loadTaskWithDemand(taskId);
    if (task.status !== 'pending') throw new ConflictException('该任务已处理');
    if (caller.userId === demand.submitter) throw new ForbiddenException('不可审批自己提交的需求');
    if (task.approverUser !== caller.userId) {
      throw new ForbiddenException('仅任务审批人可操作');
    }
    if (task.approverType === 'evaluation') {
      throw new ConflictException(
        '评估任务请在需求详情页提交评估结论，不支持审批通过/驳回操作',
      );
    }
    if (demand.status !== 'new') {
      throw new ConflictException('需求当前状态不可审批');
    }

    const [currentPending] = await this.db
      .select({ id: approvalTasks.id, nodeName: approvalTasks.nodeName })
      .from(approvalTasks)
      .where(
        and(eq(approvalTasks.demandId, demand.id), eq(approvalTasks.status, 'pending')),
      )
      .orderBy(asc(approvalTasks.nodeOrder))
      .limit(1);
    if (currentPending && currentPending.id !== task.id) {
      throw new ConflictException(`请先处理当前节点「${currentPending.nodeName}」`);
    }

    const comment: string | null = dto.comment ?? null;
    if (dto.action === 'reject') {
      await this.db.transaction(async (tx: TxClient) => {
        await this.markTaskActed(tx, task.id, 'rejected', comment, caller.userId);
        const updated = await tx
          .update(demands)
          .set({ status: 'rejected', updatedAt: new Date(), updatedBy: caller.userId })
          .where(eq(demands.id, demand.id))
          .returning({ id: demands.id });
        if (updated.length === 0) throw new NotFoundException('需求不存在');
        await writeDemandStatusLog(tx, {
          demandId: demand.id,
          action: 'reject',
          fromStatus: 'new',
          toStatus: 'rejected',
          operator: caller.userId,
          note: comment,
        });
      });
      await this.notify.sendDemandNotification('demand_rejected', {
        receiverIds: [demand.submitter],
        title: '需求已被部门负责人驳回',
        demandNo: demand.demandNo,
        statusText: DEMAND_STATUS_LABELS.rejected,
        demandTitle: demand.title,
        fields: [
          { label: '审批节点', value: task.nodeName },
          { label: '驳回意见', value: comment ?? '无' },
        ],
        note: '请根据驳回意见调整需求内容后重新提交。',
        linkPath: `/demands/${demand.id}`,
        origin: caller.origin,
      });
      return this.buildSummary(demand.id, caller);
    }

    const priorityLabel: string =
      DEMAND_PRIORITY_LABELS[isDemandPriority(demand.priority) ? demand.priority : 'medium'];
    const actOutcome = await this.db.transaction(
      async (
        tx: TxClient,
      ): Promise<{
        kind:
          | 'approval_next'
          | 'evaluating_notified'

          | 'queued';
        task: ApprovalTaskRow | null;
        evaluatorIds: string[];
      }> => {
        await this.markTaskActed(tx, task.id, 'approved', comment, caller.userId);
        const remaining: ApprovalTaskRow[] = await tx
          .select()
          .from(approvalTasks)
          .where(
            and(eq(approvalTasks.demandId, demand.id), eq(approvalTasks.status, 'pending')),
          )
          .orderBy(asc(approvalTasks.nodeOrder));
        if (!remaining.length) remaining.push(...await this.enterEvaluation(tx, demand));
        if (remaining[0].approverType === 'evaluation') {
          const evaluatorIds: string[] = Array.from(
            new Set(
              remaining
                .filter(
                  (row: ApprovalTaskRow): boolean =>
                    row.approverType === 'evaluation',
                )
                .map((row: ApprovalTaskRow): string => row.approverUser),
            ),
          );
          // 排队闸门：占位已满时置 queued，评估任务保持 pending 等放行
          const enqueue: boolean = await shouldEnqueueForEvaluation(tx);
          const updated = await tx
            .update(demands)
            .set({
              status: enqueue ? 'queued' : 'evaluating',
              updatedAt: new Date(),
              updatedBy: caller.userId,
            })
            .where(eq(demands.id, demand.id))
            .returning({ id: demands.id });
          if (updated.length === 0) throw new NotFoundException('需求不存在');
          await writeDemandStatusLog(tx, {
            demandId: demand.id,
            action: enqueue ? 'queue_enter' : 'approve',
            fromStatus: 'new',
            toStatus: enqueue ? 'queued' : 'evaluating',
            operator: caller.userId,
            note: enqueue ? '当前处理需求已满，排队等待评估' : comment,
          });
          return {
            kind: enqueue ? 'queued' : 'evaluating_notified',
            task: null,
            evaluatorIds,
          };
        }
        if (remaining.length > 0) {
          await writeDemandStatusLog(tx, {
            demandId: demand.id,
            action: 'approve',
            fromStatus: null,
            toStatus: null,
            operator: caller.userId,
            note: comment,
          });
          return { kind: 'approval_next', task: remaining[0], evaluatorIds: [] };
        }
        throw new ConflictException('未能创建评估任务');
      },
    );
    if (actOutcome.kind === 'approval_next' && actOutcome.task !== null) {
      await this.notify.sendDemandNotification('approval_node_forward', {
        receiverIds: [actOutcome.task.approverUser],
        title: '您有新的需求待审批',
        demandNo: demand.demandNo,
        statusText: DEMAND_STATUS_LABELS.new,
        demandTitle: demand.title,
        fields: [
          { label: '所属部门', value: demand.department },
          { label: '优先级', value: priorityLabel },
          { label: '上一节点', value: `${task.nodeName}（已通过）` },
          { label: '当前节点', value: actOutcome.task.nodeName },
        ],
        note: '请在「我的审批 → 待我审批」中处理。',
        linkPath: `/demands/${demand.id}`,
        origin: caller.origin,
      });
      return this.buildSummary(demand.id, caller);
    }
    if (actOutcome.kind === 'queued') {
      return this.buildSummary(demand.id, caller);
    }
    if (actOutcome.kind === 'evaluating_notified') {
      await this.notify.sendDemandNotification('demand_approved_to_evaluate', {
        receiverIds: actOutcome.evaluatorIds,
        title: '需求已通过审批，待您评估',
        demandNo: demand.demandNo,
        statusText: DEMAND_STATUS_LABELS.evaluating,
        demandTitle: demand.title,
        fields: [
          { label: '审批节点', value: task.nodeName },
          { label: '审批意见', value: comment ?? '无' },
        ],
        note: '需求已进入评估阶段，请在需求详情页提交评估结论。',
        linkPath: `/demands/${demand.id}`,
        origin: caller.origin,
      });
      await this.notify.sendDemandNotification('demand_entered_evaluation', {
        receiverIds: [demand.submitter],
        title: '需求已进入 IT 评估',
        demandNo: demand.demandNo,
        statusText: DEMAND_STATUS_LABELS.evaluating,
        demandTitle: demand.title,
        fields: [
          { label: '审批节点', value: `${task.nodeName}（已通过）` },
          { label: '评估人', value: `共 ${actOutcome.evaluatorIds.length} 位评估人` },
        ],
        note: '审批全部通过，IT 部门正在评估，可在详情页跟进评估进度。',
        linkPath: `/demands/${demand.id}`,
        origin: caller.origin,
      });
      return this.buildSummary(demand.id, caller);
    }
    return this.buildSummary(demand.id, caller);
  }

  private async guardTransfer(
    task: ApprovalTaskRow, demand: DemandRow, target: string,
    reader: Pick<TxClient, 'select'> = this.db,
  ) {
    if (!target.trim() || target !== target.trim() || target === task.approverUser || target === demand.submitter)
      throw new BadRequestException('不能转交给本人或需求提交人');
    const related = await reader.select().from(approvalTasks)
      .where(eq(approvalTasks.demandId, demand.id));
    if (related.some(t => t.status === 'pending' && t.nodeOrder < task.nodeOrder))
      throw new ConflictException('尚未轮到该节点');
    if (related.some(t => t.approverUser === target && ['approved','pending'].includes(t.status) &&
        (task.approverType === 'evaluation'
          ? t.approverType === 'evaluation' && t.nodeOrder === task.nodeOrder
          : t.approverType !== 'evaluation')))
      throw new ConflictException('接收人已处理或已有同类任务');
  }

  async transfer(
    taskId: string,
    caller: CallerContext,
    dto: ApprovalTransferDto,
  ): Promise<DemandSummary> {
    const { task, demand } = await this.loadTaskWithDemand(taskId);
    if (task.status !== 'pending') throw new ConflictException('该任务已处理');
    const isEvaluationTask: boolean = task.approverType === 'evaluation';
    if (task.approverUser !== caller.userId) {
      const callerIsAdmin: boolean = isAdminRoles(caller.roles ?? []);
      if (!(isEvaluationTask && callerIsAdmin)) {
        throw new ForbiddenException(
          isEvaluationTask ? '仅任务评估人或管理员可转交' : '仅任务审批人可转交',
        );
      }
    }
    if (isEvaluationTask && demand.status !== 'evaluating') {
      throw new ConflictException('需求当前不在评估中，评估任务不可转交');
    }
    if (!isEvaluationTask && demand.status !== 'new') {
      throw new ConflictException('需求当前状态不可转交审批任务');
    }

    const toUserId: string = dto.toUserId;
    if (!isEvaluationTask) await this.guardTransfer(task, demand, toUserId);
    const userNames: Map<string, string> = await resolveUserNames(this.authService, [
      task.approverUser,
      toUserId,
      caller.userId,
    ]);
    const callerName: string = userNames.get(caller.userId) ?? caller.userId;
    const fromName: string = userNames.get(task.approverUser) ?? task.approverUser;
    const toName: string = userNames.get(toUserId) ?? toUserId;
    const note: string = dto.comment
      ? `转交给 ${toName}：${dto.comment}`
      : `转交给 ${toName}`;

    await this.db.transaction(async (tx) => {
      if (isEvaluationTask) {
        // 与提交评估共用同一把需求行锁，防止同时转交给同一人或转交已结束的任务。
        const [current] = await tx.select().from(demands)
          .where(eq(demands.id, demand.id)).for('update');
        if (current?.status !== 'evaluating' || current.archived) {
          throw new ConflictException('当前需求不可转交评估任务，请刷新后重试');
        }
        await this.guardTransfer(task, current, toUserId, tx);
      }
      const updated = await tx
        .update(approvalTasks)
        .set({ approverUser: toUserId, updatedAt: new Date(), updatedBy: caller.userId })
        .where(and(eq(approvalTasks.id, task.id), eq(approvalTasks.approverUser, task.approverUser), eq(approvalTasks.status, 'pending')))
        .returning({ id: approvalTasks.id });
      if (updated.length === 0) throw new ConflictException('该任务已处理');
      await writeDemandStatusLog(tx, {
        demandId: demand.id,
        action: isEvaluationTask ? 'evaluation_transfer' : 'transfer',
        fromStatus: null,
        toStatus: null,
        operator: caller.userId,
        note,
      });
    });

    if (isEvaluationTask) {
      await this.notify.sendDemandNotification('demand_evaluation_transferred', {
        receiverIds: [toUserId],
        title: `${callerName}将「${task.nodeName}」转交给了你`,
        demandNo: demand.demandNo,
        statusText: DEMAND_STATUS_LABELS.evaluating,
        demandTitle: demand.title,
        fields: [
          { label: '申请部门', value: demand.department },
          { label: '原评估人', value: fromName },
          { label: '新评估人', value: toName },
          { label: '转交说明', value: dto.comment ?? '无' },
        ],
        note: '请在「我的审批 → 待我审批」或需求详情页跟进评估。',
        linkPath: `/demands/${demand.id}`,
        origin: caller.origin,
      });
      return this.buildSummary(demand.id, caller);
    }

    await this.notify.sendDemandNotification('approval_task_transferred', {
      receiverIds: [toUserId],
      title: `${callerName}将「${task.nodeName}」转交给了你`,
      demandNo: demand.demandNo,
      statusText: DEMAND_STATUS_LABELS.new,
      demandTitle: demand.title,
      fields: [
        { label: '申请部门', value: demand.department },
        { label: '审批节点', value: task.nodeName },
        { label: '转交说明', value: dto.comment ?? '无' },
      ],
      note: '请在「我的审批 → 待我审批」中处理。',
      linkPath: `/demands/${demand.id}`,
      origin: caller.origin,
    });
    return this.buildSummary(demand.id, caller);
  }

  async intervene(
    demandId: string,
    caller: CallerContext,
    dto: InterveneDto,
  ): Promise<DemandSummary> {
    const [demand] = await this.db
      .select()
      .from(demands)
      .where(eq(demands.id, demandId))
      .limit(1);
    if (!demand) throw new NotFoundException('需求不存在');

    if (dto.action === 'transfer_current') {
      if (!dto.toUserId) throw new BadRequestException('请选择新的审批人');
      const toUserId: string = dto.toUserId;
      const current: ApprovalTaskRow = await this.loadCurrentPendingTask(demand);
      await this.guardTransfer(current, demand, toUserId);
      await this.db.transaction(async (tx) => {
        const updated = await tx
          .update(approvalTasks)
          .set({ approverUser: toUserId, updatedAt: new Date(), updatedBy: caller.userId })
          .where(and(eq(approvalTasks.id, current.id), eq(approvalTasks.status, 'pending')))
          .returning({ id: approvalTasks.id });
        if (updated.length === 0) throw new ConflictException('当前审批任务已被处理');
        await writeDemandStatusLog(tx, {
          demandId: demand.id,
          action: 'intervene_transfer',
          fromStatus: null,
          toStatus: null,
          operator: caller.userId,
          note: dto.comment ?? null,
        });
      });
      const interveneNames: Map<string, string> = await resolveUserNames(this.authService, [
        caller.userId,
      ]);
      const callerName: string = interveneNames.get(caller.userId) ?? caller.userId;
      await this.notify.sendDemandNotification('approval_intervened', {
        receiverIds: [toUserId],
        title: `${callerName}将「${current.nodeName}」转交给了你`,
        demandNo: demand.demandNo,
        statusText: DEMAND_STATUS_LABELS.new,
        demandTitle: demand.title,
        fields: [
          { label: '申请部门', value: demand.department },
          { label: '审批节点', value: current.nodeName },
          { label: '干预说明', value: dto.comment ?? '管理员已重新指定审批人' },
        ],
        note: '请在「我的审批 → 待我审批」中处理。',
        linkPath: `/demands/${demand.id}`,
        origin: caller.origin,
      });
      return this.buildSummary(demand.id, caller);
    }

    if (dto.action === 'skip_current') {
      const current: ApprovalTaskRow = await this.loadCurrentPendingTask(demand);
      if (current.approverType === 'evaluation') {
        throw new BadRequestException(
          '评估节点不可跳过，可转交评估任务或用状态干预调整',
        );
      }
      const actOutcome = await this.db.transaction(
        async (
          tx: TxClient,
        ): Promise<{
          kind:
          | 'approval_next'
          | 'evaluating_notified'

          | 'queued';
          task: ApprovalTaskRow | null;
          evaluatorIds: string[];
        }> => {
          await this.markTaskActed(
            tx,
            current.id,
            'skipped',
            dto.comment ?? null,
            caller.userId,
          );
          const remaining: ApprovalTaskRow[] = await tx
            .select()
            .from(approvalTasks)
            .where(
              and(eq(approvalTasks.demandId, demand.id), eq(approvalTasks.status, 'pending')),
            )
            .orderBy(asc(approvalTasks.nodeOrder));
          if (!remaining.length) remaining.push(...await this.enterEvaluation(tx, demand));
          if (remaining[0].approverType === 'evaluation') {
            const evaluatorIds: string[] = Array.from(
              new Set(
                remaining
                  .filter(
                    (row: ApprovalTaskRow): boolean => row.approverType === 'evaluation',
                  )
                  .map((row: ApprovalTaskRow): string => row.approverUser),
              ),
            );
            const enqueue: boolean = await shouldEnqueueForEvaluation(tx);
            const updated = await tx
              .update(demands)
              .set({
                status: enqueue ? 'queued' : 'evaluating',
                updatedAt: new Date(),
                updatedBy: caller.userId,
              })
              .where(eq(demands.id, demand.id))
              .returning({ id: demands.id });
            if (updated.length === 0) throw new NotFoundException('需求不存在');
            await writeDemandStatusLog(tx, {
              demandId: demand.id,
              action: enqueue ? 'queue_enter' : 'intervene_skip',
              fromStatus: 'new',
              toStatus: enqueue ? 'queued' : 'evaluating',
              operator: caller.userId,
              note: enqueue ? '当前处理需求已满，排队等待评估' : (dto.comment ?? null),
            });
            return {
              kind: enqueue ? 'queued' : 'evaluating_notified',
              task: null,
              evaluatorIds,
            };
          }
          if (remaining.length > 0) {
            await writeDemandStatusLog(tx, {
              demandId: demand.id,
              action: 'intervene_skip',
              fromStatus: null,
              toStatus: null,
              operator: caller.userId,
              note: dto.comment ?? null,
            });
            return { kind: 'approval_next', task: remaining[0], evaluatorIds: [] };
          }
          throw new ConflictException('未能创建评估任务');
        },
      );
      if (actOutcome.kind === 'approval_next' && actOutcome.task !== null) {
        await this.notify.sendDemandNotification('approval_node_forward', {
          receiverIds: [actOutcome.task.approverUser],
          title: '您有新的需求待审批',
          demandNo: demand.demandNo,
          statusText: DEMAND_STATUS_LABELS.new,
          demandTitle: demand.title,
          fields: [
            { label: '所属部门', value: demand.department },
            { label: '上一节点', value: `${current.nodeName}（管理员跳过）` },
            { label: '当前节点', value: actOutcome.task.nodeName },
            { label: '干预说明', value: dto.comment ?? '管理员已跳过当前审批节点' },
          ],
          note: '请在「我的审批 → 待我审批」中处理。',
          linkPath: `/demands/${demand.id}`,
          origin: caller.origin,
        });
        return this.buildSummary(demand.id, caller);
      }
      if (actOutcome.kind === 'queued') {
        return this.buildSummary(demand.id, caller);
      }
      if (actOutcome.kind === 'evaluating_notified') {
        await this.notify.sendDemandNotification('demand_approved_to_evaluate', {
          receiverIds: actOutcome.evaluatorIds,
          title: '需求已通过审批，待您评估',
          demandNo: demand.demandNo,
          statusText: DEMAND_STATUS_LABELS.evaluating,
          demandTitle: demand.title,
          fields: [
            { label: '审批节点', value: `${current.nodeName}（管理员跳过）` },
            { label: '干预说明', value: dto.comment ?? '管理员已跳过当前审批节点' },
          ],
          note: '需求已进入评估阶段，请在需求详情页提交评估结论。',
          linkPath: `/demands/${demand.id}`,
          origin: caller.origin,
        });
        return this.buildSummary(demand.id, caller);
      }
      return this.buildSummary(demand.id, caller);
    }

    if (dto.action === 'change_status') {
      const toStatus = dto.toStatus;
      if (!toStatus) throw new BadRequestException('请选择目标状态');
      let restoreChain: ApprovalChain | null = null;
      if (toStatus === 'new') {
        const chain: ApprovalChain = await this.resolveApprovalChain({
          categoryId: demand.categoryId,
          priority: demand.priority,
          submitter: demand.submitter,
        });
        if (chain.pendingAssignment) {
          throw new BadRequestException(
            '提交人的组织关系不完整，请先核对直属上级与一级部门负责人',
          );
        }
        restoreChain = chain;
      }
      let restoredStatus: string = toStatus;
      let evaluatorIdsToNotify: string[] = [];
      await this.db.transaction(async (tx) => {
        if (restoreChain?.nodes.find(n => !n.skip)?.approverType === 'evaluation')
          restoredStatus = await shouldEnqueueForEvaluation(tx) ? 'queued' : 'evaluating';
        const updated = await tx
          .update(demands)
          .set({ status: restoredStatus, updatedAt: new Date(), updatedBy: caller.userId })
          .where(and(eq(demands.id, demand.id), eq(demands.status, demand.status)))
          .returning({ id: demands.id });
        if (updated.length === 0) throw new ConflictException('需求状态已变化，请刷新后重试');
        await writeDemandStatusLog(tx, {
          demandId: demand.id,
          action: 'intervene_status',
          fromStatus: demand.status,
          toStatus: restoredStatus,
          operator: caller.userId,
          note: dto.comment ?? null,
        });
        const clearedAt: Date = new Date();
        if (restoreChain !== null) {
          await tx
            .update(approvalTasks)
            .set({
              status: 'skipped',
              comment: '干预改回审批中，原审批链任务作废',
              actedAt: clearedAt,
              updatedAt: clearedAt,
              updatedBy: caller.userId,
            })
            .where(
              and(
                eq(approvalTasks.demandId, demand.id),
                eq(approvalTasks.status, 'pending'),
              ),
            );
          const [maxRow] = await tx
            .select({ maxOrder: max(approvalTasks.nodeOrder) })
            .from(approvalTasks)
            .where(eq(approvalTasks.demandId, demand.id));
          const nextOrder: number = (maxRow?.maxOrder ?? 0) + 1;
          await tx.insert(approvalTasks).values(
            restoreChain.nodes.map((node: ApprovalChainNode) => ({
              demandId: demand.id,
              nodeOrder: nextOrder - 1 + node.nodeOrder,
              nodeName: node.nodeName,
              approverType: node.approverType,
              approverUser: node.approverUserId,
              status: node.skip ? 'skipped' : 'pending', comment: node.skip, actedAt: node.skip ? new Date() : null,
              signMode: node.signMode,
              evaluationPayload: node.evaluationPayload,
            })),
          );
        } else {
          if (toStatus !== 'new') {
            await tx
              .update(approvalTasks)
              .set({
                status: 'skipped',
                actedAt: clearedAt,
                updatedAt: clearedAt,
                updatedBy: caller.userId,
              })
              .where(
                and(
                  eq(approvalTasks.demandId, demand.id),
                  eq(approvalTasks.status, 'pending'),
                  or(
                    eq(approvalTasks.approverType, 'specified'),
                    eq(approvalTasks.approverType, 'dept_leader'),
                  ),
                ),
              );
          }
          if (toStatus === 'evaluating' || toStatus === 'queued') {
            const active = await tx.select({ approverUser: approvalTasks.approverUser }).from(approvalTasks)
              .where(and(eq(approvalTasks.demandId, demand.id), eq(approvalTasks.status, 'pending'),
                eq(approvalTasks.approverType, 'evaluation')));
            const tasks = active.length ? active : await this.enterEvaluation(tx, demand);
            if (toStatus === 'evaluating' && (!active.length || demand.status !== 'evaluating')) {
              evaluatorIdsToNotify = [...new Set(tasks.map(task => task.approverUser))];
            }
          } else {
            await tx
              .update(approvalTasks)
              .set({
                status: 'skipped',
                actedAt: clearedAt,
                updatedAt: clearedAt,
                updatedBy: caller.userId,
              })
              .where(
                and(
                  eq(approvalTasks.demandId, demand.id),
                  eq(approvalTasks.status, 'pending'),
                  eq(approvalTasks.approverType, 'evaluation'),
                ),
              );
          }
        }
      });
      if (evaluatorIdsToNotify.length > 0) {
        await this.notify.sendDemandNotification('demand_approved_to_evaluate', {
          receiverIds: evaluatorIdsToNotify,
          title: '需求待评估',
          demandNo: demand.demandNo,
          demandTitle: demand.title,
          statusText: DEMAND_STATUS_LABELS.evaluating,
          linkPath: `/demands/${demand.id}`,
          origin: caller.origin,
        });
      }
      if (restoreChain !== null && restoreChain.nodes.length > 0) {
        const firstNode = restoreChain.nodes.find(n => !n.skip)!;
        if (firstNode.approverType === 'evaluation') {
          if (restoredStatus === 'evaluating') await this.notify.sendDemandNotification('demand_approved_to_evaluate', {
            receiverIds: restoreChain.nodes.filter(n => !n.skip).map(n => n.approverUserId),
            title: '需求待评估', demandNo: demand.demandNo, demandTitle: demand.title,
            linkPath: '/demands/' + demand.id, origin: caller.origin,
          });
          return this.buildSummary(demand.id, caller);
        }
        await this.notify.sendDemandNotification('approval_intervened', {
          receiverIds: [firstNode.approverUserId],
          title: '您有新的需求待审批',
          demandNo: demand.demandNo,
          statusText: DEMAND_STATUS_LABELS.new,
          demandTitle: demand.title,
          fields: [
            { label: '申请部门', value: demand.department },
            { label: '审批节点', value: firstNode.nodeName },
            { label: '干预说明', value: dto.comment ?? '管理员已将需求改回审批中' },
          ],
          note: '请在「我的审批 → 待我审批」中处理。',
          linkPath: `/demands/${demand.id}`,
          origin: caller.origin,
        });
      }
      await this.tryReleaseQueue(caller.origin);
      return this.buildSummary(demand.id, caller);
    }

    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(demands)
        .set({ status: 'cancelled', updatedAt: new Date(), updatedBy: caller.userId })
        .where(eq(demands.id, demand.id))
        .returning({ id: demands.id });
      if (updated.length === 0) throw new NotFoundException('需求不存在');
      await writeDemandStatusLog(tx, {
        demandId: demand.id,
        action: 'terminate',
        fromStatus: demand.status,
        toStatus: 'cancelled',
        operator: caller.userId,
        note: dto.comment ?? null,
      });
      const terminatedAt: Date = new Date();
      await tx
        .update(approvalTasks)
        .set({
          status: 'skipped',
          actedAt: terminatedAt,
          updatedAt: terminatedAt,
          updatedBy: caller.userId,
        })
        .where(
          and(
            eq(approvalTasks.demandId, demand.id),
            eq(approvalTasks.status, 'pending'),
          ),
        );
    });
    await this.notify.sendDemandNotification('demand_cancelled', {
      receiverIds: [demand.submitter],
      title: '需求已被终止',
      demandNo: demand.demandNo,
      statusText: DEMAND_STATUS_LABELS.cancelled,
      demandTitle: demand.title,
      fields: [{ label: '终止说明', value: dto.comment ?? '无' }],
      note: '需求已终止，如需继续请重新提交。',
      linkPath: `/demands/${demand.id}`,
      origin: caller.origin,
    });
    await this.tryReleaseQueue(caller.origin);
    return this.buildSummary(demand.id, caller);
  }

  /** 排队自然放行（干预改状态/终止释放占位后触发；失败不阻塞干预结果） */
  private async tryReleaseQueue(origin: string | null): Promise<void> {
    try {
      await releaseQueuedDemands(this.db, this.notify, origin);
    } catch {
      // 放行失败不阻塞干预主流程，下次触发点或定时兆底会重试
    }
  }

  /**
   * 按 (categoryId, priority) 选流：流可配在大类上覆盖其子类需求；
   * 优先级：分类+等级精确 > 分类精确+等级通配 > 大类覆盖 > 分类通配+等级精确 > 双通配（默认流）。
   */
  private async matchApprovalFlow(
    categoryId: string | null,
    priority: string | null,
    reader: Pick<TxClient, "select"> = this.db,
  ): Promise<MatchedFlow | null> {
    let categoryAncestorId: string | null = null;
    if (categoryId) {
      const [categoryRow] = await reader
        .select({ parentId: demandCategories.parentId })
        .from(demandCategories)
        .where(eq(demandCategories.id, categoryId))
        .limit(1);
      categoryAncestorId = categoryRow?.parentId ?? null;
    }


    const flowRows: Array<{
      id: string;
      name: string;
      categoryId: string | null;
      priority: string | null;
    }> = await reader
      .select({
        id: approvalFlows.id,
        name: approvalFlows.name,
        categoryId: approvalFlows.categoryId,
        priority: approvalFlows.priority,
      })
      .from(approvalFlows)
      .where(eq(approvalFlows.enabled, true));
    if (flowRows.length === 0) return null;

    const candidates = flowRows.filter(
      (row) =>
        (row.categoryId === null ||
          row.categoryId === categoryId ||
          (categoryAncestorId !== null && row.categoryId === categoryAncestorId)) &&
        (row.priority === null || row.priority === priority),
    );
    if (candidates.length === 0) return null;

    const categoryRank = (row: (typeof candidates)[number]): number => {
      if (row.categoryId !== null && row.categoryId === categoryId) return 3;
      if (
        categoryAncestorId !== null &&
        row.categoryId !== null &&
        row.categoryId === categoryAncestorId
      ) {
        return 2;
      }
      return 0;
    };
    const rank = (row: (typeof candidates)[number]): number =>
      categoryRank(row) * 2 +
      (row.priority !== null && row.priority === priority ? 1 : 0);
    candidates.sort((a: (typeof candidates)[number], b: (typeof candidates)[number]) =>
      rank(b) - rank(a),
    );
    const matched = candidates[0];

    const nodeRows: Array<{
      nodeOrder: number;
      name: string;
      approverType: string;
      approverUser: string | null;
      nodeKind: string;
      signMode: string;
      evaluatorUsers: string[] | null;
    }> = await reader
      .select({
        nodeOrder: approvalNodes.nodeOrder,
        name: approvalNodes.name,
        approverType: approvalNodes.approverType,
        approverUser: approvalNodes.approverUser,
        nodeKind: approvalNodes.nodeKind,
        signMode: approvalNodes.signMode,
        evaluatorUsers: approvalNodes.evaluatorUsers,
      })
      .from(approvalNodes)
      .where(and(eq(approvalNodes.flowId, matched.id), eq(approvalNodes.enabled, true)))
      .orderBy(asc(approvalNodes.nodeOrder));


    return {
      evaluationScopes: candidates.map(c => c.id),
      flowId: matched.id,
      flowName: matched.name,
      nodes: nodeRows.filter(node => node.nodeKind !== 'evaluation').map((node) => ({
        nodeOrder: node.nodeOrder,
        nodeName: node.name,
        approverType: isApproverType(node.approverType) ? node.approverType : 'specified',
        approverUserId: node.approverUser,
        nodeKind: node.nodeKind,
        signMode: node.signMode,
        evaluatorUsers: node.evaluatorUsers,
      })),
    };
  }

  /** 评估节点未配置评估人时，默认落到数字化运营部负责人（先按名字取部门 id，再按 id 解析） */
  private async resolveDefaultEvaluators(reader: Pick<TxClient, "select"> = this.db): Promise<string[]> {
    const [department] = await reader
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.name, DEFAULT_EVALUATOR_DEPARTMENT_NAME))
      .limit(1);
    if (!department) return [];
    const leaderId: string | null = await this.findDeptLeader(department.id, reader);
    return leaderId ? [leaderId] : [];
  }

  /** 按部门 id 解析负责人：小类未配置时升级到所属大类（部门树 + 映射表一次查回） */
  private async findDeptLeader(
    departmentId: string | null | undefined,
    reader: Pick<TxClient, "select"> = this.db,
  ): Promise<string | null> {
    if (!departmentId) return null;
    const departmentRows: DepartmentRow[] = await reader
      .select({
        id: departments.id,
        name: departments.name,
        parentId: departments.parentId,
      })
      .from(departments)
      .where(eq(departments.enabled, true));
    const leaderRows: DeptLeaderRow[] = await reader
      .select({
        departmentId: deptLeaders.departmentId,
        leaderUserId: deptLeaders.leaderUser,
        enabled: deptLeaders.enabled,
      })
      .from(deptLeaders)
      .where(eq(deptLeaders.enabled, true));
    return resolveDeptLeader(departmentId, departmentRows, leaderRows);
  }

  private async loadTaskWithDemand(
    taskId: string,
  ): Promise<{ task: ApprovalTaskRow; demand: DemandRow }> {
    const [row] = await this.db
      .select({ task: approvalTasks, demand: demands })
      .from(approvalTasks)
      .innerJoin(demands, eq(approvalTasks.demandId, demands.id))
      .where(eq(approvalTasks.id, taskId))
      .limit(1);
    if (!row) throw new NotFoundException('审批任务不存在');
    return row;
  }

  private async loadCurrentPendingTask(demand: DemandRow): Promise<ApprovalTaskRow> {
    if (demand.status !== 'new') {
      throw new BadRequestException('需求当前不在审批中');
    }
    const [task] = await this.db
      .select()
      .from(approvalTasks)
      .where(and(eq(approvalTasks.demandId, demand.id), eq(approvalTasks.status, 'pending')))
      .orderBy(asc(approvalTasks.nodeOrder))
      .limit(1);
    if (!task) throw new BadRequestException('当前没有待处理的审批任务');
    return task;
  }

  private async markTaskActed(
    tx: TxClient,
    taskId: string,
    status: ApprovalTaskStatus,
    comment: string | null,
    operator: string,
  ): Promise<void> {
    const updated = await tx
      .update(approvalTasks)
      .set({ status, comment, actedAt: new Date(), updatedAt: new Date(), updatedBy: operator })
      .where(and(eq(approvalTasks.id, taskId), eq(approvalTasks.status, 'pending'), ...(status === 'skipped' ? [] : [eq(approvalTasks.approverUser, operator)])))
      .returning({ id: approvalTasks.id });
    if (updated.length === 0) throw new ConflictException('该任务已处理');
  }

  private async buildSummary(
    demandId: string,
    viewer: { userId: string; roles?: string[] },
  ): Promise<DemandSummary> {
    const summary: DemandSummary | null = await loadDemandSummary(this.db, viewer, demandId);
    if (!summary) throw new NotFoundException('需求不存在');
    return summary;
  }

  private mapMyTask(task: ApprovalTaskRow, demand: DemandRow): MyApprovalTask {
    return {
      id: task.id,
      demandId: task.demandId,
      nodeOrder: task.nodeOrder,
      nodeName: task.nodeName,
      approverType:
        task.approverType === 'evaluation'
          ? 'evaluation'
          : isApproverType(task.approverType)
            ? task.approverType
            : 'specified',
      approverId: task.approverUser,
      status: isApprovalTaskStatus(task.status) ? task.status : 'pending',
      comment: task.comment,
      actedAt: task.actedAt ? task.actedAt.toISOString() : null,
      createdAt: task.createdAt.toISOString(),
      evaluationConclusion: isEvaluationConclusion(task.evaluationConclusion)
        ? task.evaluationConclusion
        : null,
      evaluationPayload:
        task.evaluationPayload !== null &&
        typeof task.evaluationPayload === 'object' &&
        !Array.isArray(task.evaluationPayload)
          ? (task.evaluationPayload as Record<string, unknown>)
          : null,
      signMode: task.signMode === 'all' ? 'all' : 'any',
      demandNo: demand.demandNo,
      demandTitle: demand.title,
      demandDescription: demand.description.slice(0, 200),
      demandDepartment: demand.department,
      demandPriority: isDemandPriority(demand.priority) ? demand.priority : 'medium',
      demandSubmitterId: demand.submitter,
      demandStatus: isDemandStatus(demand.status) ? demand.status : 'new',
      demandAttachmentCount: Array.isArray(demand.attachments)
        ? demand.attachments.length
        : 0,
      demandExpectedDate: demand.expectedDate ?? null,
    };
  }
}
