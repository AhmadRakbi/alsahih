import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import {
  archiveDeletedUniqueIdentifiers,
  archiveUniqueIdentifier,
} from '../common/utils/archive-unique-identifier.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePaymentMethodDto } from './dto/create-payment-method.dto';
import { QueryPaymentMethodsDto } from './dto/query-payment-methods.dto';
import { UpdatePaymentMethodDto } from './dto/update-payment-method.dto';

@Injectable()
export class PaymentMethodsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreatePaymentMethodDto) {
    await archiveDeletedUniqueIdentifiers(this.prisma.paymentMethod, [
      { field: 'code', value: dto.code, maxLength: 50 },
    ]);
    const existing = await this.prisma.paymentMethod.findFirst({
      where: { code: dto.code, deletedAt: null },
    });

    if (existing) {
      throw new ConflictException('Payment method code already exists.');
    }

    return this.prisma.paymentMethod.create({
      data: { ...dto },
    });
  }

  async findAll(query: QueryPaymentMethodsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.PaymentMethodWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.methodType ? { methodType: query.methodType } : {}),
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
      this.prisma.paymentMethod.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.paymentMethod.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    const paymentMethod = await this.prisma.paymentMethod.findUnique({ where: { id } });
    if (!paymentMethod || paymentMethod.deletedAt) {
      throw new NotFoundException('Payment method not found.');
    }

    return paymentMethod;
  }

  async update(id: string, dto: UpdatePaymentMethodDto) {
    await this.findOne(id);
    return this.prisma.paymentMethod.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string) {
    const paymentMethod = await this.findOne(id);
    return this.prisma.paymentMethod.update({
      where: { id },
      data: { code: archiveUniqueIdentifier(paymentMethod.code, 50), deletedAt: new Date() },
    });
  }
}
