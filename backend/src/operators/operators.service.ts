import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreateOperatorDto } from './dto/create-operator.dto';
import { UpdateOperatorDto } from './dto/update-operator.dto';
import { QueryOperatorsDto } from './dto/query-operators.dto';

@Injectable()
export class OperatorsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateOperatorDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.operator, [
      { field: 'code', value: dto.code, maxLength: 50 },
      { field: 'nationalId', value: dto.nationalId, maxLength: 50 },
    ]);
    const existing = await this.prisma.operator.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { code: dto.code },
          ...(dto.nationalId ? [{ nationalId: dto.nationalId }] : []),
        ],
      },
    });

    if (existing) {
      throw new ConflictException('Operator code or national ID already exists.');
    }

    return this.prisma.operator.create({
      data: {
        code: dto.code,
        name: dto.name,
        operatorType: dto.operatorType,
        phone: dto.phone,
        nationalId: dto.nationalId,
        hireDate: dto.hireDate,
        isActive: dto.isActive ?? true,
        notes: dto.notes,
        createdBy: dto.createdBy,
      },
      include: this.defaultInclude,
    });
  }

  async findAll(query: QueryOperatorsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.OperatorWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.operatorType ? { operatorType: query.operatorType } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search } },
              { name: { contains: query.search } },
              { phone: { contains: query.search } },
              { nationalId: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.operator.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: this.defaultInclude,
      }),
      this.prisma.operator.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    const operator = await this.prisma.operator.findUnique({
      where: { id },
      include: this.defaultInclude,
    });
    if (!operator || operator.deletedAt) {
      throw new NotFoundException('Operator not found.');
    }

    return operator;
  }

  async update(id: string, dto: UpdateOperatorDto) {
    await this.findOne(id);

    return this.prisma.operator.update({
      where: { id },
      data: {
        code: dto.code,
        name: dto.name,
        operatorType: dto.operatorType,
        phone: dto.phone,
        nationalId: dto.nationalId,
        hireDate: dto.hireDate,
        isActive: dto.isActive,
        notes: dto.notes,
        updatedBy: dto.updatedBy,
      },
      include: this.defaultInclude,
    });
  }

  async remove(id: string) {
    const operator = await this.findOne(id);

    return this.prisma.operator.update({
      where: { id },
      data: {
        code: archiveUniqueIdentifier(operator.code, 50),
        nationalId: operator.nationalId ? archiveUniqueIdentifier(operator.nationalId, 50) : null,
        deletedAt: new Date(),
      },
    });
  }

  private readonly defaultInclude = {
    user: true,
    responsibleCashHolders: true,
    defaultSalesRepVehicles: true,
    defaultDriverVehicles: true,
  } satisfies Prisma.OperatorInclude;
}
