import {
  ARCHIVABLE_STATUSES,
  isDemandStatus,
  type DemandStatus,
} from '@shared/api.interface';
import { isAdminRoles } from './demand-visibility';

/** 提交人本人可编辑的状态（审批中 / 待指派审批 / 部门驳回） */
export const EDITABLE_STATUSES: DemandStatus[] = [
  'new',
  'pending_assignment',
  'rejected',
];

export interface DemandPermissionInput {
  /** 需求提交人 userId */
  submitterId: string;
  /** 需求当前状态（数据库字符串） */
  status: string;
  /** 需求是否已归档 */
  archived: boolean;
  /** 当前查看人 userId */
  viewerId: string;
  /** 当前查看人平台角色（canArchive 需要 admin/super_admin） */
  viewerRoles?: string[];
}

export interface DemandPermissions {
  canEdit: boolean;
  canDelete: boolean;
  canArchive: boolean;
}

/**
 * 需求台账行权限口径（demands 模块与 approvals 模块共用，保证两处一致）：
 * - canEdit：提交人本人且未归档，状态在可编辑集合内
 * - canDelete：admin+super_admin（任意状态含已归档，不限提交人；删除后进回收站）
 * - canArchive：admin+super_admin 且状态为已完结（不限提交人本人）
 */
export function computeDemandPermissions(
  input: DemandPermissionInput,
): DemandPermissions {
  const status: DemandStatus | null = isDemandStatus(input.status)
    ? input.status
    : null;
  const isOwn: boolean = input.submitterId === input.viewerId && !input.archived;
  return {
    canEdit: isOwn && status !== null && EDITABLE_STATUSES.includes(status),
    canDelete: isAdminRoles(input.viewerRoles),
    canArchive:
      isAdminRoles(input.viewerRoles) &&
      status !== null &&
      ARCHIVABLE_STATUSES.includes(status),
  };
}
