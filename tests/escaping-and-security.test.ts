import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConnectionStore } from '../electron/security/connectionStore';
import { decryptSecret, encryptSecret } from '../electron/security/credentials';
import { escapeIdentifier, qualifyTableName } from '../electron/worker/drivers/escaping';

const tempDirs: string[] = [];

function makeTempConfigDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pardus-sec-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('SQL Identifier Escaping', () => {
  it('tüm veritabanı lehçeleri için tanımlayıcıları güvenli şekilde kaçırır', () => {
    expect(escapeIdentifier('postgres', 'kullanici"adi')).toBe('"kullanici""adi"');
    expect(escapeIdentifier('sqlite', 'siparis_kalemleri')).toBe('"siparis_kalemleri"');
    expect(escapeIdentifier('mysql', 'urun`tablosu')).toBe('`urun``tablosu`');
    expect(escapeIdentifier('mssql', 'tablo]adi')).toBe('[tablo]]adi]');
  });

  it('şema ve tablo adını lehçeye göre birleştirir', () => {
    expect(qualifyTableName('postgres', 'public', 'users')).toBe('"public"."users"');
    expect(qualifyTableName('sqlite', 'main', 'users')).toBe('"users"');
    expect(qualifyTableName('mysql', 'shop', 'orders')).toBe('`shop`.`orders`');
  });

  it('boş veya null byte içeren tanımlayıcıyı reddeder', () => {
    expect(() => escapeIdentifier('postgres', '')).toThrow();
    expect(() => escapeIdentifier('postgres', 'bad\0name')).toThrow();
  });
});

describe('AES-256-GCM Kimlik Bilgisi Şifreleme ve ConnectionStore', () => {
  it('şifreyi AES-256-GCM ile şifreler ve geri çözer', () => {
    const dir = makeTempConfigDir();
    const secret = 'Pardus!2026_ÇokGizliŞifre';
    const encrypted = encryptSecret(secret, undefined, dir);

    expect(encrypted.method).toBe('aes-256-gcm');
    expect(encrypted.data).not.toContain(secret);

    const decrypted = decryptSecret(encrypted, undefined, dir);
    expect(decrypted).toBe(secret);
  });

  it('ConnectionStore şifreyi düz metin saklamaz ve listPublic ile dışarı sızdırmaz', () => {
    const dir = makeTempConfigDir();
    const store = new ConnectionStore(dir);

    store.save({
      id: 'pg-1',
      name: 'Yerel PG',
      driver: 'postgres',
      env: 'local',
      host: 'localhost',
      port: 5432,
      database: 'app',
      username: 'postgres',
      password: 'super-secret-password',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const rawFile = fs.readFileSync(path.join(dir, 'connections.json'), 'utf8');
    expect(rawFile).not.toContain('super-secret-password');

    const publicList = store.listPublic();
    expect(publicList).toHaveLength(1);
    expect(publicList[0]?.hasPassword).toBe(true);
    expect(publicList[0]?.password).toBeUndefined();

    const withSecret = store.getWithSecret('pg-1');
    expect(withSecret?.password).toBe('super-secret-password');
  });
});
