import './globals.css';

import { AUTH_STORAGE_KEYS } from '@shared/auth/session';
import type { Metadata } from 'next';
import { ReactNode } from 'react';

import { DesktopInputFocusGuard } from '@/components/runtime/desktop-input-focus-guard';
import { DesktopNativeDialogGuard } from '@/components/runtime/desktop-native-dialog-guard';

const runtimeApiUrl =
  process.env.APP_API_URL?.trim() ||
  process.env.NEXT_PUBLIC_API_URL?.trim() ||
  'http://localhost:3000/api';
const normalizedRuntimeApiUrl = runtimeApiUrl.replace(/\/+$/, '');
const authStorageKeys = AUTH_STORAGE_KEYS;

export const metadata: Metadata = {
  title: 'نظام المحاسبة والتوزيع',
  description: 'واجهة تشغيلية أساسية لإدارة المحاسبة والتوزيع',
};

export const dynamic = 'force-dynamic';

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <DesktopInputFocusGuard />
        <DesktopNativeDialogGuard />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                try {
                  var runtimeConfig = window.__APP_RUNTIME_CONFIG__ || {};
                  runtimeConfig.apiUrl = ${JSON.stringify(normalizedRuntimeApiUrl)};
                  window.__APP_RUNTIME_CONFIG__ = runtimeConfig;
                  localStorage.setItem('__app_runtime_api_url__', runtimeConfig.apiUrl);
                } catch (error) {}

                try {
                  var storedTheme = localStorage.getItem('theme-preference');
                  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                  var theme = storedTheme || (prefersDark ? 'dark' : 'light');
                  document.documentElement.classList.toggle('dark', theme === 'dark');
                } catch (error) {}
              })();
            `,
          }}
        />
        {children}
      </body>
    </html>
  );
}
