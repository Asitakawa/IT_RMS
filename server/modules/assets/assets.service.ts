import { randomUUID } from 'node:crypto';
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
import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { departments, deptLeaders } from '@server/database/schema';
import { type DemandViewer, isAdminRoles } from '@server/common/demand-visibility';
import { reporting } from '../approvals/reporting';
import { FeishuService } from '../feishu/feishu.service';
import { NotifyService } from '../notify/notify.service';
import {
  ASSET_STATUS,
  assetNo,
  routeFor,
  overlaps,
  DEFAULT_TYPES,
  type AssetCatalog,
  type AssetType,
  type TypeChange,
  emptySettings,
  yuan,
  type AssetConfig,
  type AssetDetail,
  type AssetList,
  type AssetPreview,
  type RouteKey,
} from '@shared/assets';
import { requests, routes } from './assets.tables';
import { allowAssetDelivery, applyAction, assetSteps, startAsset } from './asset-flow';
import {
  actionSchema,
  configSchema,
  parse,
  previewSchema,
  querySchema,
  submitSchema,
  typeSchema,
} from './assets.validation';

type Row = typeof requests.$inferSelect;
const changed = () => new ConflictException('内容已更新，请刷新后重试');
const requireAdmin = (viewer: DemandViewer) => {
  if (!isAdminRoles(viewer.roles)) throw new ForbiddenException('仅管理员可以操作');
};
const titleOf = (row: Row) =>
  row.form.items[0].name + (row.form.items.length > 1 ? ' 等 ' + row.form.items.length + ' 项' : '');
const canSee = (row: Row, viewer: DemandViewer) =>
  isAdminRoles(viewer.roles) ||
  row.applicant === viewer.userId ||
  row.participants.includes(viewer.userId) ||
  row.copied.includes(viewer.userId);

