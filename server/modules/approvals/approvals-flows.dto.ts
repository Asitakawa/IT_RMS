import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type {
  ReorderFlowNodesRequest,
  SaveApprovalFlowRequest,
  SaveApprovalNodeRequest,
} from '@shared/api.interface';
import {
  APPROVER_TYPES,
  APPROVAL_NODE_KINDS,
  DEMAND_PRIORITIES,
  EVALUATION_SIGN_MODES,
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

function toArrayValue(params: { value: unknown }): unknown {
  const raw: unknown = params.value;
  if (Array.isArray(raw)) return raw;
  if (raw === undefined || raw === null || raw === '') return [];
  return [raw];
}

export class SaveApprovalFlowDto implements SaveApprovalFlowRequest {
  /** null = 全部分类 */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsUUID()
  categoryId!: string | null;

  /** null = 全部等级 */
  @IsOptional()
  @IsIn(DEMAND_PRIORITIES)
  priority!: 'urgent' | 'medium' | 'low' | null;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateApprovalFlowDto {
  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;
}

export class SaveApprovalNodeDto implements SaveApprovalNodeRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsIn([...APPROVER_TYPES, 'evaluation'])
  approverType!: 'dept_leader' | 'specified' | 'evaluation';

  @IsOptional()
  @IsIn(APPROVAL_NODE_KINDS)
  nodeKind?: 'approval' | 'evaluation';

  @IsOptional()
  @IsIn(EVALUATION_SIGN_MODES)
  signMode?: 'any' | 'all';

  @IsOptional()
  @Transform(toArrayValue)
  @IsArray()
  @IsString({ each: true })
  evaluatorIds?: string[];

  /** approverType='specified' 时必填 */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  approverUserId!: string | null;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;
}

export class ReorderFlowNodesDto implements ReorderFlowNodesRequest {
  @IsArray()
  @IsString({ each: true })
  nodeIds!: string[];
}

export class UpdateApprovalNodeDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsIn(APPROVER_TYPES)
  approverType?: 'dept_leader' | 'specified';

  @IsOptional()
  @IsIn(EVALUATION_SIGN_MODES)
  signMode?: 'any' | 'all';

  @IsOptional()
  @Transform(toArrayValue)
  @IsArray()
  @IsString({ each: true })
  evaluatorIds?: string[];

  /** 显式 null = 清空审批人（仅 dept_leader 允许） */
  @IsOptional()
  @Transform(emptyStringToUndefined)
  @IsString()
  @MaxLength(100)
  approverUserId?: string | null;

  @IsOptional()
  @Transform(toBooleanValue)
  @IsBoolean()
  enabled?: boolean;
}
