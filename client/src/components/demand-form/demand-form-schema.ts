import { z } from 'zod';
import { DEMAND_PRIORITIES } from '@shared/api.interface';

export const demandFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, '标题至少 2 个字')
    .max(100, '标题最多 100 个字'),
  description: z
    .string()
    .trim()
    .min(10, '请至少填写 10 个字，说明需求背景与期望效果')
    .max(2000, '描述最多 2000 个字'),
  categoryId: z.string().min(1, '请选择需求大类与小类'),
  priority: z.enum(DEMAND_PRIORITIES),
  expectedDate: z.string().nullable(),
  /** 所属部门 id：需选到具体小类/大类，同名小类靠 id 区分 */
  departmentId: z.uuid('请选择所属部门'),
});

export type DemandFormValues = z.infer<typeof demandFormSchema>;
