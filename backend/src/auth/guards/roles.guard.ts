import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';

const ADMIN_ROLE = 'ADMIN';
const MODULE_ALIASES: Record<string, string> = {
  'opening-balance-documents': 'opening-balances',
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest();

    if ((request.method ?? '').toUpperCase() === 'OPTIONS') {
      return true;
    }

    const user = request.user as { sub?: string } | undefined;
    const userId = user?.sub;

    if (!userId) {
      return false;
    }

    const access = await this.resolveAccess(userId);
    if (!access) {
      return false;
    }

    if (requiredRoles?.length) {
      return requiredRoles.some((role) => access.roles.has(this.normalizeRoleCode(role)));
    }

    if (this.isAuthenticatedOnlyRoute(request)) {
      return true;
    }

    if (access.roles.has(ADMIN_ROLE)) {
      return true;
    }

    const requiredPermission = this.resolvePermissionKey(request);
    if (!requiredPermission) {
      return false;
    }

    const [moduleName, actionName] = requiredPermission.split(':');
    return (
      access.permissions.has(requiredPermission) ||
      access.permissions.has(`${moduleName}:*`) ||
      access.permissions.has(`*:${actionName}`) ||
      access.permissions.has('*:*')
    );
  }

  private async resolveAccess(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        deletedAt: null,
        status: UserStatus.ACTIVE,
      },
      select: {
        userRoles: {
          where: {
            role: {
              deletedAt: null,
              isActive: true,
            },
          },
          select: {
            role: {
              select: {
                code: true,
                permissions: {
                  where: {
                    permission: {
                      deletedAt: null,
                      isActive: true,
                    },
                  },
                  select: {
                    permission: {
                      select: {
                        moduleName: true,
                        actionName: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    const roles = new Set<string>();
    const permissions = new Set<string>();

    for (const assignment of user.userRoles) {
      const roleCode = this.normalizeRoleCode(assignment.role.code);
      roles.add(roleCode);

      for (const item of assignment.role.permissions) {
        const moduleName = item.permission.moduleName?.trim().toLowerCase();
        const actionName = item.permission.actionName?.trim().toLowerCase();
        if (!moduleName || !actionName) {
          continue;
        }

        permissions.add(`${moduleName}:${actionName}`);
      }
    }

    return { roles, permissions };
  }

  private resolvePermissionKey(request: {
    method?: string;
    originalUrl?: string;
    baseUrl?: string;
    route?: { path?: string };
  }) {
    const moduleName = this.resolveModuleName(request);
    const actionName = this.resolveActionName(request);

    if (!moduleName || !actionName) {
      return null;
    }

    return `${moduleName}:${actionName}`;
  }

  private resolveModuleName(request: {
    originalUrl?: string;
    baseUrl?: string;
    route?: { path?: string };
  }) {
    const path = this.getNormalizedPath(request);
    const [firstSegment] = path.split('/').filter(Boolean);
    if (!firstSegment) {
      return null;
    }

    return MODULE_ALIASES[firstSegment] ?? firstSegment;
  }

  private resolveActionName(request: {
    method?: string;
    originalUrl?: string;
    baseUrl?: string;
    route?: { path?: string };
  }) {
    const method = (request.method ?? '').toUpperCase();
    const path = this.getNormalizedPath(request);

    if (path.includes('/approve')) {
      return 'approve';
    }

    if (path.includes('/cancel')) {
      return 'cancel';
    }

    if (path.includes('/export')) {
      return 'export';
    }

    if (path.includes('/print')) {
      return 'print';
    }

    if (method === 'GET' || method === 'HEAD') {
      return 'view';
    }

    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      return 'create';
    }

    return null;
  }

  private isAuthenticatedOnlyRoute(request: {
    method?: string;
    originalUrl?: string;
    baseUrl?: string;
    route?: { path?: string };
  }) {
    const method = (request.method ?? '').toUpperCase();
    const path = this.getNormalizedPath(request);
    return method === 'GET' && path === '/auth/me';
  }

  private getNormalizedPath(request: {
    originalUrl?: string;
    baseUrl?: string;
    route?: { path?: string };
  }) {
    const directPath = request.originalUrl?.split('?')[0]?.trim();
    const fallbackPath = `${request.baseUrl ?? ''}/${request.route?.path ?? ''}`
      .split('?')[0]
      .trim();
    const source = (directPath || fallbackPath || '/').toLowerCase().replace(/\/+/g, '/');

    if (source === '/api') {
      return '/';
    }

    return source.startsWith('/api/') ? source.slice(4) : source;
  }

  private normalizeRoleCode(roleCode: string) {
    return roleCode.trim().toUpperCase();
  }
}
