import { AssetsModule } from './modules/assets/assets.module';
import { APP_FILTER } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { PlatformModule } from '@lark-apaas/fullstack-nestjs-core';

import { GlobalExceptionFilter } from './common/filters/exception.filter';
import { ViewModule } from './modules/view/view.module';
import { DemandsModule } from './modules/demands/demands.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { ExecutionsModule } from './modules/executions/executions.module';
import { AdminConfigModule } from './modules/admin-config/admin-config.module';
import { NotifyModule } from './modules/notify/notify.module';
import { RoleManagerModule } from './modules/role-manager/role-manager.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { NotificationTriggersModule } from './modules/notification-triggers/notification-triggers.module';
import { QueueModule } from './modules/queue/queue.module';
import { CcsModule } from './modules/ccs/ccs.module';
import { DailyDigestModule } from './modules/daily-digest/daily-digest.module';

@Module({
  imports: [
    // 平台 Module，提供平台能力
    PlatformModule.forRoot(),
    // ====== @route-section: business-modules START ======
    // Place all business modules here.Do NOT add fallback modules here.
    AssetsModule,
    DemandsModule,
    ApprovalsModule,
    ExecutionsModule,
    AdminConfigModule,
    NotifyModule,
    RoleManagerModule,
    AnalyticsModule,
    NotificationTriggersModule,
    QueueModule,
    CcsModule,
    DailyDigestModule,
    // ====== @route-section: business-modules END ======

    // ⚠️ @route-order: last
    // ViewModule is the fallback route module, must be registered last.
    ViewModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}
