import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface EncryptedPayload {
  method: 'safeStorage' | 'aes-256-gcm';
  data: string;
  iv?: string;
  tag?: string;
}

export interface SafeStorageAdapter {
  isEncryptionAvailable: () => boolean;
  encryptString: (plainText: string) => Buffer;
  decryptString: (encrypted: Buffer) => string;
}

const DEFAULT_CONFIG_DIR = path.join(os.homedir(), '.config', 'pardus-db-studio');

export function ensureConfigDir(configDir = DEFAULT_CONFIG_DIR): string {
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  }
  return configDir;
}

function getOrCreateMasterKey(configDir = DEFAULT_CONFIG_DIR): Buffer {
  ensureConfigDir(configDir);
  const keyPath = path.join(configDir, '.master.key');
  if (fs.existsSync(keyPath)) {
    const hex = fs.readFileSync(keyPath, 'utf8').trim();
    const buf = Buffer.from(hex, 'hex');
    if (buf.length === 32) {
      return buf;
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key.toString('hex'), { mode: 0o600 });
  return key;
}

export function encryptSecret(
  plainText: string,
  safeStorage?: SafeStorageAdapter,
  configDir = DEFAULT_CONFIG_DIR,
): EncryptedPayload {
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(plainText);
    return {
      method: 'safeStorage',
      data: encrypted.toString('base64'),
    };
  }

  const key = getOrCreateMasterKey(configDir);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    method: 'aes-256-gcm',
    data: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

export function decryptSecret(
  payload: EncryptedPayload,
  safeStorage?: SafeStorageAdapter,
  configDir = DEFAULT_CONFIG_DIR,
): string {
  if (payload.method === 'safeStorage') {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      throw new Error('Sistem anahtarlığı (safeStorage) kullanılamıyor');
    }
    return safeStorage.decryptString(Buffer.from(payload.data, 'base64'));
  }

  if (!payload.iv || !payload.tag) {
    throw new Error('Şifrelenmiş veri bozuk (IV veya AuthTag eksik)');
  }

  const key = getOrCreateMasterKey(configDir);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.data, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
