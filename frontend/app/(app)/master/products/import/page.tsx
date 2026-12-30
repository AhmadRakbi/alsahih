'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StateBlock } from '@/components/ui/state-block';
import { apiPost } from '@/lib/api';

type ImportResult = {
  imported: number;
  updated: number;
  failed: number;
  createdUnits: number;
  createdCategories: number;
  totalRows: number;
  errors: Array<{ rowNumber: number; message: string }>;
};

const productTemplateRows = [
  ['جلدة عكس', '4500', 'ميكانيك', 'تركي', '5200'],
  ['بوجية', '250', 'كهرباء', 'ياباني', '400'],
  ['فلتر زيت', '1200', 'صيانة', 'صيني', '1700'],
];

export default function ProductImportPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const templateCsv = useMemo(
    () => `\uFEFF${productTemplateRows.map((row) => row.join(',')).join('\n')}\n`,
    [],
  );

  async function handleImport() {
    if (!selectedFile) {
      setError('اختر ملف CSV أولًا قبل الاستيراد.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setResult(null);

      const csvContent = await selectedFile.text();
      const response = await apiPost<ImportResult>('/products/import', { csvContent });
      setResult(response);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'تعذر استيراد الملف من الخادم.');
    } finally {
      setLoading(false);
    }
  }

  function handleDownloadTemplate() {
    const blob = new Blob([templateCsv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'products-import-template.csv';
    anchor.click();
    window.URL.revokeObjectURL(url);
  }

  return (
    <AppShell
      title="استيراد المواد"
      subtitle="تحميل قالب CSV، تعبئته بنفس الترتيب، ثم رفعه لاستيراد المواد دفعة واحدة."
    >
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>قبل الاستيراد</CardTitle>
            <CardDescription>يمكنك تعبئة اسم المادة وسعر الشراء فقط، أو إضافة صنف المادة والمنشأ وسعر البيع أيضًا إذا رغبت، بدون أي رأس أعمدة.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted">
            <p>1. افتح ملف Excel جديد، واجعل البيانات في عمودين فقط بجانب بعضهما.</p>
            <p>2. الترتيب المتاح هو: <strong>A</strong> اسم المادة، <strong>B</strong> سعر الشراء، <strong>C</strong> صنف المادة، <strong>D</strong> المنشأ، <strong>E</strong> سعر البيع.</p>
            <p>3. حتى لو كان Excel عندك من اليمين إلى اليسار مثل الصورة، النظام سيفهم الملف سواء كان الاسم يمين والسعر يسار أو العكس.</p>
            <p>4. <strong>الإلزامي فقط</strong> هو: اسم المادة وسعر الشراء.</p>
            <p>5. صنف المادة والمنشأ وسعر البيع حقول اختيارية ويمكن تركها فارغة.</p>
            <p>6. النظام سيولد <strong>كود المادة تلقائيًا</strong>، لذلك لا تكتب أكواد نهائيًا.</p>
            <p>7. إذا وجد مادة بنفس الاسم فسيحدّثها بدل إنشاء سجل مكرر.</p>
            <p>8. بعد الانتهاء احفظ الملف من Excel بصيغة <strong>CSV UTF-8</strong> ثم ارفعه هنا.</p>
            <div className="overflow-hidden rounded-2xl border border-border bg-panel">
              <div className="grid grid-cols-5 border-b border-border bg-accent-soft/20 text-center font-semibold text-foreground">
                <div className="border-s border-border px-4 py-3">A - اسم المادة</div>
                <div className="border-s border-border px-4 py-3">B - سعر الشراء</div>
                <div className="border-s border-border px-4 py-3">C - صنف المادة</div>
                <div className="border-s border-border px-4 py-3">D - المنشأ</div>
                <div className="px-4 py-3">E - سعر البيع</div>
              </div>
              {productTemplateRows.map((row) => (
                <div key={`${row[0]}-${row[1]}-${row[2]}-${row[3]}-${row[4]}`} className="grid grid-cols-5 border-b border-border/70 text-center last:border-b-0">
                  <div className="border-s border-border px-4 py-3">{row[0]}</div>
                  <div className="border-s border-border px-4 py-3">{row[1]}</div>
                  <div className="border-s border-border px-4 py-3">{row[2]}</div>
                  <div className="border-s border-border px-4 py-3">{row[3]}</div>
                  <div className="px-4 py-3">{row[4]}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button variant="outline" onClick={handleDownloadTemplate}>
                تحميل قالب المواد
              </Button>
              <Link href="/master/products">
                <Button variant="ghost">العودة إلى المواد</Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>رفع الملف والاستيراد</CardTitle>
            <CardDescription>ارفع ملف CSV بالترتيب: اسم المادة، سعر الشراء، صنف المادة، المنشأ، سعر البيع. الإلزامي فقط الاسم وسعر الشراء.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block space-y-2 text-sm">
              <span className="font-medium text-foreground">ملف CSV</span>
              <input
                className="block w-full rounded-xl border border-border bg-panel px-4 py-3 text-sm text-foreground file:me-4 file:rounded-lg file:border-0 file:bg-accent-soft file:px-3 file:py-2 file:text-sm file:font-medium file:text-accent"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
              />
            </label>

            {selectedFile ? (
              <div className="rounded-xl border border-border bg-accent-soft/20 px-4 py-3 text-sm">
                الملف المختار: {selectedFile.name}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button onClick={handleImport} loading={loading}>
                استيراد المواد الآن
              </Button>
              <Button variant="outline" onClick={handleDownloadTemplate}>
                إعادة تحميل القالب
              </Button>
            </div>
          </CardContent>
        </Card>

        {error ? <StateBlock title="تعذر الاستيراد" description={error} tone="danger" /> : null}

        {result ? (
          <Card>
            <CardHeader>
              <CardTitle>نتيجة الاستيراد</CardTitle>
              <CardDescription>ملخص سريع لما تمت إضافته أو تحديثه أثناء الاستيراد.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
                <SummaryItem label="إجمالي السطور" value={String(result.totalRows)} />
                <SummaryItem label="أضيفت" value={String(result.imported)} />
                <SummaryItem label="تحدثت" value={String(result.updated)} />
                <SummaryItem label="فشلت" value={String(result.failed)} />
                <SummaryItem label="وحدات جديدة" value={String(result.createdUnits)} />
                <SummaryItem label="فئات جديدة" value={String(result.createdCategories)} />
              </div>

              {result.errors.length > 0 ? (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">الأسطر التي تحتاج مراجعة</h3>
                  <div className="space-y-2 rounded-2xl border border-danger/20 bg-danger/5 p-4 text-sm">
                    {result.errors.slice(0, 20).map((item) => (
                      <div key={`${item.rowNumber}-${item.message}`} className="rounded-xl border border-danger/15 bg-panel px-3 py-2">
                        السطر {item.rowNumber}: {item.message}
                      </div>
                    ))}
                    {result.errors.length > 20 ? (
                      <div className="text-muted">تم عرض أول 20 خطأ فقط لتبقى الصفحة واضحة.</div>
                    ) : null}
                  </div>
                </div>
              ) : (
                <StateBlock
                  title="تم الاستيراد بنجاح"
                  description="لم تظهر أخطاء في الملف، ويمكنك الآن مراجعة قائمة المواد مباشرة."
                  tone="success"
                />
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AppShell>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-panel px-4 py-4 text-center">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-2 text-2xl font-bold">{value}</div>
    </div>
  );
}
