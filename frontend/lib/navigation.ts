import {
  Banknote,
  BellRing,
  Boxes,
  CarFront,
  ClipboardCheck,
  Cloud,
  CreditCard,
  FileBarChart2,
  FileCheck2,
  HandCoins,
  LayoutDashboard,
  LogIn,
  MapPinned,
  Package,
  Paperclip,
  Receipt,
  RefreshCcw,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Table2,
  Undo2,
  type LucideIcon,
  UserSquare2,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react';
import { reportConfigs } from '@/lib/report-configs';
import { resources } from '@/lib/resources';
import { canAccess, type UiPermissionMap } from '@/lib/permissions';

export type NavigationItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export type NavigationResolvedItem = NavigationItem & {
  sectionId: string;
  sectionTitle: string;
};

export type NavigationSection = {
  id: string;
  title: string;
  items: NavigationItem[];
};

type NavigationPermissionContext = {
  isAdmin: boolean;
  permissionMap: UiPermissionMap;
};

const baseSections: NavigationSection[] = [
  {
    id: 'general',
    title: 'عام',
    items: [
      { href: '/dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
      { href: '/login', label: 'تسجيل الدخول', icon: LogIn },
    ],
  },
  {
    id: 'master',
    title: 'البيانات الأساسية',
    items: [
      { href: '/master/users', label: 'المستخدمون', icon: Users },
      { href: '/master/products', label: 'المواد', icon: Package },
      { href: '/master/product-categories', label: 'أصناف المواد', icon: Boxes },
      { href: '/master/product-origins', label: 'مناشئ المواد', icon: MapPinned },
      { href: '/master/products/manager', label: 'إدارة المواد المتقدمة', icon: Table2 },
      { href: '/master/suppliers', label: 'الموردون', icon: HandCoins },
      { href: '/master/customers', label: 'العملاء', icon: UserSquare2 },
      { href: '/master/storage-locations', label: 'مواقع التخزين', icon: Warehouse },
      { href: '/master/operators', label: 'المشغلون', icon: Users },
      { href: '/master/cash-holders', label: 'الحافظات النقدية', icon: Wallet },
      { href: '/master/payment-methods', label: 'طرق الدفع', icon: CreditCard },
      { href: '/master/vehicles', label: 'السيارات', icon: CarFront },
    ],
  },
  {
    id: 'transactions',
    title: 'المعاملات',
    items: [
      { href: '/transactions/distribution-trips', label: 'الرحلات', icon: MapPinned },
      { href: '/transactions/purchase-invoices', label: 'فواتير الشراء', icon: ShoppingCart },
      { href: '/transactions/supplier-payment-vouchers', label: 'دفعات الموردين', icon: Banknote },
      { href: '/transactions/expense-vouchers', label: 'سندات المصاريف', icon: Banknote },
      { href: '/transactions/stock-transfer-vouchers', label: 'التحويلات المخزنية', icon: RefreshCcw },
      { href: '/transactions/sales-invoices', label: 'فواتير المبيعات', icon: Receipt },
      { href: '/transactions/receipt-vouchers', label: 'سندات القبض', icon: Wallet },
      { href: '/transactions/sales-return-vouchers', label: 'مرتجعات المبيعات', icon: Undo2 },
      { href: '/transactions/inventory-count-documents', label: 'مستندات الجرد', icon: ClipboardCheck },
      { href: '/transactions/stock-adjustment-vouchers', label: 'تسويات المخزون', icon: Boxes },
      { href: '/transactions/vehicle-settlements', label: 'تسويات السيارات', icon: CarFront },
    ],
  },
  {
    id: 'operations',
    title: 'العمليات المساندة',
    items: [
      { href: '/operations/opening-balance-documents', label: 'الأرصدة الافتتاحية', icon: ClipboardCheck },
      { href: '/operations/approval-actions', label: 'سجل الاعتمادات', icon: ShieldCheck },
      { href: '/operations/document-attachments', label: 'مرفقات المستندات', icon: Paperclip },
    ],
  },
  {
    id: 'reports',
    title: 'التقارير',
    items: [
      { href: '/reports/inventory-balances', label: 'أرصدة المخزون (فلتر)', icon: Boxes },
      { href: '/reports/quantity-alerts', label: 'تنبيهات الكميات', icon: BellRing },
      { href: '/reports/stock-ledger', label: 'دفتر المخزون', icon: FileCheck2 },
      { href: '/reports/customer-balances', label: 'أرصدة العملاء', icon: Users },
      { href: '/reports/supplier-balances', label: 'أرصدة الموردين', icon: HandCoins },
      { href: '/reports/cash-balances', label: 'أرصدة النقدية', icon: Wallet },
      { href: '/reports/vehicle-custody-balances', label: 'عهدة السيارات', icon: CarFront },
      { href: '/reports/trip-summary', label: 'ملخص الرحلات', icon: MapPinned },
      { href: '/reports/sales-summary', label: 'ملخص المبيعات', icon: FileBarChart2 },
      { href: '/reports/receipts-summary', label: 'ملخص التحصيلات', icon: Wallet },
      { href: '/reports/vehicle-settlements-summary', label: 'ملخص تسويات السيارات', icon: CarFront },
      { href: '/reports/profit-summary', label: 'تقرير الأرباح (محمي)', icon: FileBarChart2 },
    ],
  },
];

export function buildNavigationSections({ isAdmin, permissionMap }: NavigationPermissionContext) {
  const generalSection = baseSections.find((section) => section.id === 'general');
  const remainingSections = baseSections.filter((section) => section.id !== 'general');
  const generalItems = [...(generalSection?.items ?? [])].filter((item) =>
    isNavigationItemVisible(item, { isAdmin, permissionMap }),
  );

  if (isAdmin) {
    generalItems.splice(2, 0, {
      href: '/settings/app',
      label: 'الإعدادات الرئيسية',
      icon: Settings2,
    });
    generalItems.splice(3, 0, {
      href: '/admin/backups',
      label: 'النسخ الاحتياطي والسحابي',
      icon: Cloud,
    });
  }

  const filteredSections = remainingSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => isNavigationItemVisible(item, { isAdmin, permissionMap })),
    }))
    .filter((section) => section.items.length > 0);

  return [{ id: 'general', title: 'عام', items: generalItems }, ...filteredSections].filter(
    (section) => section.items.length > 0,
  );
}

