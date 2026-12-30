import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EXECUTION_STATUSES } from '@shared/api.interface';
import type {
  AddExecutionAssigneeRequest,
  AddExecutionCollaboratorRequest,
  Attachment,
  CcExecutionRequest,
  GanttQuery,
  TransferExecutionRequest,
  UpdateExecutionRequest,
} from '@shared/api.interface';

const DATE_PATTERN: RegExp = /^\d{4}-\d{2}-\d{2}$/;

export class UpdateExecutionDto implements UpdateExecutionRequest {
  @IsOptional()
  @IsIn(EXECUTION_STATUSES)
  status?: 'pending' | 'in_progress' | 'done';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  progress?: number;

  @IsOptional()
  @IsString()
  progressNote?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mentionedUserIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ccUserIds?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(999)
  /** 实际工时（小时，任务置已完成时填写） */
  actualWorkdays?: number;

  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  @Type(() => Object)
  /** 需求产物（任务置已完成时随进度提交） */
  deliverables?: Attachment[];
}

/** 完结后抄送：任务已完成或需求已完结/已归档时补抄送 */
export class CcExecutionDto implements CcExecutionRequest {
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

/** 新增执行人：独立新建一条并行执行任务 */
export class AddExecutionAssigneeDto implements AddExecutionAssigneeRequest {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  estimatedHours?: number | null;

  @IsString()
  @IsNotEmpty()
  assigneeId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  taskTitle!: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: '计划开始日期格式应为 yyyy-MM-dd' })
  planStart!: string | null;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: '计划结束日期格式应为 yyyy-MM-dd' })
  planEnd!: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  estimatedWorkdays!: number | null;
}

/** 新增协助人：仅追加协作人数组 + 安排说明 */
export class AddExecutionCollaboratorDto
  implements AddExecutionCollaboratorRequest
{
  @IsArray()
  @IsString({ each: true })
  collaboratorIds!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note!: string | null;
}

export class TransferExecutionDto implements TransferExecutionRequest {
  @IsString()
  @IsNotEmpty()
  toUserId!: string;

  @IsOptional()
  @IsString()
  comment?: string;
}

export class GanttQueryDto implements GanttQuery {
  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  assigneeId?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(EXECUTION_STATUSES)
  status?: 'pending' | 'in_progress' | 'done';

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

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  includeFinished?: boolean;
}
