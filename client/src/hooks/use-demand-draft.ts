import { useCallback, useEffect, useMemo, useRef } from 'react';
import { logger } from '@lark-apaas/client-toolkit/logger';
import type { Attachment, DemandPriority } from '@shared/api.interface';
import { DEMAND_PRIORITIES } from '@shared/api.interface';

/** 需求草稿存储键，草稿结构变更时升版本 */
export const DEMAND_DRAFT_STORAGE_KEY = 'it-demand-draft-v1';

/** 草稿自动保存防抖间隔 */
const DRAFT_SAVE_DEBOUNCE_MS = 800;

/** 草稿字段：新建需求表单中可持久化的内容 */
export interface DemandDraftValues {
  title: string;
  description: string;
  categoryId: string | null;
  priority: DemandPriority;
  /** 所属部门 id（demands 部门以 id 为键，同名小类靠 id 区分） */
  departmentId: string;
  expectedDate: string | null;
  firstApproverId: string | null;
  attachments: Attachment[];
}

export interface DemandDraft extends DemandDraftValues {
  /** 最近一次保存时间（ISO 字符串） */
  savedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPriority(value: unknown): value is DemandPriority {
  return (
    typeof value === 'string' &&
    (DEMAND_PRIORITIES as readonly string[]).includes(value)
  );
}

function isAttachment(value: unknown): value is Attachment {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.url === 'string' &&
    typeof value.size === 'number'
  );
}

/** 空草稿不落盘，避免出现「空白草稿」恢复提示 */
export function isDemandDraftEmpty(draft: DemandDraftValues): boolean {
  return (
    draft.title.trim() === '' &&
    draft.description.trim() === '' &&
    draft.departmentId.trim() === '' &&
    draft.categoryId === null &&
    draft.expectedDate === null &&
    draft.attachments.length === 0
  );
}

/** 读取本地草稿；内容损坏时返回 null 并清理残留 */
export function readDemandDraft(): DemandDraft | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw: string | null = window.localStorage.getItem(DEMAND_DRAFT_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      window.localStorage.removeItem(DEMAND_DRAFT_STORAGE_KEY);
      return null;
    }

    const rawAttachments: unknown = parsed.attachments;
    const attachments: Attachment[] = Array.isArray(rawAttachments)
      ? rawAttachments.filter(isAttachment)
      : [];

    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      categoryId: typeof parsed.categoryId === 'string' ? parsed.categoryId : null,
      priority: isPriority(parsed.priority) ? parsed.priority : 'medium',
      departmentId:
        typeof parsed.departmentId === 'string' ? parsed.departmentId : '',
      expectedDate:
        typeof parsed.expectedDate === 'string' ? parsed.expectedDate : null,
      firstApproverId:
        typeof parsed.firstApproverId === 'string' ? parsed.firstApproverId : null,
      attachments,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
    };
  } catch (error) {
    logger.warn('读取需求草稿失败', error);
    return null;
  }
}

/** 写入本地草稿，失败只记日志不打断填写 */
export function writeDemandDraft(values: DemandDraftValues): void {
  if (typeof window === 'undefined') return;

  const draft: DemandDraft = { ...values, savedAt: new Date().toISOString() };
  try {
    window.localStorage.setItem(DEMAND_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch (error) {
    logger.warn('保存需求草稿失败', error);
  }
}

/** 清除本地草稿 */
export function clearDemandDraft(): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.removeItem(DEMAND_DRAFT_STORAGE_KEY);
  } catch (error) {
    logger.warn('清除需求草稿失败', error);
  }
}

interface UseDemandDraftOptions {
  /** 仅新建场景启用自动保存（编辑已有需求不写草稿） */
  enabled: boolean;
  values: DemandDraftValues;
}

/**
 * 需求表单草稿自动保存：字段变化后防抖写入 localStorage。
 * 返回值 clearDraft 供提交成功后清除草稿。
 */
export function useDemandDraft({
  enabled,
  values,
}: UseDemandDraftOptions): { clearDraft: () => void } {
  const timerRef = useRef<number | null>(null);

  // 依赖按字段展开，避免 values 对象每次都新建造成反复写盘
  const serializedValues: string = useMemo(
    () => JSON.stringify(values),
    [
      values.title,
      values.description,
      values.categoryId,
      values.priority,
      values.departmentId,
      values.expectedDate,
      values.firstApproverId,
      values.attachments,
    ],
  );

  const clearDraft = useCallback((): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    clearDemandDraft();
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const pending: DemandDraftValues = JSON.parse(serializedValues);
      if (isDemandDraftEmpty(pending)) {
        clearDemandDraft();
        return;
      }
      writeDemandDraft(pending);
    }, DRAFT_SAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [enabled, serializedValues]);

  return { clearDraft };
}
