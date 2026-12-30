import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { QueryVehiclesDto } from './dto/query-vehicles.dto';

@Injectable()
export class VehiclesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateVehicleDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.vehicle, [
      { field: 'code', value: dto.code, maxLength: 50 },
      { field: 'plateNo', value: dto.plateNo, maxLength: 50 },
    ]);
    const uniqueWhere: Prisma.VehicleWhereInput = {
      OR: [
        { code: dto.code },
        ...(dto.plateNo ? [{ plateNo: dto.plateNo }] : []),
        { storageLocationId: dto.storageLocationId },
        { cashHolderId: dto.cashHolderId },
      ],
    };

    const existing = await this.prisma.vehicle.findFirst({
      where: {
        deletedAt: null,
        ...uniqueWhere,
      },
    });

    if (existing) {
      throw new ConflictException(
        'Vehicle code, plate number, storage location, or cash holder is already in use.',
      );
    }

    const deletedExisting = await this.prisma.vehicle.findFirst({
      where: {
        deletedAt: { not: null },
        ...uniqueWhere,
      },
    });

    if (deletedExisting) {
      return this.prisma.vehicle.update({
        where: { id: deletedExisting.id },
        data: {
          ...dto,
          deletedAt: null,
          deletedBy: null,
        },
        include: this.defaultInclude,
      });
    }

    return this.prisma.vehicle.create({
      data: { ...dto },
      include: this.defaultInclude,
    });
  }

  async findAll(query: QueryVehiclesDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.VehicleWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.defaultSalesRepId ? { defaultSalesRepId: query.defaultSalesRepId } : {}),
      ...(query.defaultDriverId ? { defaultDriverId: query.defaultDriverId } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search } },
              { name: { contains: query.search } },
              { plateNo: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.vehicle.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: this.defaultInclude,
      }),
      this.prisma.vehicle.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id },
      include: this.defaultInclude,
    });

    if (!vehicle || vehicle.deletedAt) {
      throw new NotFoundException('Vehicle not found.');
    }

    return vehicle;
  }

  async update(id: string, dto: UpdateVehicleDto) {
    await this.findOne(id);

    return this.prisma.vehicle.update({
      where: { id },
      data: dto,
      include: this.defaultInclude,
    });
  }

  async remove(id: string) {
    const vehicle = await this.findOne(id);

    return this.prisma.vehicle.update({
      where: { id },
      data: {
        code: archiveUniqueIdentifier(vehicle.code, 50),
        plateNo: vehicle.plateNo ? archiveUniqueIdentifier(vehicle.plateNo, 50) : null,
        deletedAt: new Date(),
      },
    });
  }

  private readonly defaultInclude = {
    storageLocation: true,
    cashHolder: true,
    defaultSalesRep: true,
    defaultDriver: true,
  } satisfies Prisma.VehicleInclude;
}
