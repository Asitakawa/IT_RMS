import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { demandCategories, departments, deptLeaders, executionAssigneeRules, queueConfig } from '@server/database/schema';
import { extractPostgresErrorCode } from '@server/common/utils/postgres-error';
import {
  countQueued,
  countQueueOccupied,
  loadQueueConfig,
  releaseQueuedDemands,
} from '@server/common/queue-release';
import { NotifyService } from '@server/modules/notify/notify.service';
import {
  resolveDeptLeader,
  type DepartmentRow as ResolverDepartmentRow,
  type DeptLeaderRow as ResolverDeptLeaderRow,
} from '@server/common/dept-leader-resolver';
import type {
  DemandCategory,
  DeptLeaderConfig,
  ExecutionAssigneeRule,
  QueueConfigResult,
  ResolveApproverResult,
} from '@shared/api.interface';
import type {
  SaveCategoryDto,
  SaveDeptLeaderDto,
  SaveExecutionAssigneeDto,
  UpdateCategoryDto,
  UpdateDeptLeaderDto,
  UpdateExecutionAssigneeDto,
  UpdateQueueConfigDto,
} from './admin-config.dto';

interface CategoryRow {
  id: string;
  name: string;
  sortOrder: number;
  enabled: boolean;
  parentId: string | null;
}

interface DeptLeaderRow {
  id: string;
  departmentId: string;
  department: string;
  leaderUser: string;
  enabled: boolean;
}

function toCategory(row: CategoryRow): DemandCategory {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    enabled: row.enabled,
    parentId: row.parentId,
  };
}

function toDeptLeader(row: DeptLeaderRow): DeptLeaderConfig {
  return {
    id: row.id,
    department: row.department,
    leaderId: row.leaderUser,
    enabled: row.enabled,
  };
}

interface ExecutionAssigneeRuleRow {
  id: string;
  categoryId: string | null;
  assignee: string;
  enabled: boolean;
}

function toExecutionAssigneeRule(
  row: ExecutionAssigneeRuleRow,
  categoryName: string | null,
): ExecutionAssigneeRule {
  return {
    id: row.id,
    categoryId: row.categoryId,
    categoryName,
    assigneeId: row.assignee,
    enabled: row.enabled,
  };
}

const CATEGORY_COLUMNS = {
  id: demandCategories.id,
  name: demandCategories.name,
  sortOrder: demandCategories.sortOrder,
  enabled: demandCategories.enabled,
  parentId: demandCategories.parentId,
};

const DEPT_LEADER_COLUMNS = {
  id: deptLeaders.id,
  departmentId: deptLeaders.departmentId,
  department: deptLeaders.department,
  leaderUser: deptLeaders.leaderUser,
  enabled: deptLeaders.enabled,
};

const EXECUTION_ASSIGNEE_COLUMNS = {
  id: executionAssigneeRules.id,
  categoryId: executionAssigneeRules.categoryId,
  assignee: executionAssigneeRules.assignee,
  enabled: executionAssigneeRules.enabled,
};

