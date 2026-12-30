import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { constants, existsSync, readFileSync } from 'fs';
import { access, appendFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'fs/promises';
import { basename, dirname, extname, join, resolve } from 'path';
import { assertStrongSecret } from '../common/security/secret-policy';
import {
  resolveRuntimeDataPath,
  resolveConfiguredRuntimePath,
  resolveUploadsPath,
} from '../common/utils/runtime-paths.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupPayload,
} from './backup-crypto';
import { BackupTarget, CreateBackupDto } from './dto/create-backup.dto';
import { BackupScope } from './dto/download-backup.dto';
import { RestoreBackupDto } from './dto/restore-backup.dto';

type BackupFileInfo = {
  scope: BackupScope;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  encrypted: boolean;
};

type BackupSnapshot = {
  version?: number;
  createdAt?: string;
  createdBy?: string | null;
  note?: string | null;
  data: Record<string, unknown[]>;
};

type CloudDirectoryConfig = {
  directory: string;
  updatedAt: string;
  updatedBy?: string | null;
};

type ForeignKeyRelation = {
  child_table: string;
  parent_table: string;
};

const REQUIRED_RESTORE_CONFIRMATION = 'RESTORE';
const BACKUP_AUDIT_FILE_NAME = 'backup-audit.log';

@Injectable()
export class BackupsService {
  constructor(private readonly prisma: PrismaService) {}

  async getStatus() {
    const localDirectory = this.getLocalBackupDirectory();
    await mkdir(localDirectory, { recursive: true });

    const cloudDirectory = this.getCloudBackupDirectory();
    const cloud = await this.getCloudStatus(cloudDirectory);
    const encryptionConfigured = this.isBackupEncryptionConfigured();
    const restorePasswordConfigured = this.isRestorePasswordConfigured();

    return {
      local: {
        directory: localDirectory,
        writable: true,
      },
      cloud,
      security: {
        encryptionConfigured,
        restorePasswordConfigured,
      },
    };
  }

  async listBackups() {
    const localDirectory = this.getLocalBackupDirectory();
    await mkdir(localDirectory, { recursive: true });

    const [localBackups, cloudBackups] = await Promise.all([
      this.readBackupsFromDirectory(localDirectory, BackupScope.LOCAL),
      this.listCloudBackups(),
    ]);

    return {
      localBackups,
      cloudBackups,
    };
  }

  async createBackup(dto: CreateBackupDto, actorId?: string) {
    const target = dto.target ?? BackupTarget.LOCAL;
    const localDirectory = this.getLocalBackupDirectory();
    const cloudDirectory = this.getCloudBackupDirectory();
    const fileName = this.buildBackupFileName();
    const snapshot = await this.collectDatabaseSnapshot(dto.note, actorId);
    const encryptionKey = this.getBackupEncryptionKey();
    const plaintextPayload = JSON.stringify(snapshot, null, 2);
    const payload = encryptBackupPayload(plaintextPayload, encryptionKey);

    let localCreated = false;
    let cloudCreated = false;

    if (target === BackupTarget.LOCAL || target === BackupTarget.BOTH) {
      await mkdir(localDirectory, { recursive: true });
      await writeFile(join(localDirectory, fileName), payload, 'utf8');
      localCreated = true;
    }

    if (target === BackupTarget.CLOUD || target === BackupTarget.BOTH) {
      if (!cloudDirectory) {
        throw new BadRequestException(
          'Cloud backup directory is not configured. Set BACKUP_CLOUD_DIR in backend .env.',
        );
      }

      await mkdir(cloudDirectory, { recursive: true });
      await this.assertWritableDirectory(cloudDirectory);
      await writeFile(join(cloudDirectory, fileName), payload, 'utf8');
      cloudCreated = true;
    }

    await this.appendAuditEvent({
      action: 'CREATE_BACKUP',
      actorId,
      sourceScope: target,
      fileName,
      encrypted: true,
      note: dto.note?.trim() || null,
    });

    return {
      ok: true,
      fileName,
      target,
      localCreated,
      cloudCreated,
      encrypted: true,
      createdAt: snapshot.createdAt,
    };
  }