@Injectable()
export class AssetsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly auth: AuthNPaasService,
    private readonly feishu: FeishuService,
    private readonly notify: NotifyService,
  ) {}

  // Match only the applicant's own Feishu department chain. The form's cost
  // department cannot influence approvers, even when the caller selects a different one.
  private async resolveOrganization(applicant: string) {
    const org = await reporting(applicant, this.auth, this.feishu);
    if (org.head || org.highest || !org.path?.length) return org;
    const tree = await this.db
      .select({
        id: departments.id,
        parent: departments.parentId,
        open: departments.openDepartmentId,
        name: departments.name,
      })
      .from(departments)
      .where(eq(departments.enabled, true));
    const chain = org.topId ? [org.topId] : org.path;
    const anchor = chain.map((id) => tree.find((d) => d.open === id)).find(Boolean);
    const top = anchor?.parent ? tree.find((d) => d.id === anchor.parent) : anchor;
    if (!top?.open || top.parent || (org.topId && org.topId !== top.open)) return org;
    const [match] = await this.db
      .select({ head: deptLeaders.leaderUser })
      .from(deptLeaders)
      .where(and(eq(deptLeaders.departmentId, top.id), eq(deptLeaders.enabled, true)));
    return {
      ...org,
      head: match?.head,
      department: top.name,
      warning: !org.manager
        ? '未获取直属上级，请核对飞书上级关系'
        : match?.head
          ? undefined
          : top.name + '未配置一级部门负责人，请管理员核对部门架构',
    };
  }

  // A single versioned row makes category transfers atomic. Existing approval settings
  // remain keyed by stable IDs and in-flight requests keep their original snapshots.
  private async catalog(): Promise<AssetCatalog> {
    const [row] = await this.db.select().from(routes).where(eq(routes.key, 'asset_catalog'));
    if (!row) return { version: 0, types: DEFAULT_TYPES };
    if (!row.settings.types) throw new ConflictException('流程类型配置不完整，请联系管理员');
    return { version: row.version, types: row.settings.types };
  }
  async catalogFor(viewer: DemandViewer) {
    const catalog = await this.catalog();
    return { ...catalog, types: catalog.types.filter((t) => t.enabled || isAdminRoles(viewer.roles)) };
  }
  async changeType(viewer: DemandViewer, body: unknown) {
    requireAdmin(viewer);
    const raw = parse(typeSchema, body);
    const change: TypeChange = { ...raw, categories: raw.categories };
    const current = await this.catalog();
    if (change.version !== current.version) throw changed();
    if (change.key && !current.types.some((t) => t.key === change.key))
      throw new NotFoundException('流程类型不存在');
    if (
      current.types.some(
        (t) => t.key !== change.key && t.name.toLowerCase() === change.name.toLowerCase(),
      )
    )
      throw new BadRequestException('已有同名流程类型');
    const affected = overlaps(current.types, change);
    if (affected.length && !change.transfer)
      throw new ConflictException('该品类已有同方式流程，请确认是否转移');
    const next: AssetType = {
      key: change.key ?? 'at_' + randomUUID().replace(/-/g, '').slice(0, 20),
      name: change.name,
      review: change.review,
      enabled: change.enabled,
      buy: change.buy,
      categories: change.categories,
    };
    const types = current.types.map((t) => {
      if (t.key === next.key) return next;
      if (!affected.includes(t)) return t;
      const categories = t.categories.filter((c) => !change.categories.includes(c));
      return categories.length ? { ...t, categories } : { ...t, enabled: false };
    });
    if (!change.key) types.push(next);
    const version = current.version + 1;
    const data = {
      key: 'asset_catalog',
      settings: { ...emptySettings(), types },
      version,
      updatedBy: viewer.userId,
      updatedAt: new Date(),
    };
    const [saved] =
      current.version === 0
        ? await this.db.insert(routes).values(data).onConflictDoNothing().returning({ id: routes.id })
        : await this.db
            .update(routes)
            .set(data)
            .where(and(eq(routes.key, data.key), eq(routes.version, current.version)))
            .returning({ id: routes.id });
    if (!saved) throw changed();
    return { key: next.key, catalog: { version, types } };
  }
  private async assertType(key: string) {
    if (!(await this.catalog()).types.some((t) => t.key === key))
      throw new NotFoundException('流程类型不存在');
  }
  private async route(key: RouteKey): Promise<AssetConfig> {
    const [row] = await this.db.select().from(routes).where(eq(routes.key, key));
    return { key, version: row?.version ?? 0, settings: row?.settings ?? emptySettings() };
  }

  async settings(viewer: DemandViewer, key: RouteKey) {
    requireAdmin(viewer);
    await this.assertType(key);
    return this.route(key);
  }

  async save(viewer: DemandViewer, body: unknown) {
    requireAdmin(viewer);
    const { key, version, settings: raw } = parse(configSchema, body);
    await this.assertType(key);
    const settings = { ...raw, reviewer: raw.reviewer ?? null, executor: raw.executor ?? null };
    const data = {
      key,
      settings,
      version: version + 1,
      updatedAt: new Date(),
      updatedBy: viewer.userId,
    };
    const [row] =
      version === 0
        ? await this.db.insert(routes).values(data).onConflictDoNothing().returning()
        : await this.db
            .update(routes)
            .set(data)
            .where(and(eq(routes.key, key), eq(routes.version, version)))
            .returning();
    if (!row) throw changed();
    return { key, settings, version: row.version };
  }

  async preview(viewer: DemandViewer, origin: string, body: unknown): Promise<AssetPreview> {
    const catalog = await this.catalog();
    const type = routeFor(catalog.types, parse(previewSchema, body));
    if (!type) throw new BadRequestException('该品类和申请方式未配置可用流程');
    const key = type.key;
    const [cfg, org] = await Promise.all([this.route(key), this.resolveOrganization(viewer.userId)]);
    return {
      viewer: viewer.userId,
      typeName: type.name,
      typeKey: type.key,
      catalogVersion: catalog.version,
      steps: assetSteps(type, cfg.settings, viewer.userId, org),
      version: cfg.version,
      live: allowAssetDelivery(origin),
      warning: org.warning,
    };
  }

  async list(viewer: DemandViewer, origin: string, params: unknown): Promise<AssetList> {
    const { scope, page, keyword, status } = parse(querySchema, params);
    if (scope === 'all' || scope === 'assign') requireAdmin(viewer);
    const uid = viewer.userId;
    const where = and(
      scope === 'mine'
        ? eq(requests.applicant, uid)
        : scope === 'todo'
          ? eq(requests.handler, uid)
          : scope === 'copied'
            ? sql`${requests.copied} ? ${uid}`
            : scope === 'involved'
              ? sql`${requests.participants} ? ${uid}`
              : scope === 'assign'
                ? eq(requests.status, 'assign')
                : undefined,
      status ? eq(requests.status, status) : undefined,
      keyword
        ? or(
            ilike(sql`('ZC-' || left(replace(${requests.id}::text,'-',''),12))`, '%' + keyword + '%'),
            ilike(sql`(${requests.form}->'items')::text`, '%' + keyword + '%'),
            ilike(sql`${requests.workflow}->>'department'`, '%' + keyword + '%'),
          )
        : undefined,
    );
    const [rows, [n]] = await Promise.all([
      this.db
        .select()
        .from(requests)
        .where(where)
        .orderBy(desc(requests.updatedAt), desc(requests.id))
        .limit(20)
        .offset((page - 1) * 20),
      this.db.select({ total: count() }).from(requests).where(where),
    ]);
    return {
      viewer: uid,
      live: allowAssetDelivery(origin),
      total: n.total,
      items: rows
        .filter((row) => canSee(row, viewer))
        .map((row) => ({
          id: row.id,
          applicant: row.applicant,
          handler: row.handler,
          status: row.status,
          updatedAt: row.updatedAt.toISOString(),
          title: titleOf(row),
          department: row.workflow.department,
          buy: row.form.buy,
          total: row.workflow.total,
          count: row.form.items.reduce((n, i) => n + i.quantity, 0),
          urgent: row.form.urgent,
          stage: row.workflow.steps[row.workflow.current]?.title ?? '',
        })),
    };
  }

  private async find(viewer: DemandViewer, id: string) {
    const [row] = await this.db.select().from(requests).where(eq(requests.id, id));
    if (!row || !canSee(row, viewer)) throw new NotFoundException('申请不存在或无权查看');
    return row;
  }

  private present(row: Row, viewer: DemandViewer, origin: string): AssetDetail {
    const { id, applicant, handler, status, version, form, participants, copied, createdAt, updatedAt } =
      row;
    const admin = isAdminRoles(viewer.roles);
    const workflow = structuredClone(row.workflow);
    // Being copied grants read-only access, not access to invoices.
    if (
      !admin &&
      applicant !== viewer.userId &&
      workflow.steps.find((step) => step.kind === 'execute')?.user !== viewer.userId
    ) {
      for (const event of workflow.history) delete event.receipts;
    }
    return {
      id,
      applicant,
      handler,
      status,
      version,
      workflow,
      form,
      participants,
      copied,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      viewer: viewer.userId,
      admin,
      live: allowAssetDelivery(origin),
    };
  }

  async detail(viewer: DemandViewer, origin: string, id: string) {
    return this.present(await this.find(viewer, id), viewer, origin);
  }

  async submit(viewer: DemandViewer, origin: string, body: unknown) {
    const { form, cc, requestKey, version, catalogVersion } = parse(submitSchema, body);
    const owner = viewer.userId;
    const existing = async () => {
      const [row] = await this.db
        .select()
        .from(requests)
        .where(and(eq(requests.requestKey, requestKey), eq(requests.applicant, owner)));
      return row;
    };
    const previous = await existing();
    if (previous) return this.present(previous, viewer, origin);
    const catalog = await this.catalog();
    if (catalogVersion !== catalog.version)
      throw new ConflictException('流程类型已调整，请重新核对后提交');
    const type = routeFor(catalog.types, form);
    if (!type) throw new BadRequestException('该品类和申请方式未配置可用流程');
    const key = type.key;
    const [cfg, org, tree] = await Promise.all([
      this.route(key),
      this.resolveOrganization(owner),
      this.db
        .select({ id: departments.id, name: departments.name, parentId: departments.parentId })
        .from(departments)
        .where(eq(departments.enabled, true)),
    ]);
    const department = tree.find((d) => d.id === form.departmentId);
    const parent = tree.find((d) => d.id === department?.parentId);
    if (
      !department ||
      (department.parentId && !parent) ||
      tree.some((d) => d.parentId === department.id)
    )
      throw new BadRequestException('请重新选择有效的申请部门');
    if (version !== cfg.version) throw new ConflictException('资产流程已调整，请重新核对流程和抄送人');
    const steps = assetSteps(type, cfg.settings, owner, org, cc);
    const snapshot = startAsset(
      owner,
      parent ? parent.name + ' / ' + department.name : department.name,
      form,
      steps,
      version,
    );
    Object.assign(snapshot.workflow, { typeKey: key, typeName: type.name, catalogVersion });
    const [row] = await this.db
      .insert(requests)
      .values({ requestKey, applicant: owner, form, ...snapshot })
      .onConflictDoNothing()
      .returning();
    if (!row) {
      const duplicate = await existing();
      if (!duplicate) throw changed();
      return this.present(duplicate, viewer, origin);
    }
    return this.afterCommit(row, viewer, origin);
  }

  async act(viewer: DemandViewer, origin: string, id: string, body: unknown) {
    const command = parse(actionSchema, body);
    const previous = await this.find(viewer, id);
    const next = applyAction(previous, viewer.userId, isAdminRoles(viewer.roles), command);
    const [row] = await this.db
      .update(requests)
      .set({ ...next, version: previous.version + 1, updatedAt: new Date(), updatedBy: viewer.userId })
      .where(and(eq(requests.id, id), eq(requests.version, previous.version)))
      .returning();
    if (!row) throw changed();
    return this.afterCommit(row, viewer, origin, previous.workflow.history.length);
  }

  private async afterCommit(row: Row, viewer: DemandViewer, origin: string, from = 0) {
    const result = this.present(row, viewer, origin);
    if (!result.live) return result;
    const event = row.workflow.history[from];
    if (!event || event.result === '已补充') return result;
    const recipients = new Set(event.cc);
    if (row.handler) recipients.add(row.handler);
    if (row.applicant !== viewer.userId) recipients.add(row.applicant);
    if (!recipients.size) return result;
    try {
      const sent = await this.notify.sendDemandNotification('asset_progress', {
        receiverIds: [...recipients],
        title: '资产申请 · ' + event.result,
        demandNo: assetNo(row.id),
        statusText: ASSET_STATUS[row.status],
        demandTitle: titleOf(row),
        fields: [
          { label: '申请部门', value: row.workflow.department },
          { label: '申请方式', value: row.form.buy ? '采购 · ' + yuan(row.workflow.total) : '库存领用' },
          {
            label: '当前环节',
            value:
              row.handler || row.status === 'assign'
                ? row.workflow.steps[row.workflow.current]?.title
                : ASSET_STATUS[row.status],
          },
        ],
        origin,
        linkPath: '/assets/' + row.id,
      });
      if (sent.status !== 'sent') result.delivery = '流程已保存，飞书通知未全部送达';
    } catch {
      result.delivery = '流程已保存，飞书通知未确认送达';
    }
    return result;
  }
}
