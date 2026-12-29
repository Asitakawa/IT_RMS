import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, Max, Min } from 'class-validator';
import type { UpdateDailyDigestConfigRequest } from '@shared/api.interface';

export class UpdateDailyDigestConfigDto implements UpdateDailyDigestConfigRequest {
  @IsBoolean()
  enabled!: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(23)
  sendHour!: number;

  @Type(() => Number)
  @IsInt()
  @IsIn([0, 30])
  sendMinute!: number;
}
