import "server-only";

/** Sites allowed to call the public endpoints (lead forms and chat widget). */
export function allowedOrigins() {
  return (process.env.ALLOWED_ORIGINS ?? "https://leofalkovsky.com,https://www.leofalkovsky.com,https://leofalkovsky.ca,https://www.leofalkovsky.ca")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const ok = allowedOrigins().includes(origin) || (process.env.NODE_ENV !== "production" && /^http:\/\/localhost(:\d+)?$/.test(origin));
  return ok
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-CRM-Key",
        Vary: "Origin",
      }
    : {};
}

const hits = new Map<string, number[]>();
/** Simple in-memory rate limit: at most `max` requests per `windowMs` per key. */
export function rateLimited(key: string, max = 10, windowMs = 60_000) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Constant-time string compare for secrets. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
