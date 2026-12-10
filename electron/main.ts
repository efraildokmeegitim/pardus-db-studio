import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
  utilityProcess,
  type UtilityProcess,
} from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ColumnInfo,
  ConnectionConfig,
  ConnectionTestResult,
  ForeignKeyInfo,
  QueryResult,
  SchemaInfo,
  TableInfo,
  TableRowsOptions,
  TableRowsResult,
  TransferResult,
  TransferTableSummary,
  WorkerRequest,
  WorkerResponse,
} from '../src/types/database';
import { ConnectionStore } from './security/connectionStore';

let mainWindow: BrowserWindow | null = null;
let dbWorker: UtilityProcess | null = null;
let connectionStore: ConnectionStore;
let isQuitting = false;

const pendingRequests = new Map<
  string,
  {
    resolve: (value: unknown) => void;
    reject: (reason: Error) => void;
  }
>();

function getWorkerPath(): string {
  return path.join(__dirname, 'worker', 'dbWorker.js');
}

function startDbWorker(): void {
  if (dbWorker) return;

  dbWorker = utilityProcess.fork(getWorkerPath());
  dbWorker.on('message', (data: WorkerResponse) => {
    const pending = pendingRequests.get(data.requestId);
    if (!pending) return;
    pendingRequests.delete(data.requestId);
    if (data.ok) {
      pending.resolve(data.data);
    } else {
      pending.reject(new Error(data.error || 'Bilinmeyen veritabanı hatası'));
    }
  });

  dbWorker.on('exit', (code) => {
    dbWorker = null;
    for (const [id, pending] of pendingRequests.entries()) {
      pending.reject(new Error(`Veritabanı worker süreci kapandı (kod: ${code})`));
      pendingRequests.delete(id);
    }
    if (!isQuitting) {
      startDbWorker();
    }
  });
}

