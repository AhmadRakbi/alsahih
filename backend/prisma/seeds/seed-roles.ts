import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { assertStrongSecret } from '../../src/common/security/secret-policy';

const prisma = new PrismaClient();

const SALES_REP_PERMISSIONS = [
  { moduleName: 'auth', actionName: 'view', description: 'View own mobile auth/session information.' },
  { moduleName: 'auth', actionName: 'create', description: 'End own mobile auth session.' },
  { moduleName: 'reports', actionName: 'view', description: 'View mobile dashboard report snapshots.' },
  { moduleName: 'distribution-trips', actionName: 'view', description: 'View distribution trips in Android V1.' },
  { moduleName: 'sales-invoices', actionName: 'view', description: 'View sales invoices in Android V1.' },
  { moduleName: 'receipt-vouchers', actionName: 'view', description: 'View receipt vouchers in Android V1.' },
  { moduleName: 'customers', actionName: 'view', description: 'View customers in Android V1.' },
  { moduleName: 'products', actionName: 'view', description: 'View products in Android V1.' },
  { moduleName: 'document-attachments', actionName: 'view', description: 'View document attachments in Android V1.' },
  { moduleName: 'document-attachments', actionName: 'create', description: 'Upload document attachments in Android V1.' },
] as const;

async function main() {
  const seededAdminPassword = assertStrongSecret(process.env.SEED_ADMIN_PASSWORD?.trim(), {
    envName: 'SEED_ADMIN_PASSWORD',
    minLength: 12,
    disallowedValues: ['admin123'],
  });

  const adminRole = await prisma.role.upsert({
    where: { code: 'ADMIN' },
    update: {
      name: 'Administrator',
      description: 'System administrator with full access.',
      isActive: true,
      deletedAt: null,
      deletedBy: null,
    },
    create: {
      code: 'ADMIN',
      name: 'Administrator',
      description: 'System administrator with full access.',
      isActive: true,
    },
  });

  const salesRepRole = await prisma.role.upsert({
    where: { code: 'SALES_REP' },
    update: {
      name: 'Sales Representative',
      description: 'Android V1 sales representative workspace access.',
      isActive: true,
      deletedAt: null,
      deletedBy: null,
    },
    create: {
      code: 'SALES_REP',
      name: 'Sales Representative',
      description: 'Android V1 sales representative workspace access.',
      isActive: true,
    },
  });

  for (const item of SALES_REP_PERMISSIONS) {
    const code = `${item.moduleName}:${item.actionName}`;
    const existingPermission = await prisma.permission.findFirst({
      where: {
        OR: [
          { code },
          {
            moduleName: item.moduleName,
            actionName: item.actionName,
          },
        ],
      },
    });

    const permission = existingPermission
      ? await prisma.permission.update({
          where: { id: existingPermission.id },
          data: {
            code,
            moduleName: item.moduleName,
            actionName: item.actionName,
            description: item.description,
            isActive: true,
            deletedAt: null,
            deletedBy: null,
          },
        })
      : await prisma.permission.create({
          data: {
            code,
            moduleName: item.moduleName,
            actionName: item.actionName,
            description: item.description,
            isActive: true,
          },
        });

    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: salesRepRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: salesRepRole.id,
        permissionId: permission.id,
      },
    });
  }

  const passwordHash = await bcrypt.hash(seededAdminPassword, 10);

  const adminUser = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {
      fullName: 'System Administrator',
      email: 'admin@example.com',
      passwordHash,
      status: UserStatus.ACTIVE,
      deletedAt: null,
      deletedBy: null,
    },
    create: {
      username: 'admin',
      email: 'admin@example.com',
      fullName: 'System Administrator',
      passwordHash,
      status: UserStatus.ACTIVE,
    },
  });

  await prisma.userRole.upsert({
    where: {
      userId_roleId: {
        userId: adminUser.id,
        roleId: adminRole.id,
      },
    },
    update: {},
    create: {
      userId: adminUser.id,
      roleId: adminRole.id,
    },
  });

  console.log('Seed completed successfully.');
  console.log('Admin username: admin');
  console.log('Admin password: [provided through SEED_ADMIN_PASSWORD]');
  console.log('Sales Rep role: SALES_REP');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
