import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { PermissionService } from '@lark-apaas/nestjs-authzpaas';
import type { Request } from 'express';
import type {
  DemandCategory,
  DeptLeaderConfig,
  ExecutionAssigneeRule,
  QueueConfigResult,
  ResolveApproverResult,
  ResolveAssigneeResult,
  ViewerRoleResult,
} from '@shared/api.interface';
import { resolveViewerRoles } from '@server/common/demand-visibility';
import {
  ResolveAssigneeQueryDto,
  ResolveLeaderQueryDto,
  SaveCategoryDto,
  SaveDeptLeaderDto,
  SaveExecutionAssigneeDto,
  UpdateCategoryDto,
  UpdateDeptLeaderDto,
  UpdateExecutionAssigneeDto,
  UpdateQueueConfigDto,
} from './admin-config.dto';
import { AdminConfigService } from './admin-config.service';

@Controller('api/admin-config')
@NeedLogin()
export class AdminConfigController {
  constructor(
    private readonly adminConfigService: AdminConfigService,
    private readonly permissionService: PermissionService,
  ) {}

  /** 后台管理页门禁：服务端计算当前用户管理角色（本地验证入口 roles 回源） */
  @Get('viewer-role')
  async viewerRole(@Req() req: Request): Promise<ViewerRoleResult> {
    const roles: string[] = await resolveViewerRoles(
      req.userContext.roles,
      this.permissionService,
    );
    return {
      isAdmin: roles.includes('admin') || roles.includes('super_admin'),
      isSuperAdmin: roles.includes('super_admin'),
    };
  }

  @Get('queue-config')
  async getQueueConfig(): Promise<QueueConfigResult> {
    return this.adminConfigService.getQueueConfig();
  }

  @Put('queue-config')
  @CanRole(['admin', 'super_admin'])
  async updateQueueConfig(
    @Req() req: Request,
    @Body() dto: UpdateQueueConfigDto,
  ): Promise<QueueConfigResult> {
    return this.adminConfigService.updateQueueConfig(
      dto,
      `https://${req.hostname}`,
    );
  }

  @Get('categories')
  async listCategories(): Promise<DemandCategory[]> {
    return this.adminConfigService.listCategories();
  }

  @Post('categories')
  @CanRole(['admin', 'super_admin'])
  async createCategory(@Body() dto: SaveCategoryDto): Promise<DemandCategory> {
    return this.adminConfigService.createCategory(dto);
  }

  @Patch('categories/:id')
  @CanRole(['admin', 'super_admin'])
  async updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<DemandCategory> {
    return this.adminConfigService.updateCategory(id, dto);
  }

  @Delete('categories/:id')
  @CanRole(['admin', 'super_admin'])
  async removeCategory(@Param('id', ParseUUIDPipe) id: string): Promise<{ id: string }> {
    return this.adminConfigService.removeCategory(id);
  }

  @Get('dept-leaders')
  async listDeptLeaders(): Promise<DeptLeaderConfig[]> {
    return this.adminConfigService.listDeptLeaders();
  }

  @Get('dept-leaders/resolve')
  async resolveLeader(@Query() query: ResolveLeaderQueryDto): Promise<ResolveApproverResult> {
    return this.adminConfigService.resolveLeader(query.department);
  }

  @Post('dept-leaders')
  @CanRole(['admin', 'super_admin'])
  async createDeptLeader(@Body() dto: SaveDeptLeaderDto): Promise<DeptLeaderConfig> {
    return this.adminConfigService.createDeptLeader(dto);
  }

  @Patch('dept-leaders/:id')
  @CanRole(['admin', 'super_admin'])
  async updateDeptLeader(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeptLeaderDto,
  ): Promise<DeptLeaderConfig> {
    return this.adminConfigService.updateDeptLeader(id, dto);
  }

  @Delete('dept-leaders/:id')
  @CanRole(['admin', 'super_admin'])
  async removeDeptLeader(@Param('id', ParseUUIDPipe) id: string): Promise<{ id: string }> {
    return this.adminConfigService.removeDeptLeader(id);
  }

  /* ===== 执行人划分（按分类预设默认执行人） ===== */

  @Get('execution-assignee-rules')
  async listExecutionAssigneeRules(): Promise<ExecutionAssigneeRule[]> {
    return this.adminConfigService.listExecutionAssigneeRules();
  }

  @Get('execution-assignee-rules/resolve')
  async resolveExecutionAssignee(
    @Query() query: ResolveAssigneeQueryDto,
  ): Promise<ResolveAssigneeResult> {
    const assigneeId: string | null = await this.adminConfigService.resolveDefaultAssignee(
      query.categoryId ?? null,
    );
    return { assigneeId };
  }

  @Post('execution-assignee-rules')
  @CanRole(['admin', 'super_admin'])
  async createExecutionAssigneeRule(
    @Req() req: Request,
    @Body() dto: SaveExecutionAssigneeDto,
  ): Promise<ExecutionAssigneeRule> {
    return this.adminConfigService.createExecutionAssigneeRule(
      dto,
      req.userContext.userId,
    );
  }

  @Patch('execution-assignee-rules/:id')
  @CanRole(['admin', 'super_admin'])
  async updateExecutionAssigneeRule(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExecutionAssigneeDto,
  ): Promise<ExecutionAssigneeRule> {
    return this.adminConfigService.updateExecutionAssigneeRule(
      id,
      dto,
      req.userContext.userId,
    );
  }

  @Delete('execution-assignee-rules/:id')
  @CanRole(['admin', 'super_admin'])
  async removeExecutionAssigneeRule(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    return this.adminConfigService.removeExecutionAssigneeRule(id);
  }
}
