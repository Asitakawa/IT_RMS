import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  AuthNPaasService,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  departments,
  deptLeaders,
} from '@server/database/schema';
import { extractPostgresErrorCode } from '@server/common/utils/postgres-error';
import { FeishuService } from '../feishu/feishu.service';
import type {
  FeishuSyncApplyResult,
  FeishuSyncDepartmentPreview,
  FeishuSyncLeaderPreview,
  FeishuSyncPreviewResult,
} from '@shared/api.interface';

/** 飞书通讯录部门（拉取后的平铺条目；leader 为飞书 user_id 口径） */
interface FeishuDeptItem {
  openDepartmentId: string;
  name: string;
  parentOpenId: string;
  order: number;
  leaderUserId: string | null;
  memberCount: number | null;
}

/** 两级映射后的部门行（1 = 大类，2 = 小类） */
interface MappedDept {
  level: 1 | 2;
  name: string;
  parentName: string | null;
  openDepartmentId: string;
  order: number;
  leaderUserId: string | null;
  memberCount: number | null;
  feishuPath: string;
}

/** 负责人档案（飞书直查姓名 + 妙搭映射结果） */
interface MappedLeaderInfo {
  miaodaUserId: string | null;
  name: string | null;
  email: string | null;
}

/** 系统内现有部门行（对齐用） */
interface DepartmentSyncRow {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  enabled: boolean;
  openDepartmentId: string | null;
}

/** 同步写入指令（apply 用） */
type SyncWriteOp =
  | { kind: 'insert'; values: typeof departments.$inferInsert }
  | { kind: 'update'; rowId: string; openDepartmentId: string };

interface SyncLeaderOp {
  /** 目标部门 id（dept_leaders 唯一键） */
  departmentId: string;
  /** 冗余展示名 */
  departmentName: string;
  miaodaUserId: string;
  updateRowId: string | null;
}

interface SyncPlan {
  companyName: string | null;
  previews: FeishuSyncDepartmentPreview[];
  deepMerged: string[];
  existingOnly: string[];
  inserts: { kind: 'insert'; values: typeof departments.$inferInsert }[];
  updates: { kind: 'update'; rowId: string; openDepartmentId: string }[];
  leaderOps: SyncLeaderOp[];
  leaderSkipped: string[];
  skipped: string[];
}

/** 向上追溯的最多步数（防御断链 / 循环） */
const MAX_TRACE_DEPTH = 20;
/** 同级排序步进 */
const SORT_STEP = 10;
/** 飞书错误码：应用对目标部门无通讯录权限（范围非全员） */
const NO_DEPT_AUTHORITY = 40004;
/** 批量 ID 转换与飞书用户直查的分批大小 */
const LEADER_BATCH_SIZE = 10;

function compareFeishuDept(a: FeishuDeptItem, b: FeishuDeptItem): number {
  if (a.order !== b.order) return a.order - b.order;
  return a.name.localeCompare(b.name, 'zh-CN');
}

/**
 * 飞书组织架构同步：一级部门映射大类、二级映射小类、三级及更深并入直属二级；
 * 负责人经飞书 open_id → 妙搭 userId 转换后写入 dept_leaders（无映射跳过，常见于外部联系人）。
 * 流程为先 preview 报告确认、再 apply 写入；同名部门仅回填 open_department_id，不改层级与名称。
 */
@Injectable()
export class DepartmentsSyncService {
  private readonly logger = new Logger(DepartmentsSyncService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly feishuService: FeishuService,
    private readonly authnService: AuthNPaasService,
  ) {}

  async preview(): Promise<FeishuSyncPreviewResult> {
    const plan: SyncPlan = await this.buildSyncPlan();
    const create: number = plan.inserts.length;
    const update: number = plan.updates.length;
    const skip: number = plan.skipped.length;
    const leaderSet: number = plan.leaderOps.length;
    const leaderSkip: number = plan.leaderSkipped.length;
    const leaderKeep: number =
      plan.previews.filter(
        (p: FeishuSyncDepartmentPreview): boolean => p.leaderAction === 'keep',
      ).length;
    this.logger.log(
      `飞书部门预览：新建 ${create}，续用 ${update}，跳过 ${skip}；负责人写入 ${leaderSet}，跳过 ${leaderSkip}，不变 ${leaderKeep}`,
    );
    return {
      companyName: plan.companyName ?? '',
      departments: plan.previews,
      deepMerged: plan.deepMerged,
      existingOnly: plan.existingOnly,
      stats: {
        feishuCount: plan.previews.length,
        create,
        update,
        skip,
        leaderSet,
        leaderSkip,
        leaderKeep,
      },
      fetchedAt: new Date().toISOString(),
    };
  }

