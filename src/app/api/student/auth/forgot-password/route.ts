import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
    getRegisteredStudentById,
    getStudentAccountById,
    setStudentResetToken,
    updateStudentPassword,
    normalizeStudentId,
} from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { hashResetToken } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const ip = getClientIp(request);
    const limit = checkRateLimit(`student-forgot:${ip}`, 15, 15 * 60 * 1000);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: `Too many password reset requests. Retry in ${limit.retryAfterSeconds}s.` },
            { status: 429 }
        );
    }

    try {
        const body = await request.json();
        const { action } = body;

        if (action === 'request') {
            const { studentId, email } = body;
            if (!studentId || !email) {
                return NextResponse.json(
                    { error: 'Student ID and registered email are required.' },
                    { status: 400 }
                );
            }

            const normalizedId = normalizeStudentId(String(studentId));
            const [registered, account] = await Promise.all([
                getRegisteredStudentById(normalizedId),
                getStudentAccountById(normalizedId),
            ]);

            const uniformMessage =
                process.env.NODE_ENV !== 'production'
                    ? 'If your Student ID and email match our records, a development reset code has been generated below.'
                    : 'Automated email delivery is not configured in production. Ask your administrator to generate a 15-minute reset code from the Admin Panel, then enter it below.';

            if (
                process.env.NODE_ENV !== 'production' &&
                registered &&
                account &&
                registered.email &&
                registered.email.trim().toLowerCase() === String(email).trim().toLowerCase()
            ) {
                const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
                const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
                await setStudentResetToken(normalizedId, hashResetToken(rawCode), expiresAt);

                return NextResponse.json({
                    message: uniformMessage,
                    devResetCode: rawCode,
                });
            }

            return NextResponse.json({
                message: uniformMessage,
            });
        }

        if (action === 'reset') {
            const { studentId, resetCode, newPassword, confirmPassword } = body;
            if (!studentId || !resetCode || !newPassword || !confirmPassword) {
                return NextResponse.json(
                    { error: 'All fields are required.' },
                    { status: 400 }
                );
            }

            if (typeof newPassword !== 'string' || newPassword.length < 6) {
                return NextResponse.json(
                    { error: 'New password must be at least 6 characters.' },
                    { status: 400 }
                );
            }

            if (newPassword !== confirmPassword) {
                return NextResponse.json(
                    { error: 'Passwords do not match.' },
                    { status: 400 }
                );
            }

            const normalizedId = normalizeStudentId(String(studentId));
            const account = await getStudentAccountById(normalizedId);

            if (
                !account ||
                !account.reset_token_hash ||
                !account.reset_token_expires_at ||
                new Date() > new Date(account.reset_token_expires_at)
            ) {
                return NextResponse.json(
                    { error: 'Invalid or expired reset code.' },
                    { status: 400 }
                );
            }

            const providedHash = hashResetToken(String(resetCode));
            const providedBuf = Buffer.from(providedHash, 'utf8');
            const expectedBuf = Buffer.from(account.reset_token_hash, 'utf8');
            const matches =
                providedBuf.length === expectedBuf.length &&
                crypto.timingSafeEqual(providedBuf, expectedBuf);

            if (!matches) {
                return NextResponse.json(
                    { error: 'Invalid or expired reset code.' },
                    { status: 400 }
                );
            }

            await updateStudentPassword(normalizedId, hashPassword(newPassword));
            return NextResponse.json({ message: 'Password updated successfully. You can now sign in.' });
        }

        return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
    } catch (error) {
        console.error('Forgot password error:', error);
        return NextResponse.json({ error: 'Failed to process password reset.' }, { status: 500 });
    }
}
