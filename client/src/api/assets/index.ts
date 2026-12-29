import { apiRequest } from '../request';
import type {
  AssetList,
  AssetCatalog,
  TypeChange,
  AssetScope,
  AssetStatus,
  AssetAction,
  AssetPreview,
  AssetDetail,
  AssetSubmission,
  AssetConfig,
  AssetForm,
  RouteKey,
} from '@shared/assets';

const url = '/api/assets';
export const assetApi = {
  types: () => apiRequest<AssetCatalog>({ url: url + '/types', method: 'GET' }),
  changeType: (data: TypeChange) =>
    apiRequest<{ key: string; catalog: AssetCatalog }>({ url: url + '/types', method: 'PUT', data }),
  list: (scope: AssetScope, page: number, keyword: string, status?: AssetStatus) =>
    apiRequest<AssetList>({ url, method: 'GET', params: { page, keyword, scope, status } }),
  preview: (category: AssetForm['category'], buy: boolean) =>
    apiRequest<AssetPreview>({ url: url + '/preview', method: 'POST', data: { category, buy } }),
  settings: (key: RouteKey) => apiRequest<AssetConfig>({ url: url + '/settings/' + key, method: 'GET' }),
  save: (data: AssetConfig) => apiRequest<AssetConfig>({ url: url + '/settings', method: 'PUT', data }),
  submit: (data: AssetSubmission) => apiRequest<AssetDetail>({ url, method: 'POST', data }),
  detail: (id: string) => apiRequest<AssetDetail>({ url: url + '/' + id, method: 'GET' }),
  act: (id: string, data: AssetAction) =>
    apiRequest<AssetDetail>({ url: url + '/' + id + '/act', method: 'POST', data }),
};
