import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength, IsUUID } from 'class-validator';
import { DEMAND_PRIORITIES, DEMAND_STATUSES } from '@shared/api.interface';
import type {
  ApprovalActRequest,
  ApprovalTransferRequest,
  InterveneRequest,
} from '@shared/api.interface';

export class ApprovalActDto implements ApprovalActRequest {
  @IsIn(['approve', 'reject'])
  action!: 'approve' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class ApprovalTransferDto implements ApprovalTransferRequest {
  @IsString()
  @MinLength(1)
  toUserId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class InterveneDto implements InterveneRequest {
  @IsIn(['transfer_current', 'skip_current', 'change_status', 'terminate'])
  action!: 'transfer_current' | 'skip_current' | 'change_status' | 'terminate';

  @IsOptional()
  @IsString()
  @MinLength(1)
  toUserId?: string;

  @IsOptional()
  @IsIn(DEMAND_STATUSES)
  toStatus?:
    | 'new'
    | 'rejected'
    | 'queued'
    | 'evaluating'
    | 'on_hold'
    | 'scheduled'
    | 'in_progress'
    | 'pending_acceptance'
    | 'closed'
    | 'declined'
    | 'cancelled';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class ResolveFirstNodeQueryDto {
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(DEMAND_PRIORITIES)
  priority?: 'urgent' | 'medium' | 'low';

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

export class SimulateFlowDto extends ResolveFirstNodeQueryDto {
  @IsString()
  @MinLength(1)
  submitter!: string;
}
