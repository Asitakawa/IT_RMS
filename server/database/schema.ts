/* eslint-disable */
/** auto generated, do not edit */
import { sql } from 'drizzle-orm';
import { boolean, date, foreignKey, index, integer, jsonb, pgTable, text, uniqueIndex, uuid, varchar, customType } from "drizzle-orm/pg-core"

export const customTimestamptz = customType<{
  data: Date;
  driverData: string;
  config: { precision?: number };
}>({
  dataType(config) {
    const precision = typeof config?.precision !== 'undefined'
      ? ` (${config.precision})`
      : '';
    return `timestamptz${precision}`;
  },
  toDriver(value: Date | string | number) {
    if (value == null) return value as any;
    if (typeof value === 'number') return new Date(value).toISOString();
    if (typeof value === 'string') return value;
    if (value instanceof Date) return value.toISOString();
    throw new Error('Invalid timestamp value');
  },
  fromDriver(value: string | Date): Date {
    if (value instanceof Date) return value;
    return new Date(value);
  },
});

export const userProfile = customType<{
  data: string;
  driverData: string;
}>({
  dataType() {
    return 'user_profile';
  },
  toDriver(value: string) {
    return sql`ROW(${value})::user_profile`;
  },
  fromDriver(value: string) {
    const [userId] = value.slice(1, -1).split(',');
    return userId.trim();
  },
});

export type FileAttachment = {
  bucket_id: string;
  file_path: string;
};

export const fileAttachment = customType<{
  data: FileAttachment;
  driverData: string;
}>({
  dataType() {
    return 'file_attachment';
  },
  toDriver(value: FileAttachment) {
    return sql`ROW(${value.bucket_id},${value.file_path})::file_attachment`;
  },
  fromDriver(value: string): FileAttachment {
    const [bucketId, filePath] = value.slice(1, -1).split(',');
    return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
  },
});

export function escapeLiteral(str: string): string {
  return "'" + str.replace(/'/g, "''") + "'";
}

export const userProfileArray = customType<{
  data: string[];
  driverData: string;
}>({
  dataType() {
    return 'user_profile[]';
  },
  toDriver(value: string[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::user_profile[]`;
    }
    const elements = value.map(id => `ROW(${escapeLiteral(id)})::user_profile`).join(',');
    return sql.raw(`ARRAY[${elements}]::user_profile[]`);
  },
  fromDriver(value: string): string[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => m.slice(1, -1).split(',')[0].trim());
  },
});

export const fileAttachmentArray = customType<{
  data: FileAttachment[];
  driverData: string;
}>({
  dataType() {
    return 'file_attachment[]';
  },
  toDriver(value: FileAttachment[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::file_attachment[]`;
    }
    const elements = value.map(f =>
      `ROW(${escapeLiteral(f.bucket_id)},${escapeLiteral(f.file_path)})::file_attachment`
    ).join(',');
    return sql.raw(`ARRAY[${elements}]::file_attachment[]`);
  },
  fromDriver(value: string): FileAttachment[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => {
      const [bucketId, filePath] = m.slice(1, -1).split(',');
      return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
    });
  },
});

export const assetRequests = pgTable("asset_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestKey: uuid("request_key").notNull(),
  applicant: userProfile("applicant").notNull(),
  handler: userProfile("handler"),
  status: varchar("status", { length: 24 }).notNull(),
  version: integer("version").notNull().default(1),
  form: jsonb("form").notNull(),
  workflow: jsonb("workflow").notNull(),
  participants: jsonb("participants").notNull(),
  copied: jsonb("copied").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  // Complex index: CREATE UNIQUE INDEX asset_request_once ON asset_requests USING btree (((applicant).user_id), request_key),
  // Complex index: CREATE INDEX asset_pending ON asset_requests USING btree (((handler).user_id), status),
  index("asset_recent").on(table.updatedAt),
]);

export const assetRoutes = pgTable("asset_routes", {
  id: uuid("id").primaryKey().defaultRandom(),
  routeKey: varchar("route_key", { length: 24 }).notNull().unique(),
  version: integer("version").notNull().default(1),
  settings: jsonb("settings").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("asset_routes_route_key_key").on(table.routeKey),
]);

