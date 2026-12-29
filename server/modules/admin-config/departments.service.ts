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
import { asc, count, eq } from 'drizzle-orm';
import { demands, departments, deptLeaders } from '@server/database/schema';
import { extractPostgresErrorCode } from '@server/common/utils/postgres-error';
import type {
  DepartmentNode,
  DepartmentTreeNode,
} from '@shared/api.interface';
import type { SaveDepartmentDto, UpdateDepartmentDto } from './admin-config.dto';

interface DepartmentRow {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  enabled: boolean;
}

/** 部门行 + 负责人映射现值（left join dept_leaders，无配置时为 null） */
interface DepartmentRowWithLeader extends DepartmentRow {
  leaderUserId: string | null;
  leaderEnabled: boolean | null;
}

const DEPARTMENT_COLUMNS = {
  id: departments.id,
  name: departments.name,
  parentId: departments.parentId,
  sortOrder: departments.sortOrder,
  enabled: departments.enabled,
};

const DEPARTMENT_LEADER_COLUMNS = {
  ...DEPARTMENT_COLUMNS,
  leaderUserId: deptLeaders.leaderUser,
  leaderEnabled: deptLeaders.enabled,
};

/** 同级排序：sortOrder 升序，相同则按名称 */
function compareDepartment(a: DepartmentRow, b: DepartmentRow): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.name.localeCompare(b.name, 'zh-CN');
}

function toDepartmentNode(row: DepartmentRowWithLeader): DepartmentNode {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parentId,
    sortOrder: row.sortOrder,
    enabled: row.enabled,
    leaderUserId: row.leaderUserId,
    leaderEnabled: row.leaderEnabled,
  };
}

/** 部门树（两级）：大类 + 其下小类，均按 sortOrder 排序 */
@Injectable()
export class DepartmentsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  async listDepartments(): Promise<DepartmentTreeNode[]> {
    const rows: DepartmentRowWithLeader[] = await this.db
      .select(DEPARTMENT_LEADER_COLUMNS)
      .from(departments)
      .leftJoin(deptLeaders, eq(deptLeaders.departmentId, departments.id))
      .orderBy(asc(departments.sortOrder), asc(departments.name));

    const roots: DepartmentRowWithLeader[] = rows
      .filter((row: DepartmentRowWithLeader) => row.parentId === null)
      .sort(compareDepartment);
    const childGroups = new Map<string, DepartmentRowWithLeader[]>();
    for (const row of rows) {
      if (row.parentId === null) continue;
      const group: DepartmentRowWithLeader[] =
        childGroups.get(row.parentId) ?? [];
      group.push(row);
      childGroups.set(row.parentId, group);
    }

