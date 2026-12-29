import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DEMAND_STATUSES } from '@shared/api.interface';
import type { RecycleBinListQuery } from '@shared/api.interface';

export class RecycleBinQueryDto implements RecycleBinListQuery {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  keyword?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(DEMAND_STATUSES)
  status?:
    | 'new'
    | 'pending_assignment'
    | 'rejected'
    | 'evaluating'
    | 'on_hold'
    | 'scheduled'
    | 'in_progress'
    | 'pending_acceptance'
    | 'closed'
    | 'declined'
    | 'cancelled';
}
