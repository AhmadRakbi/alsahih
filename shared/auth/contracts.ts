import type { AuthUser, ClientPlatform } from './types';

export type LoginRequest = {
  username: string;
  password: string;
  clientPlatform?: ClientPlatform;
  clientName?: string;
};

export type AuthResponse = {
  accessToken: string;
  refreshToken?: string | null;
  sessionId?: string | null;
  user?: AuthUser | null;
};
