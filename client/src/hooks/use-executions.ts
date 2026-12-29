import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addExecutionAssignee,
  addExecutionCollaborator,
  ccExecution,
  exitExecutionCollaborator,
  getGanttExecutions,
  transferExecution,
  updateExecution,
} from '@client/src/api/executions';
import type {
  AddExecutionAssigneeRequest,
  AddExecutionCollaboratorRequest,
  CcExecutionRequest,
  ExecutionItem,
  ExecutionMutationResult,
  GanttQuery,
  TransferExecutionRequest,
  UpdateExecutionRequest,
} from '@shared/api.interface';

export function useGanttExecutions(query: GanttQuery, enabled = true) {
  return useQuery<ExecutionItem[]>({
    queryKey: ['gantt', query],
    queryFn: () => getGanttExecutions(query),
    enabled,
  });
}

function invalidateExecutionScope(
  queryClient: ReturnType<typeof useQueryClient>,
  demandId?: string,
) {
  void queryClient.invalidateQueries({ queryKey: ['gantt'] });
  void queryClient.invalidateQueries({ queryKey: ['demands'] });
  void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['daily-digest', 'mine'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['myApprovals'] });
  void queryClient.invalidateQueries({ queryKey: ['demandTimeline'] });
  if (demandId) {
    void queryClient.invalidateQueries({ queryKey: ['demand', demandId] });
  }
}

export function useUpdateExecution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: UpdateExecutionRequest }) =>
      updateExecution(params.id, params.body),
    retry: false,
    onSuccess: (result: ExecutionMutationResult) =>
      invalidateExecutionScope(queryClient, result.demandId),
  });
}

/** 完结后抄送：任务已完成或需求已完结/已归档时补抄送（任务执行人∨管理员） */
export function useCcExecution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: CcExecutionRequest }) =>
      ccExecution(params.id, params.body),
    retry: false,
    onSuccess: (result: ExecutionMutationResult) =>
      invalidateExecutionScope(queryClient, result.demandId),
  });
}

/** 转交执行任务：仅 admin + super_admin */
export function useTransferExecution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: TransferExecutionRequest }) =>
      transferExecution(params.id, params.body),
    retry: false,
    onSuccess: (result: ExecutionMutationResult) =>
      invalidateExecutionScope(queryClient, result.demandId),
  });
}

/** 增加执行人（并行任务）：仅 admin + super_admin */
export function useAddExecutionAssignee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: AddExecutionAssigneeRequest }) =>
      addExecutionAssignee(params.id, params.body),
    retry: false,
    onSuccess: (result: ExecutionMutationResult) =>
      invalidateExecutionScope(queryClient, result.demandId),
  });
}

/** 增加协助人：仅 admin + super_admin */
export function useAddExecutionCollaborator() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: AddExecutionCollaboratorRequest }) =>
      addExecutionCollaborator(params.id, params.body),
    retry: false,
    onSuccess: (result: ExecutionMutationResult) =>
      invalidateExecutionScope(queryClient, result.demandId),
  });
}

/** 退出协作：仅协作者本人 */
export function useExitExecutionCollaborator() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => exitExecutionCollaborator(id),
    retry: false,
    onSuccess: (result: ExecutionMutationResult) =>
      invalidateExecutionScope(queryClient, result.demandId),
  });
}
