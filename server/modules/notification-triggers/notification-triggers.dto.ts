import { IsBoolean } from 'class-validator';
import type { UpdateNotificationTriggerRequest } from '@shared/api.interface';

export class UpdateNotificationTriggerDto
  implements UpdateNotificationTriggerRequest
{
  @IsBoolean()
  enabled!: boolean;
}
