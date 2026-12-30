'use client';

import { useEffect, useMemo, useState } from 'react';

import { getStoredAuthUser } from '@/lib/auth';
import { type NavigationResolvedItem } from '@/lib/navigation';

type NavigationUsageEntry = {
  count: number;
  lastVisitedAt: string;
};

type NavigationPreferences = {
  favorites: string[];
  usage: Record<string, NavigationUsageEntry>;
};

const NAVIGATION_PREFERENCES_UPDATED_EVENT = 'navigation-preferences-updated';
const NAVIGATION_PREFERENCES_STORAGE_PREFIX = 'navigation-preferences';

const defaultNavigationPreferences: NavigationPreferences = {
  favorites: [],
  usage: {},
};

export function useNavigationPreferences(items: NavigationResolvedItem[]) {
  const itemMap = useMemo(() => new Map(items.map((item) => [item.href, item])), [items]);
  const validHrefs = useMemo(() => new Set(items.map((item) => item.href)), [items]);

  const [preferences, setPreferences] = useState<NavigationPreferences>(() => createDefaultNavigationPreferences());

  useEffect(() => {
    const syncPreferences = () => {
      setPreferences(readNavigationPreferences(validHrefs));
    };

    const handlePreferencesUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<NavigationPreferences>;
      setPreferences(sanitizeNavigationPreferences(customEvent.detail, validHrefs));
    };

    syncPreferences();
    window.addEventListener('storage', syncPreferences);
    window.addEventListener(
      NAVIGATION_PREFERENCES_UPDATED_EVENT,
      handlePreferencesUpdated as EventListener,
    );

    return () => {
      window.removeEventListener('storage', syncPreferences);
      window.removeEventListener(
        NAVIGATION_PREFERENCES_UPDATED_EVENT,
        handlePreferencesUpdated as EventListener,
      );
    };
  }, [validHrefs]);

  const favoriteItems = useMemo(
    () =>
      preferences.favorites.flatMap((href) => {
        const item = itemMap.get(href);
        return item ? [item] : [];
      }),
    [itemMap, preferences.favorites],
  );

  const favoriteSet = useMemo(() => new Set(preferences.favorites), [preferences.favorites]);

  const mostUsedItems = useMemo(
    () =>
      Object.entries(preferences.usage)
        .filter(([href, entry]) => itemMap.has(href) && !favoriteSet.has(href) && entry.count > 0)
        .sort((first, second) => {
          const usageDelta = second[1].count - first[1].count;
          if (usageDelta !== 0) {
            return usageDelta;
          }

          return toTimestamp(second[1].lastVisitedAt) - toTimestamp(first[1].lastVisitedAt);
        })
        .flatMap(([href]) => {
          const item = itemMap.get(href);
          return item ? [item] : [];
        }),
    [favoriteSet, itemMap, preferences.usage],
  );

  const toggleFavorite = (href: string) => {
    updateNavigationPreferences(
      (currentPreferences) => {
        if (currentPreferences.favorites.includes(href)) {
          return {
            ...currentPreferences,
            favorites: currentPreferences.favorites.filter((favoriteHref) => favoriteHref !== href),
          };
        }

        return {
          ...currentPreferences,
          favorites: [...currentPreferences.favorites, href],
        };
      },
      validHrefs,
    );
  };

  const moveFavorite = (sourceHref: string, targetHref: string) => {
    if (sourceHref === targetHref) {
      return;
    }

    updateNavigationPreferences(
      (currentPreferences) => {
        const sourceIndex = currentPreferences.favorites.indexOf(sourceHref);
        const targetIndex = currentPreferences.favorites.indexOf(targetHref);

        if (sourceIndex === -1 || targetIndex === -1) {
          return currentPreferences;
        }

        const nextFavorites = [...currentPreferences.favorites];
        nextFavorites.splice(sourceIndex, 1);
        nextFavorites.splice(targetIndex, 0, sourceHref);

        return {
          ...currentPreferences,
          favorites: nextFavorites,
        };
      },
      validHrefs,
    );
  };

  return {
    favoriteItems,
    isFavorite: (href: string) => favoriteSet.has(href),
    mostUsedItems,
    moveFavorite,
    preferences,
    toggleFavorite,
  };
}

export function recordNavigationVisit(href: string) {
  if (!href || typeof window === 'undefined') {
    return;
  }

  updateNavigationPreferences((currentPreferences) => ({
    ...currentPreferences,
    usage: {
      ...currentPreferences.usage,
      [href]: {
        count: (currentPreferences.usage[href]?.count ?? 0) + 1,
        lastVisitedAt: new Date().toISOString(),
      },
    },
  }));
}

function updateNavigationPreferences(
  updater: (currentPreferences: NavigationPreferences) => NavigationPreferences,
  validHrefs?: Set<string>,
) {
  if (typeof window === 'undefined') {
    return;
  }

  const nextPreferences = sanitizeNavigationPreferences(
    updater(readNavigationPreferences(validHrefs)),
    validHrefs,
  );

  window.localStorage.setItem(getNavigationPreferencesStorageKey(), JSON.stringify(nextPreferences));
  window.dispatchEvent(
    new CustomEvent<NavigationPreferences>(NAVIGATION_PREFERENCES_UPDATED_EVENT, {
      detail: nextPreferences,
    }),
  );
}

function readNavigationPreferences(validHrefs?: Set<string>) {
  if (typeof window === 'undefined') {
    return defaultNavigationPreferences;
  }

  const serializedPreferences = window.localStorage.getItem(getNavigationPreferencesStorageKey());
  if (!serializedPreferences) {
    return defaultNavigationPreferences;
  }

  try {
    return sanitizeNavigationPreferences(
      JSON.parse(serializedPreferences) as Partial<NavigationPreferences>,
      validHrefs,
    );
  } catch {
    return defaultNavigationPreferences;
  }
}

function createDefaultNavigationPreferences(): NavigationPreferences {
  return {
    favorites: [],
    usage: {},
  };
}

function sanitizeNavigationPreferences(
  preferences: Partial<NavigationPreferences> | NavigationPreferences | null | undefined,
  validHrefs?: Set<string>,
): NavigationPreferences {
  const favorites = Array.isArray(preferences?.favorites) ? preferences.favorites : [];
  const usage = preferences?.usage && typeof preferences.usage === 'object' ? preferences.usage : {};

  const deduplicatedFavorites = Array.from(new Set(favorites)).filter(
    (href): href is string => typeof href === 'string' && isAllowedHref(href, validHrefs),
  );

  const filteredUsage = Object.entries(usage).reduce<Record<string, NavigationUsageEntry>>(
    (accumulator, [href, entry]) => {
      if (!isAllowedHref(href, validHrefs) || !entry || typeof entry !== 'object') {
        return accumulator;
      }

      const count = Number(entry.count);
      if (!Number.isFinite(count) || count <= 0) {
        return accumulator;
      }

      accumulator[href] = {
        count,
        lastVisitedAt: typeof entry.lastVisitedAt === 'string' ? entry.lastVisitedAt : '',
      };

      return accumulator;
    },
    {},
  );

  return {
    favorites: deduplicatedFavorites,
    usage: filteredUsage,
  };
}

function getNavigationPreferencesStorageKey() {
  const storedUser = getStoredAuthUser();
  const userKey = storedUser?.id?.trim() || storedUser?.username?.trim() || 'guest';
  return `${NAVIGATION_PREFERENCES_STORAGE_PREFIX}:${userKey}`;
}

function isAllowedHref(href: string, validHrefs?: Set<string>) {
  return validHrefs ? validHrefs.has(href) : true;
}

function toTimestamp(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}
