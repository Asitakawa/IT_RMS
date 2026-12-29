import { apiRequest } from '../request';
import type {
  AcceptRequest,
  AssignExecutionRequest,
  AssignFirstApproverRequest,
  BatchDeleteRequest,
  BatchDeleteResponse,
  CommitteeFocusResult,
  AddCommentResponse,
  CreateCommentRequest,
  CreateDemandRequest,
  DashboardData,
  DemandCcRequest,
  DemandBatchCcRequest,
  DemandBatchCcResponse,
  DemandCcResponse,
  DemandDetail,
  DemandListQuery,
  DemandListResult,
  DemandSummary,
  DemandTimelineItem,
  DemandTimelineQuery,
  EvaluateRequest,
  MyDepartmentResult,
  PagedResult,
  PoolCountsResult,
  RateRequest,
  RecycleBinListQuery,
  RecycleBinListResult,
  RecycleBinMutationResponse,
  ResubmitRequest,
  UpdateDemandPlanRequest,
  UpdateDemandRequest,
} from '@shared/api.interface';
import { API_PATHS } from '@shared/api.interface';

/** 回收站接口路径（与后端并行开发时约定，未沉淀进 shared API_PATHS） */
const RECYCLE_BIN_PATH = '/api/demands/recycle-bin';
const recycleBinRestorePath = (id: string): string =>
  `${RECYCLE_BIN_PATH}/${id}/restore`;
const recycleBinItemPath = (id: string): string => `${RECYCLE_BIN_PATH}/${id}`;

export function getMyDepartment(): Promise<MyDepartmentResult> {
  return apiRequest<MyDepartmentResult>({
    url: '/api/demands/my-department',
    method: 'GET',
  });
}

export function createDemand(body: CreateDemandRequest): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({ url: API_PATHS.demands, method: 'POST', data: body });
}

export function listDemands(query: DemandListQuery): Promise<DemandListResult> {
  return apiRequest<DemandListResult>({
    url: API_PATHS.demands,
    method: 'GET',
    params: query,
  });
}

/** 例会焦点：评估中与挂起需求列表（admin+super_admin，后台管理概览用） */
export function getCommitteeFocus(): Promise<CommitteeFocusResult> {
  return apiRequest<CommitteeFocusResult>({
    url: API_PATHS.demandCommitteeFocus,
    method: 'GET',
  });
}

export function fetchDemandTimeline(
  query: DemandTimelineQuery,
): Promise<DemandTimelineItem[]> {
  return apiRequest<DemandTimelineItem[]>({
    url: API_PATHS.demandTimeline,
    method: 'GET',
    params: query,
  });
}

export function getDemandDetail(id: string): Promise<DemandDetail> {
  return apiRequest<DemandDetail>({ url: API_PATHS.demandDetail(id), method: 'GET' });
}

export function resubmitDemand(id: string, body: ResubmitRequest): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandResubmit(id),
    method: 'POST',
    data: body,
  });
}

export function updateDemand(id: string, body: UpdateDemandRequest): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandEdit(id),
    method: 'PUT',
    data: body,
  });
}

export function updateDemandPlan(
  id: string,
  body: UpdateDemandPlanRequest,
): Promise<{ id: string }> {
  return apiRequest<{ id: string }>({
    url: API_PATHS.demandPlan(id),
    method: 'PATCH',
    data: body,
  });
}

export function deleteDemand(id: string): Promise<void> {
  return apiRequest<void>({
    url: API_PATHS.demandDelete(id),
    method: 'DELETE',
  });
}

export function batchDeleteDemands(
  body: BatchDeleteRequest,
): Promise<BatchDeleteResponse> {
  return apiRequest<BatchDeleteResponse>({
    url: API_PATHS.demandBatchDelete,
    method: 'POST',
    data: body,
  });
}

export function cancelDemand(id: string, comment?: string): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandCancel(id),
    method: 'POST',
    data: { comment },
  });
}