  async updateCloudBackupDirectory(directoryInput: string | undefined, actorId?: string) {
    const trimmedInput = directoryInput?.trim() ?? '';
    const configFilePath = this.getCloudDirectoryConfigFilePath();

    if (!trimmedInput) {
      await rm(configFilePath, { force: true });
      const cloud = await this.getCloudStatus(this.getCloudBackupDirectory());

      await this.appendAuditEvent({
        action: 'UPDATE_CLOUD_DIRECTORY',
        actorId,
        sourceScope: BackupScope.CLOUD,
        fileName: '-',
        encrypted: false,
        note: 'Cleared cloud backup directory override.',
      });

      return {
        ok: true,
        ...cloud,
      };
    }

    const resolvedDirectory = resolveConfiguredRuntimePath(trimmedInput);
    await mkdir(resolvedDirectory, { recursive: true });
    await this.assertWritableDirectory(resolvedDirectory);

    const config: CloudDirectoryConfig = {
      directory: resolvedDirectory,
      updatedAt: new Date().toISOString(),
      updatedBy: actorId ?? null,
    };

    await mkdir(dirname(configFilePath), { recursive: true });
    await writeFile(configFilePath, JSON.stringify(config, null, 2), 'utf8');

    const cloud = await this.getCloudStatus(resolvedDirectory);

    await this.appendAuditEvent({
      action: 'UPDATE_CLOUD_DIRECTORY',
      actorId,
      sourceScope: BackupScope.CLOUD,
      fileName: '-',
      encrypted: false,
      note: `Cloud backup directory set to ${resolvedDirectory}`,
    });

    return {
      ok: true,
      ...cloud,
    };
  }

  async restoreBackup(dto: RestoreBackupDto, actorId?: string) {
    this.assertRestoreConfirmation(dto.confirmationText);
    this.assertRestorePassword(dto.restorePassword);

    const { filePath, fileName } = await this.resolveBackupFilePath(dto.scope, dto.fileName);
    const payload = await readFile(filePath, 'utf8');

    return this.restoreBackupPayload(
      payload,
      {
        scope: dto.scope,
        fileName,
      },
      actorId,
    );
  }

  async restoreUploadedBackup(
    payload: string,
    originalFileName: string,
    confirmationText: string,
    restorePassword: string,
    actorId?: string,
  ) {
    this.assertRestoreConfirmation(confirmationText);
    this.assertRestorePassword(restorePassword);

    const normalizedFileName = basename(originalFileName.trim() || 'uploaded-backup.json');
    const safeFileName = normalizedFileName.toLowerCase().endsWith('.json')
      ? normalizedFileName
      : `${normalizedFileName}.json`;

    return this.restoreBackupPayload(
      payload,
      {
        scope: 'UPLOAD',
        fileName: safeFileName,
      },
      actorId,
    );
  }

  async resolveBackupFilePath(scope: BackupScope, fileName: string, actorId?: string) {
    const safeName = this.assertSafeBackupFileName(fileName);
    const targetDirectory =
      scope === 'LOCAL' ? this.getLocalBackupDirectory() : this.getCloudBackupDirectory();

    if (!targetDirectory) {
      throw new BadRequestException('Cloud backup directory is not configured.');
    }

    const targetPath = join(targetDirectory, safeName);
    const resolvedTargetPath = resolve(targetPath);
    const resolvedDirectory = resolve(targetDirectory);

    if (!resolvedTargetPath.startsWith(resolvedDirectory)) {
      throw new BadRequestException('Invalid backup file path.');
    }

    try {
      const targetStat = await stat(resolvedTargetPath);
      if (!targetStat.isFile()) {
        throw new NotFoundException('Backup file not found.');
      }
    } catch {
      throw new NotFoundException('Backup file not found.');
    }

    const encrypted = await this.detectEncryptedBackupFile(resolvedTargetPath);

    await this.appendAuditEvent({
      action: 'DOWNLOAD_BACKUP',
      actorId,
      sourceScope: scope,
      fileName: safeName,
      encrypted,
    });

    return {
      filePath: resolvedTargetPath,
      fileName: safeName,
    };
  }

