'use client';

import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { StateBlock } from '@/components/ui/state-block';
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { apiGet, apiGetBlob, apiPost, apiUpload } from '@/lib/api';
import { hasRole } from '@/lib/auth';

type BackupScope = 'LOCAL' | 'CLOUD';
type BackupTarget = 'LOCAL' | 'CLOUD' | 'BOTH';
type BackupSourceScope = BackupScope | 'UPLOAD';

type BackupFileInfo = {
  scope: BackupScope;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  encrypted: boolean;
};

type BackupStatusResponse = {
  local: {
    directory: string;
    writable: boolean;
  };
  cloud: {
    configured: boolean;
    writable: boolean;
    directory: string | null;
    error?: string;
  };
  security?: {
    encryptionConfigured?: boolean;
    restorePasswordConfigured?: boolean;
  };
};

type UpdateCloudDirectoryResponse = {
  ok: boolean;
  configured: boolean;
  writable: boolean;
  directory: string | null;
  error?: string;
};

type BackupListResponse = {
  localBackups: BackupFileInfo[];
  cloudBackups: BackupFileInfo[];
};

type CreateBackupResponse = {
  ok: boolean;
  fileName: string;
  target: BackupTarget;
  localCreated: boolean;
  cloudCreated: boolean;
  createdAt: string;
};

type RestoreBackupResponse = {
  ok: boolean;
  source: {
    scope: BackupSourceScope;
    fileName: string;
    backupCreatedAt: string | null;
    encrypted?: boolean;
  };
  restoredAt: string;
  restoredBy: string | null;
  tableCount: number;
  rowsInserted: number;
  tableRows: Record<string, number>;
  skippedTables: string[];
};

type StatusMessage = {
  tone: 'success' | 'danger';
  text: string;
};

const RESTORE_CONFIRMATION_TEXT = 'RESTORE';

const targetLabels: Record<BackupTarget, string> = {
  LOCAL: 'محلية',
  CLOUD: 'سحابية',
  BOTH: 'محلية + سحابية',
};

const scopeLabels: Record<BackupScope, string> = {
  LOCAL: 'محلي',
  CLOUD: 'سحابي',
};

