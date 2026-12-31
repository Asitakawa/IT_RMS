/* 前后端共享的类型写在这里 */

/* ===== 固定取值（状态、类型等）在这里定义一次，前后端都从这里导入 ===== */

export const DEMAND_STATUSES = [
  'new',
  'pending_assignment',
  'rejected',
  'queued',
  'evaluating',
  'on_hold',
  'scheduled',
  'in_progress',
  'pending_acceptance',
  'closed',
  'declined',
  'cancelled',
] as const;
export type DemandStatus = (typeof DEMAND_STATUSES)[number];
export const isDemandStatus = (v: string): v is DemandStatus =>
  (DEMAND_STATUSES as readonly string[]).includes(v);
export const DEMAND_STATUS_LABELS: Record<DemandStatus, string> = {
  new: '审批中',
  pending_assignment: '待指派审批',
  rejected: '部门驳回',
  queued: '排队中',
  evaluating: 'IT 评估',
  on_hold: '暂定',
  scheduled: '待分派',
  in_progress: '执行中',
  pending_acceptance: '待验收',
  closed: '验收完成',
  declined: '不予执行',
  cancelled: '已取消',
};
/** 需求状态 → 主题状态色变量名（页面状态标签用） */
export const DEMAND_STATUS_COLOR_VARS: Record<DemandStatus, string> = {
  new: 'var(--status-pending)',
  pending_assignment: 'var(--status-scheduled)',
  rejected: 'var(--status-rejected)',
  queued: 'var(--status-pending)',
  evaluating: 'var(--status-evaluating)',
  on_hold: 'var(--status-hold)',
  scheduled: 'var(--status-scheduled)',
  in_progress: 'var(--status-progress)',
  pending_acceptance: 'var(--status-acceptance)',
  closed: 'var(--status-closed)',
  declined: 'var(--status-declined)',
  cancelled: 'var(--status-cancelled)',
};

/* ===== 状态归组（台账筛选 / 概览统计的二级分组） ===== */

export const DEMAND_STATUS_GROUPS = [
  'new',
  'pending_assignment',
  'rejected',
  'queued',
  'evaluating',
  'executing',
  'on_hold',
  'closed',
  'declined',
  'cancelled',
  'processing',
] as const;
export type DemandStatusGroup = (typeof DEMAND_STATUS_GROUPS)[number];
export const DEMAND_STATUS_GROUP_LABELS: Record<DemandStatusGroup, string> = {
  new: '审批中',
  pending_assignment: '待指派审批',
  rejected: '部门驳回',
  queued: '排队中',
  evaluating: 'IT 评估',
  executing: '执行',
  on_hold: '暂定',
  closed: '验收完成',
  declined: '不予执行',
  cancelled: '已取消',
  processing: '进行中',
};
export const DEMAND_STATUS_GROUP_MEMBERS: Record<DemandStatusGroup, DemandStatus[]> = {
  new: ['new'],
  pending_assignment: ['pending_assignment'],
  rejected: ['rejected'],
  queued: ['queued'],
  evaluating: ['evaluating'],
  executing: ['scheduled', 'in_progress', 'pending_acceptance'],
  on_hold: ['on_hold'],
  closed: ['closed'],
  declined: ['declined'],
  cancelled: ['cancelled'],
  /** 复合组：概览「进行中」面板（待指派/审批中/排队/评估/待分派/执行/待验收/暂定） */
  processing: [
    'pending_assignment',
    'new',
    'queued',
    'evaluating',
    'scheduled',
    'in_progress',
    'pending_acceptance',
    'on_hold',
  ],
};

/** 管理员可归档的状态（已完结需求） */
export const ARCHIVABLE_STATUSES: DemandStatus[] = [
  'closed',
  'declined',
  'cancelled',
];
/** 台账与各池默认不展示不予执行，仅专门筛选可见 */
export const DEFAULT_HIDDEN_STATUSES: DemandStatus[] = ['declined'];

export const DEMAND_PRIORITIES = ['urgent', 'medium', 'low'] as const;
export type DemandPriority = (typeof DEMAND_PRIORITIES)[number];
export const isDemandPriority = (v: string): v is DemandPriority =>
  (DEMAND_PRIORITIES as readonly string[]).includes(v);
export const DEMAND_PRIORITY_LABELS: Record<DemandPriority, string> = {
  urgent: '高',
  medium: '中',
  low: '低',
};

export const APPROVAL_TASK_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'skipped',
] as const;
export type ApprovalTaskStatus = (typeof APPROVAL_TASK_STATUSES)[number];
export const isApprovalTaskStatus = (v: string): v is ApprovalTaskStatus =>
  (APPROVAL_TASK_STATUSES as readonly string[]).includes(v);
export const APPROVAL_TASK_STATUS_LABELS: Record<ApprovalTaskStatus, string> = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
  skipped: '已跳过',
};

export const APPROVER_TYPES = ['dept_leader', 'specified'] as const;
export type ApproverType = (typeof APPROVER_TYPES)[number];
export const isApproverType = (v: string): v is ApproverType =>
  (APPROVER_TYPES as readonly string[]).includes(v);
export const APPROVER_TYPE_LABELS: Record<ApproverType, string> = {
  dept_leader: '直属上级 → 一级部门负责人',
  specified: '指定审批人',
};
/** 审批任务类型标签：approval_tasks.approverType 含评估任务（evaluation），前端按此区分展示 */
export const APPROVAL_TASK_TYPE_LABELS: Record<ApproverType | 'evaluation', string> = {
  dept_leader: '直属上级 → 一级部门负责人',
  specified: '指定审批人',
  evaluation: '评估人',
};

/** 审批流节点类型：approval=审批节点，evaluation=评估节点（多评估人或签/会签） */
export const APPROVAL_NODE_KINDS = ['approval', 'evaluation'] as const;
export type ApprovalNodeKind = (typeof APPROVAL_NODE_KINDS)[number];
export const isApprovalNodeKind = (v: string): v is ApprovalNodeKind =>
  (APPROVAL_NODE_KINDS as readonly string[]).includes(v);
export const APPROVAL_NODE_KIND_LABELS: Record<ApprovalNodeKind, string> = {
  approval: '审批节点',
  evaluation: '评估节点',
};

/** 评估节点签批模式：any=或签，all=会签（全员提交，相同结论按配置顺序） */
export const EVALUATION_SIGN_MODES = ['any', 'all'] as const;
export type EvaluationSignMode = (typeof EVALUATION_SIGN_MODES)[number];
export const isEvaluationSignMode = (v: string): v is EvaluationSignMode =>
  (EVALUATION_SIGN_MODES as readonly string[]).includes(v);
export const EVALUATION_SIGN_MODE_LABELS: Record<EvaluationSignMode, string> = {
  any: '或签（首个有效提交生效）',
  all: '会签（全员提交后定案）',
};

export const EXECUTION_STATUSES = ['pending', 'in_progress', 'done'] as const;
export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];
export const isExecutionStatus = (v: string): v is ExecutionStatus =>
  (EXECUTION_STATUSES as readonly string[]).includes(v);

