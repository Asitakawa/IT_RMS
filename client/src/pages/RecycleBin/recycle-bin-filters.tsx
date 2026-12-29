import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { DemandStatus } from '@shared/api.interface';
import {
  DEMAND_STATUSES,
  DEMAND_STATUS_LABELS,
  isDemandStatus,
} from '@shared/api.interface';

export type RecycleBinStatusFilter = DemandStatus | 'all';

interface RecycleBinFiltersProps {
  keywordInput: string;
  onKeywordInputChange: (value: string) => void;
  /** 回车立即查询（输入过程为 400ms 防抖） */
  onKeywordCommit: () => void;
  status: RecycleBinStatusFilter;
  onStatusChange: (value: RecycleBinStatusFilter) => void;
}

/** 回收站筛选行：关键词（编号/标题）+ 状态 */
const RecycleBinFilters: React.FC<RecycleBinFiltersProps> = ({
  keywordInput,
  onKeywordInputChange,
  onKeywordCommit,
  status,
  onStatusChange,
}) => {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="按编号或标题搜索"
        placeholder="编号/标题搜索"
        value={keywordInput}
        className="h-9 w-full sm:w-52"
        onChange={(event) => onKeywordInputChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onKeywordCommit();
          }
        }}
      />

      <Select
        value={status}
        onValueChange={(value: string) =>
          onStatusChange(isDemandStatus(value) ? value : 'all')
        }
      >
        <SelectTrigger className="h-9 min-w-[124px]" aria-label="按状态筛选">
          <SelectValue placeholder="全部状态" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">全部状态</SelectItem>
          {DEMAND_STATUSES.map((item: DemandStatus) => (
            <SelectItem key={item} value={item}>
              {DEMAND_STATUS_LABELS[item]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <span className="text-[12px] text-muted-foreground">
        删除的需求可在此恢复或彻底删除
      </span>
    </div>
  );
};

export default RecycleBinFilters;
