const BREVO_API_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function escapeHtml(value: string): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function isValidEmailAddress(email: string | null | undefined): email is string {
    if (!email || typeof email !== 'string') return false;
    return EMAIL_REGEX.test(email.trim());
}

export function isBrevoEmailConfigured(): boolean {
    return Boolean(
        (process.env.BREVO_API_KEY || '').trim() &&
        isValidEmailAddress(process.env.BREVO_SENDER_EMAIL)
    );
}

export interface SendBrevoEmailInput {
    toEmail: string;
    toName?: string;
    subject: string;
    htmlContent: string;
    textContent: string;
}

export type SendEmailResult =
    | { sent: true; messageId: string; reason?: undefined }
    | { sent: false; reason: string; messageId?: undefined };

export async function sendBrevoEmail(input: SendBrevoEmailInput): Promise<SendEmailResult> {
    const apiKey = (process.env.BREVO_API_KEY || '').trim();
    const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
    const senderName = (process.env.BREVO_SENDER_NAME || 'AttendX Attendance').trim();

    if (!apiKey || !isValidEmailAddress(senderEmail)) {
        return { sent: false, reason: 'Brevo email credentials are not configured.' };
    }

    if (!isValidEmailAddress(input.toEmail)) {
        return { sent: false, reason: 'Invalid recipient email address.' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
        const res = await fetch(BREVO_API_ENDPOINT, {
            method: 'POST',
            headers: {
                'api-key': apiKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                sender: { name: senderName, email: senderEmail },
                to: [{ email: input.toEmail.trim(), name: (input.toName || input.toEmail).trim() }],
                subject: input.subject,
                htmlContent: input.htmlContent,
                textContent: input.textContent,
            }),
            signal: controller.signal,
        });

        const json = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
        if (!res.ok) {
            return {
                sent: false,
                reason: json.message || `Brevo API error (HTTP ${res.status})`,
            };
        }

        return {
            sent: true,
            messageId: json.messageId || 'sent',
        };
    } catch (err) {
        return {
            sent: false,
            reason: err instanceof Error ? err.message : 'Network error sending Brevo email',
        };
    } finally {
        clearTimeout(timer);
    }
}

export async function sendAbsenceAlertEmail(params: {
    toEmail: string;
    studentName: string;
    studentId: string;
    subjectName: string;
    subjectCode?: string;
    className?: string;
    division?: string;
    lectureDate?: string;
    startTime?: string;
    endTime?: string;
    room?: string;
}): Promise<SendEmailResult> {
    const subjectLabel = params.subjectCode
        ? `${params.subjectName} (${params.subjectCode})`
        : params.subjectName || 'Scheduled Lecture';

    const classDiv = [params.className, params.division ? `Div ${params.division}` : '']
        .filter(Boolean)
        .join(' · ');

    const timeLabel =
        params.startTime && params.endTime ? `${params.startTime} – ${params.endTime}` : '';

    const emailSubject = `Absence Alert: ${subjectLabel}${params.lectureDate ? ` (${params.lectureDate})` : ''}`;

    const textLines = [
        `Hello ${params.studentName} (${params.studentId}),`,
        '',
        'You were marked ABSENT for the following attendance session:',
        `- Subject: ${subjectLabel}`,
        ...(classDiv ? [`- Class: ${classDiv}`] : []),
        ...(params.lectureDate ? [`- Date: ${params.lectureDate}`] : []),
        ...(timeLabel ? [`- Time: ${timeLabel}`] : []),
        ...(params.room ? [`- Room: ${params.room}`] : []),
        '',
        'If you believe this was marked in error, please contact your subject instructor or administrator.',
        '— AttendX Attendance System',
    ];

    const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
            <div style="background: #1E3888; color: #ffffff; padding: 16px 20px;">
                <h2 style="margin: 0; font-size: 18px;">AttendX Absence Notification</h2>
            </div>
            <div style="padding: 20px; line-height: 1.55;">
                <p style="margin-top: 0;">Hello <strong>${escapeHtml(params.studentName)}</strong> (${escapeHtml(params.studentId)}),</p>
                <p>You have been marked <strong style="color: #b91c1c;">ABSENT</strong> for the following finalized lecture session:</p>
                <table style="width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 14px;">
                    <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; font-weight: 600;">Subject</td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(subjectLabel)}</td></tr>
                    ${classDiv ? `<tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; font-weight: 600;">Class</td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(classDiv)}</td></tr>` : ''}
                    ${params.lectureDate ? `<tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; font-weight: 600;">Date</td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(params.lectureDate)}</td></tr>` : ''}
                    ${timeLabel ? `<tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; font-weight: 600;">Time</td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(timeLabel)}</td></tr>` : ''}
                    ${params.room ? `<tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; font-weight: 600;">Room</td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(params.room)}</td></tr>` : ''}
                </table>
                <p style="font-size: 13px; color: #64748b; margin-bottom: 0;">If you believe this record is inaccurate, please reach out to your instructor or institution administrator.</p>
            </div>
        </div>
    `.trim();

    return sendBrevoEmail({
        toEmail: params.toEmail,
        toName: params.studentName,
        subject: emailSubject,
        htmlContent,
        textContent: textLines.join('\n'),
    });
}

export async function sendStudentResetCodeEmail(params: {
    toEmail: string;
    studentName: string;
    studentId: string;
    resetCode: string;
    expiresMinutes?: number;
}): Promise<SendEmailResult> {
    const mins = params.expiresMinutes ?? 15;
    const subject = `AttendX Password Reset Code (${params.studentId})`;
    const textContent = [
        `Hello ${params.studentName} (${params.studentId}),`,
        '',
        `Your password reset code is: ${params.resetCode}`,
        `This code expires in ${mins} minutes.`,
        '',
        'If you did not request a password reset, you can ignore this email.',
    ].join('\n');

    const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
            <div style="background: #1E3888; color: #ffffff; padding: 16px 20px;">
                <h2 style="margin: 0; font-size: 18px;">AttendX Password Reset</h2>
            </div>
            <div style="padding: 20px; line-height: 1.55;">
                <p style="margin-top: 0;">Hello <strong>${escapeHtml(params.studentName)}</strong> (${escapeHtml(params.studentId)}),</p>
                <p>Use the verification code below to reset your Student Portal password:</p>
                <div style="background: #f1f5f9; padding: 12px 16px; border-radius: 6px; font-family: monospace; font-size: 20px; font-weight: 700; letter-spacing: 0.14em; text-align: center; margin: 16px 0;">
                    ${escapeHtml(params.resetCode)}
                </div>
                <p style="font-size: 13px; color: #64748b; margin-bottom: 0;">This code expires in ${mins} minutes. If you did not request this, please ignore this email.</p>
            </div>
        </div>
    `.trim();

    return sendBrevoEmail({
        toEmail: params.toEmail,
        toName: params.studentName,
        subject,
        htmlContent,
        textContent,
    });
}
