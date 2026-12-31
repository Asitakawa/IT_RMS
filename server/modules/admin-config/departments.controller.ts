import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type {
  DepartmentNode,
  DepartmentTreeNode,
  FeishuSyncApplyResult,
  FeishuSyncApplyRequest,
  FeishuSyncPreviewResult,
} from '@shared/api.interface';
import { SaveDepartmentDto, UpdateDepartmentDto } from './admin-config.dto';
import { DepartmentsService } from './departments.service';
import { DepartmentsSyncService } from './departments-sync.service';

/** 部门树（对齐通讯录框架的两级结构）：配置面 admin+super_admin */
@Controller('api/admin-config/departments')
@NeedLogin()
export class DepartmentsController {
  constructor(
    private readonly departmentsService: DepartmentsService,
    private readonly departmentsSyncService: DepartmentsSyncService,
  ) {}

  @Get()
  async listDepartments(): Promise<DepartmentTreeNode[]> {
    return this.departmentsService.listDepartments();
  }

  @Post()
  @CanRole(['admin', 'super_admin'])
  async createDepartment(@Body() dto: SaveDepartmentDto): Promise<DepartmentNode> {
    return this.departmentsService.createDepartment(dto);
  }

  @Patch(':id')
  @CanRole(['admin', 'super_admin'])
  async updateDepartment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ): Promise<DepartmentNode> {
    return this.departmentsService.updateDepartment(id, dto);
  }

  @Post('feishu-preview')
  @HttpCode(200)
  @CanRole(['admin', 'super_admin'])
  async feishuPreview(@Req() req: Request): Promise<FeishuSyncPreviewResult> {
    return this.departmentsSyncService.preview(req.userContext.userId);
  }

  @Post('feishu-apply')
  @HttpCode(200)
  @CanRole(['admin', 'super_admin'])
  async feishuApply(@Req() req: Request, @Body() selection: FeishuSyncApplyRequest): Promise<FeishuSyncApplyResult> {
    return this.departmentsSyncService.apply(req.userContext.userId, selection);
  }

  @Delete(':id')
  @CanRole(['admin', 'super_admin'])
  async removeDepartment(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    return this.departmentsService.removeDepartment(id);
  }
}
