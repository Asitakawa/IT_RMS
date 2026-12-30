import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import {
  CLOSURE_MATERIAL_CATEGORIES,
  DEMAND_MINE_STAGES,
  DEMAND_PRIORITIES,
  DEMAND_STATUSES,
  DEMAND_STATUS_GROUPS,
  EVALUATION_CONCLUSIONS,
  EXECUTION_MODES,
  MAX_BATCH_CC_DEMANDS,
  MAX_BATCH_CC_RECIPIENTS,
} from '@shared/api.interface';
import type {
  AcceptRequest,
  AssignExecutionRequest,
  AssignFirstApproverRequest,
  Attachment,
  BatchDeleteRequest,
  ClosureMaterial,
  CreateCommentRequest,
  DemandCcRequest,
  DemandBatchCcRequest,
  CreateDemandRequest,
  DemandListQuery,
  DemandStatus,
  DemandStatusGroup,
  DemandTimelineQuery,
  EvaluateRequest,
  RateRequest,
  ResubmitRequest,
  SaveClosureMaterialsRequest,
  UpdateDemandRequest,
  UpdateDemandPlanRequest,
} from '@shared/api.interface';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class AttachmentDto implements Attachment {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  url!: string;

  @IsInt()
  @Min(0)
  size!: number;
}

export class CreateDemandDto implements CreateDemandRequest {
  @IsString()
  @Length(1, 200)
  title!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  /** 需求分类必填：为空返回 400 */
  @IsUUID()
  categoryId!: string;

  @IsIn(DEMAND_PRIORITIES)
  priority!: 'urgent' | 'medium' | 'low';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  expectedDate!: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments!: AttachmentDto[];

  /** 归属部门 id：须存在于部门树，大类下有启用小类时必须选到小类 */
  @IsUUID()
  departmentId!: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  firstApproverId!: string | null;
}

export class UpdateDemandDto implements UpdateDemandRequest {
  @IsString()
  @Length(1, 200)
  title!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  /** 需求分类必填：为空返回 400 */
  @IsUUID()
  categoryId!: string;

  @IsIn(DEMAND_PRIORITIES)
  priority!: 'urgent' | 'medium' | 'low';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  expectedDate!: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments!: AttachmentDto[];

  /** 归属部门 id：须存在于部门树，大类下有启用小类时必须选到小类 */
  @IsUUID()
  departmentId!: string;
}

class TaskHoursDto {
  @IsUUID()
  executionId!: string;

  @IsString()
  @IsNotEmpty()
  assigneeId!: string;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(999)
  estimatedHours!: number | null;
}

export class UpdateDemandPlanDto implements UpdateDemandPlanRequest {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TaskHoursDto)
  allocations?: TaskHoursDto[];

  @IsInt()
  @Min(1)
  @Max(999)
  estimatedWorkload!: number;

  @Matches(DATE_ONLY)
  @IsISO8601({ strict: true })
  plannedLaunchDate!: string;

  @IsISO8601({ strict: true, strictSeparator: true })
  expectedUpdatedAt!: string;
}

/** 驳回后重新提交：部门只读，不再传 departmentId */
export class ResubmitDto implements ResubmitRequest {
  @IsString()
  @Length(1, 200)
  title!: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  @IsUUID()
  categoryId!: string;

  @IsIn(DEMAND_PRIORITIES)
  priority!: 'urgent' | 'medium' | 'low';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  expectedDate!: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments!: AttachmentDto[];

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  firstApproverId!: string | null;
}

export class EvaluateDto implements EvaluateRequest {
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  expectedEvaluatedAt?: string;

  @IsOptional()
  @IsIn(['evaluating', 'on_hold'])
  expectedStatus?: 'evaluating' | 'on_hold';

  @IsOptional()
  @IsUUID()
  expectedTaskId?: string;

  @IsIn(EVALUATION_CONCLUSIONS)
  conclusion!: 'execute' | 'on_hold' | 'declined';

  @IsString()
  @IsNotEmpty()
  evaluationFeedback!: string;

  @IsOptional()
  @IsIn(DEMAND_PRIORITIES)
  priority?: 'urgent' | 'medium' | 'low';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  plannedLaunchDate?: string | null;

  @IsOptional()
  @IsIn(EXECUTION_MODES)
  executionMode?: 'internal' | 'external';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  /** 预期工时（小时，8 小时/工作日口径） */
  estimatedWorkload?: number;

  @IsOptional()
  @IsString()
  assigneeId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  collaboratorIds?: string[];

