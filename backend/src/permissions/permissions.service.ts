import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';
import { QueryPermissionsDto } from './dto/query-permissions.dto';

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreatePermissionDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.permission, [
      { field: 'code', value: dto.code, maxLength: 100 },
    ]);
    const existing = await this.prisma.permission.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { code: dto.code },
          {
            moduleName: dto.moduleName,
            actionName: dto.actionName,
          },
        ],
      },
    });

    if (existing) {
      throw new ConflictException('Permission code or module/action pair already exists.');
    }

    return this.prisma.permission.create({
      data: {
        code: dto.code,
        moduleName: dto.moduleName,
        actionName: dto.actionName,
        description: dto.description,
        isActive: dto.isActive ?? true,
        createdBy: dto.createdBy,
      },
    });
  }

  async findAll(query: QueryPermissionsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.PermissionWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.moduleName ? { moduleName: query.moduleName } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search } },
              { moduleName: { contains: query.search } },
              { actionName: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.permission.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.permission.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    const permission = await this.prisma.permission.findUnique({ where: { id } });
    if (!permission || permission.deletedAt) {
      throw new NotFoundException('Permission not found.');
    }

    return permission;
  }

  async update(id: string, dto: UpdatePermissionDto) {
    await this.findOne(id);

    return this.prisma.permission.update({
      where: { id },
      data: {
        code: dto.code,
        moduleName: dto.moduleName,
        actionName: dto.actionName,
        description: dto.description,
        isActive: dto.isActive,
        updatedBy: dto.updatedBy,
      },
    });
  }

  async remove(id: string) {
    const permission = await this.findOne(id);

    return this.prisma.permission.update({
      where: { id },
      data: { code: archiveUniqueIdentifier(permission.code, 100), deletedAt: new Date() },
    });
  }
}
