import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { lockExecutionPlan } from '@server/common/execution-plan';
import { allocateTaskHours } from '@shared/task-hours';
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
  ilike,
  inArray,
  like,
  lt,
  max,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  approvalTasks,
  demandCategories,
  demandComments,
  demandDeleteLogs,
  demandExecutionLogs,
  demandExecutions,
  demandRecycleBin,
  demands,
  demandStatusLogs,
  departments,
} from '@server/database/schema';
import {
  ARCHIVABLE_STATUSES,
  DEFAULT_HIDDEN_STATUSES,
  DEMAND_PHASE_LABELS,
  DEMAND_PRIORITY_LABELS,
  DEMAND_STATUS_GROUP_MEMBERS,
  DEMAND_STATUS_LABELS,
  isApprovalTaskStatus,
  isDemandPriority,
  isDemandStatus,
  isEvaluationConclusion,
  isExecutionLogAction,
} from '@shared/api.interface';
import type {
  ApprovalTaskItem,
  ApprovalTaskStatus,
  Attachment,
  BatchDeleteResponse,
  ClosureMaterial,
  CommitteeFocusItem,
  CommitteeFocusResult,
  CommentItem,
  DashboardData,
  DashboardInProgressItem,
  DashboardStats,
  DashboardTodo,
  DemandDetail,
  DemandBatchCcResponse,
  DemandListResult,
  DemandPhase,
  DemandPhaseSegment,
  DemandPriority,
  DemandStatus,
  DemandSummary,
  DemandTimelineItem,
  EvaluationConclusion,
  ExecutionItem,
  ExecutionLogItem,
  ExecutionStatus,
  ManagedRole,
  MyDepartmentResult,
  NotificationSendResult,
  PoolCountsResult,
  RecycleBinItem,
  RecycleBinListResult,
  RecycleBinMutationResponse,
  StatusLogItem,
} from '@shared/api.interface';
import {
  applyDemandVisibility,
  buildDemandVisibility,
  isAdminRoles,
  type DemandViewer,
} from '@server/common/demand-visibility';
import {
  restoreDemandStatusLogs,
  writeDemandStatusLog,
  writeDemandStatusLogBatch,
  type DemandStatusLogSnapshotItem,
} from '@server/common/demand-status-log';
import { EDITABLE_STATUSES } from '@server/common/demand-permissions';
import {
  assembleDemandSummaries,
  demandSummaryColumns,
  loadDemandSummary,
  mapDemandSummary,
  type DemandSummaryRow,
} from '@server/common/demand-summary';
import { isCurrentPendingNode } from '@server/common/approval-current-node';
import { normalizeClosureMaterials } from '@server/common/closure-materials';
import {
  shouldEnqueueForEvaluation,
  countQueueAhead,
  priorityReleaseQueuedDemand,
  releaseQueuedDemands,
} from '@server/common/queue-release';
import { resolveUserNames } from '@server/common/user-names';
import { extractPostgresErrorCode } from '@server/common/utils/postgres-error';
import { AdminConfigService } from '../admin-config/admin-config.service';
import { ApprovalsService } from '../approvals/approvals.service';
import type { ApprovalChain, ApprovalChainNode } from '../approvals/approvals.service';
import {
  NotifyService,
  type NotificationField,
  type NotificationTriggerKey,
} from '../notify/notify.service';
import { RoleManagerService } from '../role-manager/role-manager.service';
import { FeishuService } from '../feishu/feishu.service';
import type {
  AcceptDto,
  AssignExecutionDto,
  AssignFirstApproverDto,
  CcDemandDto,
  BatchCcDemandDto,
  CreateCommentDto,
  CreateDemandDto,
  DemandFilterQueryDto,
  DemandListQueryDto,
  DemandTimelineQueryDto,
  EvaluateDto,
  RateDto,
  ResubmitDto,
  SaveClosureMaterialsDto,
  UpdateDemandDto,
  UpdateDemandPlanDto,
} from './demands.dto';
import { RecycleBinQueryDto } from './demand-recycle-bin.dto';

const MAX_TIMELINE_ROWS = 200;
const MAX_COMMITTEE_ROWS = 50;
const STATUS_TO_PHASE: Record<
  Exclude<DemandStatus, 'closed' | 'cancelled' | 'declined'>,
  DemandPhase
> = {
  new: 'new',
  pending_assignment: 'pending_assignment',
  rejected: 'rejected',
  queued: 'queued',
  evaluating: 'evaluating',
  on_hold: 'on_hold',
  scheduled: 'scheduled',
  in_progress: 'in_progress',
  pending_acceptance: 'pending_acceptance',
};
const MAX_DEMAND_NO_ATTEMPTS = 5;
const CANCELLABLE_STATUSES: DemandStatus[] = [
  'new',
  'pending_assignment',
  'queued',
  'evaluating',
  'on_hold',
  'scheduled',
  'in_progress',
  'pending_acceptance',
];
/** 需求全部业务列（回收站快照与恢复写回的镜像列，不含回收站自身字段与审计列） */
const demandMirrorColumns = {
  id: demands.id,
  demandNo: demands.demandNo,
  title: demands.title,
  description: demands.description,
  categoryId: demands.categoryId,
  priority: demands.priority,
  expectedDate: demands.expectedDate,
  attachments: demands.attachments,
  department: demands.department,
  submitter: demands.submitter,
  status: demands.status,
  evaluationConclusion: demands.evaluationConclusion,
  estimatedWorkload: demands.estimatedWorkload,
  evaluatedBy: demands.evaluatedBy,
  evaluatedAt: demands.evaluatedAt,
  evaluationFeedback: demands.evaluationFeedback,
  plannedLaunchDate: demands.plannedLaunchDate,
  executionMode: demands.executionMode,
  collaborators: demands.collaborators,
  onHoldReason: demands.onHoldReason,
  onHoldContact: demands.onHoldContact,
  declinedReason: demands.declinedReason,
  closureMaterials: demands.closureMaterials,
  archived: demands.archived,
  rating: demands.rating,
  ratedAt: demands.ratedAt,
  departmentId: demands.departmentId,
  createdAt: demands.createdAt,
};
interface ViewerContext {
  userId: string;
  roles?: string[];
}

/** 新建/编辑/重新提交共用的需求内容字段（部门字段单独传递） */
interface DemandContentPayload {
  title: string;
  description: string;
  categoryId: string;
  priority: DemandPriority;
  expectedDate: string | null;
  attachments: Attachment[];
}

/** demands 业务列镜像（删除入回收站 / 恢复回 demands 共用） */
interface DemandSnapshotRow {
  id: string;
  demandNo: string;
  title: string;
  description: string;
  categoryId: string | null;
  priority: string;
  expectedDate: string | null;
  attachments: unknown;
  department: string;
  submitter: string;
  status: string;
  evaluationConclusion: string | null;
  estimatedWorkload: number | null;
  evaluatedBy: string | null;
  evaluatedAt: Date | null;
  evaluationFeedback: string | null;
  plannedLaunchDate: string | null;
  executionMode: string | null;
  collaborators: string[] | null;
  onHoldReason: string | null;
  onHoldContact: string | null;
  declinedReason: string | null;
  closureMaterials: unknown;
  archived: boolean;
  rating: number | null;
  ratedAt: Date | null;
  departmentId: string | null;
  createdAt: Date;
}

interface RecycleBinRow {
  id: string;
  demandNo: string;
  title: string;
  categoryName: string | null;
  department: string;
  departmentId: string | null;
  submitter: string;
  status: string;
  priority: string;
  archived: boolean;
  deletedBy: string;
  deletedAt: Date;
}

interface DetailRow extends DemandSummaryRow {
  description: string;
  attachments: unknown;
  evaluationFeedback: string | null;
  plannedLaunchDate: string | null;
  executionMode: string | null;
  estimatedWorkload: number | null;
  collaborators: string[] | null;
  onHoldReason: string | null;
  onHoldContact: string | null;
  declinedReason: string | null;
  closureMaterials: unknown;
  evaluatedBy: string | null;
  evaluatedAt: Date | null;
  ratedAt: Date | null;
}

interface TaskRow {
  id: string;
  demandId: string;
  nodeOrder: number;
  nodeName: string;
  approverType: string;
  approverUser: string;
  status: string;
  comment: string | null;
  actedAt: Date | null;
  createdAt: Date;
  evaluationConclusion: string | null;
  evaluationPayload: unknown;
  signMode: string;
}

interface ExecutionRow {
  id: string;
  demandId: string;
  taskTitle: string;
  assignee: string;
  planStart: string | null;
  planEnd: string | null;
  actualEnd: string | null;
  status: string;
  progress: number;
  estimatedWorkdays: number | null;
  estimatedHours: number | null;
  actualWorkdays: number | null;
  collaborators: string[] | null;
  progressNote: string | null;
  createdAt: Date;
  updatedAt: Date;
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

interface LogRow {
  id: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  operator: string | null;
  note: string | null;
  createdAt: Date;
}

interface CommentRow {
  id: string;
  author: string;
  content: string;
  createdAt: Date;
}

interface TimelineRow {
  id: string;
  demandNo: string;
  title: string;
  department: string;
  status: string;
  archived: boolean;
  createdAt: Date;
}

interface ApprovalTodoRow {
  refId: string;
  nodeName: string;
  demandId: string;
  demandNo: string;
  demandTitle: string;
  createdAt: Date;
}

interface ExecutionTodoRow {
  refId: string;
  taskTitle: string;
  status: string;
  demandId: string;
  demandNo: string;
  demandTitle: string;
  createdAt: Date;
}

interface AcceptanceTodoRow {
  demandId: string;
  demandNo: string;
  demandTitle: string;
  createdAt: Date;
}

type EvaluationTaskRow = Pick<TaskRow,
  'id' | 'nodeOrder' | 'createdAt' | 'approverUser' | 'status' | 'signMode' |
  'evaluationConclusion' | 'evaluationPayload'
>;

interface EvaluationFields {
  evaluationFeedback: string;
  plannedLaunchDate: string | null;
  executionMode: string | null;
  estimatedWorkload: number | null;
  assigneeId: string | null;
  collaboratorIds: string[];
  onHoldReason: string | null;
  onHoldContactId: string | null;
  declinedReason: string | null;
  priority?: 'urgent' | 'medium' | 'low';
}

interface TodoCandidate {
  kind: 'approval' | 'execution' | 'acceptance' | 'evaluation';
  refId: string;
  demandId: string;
  demandNo: string;
  demandTitle: string;
  note: string;
  createdAt: Date;
}

interface InProgressRow {
  id: string;
  demandNo: string;
  title: string;
  status: string;
  priority: string;
  updatedAt: Date;
}

interface CommitteeRow {
  id: string;
  demandNo: string;
  title: string;
  department: string;
  status: string;
  submitter: string;
  createdAt: Date;
  onHoldReason: string | null;
  onHoldContact: string | null;
}

const detailColumns = {
  ...demandSummaryColumns,
  description: demands.description,
  attachments: demands.attachments,
  evaluationFeedback: demands.evaluationFeedback,
  plannedLaunchDate: demands.plannedLaunchDate,
  executionMode: demands.executionMode,
  estimatedWorkload: demands.estimatedWorkload,
  collaborators: demands.collaborators,
  onHoldReason: demands.onHoldReason,
  onHoldContact: demands.onHoldContact,
  declinedReason: demands.declinedReason,
  closureMaterials: demands.closureMaterials,
  evaluatedBy: demands.evaluatedBy,
  evaluatedAt: demands.evaluatedAt,
  ratedAt: demands.ratedAt,
};

@Injectable()
export class DemandsService {  private readonly logger = new Logger(DemandsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly authService: AuthNPaasService,
    private readonly approvalsService: ApprovalsService,
    private readonly adminConfigService: AdminConfigService,
    private readonly notifyService: NotifyService,
    private readonly roleManagerService: RoleManagerService,
    private readonly feishuService: FeishuService,
  ) {}

  /** 当前用户所属部门：飞书部门 → departments 匹配（启用部门，小类优先）；任一步失败 fail-soft 返回 null */
  async resolveMyDepartment(userId: string): Promise<MyDepartmentResult> {
    try {
      const [openId] = await this.authService.getBatchOpenIds([userId], {
        feishuClientId: this.feishuService.getAppId(),
      });
      if (!openId) return { departmentId: null };
      const openDepartmentIds = await this.feishuService.getUserDepartmentIds(openId);
      if (openDepartmentIds.length === 0) return { departmentId: null };
      const rows: { id: string; parentId: string | null }[] = await this.db
        .select({ id: departments.id, parentId: departments.parentId })
        .from(departments)
        .where(
          and(
            inArray(departments.openDepartmentId, openDepartmentIds),
            eq(departments.enabled, true),
          ),
        );
      const child = rows.find((row) => row.parentId !== null);
      return { departmentId: child?.id ?? rows[0]?.id ?? null };
    } catch (error) {
      this.logger.warn(`解析用户所属部门失败：${String(error)}`);
      return { departmentId: null };
    }
  }

  /** leaf 规则：所选分类下有启用小类时必须选到小类 */
  private async assertLeafCategory(categoryId: string | null | undefined): Promise<void> {
    if (!categoryId) return;
    const children: { id: string }[] = await this.db
      .select({ id: demandCategories.id })
      .from(demandCategories)
      .where(and(eq(demandCategories.parentId, categoryId), eq(demandCategories.enabled, true)))
      .limit(1);
    if (children.length > 0) {
      throw new BadRequestException('该分类下已配置小类，请选择具体小类');
    }
  }

  /** 部门（按 id）必须存在于 departments 表；大类下有启用小类时必须选到小类 */
  private async resolveDepartment(
    departmentId: string,
    requireLeaf: boolean,
  ): Promise<{ id: string; name: string }> {
    const id: string = (departmentId ?? '').trim();
    if (id.length === 0) {
      throw new BadRequestException('部门不存在，请从通讯录下拉中选择');
    }
    const [row] = await this.db
      .select({
        id: departments.id,
        name: departments.name,
        parentId: departments.parentId,
      })
      .from(departments)
      .where(eq(departments.id, id))
      .limit(1);
    if (!row) {
      throw new BadRequestException('部门不存在，请从通讯录下拉中选择');
    }
    if (requireLeaf && row.parentId === null) {
      const [child] = await this.db
        .select({ id: departments.id })
        .from(departments)
        .where(and(eq(departments.parentId, row.id), eq(departments.enabled, true)))
        .limit(1);
      if (child) {
        throw new BadRequestException('该部门下已配置小类，请选择具体小类');
      }
    }
    return { id: row.id, name: row.name };
  }

