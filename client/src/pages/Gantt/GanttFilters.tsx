import { CalendarIcon, CircleCheck, RotateCcw } from 'lucide-react';
import dayjs from 'dayjs';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Calendar } from '@/components/ui/calendar';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEMAND_STATUS_GROUPS,
  DEMAND_STATUS_GROUP_LABELS,
} from '@shared/api.interface';
import type { DemandStatusGroup } from '@shared/api.interface';

export type DemandStatusFilter = DemandStatusGroup | 'all';

const isDemandStatusFilter = (value: string): value is DemandStatusFilter =>
  value === 'all' ||
  (DEMAND_STATUS_GROUPS as readonly string[]).includes(value);

interface GanttFiltersProps {
  /** 用户侧文案不暴露归档概念，管理侧保留「已完结及已归档」 */
  perspective: 'mine' | 'all';
  demandStatus: DemandStatusFilter;
  onDemandStatusChange: (status: DemandStatusFilter) => void;
  from: Date | undefined;
  onFromChange: (date: Date | undefined) => void;
  to: Date | undefined;
  onToChange: (date: Date | undefined) => void;
  includeFinished: boolean;
  onIncludeFinishedChange: (checked: boolean) => void;
  onReset: () => void;
}

/** 甘特图筛选：按需求状态与提交时间 */
const GanttFilters = ({
  perspective,
  demandStatus,
  onDemandStatusChange,
  from,
  onFromChange,
  to,
  onToChange,
  includeFinished,
  onIncludeFinishedChange,
  onReset,
}: GanttFiltersProps) => {
  return (
    <Card className="@container min-w-0 p-4 sm:p-5">
      <div className="grid min-w-0 grid-cols-1 items-end gap-3 @min-[17rem]:grid-cols-2 @lg:grid-cols-3 @min-[48rem]:grid-cols-[repeat(3,minmax(0,1fr))_auto_auto]">
        <div className="col-span-full min-w-0 space-y-1.5 @lg:col-span-1">
          <Label htmlFor="gantt-demand-status">需求状态</Label>
          <Select
            value={demandStatus}
            onValueChange={(value: string) => {
              if (isDemandStatusFilter(value)) onDemandStatusChange(value);
            }}
          >
            <SelectTrigger id="gantt-demand-status" className="w-full">
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              {DEMAND_STATUS_GROUPS.map((item: DemandStatusGroup) => (
                <SelectItem key={item} value={item}>
                  {DEMAND_STATUS_GROUP_LABELS[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="gantt-from">提交时间起</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="gantt-from"
                variant="outline"
                className="tnum w-full justify-start gap-1 px-2 text-xs font-normal @lg:gap-2 @lg:text-sm"
              >
                <CalendarIcon className="size-3.5" aria-hidden="true" />
                {from ? dayjs(from).format('YYYY-MM-DD') : '不限'}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={from}
                onSelect={onFromChange}
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="gantt-to">提交时间止</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="gantt-to"
                variant="outline"
                className="tnum w-full justify-start gap-1 px-2 text-xs font-normal @lg:gap-2 @lg:text-sm"
              >
                <CalendarIcon className="size-3.5" aria-hidden="true" />
                {to ? dayjs(to).format('YYYY-MM-DD') : '不限'}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={to} onSelect={onToChange} />
            </PopoverContent>
          </Popover>
        </div>

        <div className="col-span-full flex min-h-9 items-center gap-1.5 @lg:col-span-2 @min-[48rem]:col-span-1">
          <Switch
            id="gantt-filter-finished"
            checked={includeFinished}
            onCheckedChange={(checked: boolean) => onIncludeFinishedChange(checked)}
          />
          <Label
            htmlFor="gantt-filter-finished"
            className="flex cursor-pointer items-center gap-1 text-[13px] font-normal text-muted-foreground"
          >
            <CircleCheck className="size-3.5" aria-hidden="true" />
            {perspective === 'all' ? '显示已完结及已归档' : '显示已完结'}
          </Label>
        </div>

        <Button variant="outline" onClick={onReset} className="col-span-full @lg:col-span-1 @lg:justify-self-end">
          <RotateCcw className="size-4" aria-hidden="true" />
          重置
        </Button>
      </div>
    </Card>
  );
};

export default GanttFilters;
