import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateApprovalActionDto,
  QueryApprovalActionsDto,
  UpdateApprovalActionDto,
} from './approval-actions.dto';

@Injectable()
export class ApprovalActionsService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateApprovalActionDto) {
    return this.prisma.approvalAction.create({ data: dto });
  }

  async findAll(query: QueryApprovalActionsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.ApprovalActionWhereInput = {
      ...(query.documentType ? { documentType: query.documentType } : {}),
      ...(query.search
        ? {
            OR: [
              { documentType: { contains: query.search } },
              { remarks: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.approvalAction.findMany({
        where,
        skip,
        take,
        orderBy: { actionAt: 'desc' },
      }),
      this.prisma.approvalAction.count({ where }),
    ]);

    return toPaginatedResult(data, total, page, pageSize);
  }

  async findOne(id: string) {
    const record = await this.prisma.approvalAction.findUnique({ where: { id } });
    if (!record) {
      throw new NotFoundException('Approval action not found.');
    }
    return record;
  }

  async update(id: string, dto: UpdateApprovalActionDto) {
    await this.findOne(id);
    return this.prisma.approvalAction.update({
      where: { id },
      data: dto,
    });
  }
}
