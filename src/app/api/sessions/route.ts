import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { createSession, finalizeSessionIfEnded, getSessionsWithCounts, getRegistryFilterOptions, deleteAllSessionsByCreator } from '@/lib/db';

export async function GET() {
    const user = await getAuthAdmin();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const [sessionsWithCounts, filterOptions] = await Promise.all([
        getSessionsWithCounts(user.userId),
        getRegistryFilterOptions(),
    ]);

    const now = new Date();
    for (let i = 0; i < sessionsWithCounts.length; i++) {
        const s = sessionsWithCounts[i];
        if (s.status === 'active') {
            const finalized = await finalizeSessionIfEnded(s, () => uuid(), now);
            if (finalized.status !== s.status) {
                sessionsWithCounts[i] = { ...s, status: finalized.status, closed_at: finalized.closed_at };
            }
        }
    }

    return NextResponse.json({
        user: { userId: user.userId, email: user.email, name: user.name },
        sessions: sessionsWithCounts,
        filterOptions,
    });
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const user = await getAuthAdmin();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const {
            title,
            subject,
            description,
            expiresInMinutes,
            targetClass,
            targetDivision,
            targetDepartment,
            targetCourse,
        } = await request.json();

        if (!title) {
            return NextResponse.json({ error: 'Title is required' }, { status: 400 });
        }

        let expiresAt: string | null = null;
        if (expiresInMinutes) {
            const expiry = new Date(Date.now() + expiresInMinutes * 60 * 1000);
            expiresAt = expiry.toISOString();
        }

        const session = await createSession(
            uuid(),
            title,
            description || '',
            user.userId,
            expiresAt,
            subject || '',
            {
                targetClass: targetClass || '',
                targetDivision: targetDivision || '',
                targetDepartment: targetDepartment || '',
                targetCourse: targetCourse || '',
            }
        );
        return NextResponse.json({ session }, { status: 201 });
    } catch (error) {
        console.error('Create session error:', error);
        return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const user = await getAuthAdmin();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const deletedCount = await deleteAllSessionsByCreator(user.userId);
        return NextResponse.json({ message: 'All sessions cleared', deletedCount });
    } catch (error) {
        console.error('Clear all sessions error:', error);
        return NextResponse.json({ error: 'Failed to clear sessions' }, { status: 500 });
    }
}
