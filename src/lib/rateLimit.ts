import type { NextRequest } from 'next/server';

interface RateLimitBucket {
    count: number;
    resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

function pruneExpired(now: number) {
    if (buckets.size < 1000) return;
    buckets.forEach((entry, key) => {
        if (now >= entry.resetAt) {
            buckets.delete(key);
        }
    });
}

export function getClientIp(request: NextRequest): string {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
        return forwarded.split(',')[0].trim();
    }
    return request.headers.get('x-real-ip') || 'unknown';
}

export function checkRateLimit(
    key: string,
    maxAttempts: number,
    windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    pruneExpired(now);

    const existing = buckets.get(key);
    if (!existing || now >= existing.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.count >= maxAttempts) {
        const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        return { allowed: false, retryAfterSeconds };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
}
