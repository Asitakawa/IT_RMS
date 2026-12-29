import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listRecycleBin,
  purgeRecycleBinItem,
  restoreRecycleBinItem,
} from '@client/src/api/demands';
import type {
  RecycleBinListQuery,
  RecycleBinListResult,
  RecycleBinMutationResponse,
} from '@shared/api.interface';

export function useRecycleBinList(query: RecycleBinListQuery) {
  return useQuery<RecycleBinListResult>({
    queryKey: ['recycle-bin', query],
    queryFn: () => listRecycleBin(query),
  });
}

/** 恢复/彻底删除后同时刷新回收站与台账相关缓存 */
function useInvalidateRecycleBinWrites() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['recycle-bin'] });
    void queryClient.invalidateQueries({ queryKey: ['demands'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['myApprovals'] });
    void queryClient.invalidateQueries({ queryKey: ['poolCounts'] });
    void queryClient.invalidateQueries({ queryKey: ['gantt'] });
    void queryClient.invalidateQueries({ queryKey: ['demandTimeline'] });
    void queryClient.invalidateQueries({ queryKey: ['committee-focus'] });
  };
}

export function useRestoreRecycleBinItem() {
  const invalidate = useInvalidateRecycleBinWrites();
  return useMutation<RecycleBinMutationResponse, Error, string>({
    mutationFn: (id: string) => restoreRecycleBinItem(id),
    retry: false,
    onSuccess: (_: RecycleBinMutationResponse) => invalidate(),
  });
}

export function usePurgeRecycleBinItem() {
  const invalidate = useInvalidateRecycleBinWrites();
  return useMutation<RecycleBinMutationResponse, Error, string>({
    mutationFn: (id: string) => purgeRecycleBinItem(id),
    retry: false,
    onSuccess: (_: RecycleBinMutationResponse) => invalidate(),
  });
}
