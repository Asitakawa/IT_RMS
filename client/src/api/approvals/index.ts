import { apiRequest } from '../request';
import type {
  ApprovalActRequest,
  ApprovalFlowDetail,
  ApprovalNodeDetail,
  ApprovalTransferRequest,
  DemandSummary,
  InterveneRequest,
  MyApprovalsResult,
  ReorderFlowNodesRequest,
  ResolveFirstNodeResult,
  SaveApprovalFlowRequest,
  SaveApprovalNodeRequest,
} from '@shared/api.interface';
import { API_PATHS } from '@shared/api.interface';

export function getMyApprovals(): Promise<MyApprovalsResult> {
  return apiRequest<MyApprovalsResult>({ url: API_PATHS.myApprovals, method: 'GET' });
}

export function actApprovalTask(
  taskId: string,
  body: ApprovalActRequest,
): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.approvalAct(taskId),
    method: 'POST',
    data: body,
  });
}

export function transferApprovalTask(
  taskId: string,
  body: ApprovalTransferRequest,
): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.approvalTransfer(taskId),
    method: 'POST',
    data: body,
  });
}

export interface ResolveFirstNodeParams {
  categoryId?: string | null;
  priority?: string | null;
  departmentId?: string;
}

/** 表单预览：按分类/等级/部门 id 解析部门负责人审批首节点（不抛业务错误） */
export function resolveFirstNode(
  params: ResolveFirstNodeParams,
): Promise<ResolveFirstNodeResult> {
  const query: Record<string, string> = {};
  if (params.categoryId) query.categoryId = params.categoryId;
  if (params.priority) query.priority = params.priority;
  const departmentId = params.departmentId?.trim();
  if (departmentId) query.departmentId = departmentId;

  return apiRequest<ResolveFirstNodeResult>({
    url: API_PATHS.resolveFirstNode,
    method: 'GET',
    params: query,
  });
}

/* ===== 审批流配置（后台管理） ===== */

export function getApprovalFlows(): Promise<ApprovalFlowDetail[]> {
  return apiRequest<ApprovalFlowDetail[]>({
    url: API_PATHS.approvalFlows,
    method: 'GET',
  });
}

export function createApprovalFlow(
  body: SaveApprovalFlowRequest,
): Promise<ApprovalFlowDetail> {
  return apiRequest<ApprovalFlowDetail>({
    url: API_PATHS.approvalFlows,
    method: 'POST',
    data: body,
  });
}

export function updateApprovalFlow(
  id: string,
  body: { enabled: boolean },
): Promise<ApprovalFlowDetail> {
  return apiRequest<ApprovalFlowDetail>({
    url: API_PATHS.approvalFlowDetail(id),
    method: 'PATCH',
    data: body,
  });
}

export function deleteApprovalFlow(id: string): Promise<void> {
  return apiRequest<void>({
    url: API_PATHS.approvalFlowDetail(id),
    method: 'DELETE',
  });
}

export function createApprovalNode(
  flowId: string,
  body: SaveApprovalNodeRequest,
): Promise<ApprovalNodeDetail> {
  return apiRequest<ApprovalNodeDetail>({
    url: API_PATHS.approvalFlowNodes(flowId),
    method: 'POST',
    data: body,
  });
}

export function updateApprovalNode(
  nodeId: string,
  body: Partial<SaveApprovalNodeRequest>,
): Promise<ApprovalNodeDetail> {
  return apiRequest<ApprovalNodeDetail>({
    url: API_PATHS.approvalFlowNodeDetail(nodeId),
    method: 'PATCH',
    data: body,
  });
}

export function deleteApprovalNode(nodeId: string): Promise<void> {
  return apiRequest<void>({
    url: API_PATHS.approvalFlowNodeDetail(nodeId),
    method: 'DELETE',
  });
}

export function reorderApprovalNodes(
  flowId: string,
  body: ReorderFlowNodesRequest,
): Promise<ApprovalFlowDetail> {
  return apiRequest<ApprovalFlowDetail>({
    url: API_PATHS.approvalFlowNodesReorder(flowId),
    method: 'POST',
    data: body,
  });
}

export function interveneDemand(
  demandId: string,
  body: InterveneRequest,
): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.intervene(demandId),
    method: 'POST',
    data: body,
  });
}
