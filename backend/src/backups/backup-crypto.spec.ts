import { BadRequestException } from '@nestjs/common';
import {
  ENCRYPTED_BACKUP_FORMAT,
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupPayload,
} from './backup-crypto';

describe('backup-crypto', () => {
  const passphrase = 'StrongBackupPassphrase#2026';
  const payload = JSON.stringify(
    {
      version: 1,
      data: {
        products: [{ id: 'p1', name: 'Milk' }],
      },
    },
    null,
    2,
  );

  it('encrypts and decrypts payload successfully', () => {
    const encrypted = encryptBackupPayload(payload, passphrase);
    const decrypted = decryptBackupPayload(encrypted, passphrase);

    expect(decrypted).toBe(payload);
  });

  it('marks encrypted payload with the expected format', () => {
    const encrypted = encryptBackupPayload(payload, passphrase);
    const parsed = JSON.parse(encrypted) as { format?: string };

    expect(parsed.format).toBe(ENCRYPTED_BACKUP_FORMAT);
    expect(isEncryptedBackupPayload(encrypted)).toBe(true);
    expect(isEncryptedBackupPayload(payload)).toBe(false);
  });

  it('throws when using a wrong decryption passphrase', () => {
    const encrypted = encryptBackupPayload(payload, passphrase);

    expect(() => decryptBackupPayload(encrypted, 'WrongPassphrase#2026')).toThrow(BadRequestException);
  });

  it('throws when trying to decrypt plaintext payload', () => {
    expect(() => decryptBackupPayload(payload, passphrase)).toThrow(BadRequestException);
  });
});
