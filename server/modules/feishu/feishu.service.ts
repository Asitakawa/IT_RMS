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
      params: { user_id_type: 'open_id' },
      path: { user_id: openId },
    });
    if (response.code !== 0) {
      throw new BadRequestException(
        `飞书查询用户部门失败：${response.code} ${response.msg}`,
      );
    }
    return response.data?.user?.department_ids ?? [];
  }
}