export const dailyDigestConfig = pgTable("daily_digest_config", {
  id: uuid("id").primaryKey().defaultRandom(),
  singleton: boolean("singleton").notNull().unique().default(true),
  enabled: boolean("enabled").notNull().default(true),
  sendHour: integer("send_hour").notNull().default(9),
  sendMinute: integer("send_minute").notNull().default(0),
  baseUrl: varchar("base_url", { length: 200 }),
  lastSentDate: varchar("last_sent_date", { length: 10 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("daily_digest_config_singleton_unique").on(table.singleton),
]);

export const queueConfig = pgTable("queue_config", {
  id: uuid("id").primaryKey().defaultRandom(),
  singleton: boolean("singleton").notNull().unique().default(true),
  threshold: integer("threshold").notNull().default(5),
  enabled: boolean("enabled").notNull().default(false),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("queue_config_singleton_unique").on(table.singleton),
]);

export const demandRecycleBin = pgTable("demand_recycle_bin", {
  id: uuid("id").primaryKey().defaultRandom(),
  demandNo: varchar("demand_no", { length: 50 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description").notNull().default(''),
  categoryId: uuid("category_id"),
  priority: varchar("priority", { length: 20 }).notNull().default('medium'),
  expectedDate: date("expected_date"),
  /**
   * @type { name: string, url: string, size: number }[]
   */
  attachments: jsonb("attachments"),
  department: varchar("department", { length: 100 }).notNull().default(''),
  submitter: userProfile("submitter").notNull(),
  status: varchar("status", { length: 30 }).notNull().default('pending_approval'),
  evaluationConclusion: text("evaluation_conclusion"),
  estimatedWorkload: integer("estimated_workload"),
  evaluatedBy: userProfile("evaluated_by"),
  evaluatedAt: customTimestamptz("evaluated_at", { precision: 3 }),
  evaluationFeedback: text("evaluation_feedback"),
  plannedLaunchDate: date("planned_launch_date"),
  executionMode: varchar("execution_mode", { length: 20 }),
  collaborators: userProfileArray("collaborators"),
  onHoldReason: text("on_hold_reason"),
  onHoldContact: userProfile("on_hold_contact"),
  declinedReason: text("declined_reason"),
  closureMaterials: jsonb("closure_materials"),
  archived: boolean("archived").notNull().default(false),
  rating: integer("rating"),
  ratedAt: customTimestamptz("rated_at", { precision: 6 }),
  departmentId: uuid("department_id"),
  deletedBy: userProfile("deleted_by").notNull(),
  deletedAt: customTimestamptz("deleted_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  /**
   * @type { action: string, fromStatus: string, toStatus: string, operator: string, note: string, createdAt: string }[]
   */
  statusLogsSnapshot: jsonb("status_logs_snapshot"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_demand_recycle_bin_deleted_at").on(table.deletedAt),
  index("idx_demand_recycle_bin_status").on(table.status),
  // Complex index: CREATE INDEX idx_demand_recycle_bin_deleted_by ON demand_recycle_bin USING btree (((deleted_by).user_id)),
]);

export const executionAssigneeRules = pgTable("execution_assignee_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  categoryId: uuid("category_id"),
  assignee: userProfile("assignee").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  // Complex index: CREATE UNIQUE INDEX idx_execution_assignee_rules_category ON execution_assignee_rules USING btree (COALESCE(category_id, '00000000-0000-0000-0000-000000000000'::uuid)),
  // Complex index: CREATE INDEX idx_execution_assignee_rules_assignee ON execution_assignee_rules USING btree (((assignee).user_id)),
  foreignKey({
    columns: [table.categoryId],
    foreignColumns: [demandCategories.id],
    name: "execution_assignee_rules_category_id_fkey",
  }),
]);

export const notificationTriggers = pgTable("notification_triggers", {
  triggerKey: varchar("trigger_key", { length: 50 }).primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  enabled: boolean("enabled").notNull().default(true),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
});

export const departments = pgTable("departments", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  parentId: uuid("parent_id"),
  sortOrder: integer("sort_order").notNull().default(0),
  enabled: boolean("enabled").notNull().default(true),
  openDepartmentId: varchar("open_department_id", { length: 100 }).unique(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  // Complex index: CREATE UNIQUE INDEX idx_departments_parent_name ON departments USING btree (COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), name),
  index("idx_departments_parent").on(table.parentId),
  uniqueIndex("idx_departments_open_department_id").on(table.openDepartmentId),
]);

export const demandDeleteLogs = pgTable("demand_delete_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  demandNo: varchar("demand_no", { length: 50 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  department: varchar("department", { length: 100 }),
  submitter: userProfile("submitter").notNull(),
  status: varchar("status", { length: 30 }).notNull(),
  operator: userProfile("operator").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
});

export const demandExecutionLogs = pgTable("demand_execution_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  executionId: uuid("execution_id").notNull(),
  demandId: uuid("demand_id").notNull(),
  action: varchar("action", { length: 20 }).notNull(),
  operator: userProfile("operator"),
  fromStatus: varchar("from_status", { length: 20 }),
  toStatus: varchar("to_status", { length: 20 }),
  fromProgress: integer("from_progress"),
  toProgress: integer("to_progress"),
  note: text("note"),
  mentionedUsers: userProfileArray("mentioned_users").notNull().default(sql`'{}'::user_profile[]`),
  ccUsers: userProfileArray("cc_users").notNull().default(sql`'{}'::user_profile[]`),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_execution_logs_execution").on(table.executionId),
  index("idx_execution_logs_demand").on(table.demandId),
  foreignKey({
    columns: [table.executionId],
    foreignColumns: [demandExecutions.id],
    name: "demand_execution_logs_execution_id_fkey",
  }).onDelete("cascade"),
  foreignKey({
    columns: [table.demandId],
    foreignColumns: [demands.id],
    name: "demand_execution_logs_demand_id_fkey",
  }).onDelete("cascade"),
]);

export const approvalFlows = pgTable("approval_flows", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  categoryId: uuid("category_id"),
  priority: varchar("priority", { length: 20 }),
  enabled: boolean("enabled").notNull().default(true),
  completionCcUsers: userProfileArray("completion_cc_users").notNull().default(sql`'{}'::user_profile[]`),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  // Complex index: CREATE UNIQUE INDEX idx_approval_flows_scope ON approval_flows USING btree (COALESCE(category_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(priority, ''::character varying)),
  foreignKey({
    columns: [table.categoryId],
    foreignColumns: [demandCategories.id],
    name: "approval_flows_category_id_fkey",
  }),
]);

export const demandComments = pgTable("demand_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  demandId: uuid("demand_id").notNull(),
  author: userProfile("author").notNull(),
  content: text("content").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_comments_demand").on(table.demandId),
  foreignKey({
    columns: [table.demandId],
    foreignColumns: [demands.id],
    name: "demand_comments_demand_id_fkey",
  }).onDelete("cascade"),
]);

export const deptLeaders = pgTable("dept_leaders", {
  id: uuid("id").primaryKey().defaultRandom(),
  department: varchar("department", { length: 100 }).notNull(),
  leaderUser: userProfile("leader_user").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  departmentId: uuid("department_id").notNull().unique(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_dept_leaders_department_id").on(table.departmentId),
]);

export const demandStatusLogs = pgTable("demand_status_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  demandId: uuid("demand_id").notNull(),
  action: varchar("action", { length: 50 }).notNull(),
  fromStatus: varchar("from_status", { length: 30 }),
  toStatus: varchar("to_status", { length: 30 }),
  operator: userProfile("operator"),
  note: text("note"),
  ccUsers: userProfileArray("cc_users").notNull().default(sql`'{}'::user_profile[]`),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_status_logs_demand").on(table.demandId),
  foreignKey({
    columns: [table.demandId],
    foreignColumns: [demands.id],
    name: "demand_status_logs_demand_id_fkey",
  }).onDelete("cascade"),
]);

export const demandExecutions = pgTable("demand_executions", {
  id: uuid("id").primaryKey().defaultRandom(),
  demandId: uuid("demand_id").notNull(),
  taskTitle: varchar("task_title", { length: 200 }).notNull(),
  assignee: userProfile("assignee").notNull(),
  planStart: date("plan_start"),
  planEnd: date("plan_end"),
  actualEnd: date("actual_end"),
  status: varchar("status", { length: 20 }).notNull().default('pending'),
  progressNote: text("progress_note"),
  progress: integer("progress").notNull().default(0),
  estimatedWorkdays: integer("estimated_workdays"),
  collaborators: userProfileArray("collaborators"),
  actualWorkdays: integer("actual_workdays"),
  estimatedHours: integer("estimated_hours"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_executions_demand").on(table.demandId),
  // Complex index: CREATE INDEX idx_executions_assignee ON demand_executions USING btree (((assignee).user_id)),
  index("idx_executions_plan_start").on(table.planStart),
  foreignKey({
    columns: [table.demandId],
    foreignColumns: [demands.id],
    name: "demand_executions_demand_id_fkey",
  }).onDelete("cascade"),
]);

export const approvalTasks = pgTable("approval_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  demandId: uuid("demand_id").notNull(),
  nodeOrder: integer("node_order").notNull(),
  nodeName: varchar("node_name", { length: 100 }).notNull(),
  approverType: varchar("approver_type", { length: 20 }).notNull(),
  approverUser: userProfile("approver_user").notNull(),
  status: varchar("status", { length: 20 }).notNull().default('pending'),
  comment: text("comment"),
  actedAt: customTimestamptz("acted_at", { precision: 3 }),
  signMode: varchar("sign_mode", { length: 10 }).notNull().default('any'),
  evaluationConclusion: varchar("evaluation_conclusion", { length: 20 }),
  /**
   * @type { conclusionNote: string, estimatedWorkload: number, assigneeId: string, executionMode: string, plannedLaunchDate: string, onHoldContactId: string, declinedReason: string }
   */
  evaluationPayload: jsonb("evaluation_payload"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_approval_tasks_demand").on(table.demandId),
  // Complex index: CREATE INDEX idx_approval_tasks_pending_approver ON approval_tasks USING btree (((approver_user).user_id)) WHERE ((status)::text = 'pending'::text),
  // Complex index: CREATE INDEX idx_approval_tasks_acted_approver ON approval_tasks USING btree (((approver_user).user_id)),
  foreignKey({
    columns: [table.demandId],
    foreignColumns: [demands.id],
    name: "approval_tasks_demand_id_fkey",
  }).onDelete("cascade"),
]);

export const approvalNodes = pgTable("approval_nodes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nodeOrder: integer("node_order").notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  approverType: varchar("approver_type", { length: 20 }).notNull().default('specified'),
  approverUser: userProfile("approver_user"),
  enabled: boolean("enabled").notNull().default(true),
  flowId: uuid("flow_id").notNull(),
  nodeKind: varchar("node_kind", { length: 20 }).notNull().default('approval'),
  signMode: varchar("sign_mode", { length: 10 }).notNull().default('any'),
  evaluatorUsers: userProfileArray("evaluator_users"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_approval_nodes_order").on(table.nodeOrder),
  index("idx_approval_nodes_flow").on(table.flowId),
  foreignKey({
    columns: [table.flowId],
    foreignColumns: [approvalFlows.id],
    name: "approval_nodes_flow_id_fkey",
  }).onDelete("cascade"),
]);

export const demands = pgTable("demands", {
  id: uuid("id").primaryKey().defaultRandom(),
  demandNo: varchar("demand_no", { length: 50 }).notNull().unique(),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description").notNull().default(''),
  categoryId: uuid("category_id"),
  priority: varchar("priority", { length: 20 }).notNull().default('medium'),
  expectedDate: date("expected_date"),
  /**
   * @type { name: string, url: string, size: number }[]
   */
  attachments: jsonb("attachments"),
  department: varchar("department", { length: 100 }).notNull().default(''),
  submitter: userProfile("submitter").notNull(),
  status: varchar("status", { length: 30 }).notNull().default('pending_approval'),
  evaluationConclusion: text("evaluation_conclusion"),
  estimatedWorkload: integer("estimated_workload"),
  evaluatedBy: userProfile("evaluated_by"),
  evaluatedAt: customTimestamptz("evaluated_at", { precision: 3 }),
  evaluationFeedback: text("evaluation_feedback"),
  plannedLaunchDate: date("planned_launch_date"),
  executionMode: varchar("execution_mode", { length: 20 }),
  collaborators: userProfileArray("collaborators"),
  onHoldReason: text("on_hold_reason"),
  onHoldContact: userProfile("on_hold_contact"),
  declinedReason: text("declined_reason"),
  closureMaterials: jsonb("closure_materials"),
  archived: boolean("archived").notNull().default(false),
  rating: integer("rating"),
  ratedAt: customTimestamptz("rated_at", { precision: 6 }),
  departmentId: uuid("department_id"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_demands_demand_no").on(table.demandNo),
  index("idx_demands_status").on(table.status),
  // Complex index: CREATE INDEX idx_demands_submitter ON demands USING btree (((submitter).user_id)),
  index("idx_demands_created_at").on(table.createdAt),
  index("idx_demands_department").on(table.department),
  index("idx_demands_department_id").on(table.departmentId),
  foreignKey({
    columns: [table.categoryId],
    foreignColumns: [demandCategories.id],
    name: "demands_category_id_fkey",
  }).onDelete("set null"),
]);

export const demandCategories = pgTable("demand_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  enabled: boolean("enabled").notNull().default(true),
  parentId: uuid("parent_id"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_demand_categories_parent").on(table.parentId),
  foreignKey({
    columns: [table.parentId],
    foreignColumns: [table.id],
    name: "demand_categories_parent_id_fkey",
  }),
]);

// table aliases
export const approvalFlowsTable = approvalFlows;
export const approvalNodesTable = approvalNodes;
export const approvalTasksTable = approvalTasks;
export const assetRequestsTable = assetRequests;
export const assetRoutesTable = assetRoutes;
export const dailyDigestConfigTable = dailyDigestConfig;
export const demandCategoriesTable = demandCategories;
export const demandCommentsTable = demandComments;
export const demandDeleteLogsTable = demandDeleteLogs;
export const demandExecutionLogsTable = demandExecutionLogs;
export const demandExecutionsTable = demandExecutions;
export const demandRecycleBinTable = demandRecycleBin;
export const demandStatusLogsTable = demandStatusLogs;
export const demandsTable = demands;
export const departmentsTable = departments;
export const deptLeadersTable = deptLeaders;
export const executionAssigneeRulesTable = executionAssigneeRules;
export const notificationTriggersTable = notificationTriggers;
export const queueConfigTable = queueConfig;