  async apply(operatorUserId: string): Promise<FeishuSyncApplyResult> {
    const plan: SyncPlan = await this.buildSyncPlan();
    try {
      await this.db.transaction(async (tx) => {
        for (const op of plan.inserts) {
          await tx.insert(departments).values(op.values);
        }
        for (const op of plan.updates) {
          const rows: { id: string }[] = await tx
            .update(departments)
            .set({
              openDepartmentId: op.openDepartmentId,
              updatedAt: new Date(),
              updatedBy: operatorUserId,
            })
            .where(eq(departments.id, op.rowId))
            .returning({ id: departments.id });
          if (rows.length === 0) {
            throw new BadRequestException(
              '部门数据在同步期间发生变化，已中止，请重试',
            );
          }
        }
        for (const op of plan.leaderOps) {
          if (op.updateRowId !== null) {
            const rows: { id: string }[] = await tx
              .update(deptLeaders)
              .set({
                leaderUser: op.miaodaUserId,
                enabled: true,
                updatedAt: new Date(),
                updatedBy: operatorUserId,
              })
              .where(eq(deptLeaders.id, op.updateRowId))
              .returning({ id: deptLeaders.id });
            if (rows.length === 0) {
              throw new BadRequestException(
                '部门负责人映射在同步期间发生变化，已中止，请重试',
              );
            }
          } else {
            await tx.insert(deptLeaders).values({
              id: randomUUID(),
              departmentId: op.departmentId,
              department: op.departmentName,
              leaderUser: op.miaodaUserId,
              enabled: true,
            });
          }
        }
      });
    } catch (error) {
      if (extractPostgresErrorCode(error) === '23505') {
        throw new ConflictException(
          '同步中止：飞书部门与现有部门存在同名或唯一键冲突，请调整后重试',
        );
      }
      throw error;
    }
    const result: FeishuSyncApplyResult = {
      created: plan.inserts.length,
      updated: plan.updates.length,
      leadersWritten: plan.leaderOps.length,
      leadersSkipped: plan.leaderSkipped,
      skipped: plan.skipped,
      appliedAt: new Date().toISOString(),
    };
    this.logger.log(
      `飞书部门同步完成：新建 ${result.created}，续用 ${result.updated}，负责人写入 ${result.leadersWritten}，跳过部门 ${result.skipped.length}`,
    );
    return result;
  }

