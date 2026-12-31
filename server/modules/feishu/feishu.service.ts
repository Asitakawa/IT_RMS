import { BadRequestException, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import * as lark from '@larksuiteoapi/node-sdk';

// 凭证由妙搭按环境注入，应用身份不匹配时禁止使用其他机器人。
const FEISHU_APP_ID = process.env.LARK_APP_ID?.trim() ?? '';

@Injectable()
export class FeishuService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly client: lark.Client | null;
  private readonly logger = new Logger(FeishuService.name);
  private socket?: lark.WSClient;

  onApplicationBootstrap(): void {
    const appSecret = process.env.LARK_APP_SECRET;
    if (!this.client || !appSecret || this.socket) return;
    // Only configure the transport. Business subscriptions are managed separately.
    const eventDispatcher = new lark.EventDispatcher({ loggerLevel: lark.LoggerLevel.fatal });
    this.socket = new lark.WSClient({
      appId: FEISHU_APP_ID,
      appSecret,
      domain: lark.Domain.Feishu,
      loggerLevel: lark.LoggerLevel.fatal,
      autoReconnect: true,
      onReady: () => this.logger.log('登机口事件长连接已建立'),
      onReconnecting: () => this.logger.warn('登机口事件长连接正在重连'),
      onReconnected: () => this.logger.log('登机口事件长连接已恢复'),
      onError: () => this.logger.error('登机口事件长连接失败'),
    });
    void this.socket.start({ eventDispatcher }).catch(() => {
      this.logger.error('登机口事件长连接启动失败');
    });
  }

  onModuleDestroy(): void {
    this.socket?.close();
    this.socket = undefined;
  }

  constructor() {
    const appSecret = process.env.LARK_APP_SECRET;
    this.client =
      FEISHU_APP_ID && appSecret
        ? new lark.Client({
            appId: FEISHU_APP_ID,
            appSecret,
            appType: lark.AppType.SelfBuild,
            domain: lark.Domain.Feishu,
          })
        : null;
  }

  getClient(): lark.Client {
    if (!this.client) {
      throw new BadRequestException(
        '请核对当前妙搭环境是否已绑定飞书应用「登机口」',
      );
    }
    return this.client;
  }

  /** open_id 属应用维度，转换时需以此作为 feishuClientId */
  getAppId(): string {
    return FEISHU_APP_ID;
  }

  /** 查用户所属部门（open_department_id 列表，open_id 视角） */
  async getUserDepartmentIds(openId: string): Promise<string[]> {
    const response = await this.getClient().contact.user.get({
      params: { user_id_type: 'open_id', department_id_type: 'open_department_id' },
      path: { user_id: openId },
    });
    if (response.code !== 0) {
      throw new BadRequestException(
        `飞书查询用户部门失败：${response.code} ${response.msg}`,
      );
    }
    return response.data?.user?.department_ids ?? [];
  }

  /** 只用于新建表单预填。深层成员回溯到已同步的二级，身份不唯一则留给用户选择。 */
  async matchFormDepartment(
    ids: string[], rows: { id: string; parentId: string | null; openDepartmentId: string | null }[],
  ): Promise<string | null> {
    const byOpen = new Map(rows.map(row => [row.openDepartmentId, row]));
    const parents = new Map<string, string>();
    const matches = new Set<string>();
    const roots = new Set<string>();
    for (const start of new Set(ids)) {
      if (start === '0') continue;
      let id = start;
      const seen = new Set<string>();
      while (!byOpen.has(id)) {
        if (id === '0' || seen.has(id) || parents.size >= 12) return null;
        seen.add(id);
        let parent = parents.get(id);
        if (!parent) {
          const response = await this.getClient().contact.department.get({
            path: { department_id: id },
            params: { department_id_type: 'open_department_id', user_id_type: 'open_id' },
          });
          const dept = response.data?.department;
          if (response.code !== 0 || dept?.open_department_id !== id || dept.status?.is_deleted ||
              !dept.parent_department_id) return null;
          parent = dept.parent_department_id;
          parents.set(id, parent);
        }
        id = parent;
      }
      const row = byOpen.get(id);
      if (!row) return null;
      if (row.parentId !== null) {
        if (!rows.some(r => r.id === row.parentId && r.parentId === null)) return null;
        matches.add(row.id);
      } else if (start === id) {
        roots.add(row.id);
      } else return null;
    }
    if (matches.size > 0) return matches.size === 1 ? [...matches][0] : null;
    return roots.size === 1 ? [...roots][0] : null;
  }
}
