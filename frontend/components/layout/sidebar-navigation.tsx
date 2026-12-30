'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, GripVertical, Moon, Search, Star, Sun, X } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { useAppSettings } from '@/lib/app-settings';
import { hasRole } from '@/lib/auth';
import { loadPermissionMap } from '@/lib/permissions';
import {
  buildNavigationSections,
  flattenNavigationItems,
  normalizeSearchText,
  type NavigationResolvedItem,
  type NavigationSection,
} from '@/lib/navigation';
import { useNavigationPreferences } from '@/lib/navigation-preferences';
import { cn } from '@/lib/utils';

const SECTION_STORAGE_KEY = 'sidebar-sections-state';
const FAVORITES_SECTION_ID = 'favorites';

type SidebarNavigationProps = {
  mode?: 'desktop' | 'mobile';
  className?: string;
  onRequestClose?: () => void;
};

function getInitialSectionState(sections: NavigationSection[]) {
  const initialState = sections.reduce<Record<string, boolean>>((accumulator, section) => {
    accumulator[section.id] = true;
    return accumulator;
  }, {});

  initialState[FAVORITES_SECTION_ID] = true;
  return initialState;
}

export function SidebarNavigation({
  mode = 'desktop',
  className,
  onRequestClose,
}: SidebarNavigationProps) {
  const pathname = usePathname();
  const isAdmin = useMemo(() => hasRole('ADMIN'), []);
  const permissionMap = useMemo(() => loadPermissionMap(), []);
  const appSettings = useAppSettings();
  const isDesktop = mode === 'desktop';

  const sections = useMemo(
    () => buildNavigationSections({ isAdmin, permissionMap }),
    [isAdmin, permissionMap],
  );
  const items = useMemo(() => flattenNavigationItems(sections), [sections]);
  const { favoriteItems, isFavorite, moveFavorite, toggleFavorite } = useNavigationPreferences(items);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedFavoriteHref, setDraggedFavoriteHref] = useState<string | null>(null);
  const [dragTargetHref, setDragTargetHref] = useState<string | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() =>
    getInitialSectionState(sections),
  );

  const searchResults = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery);
    if (!normalizedQuery) {
      return [];
    }

    return items.filter((item) => {
      const normalizedLabel = normalizeSearchText(item.label);
      return (
        normalizedLabel.startsWith(normalizedQuery) ||
        normalizedLabel.split(' ').some((part) => part.startsWith(normalizedQuery))
      );
    });
  }, [items, searchQuery]);

  useEffect(() => {
    const documentTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    setTheme(documentTheme);

    const storedState = localStorage.getItem(SECTION_STORAGE_KEY);
    if (!storedState) {
      return;
    }

    try {
      const parsedState = JSON.parse(storedState) as Record<string, boolean>;
      setExpandedSections((currentState) => ({
        ...currentState,
        ...parsedState,
      }));
    } catch (error) {
      console.error('Failed to parse sidebar state.', error);
    }
  }, []);

  useEffect(() => {
    const fullState = getInitialSectionState(sections);
    setExpandedSections((currentState) => {
      const nextState = { ...fullState, ...currentState };
      localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(nextState));
      return nextState;
    });
  }, [sections]);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', nextTheme === 'dark');
    localStorage.setItem('theme-preference', nextTheme);
    setTheme(nextTheme);
  };

  const toggleSection = (sectionId: string) => {
    setExpandedSections((currentState) => {
      const nextState = {
        ...currentState,
        [sectionId]: !currentState[sectionId],
      };

      localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(nextState));
      return nextState;
    });
  };

  const isFavoritesExpanded = expandedSections[FAVORITES_SECTION_ID] ?? true;
  const hasActiveFavorite = favoriteItems.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  return (
    <aside
      className={cn(
        'shrink-0 border border-border bg-panel',
        isDesktop
          ? 'hidden w-80 rounded-3xl p-5 shadow-soft lg:block'
          : 'block h-full w-full max-w-[24rem] overflow-y-auto rounded-none border-y-0 border-r-0 p-4 shadow-2xl lg:max-w-[26rem]',
        className,
      )}
    >
      {!isDesktop && onRequestClose ? (
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-border pb-3">
          <span className="text-sm font-bold text-foreground">القائمة</span>
          <button
            type="button"
            onClick={onRequestClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-border bg-panel text-foreground transition hover:bg-accent-soft/40"
            aria-label="إغلاق القائمة"
            title="إغلاق القائمة"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
      ) : null}

      <div className="mb-6 border-b border-border pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wide text-accent">WAREHOUSE OPS</p>
            <h2 className="mt-2 truncate text-xl font-bold text-foreground" suppressHydrationWarning>
              {appSettings.appName || 'نظام المحاسبة والتوزيع'}
            </h2>
            <p className="mt-1 line-clamp-2 text-sm text-muted" suppressHydrationWarning>
              {appSettings.appTagline || 'واجهة أساسية سريعة وقابلة للتوسع'}
            </p>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-accent-soft/70 text-accent transition hover:bg-accent-soft"
            aria-label={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
            title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>

        <div className="mt-4">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="ابحث باسم الشاشة..."
              className="pr-10"
            />
          </div>
        </div>
      </div>

      {searchQuery.trim() ? (
        <div className="mb-4 space-y-2 rounded-2xl border border-border/80 bg-background/40 p-2">
          <div className="px-2 text-sm font-bold text-foreground">نتائج البحث</div>
          {searchResults.length > 0 ? (
            searchResults.map((item) => (
              <NavigationEntry
                key={`search-${item.href}`}
                item={item}
                isActive={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                isFavorite={isFavorite(item.href)}
                onToggleFavorite={toggleFavorite}
              />
            ))
          ) : (
            <div className="rounded-2xl px-3 py-4 text-sm text-muted">لا توجد شاشة مطابقة لهذا الاسم.</div>
          )}
        </div>
      ) : null}

      <div className="space-y-3">
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-background/40">
          <button
            type="button"
            onClick={() => toggleSection(FAVORITES_SECTION_ID)}
            className={cn(
              'flex w-full items-center justify-between gap-3 px-4 py-3 text-right transition',
              hasActiveFavorite ? 'bg-accent-soft/70 text-foreground' : 'hover:bg-accent-soft/40',
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="text-sm font-bold text-foreground">المفضلة</span>
              {favoriteItems.length > 0 ? (
                <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-bold text-accent">
                  {favoriteItems.length}
                </span>
              ) : null}
            </div>

            <ChevronDown
              className={cn(
                'h-4 w-4 shrink-0 text-muted transition-transform',
                isFavoritesExpanded && 'rotate-180',
              )}
            />
          </button>

          {isFavoritesExpanded ? (
            <div className="space-y-2 border-t border-border/80 p-2">
              {favoriteItems.length > 0 ? (
                <>
                  <p className="px-2 text-xs text-muted">اسحب العناصر لتغيير ترتيب ظهورها.</p>

                  <div className="space-y-1">
                    {favoriteItems.map((item) => {
                      const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);

                      return (
                        <div
                          key={`favorite-${item.href}`}
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('text/plain', item.href);
                            setDraggedFavoriteHref(item.href);
                          }}
                          onDragEnd={() => {
                            setDraggedFavoriteHref(null);
                            setDragTargetHref(null);
                          }}
                          onDragOver={(event) => {
                            event.preventDefault();
                            if (draggedFavoriteHref && draggedFavoriteHref !== item.href) {
                              setDragTargetHref(item.href);
                            }
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (draggedFavoriteHref && draggedFavoriteHref !== item.href) {
                              moveFavorite(draggedFavoriteHref, item.href);
                            }
                            setDraggedFavoriteHref(null);
                            setDragTargetHref(null);
                          }}
                        >
                          <NavigationEntry
                            item={item}
                            isActive={isActive}
                            isFavorite
                            showDragHandle
                            dragState={
                              draggedFavoriteHref === item.href
                                ? 'dragging'
                                : dragTargetHref === item.href
                                  ? 'target'
                                  : 'idle'
                            }
                            onToggleFavorite={toggleFavorite}
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="rounded-2xl px-3 py-4 text-sm text-muted">
                  ثبّت الشاشات الأكثر أهمية لتظهر هنا أولًا.
                </div>
              )}
            </div>
          ) : null}
        </div>

        {sections.map((section) => {
          const isExpanded = expandedSections[section.id] ?? true;
          const hasActiveItem = section.items.some(
            (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
          );

          return (
            <div key={section.id} className="overflow-hidden rounded-2xl border border-border/80 bg-background/40">
              <button
                type="button"
                onClick={() => toggleSection(section.id)}
                className={cn(
                  'flex w-full items-center justify-between gap-3 px-4 py-3 text-right transition',
                  hasActiveItem ? 'bg-accent-soft/70 text-foreground' : 'hover:bg-accent-soft/40',
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="text-sm font-bold text-foreground">{section.title}</span>
                  {hasActiveItem ? (
                    <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-bold text-accent">
                      نشط
                    </span>
                  ) : null}
                </div>

                <ChevronDown
                  className={cn('h-4 w-4 shrink-0 text-muted transition-transform', isExpanded && 'rotate-180')}
                />
              </button>

              {isExpanded ? (
                <div className="space-y-1 border-t border-border/80 p-2">
                  {section.items.map((item) => (
                    <NavigationEntry
                      key={item.href}
                      item={{
                        ...item,
                        sectionId: section.id,
                        sectionTitle: section.title,
                      }}
                      isActive={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                      isFavorite={isFavorite(item.href)}
                      onToggleFavorite={toggleFavorite}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

type NavigationEntryProps = {
  item: NavigationResolvedItem;
  isActive: boolean;
  isFavorite: boolean;
  onToggleFavorite: (href: string) => void;
  showDragHandle?: boolean;
  dragState?: 'idle' | 'dragging' | 'target';
};

function NavigationEntry({
  item,
  isActive,
  isFavorite,
  onToggleFavorite,
  showDragHandle = false,
  dragState = 'idle',
}: NavigationEntryProps) {
  return (
    <div
      className={cn(
        'group flex items-center gap-2 rounded-2xl border px-2 py-2 text-sm font-medium transition',
        isActive
          ? 'border-accent bg-accent text-white'
          : 'border-transparent text-foreground hover:border-border/70 hover:bg-accent-soft/40',
        dragState === 'dragging' && 'opacity-60',
        dragState === 'target' && 'border-dashed border-accent/60 bg-accent-soft/50',
      )}
    >
      {showDragHandle ? (
        <span
          className={cn(
            'inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-xl',
            isActive ? 'bg-white/10 text-white' : 'bg-panel text-muted',
          )}
          title="اسحب لتغيير الترتيب"
        >
          <GripVertical className="h-4 w-4" />
        </span>
      ) : null}

      <Link href={item.href} className="flex min-w-0 flex-1 items-center justify-between gap-3">
        <span className="min-w-0 flex-1 text-right">{item.label}</span>
        <span
          className={cn(
            'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition',
            isActive ? 'border-white/20 bg-white/10 text-white' : 'border-border/70 bg-panel text-accent',
          )}
        >
          <item.icon className="h-4.5 w-4.5 shrink-0" />
        </span>
      </Link>

      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggleFavorite(item.href);
        }}
        className={cn(
          'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition',
          isActive
            ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
            : isFavorite
              ? 'border-accent/20 bg-accent-soft/70 text-accent hover:bg-accent-soft'
              : 'border-border/70 bg-panel text-muted hover:text-accent',
        )}
        aria-label={isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
        title={isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
      >
        <Star className={cn('h-4 w-4', isFavorite && 'fill-current')} />
      </button>
    </div>
  );
}