  private async restoreBackupPayload(
    payload: string,
    source: { scope: BackupScope | 'UPLOAD'; fileName: string },
    actorId?: string,
  ) {
    const encryptedSource = isEncryptedBackupPayload(payload);
    const normalizedPayload = this.unwrapBackupPayload(payload, encryptedSource);
    const snapshot = this.parseBackupSnapshot(normalizedPayload);

    const restoreResult = await this.prisma.$transaction(
      async (tx) => {
        const restorableTables = await this.getRestorableTableNames(tx);

        if (!restorableTables.length) {
          throw new BadRequestException('No restorable tables were found in the database.');
        }

        const relationships = await tx.$queryRawUnsafe<ForeignKeyRelation[]>(`
          SELECT DISTINCT
            kcu.TABLE_NAME AS child_table,
            kcu.REFERENCED_TABLE_NAME AS parent_table
          FROM information_schema.KEY_COLUMN_USAGE kcu
          WHERE kcu.TABLE_SCHEMA = DATABASE()
            AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
        `);

        const orderedTables = this.orderTablesForRestore(restorableTables, relationships);

        await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
        try {
          for (const tableName of restorableTables) {
            await tx.$executeRawUnsafe(`TRUNCATE TABLE ${this.quoteIdentifier(tableName)}`);
          }
        } finally {
          await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
        }

        const snapshotTables = Object.keys(snapshot.data);
        const restorableTableSet = new Set(restorableTables);
        const skippedTables = snapshotTables
          .filter((tableName) => !restorableTableSet.has(tableName))
          .sort();

        const restoredRowCounts: Record<string, number> = {};
        let rowsInserted = 0;

        for (const tableName of orderedTables) {
          const rawRows = snapshot.data[tableName];
          const normalizedRows = Array.isArray(rawRows)
            ? rawRows.filter(
                (row): row is Record<string, unknown> =>
                  Boolean(row) && typeof row === 'object' && !Array.isArray(row),
              )
            : [];

          restoredRowCounts[tableName] = normalizedRows.length;

          if (!normalizedRows.length) {
            continue;
          }

          await this.insertRowsIntoTable(tx, tableName, normalizedRows);
          rowsInserted += normalizedRows.length;
        }

        return {
          tableCount: restorableTables.length,
          rowsInserted,
          tableRows: restoredRowCounts,
          skippedTables,
        };
      },
      {
        maxWait: 30_000,
        timeout: 300_000,
      },
    );

    await this.appendAuditEvent({
      action: 'RESTORE_BACKUP',
      actorId,
      sourceScope: source.scope,
      fileName: source.fileName,
      encrypted: encryptedSource,
      rowsInserted: restoreResult.rowsInserted,
      tableCount: restoreResult.tableCount,
    });

    return {
      ok: true,
      source: {
        scope: source.scope,
        fileName: source.fileName,
        backupCreatedAt: snapshot.createdAt ?? null,
        encrypted: encryptedSource,
      },
      restoredAt: new Date().toISOString(),
      restoredBy: actorId ?? null,
      tableCount: restoreResult.tableCount,
      rowsInserted: restoreResult.rowsInserted,
      tableRows: restoreResult.tableRows,
      skippedTables: restoreResult.skippedTables,
    };
  }

  private async listCloudBackups() {
    const cloudDirectory = this.getCloudBackupDirectory();
    if (!cloudDirectory) {
      return [];
    }

    try {
      await mkdir(cloudDirectory, { recursive: true });
      return this.readBackupsFromDirectory(cloudDirectory, BackupScope.CLOUD);
    } catch {
      return [];
    }
  }

