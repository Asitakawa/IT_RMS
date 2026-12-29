import { useState } from 'react';
import dayjs from 'dayjs';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

interface DateFilterButtonProps {
  /** 无障碍标签，如「提交时间起」 */
  label: string;
  /** yyyy-MM-dd，空串表示未选 */
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  className?: string;
}

/** 台账筛选用的日期选择：Popover + Calendar，支持清空 */
const DateFilterButton: React.FC<DateFilterButtonProps> = ({
  label,
  value,
  placeholder,
  onChange,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const selectedDate: Date | undefined = value ? dayjs(value).toDate() : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={label}
          className={cn(
            'h-9 justify-start gap-1.5 px-2.5 font-normal transition-colors',
            value ? 'text-foreground' : 'text-muted-foreground',
            className,
          )}
        >
          <CalendarDays className="size-3.5" aria-hidden="true" />
          <span className="tnum text-[13px]">{value || placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          onSelect={(date: Date | undefined) => {
            onChange(date ? dayjs(date).format('YYYY-MM-DD') : '');
            setOpen(false);
          }}
        />
        <div className="flex items-center gap-1.5 border-t p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 flex-1 text-[13px]"
            onClick={() => {
              onChange(dayjs().format('YYYY-MM-DD'));
              setOpen(false);
            }}
          >
            今天
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 flex-1 text-[13px]"
            disabled={!value}
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
          >
            清除
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default DateFilterButton;
