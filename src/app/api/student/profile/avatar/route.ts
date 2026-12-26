import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getAuthStudent } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import { updateStudentAccountProfile } from '@/lib/db';

const MAX_FILE_BYTES = 1024 * 1024; // 1 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function detectImageMimeFromBytes(buf: Buffer): string | null {
    if (buf.length < 12) return null;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    ) {
        return 'image/png';
    }
    // WebP: RIFF....WEBP
    if (
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
        return 'image/webp';
    }
    return null;
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const formData = await request.formData();
        const file = formData.get('file');

        if (!file || !(file instanceof File)) {
            return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
        }

        if (!ALLOWED_MIME_TYPES.has(file.type)) {
            return NextResponse.json(
                { error: 'Only JPG, JPEG, PNG, and WebP images are supported.' },
                { status: 400 }
            );
        }

        if (file.size === 0 || file.size > MAX_FILE_BYTES) {
            return NextResponse.json(
                { error: 'Image must be smaller than 1 MB.' },
                { status: 400 }
            );
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const verifiedMime = detectImageMimeFromBytes(buffer);

        if (!verifiedMime) {
            return NextResponse.json(
                { error: 'File contents do not match a valid JPG, PNG, or WebP image.' },
                { status: 400 }
            );
        }

        let storedUrl: string | null = null;
        const bucket = (process.env.SUPABASE_AVATARS_BUCKET || '').trim();
        const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
        const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const isProd = process.env.NODE_ENV === 'production';

        if (isProd && (!bucket || !supabaseUrl || !supabaseServiceKey)) {
            return NextResponse.json(
                {
                    error: 'Avatar storage is not configured for production (SUPABASE_AVATARS_BUCKET and SUPABASE_SERVICE_ROLE_KEY are required).',
                },
                { status: 503 }
            );
        }

        if (bucket && supabaseUrl && supabaseServiceKey) {
            const supabase = createClient(supabaseUrl, supabaseServiceKey);
            const ext = verifiedMime === 'image/png' ? 'png' : verifiedMime === 'image/webp' ? 'webp' : 'jpg';
            const objectPath = `${auth.studentId}-${Date.now()}.${ext}`;

            const { error: uploadError } = await supabase.storage
                .from(bucket)
                .upload(objectPath, buffer, {
                    contentType: verifiedMime,
                    upsert: true,
                });

            if (uploadError) {
                console.error('Supabase avatar upload error:', uploadError);
                if (isProd) {
                    return NextResponse.json(
                        { error: 'Failed to store profile picture in object storage.' },
                        { status: 502 }
                    );
                }
            } else {
                const { data } = supabase.storage.from(bucket).getPublicUrl(objectPath);
                storedUrl = data.publicUrl;
            }
        }

        if (!storedUrl) {
            if (isProd) {
                return NextResponse.json(
                    { error: 'Avatar storage service unavailable.' },
                    { status: 503 }
                );
            }
            storedUrl = `data:${verifiedMime};base64,${buffer.toString('base64')}`;
        }

        await updateStudentAccountProfile(auth.studentId, { profile_picture: storedUrl });

        return NextResponse.json({
            profilePicture: storedUrl,
            message: 'Profile picture updated.',
        });
    } catch (error) {
        console.error('Avatar upload error:', error);
        return NextResponse.json({ error: 'Failed to upload profile picture.' }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        await updateStudentAccountProfile(auth.studentId, { profile_picture: null });
        return NextResponse.json({
            profilePicture: null,
            message: 'Profile picture removed.',
        });
    } catch (error) {
        console.error('Avatar delete error:', error);
        return NextResponse.json({ error: 'Failed to remove profile picture.' }, { status: 500 });
    }
}
