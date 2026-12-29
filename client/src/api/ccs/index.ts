import { apiRequest } from '../request';
import type { CcInboxResult } from '@shared/api.interface';

export interface FetchCcInboxParams {
  page?: number;
  pageSize?: number;
}

/** 抄送收件箱：当前用户作为收件人（抄送或@提及）的消息归总 */
export function fetchCcInbox(
  params: FetchCcInboxParams,
): Promise<CcInboxResult> {
  return apiRequest<CcInboxResult>({
    url: '/api/ccs/mine',
    method: 'GET',
    params: { page: params.page, pageSize: params.pageSize },
  });
}