export const EXECUTION_LOG_ACTIONS = [
  'progress',
  'transfer',
  'config',
  'assignee_add',
  'collab_add',
  'collab_exit',
  'cc',
] as const;
export type ExecutionLogAction = (typeof EXECUTION_LOG_ACTIONS)[number];
export const isExecutionLogAction = (v: string): v is ExecutionLogAction =>
  (EXECUTION_LOG_ACTIONS as readonly string[]).includes(v);
export const EXECUTION_LOG_ACTION_LABELS: Record<ExecutionLogAction, string> = {
  progress: '进度更新',
  transfer: '转交',
  config: '任务调整',
  assignee_add: '新增执行人',
  collab_add: '新增协助人',
  collab_exit: '退出协作',
  cc: '抄送通知',
};
export const EXECUTION_STATUS_LABELS: Record<ExecutionStatus, string> = {
  pending: '待开始',
  in_progress: '进行中',
  done: '已完成',
};

/* ===== 评估结论 / 执行方式 / 关闭材料类别 ===== */

export const EVALUATION_CONCLUSIONS = ['execute', 'on_hold', 'declined'] as const;
export type EvaluationConclusion = (typeof EVALUATION_CONCLUSIONS)[number];
export const isEvaluationConclusion = (v: string): v is EvaluationConclusion =>
  (EVALUATION_CONCLUSIONS as readonly string[]).includes(v);
export const EVALUATION_CONCLUSION_LABELS: Record<EvaluationConclusion, string> = {
  execute: '进入执行',
  on_hold: '暂定挂起',
  declined: '不予执行',
};

export const EXECUTION_MODES = ['internal', 'external'] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];
export const isExecutionMode = (v: string): v is ExecutionMode =>
  (EXECUTION_MODES as readonly string[]).includes(v);
export const EXECUTION_MODE_LABELS: Record<ExecutionMode, string> = {
  internal: '内部进行',
  external: '外包',
};

export const CLOSURE_MATERIAL_CATEGORIES = [
  'plan',
  'process',
  'supplier',
  'deliverable',
] as const;
export type ClosureMaterialCategory = (typeof CLOSURE_MATERIAL_CATEGORIES)[number];
export const isClosureMaterialCategory = (v: string): v is ClosureMaterialCategory =>
  (CLOSURE_MATERIAL_CATEGORIES as readonly string[]).includes(v);
export const CLOSURE_MATERIAL_CATEGORY_LABELS: Record<ClosureMaterialCategory, string> = {
  plan: '方案材料',
  process: '过程材料',
  supplier: '供应商资料',
  deliverable: '需求产物',
};

/* ===== 通用 ===== */

export interface Attachment {
  name: string;
  url: string;
  size: number;
}

