import { Module } from '@nestjs/common';
import { NotifyModule } from '../notify/notify.module';
import { NotificationTriggersController } from './notification-triggers.controller';
import { NotificationTriggersService } from './notification-triggers.service';

@Module({
  imports: [NotifyModule],
  controllers: [NotificationTriggersController],
  providers: [NotificationTriggersService],
})
export class NotificationTriggersModule {}
