import { Module } from '@nestjs/common';
import { RoleManagerController } from './role-manager.controller';
import { RoleManagerService } from './role-manager.service';

/** AuthorizationSDK 由 AuthZPaasModule 全局注册，此处无需 imports */
@Module({
  controllers: [RoleManagerController],
  providers: [RoleManagerService],
  exports: [RoleManagerService],
})
export class RoleManagerModule {}
