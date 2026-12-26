import React from 'react';
import { redirect } from 'next/navigation';
import Navbar from '@/app/components/Navbar';
import { getAuthUser } from '@/lib/auth';

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const user = await getAuthUser();
    if (!user) {
        redirect('/login');
    }
    if (user.role !== 'admin') {
        redirect('/teacher/dashboard');
    }

    return (
        <div className="dashboard-root-layout">
            <Navbar variant="dashboard" />
            {children}
        </div>
    );
}
