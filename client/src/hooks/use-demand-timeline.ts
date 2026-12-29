import { useQuery } from '@tanstack/react-query';
import { fetchDemandTimeline } from '@client/src/api/demands';
import type { DemandTimelineItem, DemandTimelineQuery } from '@shared/api.interface';

export function useDemandTimeline(query: DemandTimelineQuery, enabled = true) {
  return useQuery<DemandTimelineItem[]>({
    queryKey: ['demandTimeline', query],
    queryFn: () => fetchDemandTimeline(query),
    enabled,
  });
}
