import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { createStudentBackendAuthToken } from '@/lib/qrSecurity';

export async function POST(request: NextRequest) {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    try {
        const { sessionId, qrToken, pin, deviceId, challengeToken, biometricProofToken } = await request.json();
        const API_URL = process.env.NEXT_PUBLIC_SECURE_API_URL || 'http://localhost:5000';
        const backendToken = createStudentBackendAuthToken(auth.studentId, auth.fullName);

        const backendRes = await fetch(`${API_URL}/api/v1/attendance/mark`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${backendToken}`,
            },
            body: JSON.stringify({
                sessionId,
                qrToken,
                pin,
                deviceId,
                challengeToken,
                biometricProofToken,
            }),
        });

        const data = await backendRes.json().catch(() => ({}));
        return NextResponse.json(data, { status: backendRes.status });
    } catch (error) {
        console.error('Student attendance proxy error:', error);
        return NextResponse.json({ error: 'Failed to verify attendance with secure backend.' }, { status: 500 });
    }
}