export interface PageQuery {
  page: number;
  pageSize: number;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DemandListResult extends PagedResult<DemandSummary> {
  viewerIsAdmin: boolean;
}

/** 全流程池待办计数（admin+super_admin；executing 仅执行中，archived 不受排除限制） */
export interface PoolCountsResult {
  approving: number;
  evaluating: number;
  executing: number;
  pendingAcceptance: number;
  finished: number;
  archived: number;
}

/** 当前用户所属部门（按飞书通讯录部门自动匹配；查不到为 null，由用户手选） */
export interface MyDepartmentResult {
  departmentId: string | null;
}

/** 排队位次横幅（排队中需求的详情页展示） */
export interface DemandQueuePositionResult {
  aheadCount: number;
}

/* ===== 需求 ===== */

export interface DemandSummary {
  id: string;
  demandNo: string;
  title: string;
  categoryId: string | null;
  /** 分类路径名：挂小类时为「大类 / 小类」，挂大类时为大类名 */
  categoryName: string | null;
  priority: DemandPriority;
  expectedDate: string | null;
  department: string;
  /** 妙搭 userId，前端用 business-ui UserDisplay 渲染 */
  submitterId: string;
  status: DemandStatus;
  /** 归属部门 id（同名小类区分键；存量孤儿行可能为 null） */
  departmentId: string | null;
  /** 已归档（已完结且被提交人归档，默认列表/概览/甘特排除） */
  archived: boolean;
  /** 当前审批节点名（审批中时有值），供台账列表展示 */
  currentApprovalNodeName: string | null;
  /** 当前审批节点处理人 ID（审批中时有值），列表节点旁展示姓名 */
  currentNodeApproverId: string | null;
  /** 当前 pending 评估任务的评估人集合（评估中/暂定时有值），台账评估人列与详情表单可见性判定用 */
  evaluationAssigneeIds: string[];
  /** 需求全部执行任务的执行人集合（去重，无执行任务为空数组），执行池执行人列展示用 */
  executionAssigneeIds: string[];
  /** 当前用户可编辑（本人提交且状态为审批中/部门驳回） */
  canEdit: boolean;
  /** 当前用户可删除（admin+super_admin，任意状态含已归档，删除后进回收站） */
  canDelete: boolean;
  /** 当前用户可归档（本人提交且状态为已完结，归档后默认列表不可见） */
  canArchive: boolean;
  /** 需求人验收打分（1-10，未评为 null） */
  rating: number | null;
  createdAt: string;
  updatedAt: string;
}

/** 修正执行计划时携带打开详情时的版本，防止覆盖其他人的变更。 */
export interface UpdateDemandPlanRequest {
  /** 打开弹窗时的全部未完成任务。null 恢复自动分配，省略整个数组则保持原分配。 */
  allocations?: { executionId: string; assigneeId: string; estimatedHours: number | null }[];
  estimatedWorkload: number;
  plannedLaunchDate: string;
  expectedUpdatedAt: string;
}

export interface DemandDetail extends DemandSummary {
  description: string;
  attachments: Attachment[];
  /** 当前查看人是否 admin+super_admin（服务端下发，前端不再依赖平台角色接口） */
  viewerIsAdmin: boolean;
  /** 当前查看人是否需求提交人（服务端下发，本地验证入口下 useCurrentUserProfile 不可达） */
  viewerIsSubmitter: boolean;
  /** IT 评估：需求反馈 */
  evaluationFeedback: string | null;
  /** IT 评估：计划上线时间 yyyy-MM-dd（结论=进入执行时有值） */
  plannedLaunchDate: string | null;
  /** IT 评估：执行方式（结论=进入执行时有值） */
  executionMode: ExecutionMode | null;
  /** IT 评估：工时/资源评估（小时整数，8 小时/工作日口径） */
  estimatedWorkload: number | null;
  /** IT 评估：协同人 userId 列表 */
  collaboratorIds: string[];
  /** 暂定原因（结论=暂定挂起时有值） */
  onHoldReason: string | null;
  /** 暂定对接人 userId（结论=暂定挂起时有值） */
  onHoldContactId: string | null;
  /** 不予执行理由（结论=不予执行时有值） */
  declinedReason: string | null;
  /** 关闭沉淀材料 */
  closureMaterials: ClosureMaterial[];
  evaluatedById: string | null;
  evaluatedAt: string | null;
  /** 需求人打分时间（评分时才有） */
  ratedAt: string | null;
  approvalTasks: ApprovalTaskItem[];
  executions: ExecutionItem[];
  statusLogs: StatusLogItem[];
  comments: CommentItem[];
  /** 排队位次：创建早于本需求且未完结的需求数（仅排队中时有值） */
  queueAheadCount: number | null;
}

/* ===== 排队机制 ===== */

/** 排队概况（提交表单页提示条用，登录即可见） */
export interface QueueStatusResult {
  /** 排队机制是否启用（未启用时不显示排队相关文案） */
  enabled: boolean;
  /** 当前处理中需求数（评估中+执行中+待验收，排队闸门的占位口径） */
  processingCount: number;
  /** 当前排队中需求数 */
  queuedCount: number;
}

/** 排队设置（后台配置） */
export interface QueueConfigResult extends QueueStatusResult {
  /** 同时处理需求数阈值（占位 ≥ 阈值时新需求排队） */
  threshold: number;
}

export interface UpdateQueueConfigRequest {
  enabled: boolean;
  threshold: number;
}

/* ===== 每日待办汇总 ===== */

/** 每日待办汇总设置（后台配置） */
export interface DailyDigestConfigResult {
  /** 是否启用每日汇总发送 */
  enabled: boolean;
  /** 发送时间小时 0-23（Asia/Shanghai） */
  sendHour: number;
  /** 发送时间分钟 0 或 30（与触发器 30 分钟粒度对齐） */
  sendMinute: number;
  /** 通知链接基址（管理员保存配置/手动发送时自动回填，定时发送用） */
  baseUrl: string | null;
  /** 上次定时处理日期（含无人有待办，不代表送达） */
  lastSentDate: string | null;
  /** 每日待办的通知触发器开关，与定时开关分开控制 */
  triggerEnabled: boolean;
}

export interface UpdateDailyDigestConfigRequest {
  enabled: boolean;
  sendHour: number;
  sendMinute: number;
}

/** 手动/定时发送结果统计 */
export interface DailyDigestSendResult {
  /** 本次通知到的用户数（仅统计有待办的用户） */
  userCount: number;
  /** 发送成功条数 */
  sentCount: number;
  /** 发送失败条数（记日志不阻塞） */
  failedCount: number;
  /** 通知触发器关闭导致的整体跳过 */
  skippedDisabled: boolean;
  /** 本次发送时间（ISO） */
  sentAt: string;
}

/* ===== 回收站 ===== */

/** 回收站条目：删除时写入快照，恢复时整行写回 demands（原 id/编号/状态） */
export interface RecycleBinItem {
  id: string;
  demandNo: string;
  title: string;
  /** 分类路径名「大类 / 小类」；删除前后分类被删时为 null */
  categoryName: string | null;
  department: string;
  departmentId: string | null;
  /** 提交人 userId，前端 UserDisplay 渲染 */
  submitterId: string;
  status: DemandStatus;
  priority: DemandPriority;
  /** 删除时是否已归档 */
  archived: boolean;
  /** 删除人 userId，前端 UserDisplay 渲染 */
  deletedById: string;
  /** 删除时间 ISO 字符串 */
  deletedAt: string;
}

export interface RecycleBinListQuery extends PageQuery {
  /** 编号/标题关键词 */
  keyword?: string;
  status?: DemandStatus;
}

export interface RecycleBinListResult extends PagedResult<RecycleBinItem> {}

/** 恢复/彻底删除响应 */
export interface RecycleBinMutationResponse {
  success: boolean;
  demandNo: string;
}

export interface CreateDemandRequest {
  title: string;
  description: string;
  /** 需求分类必填：必须是启用的小类（大类下配置了启用小类时禁止只挂大类） */
  categoryId: string;
  priority: DemandPriority;
  /** ISO 日期 yyyy-MM-dd，可空 */
  expectedDate: string | null;
  attachments: Attachment[];
  /** 归属部门 id：必须为启用部门，大类下有启用小类时必须选到小类（同名小类靠 id 区分） */
  departmentId: string;
  /** 一级审批人兜底：部门负责人解析不到时由提交人指定；解析到时也可覆盖 */
  firstApproverId: string | null;
}

export interface UpdateDemandRequest {
  title: string;
  description: string;
  /** 需求分类必填：必须是启用的小类（大类下配置了启用小类时禁止只挂大类） */
  categoryId: string;
  priority: DemandPriority;
  expectedDate: string | null;
  attachments: Attachment[];
  /** 归属部门 id：必须为启用部门，大类下有启用小类时必须选到小类（同名小类靠 id 区分） */
  departmentId: string;
}

export interface ResubmitRequest extends Omit<UpdateDemandRequest, 'departmentId'> {
  /** 重新提交时的一级审批人兜底/覆盖 */
  firstApproverId: string | null;
}

export const DEMAND_MINE_STAGES = ['approving', 'evaluating', 'executing'] as const;
export type DemandMineStage = (typeof DEMAND_MINE_STAGES)[number];

export interface DemandListQuery extends PageQuery {
  status?: DemandStatus;
  /** 状态归组筛选（与 status 互斥使用） */
  statusGroup?: DemandStatusGroup;
  priority?: DemandPriority;
  categoryId?: string;
  /** 部门筛选（部门 id；选中大类时前端展开为其下启用小类 id+大类 id 本身；单选小类=单元素数组） */
  departmentIds?: string[];
  keyword?: string;
  /** 只看我提交的 */
  mine?: boolean;
  /** 按提出人筛选（用户 ID） */
  submitterId?: string;
  /** 按执行人筛选（用户 ID） */
  assigneeId?: string;
  /** 仅显示与当前用户相关的需求（我提交/待我审批/由我执行） */
  related?: boolean;
  /** 仅看尚无执行任务的待分派需求（scheduled 与执行中无任务） */
  awaitingAssignment?: boolean;
  /** 池视角「只看我的」：该阶段需要当前用户处理的需求（审批/评估/执行） */
  mineStage?: DemandMineStage;
  /** true=仅看已归档；缺省=排除已归档 */
  archived?: boolean;
  /** 提交时间起 yyyy-MM-dd */
  rangeStart?: string;
  /** 提交时间止 yyyy-MM-dd */
  rangeEnd?: string;
}

/* ===== 审批（单节点：部门负责人） ===== */

export interface ApprovalTaskItem {
  id: string;
  demandId: string;
  nodeOrder: number;
  nodeName: string;
  /** 评估任务的值为 'evaluation'，其余为审批节点类型 */
  approverType: ApproverType | 'evaluation';
  approverId: string;
  status: ApprovalTaskStatus;
  comment: string | null;
  actedAt: string | null;
  createdAt: string;
  /** 评估任务已提交时的结论（execute/on_hold/declined），审批任务为 null */
  evaluationConclusion: EvaluationConclusion | null;
  /** 评估结论附件载荷（说明/工作量/执行人等），审批任务为 null */
  evaluationPayload: Record<string, unknown> | null;
  /** 评估任务的签批模式 */
  signMode: 'any' | 'all';
}

export interface ApprovalActRequest {
  action: 'approve' | 'reject';
  comment?: string;
}

export interface ApprovalTransferRequest {
  toUserId: string;
  comment?: string;
}

export interface MyApprovalTask extends ApprovalTaskItem {
  demandNo: string;
  demandTitle: string;
  /** 需求描述摘要（服务端截断 200 字，列表直接决策用） */
  demandDescription: string;
  demandDepartment: string;
  demandPriority: DemandPriority;
  demandSubmitterId: string;
  demandStatus: DemandStatus;
  /** 提交附件数（提醒审批人去详情页查看） */
  demandAttachmentCount: number;
  /** 期望上线日期 */
  demandExpectedDate: string | null;
}

export interface MyApprovalsResult {
  pending: MyApprovalTask[];
  done: MyApprovalTask[];
  /** 当前查看人是否 admin+super_admin（待分派 tab 可见性） */
  viewerIsAdmin: boolean;
}

/** 审批流节点预览（表单展示用） */
export interface ResolveFirstNodePreviewNode {
  skip?: string;
  nodeName: string;
  approverType: ApproverType | 'evaluation';
  /** specified 节点配置的审批人；dept_leader 节点按部门解析后回填，解析不到为 null */
  approverUserId: string | null;
  /** 节点类型：evaluation 表示评估节点（链尾） */
  nodeKind?: ApprovalNodeKind;
  /** 评估节点签批模式 */
  signMode?: EvaluationSignMode;
  /** 评估节点评估人集合（解析后：配置集合或默认数字化运营部负责人），其他节点为空数组 */
  evaluatorIds?: string[];
}

/** 表单预解析审批链首节点（预览用途，不抛错） */
export interface ResolveFirstNodeResult {
  warning?: string;
  /** 命中的审批流名称（如「系统业务 · 加急优先级」），无可用流程为 null */
  flowName: string | null;
  /** 首节点审批人 userId：dept_leader 按部门解析（手动指定不在此体现），specified 为节点配置；解析不到为 null */
  approverId: string | null;
  /** 首节点审批人类型，无可用流程为 null；仅 dept_leader 时表单提供手动指定入口 */
  firstNodeApproverType: ApproverType | null;
  /** 命中流程的启用节点预览（按 nodeOrder 升序） */
  nodes: ResolveFirstNodePreviewNode[];
}

/** 后台干预 */
export interface InterveneRequest {
  action: 'transfer_current' | 'skip_current' | 'change_status' | 'terminate';
  /** transfer_current：新审批人 */
  toUserId?: string;
  /** change_status：目标状态 */
  toStatus?: DemandStatus;
  comment?: string;
}

/* ===== 部门树（两级，对齐通讯录框架） ===== */

export interface DepartmentNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  enabled: boolean;
  /** 部门负责人 userId（dept_leaders 映射现值）；null = 未配置 */
  leaderUserId: string | null;
  /** 负责人映射是否生效；null = 未配置负责人 */
  leaderEnabled: boolean | null;
}

