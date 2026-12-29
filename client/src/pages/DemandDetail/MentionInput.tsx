import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { UserService } from '@lark-apaas/client-toolkit/tools/services';
import type { UserInfo } from '@lark-apaas/client-toolkit/tools/services';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

export interface MentionedUser {
  id: string;
  name: string;
}

interface MentionCandidate {
  id: string;
  name: string;
  avatar?: string;
}

interface MentionInputProps {
  /** 输入框文本（含 @姓名 片段） */
  value: string;
  onChange: (next: string) => void;
  /** 已选中的人员（通知对象） */
  mentioned: MentionedUser[];
  onMentionedChange: (next: MentionedUser[]) => void;
  id?: string;
  placeholder?: string;
  ariaLabel: string;
  /** 多行输入（进度说明） */
  multiline?: boolean;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
}

const SEARCH_DEBOUNCE_MS = 300;
/** @ 之后最多按多少个字符作为搜索关键词 */
const MAX_KEYWORD_LENGTH = 20;
const userService = new UserService();

/**
 * 从光标前的文本推导 @ 上下文：`@关键词`（关键词内不含空白与 @）。
 * 返回 @ 的位置与关键词，无法解析时返回 null。
 */
function resolveMentionContext(
  text: string,
  caret: number,
): { start: number; keyword: string } | null {
  const before: string = text.slice(0, caret);
  const atIndex: number = before.lastIndexOf('@');
  if (atIndex < 0) return null;
  const keyword: string = before.slice(atIndex + 1);
  if (keyword.length > MAX_KEYWORD_LENGTH) return null;
  if (/[\s\n@]/.test(keyword)) return null;
  return { start: atIndex, keyword };
}

const readCandidateName = (name: unknown): string => {
  if (typeof name === 'string') return name;
  if (name && typeof name === 'object') {
    const i18n = name as { zh_cn?: string; en_us?: string };
    return i18n.zh_cn || i18n.en_us || '';
  }
  return '';
};

/**
 * 输入框内 @ 选人：输入 @ 触发人员搜索浮层，选中后光标处插入「@姓名 」，
 * 被选中的人收进通知列表并以芯片展示在输入框下方。
 */