export function evaluateDemand(id: string, body: EvaluateRequest): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandEvaluate(id),
    method: 'POST',
    data: body,
  });
}

export function acceptDemand(id: string, body: AcceptRequest): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandAccept(id),
    method: 'POST',
    data: body,
  });
}

/** 需求人验收打分 / 补评（仅需求提交人、仅 status=closed 可调） */
export function rateDemand(id: string, body: RateRequest): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandRate(id),
    method: 'POST',
    data: body,
  });
}

export function getDashboard(): Promise<DashboardData> {
  return apiRequest<DashboardData>({ url: API_PATHS.demandStats, method: 'GET' });
}

/** 全流程池待办计数（admin+super_admin，侧栏徽标用） */
export function getPoolCounts(): Promise<PoolCountsResult> {
  return apiRequest<PoolCountsResult>({
    url: API_PATHS.demandPoolCounts,
    method: 'GET',
  });
}

export function addDemandComment(
  id: string,
  body: CreateCommentRequest,
): Promise<AddCommentResponse> {
  return apiRequest<AddCommentResponse>({
    url: API_PATHS.demandComments(id),
    method: 'POST',
    data: body,
  });
}

/** 需求级抄送：全程可用（含已归档），把需求信息抄送给指定人员 */
export function batchCcDemands(body: DemandBatchCcRequest): Promise<DemandBatchCcResponse> {
  return apiRequest<DemandBatchCcResponse>({
    url: API_PATHS.demandBatchCc,
    method: 'POST',
    data: body,
  });
}

export function ccDemand(
  id: string,
  body: DemandCcRequest,
): Promise<DemandCcResponse> {
  return apiRequest<DemandCcResponse>({
    url: API_PATHS.demandCc(id),
    method: 'POST',
    data: body,
  });
}

/** 为 pending_assignment 需求指定一级审批人（admin+super_admin） */
export function assignFirstApprover(
  id: string,
  body: AssignFirstApproverRequest,
): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandAssignFirstApprover(id),
    method: 'POST',
    data: body,
  });
}

/** 为 scheduled（待分派）需求补建执行任务，需求进入执行中（admin+super_admin） */
export function assignExecution(
  id: string,
  body: AssignExecutionRequest,
): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandAssignExecution(id),
    method: 'POST',
    data: body,
  });
}

/** 归档已完结需求（admin+super_admin） */
export function archiveDemand(id: string): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandArchive(id),
    method: 'POST',
  });
}

/** 管理员插队放行排队中的需求（排队中 → 评估中） */
export function queuePriorityRelease(
  id: string,
  comment?: string,
): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: `/api/demands/${id}/queue-priority-release`,
    method: 'POST',
    data: comment ? { comment } : undefined,
  });
}

/** 取消归档（admin+super_admin） */
export function unarchiveDemand(id: string): Promise<DemandSummary> {
  return apiRequest<DemandSummary>({
    url: API_PATHS.demandUnarchive(id),
    method: 'POST',
  });
}

/** 回收站列表（admin+super_admin）：已删除需求的删除快照 */
export function listRecycleBin(
  query: RecycleBinListQuery,
): Promise<RecycleBinListResult> {
  return apiRequest<RecycleBinListResult>({
    url: RECYCLE_BIN_PATH,
    method: 'GET',
    params: query,
  });
}

/** 恢复回收站条目至台账（admin+super_admin） */
export function restoreRecycleBinItem(
  id: string,
): Promise<RecycleBinMutationResponse> {
  return apiRequest<RecycleBinMutationResponse>({
    url: recycleBinRestorePath(id),
    method: 'POST',
  });
}

/** 彻底删除回收站条目（admin+super_admin，不可恢复） */
export function purgeRecycleBinItem(
  id: string,
): Promise<RecycleBinMutationResponse> {
  return apiRequest<RecycleBinMutationResponse>({
    url: recycleBinItemPath(id),
    method: 'DELETE',
  });
}
