import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const adminUsers = pgTable('admin_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
});

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  tiktokUsername: text('tiktok_username').notNull().unique(),
  displayName: text('display_name').notNull().default(''),
  overlayToken: text('overlay_token').notNull().unique(),
  activeGameId: text('active_game_id').notNull().default('futbol'),
  isActive: boolean('is_active').notNull().default(false),
  tiktokEnabled: boolean('tiktok_enabled').notNull().default(true),
  /** Automatic game playlist; null = the default rotation (see runtime/rotation.ts). */
  rotation: jsonb('rotation').$type<{ enabled: boolean; items: { gameId: string; minutes: number }[] }>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const accountGameConfigs = pgTable(
  'account_game_configs',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    gameId: text('game_id').notNull(),
    config: jsonb('config').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.gameId] })],
);

export const gameStateSnapshots = pgTable(
  'game_state_snapshots',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    gameId: text('game_id').notNull(),
    gameVersion: integer('game_version').notNull(),
    state: jsonb('state').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.gameId] })],
);

export const matches = pgTable(
  'matches',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    gameId: text('game_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull().defaultNow(),
    result: jsonb('result').notNull(),
  },
  (t) => [index('matches_account_game_ended_idx').on(t.accountId, t.gameId, t.endedAt.desc())],
);

export const leaderboardEntries = pgTable(
  'leaderboard_entries',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    gameId: text('game_id').notNull(),
    scope: text('scope', { enum: ['daily', 'all_time'] }).notNull(),
    /** Day key (YYYY-MM-DD, TZ) for daily rows, '' for all_time. */
    period: text('period').notNull().default(''),
    metric: text('metric').notNull(),
    userUniqueId: text('user_unique_id').notNull(),
    nickname: text('nickname').notNull().default(''),
    avatarUrl: text('avatar_url').notNull().default(''),
    value: bigint('value', { mode: 'number' }).notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('leaderboard_unique_idx').on(t.accountId, t.gameId, t.scope, t.period, t.metric, t.userUniqueId),
    index('leaderboard_top_idx').on(t.accountId, t.gameId, t.scope, t.period, t.metric, t.value.desc()),
  ],
);

export type Account = typeof accounts.$inferSelect;
