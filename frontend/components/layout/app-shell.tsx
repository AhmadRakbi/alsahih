'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Menu, Star, type LucideIcon } from 'lucide-react';

import { SidebarNavigation } from '@/components/layout/sidebar-navigation';
import { apiGet } from '@/lib/api';
import { resolveAssetUrl, useAppSettings } from '@/lib/app-settings';
import { hasRole } from '@/lib/auth';
import { loadPermissionMap } from '@/lib/permissions';
import {
  buildNavigationSections,
  flattenNavigationItems,
  type NavigationResolvedItem,
} from '@/lib/navigation';
import { useNavigationPreferences } from '@/lib/navigation-preferences';
import { cn } from '@/lib/utils';

type AppShellProps = {
  title: string;
  subtitle?: string;
  favoriteActions?: ReactNode;
  children: ReactNode;
};

type QuantityAlertItem = {
  id: string;
  productName: string;
  locationName: string;
  alertType: 'LOW_STOCK' | 'HIGH_STOCK';
  alertLabel: string;
  suggestedAction: string;
};

type QuantityAlertsResponse = {
  data?: QuantityAlertItem[];
  totals?: {
    totalAlerts?: number | null;
  };
};

export function AppShell({ title, subtitle, favoriteActions, children }: AppShellProps) {
  const pathname = usePathname();
  const isAdmin = useMemo(() => hasRole('ADMIN'), []);
  const permissionMap = useMemo(() => loadPermissionMap(), []);
  const sections = useMemo(
    () => buildNavigationSections({ isAdmin, permissionMap }),
    [isAdmin, permissionMap],
  );
  const items = useMemo(() => flattenNavigationItems(sections), [sections]);
  const { favoriteItems } = useNavigationPreferences(items);
  const appSettings = useAppSettings();
  const resolvedDayLogoSrc = resolveDisplayLogoSrc(appSettings.logoDayUrl);
  const resolvedNightLogoSrc = resolveDisplayLogoSrc(appSettings.logoNightUrl) ?? resolvedDayLogoSrc;
  const [dayLogoSrc, setDayLogoSrc] = useState<string | null>(resolvedDayLogoSrc);
  const [nightLogoSrc, setNightLogoSrc] = useState<string | null>(resolvedNightLogoSrc);
  const [navOpen, setNavOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<QuantityAlertItem[]>([]);
  const [alertsTotal, setAlertsTotal] = useState(0);
  const alertsPanelRef = useRef<HTMLDivElement | null>(null);

  async function loadQuantityAlerts() {
    setAlertsLoading(true);
    try {
      const response = await apiGet<QuantityAlertsResponse>('/reports/quantity-alerts');
      const nextAlerts = Array.isArray(response.data) ? response.data : [];
      setAlerts(nextAlerts);
      setAlertsTotal(Number(response.totals?.totalAlerts ?? nextAlerts.length));
      setAlertsError(null);
    } catch {
      setAlertsError('تعذر تحميل التنبيهات حالياً.');
    } finally {
      setAlertsLoading(false);
    }
  }

  useEffect(() => {
    setNavOpen(false);
    setAlertsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (resolvedDayLogoSrc === dayLogoSrc) {
      return;
    }

    if (!resolvedDayLogoSrc) {
      setDayLogoSrc(null);
      return;
    }

    const nextLogo = new window.Image();
    nextLogo.onload = () => {
      setDayLogoSrc(resolvedDayLogoSrc);
    };
    nextLogo.onerror = () => {
      setDayLogoSrc(null);
    };
    nextLogo.src = resolvedDayLogoSrc;
  }, [dayLogoSrc, resolvedDayLogoSrc]);

  useEffect(() => {
    if (resolvedNightLogoSrc === nightLogoSrc) {
      return;
    }

    if (!resolvedNightLogoSrc) {
      setNightLogoSrc(null);
      return;
    }

    const nextLogo = new window.Image();
    nextLogo.onload = () => {
      setNightLogoSrc(resolvedNightLogoSrc);
    };
    nextLogo.onerror = () => {
      setNightLogoSrc(null);
    };
    nextLogo.src = resolvedNightLogoSrc;
  }, [nightLogoSrc, resolvedNightLogoSrc]);

  useEffect(() => {
    document.body.classList.toggle('overflow-hidden', navOpen);

    return () => {
      document.body.classList.remove('overflow-hidden');
    };
  }, [navOpen]);

  useEffect(() => {
    void loadQuantityAlerts();

    const refreshAlertsIfVisible = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }

      void loadQuantityAlerts();
    };

    const intervalId = window.setInterval(() => {
      refreshAlertsIfVisible();
    }, 180000);

    window.addEventListener('focus', refreshAlertsIfVisible);
    document.addEventListener('visibilitychange', refreshAlertsIfVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshAlertsIfVisible);
      document.removeEventListener('visibilitychange', refreshAlertsIfVisible);
    };
  }, []);

  useEffect(() => {
    if (!alertsOpen) {
      return;
    }

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (alertsPanelRef.current && target && !alertsPanelRef.current.contains(target)) {
        setAlertsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAlertsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [alertsOpen]);

  return (
    <div className="min-h-screen bg-background">
      <div ref={alertsPanelRef} className="fixed left-5 top-5 z-40 print:hidden lg:left-6 lg:top-6">
        <button
          type="button"
          onClick={() => {
            setAlertsOpen((current) => !current);
            if (!alertsOpen) {
              void loadQuantityAlerts();
            }
          }}
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm transition hover:bg-accent-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
          aria-label="التنبيهات"
          title="التنبيهات"
          aria-haspopup="dialog"
          aria-expanded={alertsOpen}
        >
          <BellRing className="h-4.5 w-4.5" />
          {alertsTotal > 0 ? (
            <span className="absolute -left-1 -top-1 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-4 text-white">
              {alertsTotal > 99 ? '99+' : alertsTotal}
            </span>
          ) : null}
        </button>

        {alertsOpen ? (
          <div className="absolute left-0 top-full mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border bg-panel shadow-xl">
            <div className="flex items-center justify-between border-b border-border/70 px-3 py-2">
              <span className="text-sm font-bold text-foreground">التنبيهات</span>
              <span className="text-xs text-muted">{alertsTotal}</span>
            </div>

            <div className="max-h-[70vh] overflow-y-auto p-2">
              {alertsLoading ? (
                <p className="rounded-lg bg-background/50 px-3 py-2 text-xs text-muted">جاري تحميل التنبيهات...</p>
              ) : alertsError ? (
                <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{alertsError}</p>
              ) : alerts.length > 0 ? (
                <div className="space-y-1.5">
                  {alerts.map((alert) => (
                    <div key={alert.id} className="rounded-lg border border-border/80 bg-background/60 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold',
                            alert.alertType === 'LOW_STOCK'
                              ? 'border-danger/30 bg-danger/10 text-danger'
                              : 'border-warning/40 bg-warning/15 text-foreground',
                          )}
                        >
                          {alert.alertLabel}
                        </span>
                        <span className="truncate text-[11px] text-muted">{alert.locationName}</span>
                      </div>
                      <p className="mt-1 truncate text-xs font-semibold text-foreground">{alert.productName}</p>
                      <p className="mt-0.5 text-[11px] leading-4 text-muted">{alert.suggestedAction}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg bg-background/50 px-3 py-2 text-xs text-muted">لا توجد تنبيهات حالياً.</p>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="mx-auto min-h-screen max-w-[1800px] px-3 py-3 lg:px-5">
        <main className="relative min-w-0 space-y-4">
          <header className="relative overflow-hidden rounded-2xl border border-border bg-panel px-3 py-1.5 shadow-sm print:hidden lg:px-4 lg:py-2">
            {dayLogoSrc || nightLogoSrc ? (
              <Link
                href="/dashboard"
                className="pointer-events-auto absolute left-[-220px] top-[-130px] z-20 inline-flex h-[8rem] w-[17rem] origin-top-left scale-[3] items-center justify-center overflow-visible px-2 transition hover:opacity-90"
              >
                {dayLogoSrc ? (
                  <img
                    src={dayLogoSrc}
                    alt={appSettings.appName || 'Logo'}
                    className="h-full w-full object-contain object-center drop-shadow-[0_10px_24px_rgba(113,79,30,0.14)] dark:hidden"
                  />
                ) : null}
                {nightLogoSrc ? (
                  <img
                    src={nightLogoSrc}
                    alt={appSettings.appName || 'Logo'}
                    className="hidden h-full w-full object-contain object-center drop-shadow-[0_10px_24px_rgba(0,0,0,0.45)] dark:block"
                  />
                ) : null}
              </Link>
            ) : null}

            <button
              type="button"
              onClick={() => setNavOpen(true)}
              className="absolute right-3 top-2.5 z-10 inline-flex items-center gap-2 rounded-xl border border-accent/15 bg-accent-soft/45 px-3 py-2 text-accent shadow-sm transition hover:bg-accent-soft/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 lg:right-4 lg:top-3.5"
              aria-label="فتح القائمة"
              title="فتح القائمة"
            >
              <Menu className="h-5 w-5" />
              <span className="text-sm font-semibold leading-none">القائمة</span>
            </button>
            <div className="flex flex-col gap-1">
              <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0 flex-1 pt-24 text-right md:pt-11 lg:pt-10">
                  <h1 className="mt-2 text-base font-bold leading-tight text-foreground lg:text-lg">{title}</h1>
                  {subtitle ? <p className="mt-2 text-xs leading-5 text-muted lg:text-sm">{subtitle}</p> : null}
                </div>
              </div>

              {favoriteActions ? (
                <div className="pointer-events-none absolute inset-x-0 top-[44%] z-[5] flex -translate-y-1/2 justify-center px-3">
                  <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2">{favoriteActions}</div>
                </div>
              ) : null}

              <QuickAccessPanel
                title="المفضلة"
                icon={Star}
                pathname={pathname}
                items={favoriteItems}
                emptyText="ثبّت الشاشات من الشريط الجانبي لتظهر هنا مباشرة."
              />
            </div>
          </header>

          <section>{children}</section>
        </main>
      </div>

      {navOpen ? (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            onClick={() => setNavOpen(false)}
            className="absolute inset-0 bg-foreground/20 backdrop-blur-[1px]"
            aria-label="إغلاق القائمة"
          />

          <div className="absolute inset-y-0 right-0 flex w-full max-w-[24rem] justify-end sm:max-w-[22rem] lg:max-w-[26rem]">
            <SidebarNavigation mode="mobile" onRequestClose={() => setNavOpen(false)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

type QuickAccessPanelProps = {
  title: string;
  icon: LucideIcon;
  items: NavigationResolvedItem[];
  pathname: string;
  emptyText: string;
};

function QuickAccessPanel({ title, icon: Icon, items, pathname, emptyText }: QuickAccessPanelProps) {
  return (
    <div className="rounded-xl border border-border/80 bg-background/40 p-2">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-foreground lg:text-sm">
          <Icon className="h-4 w-4 text-accent" />
          <span>{title}</span>
        </div>
        {items.length > 0 ? <span className="text-[11px] text-muted">{items.length} اختصار</span> : null}
      </div>

      {items.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={`${title}-${item.href}`}
                href={item.href}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition lg:text-sm',
                  isActive
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-panel text-foreground hover:bg-accent-soft/50',
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted lg:text-sm">{emptyText}</p>
      )}
    </div>
  );
}

function resolveDisplayLogoSrc(path?: string | null) {
  if (!path) {
    return null;
  }

  return path.startsWith('/brand/') ? path : resolveAssetUrl(path);
}



