// A tiny in-memory sliding-window rate limiter.
//
// On Vercel each serverless instance has its own memory, so this is a
// best-effort guard, not a global one. The hard limit for the demo is the
// per-user notification cap in /api/simulate, which is stored in Stream itself.
// For a stricter global limit, swap this for Upstash Redis / Vercel KV.

const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);

  // Keep the map from growing forever on a long-lived instance.
  if (hits.size > 10_000) hits.clear();
  return true;
}

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
