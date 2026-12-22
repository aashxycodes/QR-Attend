'use client';

import type * as FaceApiType from '@vladmandic/face-api';

let faceApiPromise: Promise<typeof FaceApiType> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;

async function getFaceApi(): Promise<typeof FaceApiType> {
    if (!faceApiPromise) {
        faceApiPromise = import('@vladmandic/face-api');
    }
    return faceApiPromise;
}

export async function ensureFaceModelsLoaded(): Promise<typeof FaceApiType> {
    const faceapi = await getFaceApi();
    if (!modelsLoadedPromise) {
        modelsLoadedPromise = (async () => {
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
                faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
                faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
            ]);
        })();
    }
    await modelsLoadedPromise;
    return faceapi;
}

export interface Point2D {
    x: number;
    y: number;
}

function dist(a: Point2D, b: Point2D): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function computeEyeAspectRatio(eye: Point2D[]): number {
    if (eye.length < 6) return 0.3;
    const v1 = dist(eye[1], eye[5]);
    const v2 = dist(eye[2], eye[4]);
    const h = dist(eye[0], eye[3]);
    return h > 0 ? (v1 + v2) / (2 * h) : 0.3;
}

export type FrameAnalysisResult =
    | { status: 'no_face' }
    | { status: 'multiple_faces'; count: number }
    | { status: 'too_small' }
    | {
        status: 'ok';
        descriptor: number[] | null;
        ear: number;
        noseYawRatio: number;
        centerX: number;
        centerY: number;
    };

export async function analyzeFaceFrame(
    videoEl: HTMLVideoElement,
    includeDescriptor = true
): Promise<FrameAnalysisResult> {
    if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
        return { status: 'no_face' };
    }

    const faceapi = await ensureFaceModelsLoaded();
    const detectorOpts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.65 });

    const baseTask = faceapi
        .detectAllFaces(videoEl, detectorOpts)
        .withFaceLandmarks();

    const detections = includeDescriptor
        ? await baseTask.withFaceDescriptors()
        : await baseTask;

    if (detections.length === 0) {
        return { status: 'no_face' };
    }

    if (detections.length > 1) {
        return { status: 'multiple_faces', count: detections.length };
    }

    const det = detections[0];
    if (det.detection.score < 0.65) {
        return { status: 'no_face' };
    }
    const box = det.detection.box;
    if (box.width < videoEl.videoWidth * 0.20) {
        return { status: 'too_small' };
    }

    const pts = det.landmarks.positions;
    const leftEye = pts.slice(36, 42);
    const rightEye = pts.slice(42, 48);
    const ear = (computeEyeAspectRatio(leftEye) + computeEyeAspectRatio(rightEye)) / 2;

    const jawLeft = pts[0];
    const jawRight = pts[16];
    const noseTip = pts[30];
    const jawWidth = Math.max(1, jawRight.x - jawLeft.x);
    const noseYawRatio = (noseTip.x - jawLeft.x) / jawWidth;

    const descriptor =
        includeDescriptor && 'descriptor' in det
            ? Array.from((det as { descriptor: Float32Array }).descriptor)
            : null;

    return {
        status: 'ok',
        descriptor,
        ear,
        noseYawRatio,
        centerX: box.x + box.width / 2,
        centerY: box.y + box.height / 2,
    };
}

export function isValidClientDescriptor(vector: number[]): boolean {
    if (!Array.isArray(vector) || vector.length !== 128) return false;
    let normSq = 0;
    for (const val of vector) {
        if (typeof val !== 'number' || !Number.isFinite(val) || Math.abs(val) > 5) {
            return false;
        }
        normSq += val * val;
    }
    return Math.sqrt(normSq) >= 0.1;
}

export function averageDescriptors(vectors: number[][]): number[] {
    if (vectors.length === 0) return [];
    const dim = vectors[0].length;
    if (dim !== 128) return [];
    const avg = new Array<number>(dim).fill(0);
    for (const vec of vectors) {
        if (!isValidClientDescriptor(vec)) return [];
        for (let i = 0; i < dim; i++) {
            avg[i] += vec[i];
        }
    }
    for (let i = 0; i < dim; i++) {
        avg[i] /= vectors.length;
    }
    return isValidClientDescriptor(avg) ? avg : [];
}

export function areDescriptorsConsistent(vectors: number[][], maxSpread = 0.26): boolean {
    if (vectors.length < 2) return true;
    const base = vectors[0];
    for (let k = 1; k < vectors.length; k++) {
        const cur = vectors[k];
        if (cur.length !== base.length) return false;
        let sq = 0;
        for (let i = 0; i < base.length; i++) {
            const d = cur[i] - base[i];
            sq += d * d;
        }
        if (Math.sqrt(sq) > maxSpread) {
            return false;
        }
    }
    return true;
}
