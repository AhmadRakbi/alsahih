'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiPost } from '@/lib/api';
import { hasRole } from '@/lib/auth';

type ResetMode = 'TRANSACTIONS_ONLY' | 'FULL_DEMO_RESET';

type ResetResult = {
  ok: boolean;
  mode: ResetMode;
  deleted?: Record<string, number>;
  masterDeleted?: Record<string, number>;
  attachmentFiles?: {
    scanned: number;
    removed: number;
    alreadyMissing: number;
    skippedUnsafe: number;
  };
};

const CONFIRMATION_TEXT = 'RESET';

export default function SystemResetPage() {
  const router = useRouter();
  const isAdmin = useMemo(() => hasRole('ADMIN'), []);
  const [selectedMode, setSelectedMode] = useState<ResetMode>('TRANSACTIONS_ONLY');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [countdown, setCountdown] = useState(10);
  const [confirmationText, setConfirmationText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResetResult | null>(null);

  useEffect(() => {
    if (!dialogOpen) {
      setCountdown(10);
      setConfirmationText('');
      return;
    }

    const timer = window.setInterval(() => {
      setCountdown((current) => {
        if (current <= 1) {
          window.clearInterval(timer);
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [dialogOpen]);

  async function handleConfirmReset() {
    try {
      setLoading(true);
      setError(null);
      const response = await apiPost<ResetResult>('/system-reset', {
        mode: selectedMode,
        confirmationText,
      });
      setResult(response);
      setDialogOpen(false);
    } catch (caughtError) {
      setError(extractApiErrorMessage(caughtError, 'تعذر تنفيذ عملية التصفير.'));
    } finally {
      setLoading(false);
    }
  }

  if (!isAdmin) {
    return (
      <AppShell title="إدارة التصفير" subtitle="هذه الصفحة محجوزة للإدارة فقط.">
        <Card>
          <CardHeader>
            <CardTitle>غير مصرح</CardTitle>
            <CardDescription>هذه الأداة الحساسة متاحة للمستخدم الإداري فقط.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => router.push('/dashboard')}>
              العودة إلى لوحة التحكم
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="إدارة التصفير"
      subtitle="أداة إدارية حساسة لإعادة تهيئة البيانات بعد تأكيد زمني ونصي واضح."
    >
      <div className="space-y-6">
        <Card className="border-danger/20">
          <CardHeader>
            <CardTitle>اختر وضع التصفير</CardTitle>
            <CardDescription>
              استخدم هذا الإجراء فقط عند الحاجة إلى إعادة تجربة النظام أو تنظيف البيئة التجريبية.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <button
              type="button"
              onClick={() => setSelectedMode('TRANSACTIONS_ONLY')}
              className={`rounded-2xl border px-4 py-4 text-right transition ${
                selectedMode === 'TRANSACTIONS_ONLY'
                  ? 'border-accent bg-accent-soft/20'
                  : 'border-border bg-panel'
              }`}
            >
              <p className="font-bold text-foreground">تصفير المعاملات فقط</p>
              <p className="mt-2 text-sm text-muted">
                يحذف كل المستندات والحركات والدفاتر والأرصدة الحالية، بما فيها سندات المصاريف وأي معاملات مضافة
                حديثًا، ويُبقي البيانات الأساسية مثل المواد والعملاء والسيارات والمستخدمين.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedMode('FULL_DEMO_RESET')}
              className={`rounded-2xl border px-4 py-4 text-right transition ${
                selectedMode === 'FULL_DEMO_RESET'
                  ? 'border-danger bg-danger/10'
                  : 'border-border bg-panel'
              }`}
            >
              <p className="font-bold text-foreground">تصفير كامل</p>
              <p className="mt-2 text-sm text-muted">
                يحذف المعاملات ويزيل بيانات التشغيل الأساسية التجريبية، بما فيها طرق الدفع وأسباب الحركات وأنواع
                المستندات، مع الإبقاء على حسابات الدخول والصلاحيات وإعدادات التطبيق.
              </p>
            </button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>قبل التنفيذ</CardTitle>
            <CardDescription>
              يتم تنفيذ التصفير من الـ backend نفسه، لذلك ينعكس على الويب والديسك توب والجوال بعد التحديث.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
              هذا الإجراء غير قابل للتراجع. إذا أغلقت نافذة التأكيد أو خرجت منها، فسيتم إلغاء العملية بالكامل.
            </div>

            {result ? (
              <div className="rounded-2xl border border-border bg-accent-soft/10 px-4 py-4 text-sm text-muted">
                <p className="font-bold text-foreground">تم تنفيذ التصفير بنجاح.</p>
                <p className="mt-2">الوضع: {result.mode === 'TRANSACTIONS_ONLY' ? 'تصفير المعاملات فقط' : 'تصفير كامل'}</p>
                {result.deleted ? (
                  <pre className="mt-3 overflow-auto rounded-xl bg-panel p-3 text-xs text-foreground">
                    {JSON.stringify(result.deleted, null, 2)}
                  </pre>
                ) : null}
                {result.masterDeleted ? (
                  <pre className="mt-3 overflow-auto rounded-xl bg-panel p-3 text-xs text-foreground">
                    {JSON.stringify(result.masterDeleted, null, 2)}
                  </pre>
                ) : null}
                {result.attachmentFiles ? (
                  <pre className="mt-3 overflow-auto rounded-xl bg-panel p-3 text-xs text-foreground">
                    {JSON.stringify(result.attachmentFiles, null, 2)}
                  </pre>
                ) : null}
              </div>
            ) : null}

            {error ? (
              <div className="rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                {error}
              </div>
            ) : null}

            <Button variant="danger" onClick={() => setDialogOpen(true)}>
              فتح نافذة التأكيد
            </Button>
          </CardContent>
        </Card>

        {dialogOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
            <div className="w-full max-w-2xl rounded-3xl border border-danger/20 bg-panel p-6 shadow-2xl">
              <h2 className="text-xl font-bold text-foreground">تأكيد نهائي قبل التصفير</h2>
              <p className="mt-2 text-sm text-muted">
                سيتم تنفيذ: {selectedMode === 'TRANSACTIONS_ONLY' ? 'تصفير المعاملات فقط' : 'تصفير كامل'}.
              </p>

              <div className="mt-4 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                انتظر {countdown} ثانية قبل تفعيل زر التنفيذ. إذا أغلقت هذه النافذة الآن فلن يحدث أي شيء.
              </div>

              <div className="mt-4 space-y-2">
                <label className="block text-sm font-medium text-foreground">
                  اكتب العبارة التالية للتأكيد النهائي: <span className="font-bold">{CONFIRMATION_TEXT}</span>
                </label>
                <Input
                  value={confirmationText}
                  onChange={(event) => setConfirmationText(event.target.value)}
                  placeholder="اكتب RESET هنا"
                />
              </div>

              <div className="mt-6 flex gap-3">
                <Button
                  variant="danger"
                  loading={loading}
                  disabled={countdown > 0 || confirmationText.trim().toUpperCase() !== CONFIRMATION_TEXT}
                  onClick={() => void handleConfirmReset()}
                >
                  تنفيذ التصفير
                </Button>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  إلغاء والرجوع
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}

function extractApiErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error) || !error.message) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(error.message) as {
      message?: string | string[];
      error?: string | { message?: string | string[] };
    };
    const nestedError = typeof parsed.error === 'object' && parsed.error !== null ? parsed.error : null;

    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }

    if (Array.isArray(nestedError?.message) && nestedError.message.length > 0) {
      return nestedError.message.join(' | ');
    }

    if (typeof nestedError?.message === 'string' && nestedError.message.trim()) {
      return nestedError.message;
    }

    if (Array.isArray(parsed.message) && parsed.message.length > 0) {
      return parsed.message.join(' | ');
    }

    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message;
    }
  } catch {
    return error.message;
  }

  return fallback;
}

