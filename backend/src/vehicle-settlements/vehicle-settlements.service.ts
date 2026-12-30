import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma, TripStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import {
  CreateVehicleSettlementDto,
  QueryVehicleSettlementsDto,
  UpdateVehicleSettlementDto,
} from './vehicle-settlements.dto';

@Injectable()
export class VehicleSettlementsService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateVehicleSettlementDto) {
    return this.prisma.vehicleSettlement.create({
      data: {
        ...dto,
        documentDate: toDate(dto.documentDate),
        postingDate: toDate(dto.postingDate),
        status: DocumentStatus.DRAFT,
      },
    });
  }

  async findAll(query: QueryVehicleSettlementsDto) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const where: Prisma.VehicleSettlementWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { documentNo: { contains: query.search } },
              { notes: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.vehicleSettlement.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.vehicleSettlement.count({ where }),
    ]);

    const vehicleIds = Array.from(
      new Set(data.map((item) => item.vehicleId).filter((id): id is string => Boolean(id))),
    );
    const distributionTripIds = Array.from(
      new Set(data.map((item) => item.distributionTripId).filter((id): id is string => Boolean(id))),
    );

    const [vehicles, trips] = await Promise.all([
      vehicleIds.length
        ? this.prisma.vehicle.findMany({
            where: { id: { in: vehicleIds } },
            select: { id: true, name: true, code: true, plateNo: true },
          })
        : Promise.resolve([]),
      distributionTripIds.length
        ? this.prisma.distributionTrip.findMany({
            where: { id: { in: distributionTripIds } },
            select: { id: true, documentNo: true },
          })
        : Promise.resolve([]),
    ]);

    const vehicleMap = new Map(
      vehicles.map((item) => [item.id, [item.name, item.code, item.plateNo].filter(Boolean).join(' - ')]),
    );
    const tripMap = new Map(trips.map((item) => [item.id, item.documentNo]));

    const enrichedData = data.map((item) => ({
      ...item,
      vehicleName: vehicleMap.get(item.vehicleId) ?? null,
      distributionTripNo: tripMap.get(item.distributionTripId) ?? null,
    }));

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string) {
    const settlement = await this.prisma.vehicleSettlement.findUnique({ where: { id } });
    if (!settlement || settlement.deletedAt) {
      throw new NotFoundException('Vehicle settlement not found.');
    }

    return settlement;
  }

  async update(id: string, dto: UpdateVehicleSettlementDto) {
    const settlement = await this.findOne(id);
    if (settlement.status === DocumentStatus.APPROVED || settlement.status === DocumentStatus.CANCELLED) {
      throw new BadRequestException('Approved/cancelled settlements cannot be updated.');
    }

    return this.prisma.vehicleSettlement.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.documentDate ? { documentDate: toDate(dto.documentDate) } : {}),
        ...(dto.postingDate ? { postingDate: toDate(dto.postingDate) } : {}),
      },
    });
  }

  async approve(id: string, approvedBy?: string) {
    const settlement = await this.findOne(id);
    const trip = await this.prisma.distributionTrip.findUnique({
      where: { id: settlement.distributionTripId },
    });

    if (!trip) {
      throw new BadRequestException('Distribution trip not found for settlement.');
    }

    const pendingDocs =
      (await this.prisma.stockTransferVoucher.count({
        where: { distributionTripId: trip.id, status: { in: [DocumentStatus.DRAFT, DocumentStatus.SUBMITTED] } },
      })) +
      (await this.prisma.salesInvoice.count({
        where: { distributionTripId: trip.id, status: { in: [DocumentStatus.DRAFT, DocumentStatus.SUBMITTED] } },
      })) +
      (await this.prisma.receiptVoucher.count({
        where: { distributionTripId: trip.id, status: { in: [DocumentStatus.DRAFT, DocumentStatus.SUBMITTED] } },
      })) +
      (await this.prisma.salesReturnVoucher.count({
        where: { distributionTripId: trip.id, status: { in: [DocumentStatus.DRAFT, DocumentStatus.SUBMITTED] } },
      })) +
      (await this.prisma.stockAdjustmentVoucher.count({
        where: { distributionTripId: trip.id, status: { in: [DocumentStatus.DRAFT, DocumentStatus.SUBMITTED] } },
      }));

    if (pendingDocs > 0) {
      throw new BadRequestException('All trip documents must be approved or cancelled before settlement.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updatedSettlement = await tx.vehicleSettlement.update({
        where: { id },
        data: {
          status: DocumentStatus.APPROVED,
          approvedAt: new Date(),
          approvedBy,
        },
      });

      await tx.distributionTrip.update({
        where: { id: trip.id },
        data: {
          status: TripStatus.CLOSED,
          closedAt: new Date(),
        },
      });

      return updatedSettlement;
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    const settlement = await this.findOne(id);
    if (settlement.status === DocumentStatus.APPROVED) {
      throw new BadRequestException('Approved settlements must be reopened through an admin flow later.');
    }

    return this.prisma.vehicleSettlement.update({
      where: { id },
      data: {
        status: DocumentStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelledBy,
      },
    });
  }
}
