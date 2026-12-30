import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { QueryRolesDto } from './dto/query-roles.dto';

const defaultRoleInclude = {
  permissions: {
    include: {
      permission: true,
    },
  },
} satisfies Prisma.RoleInclude;

type RoleWithRelations = Prisma.RoleGetPayload<{ include: typeof defaultRoleInclude }>;

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateRoleDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.role, [
      { field: 'code', value: dto.code, maxLength: 50 },
    ]);
    const existing = await this.prisma.role.findFirst({
      where: {
        deletedAt: null,
        OR: [{ code: dto.code }, { name: dto.name }],
      },
    });

    if (existing) {
      throw new ConflictException('Role code or name already exists.');
    }

    const role = await this.prisma.role.create({
      data: {
        code: dto.code,
        name: dto.name,
        description: dto.description,
        isActive: dto.isActive ?? true,
        createdBy: dto.createdBy,
        permissions: dto.permissionIds?.length
          ? {
              create: dto.permissionIds.map((permissionId) => ({
                permissionId,
                assignedBy: dto.createdBy,
              })),
            }
          : undefined,
      },
      include: defaultRoleInclude,
    });

    return this.enrichRole(role);
  }

  async findAll(query: QueryRolesDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.RoleWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search } },
              { name: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.role.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: defaultRoleInclude,
      }),
      this.prisma.role.count({ where }),
    ]);

    return toPaginatedResult(data.map((role) => this.enrichRole(role)), total, page, pageSize);
  }

  async findOne(id: string) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: defaultRoleInclude,
    });

    if (!role || role.deletedAt) {
      throw new NotFoundException('Role not found.');
    }

    return this.enrichRole(role);
  }

  async update(id: string, dto: UpdateRoleDto) {
    await this.findOne(id);

    return this.prisma.$transaction(async (tx) => {
      if (dto.permissionIds) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
      }

      const role = await tx.role.update({
        where: { id },
        data: {
          code: dto.code,
          name: dto.name,
          description: dto.description,
          isActive: dto.isActive,
          updatedBy: dto.updatedBy,
          permissions: dto.permissionIds
            ? {
                create: dto.permissionIds.map((permissionId) => ({
                  permissionId,
                  assignedBy: dto.updatedBy,
                })),
              }
            : undefined,
        },
        include: defaultRoleInclude,
      });

      return this.enrichRole(role);
    });
  }

  async remove(id: string) {
    const role = await this.findOne(id);

    return this.prisma.role.update({
      where: { id },
      data: { code: archiveUniqueIdentifier(role.code, 50), deletedAt: new Date() },
    });
  }

  private enrichRole(role: RoleWithRelations) {
    const permissionIds = Array.from(new Set(role.permissions.map((assignment) => assignment.permissionId)));
    const permissionCodes = Array.from(
      new Set(
        role.permissions
          .map((assignment) => assignment.permission?.code?.trim() || '')
          .filter((value) => value.length > 0),
      ),
    );

    return {
      ...role,
      permissionIds,
      permissionCodes,
      permissionCount: permissionIds.length,
    };
  }
}
