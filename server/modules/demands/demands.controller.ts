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
  BatchDeleteResponse,
  CommitteeFocusResult,
  DashboardData,
  DemandDetail,
  DemandListResult,
  DemandSummary,
  DemandTimelineItem,
  AddCommentResponse,
  DemandCcResponse,
  DemandBatchCcResponse,
  MyDepartmentResult,
  NotificationSendResult,
  PoolCountsResult,
  RecycleBinListResult,
  RecycleBinMutationResponse,
} from '@shared/api.interface';
import {
  AcceptDto,
  AssignExecutionDto,
  AssignFirstApproverDto,
  BatchDeleteDto,
  BatchCcDemandDto,
  CancelDemandDto,
  CcDemandDto,
  QueuePriorityReleaseDto,
  CreateCommentDto,
  CreateDemandDto,
  DemandListQueryDto,
  DemandTimelineQueryDto,
  EvaluateDto,
  RateDto,
  ResubmitDto,
  SaveClosureMaterialsDto,
  UpdateDemandDto,
  UpdateDemandPlanDto,
} from './demands.dto';
import { DemandsService } from './demands.service';
import { RecycleBinQueryDto } from './demand-recycle-bin.dto';
import {
  resolveViewerRoles,
  type DemandViewer,
} from '@server/common/demand-visibility';

@Controller('api/demands')
@NeedLogin()
export class DemandsController {
  constructor(
    private readonly demandsService: DemandsService,
    private readonly permissionService: PermissionService,
  ) {}

  private async buildViewer(req: Request): Promise<DemandViewer> {
    return {
      userId: req.userContext.userId,
      roles: await resolveViewerRoles(
        req.userContext.roles,
        this.permissionService,
      ),
    };
  }

  @Post()
  async create(@Req() req: Request, @Body() dto: CreateDemandDto): Promise<DemandSummary> {
    return this.demandsService.create(
      await this.buildViewer(req),
      dto,
      `https://${req.hostname}`,
    );
  }

  @Get('dashboard')
  dashboard(@Req() req: Request): Promise<DashboardData> {
    return this.demandsService.dashboard(
      req.userContext.userId,
      req.userContext.appId,
    );
  }

  @Get('timeline')
  async timeline(
    @Req() req: Request,
    @Query() query: DemandTimelineQueryDto,
  ): Promise<DemandTimelineItem[]> {
    return this.demandsService.listTimeline(await this.buildViewer(req), query);
  }

  @Get('committee-focus')
  @CanRole(['admin', 'super_admin'])
  committeeFocus(): Promise<CommitteeFocusResult> {
    return this.demandsService.committeeFocus();
  }

  @Get('pool-counts')
  @CanRole(['admin', 'super_admin'])
  poolCounts(): Promise<PoolCountsResult> {
    return this.demandsService.getPoolCounts();
  }

  @Get('my-department')
  myDepartment(@Req() req: Request): Promise<MyDepartmentResult> {
    return this.demandsService.resolveMyDepartment(req.userContext.userId);
  }

  @Get()
  async list(
    @Req() req: Request,
    @Query() query: DemandListQueryDto,
  ): Promise<DemandListResult> {
    return this.demandsService.list(await this.buildViewer(req), query);
  }

  @Post('batch-cc')
  @CanRole(['admin', 'super_admin'])
  async batchCc(
    @Req() req: Request,
    @Body() dto: BatchCcDemandDto,
  ): Promise<DemandBatchCcResponse> {
    return this.demandsService.batchCcDemands(
      await this.buildViewer(req),
      dto,
      `https://${req.hostname}`,
    );
  }

  @Post('batch-delete')
  async batchDelete(
    @Req() req: Request,
    @Body() dto: BatchDeleteDto,
  ): Promise<BatchDeleteResponse> {
    return this.demandsService.batchDelete(await this.buildViewer(req), dto.ids);
  }

  @Get('recycle-bin')
  @CanRole(['admin', 'super_admin'])
  listRecycleBin(
    @Query() query: RecycleBinQueryDto,
  ): Promise<RecycleBinListResult> {
    return this.demandsService.listRecycleBin(query);
  }