    return roots.map((root: DepartmentRowWithLeader): DepartmentTreeNode => ({
      ...toDepartmentNode(root),
      children: (childGroups.get(root.id) ?? [])
        .sort(compareDepartment)
        .map((child: DepartmentRowWithLeader) => toDepartmentNode(child)),
    }));
  }

  async createDepartment(dto: SaveDepartmentDto): Promise<DepartmentNode> {
    const parentId: string | null = dto.parentId ?? null;
    const parentName: string | null = await this.assertParentUsable(parentId);
    const leaderUserId: string | null = dto.leaderUserId ?? null;
    const leaderEnabled: boolean = dto.leaderEnabled ?? true;

    try {
      const created = await this.db.transaction(async (tx) => {
        const inserted: DepartmentRow[] = await tx
          .insert(departments)
          .values({
            name: dto.name.trim(),
            parentId,
            sortOrder: dto.sortOrder ?? 0,
            enabled: dto.enabled ?? true,
          })
          .returning(DEPARTMENT_COLUMNS);
        if (inserted.length === 0) throw new ConflictException('部门创建失败');

        // 新建时同步写入负责人映射（部门 id 键，新部门无同 id 记录，不会唯一冲突）
        if (leaderUserId !== null) {
          await tx.insert(deptLeaders).values({
            departmentId: inserted[0].id,
            department: inserted[0].name,
            leaderUser: leaderUserId,
            enabled: leaderEnabled,
          });
        }
        return inserted[0];
      });
      return toDepartmentNode({
        ...created,
        leaderUserId: leaderUserId !== null ? leaderUserId : null,
        leaderEnabled: leaderUserId !== null ? leaderEnabled : null,
      });
    } catch (error) {
      if (extractPostgresErrorCode(error) === '23505') {
        throw new ConflictException(
          parentName
            ? `「${parentName}」下已存在同名小类`
            : '已存在同名大类',
        );
      }
      throw error;
    }
  }

  async updateDepartment(
    id: string,
    dto: UpdateDepartmentDto,
  ): Promise<DepartmentNode> {
    const [current] = await this.db
      .select(DEPARTMENT_LEADER_COLUMNS)
      .from(departments)
      .leftJoin(deptLeaders, eq(deptLeaders.departmentId, departments.id))
      .where(eq(departments.id, id))
      .limit(1);
    if (!current) throw new NotFoundException('部门不存在');

    const patch: Partial<typeof departments.$inferInsert> = {};
    if (dto.name !== undefined) patch.name = dto.name.trim();
    if (dto.sortOrder !== undefined) patch.sortOrder = dto.sortOrder;
    if (dto.enabled !== undefined) patch.enabled = dto.enabled;
    if (dto.parentId !== undefined) patch.parentId = dto.parentId;

    const leaderDirective: string | null | undefined = dto.leaderUserId;
    const leaderEnabled: boolean | undefined = dto.leaderEnabled;
    if (
      Object.keys(patch).length === 0 &&
      leaderDirective === undefined &&
      leaderEnabled === undefined
    ) {
      throw new BadRequestException('未提供可更新字段');
    }

    if (dto.parentId !== undefined && dto.parentId !== current.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException('上级部门不能是部门本身');
      }
      if (dto.parentId !== null) {
        const hasChildren: boolean = await this.hasChildren(id);
        if (hasChildren) {
          throw new BadRequestException(
            '该大类下已有小类，不能再挂到其他大类下（仅支持两级）',
          );
        }
        await this.assertParentUsable(dto.parentId);
      }
    }

    const newName: string | undefined = patch.name;
    try {
      await this.db.transaction(async (tx) => {
        // 仅改负责人时 patch 为空，跳过部门列更新
        if (Object.keys(patch).length > 0) {
          const rows: DepartmentRow[] = await tx
            .update(departments)
            .set(patch)
            .where(eq(departments.id, id))
            .returning(DEPARTMENT_COLUMNS);
          if (rows.length === 0) throw new NotFoundException('部门不存在');
        }

        const finalName: string = newName !== undefined ? newName : current.name;

        // 改名后同步跟随的负责人映射冗余展示名（映射按部门 id 键）
        if (newName !== undefined && newName !== current.name) {
          await tx
            .update(deptLeaders)
            .set({ department: newName, updatedAt: new Date() })
            .where(eq(deptLeaders.departmentId, id));
        }

        // 负责人三态：null = 清空（删记录）；值 = 设置/换人（upsert 置生效）；
        // undefined = 不动人，仅切 leaderEnabled 开关
        if (leaderDirective === null) {
          await tx.delete(deptLeaders).where(eq(deptLeaders.departmentId, id));
        } else if (typeof leaderDirective === 'string') {
          const nextEnabled: boolean = leaderEnabled ?? true;
          const upserted: { id: string }[] = await tx
            .update(deptLeaders)
            .set({
              department: finalName,
              leaderUser: leaderDirective,
              enabled: nextEnabled,
              updatedAt: new Date(),
            })
            .where(eq(deptLeaders.departmentId, id))
            .returning({ id: deptLeaders.id });
          if (upserted.length === 0) {
            await tx.insert(deptLeaders).values({
              departmentId: id,
              department: finalName,
              leaderUser: leaderDirective,
              enabled: nextEnabled,
            });
          }
        } else if (typeof leaderEnabled === 'boolean') {
          await tx
            .update(deptLeaders)
            .set({ enabled: leaderEnabled, updatedAt: new Date() })
            .where(eq(deptLeaders.departmentId, id));
        }
      });

      // 事务后回读终值返回（含负责人现值）
      const [updated] = await this.db
        .select(DEPARTMENT_LEADER_COLUMNS)
        .from(departments)
        .leftJoin(deptLeaders, eq(deptLeaders.departmentId, departments.id))
        .where(eq(departments.id, id))
        .limit(1);
      if (!updated) throw new NotFoundException('部门不存在');
      return toDepartmentNode(updated);
    } catch (error) {
      if (extractPostgresErrorCode(error) === '23505') {
        throw new ConflictException('同一上级下已存在同名部门');
      }
      throw error;
    }
  }

  async removeDepartment(id: string): Promise<{ id: string }> {
    const [current] = await this.db
      .select(DEPARTMENT_COLUMNS)
      .from(departments)
      .where(eq(departments.id, id))
      .limit(1);
    if (!current) throw new NotFoundException('部门不存在');

    const hasChildren: boolean = await this.hasChildren(id);
    if (hasChildren) {
      throw new BadRequestException('该大类下存在小类，请先删除其下小类');
    }

    // 防呆：仍有需求挂在该部门时不可删除（避免历史需求部门关联悬空）
    const [demandRow] = await this.db
      .select({ total: count() })
      .from(demands)
      .where(eq(demands.departmentId, id));
    const demandCount: number = demandRow?.total ?? 0;
    if (demandCount > 0) {
      throw new BadRequestException(
        `该部门下存在 ${demandCount} 条需求，不可删除`,
      );
    }

    // 部门与负责人配置同事务级联删除（部门不存在后负责人配置无意义）
    return this.db.transaction(async (tx) => {
      await tx.delete(deptLeaders).where(eq(deptLeaders.departmentId, id));
      const removed: { id: string }[] = await tx
        .delete(departments)
        .where(eq(departments.id, id))
        .returning({ id: departments.id });
      if (removed.length === 0) throw new NotFoundException('部门不存在');
      return { id: removed[0].id };
    });
  }

  private async hasChildren(id: string): Promise<boolean> {
    const children: { id: string }[] = await this.db
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.parentId, id))
      .limit(1);
    return children.length > 0;
  }

  /** 校验上级部门存在且为大类（保证最多两级），返回上级名称 */
  private async assertParentUsable(parentId: string | null): Promise<string | null> {
    if (parentId === null) return null;
    const parents: DepartmentRow[] = await this.db
      .select(DEPARTMENT_COLUMNS)
      .from(departments)
      .where(eq(departments.id, parentId))
      .limit(1);
    if (parents.length === 0) {
      throw new BadRequestException('所选上级部门不存在');
    }
    if (parents[0].parentId !== null) {
      throw new BadRequestException('上级部门必须是大类，不支持三级部门');
    }
    return parents[0].name;
  }
}
