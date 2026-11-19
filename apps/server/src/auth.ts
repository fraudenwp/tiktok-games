import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Db } from './db/client';
import { adminUsers } from './db/schema';

export const SESSION_COOKIE = 'sid';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const MAX_ATTEMPTS = 10;
const LOCK_MS = 15 * 60 * 1000;
// Compared against when the e-mail is unknown so response time does not reveal which e-mails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export async function ensureAdmin(db: Db, email: string, password: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const [existing] = await db.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.email, normalized)).limit(1);
  if (existing) return false;
  await db.insert(adminUsers).values({ email: normalized, passwordHash: await bcrypt.hash(password, 12) }).onConflictDoNothing();
  return true;
}

/** Returns the admin id of a valid signed session cookie, otherwise null. */
export function verifySession(app: FastifyInstance, raw: string | undefined): string | null {
  if (!raw) return null;
  const unsigned = app.unsignCookie(raw);
  if (!unsigned.valid || !unsigned.value) return null;
  const [id, exp] = unsigned.value.split('.');
  return id && Number(exp) > Date.now() ? id : null;
}

export function requireAdmin(app: FastifyInstance) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!verifySession(app, req.cookies[SESSION_COOKIE])) return reply.code(401).send({ error: 'Oturum gerekli' });
  };
}

const loginBody = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });

export function registerAuth(app: FastifyInstance, db: Db, opts: { secureCookie: boolean }) {
  const attempts = new Map<string, { n: number; until: number }>();

  app.post('/api/auth/login', async (req, reply) => {
    const body = loginBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'E-posta ve şifre gerekli' });

    const now = Date.now();
    const a = attempts.get(req.ip);
    if (a && a.n >= MAX_ATTEMPTS && a.until > now) {
      return reply.code(429).send({ error: 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.' });
    }

    const [user] = await db.select().from(adminUsers).where(eq(adminUsers.email, body.data.email.trim().toLowerCase())).limit(1);
    const ok = await bcrypt.compare(body.data.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      attempts.set(req.ip, { n: (a && a.until > now ? a.n : 0) + 1, until: now + LOCK_MS });
      return reply.code(401).send({ error: 'E-posta veya şifre hatalı' });
    }
    attempts.delete(req.ip);
    reply.setCookie(SESSION_COOKIE, `${user.id}.${now + SESSION_TTL_MS}`, {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
      secure: opts.secureCookie,
      path: '/',
      maxAge: SESSION_TTL_MS / 1000,
    });
    return { email: user.email };
  });

  app.post('/api/auth/logout', async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/me', async (req, reply) => {
    const id = verifySession(app, req.cookies[SESSION_COOKIE]);
    if (!id) return reply.code(401).send({ error: 'Oturum gerekli' });
    const [user] = await db.select({ email: adminUsers.email }).from(adminUsers).where(eq(adminUsers.id, id)).limit(1);
    if (!user) return reply.code(401).send({ error: 'Oturum gerekli' });
    return user;
  });
}
