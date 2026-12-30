export interface JwtPayload {
  sub: string;
  username: string;
  operatorId?: string | null;
  roles: string[];
  sessionId: string;
  tokenType: 'access' | 'refresh';
}
