import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  approvalFlows,
  approvalNodes,
  demandCategories,
} from '@server/database/schema';
import { extractPostgresErrorCode } from '@server/common/utils/postgres-error';
import type {
  ApprovalFlowDetail,
  ApprovalNodeDetail,
  DemandPriority,
} from '@shared/api.interface';
import {
  DEMAND_PRIORITY_LABELS,
  isDemandPriority,
  isApproverType,
} from '@shared/api.interface';
import type {
  SaveApprovalFlowDto,
  SaveApprovalNodeDto,
  ReorderFlowNodesDto,
  UpdateApprovalFlowDto,
  UpdateApprovalNodeDto,
} from './approvals-flows.dto';

interface FlowRow {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  priority: string | null;
  enabled: boolean;
}

interface NodeRow {
  id: string;
  flowId: string;
  nodeOrder: number;
  name: string;
  approverType: string;
  approverUserId: string | null;
  enabled: boolean;
  nodeKind: string;
  signMode: string;
  evaluatorUsers: string[] | null;
}

const FLOW_COLUMNS = {
  id: approvalFlows.id,
  categoryId: approvalFlows.categoryId,
  /** 分类路径名：小类为「大类 / 小类」，大类为自身名称 */
  categoryName: sql<
    string | null
  >`coalesce((SELECT pc.name FROM demand_categories pc WHERE pc.id = ${demandCategories.parentId}) || ' / ' || ${demandCategories.name}, ${demandCategories.name})`,
  priority: approvalFlows.priority,
  enabled: approvalFlows.enabled,
};

const NODE_COLUMNS = {
  id: approvalNodes.id,
  flowId: approvalNodes.flowId,
  nodeOrder: approvalNodes.nodeOrder,
  name: approvalNodes.name,
  approverType: approvalNodes.approverType,
  approverUserId: approvalNodes.approverUser,
  enabled: approvalNodes.enabled,
  nodeKind: approvalNodes.nodeKind,
  signMode: approvalNodes.signMode,
  evaluatorUsers: approvalNodes.evaluatorUsers,
};

const PRIORITY_RANK: Record<DemandPriority, number> = {
  urgent: 0,
  medium: 1,
  low: 2,
};

function toPriority(value: string | null): DemandPriority | null {
  if (!value) return null;
  return isDemandPriority(value) ? value : null;
}

function toNodeDetail(row: NodeRow): ApprovalNodeDetail {
  const isEvaluation: boolean = row.nodeKind === 'evaluation';
  return {
    id: row.id,
    nodeOrder: row.nodeOrder,
    name: row.name,
    approverType: isEvaluation
      ? 'evaluation'
      : isApproverType(row.approverType)
        ? row.approverType
        : 'specified',
    approverUserId: row.approverUserId,
    enabled: row.enabled,
    nodeKind: isEvaluation ? 'evaluation' : 'approval',
    signMode: row.signMode === 'all' ? 'all' : 'any',
    evaluatorIds: isEvaluation ? row.evaluatorUsers ?? [] : [],
  };
}

/** 审批流配置（分类范围 + 优先级范围 → 节点序列），含 IT 评估人维护 */
@Injectable()
export class ApprovalsFlowsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  async listFlows(): Promise<ApprovalFlowDetail[]> {
    const flowRows: FlowRow[] = await this.db
      .select(FLOW_COLUMNS)
      .from(approvalFlows)
      .leftJoin(demandCategories, eq(approvalFlows.categoryId, demandCategories.id));

    const flowIds: string[] = flowRows.map((row: FlowRow) => row.id);
    const nodeRows: NodeRow[] =
      flowIds.length > 0
        ? await this.db
            .select(NODE_COLUMNS)
            .from(approvalNodes)
            .where(inArray(approvalNodes.flowId, flowIds))
            .orderBy(asc(approvalNodes.nodeOrder))
        : [];

    const nodesByFlow = new Map<string, ApprovalNodeDetail[]>();
    for (const row of nodeRows) {
      const group: ApprovalNodeDetail[] = nodesByFlow.get(row.flowId) ?? [];
      group.push(toNodeDetail(row));
      nodesByFlow.set(row.flowId, group);
    }