export interface DepartmentTreeNode extends DepartmentNode {
  children: DepartmentNode[];
}

export interface SaveDepartmentRequest {
  name: string;
  parentId: string | null;
  sortOrder?: number;
  enabled?: boolean;
  /** 部门负责人（可选）：设置时随部门一并写入 dept_leaders；null = 不设置 */
  leaderUserId?: string | null;
  /** 负责人生效开关（仅 leaderUserId 有值时生效，缺省视为生效） */
  leaderEnabled?: boolean;
}

/* ===== 飞书组织架构同步（预览 → 确认 → 写入两级部门与负责人） ===== */

export interface FeishuSyncLeaderPreview {
  /** 飞书侧负责人姓名（直查飞书通讯录，未设置或查询失败为 null） */
  name: string | null;
  email: string | null;
  /** 飞书 open_id → 妙搭 userId 转换结果；null = 无映射（常见于外部联系人），跳过写入 */
  miaodaUserId: string | null;
}

export interface FeishuSyncDepartmentPreview {
  name: string;
  /** 映射后层级：1 = 飞书一级映射大类，2 = 飞书二级映射小类 */
  level: 1 | 2;
  /** level=2 时所属大类名；level=1 为 null */
  parentName: string | null;
  openDepartmentId: string;
  memberCount: number | null;
  /** 飞书原始层级路径（含并入的三级+部门，斜杠分隔） */
  feishuPath: string;
  leader: FeishuSyncLeaderPreview | null;
  action: 'create' | 'bind' | 'rename' | 'move' | 'rename_move' | 'keep' | 'skip';
  currentPath: string | null;
  parentOpenId: string | null;
  dependsOn: string[];
  leaderState: 'resolved' | 'unset' | 'unavailable' | 'unmapped';
  skipReason: string | null;
  /** 负责人写入动作：set = 将写入/更新；skip = 未设置或无法映射跳过；keep = 与系统现值一致不动 */
  leaderAction: 'set' | 'skip' | 'keep';
  leaderSkipReason: string | null;
  /** 系统当前负责人（dept_leaders 现值，仅 set 时展示 old→new） */
  currentLeaderUserId: string | null;
}

export interface FeishuSyncPreviewResult {
  version: string;
  /** 飞书租户公司名（权限范围降级拿不到根部门时为空字符串） */
  companyName: string;
  /** 映射后的两级部门平铺列表（大类在前，同级按飞书 order） */
  departments: FeishuSyncDepartmentPreview[];
  /** 三级及以下被并入直属二级的部门名列表（格式：三级名 → 所属二级名） */
  deepMerged: string[];
  /** 系统有而飞书没有的部门名（不删除，仅提示） */
  existingOnly: string[];
  stats: {
    feishuCount: number;
    bind: number;
    rename: number;
    move: number;
    rename_move: number;
    keep: number;
    create: number;
    update: number;
    skip: number;
    leaderSet: number;
    leaderSkip: number;
    leaderKeep: number;
  };
  fetchedAt: string;
}

export interface FeishuSyncApplyRequest {
  version: string;
  /** 两组键均为预览中的飞书部门标识。不能由客户端指定本地部门或负责人。 */
  departmentIds: string[];
  leaderDepartmentIds: string[];
}

export interface FeishuSyncApplyResult {
  created: number;
  updated: number;
  leadersWritten: number;
  /** 未写入负责人的部门名（未设置/无法映射） */
  leadersSkipped: string[];
  /** 未写入的部门名（层级冲突/同名歧义） */
  skipped: string[];
  appliedAt: string;
}

/* ===== 当前用户管理角色探测（后台管理页门禁，服务端计算） ===== */

export interface ViewerRoleResult {
  isAdmin: boolean;
  isSuperAdmin: boolean;
}

/* ===== 通知触发器（所有飞书通知归口开关） ===== */

export interface NotificationTriggerItem {
  triggerKey: string;
  name: string;
  description: string | null;
  enabled: boolean;
  updatedAt: string;
}

export interface UpdateNotificationTriggerRequest {
  enabled: boolean;
}

