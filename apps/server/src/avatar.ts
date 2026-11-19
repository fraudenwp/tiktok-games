import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

/** Only TikTok CDN hosts are proxied, so /avatar can't be used to fetch arbitrary URLs. */
const ALLOWED_DOMAINS = ['tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'ibyteimg.com', 'byteimg.com', 'muscdn.com'];
const MAX_BYTES = 2 * 1024 * 1024;
const MEMORY_ITEMS = 500;

export function allowedAvatarUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    return ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`)) ? url : null;
  } catch {
    return null;
  }
}

export function sniffImageType(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (b.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Tiny LRU on Map insertion order. */
class Lru<V> {
  private readonly map = new Map<string, V>();
  constructor(private readonly max: number) {}
  get(key: string): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, v: V) {
    this.map.delete(key);
    this.map.set(key, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }
}

/**
 * GET /avatar?u=<tiktok cdn url>: same-origin avatar images for the overlay (no CORS issues).
 * Memory LRU + disk cache. ponytail: the disk cache is never pruned; add a cleanup job if it grows too big.
 */
export function registerAvatar(app: FastifyInstance, cacheDir: string) {
  const memory = new Lru<Buffer>(MEMORY_ITEMS);
  const inflight = new Map<string, Promise<Buffer | null>>();
  const dir = path.join(cacheDir, 'avatars');
  const dirReady = mkdir(dir, { recursive: true }).catch(() => {});

  async function load(url: URL): Promise<Buffer | null> {
    const key = createHash('sha256').update(url.href).digest('hex');
    const hit = memory.get(key);
    if (hit) return hit;
    const file = path.join(dir, key);
    try {
      const buf = await readFile(file);
      memory.set(key, buf);
      return buf;
    } catch {
      // not cached on disk yet
    }
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES || !sniffImageType(buf)) return null;
    memory.set(key, buf);
    await dirReady;
    writeFile(file, buf).catch(() => {});
    return buf;
  }

  app.get('/avatar', async (req, reply) => {
    const url = allowedAvatarUrl(String((req.query as { u?: string }).u ?? ''));
    if (!url) return reply.code(400).send({ error: 'invalid avatar url' });
    let pending = inflight.get(url.href);
    if (!pending) {
      pending = load(url)
        .catch(() => null)
        .finally(() => inflight.delete(url.href));
      inflight.set(url.href, pending);
    }
    const buf = await pending;
    if (!buf) return reply.code(404).header('cache-control', 'public, max-age=300').send({ error: 'avatar not found' });
    return reply
      .header('content-type', sniffImageType(buf)!)
      .header('cache-control', 'public, max-age=86400')
      .header('access-control-allow-origin', '*')
      .send(buf);
  });
}
