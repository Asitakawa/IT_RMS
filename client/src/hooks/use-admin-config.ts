import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  applyFeishuSync,
  createCategory,
  createDepartment,
  createExecutionAssigneeRule,
  deleteCategory,
  deleteDepartment,
  deleteExecutionAssigneeRule,
  getCategories,
  getDepartments,
  getExecutionAssigneeRules,
  previewFeishuSync,
  resolveApprover,
  resolveExecutionAssignee,
  updateCategory,
  updateDepartment,
  updateExecutionAssigneeRule,
} from '@client/src/api/admin-config';
import type {
  DemandCategory,
  DepartmentNode,
  DepartmentTreeNode,
  ExecutionAssigneeRule,
  FeishuSyncApplyRequest,
  FeishuSyncApplyResult,
  FeishuSyncPreviewResult,
  ResolveApproverResult,
  ResolveAssigneeResult,
  SaveCategoryRequest,
  SaveDepartmentRequest,
  SaveExecutionAssigneeRequest,
  UpdateExecutionAssigneeRequest,
} from '@shared/api.interface';

export function useAllCategories() {
  return useQuery<DemandCategory[]>({
    queryKey: ['categories'],
    queryFn: getCategories,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveCategoryRequest) => createCategory(body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: SaveCategoryRequest }) =>
      updateCategory(params.id, params.body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useResolveApprover(department: string | undefined) {
  return useQuery<ResolveApproverResult>({
    queryKey: ['deptLeader', 'resolve', department],
    queryFn: () => resolveApprover(department as string),
    enabled: Boolean(department && department.trim().length > 0),
  });
}

export function useCreateDepartment() {
  const queryClient = useQueryClient();
  return useMutation<DepartmentNode, Error, SaveDepartmentRequest>({
    mutationFn: (body: SaveDepartmentRequest) => createDepartment(body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
    },
  });
}

export function useUpdateDepartment() {
  const queryClient = useQueryClient();
  return useMutation<
    DepartmentNode,
    Error,
    { id: string; body: Partial<SaveDepartmentRequest> }
  >({
    mutationFn: (params: { id: string; body: Partial<SaveDepartmentRequest> }) =>
      updateDepartment(params.id, params.body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
      // 部门改名会联动 dept_leaders，一并刷新
      void queryClient.invalidateQueries({ queryKey: ['deptLeaders'] });
    },
  });
}

export function useDeleteDepartment() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id: string) => deleteDepartment(id),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
    },
  });
}

export function usePreviewFeishuSync() {
  return useMutation<FeishuSyncPreviewResult, Error, void>({
    mutationFn: () => previewFeishuSync(),
    retry: false,
  });
}

export function useApplyFeishuSync() {
  const queryClient = useQueryClient();
  return useMutation<FeishuSyncApplyResult, Error, FeishuSyncApplyRequest>({
    mutationFn: applyFeishuSync,
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
      // 同步会写入/更新负责人映射，一并刷新
      void queryClient.invalidateQueries({ queryKey: ['deptLeaders'] });
      void queryClient.invalidateQueries({ queryKey: ['deptLeader'] });
      void queryClient.invalidateQueries({ queryKey: ['my-department'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
    },
  });
}

export function useExecutionAssigneeRules() {
  return useQuery<ExecutionAssigneeRule[]>({
    queryKey: ['executionAssigneeRules'],
    queryFn: getExecutionAssigneeRules,
  });
}

export function useCreateExecutionAssigneeRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveExecutionAssigneeRequest) => createExecutionAssigneeRule(body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['executionAssigneeRules'] });
    },
  });
}

export function useUpdateExecutionAssigneeRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: UpdateExecutionAssigneeRequest }) =>
      updateExecutionAssigneeRule(params.id, params.body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['executionAssigneeRules'] });
    },
  });
}

export function useDeleteExecutionAssigneeRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteExecutionAssigneeRule(id),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['executionAssigneeRules'] });
    },
  });
}

export function useResolveExecutionAssignee(categoryId: string | null | undefined) {
  return useQuery<ResolveAssigneeResult>({
    queryKey: ['executionAssigneeRules', 'resolve', categoryId],
    queryFn: () => resolveExecutionAssignee(categoryId as string),
    enabled: Boolean(categoryId),
  });
}

export function useAllDepartments() {
  return useQuery<DepartmentTreeNode[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
  });
}