  /**
   * 拉取飞书部门 → 两级映射 → 负责人档案 → 对比现有表，产出预览与写入指令。
   * preview 与 apply 各自独立调用本方法（apply 不信任前端回传的预览数据）。
   */
  private async buildSyncPlan(): Promise<SyncPlan> {
    const items: FeishuDeptItem[] = await this.fetchFeishuDepartments();
    const mapping = this.buildTwoLevelMapping(items);
    const leaderInfo = await this.resolveLeaderProfiles(mapping.mapped);
    const existing: DepartmentSyncRow[] = await this.db
      .select({
        id: departments.id,
        name: departments.name,
        parentId: departments.parentId,
        sortOrder: departments.sortOrder,
        enabled: departments.enabled,
        openDepartmentId: departments.openDepartmentId,
      })
      .from(departments);
    const leaderRowIdByDept = new Map<string, string>();
    const leaderUserIdByDept = new Map<string, string>();
    const leaderRows: { id: string; departmentId: string; leaderUser: string }[] =
      await this.db
        .select({
          id: deptLeaders.id,
          departmentId: deptLeaders.departmentId,
          leaderUser: deptLeaders.leaderUser,
        })
        .from(deptLeaders);
    for (const row of leaderRows) {
      leaderRowIdByDept.set(row.departmentId, row.id);
      leaderUserIdByDept.set(row.departmentId, row.leaderUser);
    }

    const previews: FeishuSyncDepartmentPreview[] = [];
    const inserts: { kind: 'insert'; values: typeof departments.$inferInsert }[] =
      [];
    const updates: { kind: 'update'; rowId: string; openDepartmentId: string }[] =
      [];
    const leaderOps: SyncLeaderOp[] = [];
    const leaderSkipped: string[] = [];
    const skipped: string[] = [];

    // 现有表索引：name → 行集合（同名可能跨层级多行）
    const rowsByName = new Map<string, DepartmentSyncRow[]>();
    for (const row of existing) {
      rowsByName.set(row.name, [...(rowsByName.get(row.name) ?? []), row]);
    }
    const matchedRowIds = new Set<string>();
    const rowIdByMappedName = new Map<string, string>();

    for (const dept of mapping.mapped) {
      const candidates: DepartmentSyncRow[] = rowsByName.get(dept.name) ?? [];
      const preview: FeishuSyncDepartmentPreview = {
        name: dept.name,
        level: dept.level,
        parentName: dept.parentName,
        openDepartmentId: dept.openDepartmentId,
        memberCount: dept.memberCount,
        feishuPath: dept.feishuPath,
        leader: null,
        action: 'create',
        skipReason: null,
        leaderAction: 'skip',
        leaderSkipReason: null,
        currentLeaderUserId: null,
      };

      // 部门行匹配：按名字续用（不动层级与名称，仅回填 openId）
      let matched: DepartmentSyncRow | null = null;
      if (candidates.length > 1) {
        preview.action = 'skip';
        preview.skipReason = '系统存在多个同名部门，无法确定续用对象，请手动调整';
        skipped.push(dept.name);
      } else if (candidates.length === 1) {
        const row: DepartmentSyncRow = candidates[0];
        const levelMatch: boolean =
          dept.level === 1 ? row.parentId === null : row.parentId !== null;
        const parentMatch: boolean =
          dept.level === 1 ||
          (dept.parentName !== null &&
            rowIdByMappedName.get(dept.parentName) !== undefined &&
            row.parentId === rowIdByMappedName.get(dept.parentName));
        const openIdOk: boolean =
          row.openDepartmentId === null ||
          row.openDepartmentId === dept.openDepartmentId;
        if (levelMatch && parentMatch && openIdOk) {
          matched = row;
        } else {
          preview.action = 'skip';
          preview.skipReason = !levelMatch
            ? '同名部门层级不符（大类/小类身份冲突），请手动调整'
            : !parentMatch
              ? '同名部门挂靠的大类与飞书不一致，请手动调整'
              : '同名部门已绑定其他飞书部门，请手动调整';
          skipped.push(dept.name);
        }
      }

      if (matched !== null) {
        preview.action = 'update';
        matchedRowIds.add(matched.id);
        rowIdByMappedName.set(dept.name, matched.id);
        if (
          matched.openDepartmentId === null ||
          matched.openDepartmentId !== dept.openDepartmentId
        ) {
          updates.push({
            kind: 'update',
            rowId: matched.id,
            openDepartmentId: dept.openDepartmentId,
          });
        }
      } else if (preview.action !== 'skip') {
        const rowId: string = randomUUID();
        rowIdByMappedName.set(dept.name, rowId);
        inserts.push({
          kind: 'insert',
          values: {
            id: rowId,
            name: dept.name,
            parentId:
              dept.level === 1
                ? null
                : (rowIdByMappedName.get(dept.parentName ?? '') ?? null),
            sortOrder: (dept.level === 1
              ? mapping.mapped.filter(
                  (m: MappedDept): boolean => m.level === 1 && m.order <= dept.order,
                ).length
              : mapping.mapped.filter(
                  (m: MappedDept): boolean =>
                    m.level === 2 &&
                    m.parentName === dept.parentName &&
                    m.order <= dept.order,
                ).length) * SORT_STEP,
            enabled: true,
            openDepartmentId: dept.openDepartmentId,
          },
        });
      }

      // 负责人匹配与写入指令（部门 id 键：同名小类靠 id 区分）
      const departmentId: string | null =
        rowIdByMappedName.get(dept.name) ?? null;
      const feishuLeader: MappedLeaderInfo | undefined =
        dept.leaderUserId !== null
          ? leaderInfo.get(dept.leaderUserId)
          : undefined;
      preview.leader =
        dept.leaderUserId !== null && feishuLeader !== undefined
          ? {
              name: feishuLeader.name,
              email: feishuLeader.email,
              miaodaUserId: feishuLeader.miaodaUserId,
            }
          : null;
      if (departmentId === null) {
        preview.leaderAction = 'skip';
        preview.leaderSkipReason = '部门未写入或同名歧义，负责人同步跳过';
        leaderSkipped.push(dept.name);
      } else if (dept.leaderUserId === null) {
        preview.leaderAction = 'skip';
        preview.leaderSkipReason = '飞书部门未设置负责人';
        leaderSkipped.push(dept.name);
      } else if (feishuLeader === undefined || feishuLeader.miaodaUserId === null) {
        preview.leaderAction = 'skip';
        preview.leaderSkipReason =
          '负责人无法转换为本系统用户（可能为外部联系人），保留系统现有配置';
        leaderSkipped.push(dept.name);
      } else {
        const current: string | undefined = leaderUserIdByDept.get(departmentId);
        preview.currentLeaderUserId = current ?? null;
        if (current === feishuLeader.miaodaUserId) {
          preview.leaderAction = 'keep';
        } else {
          preview.leaderAction = 'set';
          leaderOps.push({
            departmentId,
            departmentName: dept.name,
            miaodaUserId: feishuLeader.miaodaUserId,
            updateRowId: leaderRowIdByDept.get(departmentId) ?? null,
          });
        }
      }

      previews.push(preview);
    }

    // 系统有而飞书没有的部门（不删除，仅提示）
    const mappedNames = new Set(mapping.mapped.map((m: MappedDept): string => m.name));
    const existingOnly: string[] = existing
      .filter(
        (row: DepartmentSyncRow): boolean =>
          !mappedNames.has(row.name) && !matchedRowIds.has(row.id),
      )
      .map((row: DepartmentSyncRow): string => row.name);

    return {
      companyName: mapping.companyName,
      previews,
      deepMerged: mapping.deepMerged,
      existingOnly,
      inserts,
      updates,
      leaderOps,
      leaderSkipped,
      skipped,
    };
  }

