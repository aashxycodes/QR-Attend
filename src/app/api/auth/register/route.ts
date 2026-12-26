import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { createUser, getUserByEmail, hasAnyAdminUser } from '@/lib/db';
import { getAuthAdmin, hashPassword, createToken } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

function timingSafeMatch(provided: string, expected: string): boolean {
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const ip = getClientIp(request);
    const limit = checkRateLimit(`admin-reg:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: `Too many registration attempts. Retry in ${limit.retryAfterSeconds}s.` },
            { status: 429 }
        );
    }

    try {
        const { name, email, password, setupKey } = await request.json();

        if (!name || !email || !password) {
            return NextResponse.json({ error: 'Name, email, and password are required' }, { status: 400 });
        }

        if (typeof password !== 'string' || password.length < 6) {
            return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 });
        }

        const [adminExists, callerAdmin] = await Promise.all([
            hasAnyAdminUser(),
            getAuthAdmin(),
        ]);

        const configuredSetupKey = (process.env.ADMIN_REGISTRATION_KEY || '').trim();
        const hasValidSetupKey =
            Boolean(configuredSetupKey) &&
            typeof setupKey === 'string' &&
            timingSafeMatch(setupKey.trim(), configuredSetupKey);

        // Enforce strict privilege boundary on admin registration:
        // - Always authorized if invoked by an existing authenticated admin.
        // - If ADMIN_REGISTRATION_KEY is configured, a matching key is ALWAYS required (even for the 1st admin).
        // - In production, keyless public registration is never permitted (requires existing admin or ADMIN_REGISTRATION_KEY).
        // - Local dev bootstrap without a key is permitted strictly when no admin exists yet and no key is configured.
        const isDevFirstAdminBootstrap =
            process.env.NODE_ENV !== 'production' && !adminExists && !configuredSetupKey;

        if (!callerAdmin && !hasValidSetupKey && !isDevFirstAdminBootstrap) {
            return NextResponse.json(
                {
                    error: configuredSetupKey
                        ? 'Valid Admin Setup Key is required to create an administrator account.'
                        : 'Public administrator registration is disabled. Configure ADMIN_REGISTRATION_KEY or contact an existing administrator.',
                },
                { status: 403 }
            );
        }

        const existing = await getUserByEmail(email);
        if (existing) {
            return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
        }

        const hashed = hashPassword(password);
        const user = await createUser(uuid(), name, email, hashed, 'admin');
        const token = await createToken(user.id, user.email, user.name, 'admin', null);

        const response = NextResponse.json({
            user: { id: user.id, name: user.name, email: user.email, role: 'admin', teacherId: null },
            message: 'Registration successful',
        });

        response.cookies.set('auth-token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7,
            path: '/',
        });

        return response;
    } catch (error: unknown) {
        console.error('Register error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '42P01' || errObj?.code === 'PGRST205') {
            return NextResponse.json(
                { error: 'Users table does not exist in Supabase. Run Supabase_Instructions_Frontend.md in Supabase SQL Editor.' },
                { status: 500 }
            );
        }
        if (errObj?.code === '42501') {
            return NextResponse.json(
                { error: 'Supabase RLS policy is blocking registration on the users table.' },
                { status: 403 }
            );
        }
        return NextResponse.json({ error: errObj?.message || 'Registration failed' }, { status: 500 });
    }
}
