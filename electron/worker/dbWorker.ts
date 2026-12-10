import crypto from 'node:crypto';
import type { TransferTableSummary, WorkerRequest, WorkerResponse } from '../../src/types/database';
import { MssqlDriver } from './drivers/mssql';
import { MysqlDriver } from './drivers/mysql';
import { PostgresDriver } from './drivers/postgres';
import { SqliteDriver } from './drivers/sqlite';
import type { DatabaseDriver } from './drivers/types';
import { transferTablesBetweenDrivers } from './transfer';

const activeDrivers = new Map<string, { driver: DatabaseDriver; type: WorkerRequest['targetDriver'] | string }>();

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
          await existing.driver.disconnect().catch(() => undefined);
          activeDrivers.delete(req.connectionId);
        }
        const driver = createDriver(req.config.driver);
        const info = await driver.connect(req.config);
        activeDrivers.set(req.connectionId, { driver, type: req.config.driver });
        return { requestId: req.requestId, ok: true, data: info };
      }

      case 'disconnect': {
        if (req.connectionId) {
          const existing = activeDrivers.get(req.connectionId);
          if (existing) {
            await existing.driver.disconnect();
            activeDrivers.delete(req.connectionId);
          }
        }
        return { requestId: req.requestId, ok: true, data: true };
      }

      case 'listSchemas': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        const schemas = await entry.driver.listSchemas();
        return { requestId: req.requestId, ok: true, data: schemas };
      }

      case 'listTables': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        const tables = await entry.driver.listTables(req.schema ?? 'main');
        return { requestId: req.requestId, ok: true, data: tables };
      }

      case 'getTableColumns': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table) throw new Error('Tablo adı belirtilmedi');
        const columns = await entry.driver.getTableColumns(req.schema ?? 'main', req.table);
        return { requestId: req.requestId, ok: true, data: columns };
      }

      case 'getForeignKeys': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        const fks = await entry.driver.getForeignKeys(req.schema ?? 'main');
        return { requestId: req.requestId, ok: true, data: fks };
      }

      case 'executeQuery': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.sql || !req.queryId) throw new Error('Sorgu metni veya kimliği eksik');
        const result = await entry.driver.executeQuery(req.queryId, req.sql, req.params);
        return { requestId: req.requestId, ok: true, data: result };
      }

      case 'cancelQuery': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry || !req.queryId) {
          return { requestId: req.requestId, ok: true, data: false };
        }
        const cancelled = await entry.driver.cancelQuery(req.queryId);
        return { requestId: req.requestId, ok: true, data: cancelled };
      }

      case 'createSampleSqlite': {
        if (!req.filePath) throw new Error('Örnek veritabanı dosya yolu eksik');
        SqliteDriver.createSampleDatabase(req.filePath);
        return { requestId: req.requestId, ok: true, data: req.filePath };
      }

      case 'fetchTableRows': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.options) throw new Error('Tablo veya sayfalama seçenekleri eksik');
        const rowsRes = await entry.driver.fetchTableRows(req.schema ?? 'main', req.table, req.options);
        return { requestId: req.requestId, ok: true, data: rowsRes };
      }

      case 'updateCell': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.pkColumn || !req.targetColumn) {
          throw new Error('Güncelleme parametreleri eksik');
        }
        const affected = await entry.driver.updateCell(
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
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.values) throw new Error('Eklenecek satır verisi eksik');
        const affected = await entry.driver.insertRow(req.schema ?? 'main', req.table, req.values);
        return { requestId: req.requestId, ok: true, data: affected };
      }

      case 'deleteRows': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif veritabanı bağlantısı bulunamadı');
        if (!req.table || !req.pkColumn || !req.pkValues) {
          throw new Error('Silme parametreleri eksik');
        }
        const affected = await entry.driver.deleteRows(
          req.schema ?? 'main',
          req.table,
          req.pkColumn,
          req.pkValues,
        );
        return { requestId: req.requestId, ok: true, data: affected };
      }

      case 'inspectSqliteFile': {
        if (!req.filePath) throw new Error('SQLite dosya yolu eksik');
        const tempDriver = new SqliteDriver();
        await tempDriver.connect({
          id: 'inspect-sqlite',
          name: 'Inspect',
          driver: 'sqlite',
          env: 'local',
          filePath: req.filePath,
          createdAt: '',
          updatedAt: '',
        });
        try {
          const tables = await tempDriver.listTables('main');
          const summary: TransferTableSummary[] = [];
          for (const tbl of tables) {
            if (tbl.type !== 'table') continue;
            const rowsRes = await tempDriver.fetchTableRows('main', tbl.name, { limit: 1, offset: 0 });
            summary.push({ schema: 'main', name: tbl.name, rowCount: rowsRes.totalCount });
          }
          return { requestId: req.requestId, ok: true, data: summary };
        } finally {
          await tempDriver.disconnect();
        }
      }

      case 'transferFromSqlite': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif hedef veritabanı bağlantısı bulunamadı');
        if (!req.filePath || !req.tableNames) throw new Error('Kaynak SQLite veya tablo listesi eksik');
        const src = new SqliteDriver();
        await src.connect({
          id: 'src-sqlite',
          name: 'Src',
          driver: 'sqlite',
          env: 'local',
          filePath: req.filePath,
          createdAt: '',
          updatedAt: '',
        });
        try {
          const res = await transferTablesBetweenDrivers(
            src,
            'main',
            entry.driver,
            (entry.type as 'sqlite' | 'postgres' | 'mysql' | 'mssql') ?? 'sqlite',
            req.targetSchema ?? 'main',
            req.tableNames,
            req.createIfMissing ?? true,
          );
          return { requestId: req.requestId, ok: true, data: res };
        } finally {
          await src.disconnect();
        }
      }

      case 'exportToSqliteFile': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif kaynak veritabanı bağlantısı bulunamadı');
        if (!req.filePath || !req.tableNames) throw new Error('Hedef SQLite dosya yolu veya tablo listesi eksik');
        const target = new SqliteDriver();
        await target.connect({
          id: `exp-sqlite-${crypto.randomUUID()}`,
          name: 'Export',
          driver: 'sqlite',
          env: 'local',
          filePath: req.filePath,
          createdAt: '',
          updatedAt: '',
        });
        try {
          const res = await transferTablesBetweenDrivers(
            entry.driver,
            req.schema ?? 'main',
            target,
            'sqlite',
            'main',
            req.tableNames,
            true,
          );
          return { requestId: req.requestId, ok: true, data: res };
        } finally {
          await target.disconnect();
        }
      }

      case 'listTablesForConfig': {
        if (!req.config) throw new Error('Kaynak bağlantı yapılandırması eksik');
        const src = createDriver(req.config.driver);
        await src.connect(req.config);
        try {
          const schemas = await src.listSchemas();
          const firstSchema = schemas[0]?.name ?? 'main';
          const tables = await src.listTables(firstSchema);
          const summary: TransferTableSummary[] = [];
          for (const tbl of tables) {
            if (tbl.type !== 'table') continue;
            const rowsRes = await src.fetchTableRows(firstSchema, tbl.name, { limit: 1, offset: 0 });
            summary.push({ schema: firstSchema, name: tbl.name, rowCount: rowsRes.totalCount });
          }
          return { requestId: req.requestId, ok: true, data: summary };
        } finally {
          await src.disconnect();
        }
      }

      case 'transferBetweenConnections': {
        const entry = activeDrivers.get(req.connectionId ?? '');
        if (!entry) throw new Error('Aktif hedef veritabanı bağlantısı bulunamadı');
        if (!req.config || !req.tableNames) throw new Error('Kaynak bağlantı veya tablo listesi eksik');
        const src = createDriver(req.config.driver);
        await src.connect(req.config);
        try {
          const res = await transferTablesBetweenDrivers(
            src,
            req.schema ?? 'main',
            entry.driver,
            (entry.type as 'sqlite' | 'postgres' | 'mysql' | 'mssql') ?? 'sqlite',
            req.targetSchema ?? 'main',
            req.tableNames,
            req.createIfMissing ?? true,
          );
          return { requestId: req.requestId, ok: true, data: res };
        } finally {
          await src.disconnect();
        }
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
