import type { AxiosError } from 'axios';

interface BackendErrorBody {
  error?: {
    message?: string;
    fieldErrors?: Record<string, string[]>;
  };
}

/**
 * 按 coding-guide 的读取顺序提取后端错误文案：
 * error.message → 第一条 fieldErrors 文案 → 调用方兜底文案。
 * 403 已在 apiRequest 统一拦截，这里不重复判断。
 */
export function extractApiErrorMessage(
  error: unknown,
  fallback = '操作失败，请稍后重试',
): string {
  const axiosError = error as AxiosError<BackendErrorBody>;
  const data = axiosError?.response?.data?.error;
  if (data?.message) {
    return data.message;
  }
  const fieldErrors = data?.fieldErrors;
  if (fieldErrors) {
    const firstMessages = Object.values(fieldErrors)[0];
    if (firstMessages && firstMessages.length > 0) {
      return firstMessages[0];
    }
  }
  return fallback;
}
