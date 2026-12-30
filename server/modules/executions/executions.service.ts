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
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  lte,
  ne,
  notInArray,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  applyDemandVisibility,
  isAdminRoles,
  type DemandViewer,
} from '@server/common/demand-visibility';
import { writeDemandStatusLog } from '@server/common/demand-status-log';
import { lockExecutionPlan } from '@server/common/execution-plan';
import { extractPostgresErrorCode } from '@server/common/utils/postgres-error';
import { allocateTaskHours } from '@shared/task-hours';
import { resolveUserNames } from '@server/common/user-names';
import {
  demandExecutionLogs,
  demandExecutions,
  demandStatusLogs,
  demands,
} from '@server/database/schema';
import {
  ARCHIVABLE_STATUSES,
  DEMAND_STATUS_LABELS,
  EXECUTION_STATUS_LABELS,
  isDemandStatus,
  isExecutionLogAction,
  isExecutionStatus,
} from '@shared/api.interface';
import type {
  Attachment,
  ClosureMaterial,
  ExecutionItem,
  ExecutionLogItem,
  ExecutionMutationResult,
  ExecutionStatus,
  NotificationSendResult,
} from '@shared/api.interface';
import { normalizeClosureMaterials } from '@server/common/closure-materials';
import {
  NotifyService,
  combineNotificationResults,
  type NotificationField,
} from '../notify/notify.service';
import type {
  AddExecutionAssigneeDto,
  AddExecutionCollaboratorDto,
  CcExecutionDto,
  GanttQueryDto,
  TransferExecutionDto,
  UpdateExecutionDto,
} from './executions.dto';

interface ExecutionRow {
  id: string;
  demandId: string;
  demandNo: string;
  demandTitle: string;
  taskTitle: string;
  assignee: string;
  planStart: string | null;
  planEnd: string | null;
  actualEnd: string | null;
  status: string;
  progressNote: string | null;
  progress: number;
  estimatedWorkdays: number | null;
  actualWorkdays: number | null;
  collaborators: string[] | null;
  createdAt: Date;
  updatedAt: Date;
}

const isFinishedDemand = (status: string): boolean =>
  (ARCHIVABLE_STATUSES as string[]).includes(status);

interface ExecutionContextRow {
  id: string;
  demandId: string;
  assignee: string;
  status: string;
  taskTitle: string;
  planStart: string | null;
  planEnd: string | null;
  actualEnd: string | null;
  progress: number;
  actualWorkdays: number | null;
  collaborators: string[] | null;
  demandStatus: string;
  demandArchived: boolean;
  demandNo: string;
  demandTitle: string;
  submitter: string;
  executionMode: string | null;
  closureMaterials: ClosureMaterial[];
}

interface ExecutionLogRow {
  id: string;
  executionId: string;
  action: string;
  operator: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  fromProgress: number | null;
  toProgress: number | null;
  note: string | null;
  mentionedUsers: string[] | null;
  ccUsers: string[] | null;
  createdAt: Date;
}

interface UpdateOutcome {
  enteredPendingAcceptance: boolean;
  doneCount: number;
}

interface CountRow {
  total: number;
}

const ALLOWED_STATUS_TRANSITIONS: Record<ExecutionStatus, ExecutionStatus[]> = {
  pending: ['pending', 'in_progress', 'done'],
  in_progress: ['in_progress', 'done'],
  done: [],
};

