import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type {
  ApprovalFlowDetail,
  ApprovalNodeDetail,
} from '@shared/api.interface';
import {
  SaveApprovalFlowDto,
  SaveApprovalNodeDto,
  ReorderFlowNodesDto,
  UpdateApprovalFlowDto,
  UpdateApprovalNodeDto,
} from './approvals-flows.dto';
import { ApprovalsFlowsService } from './approvals-flows.service';

/** 审批流配置（admin+super_admin）：分类+优先级 → 节点序列，含 IT 评估人维护 */
@Controller('api/approvals/flows')
@NeedLogin()
export class ApprovalsFlowsController {
  constructor(private readonly approvalsFlowsService: ApprovalsFlowsService) {}

  @Get()
  @CanRole(['admin', 'super_admin'])
  async listFlows(): Promise<ApprovalFlowDetail[]> {
    return this.approvalsFlowsService.listFlows();
  }

  @Post()
  @CanRole(['admin', 'super_admin'])
  async createFlow(@Body() dto: SaveApprovalFlowDto): Promise<ApprovalFlowDetail> {
    return this.approvalsFlowsService.createFlow(dto);
  }

  // 静态路由（nodes/:nodeId）必须在动态路由（:id）之前声明
  @Patch('nodes/:nodeId')
  @CanRole(['admin', 'super_admin'])
  async updateNode(
    @Param('nodeId', ParseUUIDPipe) nodeId: string,
    @Body() dto: UpdateApprovalNodeDto,
  ): Promise<ApprovalNodeDetail> {
    return this.approvalsFlowsService.updateNode(nodeId, dto);
  }

  @Delete('nodes/:nodeId')
  @CanRole(['admin', 'super_admin'])
  async removeNode(
    @Param('nodeId', ParseUUIDPipe) nodeId: string,
  ): Promise<{ id: string }> {
    return this.approvalsFlowsService.removeNode(nodeId);
  }

  // 三段路径必须注册在两段动态路径（:flowId/nodes）之前，避免被动态段存吃
  @Post(':flowId/nodes/reorder')
  @CanRole(['admin', 'super_admin'])
  async reorderFlowNodes(
    @Param('flowId', ParseUUIDPipe) flowId: string,
    @Body() dto: ReorderFlowNodesDto,
  ): Promise<ApprovalFlowDetail> {
    return this.approvalsFlowsService.reorderFlowNodes(flowId, dto);
  }

  @Post(':flowId/nodes')
  @CanRole(['admin', 'super_admin'])
  async createNode(
    @Param('flowId', ParseUUIDPipe) flowId: string,
    @Body() dto: SaveApprovalNodeDto,
  ): Promise<ApprovalNodeDetail> {
    return this.approvalsFlowsService.createNode(flowId, dto);
  }

  @Patch(':id')
  @CanRole(['admin', 'super_admin'])
  async updateFlow(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApprovalFlowDto,
  ): Promise<ApprovalFlowDetail> {
    return this.approvalsFlowsService.updateFlow(id, dto);
  }

  @Delete(':id')
  @CanRole(['admin', 'super_admin'])
  async removeFlow(@Param('id', ParseUUIDPipe) id: string): Promise<{ id: string }> {
    return this.approvalsFlowsService.removeFlow(id);
  }
}
