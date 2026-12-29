import { apiRequest } from '../request';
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
import { API_PATHS } from '@shared/api.interface';

export function updateExecution(
  id: string,
  body: UpdateExecutionRequest,
): Promise<ExecutionMutationResult> {
  return apiRequest<ExecutionMutationResult>({
    url: API_PATHS.executionDetail(id),
    method: 'PATCH',
    data: body,
  });
}

/** 完结后抄送：任务已完成或需求已完结/已归档时把执行结果补抄送给指定人员（任务执行人∨管理员） */
export function ccExecution(
  id: string,
  body: CcExecutionRequest,
): Promise<ExecutionMutationResult> {
  return apiRequest<ExecutionMutationResult>({
    url: API_PATHS.executionCc(id),
    method: 'POST',
    data: body,
  });
}

/** 转交执行任务（仅 admin + super_admin） */
export function transferExecution(
  id: string,
  body: TransferExecutionRequest,
): Promise<ExecutionMutationResult> {
  return apiRequest<ExecutionMutationResult>({
    url: API_PATHS.executionTransfer(id),
    method: 'PATCH',
    data: body,
  });
}

/** 增加执行人：新建一条并行任务记录，与现有执行人互不干涉（仅 admin + super_admin） */
export function addExecutionAssignee(
  id: string,
  body: AddExecutionAssigneeRequest,
): Promise<ExecutionMutationResult> {
  return apiRequest<ExecutionMutationResult>({
    url: API_PATHS.executionAssignees(id),
    method: 'POST',
    data: body,
  });
}

/** 增加协助人：仅可查看与接收通知，不跟进进度（仅 admin + super_admin） */
export function addExecutionCollaborator(
  id: string,
  body: AddExecutionCollaboratorRequest,
): Promise<ExecutionMutationResult> {
  return apiRequest<ExecutionMutationResult>({
    url: API_PATHS.executionCollaborators(id),
    method: 'POST',
    data: body,
  });
}

/** 退出协作：仅协作者本人可操作 */
export function exitExecutionCollaborator(
  id: string,
): Promise<ExecutionMutationResult> {
  return apiRequest<ExecutionMutationResult>({
    url: API_PATHS.executionCollaboratorExit(id),
    method: 'DELETE',
  });
}

export function getGanttExecutions(query: GanttQuery): Promise<ExecutionItem[]> {
  return apiRequest<ExecutionItem[]>({
    url: API_PATHS.executionGantt,
    method: 'GET',
    params: query,
  });
}