function sendWorkerRequest<T>(payload: Omit<WorkerRequest, 'requestId'>): Promise<T> {
  if (!dbWorker) {
    startDbWorker();
  }
  const requestId = crypto.randomUUID();
  return new Promise<T>((resolve, reject) => {
    pendingRequests.set(requestId, {
      resolve: (v) => resolve(v as T),
      reject,
    });
    dbWorker?.postMessage({ ...payload, requestId } satisfies WorkerRequest);
  });
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '..', 'dist', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0E1116',
    title: 'Pardus DB Studio',
    icon: resolveAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5188';
  if (!app.isPackaged) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function resolveSecretConfig(config: ConnectionConfig): ConnectionConfig {
  if (config.password !== undefined && config.password !== '') {
    return config;
  }
  const stored = connectionStore.getWithSecret(config.id);
  if (stored?.password) {
    return { ...config, password: stored.password };
  }
  return config;
}

function registerIpcHandlers(): void {
  ipcMain.handle('connections:list', () => connectionStore.listPublic());

  ipcMain.handle('connections:save', (_event, config: ConnectionConfig) => {
    return connectionStore.save(config);
  });

  ipcMain.handle('connections:delete', async (_event, id: string) => {
    await sendWorkerRequest<boolean>({ action: 'disconnect', connectionId: id }).catch(() => false);
    return connectionStore.delete(id);
  });

  ipcMain.handle('connections:test', async (_event, config: ConnectionConfig) => {
    const resolved = resolveSecretConfig(config);
    return sendWorkerRequest<ConnectionTestResult>({
      action: 'testConnection',
      config: resolved,
    });
  });

  ipcMain.handle('db:connect', async (_event, id: string) => {
    const stored = connectionStore.getWithSecret(id);
    if (!stored) {
      throw new Error('Kayıtlı bağlantı bulunamadı');
    }
    return sendWorkerRequest<{ serverVersion: string }>({
      action: 'connect',
      connectionId: id,
      config: stored,
    });
  });

  ipcMain.handle('db:disconnect', async (_event, id: string) => {
    return sendWorkerRequest<boolean>({
      action: 'disconnect',
      connectionId: id,
    });
  });

  ipcMain.handle('db:listSchemas', async (_event, connectionId: string) => {
    return sendWorkerRequest<SchemaInfo[]>({
      action: 'listSchemas',
      connectionId,
    });
  });

  ipcMain.handle('db:listTables', async (_event, connectionId: string, schema: string) => {
    return sendWorkerRequest<TableInfo[]>({
      action: 'listTables',
      connectionId,
      schema,
    });
  });

  ipcMain.handle(
    'db:getTableColumns',
    async (_event, connectionId: string, schema: string, table: string) => {
      return sendWorkerRequest<ColumnInfo[]>({
        action: 'getTableColumns',
        connectionId,
        schema,
        table,
      });
    },
  );

  ipcMain.handle('db:getForeignKeys', async (_event, connectionId: string, schema: string) => {
    return sendWorkerRequest<ForeignKeyInfo[]>({
      action: 'getForeignKeys',
      connectionId,
      schema,
    });
  });

  ipcMain.handle(
    'db:executeQuery',
    async (_event, connectionId: string, queryId: string, sql: string, params?: unknown[]) => {
      return sendWorkerRequest<QueryResult>({
        action: 'executeQuery',
        connectionId,
        queryId,
        sql,
        params,
      });
    },
  );

  ipcMain.handle('db:cancelQuery', async (_event, connectionId: string, queryId: string) => {
    return sendWorkerRequest<boolean>({
      action: 'cancelQuery',
      connectionId,
      queryId,
    });
  });

  ipcMain.handle(
    'db:fetchTableRows',
    async (_event, connectionId: string, schema: string, table: string, options: TableRowsOptions) => {
      return sendWorkerRequest<TableRowsResult>({
        action: 'fetchTableRows',
        connectionId,
        schema,
        table,
        options,
      });
    },
  );

  ipcMain.handle(
    'db:updateCell',
    async (
      _event,
      connectionId: string,
      schema: string,
      table: string,
      pkColumn: string,
      pkValue: unknown,
      targetColumn: string,
      newValue: unknown,
    ) => {
      return sendWorkerRequest<number>({
        action: 'updateCell',
        connectionId,
        schema,
        table,
        pkColumn,
        pkValue,
        targetColumn,
        newValue,
      });
    },
  );

  ipcMain.handle(
    'db:insertRow',
    async (_event, connectionId: string, schema: string, table: string, values: Record<string, unknown>) => {
      return sendWorkerRequest<number>({
        action: 'insertRow',
        connectionId,
        schema,
        table,
        values,
      });
    },
  );

  ipcMain.handle(
    'db:deleteRows',
    async (_event, connectionId: string, schema: string, table: string, pkColumn: string, pkValues: unknown[]) => {
      return sendWorkerRequest<number>({
        action: 'deleteRows',
        connectionId,
        schema,
        table,
        pkColumn,
        pkValues,
      });
    },
  );

  ipcMain.handle('db:inspectSqliteFile', async (_event, filePath: string) => {
    return sendWorkerRequest<TransferTableSummary[]>({
      action: 'inspectSqliteFile',
      filePath,
    });
  });

  ipcMain.handle(
    'db:transferFromSqlite',
    async (
      _event,
      filePath: string,
      targetConnectionId: string,
      targetSchema: string,
      tableNames: string[],
      createIfMissing = true,
    ) => {
      return sendWorkerRequest<TransferResult>({
        action: 'transferFromSqlite',
        filePath,
        connectionId: targetConnectionId,
        targetSchema,
        tableNames,
        createIfMissing,
      });
    },
  );

  ipcMain.handle(
    'db:exportToSqliteFile',
    async (
      _event,
      sourceConnectionId: string,
      sourceSchema: string,
      tableNames: string[],
      targetFilePath: string,
    ) => {
      return sendWorkerRequest<TransferResult>({
        action: 'exportToSqliteFile',
        connectionId: sourceConnectionId,
        schema: sourceSchema,
        tableNames,
        filePath: targetFilePath,
      });
    },
  );

  ipcMain.handle('db:listTablesForConnection', async (_event, sourceConnectionId: string) => {
    const stored = connectionStore.getWithSecret(sourceConnectionId);
    if (!stored) throw new Error('Kaynak bağlantı bulunamadı');
    return sendWorkerRequest<TransferTableSummary[]>({
      action: 'listTablesForConfig',
      config: stored,
    });
  });

  ipcMain.handle(
    'db:transferFromConnection',
    async (
      _event,
      sourceConnectionId: string,
      sourceSchema: string,
      targetConnectionId: string,
      targetSchema: string,
      tableNames: string[],
      createIfMissing = true,
    ) => {
      const stored = connectionStore.getWithSecret(sourceConnectionId);
      if (!stored) throw new Error('Kaynak bağlantı bulunamadı');
      return sendWorkerRequest<TransferResult>({
        action: 'transferBetweenConnections',
        config: stored,
        schema: sourceSchema,
        connectionId: targetConnectionId,
        targetSchema,
        tableNames,
        createIfMissing,
      });
    },
  );

  ipcMain.handle('db:createSampleSqlite', async () => {
    const samplePath = path.join(app.getPath('userData'), 'samples', 'pardus_ornek.db');
    await sendWorkerRequest<string>({
      action: 'createSampleSqlite',
      filePath: samplePath,
    });
    const now = new Date().toISOString();
    const config: ConnectionConfig = {
      id: 'sample-pardus-sqlite',
      name: 'Pardus Örnek E-Ticaret (SQLite)',
      driver: 'sqlite',
      env: 'local',
      filePath: samplePath,
      createdAt: now,
      updatedAt: now,
    };
    return connectionStore.save(config);
  });

  ipcMain.handle('dialog:openSqliteFile', async () => {
    const res = await dialog.showOpenDialog({
      title: 'SQLite Veritabanı Seç',
      properties: ['openFile'],
      filters: [
        { name: 'SQLite Veritabanı', extensions: ['db', 'sqlite', 'sqlite3'] },
        { name: 'Tüm Dosyalar', extensions: ['*'] },
      ],
    });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dialog:saveSqliteFile', async () => {
    const res = await dialog.showSaveDialog({
      title: 'Yeni SQLite Veritabanı Oluştur',
      defaultPath: 'yeni_veritabani.db',
      filters: [{ name: 'SQLite Veritabanı', extensions: ['db', 'sqlite', 'sqlite3'] }],
    });
    return res.canceled ? null : (res.filePath ?? null);
  });
}

app.whenReady().then(() => {
  connectionStore = new ConnectionStore(undefined, safeStorage);
  startDbWorker();
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  dbWorker?.kill();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
