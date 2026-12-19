import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { createUser, getUserByEmail } from '@/lib/db';
import { hashPassword, createToken } from '@/lib/auth';

export async function POST(request: NextRequest) {
    try {
        const { name, email, password } = await request.json();

        if (!name || !email || !password) {
            return NextResponse.json({ error: 'Name, email, and password are required' }, { status: 400 });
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
            message: 'Registration successful'
        });

        response.cookies.set('auth-token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7, // 7 days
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
