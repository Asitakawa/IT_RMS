import {
  isClosureMaterialCategory,
  type ClosureMaterial,
} from '@shared/api.interface';

/** 归一化 jsonb 读出的结项材料数组：剔除结构不合法的条目 */
export function normalizeClosureMaterials(value: unknown): ClosureMaterial[] {
  if (!Array.isArray(value)) return [];
  return value.reduce((acc: ClosureMaterial[], item: unknown) => {
    if (typeof item !== 'object' || item === null) return acc;
    if (!('category' in item) || !('name' in item) || !('url' in item) || !('size' in item)) {
      return acc;
    }
    const { category, name, url, size } = item;
    if (
      typeof category !== 'string' ||
      !isClosureMaterialCategory(category) ||
      typeof name !== 'string' ||
      typeof url !== 'string' ||
      typeof size !== 'number'
    ) {
      return acc;
    }
    acc.push({ category, name, url, size });
    return acc;
  }, []);
}
