import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { checkAbsenceNotificationsTable } from '@/lib/db';
import {
    escapeHtml,
    isBrevoEmailConfigured,
    isValidEmailAddress,
    sendBrevoEmail,
} from '@/lib/email';

export const dynamic = 'force-dynamic';

export async function GET() {
    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hasApiKey = Boolean((process.env.BREVO_API_KEY || '').trim());
    const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
    const senderName = (process.env.BREVO_SENDER_NAME || 'AttendX Attendance').trim();
    const hasValidSender = isValidEmailAddress(senderEmail);
    const tableReady = await checkAbsenceNotificationsTable().catch(() => false);

    return NextResponse.json({
        configured: isBrevoEmailConfigured(),
        hasApiKey,
        hasValidSender,
        senderEmail: hasValidSender ? senderEmail : '',
        senderName,
        tableReady,
    });
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        const toEmail = typeof body.toEmail === 'string' && body.toEmail.trim()
            ? body.toEmail.trim()
            : admin.email;

        if (!isValidEmailAddress(toEmail)) {
            return NextResponse.json({ error: 'Please enter a valid recipient email address.' }, { status: 400 });
        }

        if (!isBrevoEmailConfigured()) {
            return NextResponse.json(
                {
                    error: 'Brevo is not configured on this server. Set BREVO_API_KEY and BREVO_SENDER_EMAIL in .env.local (or Vercel Environment Variables) and restart/redeploy.',
                },
                { status: 400 }
            );
        }

        const result = await sendBrevoEmail({
            toEmail,
            toName: admin.name || 'Admin',
            subject: 'AttendX Brevo Test Email',
            textContent: `Hello ${admin.name},\n\nThis is a live test email from AttendX confirming your Brevo configuration is working.\n\nSent to: ${toEmail}`,
            htmlContent: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;"><div style="background:#1E3888;color:#fff;padding:14px 18px;"><h2 style="margin:0;font-size:17px;">AttendX Brevo Test Email</h2></div><div style="padding:18px;color:#1e293b;line-height:1.5;"><p style="margin-top:0;">Hello <strong>${escapeHtml(admin.name || 'Admin')}</strong>,</p><p>Your Brevo transactional email integration is active and able to send emails.</p><p style="font-size:13px;color:#64748b;margin-bottom:0;">Recipient: ${escapeHtml(toEmail)}</p></div></div>`,
        });

        if (!result.sent) {
            return NextResponse.json(
                { error: `Brevo rejected test email: ${result.reason}` },
                { status: 502 }
            );
        }

        return NextResponse.json({
            message: `Test email accepted by Brevo (Message ID: ${result.messageId}). Check inbox & Spam folder for ${toEmail}.`,
            messageId: result.messageId,
        });
    } catch (error) {
        console.error('Admin test email error:', error);
        return NextResponse.json({ error: 'Failed to run Brevo test email.' }, { status: 500 });
    }
}