export function flattenNavigationItems(sections: NavigationSection[]): NavigationResolvedItem[] {
  return sections.flatMap((section) =>
    section.items.map((item) => ({
      ...item,
      sectionId: section.id,
      sectionTitle: section.title,
    })),
  );
}

export function resolveNavigationItemForPathname(pathname: string, items: NavigationResolvedItem[]) {
  const matches = items.filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  if (matches.length === 0) {
    return null;
  }

  return matches.sort((first, second) => second.href.length - first.href.length)[0];
}

export function normalizeSearchText(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

function isNavigationItemVisible(item: NavigationItem, context: NavigationPermissionContext) {
  const permission = resolveNavigationPermission(item.href);
  if (!permission) {
    return true;
  }

  if (permission.adminOnly) {
    return context.isAdmin;
  }

  return canAccess(context.permissionMap, permission.prefix, permission.action);
}

function resolveNavigationPermission(href: string): {
  prefix?: string;
  action: 'view' | 'create';
  adminOnly?: boolean;
} | null {
  if (href === '/dashboard' || href === '/login') {
    return null;
  }

  if (href === '/settings/app' || href === '/admin/backups') {
    return { adminOnly: true, action: 'view' };
  }

  if (href === '/master/products/manager') {
    return { prefix: 'products', action: 'create' };
  }

  const resource = resources.find((item) => item.path === href);
  if (resource) {
    return {
      prefix: resource.permissionPrefix ?? resource.key,
      action: 'view',
    };
  }

  if (reportConfigs.some((report) => report.path === href)) {
    return { prefix: 'reports', action: 'view' };
  }

  return null;
}

