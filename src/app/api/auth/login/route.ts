import { NextRequest, NextResponse } from 'next/server';
import { getUserByEmail } from '@/lib/db';
import { verifyPassword, createToken, resolveEffectiveRole } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const ip = getClientIp(request);
    const limit = checkRateLimit(`auth-login:${ip}`, 20, 15 * 60 * 1000);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: `Too many login attempts. Retry in ${limit.retryAfterSeconds}s.` },
            { status: 429 }
        );
    }

    try {
        const { email, password } = await request.json();

        if (!email || !password) {
            return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
        }

        const user = await getUserByEmail(email);
        if (!user) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const valid = verifyPassword(password, user.password);
        if (!valid) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const effectiveRole = resolveEffectiveRole(user.role, user.teacher_id);
        if (user.is_active === false) {
            return NextResponse.json(
                { error: 'Account is deactivated. Contact your administrator.' },
                { status: 403 }
            );
        }

        const token = await createToken(user.id, user.email, user.name, effectiveRole, user.teacher_id);

        const response = NextResponse.json({
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: effectiveRole,
                teacherId: user.teacher_id || null,
            },
            message: 'Login successful'
        });

        response.cookies.set('auth-token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7,
            path: '/',
        });

        return response;
    } catch (error) {
        console.error('Login error:', error);
        return NextResponse.json({ error: 'Login failed' }, { status: 500 });
    }
}
