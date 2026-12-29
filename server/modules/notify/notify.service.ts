import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AuthorizationSDK,
  AuthNPaasService,
  DRIZZLE_DATABASE,
  type ForceRoleDTO,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  demands,
  demandExecutions,
  approvalTasks,
  deptLeaders,
  notificationTriggers,
} from '@server/database/schema';
import { FeishuService } from '@server/modules/feishu/feishu.service';
import { resolveUserNames } from '@server/common/user-names';
import { DEMAND_STATUS_LABELS, isDemandStatus } from '@shared/api.interface';
import { buildGateCard, detailUrl } from './gate-card';
import type { NotificationSendResult } from '@shared/api.interface';

const LOCAL_ORIGIN_PATTERN: RegExp = /(localhost|127\.0\.0\.1)/iu;
/** 用户区需求详情链接：命中时按被通知人身份分流用户区/管理区详情页 */
const DEMAND_DETAIL_LINK_PATTERN: RegExp = /^\/demands\/([0-9a-f-]{36})$/u;
/** 受管管理角色：需求人/部门负责人以外的成员收通知跳管理区详情页 */
const MANAGED_ADMIN_ROLE_IDS: readonly string[] = ['super_admin', 'admin'];
/** 管理角色成员集合缓存时效（角色任命变更最多延迟生效） */
const ADMIN_MEMBERS_CACHE_TTL_MS: number = 5 * 60 * 1000;

let adminMembersCache: { ids: Set<string>; expiresAt: number } | null = null;

/** 通知触发器 key（与 notification_triggers 表种子一一对应） */
export const NOTIFICATION_TRIGGER_KEYS = [
  'demand_submitted',
  'demand_pending_assignment',
  'demand_first_approver_assigned',
  'demand_rejected',
  'demand_approved_to_evaluate',
  'demand_entered_evaluation',
  'demand_evaluated',
  'demand_execution_created',
  'demand_to_acceptance',
  'demand_closed',
  'demand_cancelled',
  'approval_node_forward',
  'approval_task_transferred',
  'demand_evaluation_transferred',
  'approval_intervened',
  'execution_progress',
  'execution_cc',
  'execution_transferred',
  'execution_assignee_added',
  'execution_collaborator_added',
  'execution_collaborator_exited',
  'demand_comment_created',
  'demand_cc',
  'daily_digest',
  'asset_progress',
] as const;
export type NotificationTriggerKey = (typeof NOTIFICATION_TRIGGER_KEYS)[number];
export const isNotificationTriggerKey = (
  value: string,
): value is NotificationTriggerKey =>
  (NOTIFICATION_TRIGGER_KEYS as readonly string[]).includes(value);

/** 卡片字段（标签 + 值，两列排版） */
export interface NotificationField {
  label: string;
  value: string | null | undefined;
}

/** 卡片正文结构化入参（标题 / 状态 / 需求 / 字段 / 备注分行输出） */
export interface DemandNotificationParams {
  receiverIds: string[];
  /** 首行标题短摘要 */
  title: string;
  /** 需求编号（拼在首行标题后） */
  demandNo?: string | null;
  /** 状态行取值，如「审批中 · 部门负责人审批」 */
  statusText?: string | null;
  /** 需求标题（独立加粗行） */
  demandTitle?: string | null;
  description?: string;
  todos?: { id: string; no: string; title: string; launch: string | null; stage: string }[];
  copiedDemands?: { id: string; no: string; title: string; stage: string }[];
  total?: number;
  fields?: NotificationField[];
  /** 尾部署名/提示语 */
  note?: string | null;
  linkPath?: string | null;
  origin?: string | null;
}

/** 链接落区分组：需求人/部门负责人与其余接收人进用户区，其余管理员进管理区 */
interface SplitReceiverGroups {
  userZone: string[];
  manageZone: string[];
  manageLinkPath: string;
}

const STATUS_RANK: Record<NotificationSendResult['status'], number> = {
  sent: 0,
  skipped_disabled: 1,
  skipped_empty: 2,
  failed: 3,
};

const DELIVERY_TIMEOUT_MS = 8000;

/**
 * 合并多次发送结果：failed 仍最高优先（取首条 failed 原因透出）；
 * 否则任一 sent → sent 且 receiverCount 求和（部分发送成功不应被空收件人组吞成 skipped_empty）；
 * 全部 skipped_* 时取最差档
 */
