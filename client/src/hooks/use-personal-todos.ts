import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../api/request';

interface Todo {
  id: string;
  no: string;
  title: string;
  stage: string;
  launch: string | null;
}

export const TODO_STAGES = ['待审批', '待评估', '待执行', '待验收'] as const;

/** 概览使用完整待办列表计数。普通概览的最近动态有条数上限。 */
export function usePersonalTodos() {
  return useQuery({
    queryKey: ['daily-digest', 'mine'],
    queryFn: () => apiRequest<Todo[]>({ url: '/api/daily-digest/mine', method: 'GET' }),
    refetchOnMount: 'always',
  });
}
