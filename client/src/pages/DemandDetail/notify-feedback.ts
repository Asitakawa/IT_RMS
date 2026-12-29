import { toast } from 'sonner';
import type { NotificationSendResult } from '@shared/api.interface';

interface MutationResultWithNotification {
  notification?: NotificationSendResult;
}

/**
 * 写操作附带的通知发送结果反馈：
 * - failed：未送达，warning 提示原因
 * - skipped_empty：剔除操作人自身后无收件人（通知不发给操作人自己），如实告知
 * - sent / skipped_disabled：正常态，不提示
 */
export function showNotificationWarning(
  result: MutationResultWithNotification | undefined | null,
): void {
  const notification: NotificationSendResult | undefined = result?.notification;
  if (!notification) return;
  if (notification.status === 'failed') {
    toast.warning(`部分通知未送达：${notification.failedReason ?? '原因未知'}`);
    return;
  }
  if (notification.status === 'skipped_empty') {
    toast.info('未发送通知：通知不发给操作人自己，本次剔除后没有其他收件人');
  }
}
