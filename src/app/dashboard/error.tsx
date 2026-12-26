'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from '@/app/components/Icons';

export default function DashboardError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('Admin dashboard render error:', error);
    }, [error]);

    return (
        <div className="page-container">
            <div className="container" style={{ maxWidth: 560 }}>
                <div className="glass-card" style={{ textAlign: 'center', padding: 32 }}>
                    <div style={{ color: 'var(--accent-danger)', marginBottom: 12 }}>
                        <AlertTriangle size={30} />
                    </div>
                    <h2 style={{ marginBottom: 8 }}>Unable to render dashboard</h2>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: 20 }}>
                        {error?.message || 'A client or cache error occurred while loading the admin dashboard.'}
                    </p>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => {
                                reset();
                                window.location.reload();
                            }}
                        >
                            <RefreshCw size={15} />
                            Reload Dashboard
                        </button>
                        <Link href="/login" className="btn btn-secondary">
                            Back to Login
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
