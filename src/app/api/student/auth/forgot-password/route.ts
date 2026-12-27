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
import { isBrevoEmailConfigured, sendStudentResetCodeEmail } from '@/lib/email';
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

            const emailDeliveryAvailable = isBrevoEmailConfigured();
            const uniformMessage =
                process.env.NODE_ENV !== 'production'
                    ? 'If your Student ID and email match our records, a reset code has been generated below.'
                    : emailDeliveryAvailable
                        ? 'If your Student ID and registered email match our records, a 15-minute reset code has been emailed to you.'
                        : 'Email delivery is not configured on this server. Ask your administrator to generate a 15-minute reset code from the Admin Panel, then enter it below.';

            if (
                (process.env.NODE_ENV !== 'production' || emailDeliveryAvailable) &&
                registered &&
                account &&
                registered.email &&
                registered.email.trim().toLowerCase() === String(email).trim().toLowerCase()
            ) {
                const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
                const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
                await setStudentResetToken(normalizedId, hashResetToken(rawCode), expiresAt);

                if (emailDeliveryAvailable) {
                    await sendStudentResetCodeEmail({
                        toEmail: registered.email,
                        studentName: registered.full_name,
                        studentId: registered.student_id,
                        resetCode: rawCode,
                        expiresMinutes: 15,
                    }).catch((err) => {
                        console.error('Non-blocking reset code Brevo email error:', err);
                    });
                }

                return NextResponse.json({
                    message: uniformMessage,
                    ...(process.env.NODE_ENV !== 'production' ? { devResetCode: rawCode } : {}),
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
