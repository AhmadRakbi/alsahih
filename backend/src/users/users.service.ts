import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { buildPagination, toPaginatedResult } from '../common/utils/pagination.util';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';

const defaultUserInclude = {
  operator: true,
  userRoles: {
    include: {
      role: true,
    },
  },
} satisfies Prisma.UserInclude;

type UserWithRelations = Prisma.UserGetPayload<{ include: typeof defaultUserInclude }>;

@Injectable()
export class UsersService {
  private readonly saltRounds = 10;

  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ username: dto.username }, ...(dto.email ? [{ email: dto.email }] : [])],
      },
    });

    if (existing) {
      throw new ConflictException('Username or email already exists.');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    const user = await this.prisma.user.create({
      data: {
        username: dto.username,
        email: dto.email,
        fullName: dto.fullName,
        passwordHash,
        status: dto.status ?? UserStatus.ACTIVE,
        subscriptionStatus: dto.subscriptionStatus,
        subscriptionStartDate: dto.subscriptionStartDate ? new Date(dto.subscriptionStartDate) : undefined,
        subscriptionEndDate: dto.subscriptionEndDate ? new Date(dto.subscriptionEndDate) : undefined,
        planType: dto.planType?.trim() || null,
        maxConcurrentSessions: dto.maxConcurrentSessions,
        operatorId: dto.operatorId,
        createdBy: dto.createdBy,
        userRoles: dto.roleIds?.length
          ? {
              create: dto.roleIds.map((roleId) => ({
                roleId,
                assignedBy: dto.createdBy,
              })),
            }
          : undefined,
      },
      include: defaultUserInclude,
    });

    return this.enrichUser(user);
  }

  async findAll(query: QueryUsersDto) {
    const { page, pageSize, skip, take } = buildPagination(query);

    const where: Prisma.UserWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { username: { contains: query.search } },
              { fullName: { contains: query.search } },
              { email: { contains: query.search } },
            ],
          }
        : {}),
      ...(query.roleCode
        ? {
            userRoles: {
              some: {
                role: {
                  code: query.roleCode,
                },
              },
            },
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: defaultUserInclude,
      }),
      this.prisma.user.count({ where }),
    ]);

    return toPaginatedResult(data.map((user) => this.enrichUser(user)), total, page, pageSize);
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: defaultUserInclude,
    });

    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found.');
    }

    return this.enrichUser(user);
  }

  async findByUsername(username: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        username,
      },
      include: defaultUserInclude,
    });

    return user ? this.enrichUser(user) : null;
  }

  async update(id: string, dto: UpdateUserDto) {
    await this.findOne(id);

    if (dto.password) {
      dto.password = await bcrypt.hash(dto.password, this.saltRounds);
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.roleIds) {
        await tx.userRole.deleteMany({ where: { userId: id } });
      }

      const user = await tx.user.update({
        where: { id },
        data: {
          username: dto.username,
          email: dto.email,
          fullName: dto.fullName,
          status: dto.status,
          subscriptionStatus: dto.subscriptionStatus,
          subscriptionStartDate:
            dto.subscriptionStartDate === undefined
              ? undefined
              : dto.subscriptionStartDate
                ? new Date(dto.subscriptionStartDate)
                : null,
          subscriptionEndDate:
            dto.subscriptionEndDate === undefined
              ? undefined
              : dto.subscriptionEndDate
                ? new Date(dto.subscriptionEndDate)
                : null,
          planType: dto.planType === undefined ? undefined : dto.planType.trim() || null,
          maxConcurrentSessions: dto.maxConcurrentSessions,
          operatorId: dto.operatorId,
          passwordHash: dto.password,
          updatedBy: dto.updatedBy,
          userRoles: dto.roleIds
            ? {
                create: dto.roleIds.map((roleId) => ({
                  roleId,
                  assignedBy: dto.updatedBy,
                })),
              }
            : undefined,
        },
        include: defaultUserInclude,
      });

      return this.enrichUser(user);
    });
  }

  async remove(id: string) {
    await this.findOne(id);

    return this.prisma.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
      },
    });
  }

  private enrichUser(user: UserWithRelations) {
    const roleIds = Array.from(new Set(user.userRoles.map((assignment) => assignment.roleId)));
    const roleNames = Array.from(
      new Set(
        user.userRoles
          .map((assignment) => assignment.role?.name?.trim() || assignment.role?.code?.trim() || '')
          .filter((value) => value.length > 0),
      ),
    );
    const roleCodes = Array.from(
      new Set(
        user.userRoles
          .map((assignment) => assignment.role?.code?.trim() || '')
          .filter((value) => value.length > 0),
      ),
    );

    return {
      ...user,
      roleIds,
      roleNames,
      roleCodes,
    };
  }
}
