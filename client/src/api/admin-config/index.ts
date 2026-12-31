import { apiRequest } from '../request';
import type {
  DemandCategory,
  DepartmentNode,
  DepartmentTreeNode,
  ExecutionAssigneeRule,
  FeishuSyncApplyRequest,
  FeishuSyncApplyResult,
  FeishuSyncPreviewResult,
  ResolveApproverResult,
  QueueConfigResult,
  ResolveAssigneeResult,
  SaveCategoryRequest,
  SaveDepartmentRequest,
  SaveExecutionAssigneeRequest,
  UpdateExecutionAssigneeRequest,
  UpdateQueueConfigRequest,
  ViewerRoleResult,
} from '@shared/api.interface';
import { API_PATHS } from '@shared/api.interface';

/** 后台管理页门禁：服务端计算当前用户管理角色 */
export function getViewerRole(): Promise<ViewerRoleResult> {
  return apiRequest<ViewerRoleResult>({
    url: API_PATHS.adminViewerRole,
    method: 'GET',
  });
}

export function getCategories(): Promise<DemandCategory[]> {
  return apiRequest<DemandCategory[]>({ url: API_PATHS.categories, method: 'GET' });
}

export function createCategory(body: SaveCategoryRequest): Promise<DemandCategory> {
  return apiRequest<DemandCategory>({
    url: API_PATHS.categories,
    method: 'POST',
    data: body,
  });
}

export function updateCategory(id: string, body: SaveCategoryRequest): Promise<DemandCategory> {
  return apiRequest<DemandCategory>({
    url: API_PATHS.categoryDetail(id),
    method: 'PATCH',
    data: body,
  });
}

export function deleteCategory(id: string): Promise<void> {
  return apiRequest<void>({ url: API_PATHS.categoryDetail(id), method: 'DELETE' });
}

export function getDepartments(): Promise<DepartmentTreeNode[]> {
  return apiRequest<DepartmentTreeNode[]>({
    url: API_PATHS.departments,
    method: 'GET',
  });
}

export function createDepartment(
  body: SaveDepartmentRequest,
): Promise<DepartmentNode> {
  return apiRequest<DepartmentNode>({
    url: API_PATHS.departments,
    method: 'POST',
    data: body,
  });
}

export function updateDepartment(
  id: string,
  body: Partial<SaveDepartmentRequest>,
): Promise<DepartmentNode> {
  return apiRequest<DepartmentNode>({
    url: API_PATHS.departmentDetail(id),
    method: 'PATCH',
    data: body,
  });
}

export function deleteDepartment(id: string): Promise<void> {
  return apiRequest<void>({
    url: API_PATHS.departmentDetail(id),
    method: 'DELETE',
  });
}

export function previewFeishuSync(): Promise<FeishuSyncPreviewResult> {
  return apiRequest<FeishuSyncPreviewResult>({
    url: API_PATHS.departmentFeishuPreview,
    method: 'POST',
    timeout: 60000,
  });
}

export function applyFeishuSync(body: FeishuSyncApplyRequest): Promise<FeishuSyncApplyResult> {
  return apiRequest<FeishuSyncApplyResult>({
    url: API_PATHS.departmentFeishuApply,
    method: 'POST',
    timeout: 60000,
    data: body,
  });
}

export function resolveApprover(department: string): Promise<ResolveApproverResult> {
  return apiRequest<ResolveApproverResult>({
    url: API_PATHS.resolveApprover,
    method: 'GET',
    params: { department },
  });
}

export function getExecutionAssigneeRules(): Promise<ExecutionAssigneeRule[]> {
  return apiRequest<ExecutionAssigneeRule[]>({
    url: API_PATHS.executionAssigneeRules,
    method: 'GET',
  });
}

export function resolveExecutionAssignee(categoryId: string): Promise<ResolveAssigneeResult> {
  return apiRequest<ResolveAssigneeResult>({
    url: API_PATHS.resolveExecutionAssignee(categoryId),
    method: 'GET',
  });
}

export function createExecutionAssigneeRule(
  body: SaveExecutionAssigneeRequest,
): Promise<ExecutionAssigneeRule> {
  return apiRequest<ExecutionAssigneeRule>({
    url: API_PATHS.executionAssigneeRules,
    method: 'POST',
    data: body,
  });
}

export function updateExecutionAssigneeRule(
  id: string,
  body: UpdateExecutionAssigneeRequest,
): Promise<ExecutionAssigneeRule> {
  return apiRequest<ExecutionAssigneeRule>({
    url: API_PATHS.executionAssigneeRuleDetail(id),
    method: 'PATCH',
    data: body,
  });
}

/** 排队设置：开关 + 同时处理需求数阈值 + 实时占位数/排队数（admin+super_admin） */
export const QUEUE_CONFIG_PATH = '/api/admin-config/queue-config';

export function getQueueConfig(): Promise<QueueConfigResult> {
  return apiRequest<QueueConfigResult>({
    url: QUEUE_CONFIG_PATH,
    method: 'GET',
  });
}

export function updateQueueConfig(
  body: UpdateQueueConfigRequest,
): Promise<QueueConfigResult> {
  return apiRequest<QueueConfigResult>({
    url: QUEUE_CONFIG_PATH,
    method: 'PUT',
    data: body,
  });
}

export function deleteExecutionAssigneeRule(id: string): Promise<void> {
  return apiRequest<void>({
    url: API_PATHS.executionAssigneeRuleDetail(id),
    method: 'DELETE',
  });
}
