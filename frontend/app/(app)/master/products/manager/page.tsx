import { AppShell } from '@/components/layout/app-shell';
import { ProductsManagerPage } from '@/components/products/products-manager-page';

export default function ProductsManagerRoutePage() {
  return (
    <AppShell
      title="إدارة المواد المتقدمة"
      subtitle="شاشة موحدة شبيهة بملف Excel لإدارة أسعار المواد وكمياتها مع البحث السريع والحماية بكلمة سر."
    >
      <ProductsManagerPage />
    </AppShell>
  );
}