    const flows: ApprovalFlowDetail[] = flowRows.map(
      (row: FlowRow): ApprovalFlowDetail => ({
        id: row.id,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        priority: toPriority(row.priority),
        enabled: row.enabled,
        nodes: (nodesByFlow.get(row.id) ?? []).filter(n => n.nodeKind !== 'evaluation'),
        evaluation: nodesByFlow.get(row.id)?.find(n => n.nodeKind === 'evaluation') ?? null,
      }),
    );

    // 默认流程（双 null）优先，其次按分类名、优先级排序
    return flows.sort((a: ApprovalFlowDetail, b: ApprovalFlowDetail): number => {
      const rank = (flow: ApprovalFlowDetail): number =>
        flow.categoryId === null && flow.priority === null ? -1 : 0;
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      const aName: string = a.categoryName ?? '全部分类';
      const bName: string = b.categoryName ?? '全部分类';
      const byName: number = aName.localeCompare(bName, 'zh-CN');
      if (byName !== 0) return byName;
      const aPriority: number = a.priority ? PRIORITY_RANK[a.priority] : -1;
      const bPriority: number = b.priority ? PRIORITY_RANK[b.priority] : -1;
      return aPriority - bPriority;
    });
  }

  async createFlow(dto: SaveApprovalFlowDto): Promise<ApprovalFlowDetail> {
    const categoryId: string | null = dto.categoryId ?? null;
    const priority: DemandPriority | null = toPriority(dto.priority ?? null);
    const categoryName: string | null = await this.loadCategoryName(categoryId);

    const duplicated: { id: string }[] = await this.db
      .select({ id: approvalFlows.id })
      .from(approvalFlows)
      .where(
        and(
          categoryId === null
            ? isNull(approvalFlows.categoryId)
            : eq(approvalFlows.categoryId, categoryId),
          priority === null
            ? isNull(approvalFlows.priority)
            : eq(approvalFlows.priority, priority),
        ),
      )
      .limit(1);
    if (duplicated.length > 0) {
      throw new ConflictException(
        '该「分类 + 优先级」组合已存在审批流程，请直接编辑已有流程或删除后重建',
      );
    }

    const name: string = this.buildFlowName(categoryName, priority);
    try {
      const inserted: { id: string }[] = await this.db
        .insert(approvalFlows)
        .values({
          name,
          categoryId,
          priority,
          enabled: dto.enabled ?? true,
        })
        .returning({ id: approvalFlows.id });
      if (inserted.length === 0) throw new ConflictException('审批流程创建失败');
      return {
        id: inserted[0].id,
        categoryId,
        categoryName,
        priority,
        enabled: dto.enabled ?? true,
        nodes: [],
      };
    } catch (error) {
      if (extractPostgresErrorCode(error) === '23505') {
        throw new ConflictException('该「分类 + 优先级」组合已存在审批流程');
      }
      throw error;
    }
  }

  async updateFlow(
    id: string,
    dto: UpdateApprovalFlowDto,
  ): Promise<ApprovalFlowDetail> {
    await this.loadFlowRow(id);
    if (dto.enabled === undefined) {
      throw new BadRequestException('未提供可更新字段');
    }

    if (dto.enabled === false) {
      const enabledFlows: { id: string }[] = await this.db
        .select({ id: approvalFlows.id })
        .from(approvalFlows)
        .where(eq(approvalFlows.enabled, true));
      if (enabledFlows.length <= 1) {
        throw new BadRequestException('至少保留一条启用的审批流程，否则新需求将无法进入审批');
      }
    }

    const updated: { id: string }[] = await this.db
      .update(approvalFlows)
      .set({ enabled: dto.enabled, updatedAt: new Date() })
      .where(eq(approvalFlows.id, id))
      .returning({ id: approvalFlows.id });
    if (updated.length === 0) throw new NotFoundException('审批流程不存在');
    return this.loadFlowDetail(id);
  }

  async removeFlow(id: string): Promise<{ id: string }> {
    await this.loadFlowRow(id);
    const all: { id: string }[] = await this.db
      .select({ id: approvalFlows.id })
      .from(approvalFlows);
    if (all.length <= 1) {
      throw new BadRequestException(
        '这是系统中唯一一条审批流程，不能删除（可停用其中节点，或先新建其他流程）',
      );
    }
    const removed: { id: string }[] = await this.db
      .delete(approvalFlows)
      .where(eq(approvalFlows.id, id))
      .returning({ id: approvalFlows.id });
    if (removed.length === 0) throw new NotFoundException('审批流程不存在');
    return { id: removed[0].id };
  }

  async createNode(
    flowId: string,
    dto: SaveApprovalNodeDto,
  ): Promise<ApprovalNodeDetail> {
    await this.loadFlowRow(flowId);
    const isEvaluation: boolean = dto.approverType === 'evaluation';
    if (!isEvaluation && !isApproverType(dto.approverType)) {
      throw new BadRequestException('审批人类型不合法');
    }
    if (!isEvaluation && dto.approverType === 'specified' && !dto.approverUserId) {
      throw new BadRequestException('「指定审批人」类型的节点必须选择审批人');
    }

    const existing: NodeRow[] = await this.db
      .select(NODE_COLUMNS)
      .from(approvalNodes)
      .where(eq(approvalNodes.flowId, flowId));

    if (isEvaluation && existing.some((row: NodeRow): boolean => row.nodeKind === 'evaluation')) {
      throw new BadRequestException('该范围已有评估配置，请直接编辑');
    }

    const insertOrder = 1 + existing.reduce((max, row) =>
      Math.max(max, row.nodeOrder), 0);
    const evaluatorIds: string[] = isEvaluation
      ? Array.from(new Set(dto.evaluatorIds ?? []))
      : [];

    const inserted: NodeRow[] = await this.db.transaction(
      async (tx): Promise<NodeRow[]> => {

        return tx
          .insert(approvalNodes)
          .values({
            flowId,
            nodeOrder: insertOrder,
            name: dto.name.trim(),
            approverType: isEvaluation ? 'evaluation' : dto.approverType,
            approverUser: isEvaluation ? null : dto.approverUserId ?? null,
            enabled: isEvaluation ? true : (dto.enabled ?? true),
            nodeKind: isEvaluation ? 'evaluation' : 'approval',
            signMode: isEvaluation && dto.signMode === 'all' ? 'all' : 'any',
            evaluatorUsers: isEvaluation ? evaluatorIds : null,
          })
          .returning(NODE_COLUMNS);
      },
    );
    if (inserted.length === 0) throw new ConflictException('审批节点创建失败');
    return toNodeDetail(inserted[0]);
  }

  /** 拖拽重排：nodeIds 为该流程全部节点按新顺序的 id 数组，重编 nodeOrder=1..n；评估节点必须保持在末尾 */
  async reorderFlowNodes(
    flowId: string,
    dto: ReorderFlowNodesDto,
  ): Promise<ApprovalFlowDetail> {
    await this.loadFlowRow(flowId);
    const nodes: NodeRow[] = await this.db
      .select(NODE_COLUMNS)
      .from(approvalNodes)
      .where(eq(approvalNodes.flowId, flowId));

    const nodeIds: string[] = dto.nodeIds;
    const uniqueIds: Set<string> = new Set(nodeIds);
    const existingIds: Set<string> = new Set(
      nodes.filter(row => row.nodeKind !== 'evaluation').map((row: NodeRow): string => row.id),
    );
    if (nodeIds.length === 0 || uniqueIds.size !== nodeIds.length) {
      throw new BadRequestException('节点顺序列表不能为空且不能包含重复节点');
    }
    if (
      uniqueIds.size !== existingIds.size ||
      nodeIds.some((id: string): boolean => !existingIds.has(id))
    ) {
      throw new BadRequestException('节点顺序列表必须恰好包含该流程的全部节点');
    }

    await this.db.transaction(async (tx): Promise<void> => {
      for (let index = 0; index < nodeIds.length; index += 1) {
        await tx
          .update(approvalNodes)
          .set({ nodeOrder: index + 1, updatedAt: new Date() })
          .where(eq(approvalNodes.id, nodeIds[index]));
      }
    });
    return this.loadFlowDetail(flowId);
  }

  async updateNode(
    nodeId: string,
    dto: UpdateApprovalNodeDto,
  ): Promise<ApprovalNodeDetail> {
    const current: NodeRow = await this.loadNodeRow(nodeId);
    const currentIsEvaluation: boolean = current.nodeKind === 'evaluation';
    if (dto.approverType !== undefined) {
      if (currentIsEvaluation) {
        throw new BadRequestException('评估设置不可改为业务审批节点');
      }
      if (!isApproverType(dto.approverType)) {
        throw new BadRequestException('审批人类型不合法');
      }
    }

    const patch: Partial<typeof approvalNodes.$inferInsert> = {};
    if (dto.name !== undefined) patch.name = dto.name.trim();
    if (dto.approverType !== undefined && !currentIsEvaluation) {
      patch.approverType = dto.approverType;
    }
    if (dto.approverUserId !== undefined && !currentIsEvaluation) {
      patch.approverUser = dto.approverUserId;
    }
    if (dto.enabled !== undefined) patch.enabled = dto.enabled;
    if (currentIsEvaluation) {
      if (dto.signMode !== undefined) {
        patch.signMode = dto.signMode === 'all' ? 'all' : 'any';
      }
      if (dto.evaluatorIds !== undefined) {
        patch.evaluatorUsers = Array.from(new Set(dto.evaluatorIds));
      }
    }
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    const nextApproverType: string =
      dto.approverType !== undefined && !currentIsEvaluation
        ? dto.approverType
        : current.approverType;
    const nextApproverUserId: string | null =
      dto.approverUserId !== undefined && !currentIsEvaluation
        ? dto.approverUserId
        : current.approverUserId;
    if (
      nextApproverType === 'specified' &&
      nextApproverUserId === null
    ) {
      throw new BadRequestException('「指定审批人」类型的节点必须选择审批人');
    }

    if (currentIsEvaluation && dto.enabled === false) throw new BadRequestException('IT 评估为独立必经环节');
    const updated: NodeRow[] = await this.db
      .update(approvalNodes)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(approvalNodes.id, nodeId))
      .returning(NODE_COLUMNS);
    if (updated.length === 0) throw new NotFoundException('审批节点不存在');
    return toNodeDetail(updated[0]);
  }

  async removeNode(nodeId: string): Promise<{ id: string }> {
    const current: NodeRow = await this.loadNodeRow(nodeId);
    if (current.nodeKind === 'evaluation') {
      throw new BadRequestException(
        '评估节点不可删除，评估是审批通过后的固定环节（如需调整请修改评估人或签批模式）',
      );
    }
    const removed: { id: string }[] = await this.db
      .delete(approvalNodes)
      .where(eq(approvalNodes.id, nodeId))
      .returning({ id: approvalNodes.id });
    if (removed.length === 0) throw new NotFoundException('审批节点不存在');
    return { id: removed[0].id };
  }

  private async loadFlowDetail(id: string): Promise<ApprovalFlowDetail> {
    const [flow] = await this.loadFlowRow(id);
    const nodes: NodeRow[] = await this.db
      .select(NODE_COLUMNS)
      .from(approvalNodes)
      .where(eq(approvalNodes.flowId, id))
      .orderBy(asc(approvalNodes.nodeOrder));
    return {
      id: flow.id,
      categoryId: flow.categoryId,
      categoryName: flow.categoryName,
      priority: toPriority(flow.priority),
      enabled: flow.enabled,
      nodes: nodes.filter(n => n.nodeKind !== 'evaluation').map(toNodeDetail),
      evaluation: nodes.map(toNodeDetail).find(n => n.nodeKind === 'evaluation') ?? null,
    };
  }

  private async loadFlowRow(id: string): Promise<[FlowRow, ...FlowRow[]]> {
    const rows: FlowRow[] = await this.db
      .select(FLOW_COLUMNS)
      .from(approvalFlows)
      .leftJoin(demandCategories, eq(approvalFlows.categoryId, demandCategories.id))
      .where(eq(approvalFlows.id, id))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('审批流程不存在');
    return [rows[0]];
  }

  private async loadNodeRow(id: string): Promise<NodeRow> {
    const rows: NodeRow[] = await this.db
      .select(NODE_COLUMNS)
      .from(approvalNodes)
      .where(eq(approvalNodes.id, id))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('审批节点不存在');
    return rows[0];
  }

  private async loadCategoryName(categoryId: string | null): Promise<string | null> {
    if (categoryId === null) return null;
    const rows: { name: string }[] = await this.db
      .select({ name: demandCategories.name })
      .from(demandCategories)
      .where(eq(demandCategories.id, categoryId))
      .limit(1);
    if (rows.length === 0) throw new BadRequestException('所选需求分类不存在');
    return rows[0].name;
  }

  private buildFlowName(
    categoryName: string | null,
    priority: DemandPriority | null,
  ): string {
    const scope: string = categoryName ?? '全部分类';
    const level: string = priority
      ? `${DEMAND_PRIORITY_LABELS[priority]}优先级`
      : '全部等级';
    return `${scope} · ${level}`.slice(0, 100);
  }
}
