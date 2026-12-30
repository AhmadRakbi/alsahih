import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreateStorageLocationDto } from './dto/create-storage-location.dto';
import { UpdateStorageLocationDto } from './dto/update-storage-location.dto';
import { QueryStorageLocationsDto } from './dto/query-storage-locations.dto';

@Injectable()
export class StorageLocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateStorageLocationDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.storageLocation, [
      { field: 'code', value: dto.code, maxLength: 50 },
    ]);
    const existing = await this.prisma.storageLocation.findFirst({
      where: { code: dto.code, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException('Storage location code already exists.');
    }

    return this.prisma.storageLocation.create({
      data: { ...dto },
      include: this.defaultInclude,
    });
  }

  async findAll(query: QueryStorageLocationsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.StorageLocationWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.locationType ? { locationType: query.locationType } : {}),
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
      this.prisma.storageLocation.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: this.defaultInclude,
      }),
      this.prisma.storageLocation.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    const location = await this.prisma.storageLocation.findUnique({
      where: { id },
      include: this.defaultInclude,
    });

    if (!location || location.deletedAt) {
      throw new NotFoundException('Storage location not found.');
    }

    return location;
  }

  async update(id: string, dto: UpdateStorageLocationDto) {
    await this.findOne(id);
    return this.prisma.storageLocation.update({
      where: { id },
      data: dto,
      include: this.defaultInclude,
    });
  }

  async remove(id: string) {
    const location = await this.findOne(id);
    return this.prisma.storageLocation.update({
      where: { id },
      data: { code: archiveUniqueIdentifier(location.code, 50), deletedAt: new Date() },
    });
  }

  private readonly defaultInclude = {
    vehicle: true,
  } satisfies Prisma.StorageLocationInclude;
}