export function combineNotificationResults(
  results: (NotificationSendResult | undefined)[],
): NotificationSendResult | undefined {
  const valid: NotificationSendResult[] = results.filter(
    (item: NotificationSendResult | undefined): item is NotificationSendResult =>
      Boolean(item),
  );
  if (valid.length === 0) return undefined;
  const worst: NotificationSendResult = valid.reduce(
    (currentWorst: NotificationSendResult, current: NotificationSendResult) =>
      STATUS_RANK[current.status] > STATUS_RANK[currentWorst.status] ? current : currentWorst,
  );
  if (worst.status === 'failed') return worst;
  const sentItems: NotificationSendResult[] = valid.filter(
    (item: NotificationSendResult): boolean => item.status === 'sent',
  );
  if (sentItems.length > 0) {
    return {
      status: 'sent',
      receiverCount: sentItems.reduce(
        (sum: number, item: NotificationSendResult): number => sum + item.receiverCount,
        0,
      ),
    };
  }
  return worst;
}

function normalizeReceivers(receiverIds: string[]): string[] {
  return Array.from(
    new Set(
      receiverIds
        .map((id: string) => id.trim())
        .filter((id: string) => id.length > 0),
    ),
  );
}

@Injectable()
export class NotifyService {
  private readonly logger = new Logger(NotifyService.name);

