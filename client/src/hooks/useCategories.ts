import { useQuery } from '@tanstack/react-query';
import { getCategories } from '@client/src/api/admin-config';
import { filterVisibleCategories } from '@client/src/utils/category-tree';
import type { DemandCategory } from '@shared/api.interface';

/** 需求分类列表（表单与筛选共用），仅取启用项（小类需父级也启用） */
export function useEnabledCategories() {
  return useQuery<DemandCategory[]>({
    queryKey: ['categories', 'enabled'],
    queryFn: async () => {
      const all = await getCategories();
      return filterVisibleCategories(all);
    },
  });
}
