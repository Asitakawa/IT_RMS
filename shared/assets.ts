import type { Attachment } from './api.interface';

export const ASSET_PURPOSES = ['新增领用', '以旧换新', '临时借用', '设备升级'] as const;
export type RouteKey = string;
export type AssetType = {
  key: RouteKey;
  name: string;
  buy: boolean;
  categories: string[];
  review: string;
  enabled: boolean;
};
export type AssetCatalog = { version: number; types: AssetType[] };
export type TypeChange = Omit<AssetType, 'key'> & { key?: string; version: number; transfer: boolean };
export const DEFAULT_TYPES: AssetType[] = [
  {
    key: 'it_buy',
    name: '电子设备及配件 · 采购',
    categories: ['办公电子设备', '电脑及周边配件'],
    buy: true,
    review: 'IT 资产审核',
    enabled: true,
  },
  {
    key: 'it_stock',
    name: '电子设备及配件 · 库存',
    categories: ['办公电子设备', '电脑及周边配件'],
    buy: false,
    review: 'IT 资产审核',
    enabled: true,
  },
  {
    key: 'admin_buy',
    name: '家具及其他 · 采购',
    categories: ['办公家具', '其他资产'],
    buy: true,
    review: '行政资产审核',
    enabled: true,
  },
  {
    key: 'admin_stock',
    name: '家具及其他 · 库存',
    categories: ['办公家具', '其他资产'],
    buy: false,
    review: '行政资产审核',
    enabled: true,
  },
];
export function routeFor(types: AssetType[], form: Pick<AssetForm, 'category' | 'buy'>) {
  return types.find((t) => t.enabled && t.buy === form.buy && t.categories.includes(form.category));
}
export function overlaps(types: AssetType[], change: Omit<TypeChange, 'version' | 'transfer'>) {
  return types.filter(
    (t) =>
      t.enabled &&
      change.enabled &&
      t.key !== change.key &&
      t.buy === change.buy &&
      t.categories.some((c) => change.categories.includes(c)),
  );
}
export type AssetLine = {
  name: string;
  model: string;
  quantity: number;
  unit: string;
  cents: number | null;
};
export type AssetForm = {
  departmentId: string;
  category: string;
  purpose: (typeof ASSET_PURPOSES)[number];
  oldAsset: string;
  returnDate: string;
  urgent: boolean;
  due: string;
  buy: boolean;
  items: AssetLine[];
  reason: string;
  link: string;
  attachments: Attachment[];
};
export type AssetSettings = {
  reviewer: string | null;
  executor: string | null;
  extra: { name: string; user: string }[];
  cc: Record<string, string[]>;
};
export type AssetConfig = { key: RouteKey; version: number; settings: AssetSettings };
export const emptySettings = (): AssetSettings => ({
  reviewer: null,
  executor: null,
  extra: [],
  cc: {},
});
export const assetTotal = (form: AssetForm) =>
  form.buy ? form.items.reduce((v, line) => v + line.quantity * (line.cents ?? 0), 0) : 0;
export const yuan = (cents: number) =>
  '¥' + (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function parseCents(value: string): number | null {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, part = ''] = value.split('.');
  return Number(whole) * 100 + Number(part.padEnd(2, '0'));
}
export const chinaDay = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
export const assetNo = (id: string) => 'ZC-' + id.replace(/-/g, '').slice(0, 12).toUpperCase();
export type AssetStep = {
  key: string;
  title: string;
  kind: 'start' | 'approval' | 'execute' | 'accept';
  user: string | null;
  skip?: string;
  cc: string[];
};
export type AssetPreview = {
  typeKey: string;
  typeName: string;
  catalogVersion: number;
  steps: AssetStep[];
  version: number;
  warning?: string;
  viewer: string;
  live: boolean;
};
export const ASSET_STATUS = {
  approval: '审批中',
  assign: '待指派',
  execute: '待执行',
  accept: '待验收',
  closed: '已完成',
  rejected: '已驳回',
  cancelled: '已撤回',
} as const;
export type AssetStatus = keyof typeof ASSET_STATUS;
export type AssetEvent = {
  at: string;
  by: string;
  step: string;
  result: string;
  note: string;
  cc: string[];
  amount?: number;
  assignedTo?: string;
  receipts?: Attachment[];
};
export type AssetWorkflow = {
  typeKey?: string;
  typeName?: string;
  catalogVersion?: number;
  steps: AssetStep[];
  current: number;
  history: AssetEvent[];
  routeVersion: number;
  department: string;
  total: number;
};
export type AssetRequest = {
  id: string;
  applicant: string;
  handler: string | null;
  status: AssetStatus;
  version: number;
  form: AssetForm;
  workflow: AssetWorkflow;
  participants: string[];
  copied: string[];
  createdAt: string;
  updatedAt: string;
};
export type AssetDetail = AssetRequest & {
  viewer: string;
  admin: boolean;
  live: boolean;
  delivery?: string;
};
export type AssetListItem = Pick<
  AssetRequest,
  'id' | 'applicant' | 'handler' | 'status' | 'updatedAt'
> & {
  title: string;
  department: string;
  total: number;
  buy: boolean;
  stage: string;
  count: number;
  urgent: boolean;
};
export const ASSET_ACTIONS = [
  'approve',
  'reject',
  'assign',
  'execute',
  'accept',
  'return',
  'cancel',
  'receipt',
] as const;
export type AssetAction = {
  action: (typeof ASSET_ACTIONS)[number];
  version: number;
  note: string;
  user?: string;
  amount?: number;
  receipts?: Attachment[];
};
export type AssetSubmission = {
  catalogVersion: number;
  requestKey: string;
  version: number;
  form: AssetForm;
  cc: Record<string, string[]>;
};
export type AssetScope = 'mine' | 'todo' | 'copied' | 'involved' | 'all' | 'assign';
export type AssetList = { items: AssetListItem[]; total: number; viewer: string; live: boolean };
export function stepLabels(type: Pick<AssetType, 'buy' | 'review'>, extra: AssetSettings['extra']) {
  const { buy } = type;
  return [
    { key: 'start', title: '发起申请' },
    { key: 'manager', title: '直属上级审批' },
    { key: 'head', title: '一级部门负责人审批' },
    { key: 'check', title: type.review },
    ...extra.map((item, i) => ({ key: 'extra' + i, title: item.name || '自定义审批' })),
    { key: 'execute', title: buy ? '采购执行' : '库存调拨' },
    { key: 'accept', title: buy ? '到货验收' : '领用确认' },
  ];
}
