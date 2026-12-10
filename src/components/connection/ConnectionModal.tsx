import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CheckCircle2, FilePlus2, FolderOpen, Loader2, X, XCircle } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import type {
  ConnectionConfig,
  ConnectionEnv,
  ConnectionTestResult,
  DbDriverType,
} from '../../types/database';

export const ConnectionModal: React.FC = () => {
  const t = useT();
  const {
    connectionModalOpen,
    editingConnection,
    closeConnectionModal,
    saveConnection,
    connectTo,
  } = useAppStore();

  const [driver, setDriver] = useState<DbDriverType>('sqlite');
  const [name, setName] = useState('');
  const [env, setEnv] = useState<ConnectionEnv>('local');
  const [filePath, setFilePath] = useState('');
  const [host, setHost] = useState('localhost');
  const [port, setPort] = useState(5432);
  const [database, setDatabase] = useState('postgres');
  const [username, setUsername] = useState('postgres');
  const [password, setPassword] = useState('');
  const [ssl, setSsl] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!connectionModalOpen) return;
    setTestResult(null);
    if (editingConnection) {
      setDriver(editingConnection.driver);
      setName(editingConnection.name);
      setEnv(editingConnection.env);
      setFilePath(editingConnection.filePath ?? '');
      setHost(editingConnection.host ?? 'localhost');
      setPort(editingConnection.port ?? 5432);
      setDatabase(editingConnection.database ?? 'postgres');
      setUsername(editingConnection.username ?? 'postgres');
      setPassword('');
      setSsl(Boolean(editingConnection.ssl));
    } else {
      setDriver('sqlite');
      setName('');
      setEnv('local');
      setFilePath('');
      setHost('localhost');
      setPort(5432);
      setDatabase('postgres');
      setUsername('postgres');
      setPassword('');
      setSsl(false);
    }
  }, [connectionModalOpen, editingConnection]);

  const buildConfig = (): ConnectionConfig => {
    const now = new Date().toISOString();
    return {
      id: editingConnection?.id ?? crypto.randomUUID(),
      name: name.trim() || (driver === 'sqlite' ? 'SQLite Veritabanı' : `${host}:${port}`),
      driver,
      env,
      filePath: driver === 'sqlite' ? filePath.trim() : undefined,
      host: driver !== 'sqlite' ? host.trim() : undefined,
      port: driver !== 'sqlite' ? Number(port) || 5432 : undefined,
      database: driver !== 'sqlite' ? database.trim() : undefined,
      username: driver !== 'sqlite' ? username.trim() : undefined,
      password: driver !== 'sqlite' && password ? password : undefined,
      ssl: driver !== 'sqlite' ? ssl : undefined,
      createdAt: editingConnection?.createdAt ?? now,
      updatedAt: now,
    };
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.pardusDb.connections.test(buildConfig());
      setTestResult(res);
    } catch (err) {
      setTestResult({
        success: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (andConnect: boolean) => {
    setSaving(true);
    try {
      const saved = await saveConnection(buildConfig());
      closeConnectionModal();
      if (andConnect) {
        await connectTo(saved.id);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleBrowseFile = async () => {
    const chosen = await window.pardusDb.dialog.openSqliteFile();
    if (chosen) setFilePath(chosen);
  };

  const handleNewFile = async () => {
    const chosen = await window.pardusDb.dialog.saveSqliteFile();
    if (chosen) setFilePath(chosen);
  };

  return (
    <Dialog.Root
      open={connectionModalOpen}
      onOpenChange={(open) => {
        if (!open) closeConnectionModal();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-lg rounded-xl border border-border bg-surface p-5 shadow-2xl focus:outline-none">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <Dialog.Title className="text-base font-semibold text-text-primary">
              {editingConnection ? t('connection.modalTitleEdit') : t('connection.modalTitleNew')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4 space-y-3.5 text-xs">
            {/* Motor Seçimi */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-medium text-text-secondary">
                  {t('connection.driver')}
                </label>
                <select
                  value={driver}
                  onChange={(e) => {
                    const nextDriver = e.target.value as DbDriverType;
                    setDriver(nextDriver);
                    if (!editingConnection) {
                      if (nextDriver === 'postgres') {
                        setPort(5432);
                        setDatabase('postgres');
                        setUsername('postgres');
                      } else if (nextDriver === 'mysql') {
                        setPort(3306);
                        setDatabase('');
                        setUsername('root');
                      } else if (nextDriver === 'mssql') {
                        setPort(1433);
                        setDatabase('master');
                        setUsername('sa');
                      }
                    }
                  }}
                  className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 text-text-primary focus:outline-none focus:border-accent"
                >
                  <option value="sqlite">SQLite (v3)</option>
                  <option value="postgres">PostgreSQL (v12+)</option>
                  <option value="mysql">MySQL / MariaDB</option>
                  <option value="mssql">Microsoft SQL Server (MSSQL)</option>
                </select>
              </div>

              <div>
                <label className="block mb-1 font-medium text-text-secondary">
                  {t('connection.environment')}
                </label>
                <select
                  value={env}
                  onChange={(e) => setEnv(e.target.value as ConnectionEnv)}
                  className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 text-text-primary focus:outline-none focus:border-accent"
                >
                  <option value="local">{t('connection.envLocal')}</option>
                  <option value="staging">{t('connection.envStaging')}</option>
                  <option value="production">{t('connection.envProduction')}</option>
                </select>
              </div>
            </div>

            {/* Bağlantı Adı */}
            <div>
              <label className="block mb-1 font-medium text-text-secondary">
                {t('connection.name')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('connection.namePlaceholder')}
                className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
              />
            </div>

            {driver === 'sqlite' ? (
              <div>
                <label className="block mb-1 font-medium text-text-secondary">
                  {t('connection.sqliteFile')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={filePath}
                    onChange={(e) => setFilePath(e.target.value)}
                    placeholder="/home/efrail/veritabani.db"
                    className="flex-1 rounded-md border border-border bg-canvas px-2.5 py-2 font-mono text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={handleBrowseFile}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {t('connection.browseFile')}
                  </button>
                  <button
                    type="button"
                    onClick={handleNewFile}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    {t('connection.newFile')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block mb-1 font-medium text-text-secondary">
                      {t('connection.host')}
                    </label>
                    <input
                      type="text"
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                      className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium text-text-secondary">
                      {t('connection.port')}
                    </label>
                    <input
                      type="number"
                      value={port}
                      onChange={(e) => setPort(Number(e.target.value))}
                      className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 font-mono tabular-nums text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1 font-medium text-text-secondary">
                      {t('connection.database')}
                    </label>
                    <input
                      type="text"
                      value={database}
                      onChange={(e) => setDatabase(e.target.value)}
                      className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium text-text-secondary">
                      {t('connection.username')}
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block mb-1 font-medium text-text-secondary">
                    {t('connection.password')}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      editingConnection?.hasPassword ? t('connection.passwordKeepHint') : '••••••••'
                    }
                    className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
                  />
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer text-text-secondary">
                  <input
                    type="checkbox"
                    checked={ssl}
                    onChange={(e) => setSsl(e.target.checked)}
                    className="rounded border-border accent-accent"
                  />
                  <span>{t('connection.ssl')}</span>
                </label>
              </>
            )}

            {/* Test Sonucu */}
            {testResult && (
              <div
                className={`rounded-md border p-2.5 flex items-start gap-2 ${
                  testResult.success
                    ? 'bg-success/10 border-success/30 text-success'
                    : 'bg-danger/10 border-danger/30 text-danger'
                }`}
              >
                {testResult.success ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">
                    {testResult.success
                      ? t('connection.testSuccess', { ms: testResult.latencyMs })
                      : t('connection.testFailed', { error: testResult.error ?? '' })}
                  </p>
                  {testResult.serverVersion && (
                    <p className="font-mono text-[11px] opacity-85 mt-0.5">
                      {testResult.serverVersion}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Alt Butonlar */}
          <div className="mt-5 pt-3 border-t border-border flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || (driver === 'sqlite' && !filePath.trim())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-xs font-medium text-text-primary disabled:opacity-50"
            >
              {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {testing ? t('connection.testing') : t('connection.testConnection')}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeConnectionModal}
                className="px-3 py-1.5 rounded-md text-xs text-text-secondary hover:bg-elevated"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={saving || (driver === 'sqlite' && !filePath.trim())}
                onClick={() => handleSave(true)}
                className="px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-xs font-semibold text-slate-950 disabled:opacity-50"
              >
                {t('common.save')} & {t('common.connect')}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