  @IsOptional()
  @IsString()
  onHoldReason?: string;

  @IsOptional()
  @IsString()
  onHoldContactId?: string;

  @IsOptional()
  @IsString()
  declinedReason?: string;
}

export class ClosureMaterialDto implements ClosureMaterial {
  @IsIn(CLOSURE_MATERIAL_CATEGORIES)
  category!: 'plan' | 'process' | 'supplier' | 'deliverable';

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  url!: string;

  @IsInt()
  @Min(0)
  size!: number;
}

export class SaveClosureMaterialsDto implements SaveClosureMaterialsRequest {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ClosureMaterialDto)
  materials!: ClosureMaterialDto[];
}

export class AcceptDto implements AcceptRequest {
  @IsBoolean()
  accepted!: boolean;

  @IsOptional()
  @IsString()
  comment?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  rating?: number;
}

export class RateDto implements RateRequest {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  rating!: number;
}

export class BatchDeleteDto implements BatchDeleteRequest {
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  ids!: string[];
}

export class CancelDemandDto {
  @IsOptional()
  @IsString()
  comment?: string;
}

export class QueuePriorityReleaseDto {
  @IsOptional()
  @IsString()
  comment?: string;
}

export class AssignFirstApproverDto implements AssignFirstApproverRequest {
  @IsOptional()
  @IsString()
  headId?: string;
  @IsString()
  @IsNotEmpty()
  approverId!: string;
}

export class AssignExecutionDto implements AssignExecutionRequest {
  @IsString()
  @Length(1, 200)
  taskTitle!: string;

  @IsString()
  @IsNotEmpty()
  assigneeId!: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  planStart?: string | null;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  planEnd?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  estimatedWorkdays?: number | null;
}

export class CreateCommentDto implements CreateCommentRequest {
  @IsString()
  @Length(1, 2000)
  content!: string;
}

/** 需求级抄送：全程可用（含已归档），把需求信息抄送给指定人员 */
export class CcDemandDto implements DemandCcRequest {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mentionedUserIds?: string[];

  @IsArray()
  @IsString({ each: true })
  ccUserIds!: string[];
}

export class BatchCcDemandDto implements DemandBatchCcRequest {
  @IsUUID('4')
  requestId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BATCH_CC_DEMANDS)
  @IsUUID(undefined, { each: true })
  demandIds!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BATCH_CC_RECIPIENTS)
  @IsString({ each: true })
  @Matches(/^[a-zA-Z0-9_-]{1,100}$/, { each: true })
  ccUserIds!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class DemandFilterQueryDto {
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

  @IsOptional()
  @Transform(({ obj, key, value }) =>
    obj[key] === '' || obj[key] === 'fresh' ? undefined : value,
  )
  @IsIn(DEMAND_STATUS_GROUPS)
  statusGroup?:
    | 'new'
    | 'pending_assignment'
    | 'rejected'
    | 'evaluating'
    | 'executing'
    | 'on_hold'
    | 'closed'
    | 'declined'
    | 'cancelled'
    | 'processing';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(DEMAND_PRIORITIES)
  priority?: 'urgent' | 'medium' | 'low';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => {
    if (obj[key] === '' || obj[key] === undefined) return undefined;
    return Array.isArray(value) ? value : [value];
  })
  @IsArray()
  @IsUUID(undefined, { each: true })
  departmentIds?: string[];

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  keyword?: string;

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  mine?: boolean;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(DEMAND_MINE_STAGES)
  mineStage?: 'approving' | 'evaluating' | 'executing';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  submitterId?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  assigneeId?: string;

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  related?: boolean;

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  awaitingAssignment?: boolean;

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  archived?: boolean;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  rangeStart?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  rangeEnd?: string;
}

export class DemandListQueryDto extends DemandFilterQueryDto implements DemandListQuery {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;
}

export class DemandTimelineQueryDto implements DemandTimelineQuery {
  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  from?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Matches(DATE_ONLY)
  to?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) =>
    obj[key] === '' || obj[key] === 'fresh' ? undefined : value,
  )
  @IsIn(DEMAND_STATUS_GROUPS)
  statusGroup?:
    | 'new'
    | 'pending_assignment'
    | 'rejected'
    | 'evaluating'
    | 'executing'
    | 'on_hold'
    | 'closed'
    | 'declined'
    | 'cancelled'
    | 'processing';

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  includeFinished?: boolean;

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  related?: boolean;

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  mine?: boolean;
}
