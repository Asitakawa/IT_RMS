import { Module } from '@nestjs/common';
import { NotifyModule } from '../notify/notify.module';
import { DailyDigestController } from './daily-digest.controller';
import { DailyDigestAutomationTasksService } from './daily-digest.automation';
import { DailyDigestService } from './daily-digest.service';

@Module({
  imports: [NotifyModule],
  controllers: [DailyDigestController],
  providers: [DailyDigestService, DailyDigestAutomationTasksService],
})
export class DailyDigestModule {}
