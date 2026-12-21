import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'attendx_student_token';
const DEVICE_KEY = 'attendx_mobile_device_id';

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/$/, '');
export const SECURE_API_URL = (process.env.EXPO_PUBLIC_SECURE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

export async function getStoredToken(): Promise<string | null> {
    return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setStoredToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearStoredToken(): Promise<void> {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function getOrCreateDeviceId(): Promise<string> {
    let existing = await SecureStore.getItemAsync(DEVICE_KEY);
    if (!existing || existing.length < 8) {
        existing = `mob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
        await SecureStore.setItemAsync(DEVICE_KEY, existing);
    }
    return existing;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
    const token = await getStoredToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> | undefined),
    };
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.error || data.message || `Request failed (${res.status})`);
    }
    return data as T;
}
