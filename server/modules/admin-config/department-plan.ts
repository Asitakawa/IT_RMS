import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { FeishuSyncDepartmentPreview, FeishuSyncPreviewResult } from '@shared/api.interface';
import type { DirectoryEntry } from './feishu-directory';
import type { departments, deptLeaders } from '@server/database/schema';

type Department = typeof departments.$inferSelect;
type Leader = typeof deptLeaders.$inferSelect;
type Item = FeishuSyncDepartmentPreview;
export interface Operation {
  item: Item;
  existing?: Department;
  leader?: Leader;
  sortOrder: number;
}

function pathsFor(directory: DirectoryEntry[]) {
  const byOpen = new Map(directory.map(d => [d.openDepartmentId, d]));
  if (!directory.length || byOpen.size !== directory.length) {
    throw new BadRequestException('部门列表为空或包含重复标识，请刷新预览并核对飞书可见范围');
  }
  const paths = new Map<string, DirectoryEntry[]>();
  for (const d of directory) {
    const path = [d];
    const seen = new Set([d.openDepartmentId]);
    let parent = d.parentOpenId;
    while (parent !== '0') {
      const segment = byOpen.get(parent);
      if (!segment || seen.has(parent)) {
        throw new BadRequestException('飞书部门存在上级缺失或循环引用，已停止同步，请核对通讯录范围');
      }
      seen.add(parent);
      path.unshift(segment);
      parent = segment.parentOpenId;
    }
    paths.set(d.openDepartmentId, path);
  }
  return paths;
}

