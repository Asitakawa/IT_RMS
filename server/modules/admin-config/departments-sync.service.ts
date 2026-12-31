import { BadRequestException, ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  AuthNPaasService, DRIZZLE_DATABASE, type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { asc, eq } from 'drizzle-orm';
import { departments, deptLeaders } from '@server/database/schema';
import { extractPostgresErrorCode } from '@server/common/utils/postgres-error';
import type {
  FeishuSyncApplyRequest, FeishuSyncApplyResult, FeishuSyncPreviewResult,
} from '@shared/api.interface';
import { FeishuService } from '../feishu/feishu.service';
import { readDirectory } from './feishu-directory';
import { departmentPlan } from './department-plan';

function selection(keys: unknown) {
  if (!Array.isArray(keys) || keys.some(key => typeof key !== 'string' || !key || key.length > 100)
    || new Set(keys).size !== keys.length) {
    throw new BadRequestException('选择清单格式错误或有重复项，请重新预览');
  }
  return new Set<string>(keys);
}

function changed(): never {
  throw new ConflictException('通讯录或系统配置已变化，请重新预览后再确认');
}

@Injectable()
export class DepartmentsSyncService {
  private readonly logger = new Logger(DepartmentsSyncService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly feishuService: FeishuService,
    private readonly authnService: AuthNPaasService,
  ) {}

  async preview(operator: string): Promise<FeishuSyncPreviewResult> {
    const [source, rows, leaders] = await Promise.all([
      readDirectory(this.feishuService, this.authnService),
      this.db.select().from(departments),
      this.db.select().from(deptLeaders),
    ]);
    return departmentPlan(operator, source, rows, leaders).preview;
  }

  async apply(operator: string, body: FeishuSyncApplyRequest): Promise<FeishuSyncApplyResult> {
    if (!body || typeof body.version !== 'string' || !body.version) {
      throw new BadRequestException('需要有效的同步预览，旧页面请刷新后重试');
    }
    const structure = selection(body.departmentIds);
    const people = selection(body.leaderDepartmentIds);
    if (!structure.size && !people.size) throw new BadRequestException('请先选择要同步的变更');

    // 外部读取先完成，事务内按固定顺序加锁。任何影响预览的变动都要求重新确认。
    const source = await readDirectory(this.feishuService, this.authnService);
    try {
      const result = await this.db.transaction(async tx => {
        const rows = await tx.select().from(departments).orderBy(asc(departments.id)).for('update');
        const leaders = await tx.select().from(deptLeaders).orderBy(asc(deptLeaders.id)).for('update');
        const { operations, preview } = departmentPlan(operator, source, rows, leaders);
        if (body.version !== preview.version) changed();
        for (const key of structure) {
          const item = operations.get(key)?.item;
          if (!item || item.action === 'keep' || item.action === 'skip') {
            throw new BadRequestException('选中了无变动或存在冲突的部门');
          }
          if (!item.dependsOn.every(id => structure.has(id))) {
            throw new BadRequestException('请同时勾选依赖的上级部门');
          }
        }
        for (const key of people) {
          const item = operations.get(key)?.item;
          if (!item || item.leaderAction !== 'set' || !item.leader?.miaodaUserId ||
              ((item.action === 'create' || item.action === 'bind') && !structure.has(key))) {
            throw new BadRequestException('负责人无法同步，请先确认对应部门及负责人身份');
          }
        }

        const audit = { updatedAt: new Date(), updatedBy: operator };
        const resolved = new Map<string, string>();
        let created = 0, updated = 0, leadersWritten = 0;
        for (const [key, op] of operations) {
          const { item, existing, leader } = op;
          let id = existing?.id;
          if (structure.has(key)) {
            const parentId = item.parentOpenId ? resolved.get(item.parentOpenId) : null;
            if (parentId === undefined) changed();
            const fields = { name: item.name, parentId, openDepartmentId: key };
            if (existing) {
              const saved = await tx.update(departments).set({ ...fields, ...audit })
                .where(eq(departments.id, existing.id)).returning({ id: departments.id });
              if (saved.length !== 1) changed();
              updated++;
            } else {
              const [saved] = await tx.insert(departments)
                .values({ ...fields, sortOrder: op.sortOrder, enabled: true })
                .returning({ id: departments.id });
              if (!saved?.id) changed();
              id = saved.id;
              created++;
            }
          }
          if (id) resolved.set(key, id);
          const relabel = structure.has(key) && leader && existing && existing.name !== item.name;
          if (!people.has(key) && !relabel) continue;
          if (!id) changed();
          const name = structure.has(key) ? item.name : existing?.name;
          if (!name) changed();
          const leaderUser = people.has(key) ? item.leader?.miaodaUserId : undefined;
          if (leader) {
            const saved = await tx.update(deptLeaders).set({
              department: name, ...audit, ...(leaderUser ? { leaderUser } : {}),
            }).where(eq(deptLeaders.id, leader.id)).returning({ id: deptLeaders.id });
            if (saved.length !== 1) changed();
          } else if (leaderUser) {
            const [saved] = await tx.insert(deptLeaders)
              .values({ departmentId: id, department: name, leaderUser, enabled: true })
              .returning({ id: deptLeaders.id });
            if (!saved?.id) changed();
          }
          if (leaderUser) leadersWritten++;
        }
        return {
          created, updated, leadersWritten, appliedAt: new Date().toISOString(),
          skipped: preview.departments.filter(i => i.action === 'skip').map(i => i.feishuPath),
          leadersSkipped: preview.departments.filter(i => i.leaderAction === 'skip').map(i => i.feishuPath),
        };
      });
      this.logger.log(`组织同步完成，新增 ${result.created}，调整 ${result.updated}，负责人 ${result.leadersWritten}`);
      return result;
    } catch (error) {
      if (['23505', '23503', '40001', '40P01', '55P03'].includes(extractPostgresErrorCode(error) ?? '')) {
        changed();
      }
      throw error;
    }
  }
}
