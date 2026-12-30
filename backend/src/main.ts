import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { assertStrongSecret } from './common/security/secret-policy';
import { resolveUploadsPath } from './common/utils/runtime-paths.util';

const ANSI_COLORS = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  reset: '\x1b[0m',
} as const;

function colorizeStartupMessage(message: string, tone: 'red' | 'green') {
  return `${ANSI_COLORS[tone]}${message}${ANSI_COLORS.reset}`;
}

function warnOnUnsupportedNodeVersion() {
  const major = Number(process.versions.node.split('.')[0] ?? 0);
  const looksLikeSupportedLtsMajor = major >= 20 && major % 2 === 0;

  if (!looksLikeSupportedLtsMajor) {
    // Production builds should stay on Active or Maintenance LTS majors.
    console.warn(
      `[bootstrap] Detected Node ${process.versions.node}. For production use an Active or Maintenance LTS release such as Node 20, 22, or 24.`,
    );
  }
}

function printStartupError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const hasDbReachabilityIssue =
    message.includes('P1001') || message.includes("Can't reach database server");

  if (hasDbReachabilityIssue) {
    console.error(
      colorizeStartupMessage(
        '[startup] Database connection failed. Check MariaDB is running and DATABASE_URL is correct.',
        'red',
      ),
    );
    console.error(colorizeStartupMessage('[startup] Expected endpoint from .env: localhost:3306', 'red'));
    return;
  }

  console.error(colorizeStartupMessage('[startup] Application failed to start.', 'red'));
  console.error(colorizeStartupMessage(message, 'red'));
}

function assertRuntimeSecurityPolicy() {
  assertStrongSecret(process.env.JWT_SECRET, {
    envName: 'JWT_SECRET',
    minLength: 32,
    disallowedValues: ['change-me'],
  });

  assertStrongSecret(process.env.BACKUP_ENCRYPTION_KEY?.trim(), {
    envName: 'BACKUP_ENCRYPTION_KEY',
    minLength: 32,
    disallowedValues: ['backup-encryption-key'],
  });

  assertStrongSecret(process.env.BACKUP_RESTORE_PASSWORD?.trim(), {
    envName: 'BACKUP_RESTORE_PASSWORD',
    minLength: 12,
    disallowedValues: ['restore', 'backup'],
  });
}

async function bootstrap() {
  warnOnUnsupportedNodeVersion();
  assertRuntimeSecurityPolicy();

  const verboseStartup = process.env.NEST_VERBOSE_STARTUP === 'true';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: verboseStartup ? ['log', 'error', 'warn', 'debug', 'verbose'] : ['error', 'warn'],
  });
  const configService = app.get(ConfigService);
  const allowedOrigins = new Set(
    [
      configService.get<string>('APP_PUBLIC_ORIGIN'),
      configService.get<string>('BACKEND_PUBLIC_ORIGIN'),
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:3001',
      'http://127.0.0.1:3002',
    ].filter((value): value is string => Boolean(value)),
  );
  const isLocalDevOrigin = (origin: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

  app.enableCors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin) || isLocalDevOrigin(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`CORS origin denied: ${origin}`));
    },
    credentials: true,
  });

  app.getHttpAdapter().getInstance().get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );
  app.useGlobalFilters(new PrismaExceptionFilter(), new HttpExceptionFilter());
  app.useStaticAssets(resolveUploadsPath(), {
    prefix: '/uploads',
  });

  const port = configService.get<number>('port', 3000);
  const host = configService.get<string>('HOST')?.trim() || '0.0.0.0';
  await app.listen(port, host);
  const displayHost = host === '0.0.0.0' ? 'localhost' : host;
  console.log(colorizeStartupMessage(`[startup] Backend ready at http://${displayHost}:${port}/api`, 'green'));
}

bootstrap().catch((error) => {
  printStartupError(error);
  process.exitCode = 1;
});
