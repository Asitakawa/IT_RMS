import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  DailyDigestConfigResult,
  DailyDigestSendResult,
  UpdateDailyDigestConfigRequest,
} from '@shared/api.interface';

/** 每日待办汇总设置（后台「每日待办」tab） */
export const getDailyDigestConfig = (): Promise<DailyDigestConfigResult> =>
  axiosForBackend.get('/api/daily-digest/config').then((r) => r.data);

export const updateDailyDigestConfig = (
  body: UpdateDailyDigestConfigRequest,
): Promise<DailyDigestConfigResult> =>
  axiosForBackend
    .put('/api/daily-digest/config', body)
    .then((r) => r.data);

/** 手动立即发送一次待办汇总（不影响当日定时发送） */
export const sendDailyDigestNow = (): Promise<DailyDigestSendResult> =>
  axiosForBackend.post('/api/daily-digest/send').then((r) => r.data);
