import { NextRequest } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthUser } from '@/lib/auth';
import { finalizeSessionIfEnded, getAttendeesBySession, getSessionById } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const user = await getAuthUser();
    if (!user) {
        return new Response('Unauthorized', { status: 401 });
    }

    const { id } = await params;
    const rawSession = await getSessionById(id);
    if (!rawSession) {
        return new Response('Session not found', { status: 404 });
    }
    if (rawSession.creator_id !== user.userId && user.role !== 'admin') {
        return new Response('Forbidden', { status: 403 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async start(controller) {
            try {
                const session = await finalizeSessionIfEnded(rawSession, () => uuid());
                const attendees = await getAttendeesBySession(id);
                controller.enqueue(
                    encoder.encode(`data: ${JSON.stringify({ type: 'init', status: session.status, attendees })}\n\n`)
                );
            } catch (err) {
                console.error('Stream init error', err);
            }

            const interval = setInterval(async () => {
                try {
                    const latestRaw = await getSessionById(id);
                    if (!latestRaw) {
                        clearInterval(interval);
                        controller.close();
                        return;
                    }
                    const latest = await finalizeSessionIfEnded(latestRaw, () => uuid());
                    const currentAttendees = await getAttendeesBySession(id);
                    controller.enqueue(
                        encoder.encode(
                            `data: ${JSON.stringify({ type: 'update', status: latest.status, attendees: currentAttendees })}\n\n`
                        )
                    );
                    if (latest.status !== 'active') {
                        clearInterval(interval);
                        controller.close();
                    }
                } catch {
                    clearInterval(interval);
                    controller.close();
                }
            }, 3000);

            _request.signal.addEventListener('abort', () => {
                clearInterval(interval);
                controller.close();
            });
        },
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
            'Access-Control-Allow-Origin': '*',
        },
    });
}