  private async getCloudStatus(cloudDirectory: string | null) {
    if (!cloudDirectory) {
      return {
        configured: false,
        writable: false,
        directory: null as string | null,
      };
    }

    try {
      await mkdir(cloudDirectory, { recursive: true });
      await this.assertWritableDirectory(cloudDirectory);
      return {
        configured: true,
        writable: true,
        directory: cloudDirectory,
      };
    } catch (error) {
      return {
        configured: true,
        writable: false,
        directory: cloudDirectory,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async readBackupsFromDirectory(directoryPath: string, scope: BackupScope): Promise<BackupFileInfo[]> {
    let entries: string[] = [];
    try {
      entries = await readdir(directoryPath);
    } catch {
      return [];
    }

    const backupFiles = entries.filter(
      (entry) => extname(entry).toLowerCase() === '.json' && this.isSafeIdentifier(entry),
    );

    const backups = await Promise.all(
      backupFiles.map(async (fileName) => {
        const fullPath = join(directoryPath, fileName);
        const fileStat = await stat(fullPath);
        const encrypted = await this.detectEncryptedBackupFile(fullPath);
        return {
          scope,
          fileName,
          sizeBytes: fileStat.size,
          createdAt: fileStat.birthtime.toISOString(),
          updatedAt: fileStat.mtime.toISOString(),
          encrypted,
        };
      }),
    );

    return backups.sort((first, second) => (first.updatedAt < second.updatedAt ? 1 : -1));
  }

  private async collectDatabaseSnapshot(note?: string, actorId?: string) {
    const restorableTables = await this.getRestorableTableNames(this.prisma);

    const data: Record<string, unknown[]> = {};

    for (const tableName of restorableTables) {
      const rows = await this.prisma.$queryRawUnsafe<unknown[]>(
        `SELECT * FROM ${this.quoteIdentifier(tableName)}`,
      );
      data[tableName] = Array.isArray(rows) ? rows : [];
    }

    return {
      version: 1,
      source: {
        app: 'warehouse-accounting',
        node: process.versions.node,
      },
      createdAt: new Date().toISOString(),
      createdBy: actorId ?? null,
      note: note?.trim() || null,
      data,
    };
  }

  private parseBackupSnapshot(payload: string): BackupSnapshot {
    let parsedPayload: unknown;
    try {
      parsedPayload = JSON.parse(payload);
    } catch {
      throw new BadRequestException('Backup file is not valid JSON.');
    }

    if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) {
      throw new BadRequestException('Invalid backup format.');
    }

    const parsedObject = parsedPayload as Record<string, unknown>;
    const rawData = parsedObject.data;

    if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
      throw new BadRequestException('Backup file does not contain a valid data section.');
    }

    const dataEntries = rawData as Record<string, unknown>;
    const normalizedData: Record<string, unknown[]> = {};

    for (const [tableName, rows] of Object.entries(dataEntries)) {
      if (!this.isSafeSqlIdentifier(tableName)) {
        continue;
      }

      normalizedData[tableName] = Array.isArray(rows) ? rows : [];
    }

    return {
      version: typeof parsedObject.version === 'number' ? parsedObject.version : undefined,
      createdAt: typeof parsedObject.createdAt === 'string' ? parsedObject.createdAt : undefined,
      createdBy:
        typeof parsedObject.createdBy === 'string' || parsedObject.createdBy === null
          ? (parsedObject.createdBy as string | null)
          : null,
      note:
        typeof parsedObject.note === 'string' || parsedObject.note === null
          ? (parsedObject.note as string | null)
          : null,
      data: normalizedData,
    };
  }

  private orderTablesForRestore(
    tableNames: string[],
    relationships: ForeignKeyRelation[],
  ) {
    const inDegree = new Map<string, number>();
    const graph = new Map<string, Set<string>>();

    for (const tableName of tableNames) {
      inDegree.set(tableName, 0);
      graph.set(tableName, new Set());
    }

    for (const relation of relationships) {
      const parent = relation.parent_table;
      const child = relation.child_table;

      if (
        parent === child ||
        !inDegree.has(parent) ||
        !inDegree.has(child)
      ) {
        continue;
      }

      const children = graph.get(parent);
      if (!children || children.has(child)) {
        continue;
      }

      children.add(child);
      inDegree.set(child, (inDegree.get(child) ?? 0) + 1);
    }

    const queue = tableNames
      .filter((tableName) => (inDegree.get(tableName) ?? 0) === 0)
      .sort();

    const ordered: string[] = [];
    const orderedSet = new Set<string>();

    while (queue.length) {
      const currentTable = queue.shift()!;
      if (orderedSet.has(currentTable)) {
        continue;
      }

      ordered.push(currentTable);
      orderedSet.add(currentTable);

      const children = Array.from(graph.get(currentTable) ?? []).sort();
      for (const childTable of children) {
        const nextDegree = (inDegree.get(childTable) ?? 0) - 1;
        inDegree.set(childTable, nextDegree);
        if (nextDegree === 0) {
          queue.push(childTable);
        }
      }

      queue.sort();
    }

    if (ordered.length < tableNames.length) {
      const remaining = tableNames
        .filter((tableName) => !orderedSet.has(tableName))
        .sort();
      ordered.push(...remaining);
    }

    return ordered;
  }

  private buildBackupFileName() {
    const iso = new Date().toISOString();
    const stamp = iso.replace(/[:.]/g, '-');
    return `backup-${stamp}.json`;
  }

  private getLocalBackupDirectory() {
    return resolveUploadsPath('backups', 'local');
  }

  private getCloudBackupDirectory() {
    const configuredOverride = this.readCloudDirectoryConfig()?.directory?.trim() || '';
    const rawPath =
      configuredOverride ||
      process.env.BACKUP_CLOUD_DIR?.trim() ||
      process.env.CLOUD_BACKUP_DIR?.trim() ||
      '';
    if (!rawPath) {
      return null;
    }

    return resolveConfiguredRuntimePath(rawPath);
  }

  private getCloudDirectoryConfigFilePath() {
    return resolveRuntimeDataPath('config', 'backup-cloud-directory.json');
  }

  private readCloudDirectoryConfig(): CloudDirectoryConfig | null {
    const configFilePath = this.getCloudDirectoryConfigFilePath();
    if (!existsSync(configFilePath)) {
      return null;
    }

    try {
      const payload = readFileSync(configFilePath, 'utf8');
      const parsed = JSON.parse(payload) as Partial<CloudDirectoryConfig>;
      if (typeof parsed.directory !== 'string' || !parsed.directory.trim()) {
        return null;
      }

      return {
        directory: parsed.directory.trim(),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date(0).toISOString(),
        updatedBy:
          typeof parsed.updatedBy === 'string' || parsed.updatedBy === null ? parsed.updatedBy : null,
      };
    } catch {
      return null;
    }
  }

  private getBackupAuditDirectory() {
    return resolveUploadsPath('backups', 'audit');
  }

  private async assertWritableDirectory(directoryPath: string) {
    await access(directoryPath, constants.W_OK);
  }

  private assertRestoreConfirmation(confirmationText: string) {
    const normalized = confirmationText?.trim().toUpperCase();
    if (normalized !== REQUIRED_RESTORE_CONFIRMATION) {
      throw new BadRequestException('Invalid restore confirmation text. Type RESTORE to continue.');
    }
  }

  private assertRestorePassword(inputPassword: string | undefined) {
    const expectedPassword = this.getRestorePassword();

    if (!inputPassword || !safePasswordCompare(inputPassword.trim(), expectedPassword)) {
      throw new BadRequestException('Invalid restore password.');
    }
  }

  private getRestorePassword() {
    return assertStrongSecret(process.env.BACKUP_RESTORE_PASSWORD?.trim(), {
      envName: 'BACKUP_RESTORE_PASSWORD',
      minLength: 12,
      disallowedValues: ['restore', 'backup', '123456'],
    });
  }

  private getBackupEncryptionKey() {
    return assertStrongSecret(process.env.BACKUP_ENCRYPTION_KEY?.trim(), {
      envName: 'BACKUP_ENCRYPTION_KEY',
      minLength: 32,
      disallowedValues: ['change-me', 'backup-encryption-key'],
    });
  }

  private isBackupEncryptionConfigured() {
    return Boolean(process.env.BACKUP_ENCRYPTION_KEY?.trim());
  }

  private isRestorePasswordConfigured() {
    return Boolean(process.env.BACKUP_RESTORE_PASSWORD?.trim());
  }

  private unwrapBackupPayload(payload: string, encryptedSource: boolean) {
    if (encryptedSource) {
      return decryptBackupPayload(payload, this.getBackupEncryptionKey());
    }

    if (!this.allowPlaintextBackupRestore()) {
      throw new BadRequestException(
        'Plaintext backup restore is disabled. Use encrypted backups or set BACKUP_ALLOW_PLAINTEXT_RESTORE=true.',
      );
    }

    return payload;
  }

  private allowPlaintextBackupRestore() {
    return process.env.BACKUP_ALLOW_PLAINTEXT_RESTORE === 'true';
  }

  private async detectEncryptedBackupFile(filePath: string) {
    try {
      const payload = await readFile(filePath, 'utf8');
      return isEncryptedBackupPayload(payload);
    } catch {
      return false;
    }
  }

  private async appendAuditEvent(event: {
    action: 'CREATE_BACKUP' | 'RESTORE_BACKUP' | 'DOWNLOAD_BACKUP' | 'UPDATE_CLOUD_DIRECTORY';
    actorId?: string;
    sourceScope: BackupScope | BackupTarget | 'UPLOAD';
    fileName: string;
    encrypted: boolean;
    note?: string | null;
    rowsInserted?: number;
    tableCount?: number;
  }) {
    const auditDirectory = this.getBackupAuditDirectory();
    await mkdir(auditDirectory, { recursive: true });

    const line = JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        action: event.action,
        actorId: event.actorId ?? null,
        scope: event.sourceScope,
        fileName: event.fileName,
        encrypted: event.encrypted,
        note: event.note ?? null,
        rowsInserted: event.rowsInserted ?? null,
        tableCount: event.tableCount ?? null,
      },
      null,
      0,
    );

