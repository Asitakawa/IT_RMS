import type { CSSProperties } from 'react';
import {
  Activity,
  CheckCircle2,
  FileSearch,
  Hammer,
  Hourglass,
  Stamp,
  UserPlus,
  UserSearch,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@client/src/components/ui/badge';
import type {
  ApprovalTaskStatus,
  DemandPriority,
  DemandStatus,
  DemandStatusGroup,
  ExecutionStatus,
} from '@shared/api.interface';
import {
  APPROVAL_TASK_STATUS_LABELS,
  DEMAND_PRIORITY_LABELS,
  DEMAND_STATUS_COLOR_VARS,
  DEMAND_STATUS_GROUP_LABELS,
  DEMAND_STATUS_LABELS,
  EXECUTION_STATUS_LABELS,
} from '@shared/api.interface';

/** 活跃流程同色不可辨，用语义图标区分形制；灰/红/琥珀可辨，保留圆点 */
const STATUS_ICONS: Partial<Record<DemandStatus | DemandStatusGroup, LucideIcon>> = {
  new: Stamp,
  pending_assignment: UserSearch,
  evaluating: FileSearch,
  scheduled: UserPlus,
  queued: Hourglass,
  in_progress: Hammer,
  pending_acceptance: CheckCircle2,
  executing: Hammer,
  processing: Activity,
};

interface StatusTagProps {
  status: DemandStatus;
}

export function StatusTag({ status }: StatusTagProps) {
  const Icon = STATUS_ICONS[status];
  return (
    <span
      className={`status-tag whitespace-nowrap${Icon ? ' status-tag-ico' : ''}`}
      style={{ '--status-color': DEMAND_STATUS_COLOR_VARS[status] } as CSSProperties}
    >
      {Icon ? <Icon className="size-3" aria-hidden="true" /> : null}
      {DEMAND_STATUS_LABELS[status]}
    </span>
  );
}

/** 归组色：复用该组代表状态的 --status-* token，不新增色相 */
const STATUS_GROUP_COLOR_VARS: Record<DemandStatusGroup, string> = {
  new: 'var(--status-pending)',
  pending_assignment: 'var(--status-scheduled)',
  rejected: 'var(--status-rejected)',
  queued: 'var(--status-pending)',
  evaluating: 'var(--status-evaluating)',
  executing: 'var(--status-progress)',
  on_hold: 'var(--status-hold)',
  closed: 'var(--status-closed)',
  declined: 'var(--status-declined)',
  cancelled: 'var(--status-cancelled)',
  processing: 'var(--status-progress)',
};

interface StatusGroupTagProps {
  group: DemandStatusGroup;
}

/** 状态归组标签（审批中/待指派审批/部门驳回/IT 评估/执行/暂定/验收完成/不予执行/已取消） */
export function StatusGroupTag({ group }: StatusGroupTagProps) {
  const Icon = STATUS_ICONS[group];
  return (
    <span
      className={`status-tag${Icon ? ' status-tag-ico' : ''}`}
      style={
        { '--status-color': STATUS_GROUP_COLOR_VARS[group] } as CSSProperties
      }
    >
      {Icon ? <Icon className="size-3" aria-hidden="true" /> : null}
      {DEMAND_STATUS_GROUP_LABELS[group]}
    </span>
  );
}

const PRIORITY_BADGE_VARIANTS: Record<DemandPriority, 'destructive' | 'secondary' | 'default'> = {
  urgent: 'destructive',
  medium: 'secondary',
  low: 'default',
};

interface PriorityTagProps {
  priority: DemandPriority;
}

export function PriorityTag({ priority }: PriorityTagProps) {
  return <Badge variant={PRIORITY_BADGE_VARIANTS[priority]}>{DEMAND_PRIORITY_LABELS[priority]}</Badge>;
}

const APPROVAL_TASK_COLOR_VARS: Record<ApprovalTaskStatus, string> = {
  pending: 'var(--status-pending)',
  approved: 'var(--status-acceptance)',
  rejected: 'var(--status-rejected)',
  skipped: 'var(--status-cancelled)',
};

interface ApprovalTaskStatusTagProps {
  status: ApprovalTaskStatus;
}

export function ApprovalTaskStatusTag({ status }: ApprovalTaskStatusTagProps) {
  return (
    <span
      className="status-tag"
      style={{ '--status-color': APPROVAL_TASK_COLOR_VARS[status] } as CSSProperties}
    >
      {APPROVAL_TASK_STATUS_LABELS[status]}
    </span>
  );
}

const EXECUTION_COLOR_VARS: Record<ExecutionStatus, string> = {
  pending: 'var(--status-scheduled)',
  in_progress: 'var(--status-progress)',
  done: 'var(--status-acceptance)',
};

interface ExecutionStatusTagProps {
  status: ExecutionStatus;
}

export function ExecutionStatusTag({ status }: ExecutionStatusTagProps) {
  return (
    <span
      className="status-tag"
      style={{ '--status-color': EXECUTION_COLOR_VARS[status] } as CSSProperties}
    >
      {EXECUTION_STATUS_LABELS[status]}
    </span>
  );
}