export default function BackupsPage() {
  const router = useRouter();
  const isAdmin = useMemo(() => hasRole('ADMIN'), []);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingTarget, setCreatingTarget] = useState<BackupTarget | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [uploadingRestore, setUploadingRestore] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [cloudDirectoryInput, setCloudDirectoryInput] = useState('');
  const [savingCloudDirectory, setSavingCloudDirectory] = useState(false);

  const [status, setStatus] = useState<BackupStatusResponse | null>(null);
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [message, setMessage] = useState<StatusMessage | null>(null);

  const cloudReady = status?.cloud.configured && status.cloud.writable;

  useEffect(() => {
    if (!isAdmin) {
      return;
    }

    void loadAll();
  }, [isAdmin]);

  useEffect(() => {
    if (message?.tone !== 'success') return;

    const timeoutId = window.setTimeout(() => {
      setMessage((current) => (current?.tone === 'success' ? null : current));
    }, 5000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [message]);

  useEffect(() => {
    setCloudDirectoryInput(status?.cloud.directory ?? '');
  }, [status?.cloud.directory]);

  async function loadAll(showRefreshing = false) {
    if (showRefreshing) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const [statusResponse, listResponse] = await Promise.all([
        apiGet<BackupStatusResponse>('/backups/status'),
        apiGet<BackupListResponse>('/backups'),
      ]);

      setStatus(statusResponse);
      setBackups(
        sortBackups([
          ...(listResponse.localBackups ?? []),
          ...(listResponse.cloudBackups ?? []),
        ]),
      );
      setMessage(null);
      return true;
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: extractErrorMessage(error, 'تعذر تحميل حالة النسخ الاحتياطي.'),
      });
      return false;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function handleCreateBackup(target: BackupTarget) {
    setCreatingTarget(target);
    setMessage(null);

    try {
      const response = await apiPost<CreateBackupResponse>('/backups', { target });
      await loadAll(true);
      setMessage({
        tone: 'success',
        text: `تم إنشاء نسخة ${targetLabels[target]} بنجاح: ${response.fileName}`,
      });
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: extractErrorMessage(error, 'تعذر إنشاء النسخة الاحتياطية.'),
      });
    } finally {
      setCreatingTarget(null);
    }
  }

  async function handleSaveCloudDirectory(nextDirectory = cloudDirectoryInput) {
    setSavingCloudDirectory(true);
    setMessage(null);

    try {
      const response = await apiPost<UpdateCloudDirectoryResponse>('/backups/cloud-directory', {
        directory: nextDirectory.trim(),
      });
      await loadAll(true);
      setMessage({
        tone: 'success',
        text: response.directory
          ? `تم حفظ مسار النسخ السحابية: ${response.directory}`
          : 'تمت إعادة مسار النسخ السحابية إلى الإعداد الافتراضي.',
      });
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: extractErrorMessage(error, 'تعذر حفظ مسار النسخ السحابية.'),
      });
    } finally {
      setSavingCloudDirectory(false);
    }
  }

  async function handleDownload(backup: BackupFileInfo) {
    const key = `${backup.scope}:${backup.fileName}`;
    setDownloadingKey(key);
    setMessage(null);

    try {
      const blob = await apiGetBlob(
        `/backups/download?scope=${backup.scope}&fileName=${encodeURIComponent(backup.fileName)}`,
      );
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = backup.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      setMessage({
        tone: 'success',
        text: `تم تنزيل النسخة: ${backup.fileName}`,
      });
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: extractErrorMessage(error, 'تعذر تنزيل النسخة الاحتياطية.'),
      });
    } finally {
      setDownloadingKey(null);
    }
  }

  async function handleRestoreFromBackup(backup: BackupFileInfo) {
    const normalizedRestorePassword = restorePassword.trim();
    if (!normalizedRestorePassword) {
      setMessage({
        tone: 'danger',
        text: 'أدخل كلمة سر الاستعادة قبل تنفيذ العملية.',
      });
      return;
    }

    const confirmationText = askForRestoreConfirmation(`النسخة ${backup.fileName}`);
    if (!confirmationText) {
      return;
    }

    const key = `${backup.scope}:${backup.fileName}`;
    setRestoringKey(key);
    setMessage(null);

    try {
      const response = await apiPost<RestoreBackupResponse>('/backups/restore', {
        scope: backup.scope,
        fileName: backup.fileName,
        confirmationText,
        restorePassword: normalizedRestorePassword,
      });
      await loadAll(true);
      setMessage({
        tone: 'success',
        text: buildRestoreSuccessText(response),
      });
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: extractErrorMessage(error, 'تعذر تنفيذ الاستعادة من النسخة المحددة.'),
      });
    } finally {
      setRestoringKey(null);
    }
  }

  function handleRestoreFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setRestoreFile(file);
  }

  async function handleRestoreFromUploadedFile() {
    if (!restoreFile) {
      setMessage({
        tone: 'danger',
        text: 'اختر ملف نسخة احتياطية بصيغة JSON قبل تنفيذ الاستعادة.',
      });
      return;
    }

    const normalizedRestorePassword = restorePassword.trim();
    if (!normalizedRestorePassword) {
      setMessage({
        tone: 'danger',
        text: 'أدخل كلمة سر الاستعادة قبل تنفيذ العملية.',
      });
      return;
    }

    const confirmationText = askForRestoreConfirmation(`الملف ${restoreFile.name}`);
    if (!confirmationText) {
      return;
    }

    setUploadingRestore(true);
    setMessage(null);

    try {
      const formData = new FormData();
      formData.append('file', restoreFile);
      formData.append('confirmationText', confirmationText);
      formData.append('restorePassword', normalizedRestorePassword);

      const response = await apiUpload<RestoreBackupResponse>('/backups/restore-upload', formData);
      await loadAll(true);
      setMessage({
        tone: 'success',
        text: buildRestoreSuccessText(response),
      });

      setRestoreFile(null);
      if (restoreFileInputRef.current) {
        restoreFileInputRef.current.value = '';
      }
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: extractErrorMessage(error, 'تعذر تنفيذ الاستعادة من الملف المرفوع.'),
      });
    } finally {
      setUploadingRestore(false);
    }
  }

  function askForRestoreConfirmation(sourceLabel: string) {
    const typedConfirmation = window.prompt(
      `سيتم حذف البيانات الحالية واستبدالها من ${sourceLabel}.\nاكتب ${RESTORE_CONFIRMATION_TEXT} للتأكيد:`,
    );

    if (typedConfirmation === null) {
      return null;
    }

    const normalized = typedConfirmation.trim().toUpperCase();
    if (normalized !== RESTORE_CONFIRMATION_TEXT) {
      setMessage({
        tone: 'danger',
        text: 'لم تتم الاستعادة: كلمة التأكيد غير صحيحة.',
      });
      return null;
    }

    return normalized;
  }

  if (!isAdmin) {
    return (
      <AppShell title="النسخ الاحتياطي والسحابي" subtitle="هذه الصفحة متاحة للإدارة فقط.">
        <Card>
          <CardHeader>
            <CardTitle>غير مصرح</CardTitle>
            <CardDescription>يمكن الوصول إلى إعدادات النسخ الاحتياطي من حساب إداري فقط.</CardDescription>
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
      title="النسخ الاحتياطي والسحابي"
      subtitle="إدارة النسخ المحلية والسحابية واستعادة البيانات عند الحاجة."
    >
      <div className="space-y-4">
        {loading ? (
          <StateBlock
            title="جارٍ تحميل بيانات النسخ الاحتياطي"
            description="يتم الآن قراءة حالة التخزين المحلي والسحابي."
          />
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle>حالة التخزين</CardTitle>
                <CardDescription>تحقق سريع من مسارات الكتابة المحلية والسحابية.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-3">
                <div className="rounded-2xl border border-border bg-background/40 px-4 py-3 text-sm">
                  <p className="font-bold text-foreground">التخزين المحلي</p>
                  <p className="mt-2 break-all text-muted">{status?.local.directory ?? '-'}</p>
                  <p className={`mt-2 font-semibold ${status?.local.writable ? 'text-success' : 'text-danger'}`}>
                    {status?.local.writable ? 'جاهز للكتابة' : 'غير قابل للكتابة'}
                  </p>
                </div>

                <div className="rounded-2xl border border-border bg-background/40 px-4 py-3 text-sm">
                  <p className="font-bold text-foreground">التخزين السحابي</p>
                  <p className="mt-2 break-all text-muted">{status?.cloud.directory ?? 'غير مهيأ بعد'}</p>
                  <p className={`mt-2 font-semibold ${cloudReady ? 'text-success' : 'text-danger'}`}>
                    {cloudReady ? 'جاهز للكتابة' : 'غير جاهز'}
                  </p>
                  {status?.cloud.error ? <p className="mt-1 text-danger">{status.cloud.error}</p> : null}
                </div>

                <div className="rounded-2xl border border-border bg-background/40 px-4 py-3 text-sm">
                  <p className="font-bold text-foreground">أمن النسخ الاحتياطي</p>
                  <p
                    className={`mt-2 font-semibold ${
                      status?.security?.encryptionConfigured ? 'text-success' : 'text-danger'
                    }`}
                  >
                    {status?.security?.encryptionConfigured ? 'التشفير مفعّل' : 'التشفير غير مفعّل'}
                  </p>
                  <p
                    className={`mt-1 font-semibold ${
                      status?.security?.restorePasswordConfigured ? 'text-success' : 'text-danger'
                    }`}
                  >
                    {status?.security?.restorePasswordConfigured
                      ? 'كلمة استعادة مفعّلة'
                      : 'كلمة الاستعادة غير مضبوطة'}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>إجراءات النسخ</CardTitle>
                <CardDescription>احفظ مسار Google Drive مرة واحدة، ثم ستُكتب النسخ السحابية إليه مباشرة.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-2xl border border-border bg-background/40 px-4 py-4">
                  <p className="text-sm font-bold text-foreground">مسار النسخ السحابية الثابت</p>
                  <p className="mt-1 text-sm text-muted">
                    ضع هنا مجلد Google Drive الذي تريد حفظ كل النسخ السحابية داخله دائمًا.
                  </p>
                  <Input
                    value={cloudDirectoryInput}
                    onChange={(event) => setCloudDirectoryInput(event.target.value)}
                    placeholder="مثال: C:\\Users\\اسمك\\My Drive\\Al Sahih Accounting Backups"
                    className="mt-3"
                    dir="ltr"
                  />
                  <div className="mt-3 flex flex-wrap gap-3">
                    <Button loading={savingCloudDirectory} onClick={() => void handleSaveCloudDirectory()}>
                      حفظ مسار الدرايف
                    </Button>
                    <Button
                      variant="outline"
                      loading={savingCloudDirectory}
                      onClick={() => {
                        setCloudDirectoryInput('');
                        void handleSaveCloudDirectory('');
                      }}
                    >
                      رجوع للافتراضي
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button loading={creatingTarget === 'LOCAL'} onClick={() => void handleCreateBackup('LOCAL')}>
                    إنشاء نسخة محلية
                  </Button>

                  <Button
                    variant="outline"
                    loading={creatingTarget === 'CLOUD'}
                    disabled={!cloudReady}
                    onClick={() => void handleCreateBackup('CLOUD')}
                  >
                    إنشاء نسخة سحابية
                  </Button>

                  <Button
                    variant="secondary"
                    loading={creatingTarget === 'BOTH'}
                    disabled={!cloudReady}
                    onClick={() => void handleCreateBackup('BOTH')}
                  >
                    إنشاء نسخة مزدوجة
                  </Button>

                  <Button variant="ghost" loading={refreshing} onClick={() => void loadAll(true)}>
                    تحديث القائمة
                  </Button>
                </div>

                <div className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
                  الاستعادة ستمسح البيانات الحالية وتعيدها كما كانت داخل النسخة المحددة.
                </div>

                <div className="rounded-2xl border border-border bg-background/40 px-4 py-4">
                  <p className="text-sm font-bold text-foreground">استعادة من ملف محفوظ على جهازك</p>
                  <p className="mt-1 text-sm text-muted">
                    اختر ملف JSON للنسخة الاحتياطية، ثم اضغط استعادة.
                  </p>

                  <Input
                    type="password"
                    value={restorePassword}
                    onChange={(event) => setRestorePassword(event.target.value)}
                    placeholder="أدخل كلمة سر الاستعادة"
                    className="mt-3 max-w-md"
                    autoComplete="current-password"
                  />

                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <input
                      ref={restoreFileInputRef}
                      type="file"
                      accept=".json,application/json,text/json,text/plain"
                      onChange={handleRestoreFileChange}
                      className="block w-full max-w-md rounded-xl border border-border bg-panel px-3 py-2 text-sm text-foreground file:me-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
                    />
                    <Button
                      variant="danger"
                      loading={uploadingRestore}
                      disabled={!restoreFile}
                      onClick={() => void handleRestoreFromUploadedFile()}
                    >
                      استعادة من الملف
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>أرشيف النسخ</CardTitle>
                <CardDescription>يمكنك تنزيل أي نسخة أو استعادتها مباشرة.</CardDescription>
              </CardHeader>
              <CardContent>
                {backups.length === 0 ? (
                  <StateBlock
                    title="لا توجد نسخ حتى الآن"
                    description="أنشئ أول نسخة احتياطية من القسم أعلاه لتظهر هنا."
                  />
                ) : (
                  <TableWrapper>
                    <Table>
                      <THead>
                        <TR>
                          <TH>الموقع</TH>
                          <TH>اسم الملف</TH>
                          <TH>التشفير</TH>
                          <TH>الحجم</TH>
                          <TH>آخر تحديث</TH>
                          <TH>الإجراءات</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {backups.map((backup) => {
                          const key = `${backup.scope}:${backup.fileName}`;
                          return (
                            <TR key={key}>
                              <TD>{scopeLabels[backup.scope]}</TD>
                              <TD className="font-mono text-xs sm:text-sm">{backup.fileName}</TD>
                              <TD>{backup.encrypted ? 'مشفّر' : 'غير مشفّر'}</TD>
                              <TD>{formatBytes(backup.sizeBytes)}</TD>
                              <TD>{formatDateTime(backup.updatedAt)}</TD>
                              <TD>
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    loading={downloadingKey === key}
                                    onClick={() => void handleDownload(backup)}
                                  >
                                    تنزيل
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    loading={restoringKey === key}
                                    onClick={() => void handleRestoreFromBackup(backup)}
                                  >
                                    استعادة
                                  </Button>
                                </div>
                              </TD>
                            </TR>
                          );
                        })}
                      </TBody>
                    </Table>
                  </TableWrapper>
                )}
              </CardContent>
            </Card>
          </>
        )}

        {message ? (
          <StateBlock
            tone={message.tone === 'success' ? 'success' : 'danger'}
            title={message.tone === 'success' ? 'تمت العملية' : 'تعذر التنفيذ'}
            description={message.text}
          />
        ) : null}
      </div>
    </AppShell>
  );
}

function sortBackups(backups: BackupFileInfo[]) {
  return backups.sort((a, b) => {
    if (a.updatedAt === b.updatedAt) return 0;
    return a.updatedAt < b.updatedAt ? 1 : -1;
  });
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }

  return new Intl.DateTimeFormat('ar-SY', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '-';
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function buildRestoreSuccessText(response: RestoreBackupResponse) {
  const scopeLabel =
    response.source.scope === 'UPLOAD'
      ? 'ملف مرفوع'
      : response.source.scope === 'LOCAL'
        ? 'نسخة محلية'
        : 'نسخة سحابية';

  return `تمت الاستعادة بنجاح من ${scopeLabel}: ${response.source.fileName} (السجلات المستعادة: ${response.rowsInserted}).`;
}

function extractErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error) || !error.message) {
    return fallback;
  }

  const trimmed = error.message.trim();
  if (!trimmed) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(trimmed) as { message?: string | string[] };
    const parsedMessage = parsed.message;
    if (Array.isArray(parsedMessage)) {
      return parsedMessage.join('، ');
    }

    if (typeof parsedMessage === 'string' && parsedMessage.trim()) {
      return parsedMessage;
    }
  } catch {
    // Keep original error text.
  }

  return trimmed;
}