    await appendFile(join(auditDirectory, BACKUP_AUDIT_FILE_NAME), `${line}\n`, 'utf8');
  }

  private async getRestorableTableNames(
    executor: Pick<PrismaService, '$queryRawUnsafe'>,
  ) {
    const tableRows = await executor.$queryRawUnsafe<Array<{ table_name: string }>>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);

    return tableRows
      .map((row) => row.table_name)
      .filter((tableName) => this.isSafeSqlIdentifier(tableName) && tableName !== '_prisma_migrations');
  }

  private async insertRowsIntoTable(
    executor: Pick<PrismaService, '$executeRawUnsafe'>,
    tableName: string,
    rows: Array<Record<string, unknown>>,
  ) {
    const columns = Array.from(
      new Set(
        rows.flatMap((row) =>
          Object.keys(row).filter((columnName) => this.isSafeSqlIdentifier(columnName)),
        ),
      ),
    );

    if (!columns.length) {
      return;
    }

    const chunkSize = 100;
    const tableIdentifier = this.quoteIdentifier(tableName);
    const columnList = columns.map((column) => this.quoteIdentifier(column)).join(', ');

    for (let start = 0; start < rows.length; start += chunkSize) {
      const chunk = rows.slice(start, start + chunkSize);
      const placeholders: string[] = [];
      const values: unknown[] = [];

      for (const row of chunk) {
        placeholders.push(`(${columns.map(() => '?').join(', ')})`);
        for (const column of columns) {
          values.push(this.normalizeSqlValue(row[column]));
        }
      }

      await executor.$executeRawUnsafe(
        `INSERT INTO ${tableIdentifier} (${columnList}) VALUES ${placeholders.join(', ')}`,
        ...values,
      );
    }
  }

  private normalizeSqlValue(value: unknown) {
    if (value === undefined) {
      return null;
    }

    if (value === null) {
      return null;
    }

    if (typeof value === 'object') {
      return JSON.stringify(value);
    }

    return value;
  }

  private quoteIdentifier(identifier: string) {
    if (!this.isSafeSqlIdentifier(identifier)) {
      throw new BadRequestException('Unsafe SQL identifier detected.');
    }

    return `\`${identifier}\``;
  }

  private assertSafeBackupFileName(fileName: string) {
    const normalizedFileName = basename(fileName.trim());
    if (!normalizedFileName || normalizedFileName !== fileName || extname(normalizedFileName).toLowerCase() !== '.json') {
      throw new BadRequestException('Invalid backup file name.');
    }

    if (!this.isSafeIdentifier(normalizedFileName)) {
      throw new BadRequestException('Invalid backup file name.');
    }

    return normalizedFileName;
  }

  private isSafeIdentifier(value: string) {
    return /^[a-zA-Z0-9._-]+$/.test(value);
  }

  private isSafeSqlIdentifier(value: string) {
    return /^[a-zA-Z0-9_]+$/.test(value);
  }
}

function safePasswordCompare(input: string, expected: string) {
  const inputHash = createHash('sha256').update(input).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(inputHash, expectedHash);
}
