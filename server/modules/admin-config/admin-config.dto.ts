import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  SaveCategoryRequest,
  SaveDepartmentRequest,
  SaveDeptLeaderRequest,
  SaveExecutionAssigneeRequest,
  UpdateExecutionAssigneeRequest,
  UpdateQueueConfigRequest,
} from '@shared/api.interface';

function toBooleanValue(params: { obj: Record<string, unknown>; key: string }): unknown {
  const raw: unknown = params.obj[params.key];
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return raw;
}

function emptyStringToUndefined(params: {
  obj: Record<string, unknown>;
  key: string;
  value: unknown;
}): unknown {
  return params.obj[params.key] === '' ? undefined : params.value;
}

export class SaveCategoryDto implements SaveCategoryRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder!: number;

  @Transform(toBooleanValue)
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsUUID()
  parentId?: string | null;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(emptyStringToUndefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;

  /** 上级分类：显式 null = 升级为大类；undefined = 不修改 */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsUUID()
  parentId?: string | null;
}

export class SaveDepartmentDto implements SaveDepartmentRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  /** null/省略 = 大类；非空 = 挂在对应大类下的小类（仅支持两级） */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsUUID()
  parentId!: string | null;

  @IsOptional()
  @Transform(emptyStringToUndefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;

  /** 部门负责人：null/省略 = 不设置；设置时随部门一并写入 dept_leaders */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsString()
  leaderUserId?: string | null;

  /** 负责人生效开关（仅 leaderUserId 有值时生效，缺省视为生效） */
  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  leaderEnabled?: boolean;
}

export class UpdateDepartmentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  /** 显式 null = 升级为大类；undefined = 不修改 */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @Transform(emptyStringToUndefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;

  /** 部门负责人三态：undefined = 不动；null = 清空（删 dept_leaders 记录）；值 = 设置/换人 */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsString()
  leaderUserId?: string | null;

  /** 负责人生效开关（仅在设置负责人或仅切开关时生效，缺省视为生效） */
  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  leaderEnabled?: boolean;
}

export class SaveDeptLeaderDto implements SaveDeptLeaderRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  department!: string;

  @IsString()
  @IsNotEmpty()
  leaderId!: string;

  @Transform(toBooleanValue)
  @IsBoolean()
  enabled!: boolean;
}

export class UpdateDeptLeaderDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  department?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  leaderId?: string;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;
}

export class ResolveLeaderQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  department!: string;
}

export class SaveExecutionAssigneeDto implements SaveExecutionAssigneeRequest {
  /** null/省略 = 全部分类通配 */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsUUID()
  categoryId!: string | null;

  @IsString()
  @IsNotEmpty()
  assigneeId!: string;

  @Transform(toBooleanValue)
  @IsBoolean()
  enabled!: boolean;
}

export class UpdateExecutionAssigneeDto implements UpdateExecutionAssigneeRequest {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  assigneeId?: string;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;
}

export class ResolveAssigneeQueryDto {
  /** 空/缺省 = 无分类（仅通配规则可命中） */
  @IsOptional()
  @Transform(({ obj, key }) => (obj[key] === '' ? null : obj[key]))
  @IsUUID()
  categoryId?: string | null;
}

export class UpdateQueueConfigDto implements UpdateQueueConfigRequest {
  @IsBoolean()
  enabled!: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  threshold!: number;
}
