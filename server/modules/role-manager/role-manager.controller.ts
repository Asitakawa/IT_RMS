import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { ManagedRole } from '@shared/api.interface';
import { RoleMembersMutationDto } from './role-manager.dto';
import { RoleManagerService } from './role-manager.service';

/** 角色管理：仅超级管理员可任命超级管理员与管理员，其他角色不对外暴露 */
@Controller('api/role-manager')
@NeedLogin()
export class RoleManagerController {
  constructor(private readonly roleManagerService: RoleManagerService) {}

  @Get('roles')
  @CanRole(['super_admin'])
  async listRoles(): Promise<ManagedRole[]> {
    return this.roleManagerService.listManagedRoles();
  }

  @Post('roles/:bizID/members')
  @CanRole(['super_admin'])
  async addMembers(
    @Param('bizID') bizID: string,
    @Body() dto: RoleMembersMutationDto,
  ): Promise<{ success: boolean }> {
    await this.roleManagerService.addMembers(bizID, dto);
    return { success: true };
  }

  @Post('roles/:bizID/members/batch_remove')
  @CanRole(['super_admin'])
  async removeMembers(
    @Param('bizID') bizID: string,
    @Body() dto: RoleMembersMutationDto,
  ): Promise<{ success: boolean }> {
    await this.roleManagerService.removeMembers(bizID, dto);
    return { success: true };
  }
}
