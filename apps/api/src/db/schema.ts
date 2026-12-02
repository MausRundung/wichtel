import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  date,
  datetime,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';
import type { GroupSettings } from '@wichteln/shared';

const id = (name: string) => char(name, { length: 26 });
const ts = (name: string) => datetime(name, { fsp: 3 });
const createdAt = () => ts('created_at').notNull().default(sql`CURRENT_TIMESTAMP(3)`);

export const users = mysqlTable(
  'users',
  {
    id: id('id').primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    emailVerifiedAt: ts('email_verified_at'),
    displayName: varchar('display_name', { length: 80 }).notNull(),
    createdAt: createdAt(),
    updatedAt: ts('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => [uniqueIndex('uq_users_email').on(t.email)],
);

export const sessions = mysqlTable(
  'sessions',
  {
    id: id('id').primaryKey(),
    userId: id('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    userAgent: varchar('user_agent', { length: 255 }),
    createdAt: createdAt(),
    lastSeenAt: ts('last_seen_at').notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
  },
  (t) => [
    uniqueIndex('uq_sessions_token').on(t.tokenHash),
    index('idx_sessions_user').on(t.userId),
  ],
);

export const loginCodes = mysqlTable(
  'login_codes',
  {
    id: id('id').primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    codeHash: char('code_hash', { length: 64 }).notNull(),
    attempts: tinyint('attempts', { unsigned: true }).notNull().default(0),
    expiresAt: ts('expires_at').notNull(),
    consumedAt: ts('consumed_at'),
    createdAt: createdAt(),
  },
  (t) => [index('idx_login_codes_email').on(t.email, t.createdAt)],
);

export const groups = mysqlTable(
  'groups',
  {
    id: id('id').primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    organizerUserId: id('organizer_user_id')
      .notNull()
      .references(() => users.id),
    status: mysqlEnum('status', ['OPEN', 'DRAWN', 'ARCHIVED', 'CANCELLED'])
      .notNull()
      .default('OPEN'),
    currency: char('currency', { length: 3 }).notNull().default('EUR'),
    budgetCents: int('budget_cents', { unsigned: true }),
    eventDate: date('event_date', { mode: 'string' }),
    settings: json('settings').$type<GroupSettings>().notNull(),
    joinCode: varchar('join_code', { length: 32 }).notNull(),
    joinEnabled: boolean('join_enabled').notNull().default(true),
    maxParticipants: int('max_participants', { unsigned: true }),
    currentRoundId: id('current_round_id'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => [
    uniqueIndex('uq_groups_join_code').on(t.joinCode),
    index('idx_groups_organizer').on(t.organizerUserId),
    index('idx_groups_status').on(t.status),
  ],
);

export const participants = mysqlTable(
  'participants',
  {
    id: id('id').primaryKey(),
    groupId: id('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    userId: id('user_id').references(() => users.id, { onDelete: 'set null' }),
    role: mysqlEnum('role', ['ORGANIZER', 'MEMBER']).notNull().default('MEMBER'),
    displayName: varchar('display_name', { length: 80 }).notNull(),
    email: varchar('email', { length: 255 }),
    accessLookupHash: char('access_lookup_hash', { length: 64 }),
    accessCiphertext: text('access_ciphertext'),
    accessRotatedAt: ts('access_rotated_at'),
    lastSeenAt: ts('access_opened_at'),
    wishlistItems: json('wishlist_items').$type<string[]>(),
    joinedAt: ts('joined_at'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (t) => [
    uniqueIndex('uq_participant_user').on(t.groupId, t.userId),
    uniqueIndex('uq_participant_access').on(t.accessLookupHash),
    index('idx_participants_group').on(t.groupId),
    index('idx_participants_email').on(t.email),
  ],
);

export const exclusions = mysqlTable(
  'exclusions',
  {
    id: id('id').primaryKey(),
    groupId: id('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    giverParticipantId: id('participant_giver_id').notNull(),
    receiverParticipantId: id('participant_receiver_id').notNull(),
    createdByParticipantId: id('created_by_participant_id'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('uq_exclusion_pair').on(t.groupId, t.giverParticipantId, t.receiverParticipantId),
    index('idx_exclusions_group').on(t.groupId),
  ],
);

export const drawRounds = mysqlTable(
  'draw_rounds',
  {
    id: id('id').primaryKey(),
    groupId: id('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    roundNo: int('round_no', { unsigned: true }).notNull(),
    algorithm: varchar('algorithm', { length: 40 }).notNull().default('feasible-random-v1'),
    stats: json('stats').$type<Record<string, unknown>>(),
    createdByParticipantId: id('created_by_participant_id').notNull(),
    startedAt: ts('started_at').notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    finishedAt: ts('finished_at'),
  },
  (t) => [
    uniqueIndex('uq_round_no').on(t.groupId, t.roundNo),
    index('idx_rounds_group').on(t.groupId),
  ],
);

export const assignments = mysqlTable(
  'assignments',
  {
    id: id('id').primaryKey(),
    drawRoundId: id('draw_round_id')
      .notNull()
      .references(() => drawRounds.id, { onDelete: 'cascade' }),
    giverParticipantId: id('giver_participant_id').notNull(),
    receiverParticipantId: id('receiver_participant_id').notNull(),
    revealedAt: ts('revealed_at'),
    nudgedAt: ts('nudged_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('uq_assign_giver').on(t.drawRoundId, t.giverParticipantId),
    uniqueIndex('uq_assign_receiver').on(t.drawRoundId, t.receiverParticipantId),
    index('idx_assign_round').on(t.drawRoundId),
  ],
);

export const emailOutbox = mysqlTable(
  'email_outbox',
  {
    id: id('id').primaryKey(),
    groupId: id('group_id').references(() => groups.id, { onDelete: 'cascade' }),
    recipientEmail: varchar('recipient_email', { length: 255 }).notNull(),
    template: varchar('template', { length: 40 }).notNull(),
    payload: json('payload').$type<Record<string, unknown>>().notNull(),
    status: mysqlEnum('status', ['QUEUED', 'SENDING', 'SENT', 'FAILED', 'CANCELLED'])
      .notNull()
      .default('QUEUED'),
    attempts: tinyint('attempts', { unsigned: true }).notNull().default(0),
    nextAttemptAt: ts('next_attempt_at'),
    sentAt: ts('sent_at'),
    lastError: varchar('last_error', { length: 500 }),
    createdAt: createdAt(),
  },
  (t) => [index('idx_outbox_status').on(t.status, t.nextAttemptAt)],
);

export const auditLog = mysqlTable(
  'audit_log',
  {
    id: id('id').primaryKey(),
    groupId: id('group_id'),
    actorKind: mysqlEnum('actor_kind', ['USER', 'SECRET_LINK', 'SYSTEM']).notNull(),
    actorParticipantId: id('actor_participant_id'),
    action: varchar('action', { length: 60 }).notNull(),
    targetType: varchar('target_type', { length: 30 }),
    targetId: id('target_id'),
    meta: json('meta').$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [
    index('idx_audit_group').on(t.groupId, t.createdAt),
    index('idx_audit_action').on(t.action, t.createdAt),
  ],
);
