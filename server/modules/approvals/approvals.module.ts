import { Module } from '@nestjs/common';
import { FeishuModule } from '../feishu/feishu.module';
import { NotifyModule } from '../notify/notify.module';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsFlowsController } from './approvals-flows.controller';
import { ApprovalsFlowsService } from './approvals-flows.service';
import { ApprovalsService } from './approvals.service';

@Module({
  imports: [NotifyModule, FeishuModule],
  controllers: [ApprovalsFlowsController, ApprovalsController],
  providers: [ApprovalsService, ApprovalsFlowsService],
  exports: [ApprovalsService],
})
export class ApprovalsModule {}
