export type AppRuntimeConfig = {
  apiUrl?: string | null;
  frontendUrl?: string | null;
  platform?: 'WEB' | 'DESKTOP';
};

export function normalizeApiUrl(value?: string | null) {
  const url = value?.trim();
  if (!url) {
    return null;
  }

  return url.replace(/\/+$/, '');
}
