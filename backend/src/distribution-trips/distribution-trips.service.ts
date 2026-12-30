import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, Prisma, TripStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { toDate } from '../common/utils/date.util';
import {
  CreateDistributionTripDto,
  QueryDistributionTripsDto,
  UpdateDistributionTripDto,
} from './distribution-trips.dto';

export type DistributionTripAccessContext = {
  roles?: string[];
  operatorId?: string | null;
};

@Injectable()
export class DistributionTripsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateDistributionTripDto) {
    const activeTrip = await this.prisma.distributionTrip.findFirst({
      where: {
        vehicleId: dto.vehicleId,
        status: { in: [TripStatus.OPEN, TripStatus.IN_PROGRESS] },
      },
    });
    if (activeTrip) {
      throw new BadRequestException('Vehicle already has an active trip.');
    }

    return this.prisma.distributionTrip.create({
      data: {
        ...dto,
        documentDate: toDate(dto.documentDate),
        postingDate: toDate(dto.postingDate),
        tripDate: toDate(dto.tripDate),
        status: TripStatus.DRAFT,
      },
    });
  }

  async findAll(query: QueryDistributionTripsDto, access?: DistributionTripAccessContext) {
    const { page, pageSize, skip, take } = buildPagination(query);
    const salesRepOperatorId = this.resolveSalesRepOperatorId(access);
    if (salesRepOperatorId === null) {
      return toPaginatedResult([], 0, page, pageSize);
    }

    const where: Prisma.DistributionTripWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
      ...(salesRepOperatorId ? { salesRepId: salesRepOperatorId } : {}),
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
      this.prisma.distributionTrip.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.distributionTrip.count({ where }),
    ]);

    const vehicleIds = Array.from(
      new Set(data.map((item) => item.vehicleId).filter((id): id is string => Boolean(id))),
    );
    const salesRepIds = Array.from(
      new Set(data.map((item) => item.salesRepId).filter((id): id is string => Boolean(id))),
    );

    const [vehicles, salesReps] = await Promise.all([
      vehicleIds.length
        ? this.prisma.vehicle.findMany({
            where: { id: { in: vehicleIds } },
            select: {
              id: true,
              name: true,
              code: true,
              plateNo: true,
              cashHolder: {
                select: {
                  id: true,
                  name: true,
                  code: true,
                  holderType: true,
                  isActive: true,
                  responsibleOperatorId: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      salesRepIds.length
        ? this.prisma.operator.findMany({
            where: { id: { in: salesRepIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
    ]);

    const vehicleMap = new Map(vehicles.map((item) => [item.id, item]));
    const salesRepMap = new Map(
      salesReps.map((item) => [item.id, [item.name, item.code].filter(Boolean).join(' - ')]),
    );

    const enrichedData = data.map((item) => {
      const vehicle = vehicleMap.get(item.vehicleId);
      const vehicleCashHolder = vehicle?.cashHolder?.isActive ? vehicle.cashHolder : null;

      return {
        ...item,
        vehicleName: vehicle ? [vehicle.name, vehicle.code, vehicle.plateNo].filter(Boolean).join(' - ') : null,
        cashHolderId: vehicleCashHolder?.id ?? null,
        cashHolderName: vehicleCashHolder ? [vehicleCashHolder.name, vehicleCashHolder.code].filter(Boolean).join(' - ') : null,
        cashHolderCode: vehicleCashHolder?.code ?? null,
        cashHolderType: vehicleCashHolder?.holderType ?? null,
        cashHolderResponsibleOperatorId: vehicleCashHolder?.responsibleOperatorId ?? null,
        salesRepName: item.salesRepId ? salesRepMap.get(item.salesRepId) ?? null : null,
      };
    });

    return toPaginatedResult(enrichedData, total, page, pageSize);
  }

  async findOne(id: string, access?: DistributionTripAccessContext) {
    const salesRepOperatorId = this.resolveSalesRepOperatorId(access);
    if (salesRepOperatorId === null) {
      throw new NotFoundException('Distribution trip not found.');
    }

    const trip = await this.prisma.distributionTrip.findFirst({
      where: {
        id,
        ...(salesRepOperatorId ? { salesRepId: salesRepOperatorId } : {}),
      },
    });
    if (!trip || trip.deletedAt) {
      throw new NotFoundException('Distribution trip not found.');
    }

    return trip;
  }

  async update(id: string, dto: UpdateDistributionTripDto) {
    const trip = await this.findOne(id);
    if (trip.status !== TripStatus.DRAFT && trip.status !== TripStatus.OPEN) {
      throw new BadRequestException('Only draft/open trips can be updated.');
    }

    return this.prisma.distributionTrip.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.documentDate ? { documentDate: toDate(dto.documentDate) } : {}),
        ...(dto.postingDate ? { postingDate: toDate(dto.postingDate) } : {}),
        ...(dto.tripDate ? { tripDate: toDate(dto.tripDate) } : {}),
      },
    });
  }

  async approve(id: string, approvedBy?: string) {
    const trip = await this.findOne(id);
    if (trip.status === TripStatus.CANCELLED || trip.status === TripStatus.CLOSED) {
      throw new BadRequestException('Trip cannot be approved from its current status.');
    }

    return this.prisma.distributionTrip.update({
      where: { id },
      data: {
        status: TripStatus.OPEN,
        approvedAt: new Date(),
        approvedBy,
      },
    });
  }

  async cancel(id: string, cancelledBy?: string) {
    await this.findOne(id);
    const dependentCount =
      (await this.prisma.stockTransferVoucher.count({
        where: { distributionTripId: id, status: DocumentStatus.APPROVED },
      })) +
      (await this.prisma.salesInvoice.count({
        where: { distributionTripId: id, status: DocumentStatus.APPROVED },
      })) +
      (await this.prisma.receiptVoucher.count({
        where: { distributionTripId: id, status: DocumentStatus.APPROVED },
      })) +
      (await this.prisma.salesReturnVoucher.count({
        where: { distributionTripId: id, status: DocumentStatus.APPROVED },
      }));

    if (dependentCount > 0) {
      throw new BadRequestException('Trip cannot be cancelled while approved dependent documents exist.');
    }

    return this.prisma.distributionTrip.update({
      where: { id },
      data: {
        status: TripStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelledBy,
      },
    });
  }

  private resolveSalesRepOperatorId(access?: DistributionTripAccessContext) {
    const roles = access?.roles?.map((role) => role.trim().toUpperCase()) ?? [];
    if (!roles.includes('SALES_REP')) {
      return undefined;
    }

    return access?.operatorId?.trim() || null;
  }
}
