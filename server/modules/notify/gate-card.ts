import type { DemandNotificationParams, NotificationTriggerKey } from './notify.service';

const previewHost = process.env.APP_PREVIEW_HOST?.trim();
const appPath = process.env.APP_BASE_PATH?.trim() || '/';

export function detailUrl({ origin, linkPath }: DemandNotificationParams): string | null {
  if (!origin || !linkPath || !/^\/(?:todos|approvals|ccs|demands|(?:(?:manage\/)?demands|assets)\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})?$/iu.test(linkPath)) return null;
  try {
    const site = new URL(origin);
    if (site.protocol !== 'https:' || site.username || site.password || site.port) return null;
    if ((!previewHost || site.hostname !== previewHost) && !/\.(?:feishuapp\.com|feishu\.cn)$/iu.test(site.hostname)) return null;
    const base = (process.env.CLIENT_BASE_PATH ?? '').replace(/\/+$/u, '') || appPath;
    return site.origin + base + linkPath;
  } catch {
    return null;
  }
}

const plain = (content: string) => ({ tag: 'plain_text', content });
const row = (value: string) => ({ tag: 'div', text: plain(value) });
const hint = (value: string) => ({ tag: 'note', elements: [plain(value)] });
const clip = (value: string, length: number) => {
  const chars = Array.from(value.trim());
  return chars.length > length ? chars.slice(0, length).join('') + '…' : value.trim();
};
const button = (label: string, url: string, type = 'default') =>
  ({ tag: 'button', type, text: plain(label), url });

type CardKey = NotificationTriggerKey | 'test_self';
function color(key: CardKey) {
  switch (key) {
    case 'daily_digest': return 'purple';
    case 'demand_rejected': case 'demand_cancelled': return 'red';
    case 'demand_closed': case 'demand_approved_to_evaluate': return 'green';
    case 'demand_submitted': case 'demand_first_approver_assigned':
    case 'approval_node_forward': case 'approval_task_transferred':
    case 'demand_to_acceptance': return 'orange';
    default: return 'blue';
  }
}

// 业务文本一律使用 plain_text，链接只从受控的站内路径构造。
export function buildGateCard(key: CardKey, params: DemandNotificationParams) {
  const elements: object[] = [];
  const daily = key === 'daily_digest';
  const summary = [params.demandNo, params.statusText].filter(Boolean).join('   ·   ');
  if (summary) elements.push(hint(summary));
  if (params.demandTitle?.trim()) elements.push(row(clip(params.demandTitle, 120)));
  if (params.description?.trim() && params.description.trim() !== params.demandTitle?.trim()) {
    elements.push(hint(clip(params.description.replace(/\s+/gu, ' '), 100)));
  }
  const items = (params.fields ?? []).filter(field => field.value?.trim());
  const task = items.find(field => field.label === '任务名称');
  if (task && task.value?.trim() !== params.demandTitle?.trim()) {
    elements.push({ tag: 'hr' }, hint('任务名称'), row(clip(task.value!, 150)));
  }
  const fields = items.filter(field => field !== task).map(field => ({
    is_short: (field.value?.length ?? 0) < 28,
    text: plain(field.label + '\n' + clip(field.value!, 360)),
  }));
  for (let i = 0; i < fields.length; i += 8) {
    elements.push({ tag: 'div', fields: fields.slice(i, i + 8) });
  }
  if (params.note?.trim()) {
    if (elements.length && !daily) elements.push({ tag: 'hr' });
    elements.push(row(clip(params.note, 1400)));
  }
  if (daily) {
    for (const item of (params.todos ?? []).slice(0, 5)) {
      const url = detailUrl({ ...params, linkPath: '/demands/' + item.id });
      elements.push({ tag: 'hr' }, {
        ...row(clip(item.title, 50) + '\n' + item.no + '  ·  ' + item.stage +
          (item.launch ? '  ·  ' + item.launch + ' 上线' : '')),
        ...(url ? { extra: button('查看详情', url) } : {}),
      });
    }
    if ((params.total ?? 0) > 5) elements.push(hint('另有 ' + (params.total! - 5) + ' 条，请打开全部待办查看。'));
  }
  const copied = params.copiedDemands ?? [];
  for (const item of copied.slice(0, 5)) {
    const itemUrl = detailUrl({ ...params, linkPath: '/demands/' + item.id });
    elements.push({ tag: 'hr' }, {
      ...row(clip(item.title, 60) + '\n' + item.no + '  ·  ' + item.stage),
      ...(itemUrl ? { extra: button('查看详情', itemUrl) } : {}),
    });
  }
  if (copied.length > 5) elements.push(hint(`还有 ${copied.length - 5} 条，请到「抄送我」查看。`));
  const url = detailUrl(params);
  if (url) {
    const label = params.linkPath === '/ccs' ? '打开抄送我' :
      key === 'asset_progress' ? '查看资产申请' : daily ? '查看全部待办' : params.linkPath === '/' ? '打开登机口' : '查看需求详情';
    elements.push({ tag: 'action', actions: [button(label, url, 'primary')] });
  }
  if (!elements.length) elements.push(row('请在登机口查看最新进展。'));
  return {
    config: { wide_screen_mode: true, enable_forward: false },
    header: { template: color(key), title: plain(params.title) },
    elements,
  };
}
