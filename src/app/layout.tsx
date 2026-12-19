import type { Metadata } from 'next';
import Providers from './providers';
import './globals.css';

export const metadata: Metadata = {
    title: 'AttendX — Student & Faculty Attendance Platform',
    description: 'Integrated QR attendance management system with student portal, live verification, and analytics.',
    keywords: ['attendance', 'QR code', 'student portal', 'education', 'analytics'],
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" data-theme="dark">
            <head>
                <link
                    rel="stylesheet"
                    href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
                />
                <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='6' fill='%231E3888'/><path d='M9 16l4 4 10-10' stroke='%23DDF8E8' stroke-width='3' stroke-linecap='round' stroke-linejoin='round' fill='none'/></svg>" />
            </head>
            <body>
                <Providers>
                    {children}
                </Providers>
            </body>
        </html>
    );
}
