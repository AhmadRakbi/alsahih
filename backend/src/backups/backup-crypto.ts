import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import { BadRequestException } from '@nestjs/common';

export const ENCRYPTED_BACKUP_FORMAT = 'encrypted-backup-v1';

type EncryptedBackupEnvelope = {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  algorithm: 'aes-256-gcm';
  kdf: 'scrypt';
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
  createdAt: string;
};

const AES_ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;

export function encryptBackupPayload(payload: string, passphrase: string) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, KEY_LENGTH);

  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope: EncryptedBackupEnvelope = {
    format: ENCRYPTED_BACKUP_FORMAT,
    algorithm: 'aes-256-gcm',
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    createdAt: new Date().toISOString(),
  };

  return JSON.stringify(envelope, null, 2);
}

export function decryptBackupPayload(payload: string, passphrase: string) {
  const envelope = parseEncryptedEnvelope(payload);
  if (!envelope) {
    throw new BadRequestException('Backup payload is not encrypted.');
  }

  try {
    const salt = Buffer.from(envelope.salt, 'base64');
    const iv = Buffer.from(envelope.iv, 'base64');
    const authTag = Buffer.from(envelope.authTag, 'base64');
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    const key = scryptSync(passphrase, salt, KEY_LENGTH);

    const decipher = createDecipheriv(AES_ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString('utf8');
  } catch {
    throw new BadRequestException('Unable to decrypt backup payload. Check backup encryption key.');
  }
}

export function isEncryptedBackupPayload(payload: string) {
  return Boolean(parseEncryptedEnvelope(payload));
}

function parseEncryptedEnvelope(payload: string): EncryptedBackupEnvelope | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const candidate = parsed as Partial<EncryptedBackupEnvelope>;
  if (candidate.format !== ENCRYPTED_BACKUP_FORMAT) {
    return null;
  }

  if (
    candidate.algorithm !== 'aes-256-gcm' ||
    candidate.kdf !== 'scrypt' ||
    typeof candidate.salt !== 'string' ||
    typeof candidate.iv !== 'string' ||
    typeof candidate.authTag !== 'string' ||
    typeof candidate.ciphertext !== 'string'
  ) {
    return null;
  }

  return candidate as EncryptedBackupEnvelope;
}
