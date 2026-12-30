import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>الصفحة غير موجودة</CardTitle>
          <CardDescription>
            الرابط المطلوب غير متاح حاليًا أو أن الشاشة لم تُعرّف ضمن هذه المرحلة.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/login">
            <Button>العودة إلى تسجيل الدخول</Button>
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
