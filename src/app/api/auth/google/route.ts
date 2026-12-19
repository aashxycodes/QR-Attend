import { NextRequest, NextResponse } from 'next/server';
import { OAuth2Client } from 'google-auth-library';
import { getUserByEmail, createUser, hasAnyAdminUser } from '@/lib/db';
import { createToken, hashPassword, resolveEffectiveRole } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import crypto from 'crypto';

const client = new OAuth2Client(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

export async function POST(request: NextRequest) {
    try {
        const { credential } = await request.json();

        if (!credential) {
            return NextResponse.json({ error: 'Google credential is required' }, { status: 400 });
        }

        const ticket = await client.verifyIdToken({
            idToken: credential,
            audience: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
        });

        const payload = ticket.getPayload();

        if (!payload || !payload.email) {
            return NextResponse.json({ error: 'Invalid Google token payload' }, { status: 400 });
        }

        const { email, name, picture } = payload;

        let user = await getUserByEmail(email);

        // Do not auto-create admin accounts for arbitrary Google users once an admin already exists
        if (!user) {
            const adminExists = await hasAnyAdminUser();
            if (adminExists) {
                return NextResponse.json(
                    { error: 'No authorized administrator or teacher account matches this Google email.' },
                    { status: 403 }
                );
            }
            const randomPassword = crypto.randomBytes(32).toString('hex');
            const hashedPassword = hashPassword(randomPassword);
            const userName = name || email.split('@')[0];
            user = await createUser(uuid(), userName, email, hashedPassword, 'admin');
        }

        const effectiveRole = resolveEffectiveRole(user.role, user.teacher_id);
        if (effectiveRole === 'teacher' && user.is_active === false) {
            return NextResponse.json(
                { error: 'Teacher account is deactivated. Contact your administrator.' },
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
                picture,
            },
            message: 'Google Login successful',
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
        console.error('Google Auth error:', error);
        return NextResponse.json({ error: 'Google authentication failed' }, { status: 500 });
    }
}
