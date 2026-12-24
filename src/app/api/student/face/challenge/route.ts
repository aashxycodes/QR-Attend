import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { createLivenessChallengeToken } from '@/lib/faceAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    const modeParam = request.nextUrl.searchParams.get('mode');
    const mode: 'register' | 'verify' = modeParam === 'register' ? 'register' : 'verify';

    const challenge = createLivenessChallengeToken({
        studentId: auth.studentId,
        mode,
    });

    return NextResponse.json(challenge);
}
