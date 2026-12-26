import { NextRequest, NextResponse } from 'next/server';
import { requireSameOrigin } from '@/lib/csrf';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const response = NextResponse.json({ message: 'Logged out' });
    response.cookies.set('auth-token', '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 0,
        path: '/',
    });
    return response;
}
