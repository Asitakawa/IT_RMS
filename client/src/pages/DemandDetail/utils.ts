import dayjs from 'dayjs';
import type { Attachment } from '@shared/api.interface';
import { STATUS_LOG_ACTION_LABELS } from '@shared/api.interface';

/** 时间统一格式化：日期 + 时分 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return dayjs(value).format('YYYY-MM-DD HH:mm');
}

/** 纯日期格式化 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return dayjs(value).format('YYYY-MM-DD');
}

/** 日期区间展示（计划周期） */
export function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start && !end) return '未排期';
  return `${formatDate(start)} ~ ${formatDate(end)}`;
}

/** 今天（本地日期 yyyy-MM-dd），用于推算交付日 */
export function todayDateString(): string {
  return dayjs().format('YYYY-MM-DD');
}

/**
 * 按工作日推算交付日：从起始日次日开始累加，跳过周六周日。
 * 与后端 addBusinessDays 规则一致，保证前端预览与落库结果相同。
 */
export function addBusinessDays(startDay: string, workdays: number): string | null {
  if (!startDay) return null;
  const base: dayjs.Dayjs = dayjs(startDay);
  if (!base.isValid() || !Number.isFinite(workdays) || workdays <= 0) return null;
  let cursor: dayjs.Dayjs = base;
  let remaining: number = Math.floor(workdays);
  while (remaining > 0) {
    cursor = cursor.add(1, 'day');
    const weekday: number = cursor.day();
    if (weekday !== 0 && weekday !== 6) remaining -= 1;
  }
  return cursor.format('YYYY-MM-DD');
}

/** 附件大小格式化 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const units: string[] = ['B', 'KB', 'MB', 'GB'];
  let size: number = bytes;
  let unitIndex: number = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  const fixed: string = unitIndex === 0 ? String(Math.round(size)) : size.toFixed(1);
  return `${fixed} ${units[unitIndex]}`;
}

/** 状态日志 action → 中文文案（取值与标签统一在 shared 定义） */
export function getStatusActionLabel(action: string): string {
  if (action.startsWith('intervene_')) return '后台干预';
  return STATUS_LOG_ACTION_LABELS[action] ?? action;
}

/**
 * 重新提交时的附件简化为文本维护：每行一个附件，
 * 支持「文件名|链接」或仅链接（名称取链接末段）。
 */
export function parseAttachmentLines(text: string): Attachment[] {
  return text
    .split('\n')
    .map((line: string) => line.trim())
    .filter((line: string) => line.length > 0)
    .map((line: string) => {
      const [first, second] = line.split('|');
      const name: string = (second ? first : first.split('/').pop()) || '附件';
      const url: string = (second ?? first).trim();
      return { name: name.trim(), url, size: 0 };
    });
}

/** 附件文本回填（用于重新提交表单默认值） */
export function stringifyAttachments(attachments: Attachment[]): string {
  return attachments.map((item: Attachment) => `${item.name}|${item.url}`).join('\n');
}