  constructor(
    private readonly feishu: FeishuService,
    private readonly accounts: AuthNPaasService,
    private readonly authzSDK: AuthorizationSDK,
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /**
   * 按触发器 key 发送需求流程飞书通知（receiverIds 为妙搭 userId）。
   * 触发器关闭 / 无接收人 / 机器人发送失败都通过返回值透出，不抛异常阻塞业务主流程。
   */
  async sendDemandNotification(
    triggerKey: NotificationTriggerKey,
    params: DemandNotificationParams,
  ): Promise<NotificationSendResult> {
    const receiverIds: string[] = normalizeReceivers(params.receiverIds);

    const enabled: boolean = await this.isTriggerEnabled(triggerKey);
    if (!enabled) {
      this.logger.log(
        `飞书通知跳过（触发器已关闭） key=${triggerKey} title=${params.title}`,
      );
      return { status: 'skipped_disabled', receiverCount: 0 };
    }

    if (receiverIds.length === 0) {
      this.logger.warn(
        `飞书通知跳过（无有效接收人） key=${triggerKey} title=${params.title}`,
      );
      return { status: 'skipped_empty', receiverCount: 0 };
    }

    params = { ...params };
    if (/^(approval_|demand_(submitted|first_approver_assigned|approved_to_evaluate|entered_evaluation|rejected|evaluation_transferred))/.test(triggerKey)) {
      const id = params.linkPath?.match(DEMAND_DETAIL_LINK_PATTERN)?.[1];
      if (id) {
        try {
          const rows = await this.db.select({ name: approvalTasks.nodeName, user: approvalTasks.approverUser,
            state: approvalTasks.status, order: approvalTasks.nodeOrder, reason: approvalTasks.comment })
            .from(approvalTasks).where(eq(approvalTasks.demandId, id)).orderBy(asc(approvalTasks.nodeOrder));
          const current = rows.find(r => r.state === 'pending')?.order;
          const names = await resolveUserNames(this.accounts, rows.map(r => r.user));
          const lines = rows.slice(-12).map(r => {
            const state = r.state === 'skipped' ? '跳过' : r.state === 'approved' ? '通过'
              : r.state === 'rejected' ? '驳回' : r.order === current ? '当前' : '待处理';
            return state + ' · ' + r.name + '  ' + (names.get(r.user) ?? '') +
              (r.state === 'skipped' && ['最高层级，免业务审批','审批人为提交人本人','与前序审批人重复'].includes(r.reason ?? '') ? '（' + r.reason + '）' : '');
          });
          if (lines.length) params.note = ['审批进度', ...lines, params.note].filter(Boolean).join('\n');
        } catch { this.logger.warn('审批进度暂不可用，仍发送原卡片'); }
      }
    }
    const groups: SplitReceiverGroups | null = await this.splitReceiversByZone(
      params,
      receiverIds,
    );
    if (groups === null) {
      return this.sendToReceivers(triggerKey, params, receiverIds);
    }

    const [userZoneResult, manageZoneResult]: (
      NotificationSendResult | undefined
    )[] = await Promise.all([
      groups.userZone.length > 0
        ? this.sendToReceivers(triggerKey, params, groups.userZone)
        : undefined,
      groups.manageZone.length > 0
        ? this.sendToReceivers(
            triggerKey,
            { ...params, linkPath: groups.manageLinkPath },
            groups.manageZone,
          )
        : undefined,
    ]);
    const combined: NotificationSendResult | undefined =
      combineNotificationResults([userZoneResult, manageZoneResult]);
    return combined ?? { status: 'skipped_empty', receiverCount: 0 };
  }

  /** 按被通知人身份分流链接落区：需求人/部门负责人→用户区，其余管理员→管理区 */
  private async splitReceiversByZone(
    params: DemandNotificationParams,
    receiverIds: string[],
  ): Promise<SplitReceiverGroups | null> {
    const linkPath: string | null | undefined = params.linkPath;
    if (!linkPath || !params.origin) return null;
    if (LOCAL_ORIGIN_PATTERN.test(params.origin)) return null;
    const match: RegExpExecArray | null = DEMAND_DETAIL_LINK_PATTERN.exec(
      linkPath,
    );
    if (!match) return null;

    const demandId: string = match[1];
    const demandRow = await this.loadDemandRouting(demandId);
    if (demandRow === null) return null;

    await this.enrich(params, demandId, demandRow);
    let deptLeaderId: string | null = null;
    try {
      const leaderRows: { leaderUser: string }[] = demandRow.departmentId === null
        ? []
        : await this.db
            .select({ leaderUser: deptLeaders.leaderUser })
            .from(deptLeaders)
            .where(
              and(
                eq(deptLeaders.departmentId, demandRow.departmentId),
                eq(deptLeaders.enabled, true),
              ),
            )
            .limit(1);
      deptLeaderId = leaderRows[0]?.leaderUser ?? null;
    } catch (error) {
      this.logger.warn(
        `通知分流读取部门负责人失败（按无负责人处理） demand=${demandId} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const adminIds: Set<string> = await this.resolveAdminMemberIds();
    const userZone: string[] = [];
    const manageZone: string[] = [];
    for (const receiverId of receiverIds) {
      const isDemandParty: boolean =
        receiverId === demandRow.submitter ||
        (deptLeaderId !== null && receiverId === deptLeaderId);
      if (!isDemandParty && adminIds.has(receiverId)) {
        manageZone.push(receiverId);
      } else {
        userZone.push(receiverId);
      }
    }
    this.logger.log(
      `通知链接分流 demand=${demandId} userZone=${userZone.length} manageZone=${manageZone.length}`,
    );
    return { userZone, manageZone, manageLinkPath: `/manage${linkPath}` };
  }

  private async enrich(params: DemandNotificationParams, demandId: string,
    demand: NonNullable<Awaited<ReturnType<NotifyService['loadDemandRouting']>>>) {
    params.demandTitle ||= demand.title;
    params.demandNo ||= demand.no;
    params.description = demand.description;
    if (!params.statusText && isDemandStatus(demand.status)) params.statusText = DEMAND_STATUS_LABELS[demand.status];
    try {
      const tasks = await this.db.select({ assignee: demandExecutions.assignee })
        .from(demandExecutions).where(eq(demandExecutions.demandId, demandId));
      const ids = [...new Set(tasks.map(task => task.assignee))];
      const names = await resolveUserNames(this.accounts, [demand.submitter, ...ids]);
      const fields = [...(params.fields ?? [])];
      const add = (label: string, value?: string | null) => {
        if (value && !fields.some(f => f.label === label && f.value)) fields.push({ label, value });
      };
      add('需求人', names.get(demand.submitter));
      add('所属部门', demand.department);
      add('执行人', ids.map(id => names.get(id)).filter(Boolean).join('、'));
      add('计划上线', demand.launch);
      params.fields = fields;
    } catch {
      this.logger.warn('基础信息补充失败，保留原通知字段');
    }
  }

  private async loadDemandRouting(demandId: string) {
    try {
      const rows = await this.db
        .select({ submitter: demands.submitter, departmentId: demands.departmentId,
          title: demands.title, no: demands.demandNo, description: demands.description,
          department: demands.department, status: demands.status, launch: demands.plannedLaunchDate })
        .from(demands)
        .where(eq(demands.id, demandId))
        .limit(1);
      return rows[0] ?? null;
    } catch (error) {
      this.logger.warn(
        `通知分流读取需求失败（不分流） demandId=${demandId} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  /** 受管管理角色成员集合（模块级缓存；查询失败 fail-open 返回空集全走用户区） */
  private async resolveAdminMemberIds(): Promise<Set<string>> {
    const now: number = Date.now();
    if (adminMembersCache && adminMembersCache.expiresAt > now) {
      return adminMembersCache.ids;
    }
    const ids: Set<string> = new Set<string>();
    try {
      const roles: ForceRoleDTO[] = await this.authzSDK.roles.list({
        needMember: true,
      });
      for (const role of roles) {
        if (!MANAGED_ADMIN_ROLE_IDS.includes(role.bizID ?? '')) continue;
        for (const member of role.roleMembers?.userList ?? []) {
          const userId: string = member.userID ?? '';
          if (userId.length > 0) ids.add(userId);
        }
      }
    } catch (error) {
      this.logger.warn(
        `读取管理角色成员失败（按普通用户处理） reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return ids;
    }
    adminMembersCache = { ids, expiresAt: now + ADMIN_MEMBERS_CACHE_TTL_MS };
    return ids;
  }

  /** 逐人私聊。保留上游的用户区、管理区分流，单个账号失败不阻塞其他人。 */
  async testSelf(userId: string, origin?: string): Promise<NotificationSendResult & { previewUrl?: string }> {
    if (!userId?.trim()) return { status: 'skipped_empty', receiverCount: 0 };
    if (origin) {
      const [mine] = await this.db.select({ id: demands.id }).from(demands)
        .where(and(eq(demands.submitter, userId), eq(demands.archived, false)))
        .orderBy(desc(demands.createdAt)).limit(1);
      const demand = mine && await this.loadDemandRouting(mine.id);
      if (demand && demand.submitter === userId) {
        const preview: DemandNotificationParams = {
          receiverIds: [userId], title: '登机口 · 需求通知测试', origin,
          linkPath: '/demands/' + mine.id, note: '仅本人预览最近提交的需求，未触发业务流转。',
        };
        await this.enrich(preview, mine.id, demand);
        const previewUrl = detailUrl(preview);
        if (!previewUrl) return { status: 'failed', receiverCount: 0, failedReason: '无法生成当前环境的详情链接，未发送。' };
        const result = await this.sendToReceivers('test_self', preview, [userId]);
        return { ...result, previewUrl };
      }
    }
    return this.sendToReceivers('test_self', {
      origin, linkPath: '/',
      receiverIds: [userId],
      title: '登机口 · 通知测试',
      demandTitle: '你已收到登机口机器人的私聊卡片。',
      note: '仅发送给你本人。本次测试不创建需求，也不触发审批或待办。',
    }, [userId]);
  }

  private async sendToReceivers(
    triggerKey: NotificationTriggerKey | 'test_self',
    params: DemandNotificationParams,
    receiverIds: string[],
  ): Promise<NotificationSendResult> {
    const deadline = Date.now() + DELIVERY_TIMEOUT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delivered = 0;
    let failureCode: number | undefined;
    let next = 0;
    const content = JSON.stringify(buildGateCard(triggerKey, params));
    const recipients = new Set<string>();
    const worker = async (): Promise<void> => {
      while (next < receiverIds.length && Date.now() < deadline) {
        const id = receiverIds[next++];
        try {
          const [openId] = await this.accounts.getBatchOpenIds([id], {
            feishuClientId: this.feishu.getAppId(),
          });
          if (!openId || !openId.startsWith('ou_') || Date.now() >= deadline) continue;
          if (recipients.has(openId)) continue;
          recipients.add(openId);
          const response = await this.feishu.getClient().im.message.create({
            params: { receive_id_type: 'open_id' },
            data: { receive_id: openId, msg_type: 'interactive', content },
          });
          if (response.code === 0 && response.data?.message_id) delivered++;
          else {
            failureCode = response.code;
            this.logger.warn(`登机口消息未确认 key=${triggerKey} code=${response.code}`);
          }
        } catch (error) {
          const code = (error as { response?: { data?: { code?: number } } })?.response?.data?.code;
          if (typeof code === 'number') failureCode = code;
          this.logger.warn(`登机口账号映射或消息投递失败 key=${triggerKey}`);
        }
      }
    };
    try {
      await Promise.race([
        Promise.all(Array.from({ length: Math.min(4, receiverIds.length) }, worker)),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, DELIVERY_TIMEOUT_MS); }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    if (delivered === receiverIds.length) return { status: 'sent', receiverCount: delivered };
    const reason = failureCode === 99991672
      ? '飞书拒绝发送（99991672），请检查登机口的 im:message:send_as_bot 权限是否已生效。'
      : `登机口机器人已确认发送 ${delivered}/${receiverIds.length} 人，请核对应用权限、可用范围及收件人账号${failureCode ? '（飞书错误码 ' + failureCode + '）' : ''}`;
    this.logger.warn(`key=${triggerKey} ${reason}`);
    return { status: 'failed', receiverCount: receiverIds.length, failedReason: reason };
  }

  /** 触发器开关（缺省视为开启，避免配置缺失吞掉通知） */
  async isTriggerEnabled(triggerKey: NotificationTriggerKey): Promise<boolean> {
    try {
      const rows: { enabled: boolean }[] = await this.db
        .select({ enabled: notificationTriggers.enabled })
        .from(notificationTriggers)
        .where(eq(notificationTriggers.triggerKey, triggerKey))
        .limit(1);
      if (rows.length === 0) return true;
      return rows[0].enabled;
    } catch (error) {
      this.logger.warn(
        `读取通知触发器失败（按开启处理） key=${triggerKey} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return true;
    }
  }
}