export const MentionInput = ({
  value,
  onChange,
  mentioned,
  onMentionedChange,
  id,
  placeholder,
  ariaLabel,
  multiline = false,
  rows = 3,
  maxLength,
  disabled = false,
}: MentionInputProps) => {
  const listboxId: string = useId();
  const fieldRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const searchSeq = useRef<number>(0);
  const [open, setOpen] = useState<boolean>(false);
  const [keyword, setKeyword] = useState<string>('');
  const [candidates, setCandidates] = useState<MentionCandidate[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchFailed, setSearchFailed] = useState<boolean>(false);

  /** @ 触发后按关键词防抖搜索人员 */
  useEffect(() => {
    if (!open) {
      setCandidates([]);
      setIsSearching(false);
      return undefined;
    }
    setIsSearching(true);
    const seq: number = searchSeq.current + 1;
    searchSeq.current = seq;
    const timer: number = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await userService.searchUsers({ query: keyword.trim() });
          if (searchSeq.current !== seq) return;
          const userList: (UserInfo & { avatar?: string })[] =
            response?.data?.userList ?? [];
          setCandidates(
            userList.map((user: UserInfo & { avatar?: string }) => ({
              id: user.userID ?? user.larkUserID ?? '',
              name: readCandidateName(user.name) || '同事',
              avatar: user.avatar,
            })).filter((item) => item.id !== ''),
          );
          setSearchFailed(false);
        } catch (error) {
          if (searchSeq.current !== seq) return;
          logger.warn('@ 人员搜索不可用', error);
          setCandidates([]);
          setSearchFailed(true);
        } finally {
          if (searchSeq.current === seq) setIsSearching(false);
        }
      })();
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [open, keyword]);

  const restoreCaret = useCallback((position: number) => {
    requestAnimationFrame(() => {
      const element = fieldRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(position, position);
    });
  }, []);

  const selectCandidate = useCallback(
    (candidate: MentionCandidate) => {
      const element = fieldRef.current;
      const caret: number =
        element && typeof element.selectionStart === 'number'
          ? element.selectionStart
          : value.length;
      const context = resolveMentionContext(value, caret);
      const start: number = context ? context.start : caret;
      const snippet: string = `@${candidate.name} `;
      onChange(`${value.slice(0, start)}${snippet}${value.slice(caret)}`);
      if (!mentioned.some((item: MentionedUser) => item.id === candidate.id)) {
        onMentionedChange([...mentioned, { id: candidate.id, name: candidate.name }]);
      }
      setOpen(false);
      setKeyword('');
      setCandidates([]);
      setActiveIndex(0);
      restoreCaret(start + snippet.length);
    },
    [mentioned, onChange, onMentionedChange, restoreCaret, value],
  );

  const handleChange = (
    event: ChangeEvent<HTMLTextAreaElement | HTMLInputElement>,
  ): void => {
    const next: string = event.target.value;
    const caret: number = event.target.selectionStart ?? next.length;
    onChange(next);
    const context = resolveMentionContext(next, caret);
    setOpen(context !== null);
    setKeyword(context?.keyword ?? '');
    setActiveIndex(0);
    if (context === null) setSearchFailed(false);
  };

  const handleKeyDown = (
    event: ReactKeyboardEvent<HTMLTextAreaElement | HTMLInputElement>,
  ): void => {
    if (!open) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((previous: number) =>
        candidates.length === 0 ? 0 : (previous + 1) % candidates.length,
      );
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((previous: number) =>
        candidates.length === 0
          ? 0
          : (previous - 1 + candidates.length) % candidates.length,
      );
      return;
    }
    if (event.key === 'Enter') {
      if (candidates.length === 0) return;
      event.preventDefault();
      selectCandidate(candidates[Math.min(activeIndex, candidates.length - 1)]);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  const removeMention = (userId: string): void => {
    onMentionedChange(
      mentioned.filter((item: MentionedUser) => item.id !== userId),
    );
  };

  const activeOptionId: string | undefined =
    open && candidates.length > 0
      ? `${listboxId}-option-${Math.min(activeIndex, candidates.length - 1)}`
      : undefined;

  const fieldProps = {
    id,
    value,
    onChange: handleChange,
    onKeyDown: handleKeyDown,
    onBlur: (): void => {
      // 点击候选项时 blur 先触发，延迟关闭避免打断点击
      window.setTimeout(() => setOpen(false), 120);
    },
    placeholder,
    maxLength,
    disabled,
    'aria-label': ariaLabel,
    'aria-autocomplete': 'list' as const,
    'aria-expanded': open,
    'aria-controls': listboxId,
    'aria-activedescendant': activeOptionId,
  };

  return (
    <div className="space-y-1.5">
      <div className="relative">
        {multiline ? (
          <Textarea
            {...fieldProps}
            rows={rows}
            ref={(element: HTMLTextAreaElement | null) => {
              fieldRef.current = element;
            }}
          />
        ) : (
          <Input
            {...fieldProps}
            ref={(element: HTMLInputElement | null) => {
              fieldRef.current = element;
            }}
          />
        )}

        {open ? (
          <div
            id={listboxId}
            role="listbox"
            aria-label="选择要通知的人员"
            className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg"
          >
            {isSearching ? (
              <p className="px-2.5 py-2 text-[12px] text-muted-foreground">
                正在搜索人员…
              </p>
            ) : candidates.length === 0 ? (
              <p className="px-2.5 py-2 text-[12px] text-muted-foreground">
                {searchFailed
                  ? '人员搜索暂不可用，可直接输入纯文本'
                  : '没有匹配的人员，继续输入姓名试试'}
              </p>
            ) : (
              candidates.map((candidate: MentionCandidate, index: number) => {
                const isActive: boolean = index === activeIndex;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    role="option"
                    id={`${listboxId}-option-${index}`}
                    aria-selected={isActive}
                    className={`flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                      isActive
                        ? 'bg-primary/10 text-violet'
                        : 'hover:bg-muted'
                    }`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => {
                      // 阻止 blur 导致浮层先关闭
                      event.preventDefault();
                      selectCandidate(candidate);
                    }}
                  >
                    <Avatar className="size-6">
                      {candidate.avatar ? (
                        <AvatarImage src={candidate.avatar} alt="" />
                      ) : null}
                      <AvatarFallback className="text-[11px]">
                        {candidate.name.slice(0, 1)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate">{candidate.name}</span>
                  </button>
                );
              })
            )}
          </div>
        ) : null}
      </div>

      {mentioned.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {mentioned.map((item: MentionedUser) => (
            <span
              key={item.id}
              className="flex items-center gap-1 rounded-sm border border-border bg-muted/60 py-0.5 pl-2 pr-1 text-[12px]"
            >
              @{item.name}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-5 px-1"
                aria-label={`移除 ${item.name}`}
                onClick={() => removeMention(item.id)}
              >
                <X aria-hidden="true" />
              </Button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};