/** 纯预览与事务内重算使用同一算法。只在明确的父路径内绑定旧记录，改名和调动必须有飞书 ID。 */
export function departmentPlan(operator: string, directory: DirectoryEntry[], rows: Department[], leaders: Leader[]) {
  const paths = pathsFor(directory);
  const byId = new Map(rows.map(r => [r.id, r]));
  const byOpen = new Map(rows.filter(r => r.openDepartmentId).map(r => [r.openDepartmentId, r]));
  const byLeader = new Map(leaders.map(l => [l.departmentId, l]));
  const oldPath = (row: Department) => row.parentId === null ? row.name :
    `${byId.get(row.parentId)?.name ?? '未知上级'} / ${row.name}`;
  const pathOf = (path: DirectoryEntry[]) => path.map(d => d.name).join(' / ');
  const mapped = [...paths.values()].filter(p => p.length <= 2).map(p => p[p.length - 1])
    .sort((a, b) => Number(a.parentOpenId !== '0') - Number(b.parentOpenId !== '0')
      || a.parentOpenId.localeCompare(b.parentOpenId) || a.order - b.order
      || a.openDepartmentId.localeCompare(b.openDepartmentId));
  const deepMerged = [...paths.values()].filter(path => path.length > 2)
    .map(path => `${pathOf(path)} → ${pathOf(path.slice(0, 2))}`).sort();
  const targetCount = new Map<string, number>();
  const keyOf = (d: DirectoryEntry) => JSON.stringify([d.parentOpenId, d.name.trim()]);
  for (const d of mapped) targetCount.set(keyOf(d), (targetCount.get(keyOf(d)) ?? 0) + 1);

  const operations = new Map<string, Operation>();
  const matched = new Set<string>();
  const orders = new Map<string, number>();
  for (const d of mapped) {
    const root = d.parentOpenId === '0';
    const parent = root ? undefined : operations.get(d.parentOpenId);
    const parentId = root ? null : parent?.existing?.id;
    const name = d.name.trim();
    const samePath = parentId === undefined ? [] : rows.filter(r =>
      r.parentId === parentId && r.name.trim() === name);
    const linked = byOpen.get(d.openDepartmentId);
    const candidate = samePath.length === 1 && !samePath[0].openDepartmentId ? samePath[0] : undefined;
    const existing = linked ?? candidate;
    const leader = existing ? byLeader.get(existing.id) : undefined;
    const renamed = linked && linked.name !== name;
    const moved = linked && linked.parentId !== parentId;
    let reason: string | null = null;
    if (!name || name.length > 100 || !d.openDepartmentId || d.openDepartmentId.length > 100) {
      reason = '飞书部门名称或标识不符合要求';
    } else if (!root && (!parent || parent.item.action === 'skip')) {
      reason = '上级部门尚未匹配，需先解决上级冲突';
    } else if ((targetCount.get(keyOf(d)) ?? 0) > 1 || samePath.length > 1) {
      reason = '同一上级下有多个同名部门，无法唯一匹配';
    } else if (samePath.length && samePath[0].id !== existing?.id) {
      reason = '目标位置已有同名部门，不能覆盖其他飞书标识或合并记录';
    } else if (existing && !existing.enabled) {
      reason = '本地部门已停用，请确认是否恢复后再同步';
    } else if (existing && !root && rows.some(row => row.parentId === existing.id)) {
      reason = '该部门仍有下级，不能直接改为二级部门';
    } else if (!existing && rows.some(r => !r.openDepartmentId && r.name.trim() === name)) {
      reason = '其他路径存在未绑定的同名部门，请先核对归属';
    }
    if (existing && (linked || !reason)) matched.add(existing.id);
    const action: Item['action'] = reason ? 'skip' : !existing ? 'create' : !linked ? 'bind'
      : renamed && moved ? 'rename_move' : renamed ? 'rename' : moved ? 'move' : 'keep';
    const leaderReason = reason ? '部门未匹配，保留现有负责人'
      : d.leaderState === 'unavailable' ? '飞书未返回负责人信息，保留原配置'
      : d.leaderState === 'unset' ? '飞书未设置负责人，保留原配置'
      : d.leaderState === 'unmapped' || !d.leaderId ? '负责人账号无法映射，保留原配置'
      : leader && !leader.enabled ? '本地负责人配置已停用，需手动核对' : null;
    const sortOrder = (orders.get(d.parentOpenId) ?? 0) + 10;
    orders.set(d.parentOpenId, sortOrder);
    const item: Item = {
      openDepartmentId: d.openDepartmentId, name, action, skipReason: reason,
      level: root ? 1 : 2, parentName: parent?.item.name ?? null, parentOpenId: root ? null : d.parentOpenId,
      feishuPath: pathOf(paths.get(d.openDepartmentId) ?? [d]),
      currentPath: existing ? oldPath(existing) : null, memberCount: d.memberCount,
      dependsOn: parent && !['keep', 'skip'].includes(parent.item.action) && !reason ? [d.parentOpenId] : [],
      currentLeaderUserId: leader?.leaderUser ?? null,
      leaderState: d.leaderState,
      leader: d.leaderId || d.leaderName ? { name: d.leaderName, email: null, miaodaUserId: d.leaderId } : null,
      leaderAction: leaderReason ? 'skip' : leader?.leaderUser === d.leaderId ? 'keep' : 'set',
      leaderSkipReason: leaderReason,
    };
    operations.set(d.openDepartmentId, { item, existing, leader, sortOrder });
  }
  const items = [...operations.values()].map(op => op.item);
  const count = (action: Item['action']) => items.filter(item => item.action === action).length;
  const countLeader = (action: Item['leaderAction']) => items.filter(item => item.leaderAction === action).length;
  const ordered = <T extends { id: string }>(list: T[]) => [...list].sort((a,b) => a.id.localeCompare(b.id));
  // 不使用随机新记录 ID、预览时间、成员人数和显示姓名作版本。所有将写入的目标、来源与负责人按稳定顺序比较。
  const version = createHash('sha256').update(JSON.stringify([
    operator, ordered(rows).map(r => [r.id,r.name,r.parentId,r.openDepartmentId,r.enabled,r.sortOrder,r.updatedAt]),
    ordered(leaders).map(l => [l.id,l.departmentId,l.leaderUser,l.enabled,l.updatedAt]),
    items.map(i => [i.openDepartmentId,i.name,i.parentOpenId,i.action,i.leaderState,i.leaderAction,i.leader?.miaodaUserId]),
    deepMerged,
  ])).digest('hex');
  const preview: FeishuSyncPreviewResult = {
    version, companyName: '', departments: items, deepMerged,
    existingOnly: rows.filter(row => !matched.has(row.id)).map(oldPath).sort(),
    stats: {
      feishuCount: items.length, create: count('create'), bind: count('bind'), rename: count('rename'),
      move: count('move'), rename_move: count('rename_move'), keep: count('keep'), skip: count('skip'),
      update: count('bind') + count('rename') + count('move') + count('rename_move'),
      leaderSet: countLeader('set'), leaderSkip: countLeader('skip'), leaderKeep: countLeader('keep'),
    },
    fetchedAt: new Date().toISOString(),
  };
  return { operations, preview };
}
