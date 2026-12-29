import type { AuthNPaasService } from '@lark-apaas/fullstack-nestjs-core';
import type { FeishuService } from '../feishu/feishu.service';

export interface Reporting {
  manager?: string;
  head?: string;
  department?: string;
  path?: string[];
  topId?: string;
  highest?: boolean;
  warning?: string;
}

// Only a positive root leader match grants an exemption. Missing fields may mean restricted scopes.
export async function reporting(userId: string, auth: AuthNPaasService, feishu: FeishuService): Promise<Reporting> {
  const result: Reporting = {};
  try {
    const options = { feishuClientId: feishu.getAppId() };
    const [open] = await auth.getBatchOpenIds([userId], options);
    if (!open?.startsWith('ou_')) throw Error();
    const client = feishu.getClient().contact;
    const params = { user_id_type: 'open_id', department_id_type: 'open_department_id' } as const;
    const retry = async <T>(load: () => Promise<T>) => {
      try { return await load(); } catch {
        await new Promise(resolve => setTimeout(resolve, 200));
        return load();
      }
    };
    const response = await retry(() => client.user.get({ params, path: { user_id: open } }));
    const user = response.data?.user;
    if (response.code !== 0 || !user || user.open_id !== open) throw Error();
    const convert = async (id?: string) => {
      if (!id?.startsWith('ou_')) return;
      if (id === open) return userId;
      const [mapped] = await auth.getBatchMiaodaUserIdsByOpenIds([id], options);
      return mapped || undefined;
    };
    const department = async (id: string) => {
      const r = await retry(() => client.department.get({ params, path: { department_id: id } }));
      if (r.code !== 0 || !r.data?.department) throw Error();
      return r.data.department;
    };
    if (!user.leader_user_id || user.leader_user_id === open) {
      const root = await department('0').catch(() => undefined);
      if (root?.leader_user_id === open) return { highest: true };
    } else result.manager = await convert(user.leader_user_id);
    const ids = user.department_ids ?? [];
    const primary = user.orders?.find(o => o.is_primary_dept)?.department_id;
    let id = ids.length === 1 ? ids[0] : primary && ids.includes(primary) ? primary : undefined;
    result.path = [];
    const seen = new Set<string>();
    while (id && id !== '0' && !seen.has(id) && seen.size < 20) {
      seen.add(id);
      result.path.push(id);
      const dept = await department(id);
      if (dept.parent_department_id === '0') {
        result.topId = id;
        result.department = dept.name;
        result.head = await convert(dept.leader_user_id);
        break;
      }
      id = dept.parent_department_id;
    }
    if (!result.manager) result.warning = '未获取直属上级，请核对飞书上级关系';
    else if (!result.head) result.warning = !result.path.length ? '无法确定飞书主部门（所属部门数 ' + ids.length + '）'
      : !result.topId ? '上级部门链不完整，已查 ' + result.path.length + ' 层'
      : (result.department ?? '一级部门') + '：负责人未设置或账号未映射';
  } catch {
    result.warning = '飞书组织关系查询失败，请核对应用通讯录权限和可见范围';
  }
  return result;
}

export function businessSteps(userId: string, org: Reporting, fixed: {name: string; id: string}[]) {
  const seen = new Set<string>();
  return [
    { name: '直属上级审批', id: org.manager },
    { name: '一级部门负责人审批', id: org.head },
    ...fixed,
  ].map(({name, id}, index) => {
    let reason: string | undefined;
    if (org.highest) reason = '最高层级，免业务审批';
    else if (id === userId && index === 0) id = undefined;
    else if (id === userId) reason = '审批人为提交人本人';
    else if (id && seen.has(id)) reason = '与前序审批人重复';
    if (id) seen.add(id);
    return { name, id: org.highest ? userId : id, reason };
  });
}
