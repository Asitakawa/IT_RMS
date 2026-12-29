import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { PermissionService } from '@lark-apaas/nestjs-authzpaas';
import type { Request } from 'express';
import { resolveViewerRoles } from '@server/common/demand-visibility';
import { parse, routeId } from './assets.validation';
import { AssetsService } from './assets.service';

@Controller('api/assets')
@NeedLogin()
export class AssetsController {
  constructor(
    private readonly service: AssetsService,
    private readonly permissions: PermissionService,
  ) {}
  private async viewer(req: Request) {
    const { userId, roles } = req.userContext;
    return { userId, roles: await resolveViewerRoles(roles, this.permissions) };
  }
  @Get('types')
  async types(@Req() req: Request) {
    return this.service.catalogFor(await this.viewer(req));
  }
  @Put('types')
  async changeType(@Req() req: Request, @Body() body: unknown) {
    return this.service.changeType(await this.viewer(req), body);
  }
  @Get('settings/:key')
  async settings(@Req() req: Request, @Param('key') key: string) {
    return this.service.settings(await this.viewer(req), parse(routeId, key));
  }
  @Put('settings')
  async save(@Req() req: Request, @Body() body: unknown) {
    return this.service.save(await this.viewer(req), body);
  }
  @Post('preview')
  async preview(@Req() req: Request, @Body() body: unknown) {
    return this.service.preview(await this.viewer(req), 'https://' + req.hostname, body);
  }
  @Get()
  async list(@Req() req: Request, @Query() params: unknown) {
    return this.service.list(await this.viewer(req), 'https://' + req.hostname, params);
  }
  @Get(':id')
  async detail(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(await this.viewer(req), 'https://' + req.hostname, id);
  }
  @Post()
  async submit(@Req() req: Request, @Body() body: unknown) {
    return this.service.submit(await this.viewer(req), 'https://' + req.hostname, body);
  }
  @Post(':id/act')
  async act(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.service.act(await this.viewer(req), 'https://' + req.hostname, id, body);
  }
}
