import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type { AxiosRequestConfig } from 'axios';

/**
 * 统一请求出口：403 是正常响应不会进 catch，必须在这里拦截；
 * 其余状态码由 axios 默认行为抛出。
 */
export async function apiRequest<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await axiosForBackend(config);
  if (response.status === 403) {
    throw new Error('无操作权限，请联系管理员分配角色');
  }
  return response.data as T;
}
