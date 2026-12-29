import { apiRequest } from '../request';
import type { ManagedRole, RoleMembersMutation } from '@shared/api.interface';
import { API_PATHS } from '@shared/api.interface';

export function getManagedRoles(): Promise<ManagedRole[]> {
  return apiRequest<ManagedRole[]>({ url: API_PATHS.roleManagerRoles, method: 'GET' });
}

export function addRoleMembers(bizID: string, body: RoleMembersMutation): Promise<void> {
  return apiRequest<void>({
    url: API_PATHS.roleManagerMembers(bizID),
    method: 'POST',
    data: body,
  });
}

export function removeRoleMembers(bizID: string, body: RoleMembersMutation): Promise<void> {
  return apiRequest<void>({
    url: `${API_PATHS.roleManagerMembers(bizID)}/batch_remove`,
    method: 'POST',
    data: body,
  });
}
