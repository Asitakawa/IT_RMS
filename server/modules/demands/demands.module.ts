import { Module } from '@nestjs/common';
import { AdminConfigModule } from '../admin-config/admin-config.module';
import { FeishuModule } from '../feishu/feishu.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { NotifyModule } from '../notify/notify.module';
import { RoleManagerModule } from '../role-manager/role-manager.module';
import { DemandsController } from './demands.controller';
import { DemandsService } from './demands.service';

@Module({
  imports: [
    AdminConfigModule,
    ApprovalsModule,
    FeishuModule,
    NotifyModule,
    RoleManagerModule,
  ],
  controllers: [DemandsController],
  providers: [DemandsService],
})
export class DemandsModule {}
