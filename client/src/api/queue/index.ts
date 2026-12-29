import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type { QueueStatusResult } from '@shared/api.interface';

/** 排队实时状态（提交表单提示条用）：机制开关 + 占位数 + 排队数 */
export const getQueueStatus = (): Promise<QueueStatusResult> =>
  axiosForBackend.get('/api/queue/status').then((r) => r.data);