  /** 部门必须存在于 departments 表（按部门 id 查，重新提交部门只读时校验用） */
  private async assertDepartmentExistsById(departmentId: string): Promise<void> {
    const rows: { id: string }[] = await this.db
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.id, departmentId))
      .limit(1);
    if (rows.length === 0) {
      throw new BadRequestException('部门不存在，请从通讯录下拉中选择');
    }
  }

  async create(
    viewer: DemandViewer,
    dto: CreateDemandDto,
    origin: string,
  ): Promise<DemandSummary> {
    await this.assertLeafCategory(dto.categoryId);
    const department: { id: string; name: string } = await this.resolveDepartment(
      dto.departmentId,
      true,
    );
    const chain: ApprovalChain = await this.approvalsService.resolveApprovalChain({
      categoryId: dto.categoryId ?? null,
      priority: dto.priority,
      submitter: viewer.userId,
    });

    const baseSequence = (await this.countDemandsOfToday()) + 1;

    let demandId: string | null = null;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < MAX_DEMAND_NO_ATTEMPTS && demandId === null; attempt += 1) {
      const demandNo = buildDemandNo(new Date(), baseSequence + attempt);
      try {
        demandId = await this.db.transaction(async (tx): Promise<string> => {
          const initialStatus = await this.chainStatus(tx, chain);
          const [created] = await tx
            .insert(demands)
            .values({
              demandNo,
              title: dto.title,
              description: dto.description,
              categoryId: dto.categoryId ?? null,
              priority: dto.priority,
              expectedDate: dto.expectedDate ?? null,
              attachments: dto.attachments ?? [],
              department: department.name,
              departmentId: department.id,
              submitter: viewer.userId,
              status: initialStatus,
            })
            .returning({ id: demands.id });

          if (chain.nodes.length > 0) {
            await tx.insert(approvalTasks).values(
              chain.nodes.map((node: ApprovalChainNode) => ({
                demandId: created.id,
                nodeOrder: node.nodeOrder,
                nodeName: node.nodeName,
                approverType: node.approverType,
                approverUser: node.approverUserId,
                status: node.skip ? 'skipped' : 'pending', comment: node.skip, actedAt: node.skip ? new Date() : null,
                signMode: node.signMode,
                evaluationPayload: node.evaluationPayload,
              })),
            );
          }

          await writeDemandStatusLog(tx, {
            demandId: created.id,
            action: 'create',
            fromStatus: null,
            toStatus: initialStatus,
            operator: viewer.userId,
          });

          return created.id;
        });
      } catch (error) {
        if (extractPostgresErrorCode(error) !== '23505') throw error;
        lastError = error;
      }
    }

    if (demandId === null) {
      this.logger.error(
        '需求编号生成连续冲突',
        lastError instanceof Error ? lastError.stack : String(lastError),
      );
      throw new ConflictException('需求编号生成冲突，请稍后重试');
    }

    const summary = await this.loadSummaryById(demandId, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    await this.notifyStart(summary, chain, origin);
    return summary;
  }

  async list(
    viewer: ViewerContext,
    query: DemandListQueryDto,
  ): Promise<DemandListResult> {
    const where = this.buildWhere(query, viewer);
    const [{ total }] = await this.db.select({ total: count() }).from(demands).where(where);

    const rows: DemandSummaryRow[] = await this.db
      .select(demandSummaryColumns)
      .from(demands)
      .leftJoin(demandCategories, eq(demands.categoryId, demandCategories.id))
      .where(where)
      .orderBy(desc(demands.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      items: await assembleDemandSummaries(this.db, viewer, rows),
      total,
      page: query.page,
      pageSize: query.pageSize,
      viewerIsAdmin: isAdminRoles(viewer.roles),
    };
  }

  async listTimeline(
    viewer: ViewerContext,
    query: DemandTimelineQueryDto,
  ): Promise<DemandTimelineItem[]> {
    const conditions: SQL[] = [];
    // includeFinished 打开后归档需求照常显示（甘特图「显示已完结及已归档」开关）
    if (!query.includeFinished) {
      conditions.push(eq(demands.archived, false));
    }
    applyDemandVisibility(this.db, conditions, viewer, query.related === true);
    if (query.mine) {
      conditions.push(eq(demands.submitter, viewer.userId));
    }
    if (query.from) {
      conditions.push(gte(demands.createdAt, startOfBusinessDay(query.from)));
    }
    if (query.to) {
      conditions.push(lt(demands.createdAt, startOfNextBusinessDay(query.to)));
    }
    if (query.statusGroup) {
      conditions.push(
        inArray(demands.status, DEMAND_STATUS_GROUP_MEMBERS[query.statusGroup]),
      );
    }
    if (!query.statusGroup && !query.includeFinished) {
      conditions.push(notInArray(demands.status, ARCHIVABLE_STATUSES));
    }

    const rows: TimelineRow[] = await this.db
      .select({
        id: demands.id,
        demandNo: demands.demandNo,
        title: demands.title,
        department: demands.department,
        status: demands.status,
        archived: demands.archived,
        createdAt: demands.createdAt,
      })
      .from(demands)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(demands.createdAt))
      .limit(MAX_TIMELINE_ROWS);

    if (rows.length === 0) return [];

    const ids: string[] = rows.map((row: TimelineRow) => row.id);

    const logRows: Array<LogRow & { demandId: string }> = await this.db
      .select({
        demandId: demandStatusLogs.demandId,
        id: demandStatusLogs.id,
        action: demandStatusLogs.action,
        fromStatus: demandStatusLogs.fromStatus,
        toStatus: demandStatusLogs.toStatus,
        operator: demandStatusLogs.operator,
        note: demandStatusLogs.note,
        createdAt: demandStatusLogs.createdAt,
      })
      .from(demandStatusLogs)
      .where(inArray(demandStatusLogs.demandId, ids))
      .orderBy(asc(demandStatusLogs.createdAt));

    const logsByDemand = new Map<
      string,
      Array<LogRow & { demandId: string }>
    >();
    for (const log of logRows) {
      logsByDemand.set(log.demandId, [
        ...(logsByDemand.get(log.demandId) ?? []),
        log,
      ]);
    }

    return rows.map(
      (row: TimelineRow): DemandTimelineItem =>
        this.buildTimelineItem(row, logsByDemand.get(row.id) ?? []),
    );
  }

  private buildTimelineItem(
    row: TimelineRow,
    logs: Array<LogRow & { demandId: string }>,
  ): DemandTimelineItem {
    const anchors: Array<{ at: Date; status: DemandStatus }> = [
      { at: row.createdAt, status: 'new' },
    ];
    for (const log of logs) {
      if (!log.toStatus) continue;
      const status = normalizeLegacyStatus(log.toStatus);
      if (!status) continue;
      anchors.push({ at: log.createdAt, status });
    }

    const segments: DemandPhaseSegment[] = [];
    let closedAt: string | null = null;
    let terminatedAt: string | null = null;
    let declinedAt: string | null = null;
    for (let i = 0; i < anchors.length; i += 1) {
      const anchor = anchors[i];
      const next = anchors[i + 1];
      if (!isPhasedDemandStatus(anchor.status)) {
        // 首个完结锚点胜出：回收站恢复回写历史后，restore 日志的完结锚点晚于真实验收时刻
        if (anchor.status === 'closed') {
          if (closedAt === null) closedAt = anchor.at.toISOString();
        } else if (anchor.status === 'declined') {
          if (declinedAt === null) declinedAt = anchor.at.toISOString();
        } else if (terminatedAt === null) {
          terminatedAt = anchor.at.toISOString();
        }
        continue;
      }
      segments.push({
        phase: STATUS_TO_PHASE[anchor.status],
        start: anchor.at.toISOString(),
        end: next ? next.at.toISOString() : null,
        label: DEMAND_PHASE_LABELS[STATUS_TO_PHASE[anchor.status]],
      });
    }

    return {
      demandId: row.id,
      demandNo: row.demandNo,
      title: row.title,
      department: row.department,
      currentStatus: toStatus(row.status),
      archived: row.archived,
      segments,
      closedAt,
      terminatedAt,
      declinedAt,
    };
  }

  async detail(id: string, viewer: ViewerContext): Promise<DemandDetail> {
    const [row] = await this.db
      .select(detailColumns)
      .from(demands)
      .leftJoin(demandCategories, eq(demands.categoryId, demandCategories.id))
      .where(
        and(
          eq(demands.id, id),
          isAdminRoles(viewer.roles)
            ? undefined
            : buildDemandVisibility(this.db, viewer.userId),
        ),
      )
      .limit(1);

    if (!row) throw new NotFoundException('需求不存在');

    const taskRows: TaskRow[] = await this.db
      .select({
        id: approvalTasks.id,
        demandId: approvalTasks.demandId,
        nodeOrder: approvalTasks.nodeOrder,
        nodeName: approvalTasks.nodeName,
        approverType: approvalTasks.approverType,
        approverUser: approvalTasks.approverUser,
        status: approvalTasks.status,
        comment: approvalTasks.comment,
        actedAt: approvalTasks.actedAt,
        createdAt: approvalTasks.createdAt,
        evaluationConclusion: approvalTasks.evaluationConclusion,
        evaluationPayload: approvalTasks.evaluationPayload,
        signMode: approvalTasks.signMode,
      })
      .from(approvalTasks)
      .where(eq(approvalTasks.demandId, id))
      .orderBy(asc(approvalTasks.nodeOrder), asc(approvalTasks.createdAt));

    const executionRows: ExecutionRow[] = await this.db
      .select({
        id: demandExecutions.id,
        demandId: demandExecutions.demandId,
        taskTitle: demandExecutions.taskTitle,
        assignee: demandExecutions.assignee,
        planStart: demandExecutions.planStart,
        planEnd: demandExecutions.planEnd,
        actualEnd: demandExecutions.actualEnd,
        status: demandExecutions.status,
        progress: demandExecutions.progress,
        estimatedWorkdays: demandExecutions.estimatedWorkdays,
        estimatedHours: demandExecutions.estimatedHours,
        actualWorkdays: demandExecutions.actualWorkdays,
        collaborators: demandExecutions.collaborators,
        progressNote: demandExecutions.progressNote,
        createdAt: demandExecutions.createdAt,
        updatedAt: demandExecutions.updatedAt,
      })
      .from(demandExecutions)
      .where(eq(demandExecutions.demandId, id))
      .orderBy(asc(demandExecutions.createdAt));

    const executionIds: string[] = executionRows.map(
      (execution: ExecutionRow) => execution.id,
    );
    const executionLogRows: ExecutionLogRow[] =
      executionIds.length === 0
        ? []
        : await this.db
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
            .where(inArray(demandExecutionLogs.executionId, executionIds))
            .orderBy(desc(demandExecutionLogs.createdAt));
    const logsByExecution = new Map<string, ExecutionLogItem[]>();
    for (const logRow of executionLogRows) {
      const logItem: ExecutionLogItem = {
        id: logRow.id,
        executionId: logRow.executionId,
        action: isExecutionLogAction(logRow.action) ? logRow.action : 'progress',
        operatorId: logRow.operator,
        fromStatus: logRow.fromStatus,
        toStatus: logRow.toStatus,
        fromProgress: logRow.fromProgress,
        toProgress: logRow.toProgress,
        note: logRow.note,
        mentionedUserIds: logRow.mentionedUsers ?? [],
        ccUserIds: logRow.ccUsers ?? [],
        createdAt: logRow.createdAt.toISOString(),
      };
      logsByExecution.set(logRow.executionId, [
        ...(logsByExecution.get(logRow.executionId) ?? []),
        logItem,
      ]);
    }

    const logRows: LogRow[] = await this.db
      .select({
        id: demandStatusLogs.id,
        action: demandStatusLogs.action,
        fromStatus: demandStatusLogs.fromStatus,
        toStatus: demandStatusLogs.toStatus,
        operator: demandStatusLogs.operator,
        note: demandStatusLogs.note,
        createdAt: demandStatusLogs.createdAt,
      })
      .from(demandStatusLogs)
      .where(eq(demandStatusLogs.demandId, id))
      .orderBy(asc(demandStatusLogs.createdAt));

    const commentRows: CommentRow[] = await this.db
      .select({
        id: demandComments.id,
        author: demandComments.author,
        content: demandComments.content,
        createdAt: demandComments.createdAt,
      })
      .from(demandComments)
      .where(eq(demandComments.demandId, id))
      .orderBy(desc(demandComments.createdAt));

    // 先排序再隐藏评估明细，所有查看者看到的评估人顺序与定案时相同。
    taskRows.sort(compareEvaluationTasks);
    const pendingTask = taskRows.find((task: TaskRow) => task.status === 'pending');
    // 除当前执行人外，仅管理员与评估人可见计划工时，包括原评估快照及调整记录。
    const canViewEstimate = isAdminRoles(viewer.roles) ||
      row.evaluatedBy === viewer.userId ||
      taskRows.some((task) => task.approverType === 'evaluation' &&
        task.approverUser === viewer.userId && task.status === 'pending') ||
      (!row.archived && row.status === 'in_progress' && executionRows.some((task) =>
        task.assignee === viewer.userId && (task.status === 'pending' || task.status === 'in_progress'),
      ));
    const approvalTaskItems: ApprovalTaskItem[] = taskRows.map((task: TaskRow) => ({
      id: task.id,
      demandId: task.demandId,
      nodeOrder: task.nodeOrder,
      nodeName: task.nodeName,
      approverType: toApproverType(task.approverType),
      approverId: task.approverUser,
      status: toApprovalTaskStatus(task.status),
      comment: task.comment,
      actedAt: toIsoOrNull(task.actedAt),
      createdAt: task.createdAt.toISOString(),
      evaluationConclusion: isEvaluationConclusion(task.evaluationConclusion)
        ? task.evaluationConclusion
        : null,
      evaluationPayload: canViewEstimate ? toPayloadRecord(task.evaluationPayload) : null,
      signMode: task.signMode === 'all' ? 'all' : 'any',
    }));

    const rejectPoints: Date[] = logRows
      .filter((log: LogRow) => log.action === 'accept_rejected')
      .map((log: LogRow) => log.createdAt);
    const executionItems: ExecutionItem[] = executionRows.map((execution: ExecutionRow) => ({
      id: execution.id,
      demandId: execution.demandId,
      round:
        1 +
        rejectPoints.filter(
          (point: Date) => point.getTime() <= execution.createdAt.getTime(),
        ).length,
      demandNo: row.demandNo,
      demandTitle: row.title,
      taskTitle: execution.taskTitle,
      assigneeId: execution.assignee,
      planStart: execution.planStart,
      planEnd: execution.planEnd,
      actualEnd: execution.actualEnd,
      status: toExecutionStatus(execution.status),
      progress: execution.progress,
      estimatedWorkdays: execution.estimatedWorkdays,
      estimatedHours: canViewEstimate ? execution.estimatedHours ?? null : null,
      actualWorkdays: execution.actualWorkdays,
      collaboratorIds: execution.collaborators ?? [],
      progressNote: execution.progressNote,
      executionLogs: logsByExecution.get(execution.id) ?? [],
      createdAt: execution.createdAt.toISOString(),
      updatedAt: execution.updatedAt.toISOString(),
    }));

    const statusLogItems: StatusLogItem[] = logRows.map((log: LogRow) => ({
      id: log.id,
      action: log.action,
        fromStatus: log.fromStatus === null ? null : toStatus(log.fromStatus),
        toStatus: log.toStatus === null ? null : toStatus(log.toStatus),
      operatorId: log.operator,
      note: log.action === 'plan_update' && !canViewEstimate ? null : log.note,
      createdAt: log.createdAt.toISOString(),
    }));

    const commentItems: CommentItem[] = commentRows.map((comment: CommentRow) => ({
      id: comment.id,
      authorId: comment.author,
      content: comment.content,
      createdAt: comment.createdAt.toISOString(),
    }));

    const evaluationAssigneeIds: string[] = Array.from(
      new Set(
        taskRows
          .filter(
            (task: TaskRow): boolean =>
              task.status === 'pending' && task.approverType === 'evaluation',
          )
          .map((task: TaskRow): string => task.approverUser),
      ),
    );

    const executionAssigneeIds: string[] = Array.from(
      new Set(executionRows.map((execution: ExecutionRow): string => execution.assignee)),
    );

    const queueAheadCount: number | null =
      row.status === 'queued'
        ? await countQueueAhead(this.db, id, row.createdAt)
        : null;

    return {
      ...mapDemandSummary(
        row,
        pendingTask ?? null,
        evaluationAssigneeIds,
        executionAssigneeIds,
        viewer,
      ),
      viewerIsAdmin: isAdminRoles(viewer.roles),
      viewerIsSubmitter: row.submitter === viewer.userId,
      description: row.description,
      attachments: normalizeAttachments(row.attachments),
      evaluationFeedback: row.evaluationFeedback,
      plannedLaunchDate: row.plannedLaunchDate,
      executionMode: toExecutionModeOrNull(row.executionMode),
      estimatedWorkload: canViewEstimate ? row.estimatedWorkload : null,
      collaboratorIds: row.collaborators ?? [],
      onHoldReason: row.onHoldReason,
      onHoldContactId: row.onHoldContact,
      declinedReason: row.declinedReason,
      closureMaterials: normalizeClosureMaterials(row.closureMaterials),
      evaluatedById: row.evaluatedBy,
      evaluatedAt: toIsoOrNull(row.evaluatedAt),
      ratedAt: toIsoOrNull(row.ratedAt),
      approvalTasks: approvalTaskItems,
      executions: executionItems,
      statusLogs: statusLogItems,
      comments: commentItems,
      queueAheadCount,
    };
  }

  async resubmit(
    viewer: DemandViewer,
    id: string,
    dto: ResubmitDto,
    origin: string,
  ): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({
        id: demands.id,
        submitter: demands.submitter,
        status: demands.status,
        departmentId: demands.departmentId,
      })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.submitter !== viewer.userId) throw new ForbiddenException('仅需求提交人可重新提交');
    if (existing.status !== 'rejected') throw new ConflictException('当前状态不可重新提交');

    // 部门只读：按需求存量部门 id 校验部门仍存在（存量孤儿行 departmentId 为空时跳过）
    if (existing.departmentId !== null) {
      await this.assertDepartmentExistsById(existing.departmentId);
    }

    const chain: ApprovalChain = await this.approvalsService.resolveApprovalChain({
      categoryId: dto.categoryId ?? null,
      priority: dto.priority,
      submitter: viewer.userId,
    });

    await this.resetApprovalFlow({
      demandId: id,
      dto,
      fromStatus: 'rejected',
      allowedStatuses: ['rejected'],
      chain,
      action: 'resubmit',
      operator: viewer.userId,
      keepOldTasks: true,
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    await this.notifyStart(summary, chain, origin);
    return summary;
  }

  async edit(
    viewer: DemandViewer,
    id: string,
    dto: UpdateDemandDto,
    origin: string,
  ): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({ id: demands.id, submitter: demands.submitter, status: demands.status })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.submitter !== viewer.userId) throw new ForbiddenException('仅需求提交人可编辑');
    const currentStatus: DemandStatus = toStatus(existing.status);
    if (!EDITABLE_STATUSES.includes(currentStatus)) {
      throw new ForbiddenException('当前状态不可编辑');
    }

    const department: { id: string; name: string } = await this.resolveDepartment(
      dto.departmentId,
      true,
    );

    const chain: ApprovalChain = await this.approvalsService.resolveApprovalChain({
      categoryId: dto.categoryId ?? null,
      priority: dto.priority,
      submitter: viewer.userId,
    });

    await this.resetApprovalFlow({
      demandId: id,
      dto,
      fromStatus: currentStatus,
      allowedStatuses: EDITABLE_STATUSES,
      chain,
      action: 'edit',
      operator: viewer.userId,
      keepOldTasks: false,
      department,
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    await this.notifyStart(summary, chain, origin);
    return summary;
  }

  async remove(
    viewer: DemandViewer,
    id: string,
  ): Promise<{ success: boolean }> {
    if (!isAdminRoles(viewer.roles)) {
      throw new ForbiddenException('仅管理员可删除需求，删除后进入回收站');
    }

    await this.db.transaction(async (tx): Promise<void> => {
      // 删除前先取全列快照写入回收站，保证恢复可原样写回
      const [snapshot] = await tx
        .select(demandMirrorColumns)
        .from(demands)
        .where(eq(demands.id, id))
        .limit(1);
      if (!snapshot) throw new NotFoundException('需求不存在');

      const statusLogItems: DemandStatusLogSnapshotItem[] =
        (await this.loadStatusLogSnapshots(tx, [id])).get(id) ?? [];

      await tx
        .insert(demandRecycleBin)
        .values(
          buildRecycleBinSnapshot(snapshot, viewer.userId, statusLogItems),
        );

      await tx.insert(demandDeleteLogs).values({
        demandNo: snapshot.demandNo,
        title: snapshot.title,
        department: snapshot.department,
        submitter: snapshot.submitter,
        status: snapshot.status,
        operator: viewer.userId,
      });

      const deleted = await tx
        .delete(demands)
        .where(eq(demands.id, id))
        .returning({ id: demands.id });
      if (deleted.length === 0) throw new NotFoundException('需求不存在');
    });

    return { success: true };
  }

  async batchDelete(
    viewer: DemandViewer,
    ids: string[],
  ): Promise<BatchDeleteResponse> {
    if (!isAdminRoles(viewer.roles)) {
      throw new ForbiddenException('仅管理员可删除需求，删除后进入回收站');
    }
    const uniqueIds: string[] = Array.from(new Set(ids));
    if (uniqueIds.length === 0) return { deletedCount: 0, skippedCount: 0 };

    const deletedCount: number = await this.db.transaction(
      async (tx): Promise<number> => {
        const snapshots: DemandSnapshotRow[] = await tx
          .select(demandMirrorColumns)
          .from(demands)
          .where(inArray(demands.id, uniqueIds));
        if (snapshots.length === 0) return 0;

        const statusLogSnapshots = await this.loadStatusLogSnapshots(
          tx,
          snapshots.map((snapshot: DemandSnapshotRow): string => snapshot.id),
        );

        for (const snapshot of snapshots) {
          await tx.insert(demandRecycleBin).values(
            buildRecycleBinSnapshot(
              snapshot,
              viewer.userId,
              statusLogSnapshots.get(snapshot.id) ?? [],
            ),
          );
        }

        await tx.insert(demandDeleteLogs).values(
          snapshots.map((snapshot: DemandSnapshotRow) => ({
            demandNo: snapshot.demandNo,
            title: snapshot.title,
            department: snapshot.department,
            submitter: snapshot.submitter,
            status: snapshot.status,
            operator: viewer.userId,
          })),
        );

        const snapshotIds: string[] = snapshots.map(
          (snapshot: DemandSnapshotRow): string => snapshot.id,
        );
        const deleted = await tx
          .delete(demands)
          .where(inArray(demands.id, snapshotIds))
          .returning({ id: demands.id });
        return deleted.length;
      },
    );

    return {
      deletedCount,
      skippedCount: uniqueIds.length - deletedCount,
    };
  }

  /** 删除入回收站前，按需求 id 批量取状态日志快照（createdAt 转 ISO 字符串） */
  private async loadStatusLogSnapshots(
    executor: Pick<PostgresJsDatabase, 'select'>,
    demandIds: string[],
  ): Promise<Map<string, DemandStatusLogSnapshotItem[]>> {
    const result = new Map<string, DemandStatusLogSnapshotItem[]>();
    if (demandIds.length === 0) return result;
    const rows: Array<{
      demandId: string;
      action: string;
      fromStatus: string | null;
      toStatus: string | null;
      operator: string | null;
      note: string | null;
      ccUsers: string[];
      createdAt: Date;
    }> = await executor
      .select({
        demandId: demandStatusLogs.demandId,
        action: demandStatusLogs.action,
        fromStatus: demandStatusLogs.fromStatus,
        toStatus: demandStatusLogs.toStatus,
        operator: demandStatusLogs.operator,
        note: demandStatusLogs.note,
        ccUsers: demandStatusLogs.ccUsers,
        createdAt: demandStatusLogs.createdAt,
      })
      .from(demandStatusLogs)
      .where(inArray(demandStatusLogs.demandId, demandIds))
      .orderBy(asc(demandStatusLogs.createdAt));
    for (const row of rows) {
      result.set(row.demandId, [
        ...(result.get(row.demandId) ?? []),
        {
          action: row.action,
          fromStatus: row.fromStatus,
          toStatus: row.toStatus,
          operator: row.operator,
          note: row.note,
          ccUsers: row.ccUsers ?? [],
          createdAt: row.createdAt.toISOString(),
        },
      ]);
    }
    return result;
  }

  async listRecycleBin(
    query: RecycleBinQueryDto,
  ): Promise<RecycleBinListResult> {
    const conditions: SQL[] = [];
    if (query.status) {
      conditions.push(eq(demandRecycleBin.status, query.status));
    }
    if (query.keyword) {
      const escapedKeyword: string = query.keyword.replace(/([%_\\])/g, '\\$1');
      const keywordPattern: string = `%${escapedKeyword}%`;
      const keywordCondition = or(
        ilike(demandRecycleBin.demandNo, keywordPattern),
        ilike(demandRecycleBin.title, keywordPattern),
      );
      if (keywordCondition) conditions.push(keywordCondition);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await this.db
      .select({ total: count() })
      .from(demandRecycleBin)
      .where(where);

    const rows: RecycleBinRow[] = await this.db
      .select({
        id: demandRecycleBin.id,
        demandNo: demandRecycleBin.demandNo,
        title: demandRecycleBin.title,
        categoryName: sql<string | null>`(
          SELECT coalesce(pc.name || ' / ' || c.name, c.name)
          FROM demand_categories c
          LEFT JOIN demand_categories pc ON pc.id = c.parent_id
          WHERE c.id = ${demandRecycleBin.categoryId}
        )`,
        department: demandRecycleBin.department,
        departmentId: demandRecycleBin.departmentId,
        submitter: demandRecycleBin.submitter,
        status: demandRecycleBin.status,
        priority: demandRecycleBin.priority,
        archived: demandRecycleBin.archived,
        deletedBy: demandRecycleBin.deletedBy,
        deletedAt: demandRecycleBin.deletedAt,
      })
      .from(demandRecycleBin)
      .where(where)
      .orderBy(desc(demandRecycleBin.deletedAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      items: rows.map(
        (row: RecycleBinRow): RecycleBinItem => ({
          id: row.id,
          demandNo: row.demandNo,
          title: row.title,
          categoryName: row.categoryName,
          department: row.department,
          departmentId: row.departmentId,
          submitterId: row.submitter,
          status: normalizeLegacyStatus(row.status) ?? 'new',
          priority: isDemandPriority(row.priority) ? row.priority : 'medium',
          archived: row.archived,
          deletedById: row.deletedBy,
          deletedAt: row.deletedAt.toISOString(),
        }),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async restoreRecycleBinDemand(
    viewer: DemandViewer,
    id: string,
    origin: string,
  ): Promise<RecycleBinMutationResponse> {
    if (!isAdminRoles(viewer.roles)) {
      throw new ForbiddenException('仅管理员可恢复需求');
    }

    const [snapshot] = await this.db
      .select()
      .from(demandRecycleBin)
      .where(eq(demandRecycleBin.id, id))
      .limit(1);
    if (!snapshot) throw new NotFoundException('回收站中不存在该需求');

    // 原分类可能已被删除（demands.category_id FK ON DELETE SET NULL），不存在则置空
    let categoryId: string | null = snapshot.categoryId;
    if (categoryId) {
      const [category] = await this.db
        .select({ id: demandCategories.id })
        .from(demandCategories)
        .where(eq(demandCategories.id, categoryId))
        .limit(1);
      if (!category) categoryId = null;
    }

    // 删除时审批/执行/评论子表已随 FK 级联清除；在途状态恢复时按当前配置重建任务链，
    // 避免出现「状态需要任务驱动但没有待处理任务」的悬空态
    const needsApprovalChain = snapshot.status === 'new';
    const needsEvaluationTasks =
      snapshot.status === 'evaluating' || snapshot.status === 'queued';
    let chain: ApprovalChain | null = null;
    if (needsApprovalChain || needsEvaluationTasks) {
      chain = await this.approvalsService.resolveApprovalChain({
        categoryId,
        priority: snapshot.priority,
        submitter: snapshot.submitter,
        evaluationOnly: needsEvaluationTasks,
      });
    }

    if (!isDemandStatus(snapshot.status)) {
      throw new BadRequestException('回收站快照状态非法，无法恢复');
    }
    let restoreStatus: DemandStatus = snapshot.status;
    let note = '从回收站恢复';
    const fellBackToPendingAssignment =
      needsApprovalChain && chain !== null && chain.pendingAssignment;
    if (fellBackToPendingAssignment) {
      restoreStatus = 'pending_assignment';
      note = '从回收站恢复（组织关系不完整，转为待指派审批）';
    } else if (snapshot.status === 'pending_acceptance') {
      // 验收中需求必然有执行任务，删除后任务不可恢复，回落待分派池补建
      restoreStatus = 'in_progress';
      note = '从回收站恢复（原执行任务已清除，回落待分派执行）';
    }

    const evaluationNodes: ApprovalChainNode[] =
      needsEvaluationTasks && chain !== null
        ? chain.nodes.filter(
            (node: ApprovalChainNode) => node.approverType === 'evaluation',
          )
        : [];
    if (needsEvaluationTasks && evaluationNodes.length === 0) {
      throw new BadRequestException(
        '当前审批流未配置评估节点，无法恢复评估中的需求，请先在后台补建评估节点',
      );
    }

    const demandNo: string = await this.db.transaction(
      async (tx): Promise<string> => {
        try {
          if (needsApprovalChain && chain) restoreStatus = await this.chainStatus(tx, chain);
          await tx.insert(demands).values({
            id: snapshot.id,
            demandNo: snapshot.demandNo,
            title: snapshot.title,
            description: snapshot.description,
            categoryId,
            priority: snapshot.priority,
            expectedDate: snapshot.expectedDate,
            attachments: snapshot.attachments,
            department: snapshot.department,
            submitter: snapshot.submitter,
            status: restoreStatus,
            evaluationConclusion: snapshot.evaluationConclusion,
            estimatedWorkload: snapshot.estimatedWorkload,
            evaluatedBy: snapshot.evaluatedBy,
            evaluatedAt: snapshot.evaluatedAt,
            evaluationFeedback: snapshot.evaluationFeedback,
            plannedLaunchDate: snapshot.plannedLaunchDate,
            executionMode: snapshot.executionMode,
            collaborators: snapshot.collaborators,
            onHoldReason: snapshot.onHoldReason,
            onHoldContact: snapshot.onHoldContact,
            declinedReason: snapshot.declinedReason,
            closureMaterials: snapshot.closureMaterials,
            archived: snapshot.archived,
            rating: snapshot.rating,
            ratedAt: snapshot.ratedAt,
            departmentId: snapshot.departmentId,
            createdAt: snapshot.createdAt,
          });
        } catch (error) {
          if (extractPostgresErrorCode(error) === '23505') {
            throw new ConflictException(
              `需求编号 ${snapshot.demandNo} 已被占用，无法恢复`,
            );
          }
          throw error;
        }

        if (needsApprovalChain && chain !== null && chain.nodes.length > 0) {
          await tx.insert(approvalTasks).values(
            chain.nodes.map((node: ApprovalChainNode) => ({
              demandId: snapshot.id,
              nodeOrder: node.nodeOrder,
              nodeName: node.nodeName,
              approverType: node.approverType,
              approverUser: node.approverUserId,
              status: node.skip ? 'skipped' : 'pending', comment: node.skip, actedAt: node.skip ? new Date() : null,
              signMode: node.signMode,
              evaluationPayload: node.evaluationPayload,
            })),
          );
        }
        if (evaluationNodes.length > 0) {
          await tx.insert(approvalTasks).values(
            evaluationNodes.map((node: ApprovalChainNode) => ({
              demandId: snapshot.id,
              nodeOrder: node.nodeOrder,
              nodeName: node.nodeName,
              approverType: 'evaluation' as const,
              approverUser: node.approverUserId,
              status: node.skip ? 'skipped' : 'pending', comment: node.skip, actedAt: node.skip ? new Date() : null,
              signMode: node.signMode,
              evaluationPayload: node.evaluationPayload,
            })),
          );
        }

        const removed = await tx
          .delete(demandRecycleBin)
          .where(eq(demandRecycleBin.id, id))
          .returning({ id: demandRecycleBin.id });
        if (removed.length === 0) {
          throw new NotFoundException('回收站中不存在该需求');
        }

        // 回写删除时快照的历史状态日志（旧快照无数据时为空，仅写 restore 日志）
        await restoreDemandStatusLogs(
          tx,
          id,
          parseStatusLogSnapshot(snapshot.statusLogsSnapshot),
        );

        await writeDemandStatusLog(tx, {
          demandId: id,
          action: 'restore',
          fromStatus: null,
          toStatus: restoreStatus,
          operator: viewer.userId,
          note,
        });

        return snapshot.demandNo;
      },
    );

    // 任务链重建后通知对应处理人（通知失败不阻塞恢复）
    if (needsApprovalChain && chain !== null && chain.nodes.length > 0) {
      const summary = await this.loadSummaryById(id, viewer);
      if (summary) {
        await this.notifyStart(summary, chain, origin);
      }
    } else if (fellBackToPendingAssignment) {
      const summary = await this.loadSummaryById(id, viewer);
      if (summary) await this.notifyPendingAssignmentAdmins(summary, origin);
    } else if (restoreStatus === 'evaluating' && evaluationNodes.length > 0) {
      await this.notifyService.sendDemandNotification(
        'demand_approved_to_evaluate',
        {
          receiverIds: evaluationNodes.map(
            (node: ApprovalChainNode) => node.approverUserId,
          ),
          title: '需求已恢复，待您评估',
          demandNo,
          statusText: DEMAND_STATUS_LABELS.evaluating,
          demandTitle: snapshot.title,
          fields: [
            { label: '恢复说明', value: '需求从回收站恢复，评估进度已重置' },
          ],
          note: '请在需求详情页提交评估结论。',
          linkPath: `/demands/${id}`,
          origin,
        },
      );
    }

    return { success: true, demandNo };
  }

  async purgeRecycleBinDemand(
    viewer: DemandViewer,
    id: string,
  ): Promise<RecycleBinMutationResponse> {
    if (!isAdminRoles(viewer.roles)) {
      throw new ForbiddenException('仅管理员可彻底删除需求');
    }

    const [row] = await this.db
      .select({ id: demandRecycleBin.id, demandNo: demandRecycleBin.demandNo })
      .from(demandRecycleBin)
      .where(eq(demandRecycleBin.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('回收站中不存在该需求');

    // demand_delete_logs 审计行保留不动
    const removed = await this.db
      .delete(demandRecycleBin)
      .where(eq(demandRecycleBin.id, id))
      .returning({ id: demandRecycleBin.id });
    if (removed.length === 0) {
      throw new NotFoundException('回收站中不存在该需求');
    }

    return { success: true, demandNo: row.demandNo };
  }

  async cancel(
    viewer: DemandViewer,
    id: string,
    comment?: string,
    origin: string | null = null,
  ): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({ id: demands.id, submitter: demands.submitter, status: demands.status })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.submitter !== viewer.userId) throw new ForbiddenException('仅需求提交人可撤销');
    const currentStatus = toStatus(existing.status);
    if (!CANCELLABLE_STATUSES.includes(currentStatus)) {
      throw new ConflictException('当前状态不可撤销');
    }

    await this.db.transaction(async (tx): Promise<void> => {
      const updated = await tx
        .update(demands)
        .set({ status: 'cancelled' })
        .where(and(eq(demands.id, id), inArray(demands.status, CANCELLABLE_STATUSES)))
        .returning({ id: demands.id });

      if (updated.length === 0) throw new ConflictException('当前状态不可撤销');

      await writeDemandStatusLog(tx, {
        demandId: id,
        action: 'cancel',
        fromStatus: currentStatus,
        toStatus: 'cancelled',
        operator: viewer.userId,
        note: comment ?? null,
      });
    });

    await this.tryReleaseQueue(origin);

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    return summary;
  }

  /** 管理员插队放行：指定排队中的需求优先进入评估，跳过占位检查 */
  async priorityReleaseDemand(
    viewer: DemandViewer,
    id: string,
    note: string | null,
    origin: string,
  ): Promise<DemandSummary> {
    if (!isAdminRoles(viewer.roles)) {
      throw new ForbiddenException('仅管理员可插队放行');
    }
    const [existing] = await this.db
      .select({ status: demands.status })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);
    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.status !== 'queued') {
      throw new ConflictException('仅排队中的需求可插队放行');
    }
    const names: Map<string, string> = await resolveUserNames(this.authService, [
      viewer.userId,
    ]);
    const operatorName: string = names.get(viewer.userId) ?? viewer.userId;
    await priorityReleaseQueuedDemand(this.db, this.notifyService, {
      demandId: id,
      operatorId: viewer.userId,
      operatorName,
      note,
      origin,
    });
    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    return summary;
  }

  /** 排队自然放行（验收完结/评估离场/撤销等释放占位后触发；失败不阻塞主流程） */
  private async tryReleaseQueue(origin: string | null): Promise<void> {
    try {
      await releaseQueuedDemands(this.db, this.notifyService, origin);
    } catch (error) {
      this.logger.warn(`排队放行失败：${String(error)}`);
    }
  }

  async evaluate(
    viewer: ViewerContext,
    id: string,
    dto: EvaluateDto,
    origin: string,
  ): Promise<DemandSummary> {
    const userId = viewer.userId;
    const submitted = toEvaluationFields(dto);
    // 规则查询在事务外执行，锁定需求后再次核对分类，避免占用第二个连接等待行锁。
    let matchedCategory: string | null | undefined;
    if (dto.conclusion === 'execute' && !submitted.assigneeId) {
      const [snapshot] = await this.db.select({ categoryId: demands.categoryId })
        .from(demands).where(eq(demands.id, id)).limit(1);
      if (!snapshot) throw new NotFoundException('需求不存在');
      matchedCategory = snapshot.categoryId ?? null;
      submitted.assigneeId = await this.adminConfigService.resolveDefaultAssignee(matchedCategory);
    }

    const outcome = await this.db.transaction(async (tx) => {
      // 所有评估提交及转交先锁同一需求，再读取最新任务，确保只有一个事务能定案。
      const [existing] = await tx.select({
        id: demands.id, submitter: demands.submitter, status: demands.status,
        title: demands.title, categoryId: demands.categoryId, evaluatedBy: demands.evaluatedBy,
        archived: demands.archived, evaluatedAt: demands.evaluatedAt,
      }).from(demands).where(eq(demands.id, id)).for('update');
      if (!existing) throw new NotFoundException('需求不存在');
      if (existing.archived || (existing.status !== 'evaluating' && existing.status !== 'on_hold')) {
        throw new ConflictException('仅评估中或暂定挂起的未归档需求可进行评估');
      }
      if ((dto.expectedStatus && dto.expectedStatus !== existing.status) ||
          (dto.expectedEvaluatedAt && Date.parse(dto.expectedEvaluatedAt) !== existing.evaluatedAt?.getTime()) ||
          (matchedCategory !== undefined && matchedCategory !== existing.categoryId)) {
        throw new ConflictException('当前评估状态或分类已变化，请刷新后重试');
      }
      const rows: EvaluationTaskRow[] = await tx.select({
        id: approvalTasks.id, nodeOrder: approvalTasks.nodeOrder, createdAt: approvalTasks.createdAt,
        approverUser: approvalTasks.approverUser, status: approvalTasks.status, signMode: approvalTasks.signMode,
        evaluationConclusion: approvalTasks.evaluationConclusion, evaluationPayload: approvalTasks.evaluationPayload,
      }).from(approvalTasks).where(and(
        eq(approvalTasks.demandId, id), eq(approvalTasks.approverType, 'evaluation'),
      )).orderBy(asc(approvalTasks.nodeOrder), asc(approvalTasks.createdAt), asc(approvalTasks.id));

      // 重新提交和干预重建会接续 nodeOrder，旧轮已通过的任务不参与本轮。
      const latest = rows.reduce((maxOrder, row) => Math.max(maxOrder, row.nodeOrder), 0);
      const tasks = rows.filter(row => row.nodeOrder === latest).sort(compareEvaluationTasks);
      const pending = tasks.filter(task => task.status === 'pending');
      const mine = pending.find(task => task.approverUser === userId);
      if (dto.expectedTaskId && dto.expectedTaskId !== mine?.id) {
        throw new ConflictException('评估任务已转交、已完成或已经换轮，请刷新后重试');
      }
      const revisit = existing.status === 'on_hold';
      const admin = isAdminRoles(viewer.roles ?? []);
      const allowed = revisit
        ? existing.evaluatedBy === userId || admin
        : Boolean(mine) || (pending.length === 0 && admin);
      if (!allowed) {
        throw new ForbiddenException('仅评估人可提交评估结论');
      }
      // 每一份提交必须独立有效。重评直接记录新的需求结论，留存上轮各人的原始意见。
      if (!submitted.evaluationFeedback) throw new BadRequestException('请填写评估反馈');
      this.buildEvaluationPatch(dto.conclusion, submitted, userId);
      // 连续挂起时仍需产生新版本，防止两个窗口在同一毫秒重复定案。
      const now = new Date(Math.max(Date.now(), (existing.evaluatedAt?.getTime() ?? 0) + 1));
      let aggregated = dto.conclusion;
      let fields = submitted;
      let evaluatorId = userId;
      if (mine && !revisit) {
        const { evaluationFeedback, ...scheme } = submitted;
        const evaluationPayload = {
          evaluatorOrder: evaluatorOrder(mine),
          conclusionNote: evaluationFeedback,
          ...scheme,
        };
        const updatedTask = await tx.update(approvalTasks).set({
          status: 'approved', actedAt: now, evaluationConclusion: dto.conclusion,
          evaluationPayload, comment: evaluationFeedback, updatedAt: now, updatedBy: userId,
        }).where(and(
          eq(approvalTasks.id, mine.id), eq(approvalTasks.status, 'pending'),
          eq(approvalTasks.approverUser, userId),
        )).returning({ id: approvalTasks.id });
        if (!updatedTask.length) throw new ConflictException('评估任务已被处理，请刷新后重试');

        if (mine.signMode === 'all') {
          if (pending.length > 1) {
            const [saved] = await tx.update(demands).set({ updatedAt: now, updatedBy: userId })
              .where(eq(demands.id, id)).returning({ id: demands.id });
            if (!saved) throw new ConflictException('需求已变化，请刷新后重新提交');
            return null;
          }
          // 已按配置位次排列。同一结论只取第一人的完整方案，与实际提交先后无关。
          const votes = tasks.map(task => task.id === mine.id ? {
            ...task, status: 'approved', evaluationConclusion: dto.conclusion, evaluationPayload,
          } : task).filter(task => task.status === 'approved');
          if (votes.some(task => !isEvaluationConclusion(task.evaluationConclusion))) {
            throw new ConflictException('本轮存在缺少结论的评估记录，请联系管理员核对');
          }
          const winner = votes.find(task => task.evaluationConclusion === 'declined')
            ?? votes.find(task => task.evaluationConclusion === 'on_hold') ?? votes[0];
          if (!winner || !isEvaluationConclusion(winner.evaluationConclusion)) {
            throw new ConflictException('本轮没有有效评估结论');
          }
          aggregated = winner.evaluationConclusion;
          evaluatorId = winner.approverUser;
          if (winner.id !== mine.id) fields = readEvaluationFields(winner.evaluationPayload);
        } else if (pending.length > 1) {
          const skipped = await tx.update(approvalTasks)
            .set({ status: 'skipped', actedAt: now, updatedAt: now, updatedBy: userId })
            .where(and(
              eq(approvalTasks.demandId, id), eq(approvalTasks.nodeOrder, mine.nodeOrder),
              eq(approvalTasks.approverType, 'evaluation'), eq(approvalTasks.status, 'pending'),
            )).returning({ id: approvalTasks.id });
          if (skipped.length !== pending.length - 1) {
            throw new ConflictException('评估任务已变化，请刷新后重新提交');
          }
        }
      }

      const { patch, nextStatus } = this.buildEvaluationPatch(aggregated, fields, evaluatorId);
      const updated = await tx.update(demands)
        .set({ ...patch, updatedBy: userId, updatedAt: now, evaluatedAt: now })
        .where(and(eq(demands.id, id), eq(demands.status, existing.status)))
        .returning({ id: demands.id });
      if (!updated.length) throw new ConflictException('需求状态已变化，请刷新后重试');
      await writeDemandStatusLog(tx, {
        demandId: id, action: 'evaluate', fromStatus: existing.status, toStatus: nextStatus,
        operator: evaluatorId, note: fields.evaluationFeedback,
      });

      let assigned = false;
      if (aggregated === 'execute' && fields.assigneeId) {
        const openExecutions = await tx.select({ id: demandExecutions.id })
          .from(demandExecutions)
          .where(and(eq(demandExecutions.demandId, id), ne(demandExecutions.status, 'done')));
        if (!openExecutions.length) {
          const inserted = await tx.insert(demandExecutions).values({
            demandId: id, taskTitle: existing.title, assignee: fields.assigneeId,
            planStart: todayIsoDate(), planEnd: fields.plannedLaunchDate,
            status: 'pending', collaborators: fields.collaboratorIds,
          }).returning({ id: demandExecutions.id });
          if (!inserted.length) throw new ConflictException('执行任务创建失败');
          assigned = true;
        }
      }
      return { aggregated, fields, assigned, submitter: existing.submitter, revisit };
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    if (!outcome) return summary;
    const { aggregated, fields, assigned, submitter, revisit } = outcome;
    if (aggregated === 'declined' || aggregated === 'on_hold') await this.tryReleaseQueue(origin);
    await this.notifyEvaluationDone(summary, submitter, aggregated, fields, origin, revisit);
    if (assigned && fields.assigneeId) {
      await this.notifyExecutionAssigned(summary, fields.assigneeId, fields.plannedLaunchDate, origin);
    }
    if (aggregated === 'execute' && !fields.assigneeId) {
      await this.notifyScheduledAdmins(summary, origin);
    }
    return summary;
  }

  private buildEvaluationPatch(
    conclusion: EvaluationConclusion,
    fields: EvaluationFields,
    userId: string,
  ): { patch: Partial<typeof demands.$inferInsert>; nextStatus: DemandStatus } {
    const nextStatus: DemandStatus =
      conclusion === 'execute'
        ? fields.assigneeId
          ? 'in_progress'
          : 'scheduled'
        : conclusion === 'on_hold'
          ? 'on_hold'
          : 'declined';

    const patch: Partial<typeof demands.$inferInsert> = {
      evaluationConclusion: conclusion,
      evaluationFeedback: fields.evaluationFeedback,
      evaluatedBy: userId,
      evaluatedAt: new Date(),
      status: nextStatus,
      updatedAt: new Date(),
      updatedBy: userId,
    };
    if (fields.priority !== undefined) patch.priority = fields.priority;

    if (conclusion === 'execute') {
      if (!fields.plannedLaunchDate) {
        throw new BadRequestException('结论为进入执行时必须填写计划上线时间');
      }
      if (!fields.executionMode) {
        throw new BadRequestException('结论为进入执行时必须选择执行方式');
      }
      if (!fields.assigneeId) {
        throw new BadRequestException('结论为进入执行时必须指定执行人');
      }
      if (!fields.estimatedWorkload) {
        throw new BadRequestException('结论为进入执行时必须填写工时评估');
      }
      patch.plannedLaunchDate = fields.plannedLaunchDate;
      patch.executionMode = fields.executionMode;
      patch.estimatedWorkload = fields.estimatedWorkload;
      patch.collaborators = fields.collaboratorIds;
      patch.onHoldReason = null;
      patch.onHoldContact = null;
      patch.declinedReason = null;
    } else if (conclusion === 'on_hold') {
      if (!fields.onHoldReason) {
        throw new BadRequestException('结论为暂定挂起时必须填写暂定原因');
      }
      if (!fields.onHoldContactId) {
        throw new BadRequestException('结论为暂定挂起时必须选择暂定对接人');
      }
      patch.onHoldReason = fields.onHoldReason;
      patch.onHoldContact = fields.onHoldContactId;
      patch.plannedLaunchDate = null;
      patch.executionMode = null;
      patch.estimatedWorkload = null;
      patch.collaborators = [];
      patch.declinedReason = null;
    } else {
      if (!fields.declinedReason) {
        throw new BadRequestException('结论为不予执行时必须填写不予执行理由');
      }
      patch.declinedReason = fields.declinedReason;
      patch.plannedLaunchDate = null;
      patch.executionMode = null;
      patch.estimatedWorkload = null;
      patch.collaborators = [];
      patch.onHoldReason = null;
      patch.onHoldContact = null;
    }

    return { patch, nextStatus };
  }

  async accept(
    viewer: DemandViewer,
    id: string,
    dto: AcceptDto,
    origin: string,
  ): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({ id: demands.id, submitter: demands.submitter, status: demands.status })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.submitter !== viewer.userId) throw new ForbiddenException('仅需求提交人可验收');
    if (existing.status !== 'pending_acceptance') {
      throw new ConflictException('仅待验收的需求可验收');
    }

    const nextStatus: DemandStatus = dto.accepted ? 'closed' : 'in_progress';
    const action: string = dto.accepted ? 'accept' : 'accept_rejected';

    await this.db.transaction(async (tx): Promise<void> => {
      const rated = dto.accepted && dto.rating !== undefined;
      const updated = await tx
        .update(demands)
        .set({
          status: nextStatus,
          ...(rated ? { rating: dto.rating, ratedAt: new Date() } : {}),
        })
        .where(and(eq(demands.id, id), eq(demands.status, 'pending_acceptance')))
        .returning({ id: demands.id });

      if (updated.length === 0) throw new ConflictException('仅待验收的需求可验收');

      await writeDemandStatusLog(tx, {
        demandId: id,
        action,
        fromStatus: 'pending_acceptance',
        toStatus: nextStatus,
        operator: viewer.userId,
        note: dto.comment ?? null,
      });

      if (!dto.accepted) {
        const [latestDone] = await tx
          .select({
            taskTitle: demandExecutions.taskTitle,
            assignee: demandExecutions.assignee,
            planStart: demandExecutions.planStart,
            planEnd: demandExecutions.planEnd,
            estimatedWorkdays: demandExecutions.estimatedWorkdays,
            collaborators: demandExecutions.collaborators,
          })
          .from(demandExecutions)
          .where(and(eq(demandExecutions.demandId, id), eq(demandExecutions.status, 'done')))
          .orderBy(desc(demandExecutions.createdAt))
          .limit(1);

        const [openRow] = await tx
          .select({ total: count() })
          .from(demandExecutions)
          .where(and(eq(demandExecutions.demandId, id), ne(demandExecutions.status, 'done')));

        if (latestDone && (openRow?.total ?? 0) === 0) {
          await tx.insert(demandExecutions).values({
            demandId: id,
            taskTitle: latestDone.taskTitle,
            assignee: latestDone.assignee,
            planStart: latestDone.planStart,
            planEnd: latestDone.planEnd,
            estimatedWorkdays: latestDone.estimatedWorkdays,
            collaborators: latestDone.collaborators ?? [],
            status: 'pending',
            progress: 0,
          });
        }
      }
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');

    const taskMembers: { assignee: string; collaborators: string[] | null }[] =
      await this.db
        .select({
          assignee: demandExecutions.assignee,
          collaborators: demandExecutions.collaborators,
        })
        .from(demandExecutions)
        .where(eq(demandExecutions.demandId, id));
    const workerIds: string[] = Array.from(
      new Set(
        taskMembers.flatMap(
          (row: { assignee: string; collaborators: string[] | null }) => [
            row.assignee,
            ...(row.collaborators ?? []),
          ],
        ),
      ),
    ).filter((memberId: string) => memberId !== summary.submitterId);

    if (workerIds.length > 0) {
      if (dto.accepted) {
        await this.notifyAcceptancePassed(summary, workerIds, origin);
      } else {
        await this.notifyAcceptanceRejected(
          summary,
          workerIds,
          dto.comment ?? null,
          origin,
        );
      }
    }

    // 验收完结释放占位名额，放行排队需求
    if (dto.accepted) {
      await this.tryReleaseQueue(origin);
    }

    return summary;
  }

  /** 需求人对验收完成的需求补评/改分 */
  async rate(viewer: DemandViewer, id: string, dto: RateDto): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({ submitter: demands.submitter, status: demands.status })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.submitter !== viewer.userId) {
      throw new ForbiddenException('仅需求提交人可评分');
    }
    if (existing.status !== 'closed') {
      throw new ConflictException('仅验收完成的需求可评分');
    }

    const now = new Date();
    const updated = await this.db
      .update(demands)
      .set({
        rating: dto.rating,
        ratedAt: now,
        updatedAt: now,
        updatedBy: viewer.userId,
      })
      .where(eq(demands.id, id))
      .returning({ id: demands.id });
    if (updated.length === 0) throw new NotFoundException('需求不存在');

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    return summary;
  }

  /** 仅修正执行计划。原始评估快照、实际工时、需求人期望日期和审批状态保持不变。 */
  async updatePlan(
    viewer: DemandViewer,
    id: string,
    dto: UpdateDemandPlanDto,
  ): Promise<{ id: string }> {
    const { estimatedWorkload, plannedLaunchDate, expectedUpdatedAt } = dto;
    if (!Number.isInteger(estimatedWorkload) || estimatedWorkload < 1 || estimatedWorkload > 999) {
      throw new BadRequestException('预期工时须为 1 至 999 的整数');
    }
    const launch = new Date(`${plannedLaunchDate}T00:00:00.000Z`);
    if (!Number.isFinite(launch.getTime()) || launch.toISOString().slice(0, 10) !== plannedLaunchDate) {
      throw new BadRequestException('请填写有效的计划上线日期');
    }
    try {
      return await this.db.transaction(async (tx) => {
        // 与增派及完工保持相同的加锁顺序。争用时提示用户刷新。
        const [current] = await tx.select({
          status: demands.status,
          archived: demands.archived,
          updatedAt: demands.updatedAt,
          estimatedWorkload: demands.estimatedWorkload,
          plannedLaunchDate: demands.plannedLaunchDate,
        }).from(demands).where(eq(demands.id, id)).for('update', { noWait: true });
        if (!current) throw new NotFoundException('需求不存在');
        const pending = and(
          eq(demandExecutions.demandId, id),
          inArray(demandExecutions.status, ['pending', 'in_progress']),
        );
        const allTasks = await lockExecutionPlan(tx, id);
        const tasks = allTasks.filter(task => task.status === 'pending' || task.status === 'in_progress');
        if (!isAdminRoles(viewer.roles) && !tasks.some(task => task.assignee === viewer.userId)) {
          throw new ForbiddenException('仅管理员和当前未完成任务的执行人可调整计划');
        }
        if (current.archived || current.status !== 'in_progress' || !tasks.length) {
          throw new ConflictException('仅可调整执行中且有未完成任务的未归档需求');
        }
        if (current.updatedAt.toISOString() !== expectedUpdatedAt) {
          throw new ConflictException('需求已被更新，请刷新后重新调整');
        }
        const dateChanged = plannedLaunchDate !== current.plannedLaunchDate;
        const hoursChanged = estimatedWorkload !== current.estimatedWorkload;
        const allocations = dto.allocations;
        const changedTasks: typeof tasks = [];
        if (allocations !== undefined) {
          if (!Array.isArray(allocations) || allocations.length !== tasks.length ||
              new Set(allocations.map(item => item?.executionId)).size !== tasks.length) {
            throw new ConflictException('执行任务列表已变化，请刷新后重新分配');
          }
          for (const item of allocations) {
            const task = tasks.find(row => row.id === item?.executionId);
            if (!task || task.assignee !== item.assigneeId) {
              throw new ConflictException('执行人或任务已变化，请刷新后重新分配');
            }
            const hours = item.estimatedHours;
            if (hours !== null && (!Number.isInteger(hours) || hours < 1 || hours > 999)) {
              throw new BadRequestException('个人预期须为 1 至 999 的整数或留空');
            }
            if ((task.estimatedHours ?? null) !== hours) {
              task.estimatedHours = hours;
              changedTasks.push(task);
            }
          }
        }
        if (!dateChanged && !hoursChanged && !changedTasks.length) {
          throw new BadRequestException('执行计划没有变化');
        }
        const allocation = allocateTaskHours(estimatedWorkload, allTasks);
        if (allocation.error) throw new BadRequestException(allocation.error);
        if (dateChanged && plannedLaunchDate < todayIsoDate()) {
          throw new BadRequestException('新上线日期不能早于今天');
        }
        if (dateChanged && tasks.some(task => task.planStart && task.planStart > plannedLaunchDate)) {
          throw new BadRequestException('新上线日期不能早于未完成任务的计划开始日');
        }
        const updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
        const audit = { updatedAt, updatedBy: viewer.userId };
        const updated = await tx.update(demands)
          .set({ estimatedWorkload, plannedLaunchDate, ...audit })
          .where(and(eq(demands.id, id), eq(demands.status, 'in_progress'), eq(demands.archived, false)))
          .returning({ id: demands.id });
        if (!updated.length) throw new ConflictException('需求状态已变更，请刷新后重试');

        const changes: string[] = [];
        for (const task of changedTasks) {
          const saved = await tx.update(demandExecutions)
            .set({ estimatedHours: task.estimatedHours, ...audit })
            .where(and(pending, eq(demandExecutions.id, task.id)))
            .returning({ id: demandExecutions.id });
          if (!saved.length) throw new ConflictException('执行任务已变化，请刷新后重试');
          const method = task.estimatedHours === null ? '自动分配' : '指定';
          changes.push(`「${task.taskTitle}」${method} ${allocation.shares.get(task.id)} 小时`);
        }
        if (hoursChanged) {
          changes.push(`预期工时：${current.estimatedWorkload ?? '未填写'} → ${estimatedWorkload} 小时`);
        }
        if (dateChanged) {
          // 跟随原上线日、未排期或超过新上线日的任务一起调整，保留更早的独立截止日。
          const ids = tasks.filter(task => task.planEnd === null ||
            task.planEnd === current.plannedLaunchDate || task.planEnd > plannedLaunchDate,
          ).map(task => task.id);
          if (ids.length) {
            const synced = await tx.update(demandExecutions)
              .set({ planEnd: plannedLaunchDate, ...audit })
              .where(and(pending, inArray(demandExecutions.id, ids)))
              .returning({ id: demandExecutions.id });
            if (synced.length !== ids.length) {
              throw new ConflictException('执行任务已变化，请刷新后重试');
            }
          }
          changes.push(`计划上线：${current.plannedLaunchDate ?? '未填写'} → ${plannedLaunchDate}，同步 ${ids.length} 个任务`);
        }
        await writeDemandStatusLog(tx, {
          demandId: id,
          operator: viewer.userId,
          action: 'plan_update',
          note: changes.join('\n'),
        });
        return { id };
      });
    } catch (error) {
      if (extractPostgresErrorCode(error) === '55P03') {
        throw new ConflictException('需求或执行任务正在更新，请刷新后重试');
      }
      throw error;
    }
  }

  async saveClosureMaterials(
    viewer: DemandViewer,
    id: string,
    dto: SaveClosureMaterialsDto,
  ): Promise<DemandDetail> {
    const [existing] = await this.db
      .select({ id: demands.id, status: demands.status })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.status === 'closed') {
      throw new BadRequestException('需求已验收完成，不允许提交材料');
    }
    if (existing.status !== 'in_progress' && existing.status !== 'pending_acceptance') {
      throw new BadRequestException('仅执行阶段可提交结项材料');
    }

    if (!isAdminRoles(viewer.roles)) {
      const [assigneeTask] = await this.db
        .select({ id: demandExecutions.id })
        .from(demandExecutions)
        .where(
          and(
            eq(demandExecutions.demandId, id),
            eq(demandExecutions.assignee, viewer.userId),
          ),
        )
        .limit(1);
      if (!assigneeTask) {
        throw new ForbiddenException('仅执行人与管理员可提交结项材料');
      }
    }

    const updated = await this.db
      .update(demands)
      .set({
        closureMaterials: dto.materials,
        updatedAt: new Date(),
        updatedBy: viewer.userId,
      })
      .where(
        and(
          eq(demands.id, id),
          inArray(demands.status, ['in_progress', 'pending_acceptance']),
        ),
      )
      .returning({ id: demands.id });

    if (updated.length === 0) throw new NotFoundException('需求不存在');

    return this.detail(id, { userId: viewer.userId, roles: viewer.roles });
  }

  async assignFirstApprover(
    viewer: DemandViewer,
    id: string,
    dto: AssignFirstApproverDto,
    origin: string,
  ): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({
        id: demands.id,
        submitter: demands.submitter,
        status: demands.status,
        categoryId: demands.categoryId,
        priority: demands.priority,
        departmentId: demands.departmentId,
      })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.status !== 'pending_assignment') {
      throw new ConflictException('仅待指派审批的需求可指派审批人');
    }

    const chain: ApprovalChain = await this.approvalsService.resolveApprovalChain({
      categoryId: existing.categoryId,
      priority: existing.priority,
      submitter: existing.submitter,
      manual: {manager: dto.approverId, head: dto.headId},
    });

    await this.db.transaction(async (tx): Promise<void> => {
      const assignedStatus = await this.chainStatus(tx, chain);
      const updated = await tx
        .update(demands)
        .set({ status: assignedStatus })
        .where(and(eq(demands.id, id), eq(demands.status, 'pending_assignment')))
        .returning({ id: demands.id });
      if (updated.length === 0) {
        throw new ConflictException('仅待指派审批的需求可指派审批人');
      }

      await tx.insert(approvalTasks).values(
        chain.nodes.map((node: ApprovalChainNode) => ({
          demandId: id,
          nodeOrder: node.nodeOrder,
          nodeName: node.nodeName,
          approverType: node.approverType,
          approverUser: node.approverUserId,
          status: node.skip ? 'skipped' : 'pending', comment: node.skip, actedAt: node.skip ? new Date() : null,
          signMode: node.signMode,
          evaluationPayload: node.evaluationPayload,
        })),
      );

      await writeDemandStatusLog(tx, {
        demandId: id,
        action: 'assign_first_approver',
        fromStatus: 'pending_assignment',
        toStatus: assignedStatus,
        operator: viewer.userId,
      });
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    await this.notifyStart(summary, chain, origin, 'demand_first_approver_assigned');
    return summary;
  }

  async assignExecution(
    viewer: DemandViewer,
    id: string,
    dto: AssignExecutionDto,
    origin: string,
  ): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({
        id: demands.id,
        title: demands.title,
        submitter: demands.submitter,
        status: demands.status,
        plannedLaunchDate: demands.plannedLaunchDate,
      })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (existing.status !== 'scheduled' && existing.status !== 'in_progress') {
      throw new ConflictException('仅待分派的需求可指派执行人');
    }
    if (existing.status === 'in_progress') {
      const executionRows: Array<{ id: string }> = await this.db
        .select({ id: demandExecutions.id })
        .from(demandExecutions)
        .where(eq(demandExecutions.demandId, id))
        .limit(1);
      if (executionRows.length > 0) {
        throw new ConflictException('需求已有执行任务，不可重复指派');
      }
    }

    const planEnd: string | null = dto.planEnd ?? existing.plannedLaunchDate ?? null;

    await this.db.transaction(async (tx): Promise<void> => {
      const updated = await tx
        .update(demands)
        .set({ status: 'in_progress' })
        .where(
          and(
            eq(demands.id, id),
            inArray(demands.status, ['scheduled', 'in_progress']),
          ),
        )
        .returning({ id: demands.id });
      if (updated.length === 0) {
        throw new ConflictException('仅待分派的需求可指派执行人');
      }

      await tx.insert(demandExecutions).values({
        demandId: id,
        taskTitle: dto.taskTitle,
        assignee: dto.assigneeId,
        planStart: dto.planStart ?? todayIsoDate(),
        planEnd,
        estimatedWorkdays: dto.estimatedWorkdays ?? null,
        status: 'pending',
      });

      await writeDemandStatusLog(tx, {
        demandId: id,
        action: 'assign',
        fromStatus: existing.status,
        toStatus: 'in_progress',
        operator: viewer.userId,
      });
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    await this.notifyExecutionAssigned(summary, dto.assigneeId, planEnd, origin);
    await this.notifyService.sendDemandNotification('demand_execution_created', {
      receiverIds: [existing.submitter],
      title: '需求已分派执行',
      demandNo: summary.demandNo,
      statusText: DEMAND_STATUS_LABELS.in_progress,
      demandTitle: summary.title,
      fields: [{ label: '任务名称', value: dto.taskTitle }],
      note: '需求已进入执行中，可在详情页跟进执行进度。',
      linkPath: `/demands/${id}`,
      origin,
    });
    return summary;
  }

  async archive(viewer: DemandViewer, id: string): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({
        id: demands.id,
        submitter: demands.submitter,
        status: demands.status,
        archived: demands.archived,
      })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (!isAdminRoles(viewer.roles)) {
      throw new ForbiddenException('仅管理员可归档需求');
    }
    const status: DemandStatus = toStatus(existing.status);
    if (!ARCHIVABLE_STATUSES.includes(status)) {
      throw new ConflictException('仅已完结的需求可归档');
    }
    if (existing.archived) throw new ConflictException('该需求已归档');

    await this.db.transaction(async (tx): Promise<void> => {
      const updated = await tx
        .update(demands)
        .set({ archived: true, updatedAt: new Date(), updatedBy: viewer.userId })
        .where(and(eq(demands.id, id), eq(demands.archived, false)))
        .returning({ id: demands.id });
      if (updated.length === 0) throw new ConflictException('该需求已归档');

      await writeDemandStatusLog(tx, {
        demandId: id,
        action: 'archive',
        fromStatus: status,
        toStatus: status,
        operator: viewer.userId,
      });
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    return summary;
  }

  async unarchive(viewer: DemandViewer, id: string): Promise<DemandSummary> {
    const [existing] = await this.db
      .select({
        id: demands.id,
        submitter: demands.submitter,
        status: demands.status,
        archived: demands.archived,
      })
      .from(demands)
      .where(eq(demands.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');
    if (!isAdminRoles(viewer.roles)) {
      throw new ForbiddenException('仅管理员可恢复需求');
    }
    if (!existing.archived) throw new ConflictException('该需求未归档');

    const status: DemandStatus = toStatus(existing.status);
    await this.db.transaction(async (tx): Promise<void> => {
      const updated = await tx
        .update(demands)
        .set({ archived: false, updatedAt: new Date(), updatedBy: viewer.userId })
        .where(and(eq(demands.id, id), eq(demands.archived, true)))
        .returning({ id: demands.id });
      if (updated.length === 0) throw new ConflictException('该需求未归档');

      await writeDemandStatusLog(tx, {
        demandId: id,
        action: 'unarchive',
        fromStatus: status,
        toStatus: status,
        operator: viewer.userId,
      });
    });

    const summary = await this.loadSummaryById(id, viewer);
    if (!summary) throw new NotFoundException('需求不存在');
    return summary;
  }

  /** 回填当前用户展示名；查询失败不阻塞概览数据 */
  private async resolveViewerName(
    userId: string,
    appId?: string,
  ): Promise<string | null> {
    if (!appId) return null;
    try {
      const [user] = await this.authService.listUsersByIds([userId]);
      return user?.name?.zh_cn ?? user?.name?.en_us ?? null;
    } catch (error) {
      this.logger.error(
        '概览回填用户名失败',
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    }
  }

  async dashboard(userId: string, appId?: string): Promise<DashboardData> {
    // 概览口径：仅统计本人提出的需求（甘特/详情仍为「相关」口径）
    const mineFilter = eq(demands.submitter, userId);

    // 统计与待办相互独立，并行查询
    const [
      [rejectedRow],
      [declinedRow],
      [onHoldRow],
      [inProgressStatRow],
      [closedRow],
      [pendingApprovalRow],
      [pendingAcceptanceRow],
      viewerName,
      approvalTodoRows,
      executionTodoRows,
      acceptanceTodoRows,
      evaluationTodoRows,
    ] = await Promise.all([
      this.db
        .select({ total: count() })
        .from(demands)
        .where(
          and(eq(demands.status, 'rejected'), eq(demands.archived, false), mineFilter),
        ),
      this.db
        .select({ total: count() })
        .from(demands)
        .where(and(eq(demands.status, 'declined'), mineFilter)),
      this.db
        .select({ total: count() })
        .from(demands)
        .where(and(eq(demands.status, 'on_hold'), mineFilter)),
      this.db
        .select({ total: count() })
        .from(demands)
        .where(
          and(
            inArray(demands.status, DEMAND_STATUS_GROUP_MEMBERS.processing),
            eq(demands.archived, false),
            mineFilter,
          ),
        ),
      this.db
        .select({ total: count() })
        .from(demands)
        .where(
          and(eq(demands.status, 'closed'), mineFilter),
        ),
      this.db
        .select({ total: count() })
        .from(approvalTasks)
        .innerJoin(demands, eq(approvalTasks.demandId, demands.id))
        .where(
          and(
            eq(approvalTasks.approverUser, userId),
            eq(approvalTasks.status, 'pending'),
            isCurrentPendingNode,
            eq(demands.status, 'new'),
          ),
        ),
      this.db
        .select({ total: count() })
        .from(demands)
        .where(
          and(eq(demands.submitter, userId), eq(demands.status, 'pending_acceptance')),
        ),
      this.resolveViewerName(userId, appId),
      this.db
        .select({
          refId: approvalTasks.id,
          nodeName: approvalTasks.nodeName,
          demandId: demands.id,
          demandNo: demands.demandNo,
          demandTitle: demands.title,
          createdAt: approvalTasks.createdAt,
        })
        .from(approvalTasks)
        .innerJoin(demands, eq(approvalTasks.demandId, demands.id))
        .where(
          and(
            eq(approvalTasks.approverUser, userId),
            eq(approvalTasks.status, 'pending'),
            isCurrentPendingNode,
            eq(demands.status, 'new'),
          ),
        )
        .orderBy(asc(approvalTasks.createdAt))
        .limit(10),
      this.db
        .select({
          refId: demandExecutions.id,
          taskTitle: demandExecutions.taskTitle,
          status: demandExecutions.status,
          demandId: demands.id,
          demandNo: demands.demandNo,
          demandTitle: demands.title,
          createdAt: demandExecutions.createdAt,
        })
        .from(demandExecutions)
        .innerJoin(demands, eq(demandExecutions.demandId, demands.id))
        .where(
          and(
            eq(demandExecutions.assignee, userId),
            inArray(demandExecutions.status, ['pending', 'in_progress']),
          ),
        )
        .orderBy(asc(demandExecutions.createdAt))
        .limit(10),
      this.db
        .select({
          demandId: demands.id,
          demandNo: demands.demandNo,
          demandTitle: demands.title,
          createdAt: demands.createdAt,
        })
        .from(demands)
        .where(
          and(eq(demands.submitter, userId), eq(demands.status, 'pending_acceptance')),
        )
        .orderBy(asc(demands.createdAt))
        .limit(10),
      this.db
        .select({
          refId: approvalTasks.id,
          nodeName: approvalTasks.nodeName,
          demandId: demands.id,
          demandNo: demands.demandNo,
          demandTitle: demands.title,
          createdAt: approvalTasks.createdAt,
        })
        .from(approvalTasks)
        .innerJoin(demands, eq(approvalTasks.demandId, demands.id))
        .where(
          and(
            eq(approvalTasks.approverUser, userId),
            eq(approvalTasks.status, 'pending'),
            eq(approvalTasks.approverType, 'evaluation'),
            eq(demands.status, 'evaluating'),
          ),
        )
        .orderBy(asc(approvalTasks.createdAt))
        .limit(10),
    ]);

    const candidates: TodoCandidate[] = [
      ...approvalTodoRows.map((row: ApprovalTodoRow) => ({
        kind: 'approval' as const,
        refId: row.refId,
        demandId: row.demandId,
        demandNo: row.demandNo,
        demandTitle: row.demandTitle,
        note: `待审批：${row.nodeName}`,
        createdAt: row.createdAt,
      })),
      ...evaluationTodoRows.map((row: ApprovalTodoRow) => ({
        kind: 'evaluation' as const,
        refId: row.refId,
        demandId: row.demandId,
        demandNo: row.demandNo,
        demandTitle: row.demandTitle,
        note: `待评估：${row.nodeName}`,
        createdAt: row.createdAt,
      })),
      ...executionTodoRows.map((row: ExecutionTodoRow) => ({
        kind: 'execution' as const,
        refId: row.refId,
        demandId: row.demandId,
        demandNo: row.demandNo,
        demandTitle: row.demandTitle,
        note: row.status === 'pending' ? `待执行：${row.taskTitle}` : `执行中：${row.taskTitle}`,
        createdAt: row.createdAt,
      })),
      ...acceptanceTodoRows.map((row: AcceptanceTodoRow) => ({
        kind: 'acceptance' as const,
        refId: row.demandId,
        demandId: row.demandId,
        demandNo: row.demandNo,
        demandTitle: row.demandTitle,
        note: '待验收',
        createdAt: row.createdAt,
      })),
    ];

    const todos: DashboardTodo[] = candidates
      .sort((a: TodoCandidate, b: TodoCandidate) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, 10)
      .map((item: TodoCandidate) => ({
        kind: item.kind,
        refId: item.refId,
        demandId: item.demandId,
        demandNo: item.demandNo,
        demandTitle: item.demandTitle,
        note: item.note,
        createdAt: item.createdAt.toISOString(),
      }));

    const [inProgressRows, recentRows]: [InProgressRow[], DemandSummaryRow[]] =
      await Promise.all([
        this.db
          .select({
            id: demands.id,
            demandNo: demands.demandNo,
            title: demands.title,
            status: demands.status,
            priority: demands.priority,
            updatedAt: demands.updatedAt,
          })
          .from(demands)
          .where(
            and(
              inArray(demands.status, DEMAND_STATUS_GROUP_MEMBERS.processing),
              eq(demands.archived, false),
              mineFilter,
            ),
          )
          .orderBy(desc(demands.updatedAt))
          .limit(8),
        this.db
          .select(demandSummaryColumns)
          .from(demands)
          .leftJoin(demandCategories, eq(demands.categoryId, demandCategories.id))
          .where(mineFilter)
          .orderBy(
            desc(sql`greatest(${demands.createdAt}, ${demands.updatedAt})`),
          )
          .limit(5),
      ]);

    const stats: DashboardStats = {
      rejectedCount: rejectedRow.total,
      declinedCount: declinedRow.total,
      onHoldCount: onHoldRow.total,
      inProgressCount: inProgressStatRow.total,
      closedCount: closedRow.total,
      pendingMyApprovalCount: pendingApprovalRow.total,
      pendingMyAcceptanceCount: pendingAcceptanceRow.total,
    };

    return {
      viewerName,
      stats,
      todos,
      inProgressDemands: inProgressRows.map(
        (row: InProgressRow): DashboardInProgressItem => ({
          demandId: row.id,
          demandNo: row.demandNo,
          title: row.title,
          status: toStatus(row.status),
          priority: toPriority(row.priority),
          updatedAt: row.updatedAt.toISOString(),
        }),
      ),
      recentDemands: await assembleDemandSummaries(this.db, { userId }, recentRows),
    };
  }

  /** 全流程池待办计数（排除已归档；admin+super_admin 由 @CanRole 把关） */
  async getPoolCounts(): Promise<PoolCountsResult> {
    const [
      approvingRows,
      evaluatingRows,
      executingRows,
      pendingAcceptanceRows,
      finishedRows,
      archivedRows,
    ] = await Promise.all([
        this.db
          .select({ total: count() })
          .from(demands)
          .where(
            and(
              inArray(demands.status, ['pending_assignment', 'new']),
              eq(demands.archived, false),
            ),
          ),
        this.db
          .select({ total: count() })
          .from(demands)
          .where(and(eq(demands.status, 'evaluating'), eq(demands.archived, false))),
        this.db
          .select({ total: count() })
          .from(demands)
          .where(
            and(
              inArray(demands.status, ['in_progress']),
              eq(demands.archived, false),
            ),
          ),
        this.db
          .select({ total: count() })
          .from(demands)
          .where(
            and(
              eq(demands.status, 'pending_acceptance'),
              eq(demands.archived, false),
            ),
          ),
        this.db
          .select({ total: count() })
          .from(demands)
          .where(and(eq(demands.status, 'closed'), eq(demands.archived, false))),
        this.db
          .select({ total: count() })
          .from(demands)
          .where(eq(demands.archived, true)),
      ]);

    return {
      approving: approvingRows[0]?.total ?? 0,
      evaluating: evaluatingRows[0]?.total ?? 0,
      executing: executingRows[0]?.total ?? 0,
      pendingAcceptance: pendingAcceptanceRows[0]?.total ?? 0,
      finished: finishedRows[0]?.total ?? 0,
      archived: archivedRows[0]?.total ?? 0,
    };
  }

  async committeeFocus(): Promise<CommitteeFocusResult> {
    const columns = {
      id: demands.id,
      demandNo: demands.demandNo,
      title: demands.title,
      department: demands.department,
      status: demands.status,
      submitter: demands.submitter,
      createdAt: demands.createdAt,
      onHoldReason: demands.onHoldReason,
      onHoldContact: demands.onHoldContact,
    };

    const evaluatingRows: CommitteeRow[] = await this.db
      .select(columns)
      .from(demands)
      .where(eq(demands.status, 'evaluating'))
      .orderBy(asc(demands.createdAt))
      .limit(MAX_COMMITTEE_ROWS);

    const onHoldRows: CommitteeRow[] = await this.db
      .select(columns)
      .from(demands)
      .where(eq(demands.status, 'on_hold'))
      .orderBy(asc(demands.createdAt))
      .limit(MAX_COMMITTEE_ROWS);

    const toFocusItem = (row: CommitteeRow): CommitteeFocusItem => ({
      demandId: row.id,
      demandNo: row.demandNo,
      title: row.title,
      department: row.department,
      status: toStatus(row.status),
      submitterId: row.submitter,
      createdAt: row.createdAt.toISOString(),
      onHoldReason: row.onHoldReason,
      onHoldContactId: row.onHoldContact,
    });

    return {
      evaluating: evaluatingRows.map(toFocusItem),
      onHold: onHoldRows.map(toFocusItem),
    };
  }

  /** 评论可见性：非管理员必须对该需求可见，否则按不存在处理（与详情页口径一致） */
  async addComment(
    viewer: DemandViewer,
    id: string,
    dto: CreateCommentDto,
    origin: string,
  ): Promise<NotificationSendResult> {
    const conditions: SQL[] = [eq(demands.id, id)];
    applyDemandVisibility(this.db, conditions, viewer);

    const [existing] = await this.db
      .select({
        id: demands.id,
        demandNo: demands.demandNo,
        title: demands.title,
        submitter: demands.submitter,
      })
      .from(demands)
      .where(and(...conditions))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');

    await this.db.insert(demandComments).values({
      demandId: id,
      author: viewer.userId,
      content: dto.content,
    });

    return this.notifyCommentCreated(existing, viewer.userId, dto.content, origin);
  }

  /**
   * 评论通知：提交人评论 → 通知全部执行人；执行人评论 → 通知提交人；
   * 其他人（管理员等）评论 → 通知提交人与全部执行人；均剔除评论人自身。
   */
  private async notifyCommentCreated(
    demand: { id: string; demandNo: string; title: string; submitter: string },
    commenterId: string,
    content: string,
    origin: string,
  ): Promise<NotificationSendResult> {
    const assigneeRows: { assignee: string }[] = await this.db
      .selectDistinct({ assignee: demandExecutions.assignee })
      .from(demandExecutions)
      .where(eq(demandExecutions.demandId, demand.id));
    const assigneeIds: string[] = assigneeRows.map(
      (row: { assignee: string }): string => row.assignee,
    );

    const isSubmitter: boolean = commenterId === demand.submitter;
    const isAssignee: boolean = assigneeIds.includes(commenterId);
    const candidateIds: string[] = isSubmitter
      ? assigneeIds
      : isAssignee
        ? [demand.submitter]
        : [demand.submitter, ...assigneeIds];
    const receiverIds: string[] = candidateIds.filter(
      (userId: string): boolean => userId.length > 0 && userId !== commenterId,
    );
    if (receiverIds.length === 0) {
      return { status: 'skipped_empty', receiverCount: 0 };
    }

    const nameMap: Map<string, string> = await resolveUserNames(
      this.authService,
      [commenterId],
    );
    const commenterName: string = nameMap.get(commenterId) ?? commenterId;
    const contentSummary: string =
      content.replaceAll(/\s+/gu, ' ').length > 50
        ? `${content.replaceAll(/\s+/gu, ' ').slice(0, 50)}…`
        : content.replaceAll(/\s+/gu, ' ');

    return this.notifyService.sendDemandNotification('demand_comment_created', {
      receiverIds,
      title: '新的评论',
      demandNo: demand.demandNo,
      demandTitle: demand.title,
      fields: [
        { label: '评论人', value: commenterName },
        { label: '评论内容', value: contentSummary },
      ],
      note: '请到需求详情页查看完整评论并回复。',
      linkPath: `/demands/${demand.id}`,
      origin,
    });
  }

  /**
   * 需求级抄送：全程可用（含已归档），把需求信息抄送给指定人员；
   * 收件人=抄送人∪@提及人（不剔除发起人，自抄可达）；写 demand_cc 状态日志（不参与 timeline 重建）。
   */
  async ccDemand(
    viewer: DemandViewer,
    id: string,
    dto: CcDemandDto,
    origin: string,
  ): Promise<NotificationSendResult> {
    const conditions: SQL[] = [eq(demands.id, id)];
    applyDemandVisibility(this.db, conditions, viewer);

    const [existing] = await this.db
      .select({
        id: demands.id,
        demandNo: demands.demandNo,
        title: demands.title,
        status: demands.status,
      })
      .from(demands)
      .where(and(...conditions))
      .limit(1);

    if (!existing) throw new NotFoundException('需求不存在');

    const receiverIds: string[] = Array.from(
      new Set([...(dto.ccUserIds ?? []), ...(dto.mentionedUserIds ?? [])]),
    ).filter((userId: string): boolean => userId.length > 0);
    if (receiverIds.length === 0) {
      throw new BadRequestException('请选择抄送或@提及至少一位人员');
    }

    const nameMap: Map<string, string> = await resolveUserNames(
      this.authService,
      [viewer.userId, ...receiverIds],
    );
    const operatorName: string = nameMap.get(viewer.userId) ?? viewer.userId;
    const receiverNames: string[] = receiverIds.map(
      (userId: string): string => nameMap.get(userId) ?? userId,
    );

    await writeDemandStatusLog(this.db, {
      demandId: id,
      action: 'demand_cc',
      fromStatus: null,
      toStatus: null,
      operator: viewer.userId,
      note: `抄送给 ${receiverNames.join('、')}${
        dto.note ? `：${dto.note}` : ''
      }`,
      ccUsers: receiverIds,
    });

    const statusText: string = isDemandStatus(existing.status)
      ? DEMAND_STATUS_LABELS[existing.status]
      : existing.status;
    const fields: { label: string; value: string }[] = [
      { label: '发起人', value: operatorName },
    ];
    if (dto.note) {
      const noteSummary: string =
        dto.note.replaceAll(/\s+/gu, ' ').length > 100
          ? `${dto.note.replaceAll(/\s+/gu, ' ').slice(0, 100)}…`
          : dto.note.replaceAll(/\s+/gu, ' ');
      fields.push({ label: '说明', value: noteSummary });
    }

    return this.notifyService.sendDemandNotification('demand_cc', {
      receiverIds,
      title: '需求抄送',
      demandNo: existing.demandNo,
      statusText,
      demandTitle: existing.title,
      fields,
      linkPath: `/demands/${existing.id}`,
      origin,
    });
  }

  async batchCcDemands(
    viewer: DemandViewer,
    dto: BatchCcDemandDto,
    origin: string,
  ): Promise<DemandBatchCcResponse> {
    if (!isAdminRoles(viewer.roles)) throw new ForbiddenException('仅管理员可批量抄送');

    const demandIds = [...new Set(dto.demandIds.map(id => id.toLowerCase()))];
    const receiverIds = [...new Set(dto.ccUserIds)];
    if (!demandIds.length || !receiverIds.length) {
      throw new BadRequestException('请选择需求和抄送人');
    }
    const isPreview = origin !== process.env.APP_PUBLIC_ORIGIN ||
      process.env.NODE_ENV === 'development';
    const note = dto.note?.trim();
    const names = isPreview ? new Map<string, string>() : await resolveUserNames(
      this.authService, [viewer.userId, ...receiverIds],
    );
    const statusNote = `批量抄送给 ${receiverIds.map(id => names.get(id) ?? id).join('、')}${note ? `：${note}` : ''}`;

    const batch = await this.db.transaction(async tx => {
      const rows = await tx.select({
        id: demands.id, no: demands.demandNo, title: demands.title, status: demands.status,
      }).from(demands).where(inArray(demands.id, demandIds));
      const byId = new Map(rows.map(row => [row.id, row]));
      const selected = demandIds.map(id => byId.get(id));
      if (selected.some(row => !row)) throw new NotFoundException('部分需求已不可用，请刷新后重新选择');
      if (isPreview) return { mode: 'preview' as const, rows };

      const [first, ...remaining] = demandIds.map(demandId => ({
        demandId, action: 'demand_cc', operator: viewer.userId, ccUsers: receiverIds, note: statusNote,
      }));
      if (await writeDemandStatusLogBatch(tx, dto.requestId, first, remaining)) {
        return { mode: 'recorded' as const, rows: selected.filter(row => row !== undefined) };
      }
      const [prior] = await tx.select({ id: demandStatusLogs.id })
        .from(demandStatusLogs).where(and(
          eq(demandStatusLogs.id, dto.requestId), eq(demandStatusLogs.action, 'demand_cc'),
          eq(demandStatusLogs.demandId, first.demandId), eq(demandStatusLogs.operator, viewer.userId),
        ));
      if (!prior) throw new ConflictException('抄送请求已使用，请重新打开抄送窗口');
      return { mode: 'existing' as const, rows };
    });
    const response: DemandBatchCcResponse = { mode: batch.mode, demandCount: demandIds.length };
    if (batch.mode !== 'recorded') return response;

    try {
      response.notification = await this.notifyService.sendDemandNotification('demand_cc', {
        receiverIds,
        title: `需求抄送 · ${demandIds.length} 条`,
        copiedDemands: batch.rows.map(({ id, no, title, status }) => ({
          id, no, title, stage: isDemandStatus(status) ? DEMAND_STATUS_LABELS[status] : status,
        })),
        fields: [{ label: '发起人', value: names.get(viewer.userId) ?? viewer.userId }],
        note,
        linkPath: '/ccs',
        origin,
      });
    } catch {
      this.logger.warn('批量抄送记录已保存，飞书通知未确认');
      response.notification = { status: 'failed', receiverCount: 0, failedReason: '请在抄送我查看记录' };
    }
    return response;
  }

  private buildWhere(
    query: DemandFilterQueryDto,
    viewer: ViewerContext,
  ): SQL | undefined {
    const conditions: SQL[] = [];

    applyDemandVisibility(this.db, conditions, viewer, query.related);
    if (query.status) conditions.push(eq(demands.status, query.status));
    if (query.statusGroup) {
      conditions.push(inArray(demands.status, DEMAND_STATUS_GROUP_MEMBERS[query.statusGroup]));
    }
    if (!query.status && !query.statusGroup) {
      conditions.push(notInArray(demands.status, DEFAULT_HIDDEN_STATUSES));
    }
    if (query.priority) conditions.push(eq(demands.priority, query.priority));
    if (query.categoryId) {
      conditions.push(
        sql`(${demands.categoryId} = ${query.categoryId} OR ${demands.categoryId} IN (
          SELECT id FROM demand_categories WHERE parent_id = ${query.categoryId}
        ))`,
      );
    }
    if (query.departmentIds && query.departmentIds.length > 0) {
      conditions.push(inArray(demands.departmentId, query.departmentIds));
    }
    if (query.submitterId) {
      conditions.push(eq(demands.submitter, query.submitterId));
    }
    if (query.assigneeId) {
      conditions.push(
        inArray(
          demands.id,
          this.db
            .select({ id: demandExecutions.demandId })
            .from(demandExecutions)
            .where(eq(demandExecutions.assignee, query.assigneeId)),
        ),
      );
    }
    if (query.keyword) {
      // 转义 LIKE 通配符，避免 % / _ 被当作模式导致全表命中
      const escapedKeyword: string = query.keyword.replace(/([%_\\])/g, '\\$1');
      const keywordPattern: string = `%${escapedKeyword}%`;
      const keywordCondition = or(
        ilike(demands.title, keywordPattern),
        ilike(demands.demandNo, keywordPattern),
        inArray(
          demands.id,
          this.db
            .select({ id: demandComments.demandId })
            .from(demandComments)
            .where(ilike(demandComments.content, keywordPattern)),
        ),
      );
      if (keywordCondition) conditions.push(keywordCondition);
    }
    if (query.awaitingAssignment) {
      const awaitingCondition = and(
        inArray(demands.status, ['scheduled', 'in_progress']),
        sql`NOT EXISTS (SELECT 1 FROM demand_executions e WHERE e.demand_id = ${demands.id})`,
      );
      if (awaitingCondition) conditions.push(awaitingCondition);
    }
    if (query.mine) conditions.push(eq(demands.submitter, viewer.userId));
    if (query.mineStage === 'approving') {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM approval_tasks at
          WHERE at.demand_id = ${demands.id}
            AND at.status = 'pending'
            AND (at.approver_user).user_id = ${viewer.userId}
            AND NOT EXISTS (
              SELECT 1 FROM approval_tasks p
              WHERE p.demand_id = ${demands.id}
                AND p.status = 'pending'
                AND p.node_order < at.node_order
            )
        )`,
      );
    } else if (query.mineStage === 'evaluating') {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM approval_tasks at
          WHERE at.demand_id = ${demands.id}
            AND at.status = 'pending'
            AND at.approver_type = 'evaluation'
            AND (at.approver_user).user_id = ${viewer.userId}
        )`,
      );
    } else if (query.mineStage === 'executing') {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM demand_executions e
          WHERE e.demand_id = ${demands.id}
            AND (e.assignee).user_id = ${viewer.userId}
            AND e.status <> 'done'
        )`,
      );
    }
    // related=我的需求视角：已归档照常显示；台账视角下归档开关仅 admin+super_admin 生效
    if (!query.related) {
      conditions.push(
        eq(demands.archived, query.archived === true && isAdminRoles(viewer.roles)),
      );
    }
    if (query.rangeStart) {
      conditions.push(gte(demands.createdAt, startOfBusinessDay(query.rangeStart)));
    }
    if (query.rangeEnd) {
      conditions.push(lt(demands.createdAt, startOfNextBusinessDay(query.rangeEnd)));
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
  }

  private async countDemandsOfToday(): Promise<number> {
    const prefix = `XQ-${businessDateStamp(new Date())}-`;
    const [row] = await this.db
      .select({ total: count() })
      .from(demands)
      .where(like(demands.demandNo, `${prefix}%`));
    return row.total;
  }

  private async resetApprovalFlow(params: {
    demandId: string;
    dto: DemandContentPayload;
    fromStatus: DemandStatus;
    allowedStatuses: DemandStatus[];
    chain: ApprovalChain;
    action: 'edit' | 'resubmit';
    operator: string;
    keepOldTasks: boolean;
    /** 部门变更（编辑时写入；重新提交部门只读不传） */
    department?: { id: string; name: string };
  }): Promise<void> {
    await this.assertLeafCategory(params.dto.categoryId);
    await this.db.transaction(async (tx): Promise<void> => {
      const nextStatus = await this.chainStatus(tx, params.chain);
      const patch: Partial<typeof demands.$inferInsert> = {
        title: params.dto.title,
        description: params.dto.description,
        categoryId: params.dto.categoryId ?? null,
        priority: params.dto.priority,
        expectedDate: params.dto.expectedDate ?? null,
        attachments: params.dto.attachments ?? [],
        status: nextStatus,
      };
      if (params.department !== undefined) {
        patch.departmentId = params.department.id;
        patch.department = params.department.name;
      }

      const updated = await tx
        .update(demands)
        .set(patch)
        .where(and(eq(demands.id, params.demandId), inArray(demands.status, params.allowedStatuses)))
        .returning({ id: demands.id });

      if (updated.length === 0) {
        throw new ConflictException(
          params.action === 'edit' ? '当前状态不可编辑' : '当前状态不可重新提交',
        );
      }

      let nextOrder = 1;
      if (params.keepOldTasks) {
        const [maxRow] = await tx
          .select({ maxOrder: max(approvalTasks.nodeOrder) })
          .from(approvalTasks)
          .where(eq(approvalTasks.demandId, params.demandId));
        nextOrder = (maxRow?.maxOrder ?? 0) + 1;
        await tx
          .update(approvalTasks)
          .set({
            status: 'skipped',
            comment: '需求重新提交，原审批链任务作废',
            actedAt: new Date(),
            updatedAt: new Date(),
            updatedBy: params.operator,
          })
          .where(
            and(
              eq(approvalTasks.demandId, params.demandId),
              eq(approvalTasks.status, 'pending'),
            ),
          );
      } else {
        await tx.delete(approvalTasks).where(eq(approvalTasks.demandId, params.demandId));
      }

      if (params.chain.nodes.length > 0) {
        await tx.insert(approvalTasks).values(
          params.chain.nodes.map((node: ApprovalChainNode) => ({
            demandId: params.demandId,
            nodeOrder: nextOrder - 1 + node.nodeOrder,
            nodeName: node.nodeName,
            approverType: node.approverType,
            approverUser: node.approverUserId,
            status: node.skip ? 'skipped' : 'pending', comment: node.skip, actedAt: node.skip ? new Date() : null,
            signMode: node.signMode,
            evaluationPayload: node.evaluationPayload,
          })),
        );
      }

      await writeDemandStatusLog(tx, {
        demandId: params.demandId,
        action: params.action,
        fromStatus: params.fromStatus,
        toStatus: nextStatus,
        operator: params.operator,
      });
    });
  }

  private async loadSummaryById(
    id: string,
    viewer: ViewerContext,
  ): Promise<DemandSummary | null> {
    return loadDemandSummary(this.db, viewer, id);
  }

  private async chainStatus(tx: Parameters<Parameters<PostgresJsDatabase['transaction']>[0]>[0], chain: ApprovalChain): Promise<DemandStatus> {
    if (chain.pendingAssignment) return 'pending_assignment';
    if (chain.nodes.find(n => !n.skip)?.approverType !== 'evaluation') return 'new';
    return await shouldEnqueueForEvaluation(tx) ? 'queued' : 'evaluating';
  }

  private async notifyStart(summary: DemandSummary, chain: ApprovalChain, origin: string,
    key: NotificationTriggerKey = 'demand_submitted') {
    if (chain.pendingAssignment) return this.notifyPendingAssignmentAdmins(summary, origin);
    const first = chain.nodes.find(n => !n.skip);
    if (!first || summary.status === 'queued') return;
    if (first.approverType !== 'evaluation') return this.notifyApprover(summary, first.approverUserId, origin, key);
    await this.notifyService.sendDemandNotification('demand_approved_to_evaluate', {
      receiverIds: chain.nodes.filter(n => !n.skip).map(n => n.approverUserId),
      title: '需求待评估', demandNo: summary.demandNo, demandTitle: summary.title,
      statusText: DEMAND_STATUS_LABELS.evaluating, linkPath: '/demands/' + summary.id, origin,
    });
  }

  private async notifyApprover(
    summary: DemandSummary,
    approverId: string,
    origin: string,
    triggerKey: NotificationTriggerKey = 'demand_submitted',
  ): Promise<void> {
    await this.notifyService.sendDemandNotification(triggerKey, {
      receiverIds: [approverId],
      title: '您有新的需求待审批',
      demandNo: summary.demandNo,
      statusText: DEMAND_STATUS_LABELS.new,
      demandTitle: summary.title,
      fields: [
        { label: '所属部门', value: summary.department },
        { label: '优先级', value: DEMAND_PRIORITY_LABELS[summary.priority] },
        { label: '期望上线', value: summary.expectedDate ?? '未填写' },
      ],
      note: '请在「我的审批 → 待我审批」中处理。',
      linkPath: `/demands/${summary.id}`,
      origin,
    });
  }

  private async notifyEvaluationDone(
    summary: DemandSummary,
    submitterId: string,
    conclusion: EvaluationConclusion,
    fields: EvaluationFields,
    origin: string,
    wasOnHold: boolean,
  ): Promise<void> {
    const titleByConclusion: Record<EvaluationConclusion, string> = {
      execute: fields.assigneeId
        ? '您的需求评估通过，进入执行'
        : '您的需求评估通过，等待分派执行',
      on_hold: '您的需求评估结论为暂定挂起',
      declined: '您的需求评估结论为不予执行',
    };
    const title = wasOnHold
      ? `您的需求挂起重议：${titleByConclusion[conclusion]}`
      : titleByConclusion[conclusion];
    const statusTextByConclusion: Record<EvaluationConclusion, string> = {
      execute: fields.assigneeId
        ? DEMAND_STATUS_LABELS.in_progress
        : DEMAND_STATUS_LABELS.scheduled,
      on_hold: DEMAND_STATUS_LABELS.on_hold,
      declined: DEMAND_STATUS_LABELS.declined,
    };
    const notificationFields: NotificationField[] = [
      { label: '需求反馈', value: fields.evaluationFeedback },
    ];
    if (conclusion === 'execute' && fields.plannedLaunchDate) {
      notificationFields.push({ label: '计划上线', value: fields.plannedLaunchDate });
    }
    if (conclusion === 'on_hold' && fields.onHoldReason) {
      notificationFields.push({ label: '暂定原因', value: fields.onHoldReason });
    }
    if (conclusion === 'declined' && fields.declinedReason) {
      notificationFields.push({ label: '不予执行', value: fields.declinedReason });
    }

    await this.notifyService.sendDemandNotification('demand_evaluated', {
      receiverIds: [submitterId],
      title,
      demandNo: summary.demandNo,
      statusText: statusTextByConclusion[conclusion],
      demandTitle: summary.title,
      fields: notificationFields,
      linkPath: `/demands/${summary.id}`,
      origin,
    });
  }

  private async notifyPendingAssignmentAdmins(
    summary: DemandSummary,
    origin: string,
  ): Promise<void> {
    const adminIds: string[] = await this.listDispatchAdminIds();
    if (adminIds.length === 0) return;
    await this.notifyService.sendDemandNotification('demand_pending_assignment', {
      receiverIds: adminIds,
      title: '有需求待指派审批人',
      demandNo: summary.demandNo,
      statusText: DEMAND_STATUS_LABELS.pending_assignment,
      demandTitle: summary.title,
      fields: [{ label: '提交部门', value: summary.department }],
      note: '飞书组织关系不完整，请核对直属上级和一级部门负责人后补齐缺失人员。',
      linkPath: `/demands/${summary.id}`,
      origin,
    });
  }

  private async notifyScheduledAdmins(
    summary: DemandSummary,
    origin: string,
  ): Promise<void> {
    const adminIds: string[] = await this.listDispatchAdminIds();
    if (adminIds.length === 0) return;
    await this.notifyService.sendDemandNotification('demand_execution_created', {
      receiverIds: adminIds,
      title: '有需求评估通过，待分派执行人',
      demandNo: summary.demandNo,
      statusText: DEMAND_STATUS_LABELS.scheduled,
      demandTitle: summary.title,
      note: '请在「我的审批 → 待分派」中创建执行任务。',
      linkPath: `/demands/${summary.id}`,
      origin,
    });
  }

  private async listDispatchAdminIds(): Promise<string[]> {
    try {
      const roles: ManagedRole[] = await this.roleManagerService.listManagedRoles();
      const ids: string[] = [];
      for (const role of roles) {
        for (const user of role.users) {
          ids.push(user.userID);
        }
      }
      return Array.from(new Set(ids));
    } catch (error) {
      this.logger.error(
        '获取派单角色成员失败',
        error instanceof Error ? error.stack : String(error),
      );
      return [];
    }
  }

  private async notifyExecutionAssigned(
    summary: DemandSummary,
    assigneeId: string,
    plannedLaunchDate: string | null,
    origin: string,
  ): Promise<void> {
    await this.notifyService.sendDemandNotification('demand_execution_created', {
      receiverIds: [assigneeId],
      title: '您有新的执行任务',
      demandNo: summary.demandNo,
      statusText: DEMAND_STATUS_LABELS.in_progress,
      demandTitle: summary.title,
      fields: [
        { label: '任务名称', value: summary.title },
        { label: '计划上线', value: plannedLaunchDate ?? '未填写' },
      ],
      note: '请按计划推进任务并及时更新进度。',
      linkPath: `/demands/${summary.id}`,
      origin,
    });
  }

  private async notifyAcceptancePassed(
    summary: DemandSummary,
    receiverIds: string[],
    origin: string,
  ): Promise<void> {
    await this.notifyService.sendDemandNotification('demand_closed', {
      receiverIds,
      title: '需求已验收通过并关闭',
      demandNo: summary.demandNo,
      statusText: DEMAND_STATUS_LABELS.closed,
      demandTitle: summary.title,
      fields: [
        { label: '验收结论', value: '已通过' },
        ...(typeof summary.rating === 'number'
          ? [{ label: '满意度评分', value: `${summary.rating}/10` }]
          : []),
      ],
      note: '需求已验收通过并正式关闭，感谢你的参与和付出。',
      linkPath: `/demands/${summary.id}`,
      origin,
    });
  }

  private async notifyAcceptanceRejected(
    summary: DemandSummary,
    receiverIds: string[],
    comment: string | null,
    origin: string,
  ): Promise<void> {
    await this.notifyService.sendDemandNotification('demand_execution_created', {
      receiverIds,
      title: '需求验收未通过',
      demandNo: summary.demandNo,
      statusText: DEMAND_STATUS_LABELS.in_progress,
      demandTitle: summary.title,
      fields: [{ label: '验收意见', value: comment ?? '未填写' }],
      note: '需求已自动开启新一轮执行任务，请根据意见调整。',
      linkPath: `/demands/${summary.id}`,
      origin,
    });
  }
}

function buildDemandNo(date: Date, sequence: number): string {
  return `XQ-${businessDateStamp(date)}-${String(sequence).padStart(3, '0')}`;
}

function businessDateStamp(date: Date): string {
  const shifted = new Date(date.getTime() + 8 * 3600_000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function todayIsoDate(): string {
  const shifted = new Date(Date.now() + 8 * 3600_000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildRecycleBinSnapshot(
  snapshot: DemandSnapshotRow,
  deletedBy: string,
  statusLogs: DemandStatusLogSnapshotItem[],
): typeof demandRecycleBin.$inferInsert {
  return {
    id: snapshot.id,
    demandNo: snapshot.demandNo,
    title: snapshot.title,
    description: snapshot.description,
    categoryId: snapshot.categoryId,
    priority: snapshot.priority,
    expectedDate: snapshot.expectedDate,
    attachments: snapshot.attachments,
    department: snapshot.department,
    submitter: snapshot.submitter,
    status: snapshot.status,
    evaluationConclusion: snapshot.evaluationConclusion,
    estimatedWorkload: snapshot.estimatedWorkload,
    evaluatedBy: snapshot.evaluatedBy,
    evaluatedAt: snapshot.evaluatedAt,
    evaluationFeedback: snapshot.evaluationFeedback,
    plannedLaunchDate: snapshot.plannedLaunchDate,
    executionMode: snapshot.executionMode,
    collaborators: snapshot.collaborators,
    onHoldReason: snapshot.onHoldReason,
    onHoldContact: snapshot.onHoldContact,
    declinedReason: snapshot.declinedReason,
    closureMaterials: snapshot.closureMaterials,
    archived: snapshot.archived,
    rating: snapshot.rating,
    ratedAt: snapshot.ratedAt,
    departmentId: snapshot.departmentId,
    createdAt: snapshot.createdAt,
    deletedBy,
    deletedAt: new Date(),
    statusLogsSnapshot: statusLogs,
  };
}

function parseStatusLogSnapshot(
  value: unknown,
): DemandStatusLogSnapshotItem[] {
  if (!Array.isArray(value)) return [];
  const items: DemandStatusLogSnapshotItem[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row: Record<string, unknown> = entry as Record<string, unknown>;
    if (typeof row.action !== 'string' || typeof row.createdAt !== 'string') {
      continue;
    }
    items.push({
      action: row.action,
      fromStatus: typeof row.fromStatus === 'string' ? row.fromStatus : null,
      toStatus: typeof row.toStatus === 'string' ? row.toStatus : null,
      operator: typeof row.operator === 'string' ? row.operator : null,
      note: typeof row.note === 'string' ? row.note : null,
      ccUsers: Array.isArray(row.ccUsers)
        ? row.ccUsers.filter(
            (userId: unknown): userId is string => typeof userId === 'string',
          )
        : [],
      createdAt: row.createdAt,
    });
  }
  return items;
}

function startOfBusinessDay(value: string): Date {
  return new Date(`${value}T00:00:00+08:00`);
}

function startOfNextBusinessDay(value: string): Date {
  return new Date(startOfBusinessDay(value).getTime() + 24 * 3600_000);
}

function toIsoOrNull(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

function toStatus(value: string): DemandStatus {
  if (isDemandStatus(value)) return value;
  const legacy = LEGACY_STATUS_MAP[value];
  if (legacy) return legacy;
  throw new BadRequestException(`未知的需求状态：${value}`);
}

const LEGACY_STATUS_MAP: Record<string, DemandStatus> = {
  pending_approval: 'new',
};

function normalizeLegacyStatus(value: string): DemandStatus | null {
  if (isDemandStatus(value)) return value;
  return LEGACY_STATUS_MAP[value] ?? null;
}

function isPhasedDemandStatus(
  status: DemandStatus,
): status is Exclude<DemandStatus, 'closed' | 'cancelled' | 'declined'> {
  return status !== 'closed' && status !== 'cancelled' && status !== 'declined';
}

function toPriority(value: string): DemandPriority {
  if (!isDemandPriority(value)) throw new BadRequestException(`未知的需求优先级：${value}`);
  return value;
}

function toApprovalTaskStatus(value: string): ApprovalTaskStatus {
  if (!isApprovalTaskStatus(value)) throw new BadRequestException(`未知的审批任务状态：${value}`);
  return value;
}

function toExecutionStatus(value: string): ExecutionStatus {
  if (value === 'pending' || value === 'in_progress' || value === 'done') return value;
  throw new BadRequestException(`未知的执行任务状态：${value}`);
}

function toPayloadRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function evaluatorOrder(task: EvaluationTaskRow): number | undefined {
  const order = toPayloadRecord(task.evaluationPayload)?.evaluatorOrder;
  return typeof order === 'number' && Number.isSafeInteger(order) && order > 0 ? order : undefined;
}

/** 旧任务没有配置顺序。按创建时间与任务 ID 固定次序，避免依赖数据库返回顺序。 */
function compareEvaluationTasks(a: EvaluationTaskRow, b: EvaluationTaskRow): number {
  return a.nodeOrder - b.nodeOrder ||
    (evaluatorOrder(a) ?? Number.MAX_SAFE_INTEGER) - (evaluatorOrder(b) ?? Number.MAX_SAFE_INTEGER) ||
    a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
}

function readEvaluationFields(value: unknown): EvaluationFields {
  const payload = toPayloadRecord(value);
  if (!payload || typeof payload.conclusionNote !== 'string') {
    throw new ConflictException('选定的评估方案缺少评估反馈，请联系管理员核对');
  }
  const readText = (key: string) => typeof payload[key] === 'string' ? payload[key] : null;
  const hours = Number(payload.estimatedWorkload);
  const priority = readText('priority');
  return {
    evaluationFeedback: payload.conclusionNote,
    plannedLaunchDate: readText('plannedLaunchDate'),
    executionMode: readText('executionMode'),
    estimatedWorkload: Number.isInteger(hours) && hours > 0 && hours <= 999 ? hours : null,
    assigneeId: readText('assigneeId'),
    collaboratorIds: Array.isArray(payload.collaboratorIds)
      ? payload.collaboratorIds.filter((id): id is string => typeof id === 'string') : [],
    onHoldReason: readText('onHoldReason'),
    onHoldContactId: readText('onHoldContactId'),
    declinedReason: readText('declinedReason'),
    priority: priority && isDemandPriority(priority) ? priority : undefined,
  };
}

function toEvaluationFields(dto: EvaluateDto): EvaluationFields {
  return {
    evaluationFeedback: dto.evaluationFeedback.trim(),
    plannedLaunchDate: dto.plannedLaunchDate ?? null,
    executionMode: dto.executionMode ?? null,
    estimatedWorkload: dto.estimatedWorkload ?? null,
    assigneeId: dto.assigneeId?.trim() || null,
    collaboratorIds: dto.collaboratorIds ?? [],
    onHoldReason: dto.onHoldReason?.trim() || null,
    onHoldContactId: dto.onHoldContactId?.trim() || null,
    declinedReason: dto.declinedReason?.trim() || null,
    priority: dto.priority ?? undefined,
  };
}

function toApproverType(value: string): 'dept_leader' | 'specified' | 'evaluation' {
  if (value === 'dept_leader' || value === 'specified' || value === 'evaluation') {
    return value;
  }
  throw new BadRequestException(`未知的审批人类型：${value}`);
}

function toExecutionModeOrNull(value: string | null): 'internal' | 'external' | null {
  if (value === null) return null;
  if (value === 'internal' || value === 'external') return value;
  throw new BadRequestException(`未知的执行方式：${value}`);
}

function normalizeAttachments(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value.reduce((acc: Attachment[], item: unknown) => {
    if (typeof item !== 'object' || item === null) return acc;
    if (!('name' in item) || !('url' in item) || !('size' in item)) return acc;
    const { name, url, size } = item;
    if (typeof name !== 'string' || typeof url !== 'string' || typeof size !== 'number') {
      return acc;
    }
    acc.push({ name, url, size });
    return acc;
  }, []);
}


