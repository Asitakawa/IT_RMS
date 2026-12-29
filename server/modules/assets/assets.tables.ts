import { sql } from 'drizzle-orm';
import { integer, jsonb, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';
import { customTimestamptz, userProfile } from '@server/database/schema';
import type {
  AssetType,
  AssetForm,
  AssetWorkflow,
  AssetSettings,
  AssetStatus,
  RouteKey,
} from '@shared/assets';

// Dedicated mappings leave the generated shared platform schema untouched.
const audit = () => ({
  createdAt: customTimestamptz('_created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: customTimestamptz('_updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedBy: userProfile('_updated_by'),
});
export const routes = pgTable('asset_routes', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: varchar('route_key').$type<RouteKey>().notNull().unique(),
  settings: jsonb('settings').$type<AssetSettings & { types?: AssetType[] }>().notNull(),
  version: integer('version').notNull().default(1),
  ...audit(),
});
export const requests = pgTable('asset_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestKey: uuid('request_key').notNull(),
  applicant: userProfile('applicant').notNull(),
  handler: userProfile('handler'),
  status: varchar('status').$type<AssetStatus>().notNull(),
  version: integer('version').notNull().default(1),
  form: jsonb('form').$type<AssetForm>().notNull(),
  workflow: jsonb('workflow').$type<AssetWorkflow>().notNull(),
  participants: jsonb('participants').$type<string[]>().notNull(),
  copied: jsonb('copied').$type<string[]>().notNull(),
  ...audit(),
});
