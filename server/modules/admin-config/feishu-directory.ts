import { BadRequestException } from '@nestjs/common';
import type { AuthNPaasService } from '@lark-apaas/fullstack-nestjs-core';
import type { FeishuService } from '../feishu/feishu.service';

export interface DirectoryEntry {
  openDepartmentId: string;
  name: string;
  parentOpenId: string;
  order: number;
  memberCount: number | null;
  leaderState: 'resolved' | 'unset' | 'unavailable' | 'unmapped';
  leaderId: string | null;
  leaderName: string | null;
}

type DepartmentApi = ReturnType<FeishuService['getClient']>['contact']['department'];
type Department = NonNullable<NonNullable<Awaited<ReturnType<DepartmentApi['get']>>['data']>['department']>;
type Node = Department & { open_department_id: string; sub_dept_count?: number };
const params = { user_id_type: 'open_id', department_id_type: 'open_department_id' } as const;
const invalidTree = () => new BadRequestException('飞书返回的部门树不完整或存在重复、循环，请核对组织架构和通讯录可见范围后重试');

// 限制单次同步的请求频率和总量。组织结构读取失败时整次中止，不能拿半棵树做差异对比。
function directoryReader(api: DepartmentApi) {
  let nextCall = 0;
  let requests = 0;
  async function call<T extends { code?: number }>(request: () => Promise<T>): Promise<T> {
    if (++requests > 1000) throw invalidTree();
    const now = Date.now();
    const wait = Math.max(0, nextCall - now);
    nextCall = now + wait + 55;
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    const result = await request();
    if (result.code !== 0) throw new Error('部门读取失败');
    return result;
  }

  async function pages(parentId: string, recursive: boolean) {
    const result: Node[] = [];
    const tokens = new Set<string>();
    let token: string | undefined;
    do {
      const query = { ...params, page_size: 50, fetch_child: recursive, page_token: token };
      const response = recursive
        ? await call(() => api.children({ path: { department_id: parentId }, params: query }))
        : await call(() => api.list({ params: { ...query, parent_department_id: parentId } }));
      const data = response.data;
      if (!data || (!data.items && data.has_more !== false)) throw invalidTree();
      for (const dept of data.items ?? []) {
        if (dept.status?.is_deleted) continue;
        const id = dept.open_department_id;
        if (!id || id === '0' || !dept.name?.trim()) throw invalidTree();
        if (!recursive && dept.parent_department_id && dept.parent_department_id !== parentId) throw invalidTree();
        result.push({
          ...dept, open_department_id: id, name: dept.name.trim(),
          parent_department_id: recursive ? dept.parent_department_id : parentId,
        });
      }
      if (!data.has_more) return result;
      token = data.page_token;
      if (!token || tokens.has(token)) throw invalidTree();
      tokens.add(token);
    } while (token);
    return result;
  }

  async function tree(): Promise<Node[]> {
    let nodes: Node[] = [];
    try {
      nodes = await pages('0', true);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
    }
    // 部分应用无法递归取根节点或看不到父 ID，改用按父级查询。逐层走到叶子，不能只取两层。
    if (!nodes.length || nodes.some(node => !node.parent_department_id)) {
      const found = new Set<string>();
      const queue = ['0'];
      const fallback: Node[] = [];
      while (queue.length) {
        const groups = await Promise.all(queue.splice(0, 5).map(parent => pages(parent, false)));
        for (const child of groups.flat()) {
          if (found.has(child.open_department_id)) throw invalidTree();
          found.add(child.open_department_id);
          if (child.sub_dept_count !== 0) queue.push(child.open_department_id);
          fallback.push(child);
        }
      }
      if (nodes.some(node => !found.has(node.open_department_id))) throw invalidTree();
      nodes = fallback;
    }
    const byId = new Map(nodes.map(node => [node.open_department_id, node]));
    if (!nodes.length || byId.size !== nodes.length) throw invalidTree();
    const verified = new Set(['0']);
    for (const node of nodes) {
      const seen = new Set<string>();
      let id = node.open_department_id;
      while (!verified.has(id)) {
        const row = byId.get(id);
        if (!row || seen.has(id)) throw invalidTree();
        seen.add(id);
        id = row.parent_department_id;
      }
      for (const key of seen) verified.add(key);
    }
    return nodes;
  }

  async function loadLeaders(nodes: Node[]) {
    const missing = nodes.filter(node => !primaryLeader(node) && !hasConflictingLeaders(node));
    for (let offset = 0; offset < missing.length; offset += 20) {
      const batch = missing.slice(offset, offset + 20);
      const departmentIds = batch.map(row => row.open_department_id);
      const response = await call(() => api.batch({ params: { ...params, department_ids: departmentIds } }))
        .catch(() => null);
      const details = new Map<string, Department>();
      for (const row of response?.data?.items ?? []) {
        if (row.open_department_id) details.set(row.open_department_id, row);
      }
      await Promise.all(batch.map(async node => {
        const id = node.open_department_id;
        let detail = details.get(id);
        if (!detail || (!primaryLeader(detail) && !isEmptyLeader(detail) && !hasConflictingLeaders(detail))) {
          const single = await call(() => api.get({ params, path: { department_id: id } })).catch(() => null);
          detail = single?.data?.department;
        }
        if (!detail || detail.open_department_id !== id) return;
        // 两种查询间若发生改名、撤销或调动，不能把新负责人写到过期预览上。
        if (detail.status?.is_deleted || (detail.name && detail.name.trim() !== node.name) ||
            (detail.parent_department_id && detail.parent_department_id !== node.parent_department_id)) {
          throw invalidTree();
        }
        node.leader_user_id = detail.leader_user_id;
        node.leaders = detail.leaders;
      }));
    }
  }
  return { tree, loadLeaders };
}

