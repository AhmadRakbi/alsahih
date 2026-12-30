import { ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ClientPlatform, Prisma, SubscriptionStatus, UserStatus } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomUUID, createHash } from 'crypto';
import { LoginDto } from './dto/login.dto';
import { UsersService } from '../users/users.service';
import { PasswordService } from './password.service';
import { JwtPayload } from '../common/interfaces/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';
import { getUserAccessBlockReason } from './subscription-access';

type UiPermissionAction = 'view' | 'create' | 'approve' | 'cancel' | 'export' | 'print';
type UiPermissionMap = Record<string, UiPermissionAction[]>;
type AuthenticatedUserPayload = {
  id: string;
  username: string;
  fullName: string;
  operatorId: string | null;
  roles: string[];
  permissions: UiPermissionMap;
  subscriptionStatus: SubscriptionStatus;
  subscriptionStartDate: string | null;
  subscriptionEndDate: string | null;
  planType: string | null;
  maxConcurrentSessions: number | null;
};

const ALL_UI_ACTIONS: UiPermissionAction[] = ['view', 'create', 'approve', 'cancel', 'export', 'print'];
const VALID_UI_ACTIONS = new Set<UiPermissionAction>(ALL_UI_ACTIONS);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.usersService.findByUsername(dto.username);
    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const isPasswordValid = await this.passwordService.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    this.assertUserAccess(user);
    await this.assertSessionLimit(user.id, user.maxConcurrentSessions ?? null);

    const roles = user.userRoles.map((userRole) => userRole.role.code);
    const permissions = await this.buildPermissionMapForRoles(roles);
    const refreshTokenId = randomUUID();
    const refreshTokenPayload = this.buildJwtPayload(
      user.id,
      user.username,
      user.operatorId ?? null,
      roles,
      refreshTokenId,
      'refresh',
    );
    const refreshToken = await this.jwtService.signAsync(refreshTokenPayload, {
      expiresIn: this.configService.get<string>('jwt.refreshExpiresIn', '30d'),
    });
    const refreshTokenHash = this.hashToken(refreshToken);
    const expiresAt = this.decodeTokenExpiry(refreshToken);
    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        clientPlatform: dto.clientPlatform ?? ClientPlatform.WEB,
        clientName: dto.clientName?.trim() || null,
        refreshTokenHash,
        refreshTokenId,
        expiresAt,
        createdBy: user.id,
      },
    });

    await this.recordLastLogin(user.id);

    return this.buildAuthResponse({
      sessionId: session.id,
      refreshToken,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        operatorId: user.operatorId ?? null,
        roles,
        permissions,
        subscriptionStatus: user.subscriptionStatus,
        subscriptionStartDate: user.subscriptionStartDate?.toISOString() ?? null,
        subscriptionEndDate: user.subscriptionEndDate?.toISOString() ?? null,
        planType: user.planType ?? null,
        maxConcurrentSessions: user.maxConcurrentSessions ?? null,
      },
    });
  }

  async refresh(refreshToken: string) {
    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (payload.tokenType !== 'refresh') {
      throw new UnauthorizedException('Invalid refresh token type.');
    }

    const session = await this.prisma.authSession.findUnique({
      where: { refreshTokenId: payload.sessionId },
      include: {
        user: {
          include: {
            userRoles: {
              include: {
                role: true,
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now() ||
      session.refreshTokenHash !== this.hashToken(refreshToken) ||
      session.user.deletedAt
    ) {
      throw new UnauthorizedException('Refresh session is not valid.');
    }

    this.assertUserAccess(session.user);

    const roles = session.user.userRoles.map((assignment) => assignment.role.code);
    const permissions = await this.buildPermissionMapForRoles(roles);
    const nextRefreshTokenId = randomUUID();
    const nextRefreshTokenPayload = this.buildJwtPayload(
      session.user.id,
      session.user.username,
      session.user.operatorId ?? null,
      roles,
      nextRefreshTokenId,
      'refresh',
    );
    const nextRefreshToken = await this.jwtService.signAsync(nextRefreshTokenPayload, {
      expiresIn: this.configService.get<string>('jwt.refreshExpiresIn', '30d'),
    });

    await this.prisma.authSession.update({
      where: { id: session.id },
      data: {
        refreshTokenId: nextRefreshTokenId,
        refreshTokenHash: this.hashToken(nextRefreshToken),
        expiresAt: this.decodeTokenExpiry(nextRefreshToken),
        lastSeenAt: new Date(),
      },
    });

    return this.buildAuthResponse({
      sessionId: session.id,
      refreshToken: nextRefreshToken,
      user: {
        id: session.user.id,
        username: session.user.username,
        fullName: session.user.fullName,
        operatorId: session.user.operatorId ?? null,
        roles,
        permissions,
        subscriptionStatus: session.user.subscriptionStatus,
        subscriptionStartDate: session.user.subscriptionStartDate?.toISOString() ?? null,
        subscriptionEndDate: session.user.subscriptionEndDate?.toISOString() ?? null,
        planType: session.user.planType ?? null,
        maxConcurrentSessions: session.user.maxConcurrentSessions ?? null,
      },
    });
  }

  async logout(userId: string, currentSessionId: string, allDevices: boolean) {
    await this.prisma.authSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(allDevices ? {} : { id: currentSessionId }),
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return { success: true };
  }

  async listSessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.authSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastSeenAt: 'desc' },
    });

    return sessions.map((session) => ({
      id: session.id,
      clientPlatform: session.clientPlatform,
      clientName: session.clientName,
      lastSeenAt: session.lastSeenAt,
      expiresAt: session.expiresAt,
      current: session.id === currentSessionId,
    }));
  }

  async me(userId: string) {
    const user = await this.usersService.findOne(userId);
    const roles = user.userRoles.map((assignment) => assignment.role.code);
    const permissions = await this.buildPermissionMapForRoles(roles);

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      operatorId: user.operatorId ?? null,
      roles,
      permissions,
      subscriptionStatus: user.subscriptionStatus,
      subscriptionStartDate: user.subscriptionStartDate?.toISOString() ?? null,
      subscriptionEndDate: user.subscriptionEndDate?.toISOString() ?? null,
      planType: user.planType ?? null,
      maxConcurrentSessions: user.maxConcurrentSessions ?? null,
    };
  }

  private async buildAuthResponse(input: {
    sessionId: string;
    refreshToken: string;
    user: AuthenticatedUserPayload;
  }) {
    const accessToken = await this.jwtService.signAsync(
      this.buildJwtPayload(
        input.user.id,
        input.user.username,
        input.user.operatorId,
        input.user.roles,
        input.sessionId,
        'access',
      ),
    );

    return {
      accessToken,
      refreshToken: input.refreshToken,
      sessionId: input.sessionId,
      user: input.user,
    };
  }

  private buildJwtPayload(
    userId: string,
    username: string,
    operatorId: string | null,
    roles: string[],
    sessionId: string,
    tokenType: 'access' | 'refresh',
  ): JwtPayload {
    return {
      sub: userId,
      username,
      operatorId,
      roles,
      sessionId,
      tokenType,
    };
  }

  private decodeTokenExpiry(token: string) {
    const decoded = this.jwtService.decode(token) as { exp?: number } | null;
    if (!decoded?.exp) {
      throw new UnauthorizedException('Token expiry is missing.');
    }

    return new Date(decoded.exp * 1000);
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private async recordLastLogin(userId: string) {
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          lastLoginAt: new Date(),
        },
      });
    } catch (error) {
      this.logger.warn(`Unable to update lastLoginAt for user ${userId}: ${this.formatErrorMessage(error)}`);
    }
  }

  private formatErrorMessage(error: unknown) {
    if (error instanceof Error) {
      return error.message;
    }

    return String(error);
  }

  private async buildPermissionMapForRoles(roleCodes: string[]): Promise<UiPermissionMap> {
    const normalizedRoles = roleCodes.map((roleCode) => roleCode.trim().toUpperCase()).filter((roleCode) => roleCode.length > 0);

    if (normalizedRoles.length === 0) {
      return {};
    }

    if (normalizedRoles.includes('ADMIN')) {
      return { '*': [...ALL_UI_ACTIONS] };
    }

    const permissions = await this.prisma.permission.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        roles: {
          some: {
            role: {
              deletedAt: null,
              isActive: true,
              code: { in: normalizedRoles },
            },
          },
        },
      },
      select: {
        moduleName: true,
        actionName: true,
      },
    });

    const permissionMap: UiPermissionMap = {};

    for (const permission of permissions) {
      const moduleName = permission.moduleName.trim();
      const actionName = permission.actionName.trim().toLowerCase() as UiPermissionAction;

      if (!moduleName || !VALID_UI_ACTIONS.has(actionName)) {
        continue;
      }

      const existingActions = permissionMap[moduleName] ?? [];
      if (!existingActions.includes(actionName)) {
        existingActions.push(actionName);
      }

      permissionMap[moduleName] = existingActions;
    }

    return permissionMap;
  }

  private assertUserAccess(user: {
    status: UserStatus;
    subscriptionStatus: SubscriptionStatus;
    subscriptionStartDate?: Date | null;
    subscriptionEndDate?: Date | null;
  }) {
    const blockReason = getUserAccessBlockReason(user);
    if (blockReason) {
      throw new ForbiddenException(blockReason);
    }
  }

  private async assertSessionLimit(userId: string, maxConcurrentSessions: number | null) {
    if (!maxConcurrentSessions || maxConcurrentSessions < 1) {
      return;
    }

    const activeSessionsCount = await this.prisma.authSession.count({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (activeSessionsCount >= maxConcurrentSessions) {
      throw new ForbiddenException(
        `تم تجاوز الحد المسموح للجلسات النشطة (${maxConcurrentSessions}). يرجى تسجيل الخروج من جهاز آخر أولًا.`,
      );
    }
  }
}
