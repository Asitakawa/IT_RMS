import type { DemandCategory } from '@shared/api.interface';

export interface CategoryTreeNode {
  category: DemandCategory;
  children: DemandCategory[];
}

export function buildCategoryTree(categories: DemandCategory[]): CategoryTreeNode[] {
  const byParent = new Map<string, DemandCategory[]>();
  for (const category of categories) {
    if (category.parentId === null) continue;
    byParent.set(category.parentId, [...(byParent.get(category.parentId) ?? []), category]);
  }
  return categories
    .filter((category: DemandCategory) => category.parentId === null)
    .map((category: DemandCategory) => ({
      category,
      children: (byParent.get(category.id) ?? []).sort(
        (a: DemandCategory, b: DemandCategory) => a.sortOrder - b.sortOrder,
      ),
    }));
}

/** 表单/筛选用可见平铺：启用大类 + 父级启用且自身启用的小类 */
export function filterVisibleCategories(categories: DemandCategory[]): DemandCategory[] {
  const enabledById = new Map<string, boolean>();
  for (const category of categories) {
    enabledById.set(category.id, category.enabled);
  }
  return categories.filter((category: DemandCategory) => {
    if (category.parentId === null) return category.enabled;
    return category.enabled && enabledById.get(category.parentId) === true;
  });
}