function hasConflictingLeaders(row: Department) {
  const ids = new Set(row.leaders?.filter(l => l.leaderType === 1).map(l => l.leaderID));
  if (row.leader_user_id) ids.add(row.leader_user_id);
  return ids.size > 1;
}

function primaryLeader(row: Department): string | null {
  if (hasConflictingLeaders(row)) return null;
  if (row.leader_user_id?.startsWith('ou_')) return row.leader_user_id;
  const primary = row.leaders?.filter(leader => leader.leaderType === 1) ?? [];
  return primary.length === 1 && primary[0].leaderID?.startsWith('ou_') ? primary[0].leaderID : null;
}

// 缺失字段可能表示无权读取，不代表部门没有负责人。
function isEmptyLeader(row: Department): boolean {
  return row.leader_user_id === '' && !row.leaders?.length;
}

export async function readDirectory(feishu: FeishuService, auth: AuthNPaasService): Promise<DirectoryEntry[]> {
  const reader = directoryReader(feishu.getClient().contact.department);
  const nodes = await reader.tree().catch((error: unknown) => {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException('读取飞书部门失败，请核对通讯录权限、可见范围或稍后重试');
  });
  await reader.loadLeaders(nodes);
  const ids = [...new Set(nodes.map(primaryLeader).filter((id): id is string => id !== null))];
  const mapped = new Map<string, string | null>();
  const names = new Map<string, string>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    try {
      const result = await auth.getBatchMiaodaUserIdsByOpenIds(batch, { feishuClientId: feishu.getAppId() });
      if (result.length !== batch.length) continue;
      batch.forEach((id, index) => mapped.set(id, result[index] || null));
    } catch {
      continue;
    }
    const users = batch.map(id => mapped.get(id)).filter((id): id is string => Boolean(id));
    if (!users.length) continue;
    try {
      const profiles = await auth.listUsersByIds(users);
      if (profiles.length !== users.length) continue;
      users.forEach((id, index) => {
        const name = profiles[index]?.name;
        if (name?.zh_cn || name?.en_us) names.set(id, name.zh_cn || name.en_us || '');
      });
    } catch {
      // 展示名称不影响已验证的账号映射。
    }
  }
  return nodes.map(node => {
    const open = primaryLeader(node);
    const leaderId = open ? mapped.get(open) ?? null : null;
    return {
      openDepartmentId: node.open_department_id,
      parentOpenId: node.parent_department_id,
      name: node.name,
      order: Number(node.order) || 0,
      memberCount: node.member_count ?? null,
      leaderId, leaderName: leaderId ? names.get(leaderId) ?? null : null,
      leaderState: leaderId ? 'resolved' : open && mapped.has(open) ? 'unmapped'
        : !open && isEmptyLeader(node) ? 'unset' : 'unavailable',
    };
  });
}
