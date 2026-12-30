export type ClientPlatform = 'WEB' | 'DESKTOP' | 'MOBILE' | 'TABLET';

export type AuthUser = {
  id: string;
  username: string;
  fullName?: string | null;
  roles: string[];
  permissions?: Record<string, string[]> | null;
  operatorId?: string | null;
};

export type AuthSessionBundle = {
  accessToken: string;
  refreshToken?: string | null;
  sessionId?: string | null;
  user?: AuthUser | null;
};
