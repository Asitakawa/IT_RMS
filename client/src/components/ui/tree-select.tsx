import { useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface TreeSelectOption {
  value: string;
  label: string;
  children?: TreeSelectOption[];
}

interface TreeSelectProps {
  options: TreeSelectOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  ariaLabel?: string;
  /** 顶部「全部」清空项文案；不传则不渲染该行 */
  allLabel?: string;
  triggerClassName?: string;
}

const findLabel = (options: TreeSelectOption[], value: string | null): string | null => {
  for (const option of options) {
    if (option.value === value) return option.label;
    if (option.children) {
      const childLabel = findLabel(option.children, value);
      if (childLabel) return childLabel;
    }
  }
  return null;
};

const findParentValue = (
  options: TreeSelectOption[],
  value: string | null,
): string | null => {
  for (const option of options) {
    if (option.children?.some((child: TreeSelectOption) => child.value === value)) {
      return option.value;
    }
  }
  return null;
};

export const TreeSelect = ({
  options,
  value,
  onChange,
  placeholder = '请选择',
  ariaLabel,
  allLabel,
  triggerClassName,
}: TreeSelectProps) => {
  const [open, setOpen] = useState<boolean>(false);
  /** 默认收起；当前值是小类时初始展开其父大类，其余由用户点开 */
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const parent = findParentValue(options, value);
    return parent ? { [parent]: true } : {};
  });

  const selectedLabel = findLabel(options, value);

  const toggleExpand = (optionValue: string): void => {
    setExpanded((prev: Record<string, boolean>) => ({
      ...prev,
      [optionValue]: !prev[optionValue],
    }));
  };

  const rowClass = (selected: boolean): string =>
    cn(
      'flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[13px] transition-colors',
      selected ? 'bg-primary/10 font-semibold text-violet' : 'hover:bg-muted',
    );

  const renderRow = (option: TreeSelectOption): ReactNode => {
    const selected = value === option.value;
    const hasChildren = Boolean(option.children?.length);
    const isExpanded = expanded[option.value] === true;
    return (
      <div key={option.value}>
        <div className={rowClass(selected)} role="option" aria-selected={selected}>
          <button
            type="button"
            className={cn(
              'flex flex-1 items-center gap-1 text-left',
              selected ? 'text-violet' : 'text-foreground',
            )}
            onClick={() => {
              onChange(option.value);
              setOpen(false);
            }}
          >
            {selected ? <Check className="size-3.5 shrink-0" aria-hidden="true" /> : null}
            <span className="truncate">{option.label}</span>
          </button>
          {hasChildren ? (
            <button
              type="button"
              aria-label={`${isExpanded ? '收起' : '展开'} ${option.label}的下级选项`}
              aria-expanded={isExpanded}
              className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted"
              onClick={() => toggleExpand(option.value)}
            >
              <ChevronDown
                className={cn('size-3.5 transition-transform', isExpanded ? '' : '-rotate-90')}
                aria-hidden="true"
              />
            </button>
          ) : null}
        </div>
        {hasChildren && isExpanded ? (
          <div className="ml-4 border-l border-border/60 pl-1">
            {option.children?.map((child: TreeSelectOption) => {
              const childSelected = value === child.value;
              return (
                <button
                  key={child.value}
                  type="button"
                  className={rowClass(childSelected)}
                  role="option"
                  aria-selected={childSelected}
                  onClick={() => {
                    onChange(child.value);
                    setOpen(false);
                  }}
                >
                  {childSelected ? (
                    <Check className="size-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="size-3.5 shrink-0 opacity-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{child.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={ariaLabel ?? placeholder}
          className={cn(
            'w-full justify-between font-normal',
            selectedLabel ? 'text-foreground' : 'text-muted-foreground',
            triggerClassName,
          )}
        >
          <span className="truncate">{selectedLabel ?? placeholder}</span>
          <ChevronDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(280px,var(--radix-popover-trigger-width))] p-1" align="start">
        <div role="listbox" aria-label={ariaLabel ?? placeholder}>
          {allLabel ? (
            <button
              type="button"
              className={rowClass(value === null)}
              role="option"
              aria-selected={value === null}
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              <Check
                className={cn('size-3.5 shrink-0', value === null ? '' : 'opacity-0')}
                aria-hidden="true"
              />
              <span className="truncate">{allLabel}</span>
            </button>
          ) : null}
          {options.map((option: TreeSelectOption) => renderRow(option))}
        </div>
      </PopoverContent>
    </Popover>
  );
};
