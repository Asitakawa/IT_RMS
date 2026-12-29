import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getTriggers, updateTrigger } from '@client/src/api/notify';
import type { NotificationTriggerItem } from '@shared/api.interface';

export function useNotificationTriggers() {
  return useQuery<NotificationTriggerItem[]>({
    queryKey: ['notification-triggers'],
    queryFn: getTriggers,
  });
}

export function useUpdateNotificationTrigger() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { key: string; enabled: boolean }) =>
      updateTrigger(params.key, params.enabled),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notification-triggers'] });
    },
  });
}