/** 单次写操作附带的通知发送结果（响应可选字段） */
export interface NotificationSendResult {
  status: 'sent' | 'skipped_disabled' | 'skipped_empty' | 'failed';
  receiverCount: number;
  failedReason?: string;
}

/** 发表评论响应：透出附带的通知发送结果 */
export interface AddCommentResponse {
  notification: NotificationSendResult;
}

/* ===== 审批流配置（含 IT 评估人维护） ===== */

export interface ApprovalNodeDetail {
  id: string;
  nodeOrder: number;
  name: string;
  approverType: ApproverType | 'evaluation';
  approverUserId: string | null;
  enabled: boolean;
  /** 节点类型：approval=审批节点，evaluation=评估节点（固定流程末端） */
  nodeKind: ApprovalNodeKind;
  /** 签批模式（仅评估节点有意义）：any=或签，all=会签 */
  signMode: EvaluationSignMode;
  /** 评估人集合（仅评估节点有值），空数组表示默认数字化运营部负责人 */
  evaluatorIds: string[];
}

export interface ApprovalFlowDetail {
  evaluation?: ApprovalNodeDetail | null;
  id: string;
  categoryId: string | null;
  /** 分类名（大类 / 小类路径），null 表示全部分类 */
  categoryName: string | null;
  priority: DemandPriority | null;
  enabled: boolean;
  nodes: ApprovalNodeDetail[];
}

export interface SaveApprovalFlowRequest {
  categoryId: string | null;
  priority: DemandPriority | null;
  enabled?: boolean;
}

export interface SaveApprovalNodeRequest {
  name: string;
  approverType: ApproverType | 'evaluation';
  approverUserId: string | null;
  enabled?: boolean;
  /** @deprecated 已废弃：节点顺序由拖拽重排接口（ReorderFlowNodesRequest）管理，新增节点自动排到末尾/评估节点前 */
  nodeOrder?: number;
  /** 节点类型：evaluation 时为评估节点（评估人用 evaluatorIds，approverUserId 忽略） */
  nodeKind?: ApprovalNodeKind;
  /** 评估节点签批模式，默认 any（或签） */
  signMode?: EvaluationSignMode;
  /** 评估节点评估人集合；空数组=默认数字化运营部负责人 */
  evaluatorIds?: string[];
}

/** 拖拽重排节点：该流程全部节点按新顺序的 id 数组（nodeOrder 按数组顺序重编 1..n） */
export interface ReorderFlowNodesRequest {
  nodeIds: string[];
}

/* ===== 执行任务扩展（并行执行人 / 协助人） ===== */

/** 新增执行人：与原执行人并行、互不干涉（独立任务记录） */
export interface AddExecutionAssigneeRequest {
  estimatedHours?: number | null;
  assigneeId: string;
  taskTitle: string;
  planStart: string | null;
  planEnd: string | null;
  estimatedWorkdays: number | null;
}

/** 新增协助人：仅可读详情与接收通知，不跟进进度 */
export interface AddExecutionCollaboratorRequest {
  collaboratorIds: string[];
  /** 安排说明（写入任务更新记录） */
  note: string | null;
}

/** 写操作响应附带通知发送结果 */
export interface ExecutionMutationResult extends ExecutionItem {
  notification?: NotificationSendResult;
}

/* ===== 评估 / 验收 ===== */

export interface EvaluateRequest {
  expectedEvaluatedAt?: string;
  expectedStatus?: 'evaluating' | 'on_hold';
  expectedTaskId?: string;
  conclusion: 'execute' | 'on_hold' | 'declined';
  /** 需求反馈（给提需人的说明） */
  evaluationFeedback: string;
  /** 评估时可修正优先级 */
  priority?: DemandPriority;
  /** 结论=进入执行时必填 */
  assigneeId?: string;
  /** 结论=进入执行时必填 */
  plannedLaunchDate?: string | null;
  executionMode?: 'internal' | 'external';
  /** 工时/资源评估（小时整数，结论=进入执行时必填） */
  estimatedWorkload?: number;
  collaboratorIds?: string[];
  /** 结论=暂定挂起时必填 */
  onHoldReason?: string;
  onHoldContactId?: string;
  /** 结论=不予执行时必填 */
  declinedReason?: string;
}

export interface AcceptRequest {
  accepted: boolean;
  comment?: string;
  /** 需求人验收打分 1-10（仅验收通过时可带；closed 后可补评） */
  rating?: number;
}

export interface RateRequest {
  /** 需求人打分 1-10 */
  rating: number;
}

/* ===== 关闭沉淀材料 ===== */

export interface ClosureMaterial {
  category: ClosureMaterialCategory;
  name: string;
  url: string;
  size: number;
}

export interface SaveClosureMaterialsRequest {
  materials: ClosureMaterial[];
}

/* ===== 执行任务 ===== */

export interface ExecutionLogItem {
  id: string;
  executionId: string;
  action: ExecutionLogAction;
  operatorId: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  fromProgress: number | null;
  toProgress: number | null;
  note: string | null;
  /** 进度说明中 @提及 的人员 */
  mentionedUserIds: string[];
  /** 本次更新抄送的人员（可打开详情只读） */
  ccUserIds: string[];
  createdAt: string;
}

export interface ExecutionItem {
  id: string;
  demandId: string;
  /** 执行轮次：1 起；验收驳回后重开的任务归入下一轮，同轮内新增执行人的并行任务同轮 */
  round: number;
  demandNo: string;
  demandTitle: string;
  taskTitle: string;
  assigneeId: string;
  planStart: string | null;
  planEnd: string | null;
  actualEnd: string | null;
  status: ExecutionStatus;
  /** 进度百分比 0-100 */
  progress: number;
  /** 预计工作日数 */
  estimatedWorkdays: number | null;
  /** 独立任务的指定工时。未指定则按整单剩余额度自动分配，仅在有权限的详情返回。 */
  estimatedHours?: number | null;
  /** 实际工时（小时，执行人完成任务时填写） */
  actualWorkdays: number | null;
  /** 协同人 userId 列表 */
  collaboratorIds: string[];
  progressNote: string | null;
  /** 逐次更新记录（进度/转交/任务调整），按时间倒序 */
  executionLogs: ExecutionLogItem[];
  createdAt: string;
  updatedAt: string;
}

/** 执行人更新进度：仅状态/进度/说明/@提及/抄送/实际工时；时间与协作人等配置由 IT 走 config 接口 */
export interface UpdateExecutionRequest {
  status?: ExecutionStatus;
  progressNote?: string;
  progress?: number;
  /** 实际工时（小时整数，任务置已完成时填写） */
  actualWorkdays?: number;
  /** 进度说明中 @提及 的人员（飞书通知） */
  mentionedUserIds?: string[];
  /** 本次更新抄送的人员（飞书通知，可打开详情只读） */
  ccUserIds?: string[];
  /** 需求产物（选填，任务置已完成时随进度提交，归入过程材料「需求产物」类） */
  deliverables?: Attachment[];
}