  /**
   * 拉取飞书部门（逐级）：根的直接子部门为一级，各一级的子部门为二级。
   * 飞书 department.list 不返回 parent_department_id，层级由拉取时的
   * parent 参数确定；通讯录权限范围受限时按 parent 拉取不受影响。
   * leader_user_id 统一 open_id 口径（避开 employee_id scope，转换时带 feishuClientId）。
   */
  private async fetchFeishuDepartments(): Promise<FeishuDeptItem[]> {
    let firstLevel: FeishuDeptItem[];
    try {
      firstLevel = await this.listChildDepartments('0');
    } catch (error) {
      throw this.toSyncError(error);
    }
    if (firstLevel.length === 0) {
      throw new BadRequestException(
        '飞书通讯录未返回任何部门：请检查应用的通讯录权限范围是否已设为「全部成员」，且应用版本已发布',
      );
    }
    const childrenByParent = new Map<string, FeishuDeptItem[]>();
    try {
      await Promise.all(
        firstLevel.map(async (dept: FeishuDeptItem): Promise<void> => {
          childrenByParent.set(
            dept.openDepartmentId,
            await this.listChildDepartments(dept.openDepartmentId),
          );
        }),
      );
    } catch (error) {
      throw this.toSyncError(error);
    }
    const items: FeishuDeptItem[] = [...firstLevel];
    for (const dept of firstLevel) {
      items.push(...(childrenByParent.get(dept.openDepartmentId) ?? []));
    }
    return items;
  }

  /** 按 parent 单层分页拉取子部门（层级由 parentOpenId 参数确定，逐页校验 res.code，错误 fail-loud 透出） */
  private async listChildDepartments(
    parentOpenId: string,
  ): Promise<FeishuDeptItem[]> {
    const client = this.feishuService.getClient();
    const result: FeishuDeptItem[] = [];
    let pageToken: string | undefined = undefined;
    for (let guard = 0; guard < 100; guard += 1) {
      const res = await client.contact.department.list({
        params: {
          department_id_type: 'open_department_id',
          page_size: 50,
          user_id_type: 'open_id',
          parent_department_id: parentOpenId,
          ...(pageToken !== undefined ? { page_token: pageToken } : {}),
        },
      });
      if (res.code !== 0) {
        const error: Error & { code: number } = Object.assign(
          new Error(res.msg ?? '飞书通讯录接口调用失败'),
          { code: res.code ?? -1 },
        );
        throw error;
      }
      for (const dept of res.data?.items ?? []) {
        if (!dept.open_department_id || !dept.name) continue;
        if (dept.status?.is_deleted) continue;
        const order: number = Number(dept.order) || 0;
        result.push({
          openDepartmentId: dept.open_department_id,
          name: dept.name,
          parentOpenId: parentOpenId,
          order,
          leaderUserId: dept.leader_user_id ?? null,
          memberCount: dept.member_count ?? null,
        });
      }
      if (!res.data?.has_more || !res.data?.page_token) break;
      pageToken = res.data.page_token;
    }
    return result;
  }

