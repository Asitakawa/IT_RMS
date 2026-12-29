import { Module } from '@nestjs/common';
import { QueueController } from './queue.controller';
import { QueueAutomationTasksService } from './queue.automation';
import { NotifyModule } from '../notify/notify.module';

@Module({
  imports: [NotifyModule],
  controllers: [QueueController],
  providers: [QueueAutomationTasksService],
})
export class QueueModule {}