/** 完结后抄送：任务已完成或需求已完结/已归档时，执行人∨管理员把执行结果补抄送给指定人员 */
export interface CcExecutionRequest {
  /** 说明（选填，可 @提及人员一并通知） */
  note?: string;
  /** 说明中 @提及 的人员（飞书通知） */
  mentionedUserIds?: string[];
  /** 抄送人员（与 @提及合计至少一人） */
  ccUserIds: string[];
}

/** 需求级抄送：全程可用（含已归档），把需求信息抄送给指定人员并写状态日志 */
export interface DemandCcRequest {
  /** 说明（选填，可 @提及人员一并通知） */
  note?: string;
  /** 说明中 @提及 的人员（飞书通知） */
  mentionedUserIds?: string[];
  /** 抄送人员（与 @提及合计至少一人，发起人自身可选） */
  ccUserIds: string[];
}

/** 需求级抄送响应：透出通知发送结果 */
export interface DemandCcResponse {
  notification: NotificationSendResult;
}

export const MAX_BATCH_CC_DEMANDS = 50;
export const MAX_BATCH_CC_RECIPIENTS = 20;

export interface DemandBatchCcRequest {
  requestId: string;
  demandIds: string[];
  ccUserIds: string[];
  note?: string;
}

export interface DemandBatchCcResponse {
  mode: 'preview' | 'recorded' | 'existing';
  demandCount: number;
  notification?: NotificationSendResult;
}

/* ===== 抄送收件箱 ===== */

/** 抄送收件箱消息类型：需求级抄送 / 执行结果抄送 / 进度更新抄送 */
export const CC_INBOX_TYPES = [
  'demand_cc',
  'execution_cc',
  'execution_progress',
] as const;
export type CcInboxItemType = (typeof CC_INBOX_TYPES)[number];
export const isCcInboxItemType = (v: string): v is CcInboxItemType =>
  (CC_INBOX_TYPES as readonly string[]).includes(v);
export const CC_INBOX_TYPE_LABELS: Record<CcInboxItemType, string> = {
  demand_cc: '需求抄送',
  execution_cc: '执行结果抄送',
  execution_progress: '进度抄送',
};

/** 抄送收件箱条目：当前用户作为收件人（抄送或@提及）的消息 */
export interface CcInboxItem {
  /** 来源日志行 id */
  id: string;
  type: CcInboxItemType;
  /** 关联需求（点击跳转详情） */
  demandId: string;
  demandNo: string;
  demandTitle: string;
  /** 执行侧消息的任务标题；需求抄送为 null */
  taskTitle: string | null;
  /** 发起人 userId（系统日志可能为空） */
  operatorId: string | null;
  /** 发起人姓名（查询失败时为 null，前端回落显示 userId） */
  operatorName: string | null;
  /** 说明（需求抄送含「抄送给 XX」前缀） */
  note: string | null;
  createdAt: string;
}

export interface CcInboxQuery {
  page?: number;
  pageSize?: number;
}

export interface CcInboxResult extends PagedResult<CcInboxItem> {}

export interface TransferExecutionRequest {
  toUserId: string;
  comment?: string;
}

export interface GanttQuery {
  assigneeId?: string;
  status?: ExecutionStatus;
  /** 排期起点不早于 */
  from?: string;
  /** 排期起点不晚于 */
  to?: string;
  /** 仅显示与当前用户相关的需求（我提交/待我审批/由我执行），admin 也强制过滤 */
  related?: boolean;
  /** true 时仅显示当前用户提出的需求（用户区甘特图视角），admin 也强制过滤 */
  mine?: boolean;
  /** true 时包含已完结（closed/declined/cancelled）需求的任务，缺省时排除 */
  includeFinished?: boolean;
}

/* ===== 需求阶段时间线 ===== */

export const DEMAND_PHASES = [
  'new',
  'pending_assignment',
  'rejected',
  'queued',
  'evaluating',
  'on_hold',
  'scheduled',
  'in_progress',
  'pending_acceptance',
] as const;
export type DemandPhase = (typeof DEMAND_PHASES)[number];
export const isDemandPhase = (v: string): v is DemandPhase =>
  (DEMAND_PHASES as readonly string[]).includes(v);
export const DEMAND_PHASE_LABELS: Record<DemandPhase, string> = {
  new: '审批中',
  pending_assignment: '待指派审批',
  rejected: '驳回停留',
  queued: '排队中',
  evaluating: '评估中',
  on_hold: '暂定',
  scheduled: '待分派',
  in_progress: '执行中',
  pending_acceptance: '待验收',
};

export interface DemandPhaseSegment {
  phase: DemandPhase;
  /** ISO 时间戳，段起点 */
  start: string;
  /** ISO 时间戳；进行中的末段为 null（延伸至今） */
  end: string | null;
  /** 审批子段为审批节点名，其余为阶段名 */
  label: string;
}

export interface DemandTimelineItem {
  demandId: string;
  demandNo: string;
  title: string;
  department: string;
  currentStatus: DemandStatus;
  /** 已归档（includeFinished 打开后归档需求照常显示） */
  archived: boolean;
  segments: DemandPhaseSegment[];
  /** 验收完成时刻（已关闭需求） */
  closedAt: string | null;
  /** 终止/撤销时刻（已取消需求） */
  terminatedAt: string | null;
  /** 不予执行时刻（declined 需求，不产生持续段） */
  declinedAt: string | null;
}

export interface DemandTimelineQuery {
  /** 需求创建时间不早于 */
  from?: string;
  /** 需求创建时间不晚于 */
  to?: string;
  statusGroup?: DemandStatusGroup;
  /** true 时包含已完结（closed/declined/cancelled）与已归档需求，缺省时排除；显式选状态组时以状态组为准 */
  includeFinished?: boolean;
  /** true 时管理员也收窄到与本人相关的需求，缺省时管理员看全量 */
  related?: boolean;
  /** true 时仅显示当前用户提出的需求（用户区甘特图视角），admin 也强制过滤 */
  mine?: boolean;
}

/* ===== 状态日志 / 评论 ===== */

/** 状态日志 action 取值全集（demand_status_logs.action 实际写入值；intervene_* 前缀走兜底文案） */
export const STATUS_LOG_ACTIONS = [
  'create',
  'edit',
  'resubmit',
  'cancel',
  'approve',
  'reject',
  'transfer',
  'evaluation_transfer',
  'execution_transfer',
  'evaluate',
  'plan_update',
  'assign',
  'execute_done',
  'accept',
  'accept_rejected',
  'terminate',
  'archive',
  'unarchive',
  'restore',
  'assign_first_approver',
  'queue_enter',
  'queue_release',
  'queue_priority_release',
  'demand_cc',
] as const;
export type StatusLogAction = (typeof STATUS_LOG_ACTIONS)[number];

