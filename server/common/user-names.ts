import { Logger } from '@nestjs/common';
import type { AuthNPaasService } from '@lark-apaas/fullstack-nestjs-core';

const logger = new Logger('UserNames');

/** userId → 姓名映射；查询失败 fail-soft 返回空 Map，调用方回落显示原 userId */
export async function resolveUserNames(
  authService: AuthNPaasService,
  userIds: string[],
): Promise<Map<string, string>> {
  const uniqueIds: string[] = Array.from(
    new Set(userIds.filter((id: string): boolean => id.length > 0)),
  );
  if (uniqueIds.length === 0) return new Map();
  try {
    const users = await authService.listUsersByIds(uniqueIds);
    const nameMap = new Map<string, string>();
    uniqueIds.forEach((id: string, index: number) => {
      const user = users[index];
      const name = user?.name?.zh_cn ?? user?.name?.en_us ?? '';
      if (name.length > 0) nameMap.set(id, name);
    });
    return nameMap;
  } catch (error) {
    logger.warn(
      `查询用户姓名失败，通知与日志回落显示 userId：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return new Map();
  }
}
