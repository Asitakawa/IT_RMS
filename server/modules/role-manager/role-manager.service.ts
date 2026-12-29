import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuthorizationSDK } from '@lark-apaas/fullstack-nestjs-core';
import type { ForceRoleDTO } from '@lark-apaas/fullstack-nestjs-core';
import type { ManagedRole, RoleMemberUser, RoleMembersMutation } from '@shared/api.interface';

/** 受管角色：超级管理员、管理员；平台其余角色不对外暴露 */
export const MANAGED_ROLE_IDS: readonly string[] = ['super_admin', 'admin'];
/** 超级管理员角色标识（防呆：至少保留一名用户） */
export const SUPER_ADMIN_ROLE_ID = 'super_admin';

/** 角色展示顺序：超级管理员在前 */
const MANAGED_ROLE_RANK: Record<string, number> = {
  super_admin: 0,
  admin: 1,
};

const isManagedRoleID = (bizID: string | undefined): boolean =>
  typeof bizID === 'string' && MANAGED_ROLE_IDS.includes(bizID);

/** 平台角色 → 前端展示用的受管角色 */
const toManagedRole = (role: ForceRoleDTO): ManagedRole => {
  const memberUsers = role.roleMembers?.userList ?? [];
  const users: RoleMemberUser[] = memberUsers.map((member): RoleMemberUser => ({
    userID: member.userID ?? '',
    name: member.name?.zh_cn ?? member.name?.en_us ?? '',
    avatar: member.avatar ?? '',
  }));
  return {
    bizID: role.bizID ?? '',
    name: role.name ?? '',
    description: role.description ?? '',
    users: users.filter((user: RoleMemberUser): boolean => user.userID.length > 0),
  };
};

@Injectable()
export class RoleManagerService {
  private readonly logger = new Logger(RoleManagerService.name);

  constructor(private readonly authzSDK: AuthorizationSDK) {}

  /** 读取受管两个角色及各自成员 */
  async listManagedRoles(): Promise<ManagedRole[]> {
    const roles: ForceRoleDTO[] = await this.authzSDK.roles.list({ needMember: true });
    const managed: ForceRoleDTO[] = roles.filter((role: ForceRoleDTO): boolean =>
      isManagedRoleID(role.bizID),
    );
    managed.sort((a: ForceRoleDTO, b: ForceRoleDTO): number => {
      const rankA = MANAGED_ROLE_RANK[a.bizID ?? ''] ?? Number.MAX_SAFE_INTEGER;
      const rankB = MANAGED_ROLE_RANK[b.bizID ?? ''] ?? Number.MAX_SAFE_INTEGER;
      return rankA - rankB;
    });
    return managed.map((role: ForceRoleDTO): ManagedRole => toManagedRole(role));
  }

  /** 追加角色用户成员 */
  async addMembers(bizID: string, mutation: RoleMembersMutation): Promise<void> {
    this.assertManagedRole(bizID);
    const userList = mutation.members.userList;
    if (userList.length === 0) {
      throw new BadRequestException('请至少选择一名用户');
    }
    await this.authzSDK.members.add(bizID, { members: { userList } });
    this.logger.log(`角色 ${bizID} 新增 ${userList.length} 名用户成员`);
  }

  /** 移除角色用户成员（超级管理员至少保留一名） */
  async removeMembers(bizID: string, mutation: RoleMembersMutation): Promise<void> {
    this.assertManagedRole(bizID);
    const userList = mutation.members.userList;
    if (userList.length === 0) {
      throw new BadRequestException('请至少选择一名用户');
    }
    if (bizID === SUPER_ADMIN_ROLE_ID) {
      await this.assertSuperAdminRemains(userList);
    }
    await this.authzSDK.members.remove(bizID, { members: { userList } });
    this.logger.log(`角色 ${bizID} 移除 ${userList.length} 名用户成员`);
  }

  private assertManagedRole(bizID: string): void {
    if (!isManagedRoleID(bizID)) {
      throw new NotFoundException('角色不存在或不在可管理范围内');
    }
  }

  /** 防呆：本次移除后超级管理员不能为空 */
  private async assertSuperAdminRemains(removing: { userID: string }[]): Promise<void> {
    const roles: ForceRoleDTO[] = await this.authzSDK.roles.list({ needMember: true });
    const role = roles.find(
      (item: ForceRoleDTO): boolean => item.bizID === SUPER_ADMIN_ROLE_ID,
    );
    const currentIds: string[] = (role?.roleMembers?.userList ?? [])
      .map((member): string => member.userID ?? '')
      .filter((userID: string): boolean => userID.length > 0);
    if (currentIds.length === 0) {
      return;
    }
    const removingIds = new Set<string>(
      removing
        .map((member: { userID: string }): string => member.userID)
        .filter((userID: string): boolean => userID.length > 0),
    );
    const remaining = currentIds.filter((userID: string): boolean => !removingIds.has(userID));
    if (remaining.length === 0) {
      throw new BadRequestException('超级管理员至少保留一名用户，无法移除');
    }
  }
}
