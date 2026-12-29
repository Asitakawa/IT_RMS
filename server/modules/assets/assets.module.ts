import { Module } from '@nestjs/common';
import { FeishuModule } from '../feishu/feishu.module';
import { NotifyModule } from '../notify/notify.module';
import { AssetsService } from './assets.service';
import { AssetsController } from './assets.controller';

@Module({
  imports: [FeishuModule, NotifyModule],
  controllers: [AssetsController],
  providers: [AssetsService],
})
export class AssetsModule {}
