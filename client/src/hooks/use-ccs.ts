import { useQuery } from '@tanstack/react-query';
import { fetchCcInbox } from '@client/src/api/ccs';

export const CC_INBOX_PAGE_SIZE = 20;

/** 抄送收件箱分页查询 */
export function useCcInbox(page: number) {
  return useQuery({
    queryKey: ['cc-inbox', page],
    queryFn: () =>
      fetchCcInbox({ page, pageSize: CC_INBOX_PAGE_SIZE }),
  });
}
