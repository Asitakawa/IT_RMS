import { Module } from '@nestjs/common';
import { FeishuModule } from '@server/modules/feishu/feishu.module';
import { NotifyService } from './notify.service';

@Module({
  imports: [FeishuModule],
  providers: [NotifyService],
  exports: [NotifyService],
})
export class NotifyModule {}