@Injectable()
export class AdminConfigService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly notifyService: NotifyService,
  ) {}

  async getQueueConfig(): Promise<QueueConfigResult> {
    const [config, processingCount, queuedCount] = await Promise.all([
      loadQueueConfig(this.db),
      countQueueOccupied(this.db),
      countQueued(this.db),
    ]);
    return {
      enabled: config.enabled,
      threshold: config.threshold,
      processingCount,
      queuedCount,
    };
  }

  async updateQueueConfig(
    dto: UpdateQueueConfigDto,
    origin: string,
  ): Promise<QueueConfigResult> {
    const [existing] = await this.db
      .select({ id: queueConfig.id })
      .from(queueConfig)
      .limit(1);
    let saved: { enabled: boolean; threshold: number } | undefined;
    if (existing) {
      const updated = await this.db
        .update(queueConfig)
        .set({
          enabled: dto.enabled,
          threshold: dto.threshold,
          updatedAt: new Date(),
        })
        .where(eq(queueConfig.id, existing.id))
        .returning({
          enabled: queueConfig.enabled,
          threshold: queueConfig.threshold,
        });
      saved = updated[0];
    } else {
      const inserted = await this.db
        .insert(queueConfig)
        .values({
          singleton: true,
          enabled: dto.enabled,
          threshold: dto.threshold,
        })
        .returning({
          enabled: queueConfig.enabled,
          threshold: queueConfig.threshold,
        });
      saved = inserted[0];
    }
    if (!saved) throw new ConflictException('排队配置保存失败');

    // 阈值调大或启用机制后出现空缺时自然放行（失败不阻塞保存结果）
    try {
      await releaseQueuedDemands(this.db, this.notifyService, origin);
    } catch {
      // 后续触发点或定时兆底会重试
    }
    const [processingCount, queuedCount] = await Promise.all([
      countQueueOccupied(this.db),
      countQueued(this.db),
    ]);
    return {
      enabled: saved.enabled,
      threshold: saved.threshold,
      processingCount,
      queuedCount,
    };
  }

  async listCategories(): Promise<DemandCategory[]> {
    const rows: CategoryRow[] = await this.db
      .select(CATEGORY_COLUMNS)
      .from(demandCategories)
      .orderBy(asc(demandCategories.sortOrder), asc(demandCategories.createdAt));
    return rows.map((row: CategoryRow) => toCategory(row));
  }

  async createCategory(dto: SaveCategoryDto): Promise<DemandCategory> {
    await this.assertParentUsable(dto.parentId ?? null);
    const inserted: CategoryRow[] = await this.db
      .insert(demandCategories)
      .values({
        name: dto.name,
        sortOrder: dto.sortOrder,
        enabled: dto.enabled,
        parentId: dto.parentId ?? null,
      })
      .returning(CATEGORY_COLUMNS);
    if (inserted.length === 0) throw new ConflictException('分类创建失败');
    return toCategory(inserted[0]);
  }

  async updateCategory(id: string, dto: UpdateCategoryDto): Promise<DemandCategory> {
    const patch: Partial<typeof demandCategories.$inferInsert> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.sortOrder !== undefined) patch.sortOrder = dto.sortOrder;
    if (dto.enabled !== undefined) patch.enabled = dto.enabled;
    if (dto.parentId !== undefined) patch.parentId = dto.parentId;
    if (Object.keys(patch).length === 0) throw new BadRequestException('未提供可更新字段');

    if (dto.parentId !== undefined) {
      if (dto.parentId === id) {
        throw new BadRequestException('上级分类不能是分类本身');
      }
      if (dto.parentId !== null) {
        const hasChildren = await this.hasChildren(id);
        if (hasChildren) {
          throw new BadRequestException('该分类下已有小类，不能再挂到其他大类下');
        }
        await this.assertParentUsable(dto.parentId);
      }
    }

    const updated: CategoryRow[] = await this.db
      .update(demandCategories)
      .set(patch)
      .where(eq(demandCategories.id, id))
      .returning(CATEGORY_COLUMNS);
    if (updated.length === 0) throw new NotFoundException('分类不存在');
    return toCategory(updated[0]);
  }

  async removeCategory(id: string): Promise<{ id: string }> {
    const hasChildren = await this.hasChildren(id);
    if (hasChildren) {
      throw new BadRequestException('该分类下存在小类，请先删除其下小类');
    }
    try {
      const removed: { id: string }[] = await this.db
        .delete(demandCategories)
        .where(eq(demandCategories.id, id))
        .returning({ id: demandCategories.id });
      if (removed.length === 0) throw new NotFoundException('分类不存在');
      return { id: removed[0].id };
    } catch (error) {
      // approval_nodes 的 category_id 外键为 NO ACTION，被审批流配置引用时删除会失败
      if (extractPostgresErrorCode(error) === '23503') {
        throw new BadRequestException('该分类已被审批流或执行人划分规则引用，请先移除相关引用后重试');
      }
      throw error;
    }
  }

  async listDeptLeaders(): Promise<DeptLeaderConfig[]> {
    const rows: DeptLeaderRow[] = await this.db
      .select(DEPT_LEADER_COLUMNS)
      .from(deptLeaders)
      .orderBy(asc(deptLeaders.department));
    return rows.map((row: DeptLeaderRow) => toDeptLeader(row));
  }

  async createDeptLeader(dto: SaveDeptLeaderDto): Promise<DeptLeaderConfig> {
    const departmentId: string = await this.resolveDepartmentIdByName(dto.department);
    try {
      const inserted: DeptLeaderRow[] = await this.db
        .insert(deptLeaders)
        .values({
          departmentId,
          department: dto.department,
          leaderUser: dto.leaderId,
          enabled: dto.enabled,
        })
        .returning(DEPT_LEADER_COLUMNS);
      if (inserted.length === 0) throw new ConflictException('部门负责人配置创建失败');
      return toDeptLeader(inserted[0]);
    } catch (error) {
      if (extractPostgresErrorCode(error) === '23505') {
        throw new ConflictException('该部门已配置负责人');
      }
      throw error;
    }
  }

  async updateDeptLeader(id: string, dto: UpdateDeptLeaderDto): Promise<DeptLeaderConfig> {
    const [current] = await this.db
      .select({ department: deptLeaders.department })
      .from(deptLeaders)
      .where(eq(deptLeaders.id, id))
      .limit(1);
    if (!current) throw new NotFoundException('部门负责人配置不存在');

    const patch: Partial<typeof deptLeaders.$inferInsert> = {};
    if (dto.department !== undefined) patch.department = dto.department;
    if (dto.department !== undefined && dto.department !== current.department) {
      patch.departmentId = await this.resolveDepartmentIdByName(dto.department);
    }
    if (dto.leaderId !== undefined) patch.leaderUser = dto.leaderId;
    if (dto.enabled !== undefined) patch.enabled = dto.enabled;
    if (Object.keys(patch).length === 0) throw new BadRequestException('未提供可更新字段');

    try {
      const updated: DeptLeaderRow[] = await this.db
        .update(deptLeaders)
        .set(patch)
        .where(eq(deptLeaders.id, id))
        .returning(DEPT_LEADER_COLUMNS);
      if (updated.length === 0) throw new NotFoundException('部门负责人配置不存在');
      return toDeptLeader(updated[0]);
    } catch (error) {
      if (extractPostgresErrorCode(error) === '23505') {
        throw new ConflictException('该部门已配置负责人');
      }
      throw error;
    }
  }

  async removeDeptLeader(id: string): Promise<{ id: string }> {
    const removed: { id: string }[] = await this.db
      .delete(deptLeaders)
      .where(eq(deptLeaders.id, id))
      .returning({ id: deptLeaders.id });
    if (removed.length === 0) throw new NotFoundException('部门负责人配置不存在');
    return { id: removed[0].id };
  }

  async listExecutionAssigneeRules(): Promise<ExecutionAssigneeRule[]> {
    const [rows, categories] = await Promise.all([
      this.db
        .select(EXECUTION_ASSIGNEE_COLUMNS)
        .from(executionAssigneeRules)
        .orderBy(asc(executionAssigneeRules.categoryId), asc(executionAssigneeRules.createdAt)),
      this.listCategories(),
    ]);
    const byId = new Map<string, DemandCategory>(
      categories.map((c: DemandCategory) => [c.id, c]),
    );
    return rows.map((row: ExecutionAssigneeRuleRow): ExecutionAssigneeRule => {
      let categoryName: string | null = null;
      if (row.categoryId) {
        const category = byId.get(row.categoryId);
        if (category) {
          const parent = category.parentId ? byId.get(category.parentId) : undefined;
          categoryName = parent ? `${parent.name} / ${category.name}` : category.name;
        }
      }
      return toExecutionAssigneeRule(row, categoryName);
    });
  }

  async createExecutionAssigneeRule(
    dto: SaveExecutionAssigneeDto,
    userId: string,
  ): Promise<ExecutionAssigneeRule> {
    await this.assertCategoryExists(dto.categoryId ?? null);
    try {
      const inserted: ExecutionAssigneeRuleRow[] = await this.db
        .insert(executionAssigneeRules)
        .values({
          categoryId: dto.categoryId ?? null,
          assignee: dto.assigneeId,
          enabled: dto.enabled,
          updatedBy: userId,
        })
        .returning(EXECUTION_ASSIGNEE_COLUMNS);
      if (inserted.length === 0) throw new ConflictException('执行人划分规则创建失败');
      return toExecutionAssigneeRule(
        inserted[0],
        await this.loadCategoryName(inserted[0].categoryId),
      );
    } catch (error) {
      if (extractPostgresErrorCode(error) === '23505') {
        throw new ConflictException('该分类已存在执行人划分规则');
      }
      throw error;
    }
  }

  async updateExecutionAssigneeRule(
    id: string,
    dto: UpdateExecutionAssigneeDto,
    userId: string,
  ): Promise<ExecutionAssigneeRule> {
    const patch: Partial<typeof executionAssigneeRules.$inferInsert> = {};
    if (dto.assigneeId !== undefined) patch.assignee = dto.assigneeId;
    if (dto.enabled !== undefined) patch.enabled = dto.enabled;
    if (Object.keys(patch).length === 0) throw new BadRequestException('未提供可更新字段');
    patch.updatedAt = new Date();
    patch.updatedBy = userId;
    const updated: ExecutionAssigneeRuleRow[] = await this.db
      .update(executionAssigneeRules)
      .set(patch)
      .where(eq(executionAssigneeRules.id, id))
      .returning(EXECUTION_ASSIGNEE_COLUMNS);
    if (updated.length === 0) throw new NotFoundException('执行人划分规则不存在');
    return toExecutionAssigneeRule(
      updated[0],
      await this.loadCategoryName(updated[0].categoryId),
    );
  }

  async removeExecutionAssigneeRule(id: string): Promise<{ id: string }> {
    const removed: { id: string }[] = await this.db
      .delete(executionAssigneeRules)
      .where(eq(executionAssigneeRules.id, id))
      .returning({ id: executionAssigneeRules.id });
    if (removed.length === 0) throw new NotFoundException('执行人划分规则不存在');
    return { id: removed[0].id };
  }

  /** 解析分类默认执行人：小类精确 > 大类 > 全部分类通配；无命中返回 null */
  async resolveDefaultAssignee(categoryId: string | null): Promise<string | null> {
    if (categoryId === null) {
      const [wildcard] = await this.db
        .select({ assignee: executionAssigneeRules.assignee })
        .from(executionAssigneeRules)
        .where(
          and(
            isNull(executionAssigneeRules.categoryId),
            eq(executionAssigneeRules.enabled, true),
          ),
        )
        .limit(1);
      return wildcard?.assignee ?? null;
    }
    const [category] = await this.db
      .select({ parentId: demandCategories.parentId })
      .from(demandCategories)
      .where(eq(demandCategories.id, categoryId))
      .limit(1);
    if (!category) return this.resolveDefaultAssignee(null);
    const candidateIds: string[] = category.parentId
      ? [categoryId, category.parentId]
      : [categoryId];
    const rows: { categoryId: string | null; assignee: string }[] = await this.db
      .select({
        categoryId: executionAssigneeRules.categoryId,
        assignee: executionAssigneeRules.assignee,
      })
      .from(executionAssigneeRules)
      .where(
        and(
          eq(executionAssigneeRules.enabled, true),
          or(
            inArray(executionAssigneeRules.categoryId, candidateIds),
            isNull(executionAssigneeRules.categoryId),
          ),
        ),
      );
    const direct = rows.find(
      (r: { categoryId: string | null; assignee: string }) => r.categoryId === categoryId,
    );
    if (direct) return direct.assignee;
    const parentMatch = category.parentId
      ? rows.find(
          (r: { categoryId: string | null; assignee: string }) =>
            r.categoryId === category.parentId,
        )
      : undefined;
    if (parentMatch) return parentMatch.assignee;
    const wildcard = rows.find(
      (r: { categoryId: string | null; assignee: string }) => r.categoryId === null,
    );
    return wildcard?.assignee ?? null;
  }

  private async loadCategoryName(categoryId: string | null): Promise<string | null> {
    if (!categoryId) return null;
    const [category] = await this.db
      .select({ name: demandCategories.name, parentId: demandCategories.parentId })
      .from(demandCategories)
      .where(eq(demandCategories.id, categoryId))
      .limit(1);
    if (!category) return null;
    if (!category.parentId) return category.name;
    const [parent] = await this.db
      .select({ name: demandCategories.name })
      .from(demandCategories)
      .where(eq(demandCategories.id, category.parentId))
      .limit(1);
    return parent ? `${parent.name} / ${category.name}` : category.name;
  }

  private async assertCategoryExists(categoryId: string | null): Promise<void> {
    if (categoryId === null) return;
    const rows: { id: string }[] = await this.db
      .select({ id: demandCategories.id })
      .from(demandCategories)
      .where(eq(demandCategories.id, categoryId))
      .limit(1);
    if (rows.length === 0) throw new BadRequestException('所选分类不存在');
  }

  private async hasChildren(id: string): Promise<boolean> {
    const children: { id: string }[] = await this.db
      .select({ id: demandCategories.id })
      .from(demandCategories)
      .where(eq(demandCategories.parentId, id))
      .limit(1);
    return children.length > 0;
  }

  /** 校验上级分类存在且为大类（保证最多两级） */
  private async assertParentUsable(parentId: string | null): Promise<void> {
    if (parentId === null) return;
    const parents: { parentId: string | null }[] = await this.db
      .select({ parentId: demandCategories.parentId })
      .from(demandCategories)
      .where(eq(demandCategories.id, parentId))
      .limit(1);
    if (parents.length === 0) {
      throw new BadRequestException('所选上级分类不存在');
    }
    if (parents[0].parentId !== null) {
      throw new BadRequestException('上级分类必须是大类，不支持三级分类');
    }
  }

  /** 解析部门负责人：小部门未配置时升级到所属大部门的负责人（共享 resolver，按部门 id 匹配） */
  async resolveLeader(department: string): Promise<ResolveApproverResult> {
    if (!department.trim()) return { leaderId: null };
    const departmentRows: ResolverDepartmentRow[] = await this.db
      .select({
        id: departments.id,
        name: departments.name,
        parentId: departments.parentId,
      })
      .from(departments);
    const matched: ResolverDepartmentRow | undefined = departmentRows.find(
      (row: ResolverDepartmentRow): boolean => row.name === department,
    );
    if (!matched) return { leaderId: null };
    const leaderRows: ResolverDeptLeaderRow[] = await this.db
      .select({
        departmentId: deptLeaders.departmentId,
        leaderUserId: deptLeaders.leaderUser,
        enabled: deptLeaders.enabled,
      })
      .from(deptLeaders);
    const leaderId: string | null = resolveDeptLeader(
      matched.id,
      departmentRows,
      leaderRows,
    );
    return { leaderId };
  }

  /** 部门负责人映射必须对应部门树中的部门（按名字解析出部门 id） */
  private async resolveDepartmentIdByName(name: string): Promise<string> {
    const rows: { id: string }[] = await this.db
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.name, name))
      .limit(1);
    if (rows.length === 0) {
      throw new BadRequestException('所选部门不在部门树中，请从部门下拉中重新选择');
    }
    return rows[0].id;
  }
}
