import { Type } from 'class-transformer';
import { IsArray, IsNotEmpty, IsObject, IsString, ValidateNested } from 'class-validator';
import type { RoleMembersMutation } from '@shared/api.interface';

/** 成员变更中的单个用户：只接受妙搭 userID，其他成员类型（部门/群组）不支持 */
export class UserRoleMemberDto {
  @IsString()
  @IsNotEmpty({ message: '成员 userID 不能为空' })
  userID!: string;
}

class RoleMembersInnerDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UserRoleMemberDto)
  userList!: UserRoleMemberDto[];
}

/** POST /api/role-manager/roles/:bizID/members 与 batch_remove 的请求体 */
export class RoleMembersMutationDto implements RoleMembersMutation {
  @IsObject()
  @ValidateNested()
  @Type(() => RoleMembersInnerDto)
  members!: RoleMembersInnerDto;
}
