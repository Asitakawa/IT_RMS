import { useMutation, useQueryClient } from '@tanstack/react-query';
import { saveClosureMaterials } from '@client/src/api/demand-materials';
import type { DemandDetail, SaveClosureMaterialsRequest } from '@shared/api.interface';

/** 保存关闭沉淀材料：整组覆盖，成功后刷新需求详情 */
export function useSaveClosureMaterials() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { id: string; body: SaveClosureMaterialsRequest }) =>
      saveClosureMaterials(params.id, params.body),
    retry: false,
    onSuccess: (result: DemandDetail) => {
      void queryClient.invalidateQueries({ queryKey: ['demand', result.id] });
      void queryClient.invalidateQueries({ queryKey: ['demands'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
