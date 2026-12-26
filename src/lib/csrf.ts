import { NextRequest, NextResponse } from 'next/server';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizeHost(raw: string | null): string {
    return (raw || '').trim().toLowerCase();
}

function extractHost(urlHeader: string | null): string | null {
    if (!urlHeader) return null;
    try {
        const parsed = new URL(urlHeader.trim());
        return parsed.host.toLowerCase();
    } catch {
        return null;
    }
}

export type CsrfCheckResult =
    | { ok: true; reason?: undefined }
    | { ok: false; reason: string };

export function verifySameOriginRequest(
    request: Pick<NextRequest, 'method' | 'headers' | 'nextUrl'>
): CsrfCheckResult {
    const method = request.method.toUpperCase();
    if (SAFE_METHODS.has(method)) {
        return { ok: true };
    }

    const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
    if (secFetchSite === 'cross-site') {
        return { ok: false, reason: 'Cross-site request blocked by CSRF policy.' };
    }

    const expectedHost = normalizeHost(
        request.headers.get('x-forwarded-host') ||
        request.headers.get('host') ||
        request.nextUrl?.host
    );

    const originHeader = request.headers.get('origin');
    if (originHeader) {
        const originHost = extractHost(originHeader);
        if (!originHost) {
            return { ok: false, reason: 'Invalid Origin header.' };
        }
        if (expectedHost && originHost !== expectedHost) {
            return { ok: false, reason: 'Cross-origin mutation rejected by CSRF policy.' };
        }
        return { ok: true };
    }

    const refererHeader = request.headers.get('referer');
    if (refererHeader) {
        const refererHost = extractHost(refererHeader);
        if (!refererHost) {
            return { ok: false, reason: 'Invalid Referer header.' };
        }
        if (expectedHost && refererHost !== expectedHost) {
            return { ok: false, reason: 'Cross-origin Referer rejected by CSRF policy.' };
        }
        return { ok: true };
    }

    return { ok: true };
}

export function requireSameOrigin(request: NextRequest): NextResponse | null {
    const check = verifySameOriginRequest(request);
    if (!check.ok) {
        return NextResponse.json(
            { error: check.reason, message: check.reason },
            { status: 403 }
        );
    }
    return null;
}