  @Post('recycle-bin/:id/restore')
  @CanRole(['admin', 'super_admin'])
  async restoreRecycleBinDemand(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<RecycleBinMutationResponse> {
    return this.demandsService.restoreRecycleBinDemand(
      await this.buildViewer(req),
      id,
      `https://${req.hostname}`,
    );
  }

  @Delete('recycle-bin/:id')
  @CanRole(['admin', 'super_admin'])
  async purgeRecycleBinDemand(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<RecycleBinMutationResponse> {
    return this.demandsService.purgeRecycleBinDemand(
      await this.buildViewer(req),
      id,
    );
  }

  @Get(':id')
  async detail(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<DemandDetail> {
    return this.demandsService.detail(id, await this.buildViewer(req));
  }

  @Put(':id')
  async edit(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDemandDto,
  ): Promise<DemandSummary> {
    return this.demandsService.edit(
      await this.buildViewer(req),
      id,
      dto,
      `https://${req.hostname}`,
    );
  }

  @Patch(':id/plan')
  async updatePlan(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDemandPlanDto,
  ): Promise<{ id: string }> {
    return this.demandsService.updatePlan(await this.buildViewer(req), id, dto);
  }

  @Put(':id/materials')
  @CanRole(['admin', 'super_admin'])
  async saveClosureMaterials(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveClosureMaterialsDto,
  ): Promise<DemandDetail> {
    return this.demandsService.saveClosureMaterials(
      await this.buildViewer(req),
      id,
      dto,
    );
  }

  @Delete(':id')
  async remove(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ success: boolean }> {
    return this.demandsService.remove(await this.buildViewer(req), id);
  }

  @Post(':id/resubmit')
  async resubmit(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResubmitDto,
  ): Promise<DemandSummary> {
    return this.demandsService.resubmit(
      await this.buildViewer(req),
      id,
      dto,
      `https://${req.hostname}`,
    );
  }

  @Post(':id/cancel')
  async cancel(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelDemandDto,
  ): Promise<DemandSummary> {
    return this.demandsService.cancel(
      await this.buildViewer(req),
      id,
      dto?.comment,
      `https://${req.hostname}`,
    );
  }

  @Post(':id/queue-priority-release')
  @CanRole(['admin', 'super_admin'])
  async queuePriorityRelease(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: QueuePriorityReleaseDto,
  ): Promise<DemandSummary> {
    return this.demandsService.priorityReleaseDemand(
      await this.buildViewer(req),
      id,
      dto?.comment ?? null,
      `https://${req.hostname}`,
    );
  }

  @Post(':id/evaluate')
  evaluate(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: EvaluateDto,
  ): Promise<DemandSummary> {
    return this.demandsService.evaluate(
      { userId: req.userContext.userId, roles: req.userContext.roles ?? undefined },
      id,
      dto,
      `https://${req.hostname}`,
    );
  }

  @Post(':id/accept')
  async accept(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AcceptDto,
  ): Promise<DemandSummary> {
    return this.demandsService.accept(
      await this.buildViewer(req),
      id,
      dto,
      `https://${req.hostname}`,
    );
  }

  @Post(':id/rate')
  async rate(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RateDto,
  ): Promise<DemandSummary> {
    return this.demandsService.rate(await this.buildViewer(req), id, dto);
  }

  @Post(':id/assign-first-approver')
  @CanRole(['admin', 'super_admin'])
  async assignFirstApprover(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignFirstApproverDto,
  ): Promise<DemandSummary> {
    return this.demandsService.assignFirstApprover(
      await this.buildViewer(req),
      id,
      dto,
      `https://${req.hostname}`,
    );
  }

  @Post(':id/assign-execution')
  @CanRole(['admin', 'super_admin'])
  async assignExecution(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignExecutionDto,
  ): Promise<DemandSummary> {
    return this.demandsService.assignExecution(
      await this.buildViewer(req),
      id,
      dto,
      `https://${req.hostname}`,
    );
  }

  @Post(':id/archive')
  @CanRole(['admin', 'super_admin'])
  async archive(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<DemandSummary> {
    return this.demandsService.archive(await this.buildViewer(req), id);
  }

  @Post(':id/unarchive')
  @CanRole(['admin', 'super_admin'])
  async unarchive(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<DemandSummary> {
    return this.demandsService.unarchive(await this.buildViewer(req), id);
  }

  @Post(':id/comments')
  async addComment(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateCommentDto,
  ): Promise<AddCommentResponse> {
    const origin: string = `https://${req.hostname}`;
    const notification: NotificationSendResult =
      await this.demandsService.addComment(
        await this.buildViewer(req),
        id,
        dto,
        origin,
      );
    return { notification };
  }

  @Post(':id/cc')
  async cc(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CcDemandDto,
  ): Promise<DemandCcResponse> {
    const origin: string = `https://${req.hostname}`;
    const notification: NotificationSendResult =
      await this.demandsService.ccDemand(
        await this.buildViewer(req),
        id,
        dto,
        origin,
      );
    return { notification };
  }
}
