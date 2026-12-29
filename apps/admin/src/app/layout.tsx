import type { Metadata } from 'next';
import { GlobalUploadManager } from '@/components/global-upload-manager';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pranavone | Official EdTech Admin Dashboard',
  description:
    'Official EdTech management platform for Pranavone students, courses, video lessons, push notifications, and app versions.',
  icons: {
    icon: '/logo.png',
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        {children}
        <GlobalUploadManager />
      </body>
    </html>
  );
}
