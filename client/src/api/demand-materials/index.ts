import { apiRequest } from '../request';
import type { DemandDetail, SaveClosureMaterialsRequest } from '@shared/api.interface';
import { API_PATHS } from '@shared/api.interface';

/** 关闭沉淀材料整组保存（覆盖式提交） */
export function saveClosureMaterials(
  id: string,
  body: SaveClosureMaterialsRequest,
): Promise<DemandDetail> {
  return apiRequest<DemandDetail>({
    url: API_PATHS.demandClosureMaterials(id),
    method: 'PUT',
    data: body,
  });
}
