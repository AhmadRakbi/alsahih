'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { AuthResponse } from '@shared/auth/contracts';
import { detectClientPlatform } from '@shared/auth/session';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiPost, probeBackend } from '@/lib/api';
import { storeAuthSession } from '@/lib/auth-session';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'ok' | 'error'>('checking');

  useEffect(() => {
    let active = true;

    async function checkBackendStatus() {
      const isOnline = await probeBackend();
      if (!active) return;
      setBackendStatus(isOnline ? 'ok' : 'error');
    }

    void checkBackendStatus();

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (!username.trim() || !password.trim()) {
      setError('اسم المستخدم وكلمة المرور مطلوبان.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const response = await apiPost<AuthResponse>(
        '/auth/login',
        {
          username,
          password,
          clientPlatform: detectClientPlatform(typeof navigator === 'undefined' ? undefined : navigator.userAgent),
          clientName: typeof navigator === 'undefined' ? 'Web App' : navigator.userAgent.slice(0, 150),
        },
      );

      if (response?.accessToken) {
        storeAuthSession({
          accessToken: response.accessToken,
          refreshToken: response.refreshToken,
          sessionId: response.sessionId,
          user: response.user,
        });
      }

      router.push('/dashboard');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const isAuthError = /unauthorized|invalid credentials|401/i.test(message);

      if (isAuthError) {
        setError(
          'فشل تسجيل الدخول: تحقق من اسم المستخدم وكلمة المرور، وتأكد من Caps Lock / Num Lock ولغة لوحة المفاتيح.',
        );
      } else {
        setError('تعذر الاتصال بالخادم حاليًا. تأكد أن backend يعمل ثم أعد المحاولة.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,#f6ead4,transparent_35%),linear-gradient(180deg,#f7f3ea_0%,#efe6d6_100%)] px-4">
      <Card className="w-full max-w-md rounded-3xl">
        <CardHeader className="text-center">
          <p className="text-sm font-bold tracking-wide text-accent">WAREHOUSE OPS</p>
          <CardTitle className="mt-2 text-2xl">تسجيل الدخول</CardTitle>
          <CardDescription>أدخل بياناتك للوصول إلى الواجهة الأساسية للنظام.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            {backendStatus !== 'checking' ? (
              <div
                className={`rounded-2xl border px-4 py-3 text-sm ${
                  backendStatus === 'ok'
                    ? 'border-success/30 bg-success/10 text-success'
                    : 'border-danger/30 bg-danger/10 text-danger'
                }`}
              >
                {backendStatus === 'ok'
                  ? 'الاتصال بالخادم يعمل بشكل طبيعي.'
                  : 'تعذر الاتصال بالخادم. تأكد من تشغيل backend.'}
              </div>
            ) : null}

            <label className="block space-y-2">
              <span className="text-sm font-medium text-foreground">اسم المستخدم</span>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium text-foreground">كلمة المرور</span>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            {error ? (
              <div className="rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                {error}
              </div>
            ) : null}

            <Button type="submit" className="w-full" size="lg" loading={loading}>
              دخول
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
