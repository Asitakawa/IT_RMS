import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  acceptDemand,
  addDemandComment,
  archiveDemand,
  assignExecution,
  assignFirstApprover,
  batchDeleteDemands,
  cancelDemand,
  ccDemand,
  createDemand,
  deleteDemand,
  evaluateDemand,
  getCommitteeFocus,
  getDashboard,
  getDemandDetail,
  getPoolCounts,
  listDemands,
  rateDemand,
  resubmitDemand,
  unarchiveDemand,
  updateDemand,
  updateDemandPlan,
} from '@client/src/api/demands';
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
  DemandCcResponse,
  DemandDetail,
  DemandListQuery,
  DemandListResult,
  DemandSummary,
  EvaluateRequest,
  PagedResult,
  PoolCountsResult,
  RateRequest,
  ResubmitRequest,
  UpdateDemandPlanRequest,
  UpdateDemandRequest,
} from '@shared/api.interface';

export function useDemandList(query: DemandListQuery) {
  return useQuery<DemandListResult>({
    queryKey: ['demands', query],
    queryFn: () => listDemands(query),
  });
}

/** 全流程池待办计数（管理区侧栏徽标）：60s 轮询 + 窗口 focus 刷新 */
export function usePoolCounts() {
  return useQuery<PoolCountsResult>({
    queryKey: ['poolCounts'],
    queryFn: getPoolCounts,
    refetchInterval: 60_000,
    retry: false,
  });
}

/** 待我审批计数（用户区侧栏「我的审批」徽标）：60s 轮询 */
export function useMyApprovalCount() {
  return useQuery<DemandListResult, Error, number>({
    queryKey: ['myApprovalCount'],
    queryFn: () =>
      listDemands({ mineStage: 'approving', page: 1, pageSize: 1 }),
    refetchInterval: 60_000,
    retry: false,
    select: (data): number => data.total,
  });
}

const DEMAND_ID_PATTERN: RegExp =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function isValidDemandId(id: string | undefined | null): boolean {
  return Boolean(id) && DEMAND_ID_PATTERN.test(id);
}

export function useDemandDetail(id: string | undefined) {
  return useQuery<DemandDetail>({
    queryKey: ['demand', id],
    queryFn: () => getDemandDetail(id as string),
    enabled: isValidDemandId(id),
  });
}

export function useDashboard() {
  return useQuery<DashboardData>({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
  });
}

/** 例会焦点：评估中与挂起需求（admin+super_admin，管理概览用） */
export function useCommitteeFocus() {
  return useQuery<CommitteeFocusResult>({
    queryKey: ['committee-focus'],
    queryFn: getCommitteeFocus,
  });
}

function useInvalidateDemandWrites() {
  const queryClient = useQueryClient();
  return (demandId?: string) => {
    void queryClient.invalidateQueries({ queryKey: ['demands'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['daily-digest', 'mine'] });
    void queryClient.invalidateQueries({ queryKey: ['myApprovals'] });
    void queryClient.invalidateQueries({ queryKey: ['gantt'] });
    void queryClient.invalidateQueries({ queryKey: ['demandTimeline'] });
    if (demandId) {
      void queryClient.invalidateQueries({ queryKey: ['demand', demandId] });
    }
  };
}

export function useCreateDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (body: CreateDemandRequest) => createDemand(body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

export function useResubmitDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; body: ResubmitRequest }) =>
      resubmitDemand(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

export function useCancelDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; comment?: string }) =>
      cancelDemand(params.id, params.comment),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

export function useEvaluateDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; body: EvaluateRequest }) =>
      evaluateDemand(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

export function useAcceptDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; body: AcceptRequest }) =>
      acceptDemand(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

/** 需求人验收打分 / 补评（closed 后） */
export function useRateDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; body: RateRequest }) =>
      rateDemand(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

export function useAddDemandComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: CreateCommentRequest }) =>
      addDemandComment(params.id, params.body),
    retry: false,
    onSuccess: (
      _data: AddCommentResponse,
      variables: { id: string; body: CreateCommentRequest },
    ) => {
      void queryClient.invalidateQueries({ queryKey: ['demand', variables.id] });
    },
  });
}

/** 需求级抄送：全程可用（含已归档），成功后刷新详情（状态动态新增抄送行） */
export function useCcDemand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: DemandCcRequest }) =>
      ccDemand(params.id, params.body),
    retry: false,
    onSuccess: (
      _data: DemandCcResponse,
      variables: { id: string; body: DemandCcRequest },
    ) => {
      void queryClient.invalidateQueries({ queryKey: ['demand', variables.id] });
    },
  });
}

export function useUpdateDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; body: UpdateDemandRequest }) =>
      updateDemand(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

export function useUpdateDemandPlan() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateDemandPlanRequest }) =>
      updateDemandPlan(id, body),
    retry: false,
    // 冲突时也重新读取最新版本，避免继续提交已过时的计划。
    onSettled: (_result, _error, { id }) => invalidate(id),
  });
}

export function useDeleteDemand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteDemand(id),
    retry: false,
    onSuccess: (_: void, id: string) => {
      void queryClient.invalidateQueries({ queryKey: ['demands'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['myApprovals'] });
      queryClient.removeQueries({ queryKey: ['demand', id] });
    },
  });
}

export function useBatchDeleteDemands() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (body: BatchDeleteRequest) => batchDeleteDemands(body),
    retry: false,
    onSuccess: (_: BatchDeleteResponse) => invalidate(),
  });
}

/** 为 pending_assignment 需求指定一级审批人（admin+super_admin） */
export function useAssignFirstApprover() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; body: AssignFirstApproverRequest }) =>
      assignFirstApprover(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

/** 为 scheduled（待分派）需求补建执行任务（admin+super_admin） */
export function useAssignExecution() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (params: { id: string; body: AssignExecutionRequest }) =>
      assignExecution(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

/** 归档已完结需求（admin+super_admin） */
export function useArchiveDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (id: string) => archiveDemand(id),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}

/** 取消归档（admin+super_admin） */
export function useUnarchiveDemand() {
  const invalidate = useInvalidateDemandWrites();
  return useMutation({
    mutationFn: (id: string) => unarchiveDemand(id),
    retry: false,
    onSuccess: (result: DemandSummary) => invalidate(result.id),
  });
}
