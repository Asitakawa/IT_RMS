import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actApprovalTask,
  getMyApprovals,
  interveneDemand,
  resolveFirstNode,
  transferApprovalTask,
  type ResolveFirstNodeParams,
} from '@client/src/api/approvals';
import type {
  ApprovalActRequest,
  ApprovalTransferRequest,
  DemandSummary,
  InterveneRequest,
  MyApprovalsResult,
  ResolveFirstNodeResult,
} from '@shared/api.interface';

export function useMyApprovals() {
  return useQuery<MyApprovalsResult>({
    queryKey: ['myApprovals'],
    queryFn: getMyApprovals,
  });
}

export interface ResolveFirstNodeInput {
  categoryId?: string | null;
  priority?: string | null;
  departmentId?: string;
}

/** 表单侧实时预览：按分类 + 等级 + 部门 id 解析部门负责人审批节点 */
export function useResolveFirstNode(input: ResolveFirstNodeInput): {
  data: ResolveFirstNodeResult | null;
  isLoading: boolean;
} {
  const params: ResolveFirstNodeParams = {
    categoryId: input.categoryId ?? null,
    priority: input.priority ?? null,
    departmentId: input.departmentId ?? '',
  };
  const query = useQuery<ResolveFirstNodeResult>({
    queryKey: [
      'approvalFirstNode',
      'resolve',
      params.categoryId,
      params.priority,
      params.departmentId,
    ],
    queryFn: () => resolveFirstNode(params),
    enabled: params.departmentId !== '',
  });

  return { data: query.data ?? null, isLoading: query.isFetching };
}

function invalidateApprovalScope(
  queryClient: ReturnType<typeof useQueryClient>,
  demandId?: string,
) {
  void queryClient.invalidateQueries({ queryKey: ['myApprovals'] });
  void queryClient.invalidateQueries({ queryKey: ['demands'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['gantt'] });
  void queryClient.invalidateQueries({ queryKey: ['demandTimeline'] });
  if (demandId) {
    void queryClient.invalidateQueries({ queryKey: ['demand', demandId] });
  }
}

export function useActApprovalTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { taskId: string; body: ApprovalActRequest }) =>
      actApprovalTask(params.taskId, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) =>
      invalidateApprovalScope(queryClient, result.id),
  });
}

export function useTransferApprovalTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { taskId: string; body: ApprovalTransferRequest }) =>
      transferApprovalTask(params.taskId, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) =>
      invalidateApprovalScope(queryClient, result.id),
  });
}

export function useInterveneDemand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { demandId: string; body: InterveneRequest }) =>
      interveneDemand(params.demandId, params.body),
    retry: false,
    onSuccess: (result: DemandSummary) =>
      invalidateApprovalScope(queryClient, result.id),
  });
}
