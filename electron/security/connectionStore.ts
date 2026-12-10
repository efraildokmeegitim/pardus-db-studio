import fs from 'node:fs';
import path from 'node:path';
import type { ConnectionConfig } from '../../src/types/database';
import {
  decryptSecret,
  encryptSecret,
  ensureConfigDir,
  type EncryptedPayload,
  type SafeStorageAdapter,
} from './credentials';

interface StoredConnection extends Omit<ConnectionConfig, 'password' | 'hasPassword'> {
  encryptedPassword?: EncryptedPayload;
}

export class ConnectionStore {
  private readonly filePath: string;
  private readonly configDir: string;
  private readonly safeStorage?: SafeStorageAdapter;

  constructor(configDir?: string, safeStorage?: SafeStorageAdapter) {
    this.configDir = ensureConfigDir(configDir);
    this.filePath = path.join(this.configDir, 'connections.json');
    this.safeStorage = safeStorage;
  }

  private readAllRaw(): StoredConnection[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    try {
      const content = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(content);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeAllRaw(items: StoredConnection[]): void {
    ensureConfigDir(this.configDir);
    fs.writeFileSync(this.filePath, JSON.stringify(items, null, 2), { mode: 0o600 });
  }

  listPublic(): ConnectionConfig[] {
    return this.readAllRaw().map(({ encryptedPassword, ...rest }) => ({
      ...rest,
      hasPassword: Boolean(encryptedPassword),
    }));
  }

  getWithSecret(id: string): ConnectionConfig | undefined {
    const found = this.readAllRaw().find((item) => item.id === id);
    if (!found) return undefined;

    const { encryptedPassword, ...rest } = found;
    let password: string | undefined;
    if (encryptedPassword) {
      password = decryptSecret(encryptedPassword, this.safeStorage, this.configDir);
    }
    return {
      ...rest,
      password,
      hasPassword: Boolean(encryptedPassword),
    };
  }

  save(input: ConnectionConfig): ConnectionConfig {
    const items = this.readAllRaw();
    const existingIndex = items.findIndex((item) => item.id === input.id);
    const existing = existingIndex >= 0 ? items[existingIndex] : undefined;

    let encryptedPassword = existing?.encryptedPassword;
    if (typeof input.password === 'string' && input.password.length > 0) {
      encryptedPassword = encryptSecret(input.password, this.safeStorage, this.configDir);
    } else if (input.password === '') {
      encryptedPassword = undefined;
    }

    const { password: _ignored, hasPassword: _ignoredFlag, ...clean } = input;
    const record: StoredConnection = {
      ...clean,
      updatedAt: new Date().toISOString(),
      createdAt: existing?.createdAt ?? input.createdAt ?? new Date().toISOString(),
      encryptedPassword,
    };

    if (existingIndex >= 0) {
      items[existingIndex] = record;
    } else {
      items.push(record);
    }

    this.writeAllRaw(items);
    const { encryptedPassword: storedEnc, ...publicData } = record;
    return {
      ...publicData,
      hasPassword: Boolean(storedEnc),
    };
  }

  delete(id: string): boolean {
    const items = this.readAllRaw();
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) {
      return false;
    }
    this.writeAllRaw(next);
    return true;
  }
}