  /** 两级映射：一级→大类、二级→小类、三级及更深并入直属二级 */
  private buildTwoLevelMapping(items: FeishuDeptItem[]): {
    mapped: MappedDept[];
    deepMerged: string[];
    companyName: string | null;
  } {
    const byId = new Map<string, FeishuDeptItem>(
      items.map(
        (dept: FeishuDeptItem): [string, FeishuDeptItem] => [
          dept.openDepartmentId,
          dept,
        ],
      ),
    );
    const isRoot = (dept: FeishuDeptItem): boolean =>
      dept.parentOpenId === '0' || !byId.has(dept.parentOpenId);
    const roots: FeishuDeptItem[] = items
      .filter((dept: FeishuDeptItem): boolean => isRoot(dept))
      .sort(compareFeishuDept);
    const companyName: string | null = items.find(
      (dept: FeishuDeptItem): boolean => dept.openDepartmentId === '0',
    )?.name ?? null;

    // 深度缓存（根=1；防御断链超深）
    const depthCache = new Map<string, number>();
    const depthOf = (dept: FeishuDeptItem): number => {
      const cached: number | undefined = depthCache.get(dept.openDepartmentId);
      if (cached !== undefined) return cached;
      let d = 1;
      let current: FeishuDeptItem = dept;
      let guard = 0;
      while (guard < MAX_TRACE_DEPTH) {
        const parent: FeishuDeptItem | undefined = byId.get(
          current.parentOpenId,
        );
        if (!parent || isRoot(current)) break;
        current = parent;
        d += 1;
        guard += 1;
      }
      depthCache.set(dept.openDepartmentId, d);
      return d;
    };

    // 直属二级祖先：自身或向上的第一个深度 2 部门
    const findLevel2Ancestor = (
      dept: FeishuDeptItem,
    ): FeishuDeptItem | null => {
      let current: FeishuDeptItem = dept;
      let guard = 0;
      while (guard < MAX_TRACE_DEPTH) {
        const parent: FeishuDeptItem | undefined = byId.get(
          current.parentOpenId,
        );
        if (!parent) return null;
        if (isRoot(parent)) return current;
        current = parent;
        guard += 1;
      }
      return null;
    };

    // 飞书原始路径（沿父链到根）
    const pathOf = (dept: FeishuDeptItem): string => {
      const names: string[] = [dept.name];
      let current: FeishuDeptItem = dept;
      let guard = 0;
      while (guard < MAX_TRACE_DEPTH) {
        const parent: FeishuDeptItem | undefined = byId.get(
          current.parentOpenId,
        );
        if (!parent || isRoot(current)) break;
        names.unshift(parent.name);
        current = parent;
        guard += 1;
      }
      return names.join(' / ');
    };

    const mapped: MappedDept[] = [];
    const deepMerged: string[] = [];

    // 大类：飞书一级（含范围降级下的顶层）
    for (const root of roots) {
      mapped.push({
        level: 1,
        name: root.name,
        parentName: null,
        openDepartmentId: root.openDepartmentId,
        order: root.order,
        leaderUserId: root.leaderUserId,
        memberCount: root.memberCount,
        feishuPath: pathOf(root),
      });
    }

    for (const dept of items) {
      if (isRoot(dept)) continue;
      const d: number = depthOf(dept);
      if (d === 2) {
        const parent: FeishuDeptItem | undefined = byId.get(dept.parentOpenId);
        if (!parent) continue;
        mapped.push({
          level: 2,
          name: dept.name,
          parentName: parent.name,
          openDepartmentId: dept.openDepartmentId,
          order: dept.order,
          leaderUserId: dept.leaderUserId,
          memberCount: dept.memberCount,
          feishuPath: pathOf(dept),
        });
      } else {
        const ancestor: FeishuDeptItem | null = findLevel2Ancestor(dept);
        if (ancestor === null) {
          deepMerged.push(`${dept.name} → 层级链异常未并入`);
        } else {
          deepMerged.push(`${dept.name} → ${ancestor.name}`);
        }
      }
    }

    mapped.sort((a: MappedDept, b: MappedDept): number => {
      if (a.level !== b.level) return a.level - b.level;
      if (a.level === 2 && a.parentName !== b.parentName) {
        return (a.parentName ?? '').localeCompare(b.parentName ?? '', 'zh-CN');
      }
      if (a.order !== b.order) return a.order - b.order;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    return { mapped, deepMerged, companyName };
  }

  /** 负责人档案：飞书 user.get 批量姓名 + open_id → 妙搭 userId 转换 */
  private async resolveLeaderProfiles(
    mapped: MappedDept[],
  ): Promise<Map<string, MappedLeaderInfo>> {
    const leaderIds: string[] = [
      ...new Set(
        mapped
          .map((dept: MappedDept): string | null => dept.leaderUserId)
          .filter((id: string | null): boolean => id !== null),
      ),
    ];
    if (leaderIds.length === 0) return new Map();

    // 妙算 userId 映射（open_id 属于自建应用维度，转换需带 feishuClientId；最多 100 一批）
    const feishuClientId: string = this.feishuService.getAppId();
    const miaodaIds: (string | null)[] = [];
    for (let i = 0; i < leaderIds.length; i += 100) {
      const batch: string[] = leaderIds.slice(i, i + 100);
      const converted: (string | null)[] =
        await this.authnService.getBatchMiaodaUserIdsByOpenIds(batch, {
          feishuClientId,
        });
      miaodaIds.push(...converted);
    }
    const miaodaByLeader = new Map<string, string | null>();
    leaderIds.forEach((id: string, index: number): void => {
      miaodaByLeader.set(id, miaodaIds[index] ?? null);
    });

    // 飞书直查姓名/邮箱（分批并行，失败项 name=null 不中断）
    const client = this.feishuService.getClient();
    const profilesByLeader = new Map<string, MappedLeaderInfo>();
    for (let i = 0; i < leaderIds.length; i += LEADER_BATCH_SIZE) {
      const batch: string[] = leaderIds.slice(i, i + LEADER_BATCH_SIZE);
      const settled = await Promise.all(
        batch.map(async (id: string): Promise<MappedLeaderInfo | null> => {
          try {
            const res = await client.contact.user.get({
              params: { user_id_type: 'open_id' },
              path: { user_id: id },
            });
            if (res.code !== 0) return null;
            return {
              miaodaUserId: miaodaByLeader.get(id) ?? null,
              name: res.data?.user?.name ?? null,
              email: res.data?.user?.email ?? null,
            };
          } catch {
            return null;
          }
        }),
      );
      settled.forEach(
        (info: MappedLeaderInfo | null, index: number): void => {
          if (info === null) return;
          profilesByLeader.set(batch[index], info);
        },
      );
    }
    return profilesByLeader;
  }

  /** 飞书侧错误转可读业务异常（透出错误码与配置指引） */
  private toSyncError(error: unknown): Error {
    const axiosLike = error as {
      code?: number | string;
      msg?: string;
      message?: string;
      response?: { data?: { code?: number | string; msg?: string } };
    };
    const rawCode: number | string =
      axiosLike.response?.data?.code ?? axiosLike.code ?? 0;
    const code: number =
      typeof rawCode === 'number' ? rawCode : Number(rawCode) || 0;
    const detail: string =
      axiosLike.response?.data?.msg ??
      axiosLike.msg ??
      axiosLike.message ??
      String(error);
    if (code === NO_DEPT_AUTHORITY) {
      return new BadRequestException(
        '飞书应用通讯录权限范围未覆盖任何部门：请在开放平台应用后台「安全设置 → 通讯录权限范围」设置为全部成员（或包含目标部门），并发布新版本后重试',
      );
    }
    if (code === 99991672 || code === 99991668) {
      return new BadRequestException(
        '飞书通讯录权限不足：请在开放平台应用后台「权限管理」开通通讯录相关权限，并在「安全设置」将通讯录权限范围设为全部成员后发布新版本',
      );
    }
    if (code === 230001) {
      return new BadRequestException(
        '无权限访问该部门数据：请检查应用的通讯录权限范围是否覆盖目标部门',
      );
    }
    return new BadRequestException(`飞书通讯录接口调用失败：${detail}`);
  }
}
