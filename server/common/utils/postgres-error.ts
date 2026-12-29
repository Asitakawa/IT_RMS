/**
 * 从 Drizzle 包装的错误链中提取 PostgreSQL SQLSTATE 错误码。
 * Drizzle 可能把原始 PostgreSQL error 放在 cause 链里，因此不能只读顶层 error.code。
 */
export function extractPostgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const { code, cause } = current as { code?: unknown; cause?: unknown };
    if (typeof code === 'string') return code;
    current = cause;
  }
  return undefined;
}
