import { apiRequest } from '../request';
import type {
  NotificationTriggerItem,
  NotificationSendResult,
  UpdateNotificationTriggerRequest,
} from '@shared/api.interface';
import { API_PATHS } from '@shared/api.interface';

export function testGateBot() {
  return apiRequest<NotificationSendResult & { previewUrl?: string }>({
    url: API_PATHS.notificationTriggers + '/test-self',
    method: 'POST',
  });
}

/** 通知触发器列表（管理后台「通知触发器」tab） */
export function getTriggers(): Promise<NotificationTriggerItem[]> {
  return apiRequest<NotificationTriggerItem[]>({
    url: API_PATHS.notificationTriggers,
    method: 'GET',
  });
}

/** 开关某个通知触发器 */
export function updateTrigger(
  key: string,
  enabled: boolean,
): Promise<NotificationTriggerItem> {
  const body: UpdateNotificationTriggerRequest = { enabled };
  return apiRequest<NotificationTriggerItem>({
    url: API_PATHS.notificationTriggerDetail(key),
    method: 'PATCH',
    data: body,
  });
}
