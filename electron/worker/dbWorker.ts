import type { WorkerRequest, WorkerResponse } from '../../src/types/database';
import { MssqlDriver } from './drivers/mssql';
import { MysqlDriver } from './drivers/mysql';
import { PostgresDriver } from './drivers/postgres';
import { SqliteDriver } from './drivers/sqlite';
import type { DatabaseDriver } from './drivers/types';

const activeDrivers = new Map<string, DatabaseDriver>();

function createDriver(driverType: string): DatabaseDriver {
  switch (driverType) {
    case 'sqlite':
      return new SqliteDriver();
    case 'postgres':
      return new PostgresDriver();
    case 'mysql':
      return new MysqlDriver();
    case 'mssql':
      return new MssqlDriver();
    default:
      throw new Error(`Bu sürücü henüz etkinleştirilmedi: ${driverType}`);
  }
}

async function handleRequest(req: WorkerRequest): Promise<WorkerResponse> {
  try {
    switch (req.action) {
      case 'testConnection': {
        if (!req.config) throw new Error('Bağlantı yapılandırması eksik');
        const driver = createDriver(req.config.driver);
        const result = await driver.testConnection(req.config);
        return { requestId: req.requestId, ok: true, data: result };
      }

      case 'connect': {
        if (!req.connectionId || !req.config) {
          throw new Error('Bağlantı kimliği veya yapılandırması eksik');
        }
        const existing = activeDrivers.get(req.connectionId);
        if (existing) {
          await existing.disconnect().catch(() => undefined);
          activeDrivers.delete(req.connectionId);
        }
        const driver = createDriver(req.config.driver);
        const info = await driver.connect(req.config);
        activeDrivers.set(req.connectionId, driver);
        return { requestId: req.requestId, ok: true, data: info };
      }

      case 'disconnect': {
        if (req.connectionId) {
          const existing = activeDrivers.get(req.connectionId);
          if (existing) {
            await existing.disconnect();
            activeDrivers.delete(req.connectionId);
          }
        }
        return { requestId: req.requestId, ok: true, data: true };
      }

      case 'listSchemas': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        const schemas = await driver.listSchemas();
        return { requestId: req.requestId, ok: true, data: schemas };
      }

      case 'listTables': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        const tables = await driver.listTables(req.schema ?? 'main');
        return { requestId: req.requestId, ok: true, data: tables };
      }

      case 'getTableColumns': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table) throw new Error('Tablo adı belirtilmedi');
        const columns = await driver.getTableColumns(req.schema ?? 'main', req.table);
        return { requestId: req.requestId, ok: true, data: columns };
      }

      case 'getForeignKeys': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        const fks = await driver.getForeignKeys(req.schema ?? 'main');
        return { requestId: req.requestId, ok: true, data: fks };
      }

      case 'executeQuery': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.sql || !req.queryId) throw new Error('Sorgu metni veya kimliği eksik');
        const result = await driver.executeQuery(req.queryId, req.sql, req.params);
        return { requestId: req.requestId, ok: true, data: result };
      }

      case 'cancelQuery': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver || !req.queryId) {
          return { requestId: req.requestId, ok: true, data: false };
        }
        const cancelled = await driver.cancelQuery(req.queryId);
        return { requestId: req.requestId, ok: true, data: cancelled };
      }

      case 'createSampleSqlite': {
        if (!req.filePath) throw new Error('Örnek veritabanı dosya yolu eksik');
        SqliteDriver.createSampleDatabase(req.filePath);
        return { requestId: req.requestId, ok: true, data: req.filePath };
      }

      case 'fetchTableRows': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.options) throw new Error('Tablo veya sayfalama seçenekleri eksik');
        const rowsRes = await driver.fetchTableRows(req.schema ?? 'main', req.table, req.options);
        return { requestId: req.requestId, ok: true, data: rowsRes };
      }

      case 'updateCell': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.pkColumn || !req.targetColumn) {
          throw new Error('Güncelleme parametreleri eksik');
        }
        const affected = await driver.updateCell(
          req.schema ?? 'main',
          req.table,
          req.pkColumn,
          req.pkValue,
          req.targetColumn,
          req.newValue,
        );
        return { requestId: req.requestId, ok: true, data: affected };
      }

      case 'insertRow': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.values) throw new Error('Eklenecek satır verisi eksik');
        const affected = await driver.insertRow(req.schema ?? 'main', req.table, req.values);
        return { requestId: req.requestId, ok: true, data: affected };
      }

      case 'deleteRows': {
        const driver = activeDrivers.get(req.connectionId ?? '');
        if (!driver) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.pkColumn || !req.pkValues) {
          throw new Error('Silme parametreleri eksik');
        }
        const affected = await driver.deleteRows(
          req.schema ?? 'main',
          req.table,
          req.pkColumn,
          req.pkValues,
        );
        return { requestId: req.requestId, ok: true, data: affected };
      }

      default:
        throw new Error(`Bilinmeyen worker komutu: ${String(req.action)}`);
    }
  } catch (err) {
    return {
      requestId: req.requestId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const port = process.parentPort;
if (port) {
  port.on('message', async (event) => {
    const req = event.data as WorkerRequest;
    const res = await handleRequest(req);
    port.postMessage(res);
  });
}
