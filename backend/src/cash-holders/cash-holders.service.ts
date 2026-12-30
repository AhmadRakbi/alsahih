import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { CreateCashHolderDto } from './dto/create-cash-holder.dto';
import { UpdateCashHolderDto } from './dto/update-cash-holder.dto';
import { QueryCashHoldersDto } from './dto/query-cash-holders.dto';

@Injectable()
export class CashHoldersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCashHolderDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.cashHolder, [
      { field: 'code', value: dto.code, maxLength: 50 },
    ]);
    const existing = await this.prisma.cashHolder.findFirst({
      where: { code: dto.code, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException('Cash holder code already exists.');
    }

    return this.prisma.cashHolder.create({
      data: {
        code: dto.code.trim(),
        name: dto.name.trim(),
        holderType: dto.holderType,
        responsibleOperatorId: dto.responsibleOperatorId ?? null,
        isActive: dto.isActive ?? true,
        notes: dto.notes?.trim() || null,
        createdBy: dto.createdBy ?? null,
      },
      include: this.defaultInclude,
    });
  }

  async findAll(query: QueryCashHoldersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.CashHolderWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.holderType ? { holderType: query.holderType } : {}),
      ...(query.responsibleOperatorId ? { responsibleOperatorId: query.responsibleOperatorId } : {}),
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
      this.prisma.cashHolder.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: this.defaultInclude,
      }),
      this.prisma.cashHolder.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    const cashHolder = await this.prisma.cashHolder.findUnique({
      where: { id },
      include: this.defaultInclude,
    });

    if (!cashHolder || cashHolder.deletedAt) {
      throw new NotFoundException('Cash holder not found.');
    }

    return cashHolder;
  }

  async update(id: string, dto: UpdateCashHolderDto) {
    await this.findOne(id);
    return this.prisma.cashHolder.update({
      where: { id },
      data: dto,
      include: this.defaultInclude,
    });
  }

  async remove(id: string) {
    const cashHolder = await this.findOne(id);
    return this.prisma.cashHolder.update({
      where: { id },
      data: { code: archiveUniqueIdentifier(cashHolder.code, 50), deletedAt: new Date() },
    });
  }

  private readonly defaultInclude = {
    responsibleOperator: true,
    vehicle: true,
  } satisfies Prisma.CashHolderInclude;
}
