type Bucket = { attempts: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
export function loginRateLimit(key: string) { const now = Date.now(); const current = buckets.get(key); if (!current || current.resetAt <= now) { buckets.set(key, { attempts: 1, resetAt: now + WINDOW_MS }); return { allowed: true, retryAfter: 0 }; } current.attempts += 1; return { allowed: current.attempts <= MAX_ATTEMPTS, retryAfter: Math.ceil((current.resetAt - now) / 1000) }; }
export function clearLoginRateLimit(key: string) { buckets.delete(key); }
