import { apiRequest } from '../request';
import type {
  AnalyticsDashboardQuery,
  AnalyticsDashboardResult,
} from '@shared/api.interface';
import { API_PATHS } from '@shared/api.interface';

export function getAnalyticsDashboard(
  query: AnalyticsDashboardQuery = {},
): Promise<AnalyticsDashboardResult> {
  return apiRequest<AnalyticsDashboardResult>({
    url: API_PATHS.analyticsDashboard,
    method: 'GET',
    params: query,
  });
}