function todayInShanghai(): string {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

function executionStatusLabel(status: string): string {
  return isExecutionStatus(status) ? EXECUTION_STATUS_LABELS[status] : status;
}

function truncateText(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength)}…`;
}

function uniqueUserIds(ids: string[]): string[] {
  return Array.from(
    new Set(
      ids.map((id: string) => id.trim()).filter((id: string) => id.length > 0),
    ),
  );
}

function toExecutionItem(row: ExecutionRow, rejectPoints: Date[]): ExecutionItem {
  const status: ExecutionStatus = isExecutionStatus(row.status) ? row.status : 'pending';
  return {
    id: row.id,
    demandId: row.demandId,
    round:
      1 +
      rejectPoints.filter((point: Date) => point.getTime() <= row.createdAt.getTime())
        .length,
    demandNo: row.demandNo,
    demandTitle: row.demandTitle,
    taskTitle: row.taskTitle,
    assigneeId: row.assignee,
    planStart: row.planStart,
    planEnd: row.planEnd,
    actualEnd: row.actualEnd,
    status,
    progress: row.progress,
    progressNote: row.progressNote,
    estimatedWorkdays: row.estimatedWorkdays,
    actualWorkdays: row.actualWorkdays,
    collaboratorIds: row.collaborators ?? [],
    executionLogs: [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toExecutionLogItem(row: ExecutionLogRow): ExecutionLogItem {
  return {
    id: row.id,
    executionId: row.executionId,
    action: isExecutionLogAction(row.action) ? row.action : 'progress',
    operatorId: row.operator,
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    fromProgress: row.fromProgress,
    toProgress: row.toProgress,
    note: row.note,
    mentionedUserIds: row.mentionedUsers ?? [],
    ccUserIds: row.ccUsers ?? [],
    createdAt: row.createdAt.toISOString(),
  };
}

const EXECUTION_ITEM_COLUMNS = {
  id: demandExecutions.id,
  demandId: demandExecutions.demandId,
  taskTitle: demandExecutions.taskTitle,
  assignee: demandExecutions.assignee,
  planStart: demandExecutions.planStart,
  planEnd: demandExecutions.planEnd,
  actualEnd: demandExecutions.actualEnd,
  status: demandExecutions.status,
  progressNote: demandExecutions.progressNote,
  progress: demandExecutions.progress,
  estimatedWorkdays: demandExecutions.estimatedWorkdays,
  actualWorkdays: demandExecutions.actualWorkdays,
  collaborators: demandExecutions.collaborators,
  createdAt: demandExecutions.createdAt,
  updatedAt: demandExecutions.updatedAt,
};

@Injectable()
export class ExecutionsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly notifyService: NotifyService,
    private readonly authService: AuthNPaasService,
  ) {}

  async update(
    id: string,
    dto: UpdateExecutionDto,
    userId: string,
    origin: string,
  ): Promise<ExecutionMutationResult> {
    const current: ExecutionContextRow = await this.loadExecutionContext(id);

    if (current.status === 'done') {
      throw new ConflictException('任务已完成，不可再更新');
    }

    if (current.assignee !== userId) {
      throw new ForbiddenException('仅任务执行人可更新');
    }

    const patch: Partial<typeof demandExecutions.$inferInsert> = {};
    const fromProgress: number = current.progress;
    let toProgress: number = current.progress;
    const mentionedUserIds: string[] = dto.mentionedUserIds ?? [];
    const ccUserIds: string[] = dto.ccUserIds ?? [];

    if (dto.progressNote !== undefined) patch.progressNote = dto.progressNote;
    if (dto.actualWorkdays !== undefined) patch.actualWorkdays = dto.actualWorkdays;
    if (dto.progress !== undefined) {
      patch.progress = dto.progress;
      toProgress = dto.progress;
    }

    const requestedStatus: ExecutionStatus | undefined = dto.status;
    const autoDoneByProgress: boolean = toProgress === 100;
    const targetStatus: ExecutionStatus | undefined = autoDoneByProgress
      ? 'done'
      : requestedStatus;

    let nextStatus: string = current.status;
    if (targetStatus !== undefined) {
      if (!isExecutionStatus(current.status)) throw new BadRequestException('非法的状态流转');
      const allowedTargets: ExecutionStatus[] = ALLOWED_STATUS_TRANSITIONS[current.status];
      if (!allowedTargets.includes(targetStatus)) throw new BadRequestException('非法的状态流转');
      if (targetStatus === 'done' && current.executionMode === 'external') {
        const hasSupplierMaterial: boolean = current.closureMaterials.some(
          (material: ClosureMaterial) => material.category === 'supplier',
        );
        if (!hasSupplierMaterial) {
          throw new BadRequestException(
            '外包需求须先在「过程材料」上传供应商资料后才能完成任务',
          );
        }
      }
      patch.status = targetStatus;
      nextStatus = targetStatus;
      if (targetStatus === 'done') {
        if (dto.actualWorkdays === undefined && current.actualWorkdays === null) {
          throw new BadRequestException('任务已完成，请填写实际工时（0-999 小时整数）');
        }
        patch.actualEnd = todayInShanghai();
        if (dto.progress === undefined) {
          patch.progress = 100;
          toProgress = 100;
        }
      }
      if (
        targetStatus === 'in_progress' &&
        dto.progress === undefined &&
        current.progress === 0
      ) {
        patch.progress = 5;
        toProgress = 5;
      }
    }

    if (
      Object.keys(patch).length === 0 &&
      dto.actualWorkdays === undefined &&
      mentionedUserIds.length === 0 &&
      ccUserIds.length === 0 &&
      (dto.deliverables ?? []).length === 0
    ) {
      throw new BadRequestException('未提供可更新字段');
    }
    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    const outcome: UpdateOutcome = await this.db.transaction(async (tx): Promise<UpdateOutcome> => {
      // 同单的多位执行人同时完成时，后一笔必须能看见前一笔的实报和完成状态。
      const [locked] = await tx.select({
        status: demands.status, archived: demands.archived, closureMaterials: demands.closureMaterials,
      }).from(demands).where(eq(demands.id, current.demandId)).for('update');
      if (!locked || locked.archived || locked.status !== current.demandStatus) {
        throw new ConflictException('需求状态已变化，请刷新后重试');
      }
      const updated: { id: string }[] = await tx
        .update(demandExecutions)
        .set(patch)
        .where(and(eq(demandExecutions.id, id), eq(demandExecutions.assignee, userId),
          eq(demandExecutions.status, current.status)))
        .returning({ id: demandExecutions.id });
      if (updated.length === 0) throw new ConflictException('执行任务已变化，请刷新后重试');

      await tx.insert(demandExecutionLogs).values({
        executionId: id,
        demandId: current.demandId,
        action: 'progress',
        operator: userId,
        fromStatus: current.status,
        toStatus: nextStatus,
        fromProgress,
        toProgress,
        note: dto.progressNote ?? null,
        mentionedUsers: mentionedUserIds,
        ccUsers: ccUserIds,
      });

      const deliverables = dto.deliverables ?? [];
      if (nextStatus === 'done' && deliverables.length > 0) {
        const materials = normalizeClosureMaterials(locked.closureMaterials);
        const existingUrls: Set<string> = new Set(
          materials.map((material: ClosureMaterial) => material.url),
        );
        const appended: ClosureMaterial[] = deliverables
          .filter((item: Attachment) => !existingUrls.has(item.url))
          .map((item: Attachment) => ({
            category: 'deliverable',
            name: item.name,
            url: item.url,
            size: item.size,
          }));
        if (appended.length > 0) {
          await tx
            .update(demands)
            .set({
              closureMaterials: [...materials, ...appended],
              updatedAt: new Date(),
              updatedBy: userId,
            })
            .where(eq(demands.id, current.demandId));
        }
      }

      const isRunning: boolean = nextStatus === 'in_progress' || nextStatus === 'done';
      if (!isRunning) return { enteredPendingAcceptance: false, doneCount: 0 };

      if (current.demandStatus !== 'in_progress' || nextStatus !== 'done') {
        return { enteredPendingAcceptance: false, doneCount: 0 };
      }

      const totalRows: CountRow[] = await tx
        .select({ total: count() })
        .from(demandExecutions)
        .where(eq(demandExecutions.demandId, current.demandId));
      const openRows: CountRow[] = await tx
        .select({ total: count() })
        .from(demandExecutions)
        .where(
          and(
            eq(demandExecutions.demandId, current.demandId),
            ne(demandExecutions.status, 'done'),
          ),
        );
      const totalCount: number = totalRows[0]?.total ?? 0;
      const openCount: number = openRows[0]?.total ?? 0;
      if (totalCount === 0 || openCount > 0) {
        return { enteredPendingAcceptance: false, doneCount: totalCount - openCount };
      }

      const acceptanceUpdated: { id: string }[] = await tx
        .update(demands)
        .set({ status: 'pending_acceptance', updatedAt: new Date(), updatedBy: userId })
        .where(and(eq(demands.id, current.demandId), eq(demands.status, 'in_progress')))
        .returning({ id: demands.id });
      if (acceptanceUpdated.length === 0) throw new ConflictException('需求状态已变更，请刷新后重试');
      await writeDemandStatusLog(tx, {
        demandId: current.demandId,
        action: 'execute_done',
        fromStatus: 'in_progress',
        toStatus: 'pending_acceptance',
        operator: userId,
        note: null,
      });
      return { enteredPendingAcceptance: true, doneCount: totalCount };
    });

    const item: ExecutionItem = await this.loadItem(id);

    const suppressSubmitterNotify: boolean =
      nextStatus === 'done' && outcome.enteredPendingAcceptance;
    const progressReceiverIds: string[] = Array.from(
      new Set([
        current.submitter,
        ...(current.collaborators ?? []),
        ...mentionedUserIds,
        ...ccUserIds,
      ]),
    ).filter(
      (receiverId: string) =>
        Boolean(receiverId) &&
        receiverId !== userId &&
        !(suppressSubmitterNotify && receiverId === current.submitter),
    );

    const progressFields: NotificationField[] = [
      { label: '任务名称', value: current.taskTitle },
      { label: '进度', value: `${fromProgress}% → ${toProgress}%` },
    ];
    if (nextStatus !== current.status) {
      progressFields.push({
        label: '状态',
        value: `${executionStatusLabel(current.status)} → ${executionStatusLabel(nextStatus)}`,
      });
    }
    if (dto.progressNote) {
      progressFields.push({ label: '说明', value: truncateText(dto.progressNote, 100) });
    }
    if (dto.actualWorkdays !== undefined) {
      progressFields.push({ label: '实际工时', value: `${dto.actualWorkdays} 小时` });
    }

    const [progressResult, acceptanceResult]: (
      NotificationSendResult | undefined
    )[] = await Promise.all([
      this.notifyService.sendDemandNotification('execution_progress', {
        receiverIds: progressReceiverIds,
        title: '执行进度更新',
        demandNo: current.demandNo,
        statusText: executionStatusLabel(nextStatus),
        demandTitle: current.demandTitle,
        fields: progressFields,
        linkPath: `/demands/${current.demandId}`,
        origin,
      }),
      outcome.enteredPendingAcceptance
        ? this.notifyService.sendDemandNotification('demand_to_acceptance', {
            receiverIds: [current.submitter],
            title: '需求待验收',
            demandNo: current.demandNo,
            statusText: DEMAND_STATUS_LABELS.pending_acceptance,
            demandTitle: current.demandTitle,
            fields: [
              {
                label: '完成概要',
                value: `全部执行任务已完成（共 ${outcome.doneCount} 项）`,
              },
            ],
            note: '请在需求详情页确认验收结果。',
            linkPath: `/demands/${current.demandId}`,
            origin,
          })
        : undefined,
    ]);

    return {
      ...item,
      notification: combineNotificationResults([progressResult, acceptanceResult]),
    };
  }

  /** 完结后抄送：任务已完成或需求已完结/已归档时，把执行结果补抄送给指定人员 */
  async cc(
    id: string,
    dto: CcExecutionDto,
    userId: string,
    viewerRoles: string[],
    origin: string,
  ): Promise<ExecutionMutationResult> {
    const current: ExecutionContextRow = await this.loadExecutionContext(id);

    if (current.assignee !== userId && !isAdminRoles(viewerRoles)) {
      throw new ForbiddenException('仅任务执行人或管理员可发起抄送');
    }

    const ccEligible: boolean =
      current.status === 'done' ||
      isFinishedDemand(current.demandStatus) ||
      current.demandArchived;
    if (!ccEligible) {
      throw new ConflictException('任务进行中，请通过更新进度提交抄送');
    }

    const mentionedUserIds: string[] = uniqueUserIds(dto.mentionedUserIds ?? []);
    const ccUserIds: string[] = uniqueUserIds(dto.ccUserIds ?? []);
    const receiverIds: string[] = Array.from(
      new Set([...mentionedUserIds, ...ccUserIds]),
    ).filter((receiverId: string) => receiverId.length > 0 && receiverId !== userId);
    if (receiverIds.length === 0) {
      throw new BadRequestException('请选择抄送或@提及至少一位人员');
    }

    await this.db.insert(demandExecutionLogs).values({
      executionId: id,
      demandId: current.demandId,
      action: 'cc',
      operator: userId,
      fromStatus: current.status,
      toStatus: current.status,
      fromProgress: current.progress,
      toProgress: current.progress,
      note: dto.note ?? null,
      mentionedUsers: mentionedUserIds,
      ccUsers: ccUserIds,
    });

    const demandStatusText: string = isDemandStatus(current.demandStatus)
      ? DEMAND_STATUS_LABELS[current.demandStatus]
      : current.demandStatus;
    const ccFields: NotificationField[] = [
      { label: '任务名称', value: current.taskTitle },
      { label: '需求状态', value: demandStatusText },
    ];
    if (dto.note) {
      ccFields.push({ label: '说明', value: truncateText(dto.note, 100) });
    }

    const notification: NotificationSendResult =
      await this.notifyService.sendDemandNotification('execution_cc', {
        receiverIds,
        title: '执行结果抄送',
        demandNo: current.demandNo,
        statusText: executionStatusLabel(current.status),
        demandTitle: current.demandTitle,
        fields: ccFields,
        linkPath: `/demands/${current.demandId}`,
        origin,
      });

    const item: ExecutionItem = await this.loadItem(id);
    return { ...item, notification };
  }

  /** 新增执行人：与原执行人并行，独立新建一条执行任务记录 */
  async addAssignee(
    id: string,
    dto: AddExecutionAssigneeDto,
    userId: string,
    viewerRoles: string[],
    origin: string,
  ): Promise<ExecutionMutationResult> {
    const current: ExecutionContextRow = await this.loadExecutionContext(id);

    if (current.assignee !== userId && !isAdminRoles(viewerRoles)) {
      throw new ForbiddenException('仅任务执行人或管理员可增加执行人');
    }

    if (current.demandStatus !== 'in_progress') {
      throw new ConflictException('仅执行中的需求可增加执行人');
    }

    const estimatedHours = dto.estimatedHours ?? null;
    if (estimatedHours !== null && (!Number.isInteger(estimatedHours) || estimatedHours < 1 || estimatedHours > 999)) {
      throw new BadRequestException('个人预期须为 1 至 999 的整数或留空');
    }
    const newExecutionId = await this.db.transaction(async tx => {
      const [demand] = await tx.select({
        status: demands.status, archived: demands.archived, estimatedWorkload: demands.estimatedWorkload,
        updatedAt: demands.updatedAt,
      }).from(demands).where(eq(demands.id, current.demandId)).for('update');
      if (!demand || demand.archived || demand.status !== 'in_progress') {
        throw new ConflictException('需求已变更，请刷新后重试');
      }
      const tasks = await lockExecutionPlan(tx, current.demandId);
      const source = tasks.find(task => task.id === id && task.status !== 'done');
      if (!source || (source.assignee !== userId && !isAdminRoles(viewerRoles))) {
        throw new ConflictException('原任务已完成或已转交，请刷新后重试');
      }
      if (tasks.some(task => task.status !== 'done' && task.assignee === dto.assigneeId)) {
        throw new BadRequestException('该成员已是本需求的执行人，不可重复指派');
      }
      const plan = allocateTaskHours(demand.estimatedWorkload ?? 0, [
        ...tasks,
        { id: 'new', round: source.round, status: 'pending', estimatedHours, actualWorkdays: null },
      ]);
      if (plan.error) throw new BadRequestException(plan.error);
      if (estimatedHours === null && plan.available > 0 && plan.specified === plan.available) {
        throw new BadRequestException('工时已全部指定，请先在「调整计划」留空一项自动分配，再增加执行人');
      }
      const [created] = await tx.insert(demandExecutions).values({
        demandId: current.demandId,
        taskTitle: dto.taskTitle,
        assignee: dto.assigneeId,
        planStart: dto.planStart ?? todayInShanghai(),
        planEnd: dto.planEnd ?? null,
        estimatedWorkdays: dto.estimatedWorkdays ?? null,
        estimatedHours,
        status: 'pending',
        progress: 0,
      }).returning({ id: demandExecutions.id });
      if (!created) throw new ConflictException('执行任务创建失败');
      const [saved] = await tx.update(demands).set({
        updatedAt: new Date(Math.max(Date.now(), demand.updatedAt.getTime() + 1)), updatedBy: userId,
      }).where(eq(demands.id, current.demandId)).returning({ id: demands.id });
      if (!saved) throw new ConflictException('需求已变化，请刷新后重试');
      const [logged] = await tx.insert(demandExecutionLogs).values({
        executionId: created.id,
        demandId: current.demandId,
        action: 'assignee_add',
        operator: userId,
        fromStatus: null,
        toStatus: 'pending',
        fromProgress: null,
        toProgress: 0,
        note: `新增执行人，独立安排任务「${dto.taskTitle}」（并行于「${current.taskTitle}」）`,
        mentionedUsers: [],
        ccUsers: [],
      }).returning({ id: demandExecutionLogs.id });
      if (!logged) throw new ConflictException('未能记录任务分配，请刷新后重试');
      return created.id;
    }).catch((error: unknown) => {
      if (extractPostgresErrorCode(error) === '55P03') {
        throw new ConflictException('执行任务正在变更，请刷新后重试');
      }
      throw error;
    });
    const receiverIds: string[] = uniqueUserIds([
      dto.assigneeId,
      current.submitter,
    ]).filter((receiverId: string) => receiverId !== userId);

    const notification: NotificationSendResult =
      await this.notifyService.sendDemandNotification('execution_assignee_added', {
        receiverIds,
        title: '新增执行人与执行任务',
        demandNo: current.demandNo,
        statusText: executionStatusLabel('pending'),
        demandTitle: current.demandTitle,
        fields: [
          { label: '任务名称', value: dto.taskTitle },
          { label: '计划开始', value: dto.planStart ?? todayInShanghai() },
          { label: '计划完成', value: dto.planEnd ?? '未填写' },
        ],
        note: '该任务与原执行任务并行推进，互不影响。',
        linkPath: `/demands/${current.demandId}`,
        origin,
      });

    const item: ExecutionItem = await this.loadItem(newExecutionId);
    return { ...item, notification };
  }

  /** 新增协助人：仅追加协作人数组并记录安排说明，不改变任务主体 */
  async addCollaborators(
    id: string,
    dto: AddExecutionCollaboratorDto,
    userId: string,
    viewerRoles: string[],
    origin: string,
  ): Promise<ExecutionMutationResult> {
    const current: ExecutionContextRow = await this.loadExecutionContext(id);

    if (current.assignee !== userId && !isAdminRoles(viewerRoles)) {
      throw new ForbiddenException('仅任务执行人或管理员可增加协助人');
    }

    if (isFinishedDemand(current.demandStatus)) {
      throw new ConflictException('需求已完结，不可添加协助人');
    }
    if (current.status === 'done') {
      throw new ConflictException('已完成的任务不可添加协助人');
    }

    const previousCollaborators: string[] = current.collaborators ?? [];
    const requestedIds: string[] = uniqueUserIds(dto.collaboratorIds ?? []);
    const addedCollaborators: string[] = requestedIds.filter(
      (collaboratorId: string) => !previousCollaborators.includes(collaboratorId),
    );
    if (addedCollaborators.length === 0) {
      throw new BadRequestException('所选人员已在协助人中，无需重复添加');
    }
    const nextCollaborators: string[] = [...previousCollaborators, ...addedCollaborators];

    const updated: { id: string }[] = await this.db
      .update(demandExecutions)
      .set({
        collaborators: nextCollaborators,
        updatedAt: new Date(),
        updatedBy: userId,
      })
      .where(eq(demandExecutions.id, id))
      .returning({ id: demandExecutions.id });
    if (updated.length === 0) throw new NotFoundException('执行任务不存在');

    await this.db.insert(demandExecutionLogs).values({
      executionId: id,
      demandId: current.demandId,
      action: 'collab_add',
      operator: userId,
      fromStatus: null,
      toStatus: null,
      fromProgress: null,
      toProgress: null,
      note: dto.note ?? null,
      mentionedUsers: [],
      ccUsers: [],
    });

    const receiverIds: string[] = uniqueUserIds([
      ...addedCollaborators,
      current.submitter,
    ]).filter((receiverId: string) => receiverId !== userId);

    const notification: NotificationSendResult =
      await this.notifyService.sendDemandNotification('execution_collaborator_added', {
        receiverIds,
        title: '新增任务协助人',
        demandNo: current.demandNo,
        statusText: executionStatusLabel(current.status),
        demandTitle: current.demandTitle,
        fields: [
          { label: '任务名称', value: current.taskTitle },
          { label: '安排说明', value: dto.note ?? '无' },
        ],
        note: '协助人仅可查看任务详情，无需跟进进度。',
        linkPath: `/demands/${current.demandId}`,
        origin,
      });

    const item: ExecutionItem = await this.loadItem(id);
    return { ...item, notification };
  }

  /** 退出协作：仅任务协作者本人可退出 */
  async exitCollaboration(
    id: string,
    userId: string,
    origin: string,
  ): Promise<ExecutionMutationResult> {
    const current: ExecutionContextRow = await this.loadExecutionContext(id);

    if (isFinishedDemand(current.demandStatus)) {
      throw new ConflictException('需求已完结，不可退出协作');
    }
    if (current.status === 'done') {
      throw new ConflictException('已完成的任务不可退出协作');
    }

    const collaborators: string[] = current.collaborators ?? [];
    if (!collaborators.includes(userId)) {
      throw new ForbiddenException('仅任务协助人可退出协作');
    }
    const nextCollaborators: string[] = collaborators.filter(
      (collaboratorId: string) => collaboratorId !== userId,
    );

    const updated: { id: string }[] = await this.db
      .update(demandExecutions)
      .set({
        collaborators: nextCollaborators,
        updatedAt: new Date(),
        updatedBy: userId,
      })
      .where(eq(demandExecutions.id, id))
      .returning({ id: demandExecutions.id });
    if (updated.length === 0) throw new NotFoundException('执行任务不存在');

    await this.db.insert(demandExecutionLogs).values({
      executionId: id,
      demandId: current.demandId,
      action: 'collab_exit',
      operator: userId,
      fromStatus: null,
      toStatus: null,
      fromProgress: null,
      toProgress: null,
      note: '协助人退出协作',
      mentionedUsers: [],
      ccUsers: [],
    });

    const receiverIds: string[] = uniqueUserIds([
      current.assignee,
      current.submitter,
    ]).filter((receiverId: string) => receiverId !== userId);

    const notification: NotificationSendResult =
      await this.notifyService.sendDemandNotification(
        'execution_collaborator_exited',
        {
          receiverIds,
          title: '协助人退出协作',
          demandNo: current.demandNo,
          statusText: executionStatusLabel(current.status),
          demandTitle: current.demandTitle,
          fields: [{ label: '任务名称', value: current.taskTitle }],
          note: '该成员已退出协作，不再接收本任务通知。',
          linkPath: `/demands/${current.demandId}`,
          origin,
        },
      );

    const item: ExecutionItem = await this.loadItem(id);
    return { ...item, notification };
  }

  async transfer(
    id: string,
    dto: TransferExecutionDto,
    userId: string,
    viewerRoles: string[],
    origin: string,
  ): Promise<ExecutionMutationResult> {
    const current: ExecutionContextRow = await this.loadExecutionContext(id);

    if (current.assignee !== userId && !isAdminRoles(viewerRoles)) {
      throw new ForbiddenException('仅任务执行人或管理员可转交');
    }

    if (isFinishedDemand(current.demandStatus)) {
      throw new ConflictException('需求已完结，不可转交');
    }
    if (current.status === 'done') {
      throw new ConflictException('已完成的任务不可转交');
    }
    if (current.assignee === dto.toUserId) {
      throw new BadRequestException('转交对象不能是当前执行人');
    }

    const updated: { id: string }[] = await this.db
      .update(demandExecutions)
      .set({
        assignee: dto.toUserId,
        updatedAt: new Date(),
        updatedBy: userId,
      })
      .where(and(eq(demandExecutions.id, id), eq(demandExecutions.assignee, current.assignee),
        ne(demandExecutions.status, 'done')))
      .returning({ id: demandExecutions.id });
    if (updated.length === 0) throw new ConflictException('任务已完成或已转交，请刷新后重试');

    await writeDemandStatusLog(this.db, {
      demandId: current.demandId,
      action: 'execution_transfer',
      fromStatus: null,
      toStatus: null,
      operator: userId,
      note: `「${current.taskTitle}」转交给新执行人${dto.comment ? `：${dto.comment}` : ''}`,
    });

    await this.db.insert(demandExecutionLogs).values({
      executionId: id,
      demandId: current.demandId,
      action: 'transfer',
      operator: userId,
      fromStatus: null,
      toStatus: null,
      fromProgress: null,
      toProgress: null,
      note: `任务转交给新执行人${dto.comment ? `：${dto.comment}` : ''}`,
      mentionedUsers: [],
      ccUsers: [],
    });

    const userNames: Map<string, string> = await resolveUserNames(this.authService, [
      userId,
    ]);
    const fromName: string = userNames.get(userId) ?? userId;

    const notification: NotificationSendResult =
      await this.notifyService.sendDemandNotification('execution_transferred', {
        receiverIds: [dto.toUserId],
        title: `${fromName}将「${current.taskTitle}」转交给了你`,
        demandNo: current.demandNo,
        statusText: executionStatusLabel(current.status),
        demandTitle: current.demandTitle,
        fields: [
          { label: '任务名称', value: current.taskTitle },
          { label: '转交说明', value: dto.comment ?? '无' },
        ],
        note: '请按计划推进任务并及时更新进度。',
        linkPath: `/demands/${current.demandId}`,
        origin,
      });

    const item: ExecutionItem = await this.loadItem(id);
    return { ...item, notification };
  }

  async gantt(
    query: GanttQueryDto,
    viewer: DemandViewer,
  ): Promise<ExecutionItem[]> {
    const conditions: SQL[] = [eq(demands.archived, false)];
    // 默认只显示未完成任务（含所属需求已完结的）；
    // 显式选择执行状态时状态筛选优先，不叠加已完成排除
    if (!query.includeFinished && !query.status) {
      conditions.push(notInArray(demandExecutions.status, ['done']));
    }
    applyDemandVisibility(this.db, conditions, viewer, query.related);
    if (query.mine) {
      conditions.push(eq(demands.submitter, viewer.userId));
    }
    if (query.assigneeId) {
      conditions.push(sql`(${demandExecutions.assignee}).user_id = ${query.assigneeId}`);
    }
    if (query.status) conditions.push(eq(demandExecutions.status, query.status));
    if (query.from) conditions.push(gte(demandExecutions.planStart, query.from));
    if (query.to) conditions.push(lte(demandExecutions.planStart, query.to));

    const rows: (ExecutionRow & { demandNo: string; demandTitle: string })[] = await this.db
      .select({
        ...EXECUTION_ITEM_COLUMNS,
        demandNo: demands.demandNo,
        demandTitle: demands.title,
      })
      .from(demandExecutions)
      .innerJoin(demands, eq(demandExecutions.demandId, demands.id))
      .where(and(...conditions))
      .orderBy(sql`${demandExecutions.planStart} asc nulls last`, asc(demandExecutions.createdAt))
      .limit(1000);

    const rejectRows: Array<{ demandId: string; createdAt: Date }> = await this.db
      .select({
        demandId: demandStatusLogs.demandId,
        createdAt: demandStatusLogs.createdAt,
      })
      .from(demandStatusLogs)
      .where(
        and(
          eq(demandStatusLogs.action, 'accept_rejected'),
          inArray(
            demandStatusLogs.demandId,
            rows.map((row: ExecutionRow) => row.demandId),
          ),
        ),
      );
    const rejectPointsByDemand = new Map<string, Date[]>();
    for (const reject of rejectRows) {
      rejectPointsByDemand.set(reject.demandId, [
        ...(rejectPointsByDemand.get(reject.demandId) ?? []),
        reject.createdAt,
      ]);
    }

    return rows.map((row: ExecutionRow & { demandNo: string; demandTitle: string }) =>
      toExecutionItem(row, rejectPointsByDemand.get(row.demandId) ?? []),
    );
  }

  private async loadExecutionContext(
    executionId: string,
  ): Promise<ExecutionContextRow> {
    const rows: (Omit<ExecutionContextRow, 'closureMaterials'> & {
      closureMaterials: unknown;
    })[] = await this.db
      .select({
        id: demandExecutions.id,
        demandId: demandExecutions.demandId,
        assignee: demandExecutions.assignee,
        status: demandExecutions.status,
        taskTitle: demandExecutions.taskTitle,
        planStart: demandExecutions.planStart,
        planEnd: demandExecutions.planEnd,
        actualEnd: demandExecutions.actualEnd,
        progress: demandExecutions.progress,
        actualWorkdays: demandExecutions.actualWorkdays,
        collaborators: demandExecutions.collaborators,
        demandStatus: demands.status,
        demandArchived: demands.archived,
        demandNo: demands.demandNo,
        demandTitle: demands.title,
        submitter: demands.submitter,
        executionMode: demands.executionMode,
        closureMaterials: demands.closureMaterials,
      })
      .from(demandExecutions)
      .innerJoin(demands, eq(demandExecutions.demandId, demands.id))
      .where(eq(demandExecutions.id, executionId))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('执行任务不存在');
    const { closureMaterials, ...rest } = rows[0];
    return { ...rest, closureMaterials: normalizeClosureMaterials(closureMaterials) };
  }

  private async loadItem(executionId: string): Promise<ExecutionItem> {
    const rows: (ExecutionRow & { demandNo: string; demandTitle: string })[] = await this.db
      .select({
        ...EXECUTION_ITEM_COLUMNS,
        demandNo: demands.demandNo,
        demandTitle: demands.title,
      })
      .from(demandExecutions)
      .innerJoin(demands, eq(demandExecutions.demandId, demands.id))
      .where(eq(demandExecutions.id, executionId))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('执行任务不存在');
    const rejectRows: Array<{ createdAt: Date }> = await this.db
      .select({ createdAt: demandStatusLogs.createdAt })
      .from(demandStatusLogs)
      .where(
        and(
          eq(demandStatusLogs.demandId, rows[0].demandId),
          eq(demandStatusLogs.action, 'accept_rejected'),
        ),
      );
    const item: ExecutionItem = toExecutionItem(
      rows[0],
      rejectRows.map((reject: { createdAt: Date }) => reject.createdAt),
    );
    const logRows: ExecutionLogRow[] = await this.db
      .select({
        id: demandExecutionLogs.id,
        executionId: demandExecutionLogs.executionId,
        action: demandExecutionLogs.action,
        operator: demandExecutionLogs.operator,
        fromStatus: demandExecutionLogs.fromStatus,
        toStatus: demandExecutionLogs.toStatus,
        fromProgress: demandExecutionLogs.fromProgress,
        toProgress: demandExecutionLogs.toProgress,
        note: demandExecutionLogs.note,
        mentionedUsers: demandExecutionLogs.mentionedUsers,
        ccUsers: demandExecutionLogs.ccUsers,
        createdAt: demandExecutionLogs.createdAt,
      })
      .from(demandExecutionLogs)
      .where(eq(demandExecutionLogs.executionId, executionId))
      .orderBy(desc(demandExecutionLogs.createdAt));
    item.executionLogs = logRows.map((logRow: ExecutionLogRow) =>
      toExecutionLogItem(logRow),
    );
    return item;
  }
}
