import { Module } from '@nestjs/common';
import { AdminConfigController } from './admin-config.controller';
import { AdminConfigService } from './admin-config.service';
import { DepartmentsController } from './departments.controller';
import { DepartmentsService } from './departments.service';
import { DepartmentsSyncService } from './departments-sync.service';
import { FeishuModule } from '../feishu/feishu.module';
import { NotifyModule } from '../notify/notify.module';

@Module({
  imports: [FeishuModule, NotifyModule],
  controllers: [AdminConfigController, DepartmentsController],
  providers: [AdminConfigService, DepartmentsService, DepartmentsSyncService],
  exports: [AdminConfigService],
})
export class AdminConfigModule {}
