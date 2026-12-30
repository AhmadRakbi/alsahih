const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const { PrismaClient, UserStatus } = require('@prisma/client');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) {
    return;
  }

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const separatorIndex = line.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function parseArgs(argv) {
  const args = {};

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];

    if (!current.startsWith('--')) {
      continue;
    }

    const key = current.slice(2);
    const next = argv[index + 1];

    if (!next || next.startsWith('--')) {
      args[key] = true;
      continue;
    }

    args[key] = next;
    index += 1;
  }

  return args;
}

function printUsage() {
  console.log(`
Usage:
  npm.cmd run users:list
  npm.cmd run users:reset-password -- --username admin --password NewPass123
  npm.cmd run users:reset-password -- --username admin --password NewPass123 --activate
  npm.cmd run users:create-admin -- --password NewPass123
  npm.cmd run users:create-admin -- --username owner --full-name "System Owner" --password NewPass123

Notes:
  --activate sets the user status to ACTIVE.
  Use a password with at least 6 characters.
`);
}

async function listUsers(prisma) {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      username: true,
      fullName: true,
      status: true,
      deletedAt: true,
    },
  });

  if (users.length === 0) {
    console.log('No users found.');
    return;
  }

  for (const user of users) {
    const deletedLabel = user.deletedAt ? `deleted=${user.deletedAt.toISOString()}` : 'deleted=no';
    console.log(
      `${user.username} | ${user.fullName} | status=${user.status} | ${deletedLabel} | id=${user.id}`,
    );
  }
}

async function resetPassword(prisma, args) {
  const username = typeof args.username === 'string' ? args.username.trim() : '';
  const password = typeof args.password === 'string' ? args.password : '';
  const shouldActivate = Boolean(args.activate);

  if (!username || !password) {
    console.error('Missing --username or --password.');
    printUsage();
    process.exitCode = 1;
    return;
  }

  if (password.length < 6) {
    console.error('Password must be at least 6 characters.');
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findFirst({
    where: { username },
    select: {
      id: true,
      username: true,
      fullName: true,
      status: true,
      deletedAt: true,
    },
  });

  if (!user) {
    console.error(`User "${username}" was not found.`);
    process.exitCode = 1;
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const data = {
    passwordHash,
    ...(shouldActivate ? { status: UserStatus.ACTIVE } : {}),
  };

  await prisma.user.update({
    where: { id: user.id },
    data,
  });

  console.log(
    `Password reset completed for "${user.username}" (${user.fullName}).${shouldActivate ? ' Status set to ACTIVE.' : ''}`,
  );

  if (user.deletedAt) {
    console.log(
      'Warning: this user is soft-deleted in the database. Password changed, but login will still fail until deletedAt is cleared manually.',
    );
  }
}

async function createAdmin(prisma, args) {
  const username = typeof args.username === 'string' ? args.username.trim() : 'admin';
  const fullName = typeof args['full-name'] === 'string' ? args['full-name'].trim() : 'System Administrator';
  const password = typeof args.password === 'string' ? args.password : '';
  const email =
    typeof args.email === 'string' && args.email.trim().length > 0
      ? args.email.trim()
      : 'admin@example.com';

  if (!username || !password) {
    console.error('Missing --password, or invalid --username.');
    printUsage();
    process.exitCode = 1;
    return;
  }

  if (password.length < 6) {
    console.error('Password must be at least 6 characters.');
    process.exitCode = 1;
    return;
  }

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

  const passwordHash = await bcrypt.hash(password, 10);
  const adminUser = await prisma.user.upsert({
    where: { username },
    update: {
      fullName,
      email,
      passwordHash,
      status: UserStatus.ACTIVE,
      deletedAt: null,
      deletedBy: null,
    },
    create: {
      username,
      fullName,
      email,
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

  console.log(`Admin user is ready: ${username}`);
}

async function main() {
  const backendRoot = path.resolve(__dirname, '..');
  loadEnvFile(path.join(backendRoot, '.env'));

  const args = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();

  try {
    if (args.list) {
      await listUsers(prisma);
      return;
    }

    if (args['create-admin']) {
      await createAdmin(prisma, args);
      return;
    }

    if (args.username || args.password || args.activate) {
      await resetPassword(prisma, args);
      return;
    }

    printUsage();
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
