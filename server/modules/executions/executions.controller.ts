import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { PermissionService } from '@lark-apaas/nestjs-authzpaas';
import type { ExecutionItem, ExecutionMutationResult } from '@shared/api.interface';
import {
  AddExecutionAssigneeDto,
  AddExecutionCollaboratorDto,
  CcExecutionDto,
  GanttQueryDto,
  TransferExecutionDto,
  UpdateExecutionDto,
} from './executions.dto';
import { ExecutionsService } from './executions.service';
import { resolveViewerRoles } from '@server/common/demand-visibility';

@Controller('api/executions')
@NeedLogin()
export class ExecutionsController {
  constructor(
    private readonly executionsService: ExecutionsService,
    private readonly permissionService: PermissionService,
  ) {}

  @Get('gantt')
  async gantt(
    @Req() req: Request,
    @Query() query: GanttQueryDto,
  ): Promise<ExecutionItem[]> {
    return this.executionsService.gantt(query, {
      userId: req.userContext.userId,
      roles: await resolveViewerRoles(
        req.userContext.roles,
        this.permissionService,
      ),
    });
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: UpdateExecutionDto,
  ): Promise<ExecutionMutationResult> {
    const { userId } = req.userContext;
    const origin: string = `https://${req.hostname}`;
    return this.executionsService.update(id, dto, userId, origin);
  }

  /** 新增执行人：独立新建一条并行执行任务（任务执行人本人∨管理员） */
  @Post(':id/assignees')
  async addAssignee(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: AddExecutionAssigneeDto,
  ): Promise<ExecutionMutationResult> {
    const { userId } = req.userContext;
    const origin: string = `https://${req.hostname}`;
    const viewerRoles: string[] = await resolveViewerRoles(
      req.userContext.roles,
      this.permissionService,
    );
    return this.executionsService.addAssignee(id, dto, userId, viewerRoles, origin);
  }

  /** 新增协助人：仅追加协作人数组并记录安排说明（任务执行人本人∨管理员） */
  @Post(':id/collaborators')
  async addCollaborators(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: AddExecutionCollaboratorDto,
  ): Promise<ExecutionMutationResult> {
    const { userId } = req.userContext;
    const origin: string = `https://${req.hostname}`;
    const viewerRoles: string[] = await resolveViewerRoles(
      req.userContext.roles,
      this.permissionService,
    );
    return this.executionsService.addCollaborators(
      id,
      dto,
      userId,
      viewerRoles,
      origin,
    );
  }

  /** 完结后抄送：任务已完成或需求已完结/已归档时补抄送（任务执行人本人∨管理员） */
  @Post(':id/cc')
  async cc(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: CcExecutionDto,
  ): Promise<ExecutionMutationResult> {
    const { userId } = req.userContext;
    const origin: string = `https://${req.hostname}`;
    const viewerRoles: string[] = await resolveViewerRoles(
      req.userContext.roles,
      this.permissionService,
    );
    return this.executionsService.cc(id, dto, userId, viewerRoles, origin);
  }

  /** 退出协作：仅任务协助人本人 */
  @Delete(':id/collaborators/exit')
  async exitCollaboration(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<ExecutionMutationResult> {
    const { userId } = req.userContext;
    const origin: string = `https://${req.hostname}`;
    return this.executionsService.exitCollaboration(id, userId, origin);
  }

  @Patch(':id/assignee')
  async transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: TransferExecutionDto,
  ): Promise<ExecutionMutationResult> {
    const { userId } = req.userContext;
    const origin: string = `https://${req.hostname}`;
    const viewerRoles: string[] = await resolveViewerRoles(
      req.userContext.roles,
      this.permissionService,
    );
    return this.executionsService.transfer(id, dto, userId, viewerRoles, origin);
  }
}