/** 状态日志 action → 中文文案（新增 action 必须同步补标签，漏配编译期报错） */
export const STATUS_LOG_ACTION_LABELS: Record<string, string> = {
  create: '提交需求',
  edit: '编辑需求',
  resubmit: '重新提交',
  cancel: '撤销需求',
  approve: '审批通过',
  reject: '驳回需求',
  transfer: '转交审批',
  evaluation_transfer: '转交评估',
  execution_transfer: '转交执行人',
  evaluate: '完成评估',
  plan_update: '调整执行计划',
  assign: '分派执行任务',
  execute_done: '执行完成',
  accept: '验收通过',
  accept_rejected: '验收退回',
  terminate: '终止需求',
  archive: '归档需求',
  unarchive: '恢复需求',
  restore: '回收站恢复',
  assign_first_approver: '指派审批人',
  queue_enter: '进入排队',
  queue_release: '排队放行',
  queue_priority_release: '插队放行',
  demand_cc: '发起抄送',
} satisfies Record<StatusLogAction, string>;

export interface StatusLogItem {
  id: string;
  action: string;
  fromStatus: DemandStatus | null;
  toStatus: DemandStatus | null;
  operatorId: string | null;
  note: string | null;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  authorId: string;
  content: string;
  createdAt: string;
}

export interface CreateCommentRequest {
  content: string;
}

/* ===== 分类 / 部门负责人 ===== */

export interface DemandCategory {
  id: string;
  name: string;
  sortOrder: number;
  enabled: boolean;
  /** 上级分类 id；null = 大类（顶级） */
  parentId: string | null;
}

export interface SaveCategoryRequest {
  name: string;
  sortOrder: number;
  enabled: boolean;
  /** 上级大类 id；null/省略 = 作为大类 */
  parentId?: string | null;
}

export interface DeptLeaderConfig {
  id: string;
  department: string;
  leaderId: string;
  enabled: boolean;
}

export interface SaveDeptLeaderRequest {
  department: string;
  leaderId: string;
  enabled: boolean;
}

export interface ResolveApproverResult {
  /** 解析到的部门负责人 userId，未配置返回 null */
  leaderId: string | null;
}

/* ===== 执行人划分（按需求分类预设默认执行人） ===== */

export interface ExecutionAssigneeRule {
  id: string;
  /** 适用分类 id；null = 全部分类通配 */
  categoryId: string | null;
  /** 分类路径名「大类 / 小类」；通配规则为 null */
  categoryName: string | null;
  assigneeId: string;
  enabled: boolean;
}

export interface SaveExecutionAssigneeRequest {
  /** null = 全部分类通配（同分类仅一条，重复 409） */
  categoryId: string | null;
  assigneeId: string;
  enabled: boolean;
}

export interface UpdateExecutionAssigneeRequest {
  assigneeId?: string;
  enabled?: boolean;
}

export interface ResolveAssigneeResult {
  /** 匹配到的默认执行人 userId；无可用规则返回 null */
  assigneeId: string | null;
}

/* ===== 概览工作台（用户区，个人视角） ===== */

export interface DashboardStats {
  /** 我的需求：被驳回 */
  rejectedCount: number;
  /** 我的需求：评估不通过（不予执行） */
  declinedCount: number;
  /** 我的需求：暂时挂起（暂定） */
  onHoldCount: number;
  /** 我的需求：进行中（评估/待分派/执行/待验收/暂定） */
  inProgressCount: number;
  /** 我的需求：已关闭 */
  closedCount: number;
  /** 待我审批（部门负责人） */
  pendingMyApprovalCount: number;
  /** 待我验收（提需人） */
  pendingMyAcceptanceCount: number;
}

export interface DashboardTodo {
  kind: 'approval' | 'evaluation' | 'execution' | 'acceptance';
  refId: string;
  demandId: string;
  demandNo: string;
  demandTitle: string;
  note: string;
  createdAt: string;
}

export interface DashboardInProgressItem {
  demandId: string;
  demandNo: string;
  title: string;
  status: DemandStatus;
  priority: DemandPriority;
  updatedAt: string;
}

export interface DashboardData {
  stats: DashboardStats;
  todos: DashboardTodo[];
  /** 进行中需求（评估/待分派/执行/待验收/暂定），按最近更新倒序 */
  inProgressDemands: DashboardInProgressItem[];
  recentDemands: DemandSummary[];
  /** 当前用户展示名（服务端回填，无 appId 或查询失败为 null） */
  viewerName: string | null;
}

/* ===== 例会焦点（后台管理概览，admin + super_admin） ===== */

export interface CommitteeFocusItem {
  demandId: string;
  demandNo: string;
  title: string;
  department: string;
  status: DemandStatus;
  submitterId: string;
  createdAt: string;
  /** 暂定原因（on_hold 时有值） */
  onHoldReason: string | null;
  /** 暂定对接人（on_hold 时有值） */
  onHoldContactId: string | null;
}

export interface CommitteeFocusResult {
  evaluating: CommitteeFocusItem[];
  onHold: CommitteeFocusItem[];
}

export interface BatchDeleteRequest {
  ids: string[];
}

/* ===== 待指派审批 / 待分派执行（admin+super_admin） ===== */

/** 为 pending_assignment 需求指定一级审批人 */
export interface AssignFirstApproverRequest {
  headId?: string;
  approverId: string;
}

/** 为 scheduled（待分派）需求补建执行任务，需求随之进入执行中 */
export interface AssignExecutionRequest {
  taskTitle: string;
  assigneeId: string;
  /** ISO 日期 yyyy-MM-dd，可空 */
  planStart?: string | null;
  planEnd?: string | null;
  estimatedWorkdays?: number | null;
}

export interface BatchDeleteResponse {
  deletedCount: number;
  skippedCount: number;
}

/* ===== 角色管理（role-manager，仅 super_admin） ===== */

/** 角色成员中的用户（I18nText 已在服务端折算为 zh_cn 字符串） */
export interface RoleMemberUser {
  userID: string;
  name: string;
  avatar?: string;
}

/** 受管理角色（仅 super_admin / admin 两个，用于任命界面） */
export interface ManagedRole {
  bizID: string;
  name: string;
  description: string;
  users: RoleMemberUser[];
}

/** 添加/移除角色用户成员的请求体 */
export interface RoleMembersMutation {
  members: { userList: { userID: string }[] };
}

/* ===== 数据分析（analytics，admin + super_admin） ===== */

export const ANALYTICS_SCOPES = ['mine', 'all'] as const;
export type AnalyticsScope = (typeof ANALYTICS_SCOPES)[number];
export const ANALYTICS_SCOPE_LABELS: Record<AnalyticsScope, string> = {
  mine: '只看自己',
  all: '部门全量',
};

export interface AnalyticsDashboardQuery {
  /** 统计窗口起 yyyy-MM-dd（默认本月） */
  from?: string;
  /** 统计窗口止 yyyy-MM-dd */
  to?: string;
  /** 数据范围：mine=只看自己（当前用户作为执行人）、all=部门全量；缺省 all */
  scope?: AnalyticsScope;
}

export interface AnalyticsKpi {
  totalDemands: number;
  monthCreated: number;
  closedDemands: number;
  totalExecutions: number;
  /** 已评需求平均分（1-10，保留一位小数；无人评过为 null） */
  averageRating: number | null;
  /** 已评分数（评分覆盖率分母用） */
  ratedCount: number;
  /** 需求预期按任务、工作日分摊到本期，供对照 */
  estimatedWorkloadTotal: number;
  /** 实报按执行区间分摊，包含已完成及归档 */
  actualWorkloadTotal: number;
  reservedWorkload: number;
  unreportedCount: number;
  headcount: number | null;
  workdays: number;
  capacity: number | null;
  /** 剩余 = 总量 − 实报 − 仍占用的计划工时，可为负 */
  spareWorkload: number | null;
}

