import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import {
  ASSET_ACTIONS,
  ASSET_PURPOSES,
  chinaDay,
  assetTotal,
  stepLabels,
  type AssetForm,
} from '@shared/assets';

const user = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/, '请选择有效的飞书成员');
const text = (length: number) => z.string().trim().min(1, '请填写必填项').max(length);
const version = z.int().min(0);
const cc = z.record(
  z.string().regex(/^(start|manager|head|check|extra[0-4]|execute|accept)$/),
  z
    .array(user)
    .max(10, '每个节点最多选择 10 位抄送人')
    .transform((ids) => [...new Set(ids)]),
);
const files = z
  .array(
    z.object({
      name: text(255),
      size: z
        .int()
        .min(0)
        .max(50 * 1024 * 1024),
      url: z
        .string()
        .max(4096)
        .refine(
          (value) =>
            /^\/(?![\/\\])[^\s\\]+$/.test(value) || /^https:\/\/[\w.-]+(?:\/[^\s\\]*)?$/i.test(value),
          '附件地址无效',
        ),
    }),
  )
  .max(10);
const category = text(40).refine((c) => !/[，,、\n]/.test(c), '单个品类不能包含分隔符');
export const routeId = z
  .string()
  .regex(/^(?:(?:it|admin)_(?:buy|stock)|at_[a-f0-9]{20})$/, '无效的流程类型');
export const typeSchema = z.object({
  key: routeId.optional(),
  version,
  name: text(40),
  buy: z.boolean(),
  review: text(40),
  enabled: z.boolean(),
  transfer: z.boolean(),
  categories: z
    .array(category)
    .min(1, '请至少选择一个品类')
    .max(50)
    .transform((c) => [...new Set(c)]),
});
const formSchema = z
  .object({
    departmentId: z.uuid(),
    category,
    purpose: z.enum(ASSET_PURPOSES),
    oldAsset: z.string().trim().max(50),
    returnDate: z.string().max(10),
    urgent: z.boolean(),
    due: z.iso.date(),
    buy: z.boolean(),
    items: z
      .array(
        z.object({
          name: text(100),
          model: text(120),
          quantity: z.int().min(1).max(9999),
          unit: text(8),
          cents: z.int().positive().max(9999999999).nullable(),
        }),
      )
      .min(1)
      .max(30),
    reason: text(500),
    link: z.string().trim().max(1500),
    attachments: files,
  })
  .transform(
    (data): AssetForm => ({
      ...data,
      link: data.buy ? data.link : '',
      oldAsset: data.purpose === '以旧换新' ? data.oldAsset : '',
      returnDate: data.purpose === '临时借用' ? data.returnDate : '',
      items: data.items.map((line) => ({ ...line, cents: data.buy ? line.cents : null })),
    }),
  )
  .superRefine((data, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (data.due < chinaDay()) fail('期望日期不能早于今天');
    if (data.purpose === '以旧换新' && !data.oldAsset) fail('请填写原资产编号');
    if (
      data.purpose === '临时借用' &&
      (!z.iso.date().safeParse(data.returnDate).success || data.returnDate < data.due)
    )
      fail('归还时间不能早于领用时间');
    if (data.buy && data.items.some((line) => !line.cents)) fail('请填写每项预估单价');
    if (data.link && !z.url({ protocol: /^https?$/ }).safeParse(data.link).success)
      fail('请输入有效的采购链接');
    if (assetTotal(data) > 9999999999) fail('总预算须小于一亿元');
  });
export const submitSchema = z.object({
  requestKey: z.uuid(),
  version,
  catalogVersion: version.default(0),
  form: formSchema,
  cc,
});
export const previewSchema = z.object({ category, buy: z.boolean() });
export const configSchema = z
  .object({
    key: routeId,
    version,
    settings: z.object({
      reviewer: user.nullable(),
      executor: user.nullable(),
      extra: z.array(z.object({ name: text(40), user })).max(5),
      cc,
    }),
  })
  .refine(
    (data) =>
      Object.keys(data.settings.cc).every((id) =>
        stepLabels({ buy: true, review: '' }, data.settings.extra).some((s) => s.key === id),
      ),
    '配置中存在已移除的抄送节点',
  );
export const actionSchema = z.object({
  version: z.int().positive(),
  action: z.enum(ASSET_ACTIONS),
  note: z.string().trim().max(500),
  user: user.optional(),
  amount: z.int().positive().max(9999999999).optional(),
  receipts: files.optional(),
});
export const querySchema = z.object({
  scope: z.enum(['mine', 'todo', 'copied', 'involved', 'all', 'assign']).default('mine'),
  keyword: z.string().trim().max(80).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z
    .enum(['approval', 'assign', 'execute', 'accept', 'closed', 'cancelled', 'rejected'])
    .optional(),
});
export function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new BadRequestException(
      /[\u4e00-\u9fff]/.test(issue.message)
        ? issue.message
        : '请检查必填项、日期、明细数量、金额和附件格式',
    );
  }
  return result.data;
}
