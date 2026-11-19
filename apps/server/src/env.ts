import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/** Loads .env from the server folder or the repo root (dev); in production ENV comes from the platform. */
export function loadDotEnv() {
  for (const file of [path.resolve('.env'), path.resolve('../../.env')]) {
    if (existsSync(file)) {
      process.loadEnvFile(file);
      return file;
    }
  }
  return null;
}

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const DEV_SECRET = 'dev-secret-change-me-please-32chars';

const schema = z
  .object({
    NODE_ENV: z.string().default('development'),
    DATABASE_URL: z.string().min(1).default('postgres://canli:canli@localhost:5433/canli'),
    DATABASE_SSL: bool,
    PORT: z.coerce.number().int().positive().default(3100),
    PUBLIC_BASE_URL: z.string().url().default('http://localhost:3100'),
    SESSION_SECRET: z.string().min(16).default(DEV_SECRET),
    ADMIN_EMAIL: z.string().email().default('admin@example.com'),
    ADMIN_PASSWORD: z.string().min(6).default('admin123'),
    MAX_ACTIVE_ACCOUNTS: z.coerce.number().int().min(1).default(10),
    EULER_API_KEY: z.string().default(''),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    DEBUG_RAW_EVENTS: bool,
    MIGRATIONS_DIR: z.string().default(path.resolve('drizzle')),
    WEB_DIST_DIR: z.string().default(path.resolve('../web/dist')),
    CACHE_DIR: z.string().default(path.resolve('cache')),
    LOG_DIR: z.string().default(path.resolve('logs')),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.SESSION_SECRET === DEV_SECRET) ctx.addIssue({ code: 'custom', path: ['SESSION_SECRET'], message: 'production requires a real secret' });
    if (env.ADMIN_PASSWORD === 'admin123') ctx.addIssue({ code: 'custom', path: ['ADMIN_PASSWORD'], message: 'production requires a real password' });
  });

export type Env = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  return parsed.data;
}
