'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { GoogleOAuthProvider } from '@react-oauth/google';

type Theme = 'dark' | 'light';

interface ThemeContextValue {
    theme: Theme;
    setTheme: (theme: Theme) => void;
    toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
    theme: 'dark',
    setTheme: () => {},
    toggleTheme: () => {},
});

export function useTheme() {
    return useContext(ThemeContext);
}

export default function Providers({ children }: { children: React.ReactNode }) {
    const [theme, setThemeState] = useState<Theme>('dark');

    useEffect(() => {
        try {
            const saved = window.localStorage.getItem('attendx-theme');
            if (saved === 'light' || saved === 'dark') {
                setThemeState(saved);
                document.documentElement.setAttribute('data-theme', saved);
            } else {
                document.documentElement.setAttribute('data-theme', 'dark');
            }
        } catch {
            document.documentElement.setAttribute('data-theme', 'dark');
        }
    }, []);

    const setTheme = (next: Theme) => {
        setThemeState(next);
        document.documentElement.setAttribute('data-theme', next);
        try {
            window.localStorage.setItem('attendx-theme', next);
        } catch { /* ignore storage errors */ }
    };

    const toggleTheme = () => {
        setTheme(theme === 'dark' ? 'light' : 'dark');
    };

    return (
        <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
            <GoogleOAuthProvider clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ''}>
                {children}
            </GoogleOAuthProvider>
        </ThemeContext.Provider>
    );
}
