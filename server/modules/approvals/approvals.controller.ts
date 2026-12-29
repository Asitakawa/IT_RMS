import { SimulateFlowDto } from './approvals.dto';
import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { CanRole, NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { PermissionService } from '@lark-apaas/nestjs-authzpaas';
import type { Request } from 'express';
import type {
  DemandSummary,
  MyApprovalsResult,
  ResolveFirstNodeResult,
} from '@shared/api.interface';
import { resolveViewerRoles } from '@server/common/demand-visibility';
import { ApprovalsService } from './approvals.service';
import {
  ApprovalActDto,
  ApprovalTransferDto,
  InterveneDto,
  ResolveFirstNodeQueryDto,
} from './approvals.dto';

@Controller('api/approvals')
@NeedLogin()
export class ApprovalsController {
  constructor(
    private readonly approvalsService: ApprovalsService,
    private readonly permissionService: PermissionService,
  ) {}

  @Get('my')
  async getMyApprovals(@Req() req: Request): Promise<MyApprovalsResult> {
    const roles: string[] = await resolveViewerRoles(
      req.userContext.roles,
      this.permissionService,
    );
    return this.approvalsService.getMyApprovals(
      req.userContext.userId,
      roles,
    );
  }

  @Get('simulate')
  @CanRole(['admin', 'super_admin'])
  simulate(@Query() query: SimulateFlowDto) {
    return this.approvalsService.previewFirstNode({
      submitter: query.submitter, categoryId: query.categoryId ?? null, priority: query.priority ?? null,
    });
  }

  @Get('resolve-first')
  async resolveFirstNode(@Req() req: Request,
    @Query() query: ResolveFirstNodeQueryDto,
  ): Promise<ResolveFirstNodeResult> {
    return this.approvalsService.previewFirstNode({
      categoryId: query.categoryId ?? null,
      priority: query.priority ?? null,
      submitter: req.userContext.userId,
    });
  }

  @Post('tasks/:id/act')
  async act(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: ApprovalActDto,
  ): Promise<DemandSummary> {
    return this.approvalsService.act(
      id,
      {
        userId: req.userContext.userId,
        origin: `https://${req.hostname}`,
        roles: await resolveViewerRoles(
          req.userContext.roles,
          this.permissionService,
        ),
      },
      dto,
    );
  }

  @Post('tasks/:id/transfer')
  async transfer(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: ApprovalTransferDto,
  ): Promise<DemandSummary> {
    return this.approvalsService.transfer(
      id,
      {
        userId: req.userContext.userId,
        origin: `https://${req.hostname}`,
        roles: await resolveViewerRoles(
          req.userContext.roles,
          this.permissionService,
        ),
      },
      dto,
    );
  }

  @Post('intervene/:demandId')
  @CanRole(['super_admin'])
  async intervene(
    @Req() req: Request,
    @Param('demandId') demandId: string,
    @Body() dto: InterveneDto,
  ): Promise<DemandSummary> {
    return this.approvalsService.intervene(
      demandId,
      {
        userId: req.userContext.userId,
        origin: `https://${req.hostname}`,
        roles: await resolveViewerRoles(
          req.userContext.roles,
          this.permissionService,
        ),
      },
      dto,
    );
  }
}
