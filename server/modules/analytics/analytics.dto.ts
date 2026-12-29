import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { ANALYTICS_SCOPES } from '@shared/api.interface';
import type { AnalyticsDashboardQuery } from '@shared/api.interface';

const DATE_PATTERN: RegExp = /^\d{4}-\d{2}-\d{2}$/;

export class AnalyticsDashboardQueryDto implements AnalyticsDashboardQuery {
  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @Matches(DATE_PATTERN, { message: '起始日期格式应为 yyyy-MM-dd' })
  from?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @Matches(DATE_PATTERN, { message: '截止日期格式应为 yyyy-MM-dd' })
  to?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(ANALYTICS_SCOPES)
  scope?: 'mine' | 'all';
}