export interface AnalyticsDemandHours {
  id: string;
  no: string;
  title: string;
  status: DemandStatus;
  plannedLaunchDate: string | null;
  estimatedWorkload: number | null;
  reserved: number;
  actual: number;
  unreported: number;
}

export interface AnalyticsAssigneeStat {
  assigneeId: string;
  assigneeName: string;
  avatar?: string;
  total: number;
  pending: number;
  inProgress: number;
  done: number;
  /** 完成率 0-100，保留一位小数 */
  doneRate: number;
  /** 所选期间分摊给本人的预期与剩余占用 */
  estimatedWorkload: number;
  reservedWorkload: number;
  /** 已完成任务的平均填报工时（小时），无完成任务为 null */
  avgWorkHours: number | null;
  /** 任务填报实际工时合计（小时） */
  actualWorkload: number;
}

export interface AnalyticsDepartmentStat {
  department: string;
  total: number;
  /** 流转中（new/evaluating/on_hold/scheduled/in_progress/pending_acceptance） */
  active: number;
  rejected: number;
  cancelled: number;
  closed: number;
}

export interface AnalyticsStatusCount {
  status: DemandStatus;
  count: number;
}

export interface AnalyticsPriorityCount {
  priority: DemandPriority;
  count: number;
}

export interface AnalyticsMonthlyPoint {
  /** YYYY-MM */
  month: string;
  created: number;
  closed: number;
}

export interface AnalyticsCategoryCount {
  name: string;
  count: number;
}

export interface AnalyticsRatingCount {
  /** 分数档 1-10 */
  score: number;
  count: number;
}

export interface AnalyticsDashboardResult {
  kpi: AnalyticsKpi;
  demandHours: AnalyticsDemandHours[];
  /** 评分分布（1-10 各档计数，含 0 计档） */
  ratingDistribution: AnalyticsRatingCount[];
  assigneeStats: AnalyticsAssigneeStat[];
  departmentStats: AnalyticsDepartmentStat[];
  statusStats: AnalyticsStatusCount[];
  priorityStats: AnalyticsPriorityCount[];
  monthlyTrend: AnalyticsMonthlyPoint[];
  categoryStats: AnalyticsCategoryCount[];
}

/* ===== API 路径契约（前后端必须一致） ===== */

export const API_PATHS = {
  demands: '/api/demands',
  demandDetail: (id: string) => `/api/demands/${id}`,
  demandResubmit: (id: string) => `/api/demands/${id}/resubmit`,
  demandCancel: (id: string) => `/api/demands/${id}/cancel`,
  demandEvaluate: (id: string) => `/api/demands/${id}/evaluate`,
  demandPlan: (id: string) => `/api/demands/${id}/plan`,
  demandAccept: (id: string) => `/api/demands/${id}/accept`,
  demandRate: (id: string) => `/api/demands/${id}/rate`,
  demandClosureMaterials: (id: string) => `/api/demands/${id}/materials`,
  demandStats: '/api/demands/dashboard',
  demandTimeline: '/api/demands/timeline',
  demandCommitteeFocus: '/api/demands/committee-focus',
  demandPoolCounts: '/api/demands/pool-counts',
  demandComments: (id: string) => `/api/demands/${id}/comments`,
  demandCc: (id: string) => `/api/demands/${id}/cc`,
  demandBatchCc: '/api/demands/batch-cc',
  demandEdit: (id: string) => `/api/demands/${id}`,
  demandDelete: (id: string) => `/api/demands/${id}`,
  demandBatchDelete: '/api/demands/batch-delete',
  demandAssignFirstApprover: (id: string) => `/api/demands/${id}/assign-first-approver`,
  demandAssignExecution: (id: string) => `/api/demands/${id}/assign-execution`,
  demandArchive: (id: string) => `/api/demands/${id}/archive`,
  demandUnarchive: (id: string) => `/api/demands/${id}/unarchive`,
  myApprovals: '/api/approvals/my',
  approvalAct: (taskId: string) => `/api/approvals/tasks/${taskId}/act`,
  approvalTransfer: (taskId: string) => `/api/approvals/tasks/${taskId}/transfer`,
  resolveFirstNode: '/api/approvals/resolve-first',
  intervene: (demandId: string) => `/api/approvals/intervene/${demandId}`,
  executionDetail: (id: string) => `/api/executions/${id}`,
  executionTransfer: (id: string) => `/api/executions/${id}/assignee`,
  executionGantt: '/api/executions/gantt',
  executionAssignees: (id: string) => `/api/executions/${id}/assignees`,
  executionCollaborators: (id: string) => `/api/executions/${id}/collaborators`,
  executionCollaboratorExit: (id: string) => `/api/executions/${id}/collaborators/exit`,
  executionCc: (id: string) => `/api/executions/${id}/cc`,
  approvalFlows: '/api/approvals/flows',
  approvalFlowDetail: (id: string) => `/api/approvals/flows/${id}`,
  approvalFlowNodes: (flowId: string) => `/api/approvals/flows/${flowId}/nodes`,
  approvalFlowNodesReorder: (flowId: string) =>
    `/api/approvals/flows/${flowId}/nodes/reorder`,
  approvalFlowNodeDetail: (nodeId: string) => `/api/approvals/flows/nodes/${nodeId}`,
  notificationTriggers: '/api/notification-triggers',
  notificationTriggerDetail: (key: string) => `/api/notification-triggers/${key}`,
  adminViewerRole: '/api/admin-config/viewer-role',
  categories: '/api/admin-config/categories',
  categoryDetail: (id: string) => `/api/admin-config/categories/${id}`,
  departments: '/api/admin-config/departments',
  departmentDetail: (id: string) => `/api/admin-config/departments/${id}`,
  departmentFeishuPreview: '/api/admin-config/departments/feishu-preview',
  departmentFeishuApply: '/api/admin-config/departments/feishu-apply',
  executionAssigneeRules: '/api/admin-config/execution-assignee-rules',
  executionAssigneeRuleDetail: (id: string) => `/api/admin-config/execution-assignee-rules/${id}`,
  resolveExecutionAssignee: (categoryId: string) =>
    `/api/admin-config/execution-assignee-rules/resolve?categoryId=${encodeURIComponent(categoryId)}`,
  deptLeaders: '/api/admin-config/dept-leaders',
  deptLeaderDetail: (id: string) => `/api/admin-config/dept-leaders/${id}`,
  resolveApprover: '/api/admin-config/dept-leaders/resolve',
  roleManagerRoles: '/api/role-manager/roles',
  roleManagerMembers: (bizID: string) => `/api/role-manager/roles/${bizID}/members`,
  analyticsDashboard: '/api/analytics/dashboard',
} as const;
