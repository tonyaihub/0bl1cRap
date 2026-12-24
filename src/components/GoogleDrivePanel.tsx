import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  AlertCircle,
  CheckCircle2,
  FileJson,
  FileText,
  Table2,
  Search,
  ArrowUpFromLine,
  ArrowDownToLine,
  UserPlus,
} from 'lucide-react';
import { DatabaseState, ProjectSheetKey, ProjectSheetsConfig } from '../core/types';
import { useApp } from '../core/appContext';
import { Button, Card, ConfirmDialog, Modal } from '../core/ui';
import { formatDateTimeRu } from '../core/utils';
import { DRIVE_DB_FILENAME } from '../services/googleSync/driveAdapter';
import {
  deleteDriveFile,
  downloadFileBlob,
  downloadJsonFile,
  DriveFileMeta,
  findOrCreateFolder,
  GoogleAuthExpiredError,
  listDriveFiles,
  uploadFileToFolder,
  uploadOrUpdateJsonFile,
} from '../services/googleSync/googleDriveService';
import {
  applyOrehImport,
  discoverProjectSheets,
  OrehImportPreview,
  previewOrehImport,
  PROJECT_TABLES,
  pullAllProjectSheets,
  pullProjectSheet,
  pushAllProjectSheets,
  pushProjectSheet,
} from '../services/googleSync/projectSheetsStore';
import { GoogleSignInButton } from './GoogleSignInButton';

const DEFAULT_PROJECT_SHEETS: ProjectSheetsConfig = {
  folderName: 'project',
  folderId: '',
  autoSync: true,
  sheetIds: {},
  sheetUrls: {},
  sheetTabTitles: {},
};

function formatBytes(raw?: string): string {
  const bytes = Number(raw);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

function isValidDatabaseSnapshot(data: unknown): data is DatabaseState {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    Array.isArray(obj.Employees) &&
    Array.isArray(obj.Locations) &&
    Array.isArray(obj.Actions)
  );
}

function isInsufficientScopeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number }).status;
  const message = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    status === 403 ||
    message.includes('insufficient') ||
    message.includes('permission') ||
    message.includes('scope')
  );
}

function getRecordCountForTable(db: DatabaseState, key: ProjectSheetKey): number {
  switch (key) {
    case 'users':
      return db.Employees.filter((x) => !x.isArchived).length;
    case 'maino':
      return db.Assets.filter((x) => !x.isArchived).length;
    case 'vacation':
      return db.Vacations.filter((x) => !x.isArchived).length;
    case 'work':
      return db.Shifts.filter((x) => !x.isArchived).length;
    case 'loc':
      return db.Locations.filter((x) => !x.isArchived).length;
  }
}

type ConfirmSheetAction =
  | { type: 'push_one'; key: ProjectSheetKey }
  | { type: 'pull_one'; key: ProjectSheetKey }
  | { type: 'push_all' }
  | { type: 'pull_all' };

export function GoogleDrivePanel({ compact = false }: { compact?: boolean }) {
  const {
    db,
    session,
    settings,
    updateSettings,
    replaceDatabase,
    googleUser,
    googleToken,
    googleAuthChecking,
    googleAuthLoading,
    connectGoogleDrive,
    disconnectGoogleDrive,
    clearGoogleSession,
    pushToast,
  } = useApp();

  const projectSheets = settings.projectSheets ?? DEFAULT_PROJECT_SHEETS;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [folder, setFolder] = useState<DriveFileMeta | null>(null);
  const [files, setFiles] = useState<DriveFileMeta[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const [projectFolderInput, setProjectFolderInput] = useState<string>(projectSheets.folderName || 'project');
  const [projectFolderMeta, setProjectFolderMeta] = useState<DriveFileMeta | null>(null);
  const [foundSpreadsheets, setFoundSpreadsheets] = useState<DriveFileMeta[]>([]);
  const [scanningSheets, setScanningSheets] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [needsReconnectForSheets, setNeedsReconnectForSheets] = useState(false);
  const [sheetsScannedOnce, setSheetsScannedOnce] = useState(false);

  const [confirmOverwrite, setConfirmOverwrite] = useState<DriveFileMeta | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<DriveFileMeta | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DriveFileMeta | null>(null);
  const [confirmSheetAction, setConfirmSheetAction] = useState<ConfirmSheetAction | null>(null);
  const [orehPreview, setOrehPreview] = useState<OrehImportPreview | null>(null);

  const targetFolderName = settings.folderName?.trim() || 'ec0.si5_Data';

  useEffect(() => {
    setProjectFolderInput(projectSheets.folderName || 'project');
  }, [projectSheets.folderName]);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof GoogleAuthExpiredError) {
        clearGoogleSession();
        setAuthNotice(err.message);
        setApiError(null);
        return;
      }
      const msg = err instanceof Error ? err.message : 'Не вдалося виконати запит до Google Drive';
      setApiError(msg);
      pushToast('error', msg);
    },
    [clearGoogleSession, pushToast]
  );

  const handleSheetsError = useCallback(
    (err: unknown) => {
      if (err instanceof GoogleAuthExpiredError) {
        clearGoogleSession();
        setAuthNotice(err.message);
        setSheetsError(null);
        setNeedsReconnectForSheets(false);
        return;
      }
      if (isInsufficientScopeError(err)) {
        setNeedsReconnectForSheets(true);
        setSheetsError(
          'Недостатньо прав для доступу до наявних таблиць у папці project. Натисніть «Перепідключити Google», щоб надати доступ до Google Sheets.'
        );
        return;
      }
      const msg = err instanceof Error ? err.message : 'Не вдалося звернутися до Google Sheets';
      setSheetsError(msg);
      pushToast('error', msg);
    },
    [clearGoogleSession, pushToast]
  );

  const scanProjectFolder = useCallback(
    async (tokenOverride?: string, folderNameOverride?: string) => {
      const token = tokenOverride ?? googleToken;
      const folderNameToFind = (folderNameOverride ?? projectFolderInput).trim() || 'project';
      if (!token) return;
      setScanningSheets(true);
      setSheetsError(null);
      setNeedsReconnectForSheets(false);
      try {
        const result = await discoverProjectSheets(token, folderNameToFind);
        setProjectFolderMeta(result.folder);
        setFoundSpreadsheets(result.allSpreadsheets);
        setSheetsScannedOnce(true);

        const prevPs = settings.projectSheets ?? DEFAULT_PROJECT_SHEETS;
        updateSettings({
          projectSheets: {
            ...prevPs,
            ...result.configPatch,
            folderName: result.folder?.name ?? folderNameToFind,
            autoSync: prevPs.autoSync,
          },
        });
      } catch (err) {
        setSheetsScannedOnce(true);
        handleSheetsError(err);
      } finally {
        setScanningSheets(false);
      }
    },
    [googleToken, projectFolderInput, settings.projectSheets, updateSettings, handleSheetsError]
  );

  const refreshDrive = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? googleToken;
      if (!token) return;
      setLoadingFiles(true);
      setApiError(null);
      try {
        const resolvedFolder = await findOrCreateFolder(token, targetFolderName);
        setFolder(resolvedFolder);
        const list = await listDriveFiles(token, resolvedFolder.id);
        setFiles(list);

        const existingDb = list.find((f) => f.name === DRIVE_DB_FILENAME);
        if (
          settings.folderId !== resolvedFolder.id ||
          (existingDb && settings.driveFileId !== existingDb.id)
        ) {
          updateSettings({
            folderId: resolvedFolder.id,
            ...(existingDb ? { driveFileId: existingDb.id } : {}),
          });
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingFiles(false);
      }
      await scanProjectFolder(token, projectSheets.folderName || 'project');
    },
    [
      googleToken,
      targetFolderName,
      settings.folderId,
      settings.driveFileId,
      projectSheets.folderName,
      updateSettings,
      handleApiError,
      scanProjectFolder,
    ]
  );

  useEffect(() => {
    if (googleToken) {
      void refreshDrive(googleToken);
    } else {
      setFolder(null);
      setFiles([]);
      setProjectFolderMeta(null);
      setFoundSpreadsheets([]);
      setSheetsScannedOnce(false);
      setSheetsError(null);
      setNeedsReconnectForSheets(false);
    }
  }, [googleToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleConnect = async () => {
    setAuthNotice(null);
    setApiError(null);
    setSheetsError(null);
    setNeedsReconnectForSheets(false);
    const res = await connectGoogleDrive();
    if (!res.ok) {
      setAuthNotice('Вхід скасовано або заблоковано браузером. Дозвольте спливаючі вікна та спробуйте ще раз.');
      return;
    }
    pushToast('success', `Підключено Google Drive та Sheets (${res.user.email ?? 'аккаунт Google'})`);
  };

  const existingDbFile = files.find((f) => f.name === DRIVE_DB_FILENAME) ?? null;

  const executeBackup = async (targetFile?: DriveFileMeta | null) => {
    if (!googleToken || !folder) return;
    setBusyAction('backup');
    try {
      const saved = await uploadOrUpdateJsonFile(googleToken, {
        folderId: folder.id,
        fileName: DRIVE_DB_FILENAME,
        fileId: targetFile?.id ?? null,
        data: db,
      });
      updateSettings({ folderId: folder.id, driveFileId: saved.id });
      pushToast(
        'success',
        targetFile ? 'Резервну копію на Google Drive оновлено' : 'Базу даних збережено на Google Drive'
      );
      await refreshDrive(googleToken);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleBackupClick = () => {
    if (existingDbFile) {
      setConfirmOverwrite(existingDbFile);
    } else {
      void executeBackup(null);
    }
  };

  const executeRestore = async (file: DriveFileMeta) => {
    if (!googleToken) return;
    setBusyAction(`restore-${file.id}`);
    try {
      const snapshot = await downloadJsonFile<unknown>(googleToken, file.id);
      if (!isValidDatabaseSnapshot(snapshot)) {
        pushToast('error', 'Обраний JSON-файл не є коректною резервною копією ec0.si5');
        return;
      }
      replaceDatabase(snapshot);
      updateSettings({ driveFileId: file.id });
      pushToast('success', `Дані відновлено з файлу «${file.name}»`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !googleToken || !folder) return;
    setBusyAction('upload');
    try {
      await uploadFileToFolder(googleToken, folder.id, file);
      pushToast('success', `Файл «${file.name}» завантажено на Google Drive`);
      await refreshDrive(googleToken);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadFile = async (file: DriveFileMeta) => {
    if (!googleToken) return;
    setBusyAction(`dl-${file.id}`);
    try {
      const blob = await downloadFileBlob(googleToken, file.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const executeDeleteFile = async (file: DriveFileMeta) => {
    if (!googleToken) return;
    setBusyAction(`del-${file.id}`);
    try {
      await deleteDriveFile(googleToken, file.id);
      if (settings.driveFileId === file.id) {
        updateSettings({ driveFileId: '' });
      }
      pushToast('success', `Файл «${file.name}» видалено з Google Drive`);
      await refreshDrive(googleToken);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const executeSheetAction = async (action: ConfirmSheetAction) => {
    if (!googleToken) return;
    setSheetsError(null);
    setNeedsReconnectForSheets(false);

    if (action.type === 'push_one') {
      setBusyAction(`push-${action.key}`);
      try {
        const res = await pushProjectSheet(googleToken, action.key, db, projectSheets);
        updateSettings({
          projectSheets: {
            ...projectSheets,
            sheetTabTitles: { ...projectSheets.sheetTabTitles, [action.key]: res.tabTitle },
            lastSyncedAt: new Date().toISOString(),
          },
        });
        pushToast('success', `Таблицю «${action.key}» оновлено (${res.rowCount} записів)`);
      } catch (err) {
        handleSheetsError(err);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.type === 'pull_one') {
      setBusyAction(`pull-${action.key}`);
      try {
        const res = await pullProjectSheet(googleToken, action.key, db, projectSheets);
        replaceDatabase(res.nextDb);
        updateSettings({
          projectSheets: {
            ...projectSheets,
            sheetTabTitles: { ...projectSheets.sheetTabTitles, [action.key]: res.tabTitle },
            lastSyncedAt: new Date().toISOString(),
          },
        });
        pushToast('success', `Завантажено з «${action.key}» (${res.rowCount} рядків)`);
      } catch (err) {
        handleSheetsError(err);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.type === 'push_all') {
      setBusyAction('push-all');
      try {
        const res = await pushAllProjectSheets(googleToken, db, projectSheets);
        updateSettings({
          projectSheets: {
            ...projectSheets,
            sheetTabTitles: res.tabTitles,
            lastSyncedAt: new Date().toISOString(),
          },
        });
        if (res.updated.length > 0) {
          pushToast('success', `Записано ${res.updated.length} таблиць у папку «${projectSheets.folderName}»`);
        } else {
          pushToast('warning', 'Не знайдено жодної підключеної таблиці для запису');
        }
      } catch (err) {
        handleSheetsError(err);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.type === 'pull_all') {
      setBusyAction('pull-all');
      try {
        const res = await pullAllProjectSheets(googleToken, db, projectSheets);
        replaceDatabase(res.nextDb);
        updateSettings({
          projectSheets: {
            ...projectSheets,
            sheetTabTitles: res.tabTitles,
            lastSyncedAt: new Date().toISOString(),
          },
        });
        if (res.pulled.length > 0) {
          pushToast('success', `Завантажено дані з ${res.pulled.length} таблиць папки «${projectSheets.folderName}»`);
        } else {
          pushToast('warning', 'Не знайдено жодної підключеної таблиці для завантаження');
        }
      } catch (err) {
        handleSheetsError(err);
      } finally {
        setBusyAction(null);
      }
    }
  };

  const handlePreviewOreh = async () => {
    if (!googleToken) return;
    setBusyAction('oreh-preview');
    setSheetsError(null);
    setNeedsReconnectForSheets(false);
    try {
      const folderName = (projectFolderInput || projectSheets.folderName || 'project').trim();
      const preview = await previewOrehImport(googleToken, folderName, db, session.employeeId);
      setOrehPreview(preview);
    } catch (err) {
      handleSheetsError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmOrehImport = async () => {
    if (!orehPreview) return;
    const preview = orehPreview;
    setOrehPreview(null);
    setBusyAction('oreh-apply');
    try {
      const { nextDb, addedCount, keptAdminsCount, removedCount } = applyOrehImport(
        db,
        preview.users,
        session.employeeId,
        session.email
      );
      replaceDatabase(nextDb);

      let syncedUsersSheet = false;
      if (googleToken && projectSheets.sheetIds.users) {
        const res = await pushProjectSheet(googleToken, 'users', nextDb, projectSheets);
        updateSettings({
          projectSheets: {
            ...projectSheets,
            sheetTabTitles: { ...projectSheets.sheetTabTitles, users: res.tabTitle },
            lastSyncedAt: new Date().toISOString(),
          },
        });
        syncedUsersSheet = true;
      }

      pushToast(
        'success',
        `Імпорт з «oreh» завершено: додано ${addedCount}, видалено ${removedCount}, збережено адмінів: ${keptAdminsCount}` +
          (syncedUsersSheet ? '. Таблицю «users» оновлено.' : '.')
      );
    } catch (err) {
      handleSheetsError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const connectedCount = PROJECT_TABLES.filter((t) => Boolean(projectSheets.sheetIds[t.key])).length;

  const toggleAutoSync = () => {
    const nextVal = !projectSheets.autoSync;
    updateSettings({
      projectSheets: {
        ...projectSheets,
        autoSync: nextVal,
      },
    });
    pushToast(
      'info',
      nextVal
        ? 'Автосинхронізацію змін у таблиці папки «project» увімкнено'
        : 'Автосинхронізацію змін у таблиці вимкнено'
    );
  };

  const getSheetConfirmCopy = (action: ConfirmSheetAction | null) => {
    if (!action) return { title: '', message: '', confirmLabel: '', danger: false };
    switch (action.type) {
      case 'push_one':
        return {
          title: `Перезаписати таблицю «${action.key}»?`,
          message: `Усі рядки на першому аркуші таблиці «${action.key}» у папці «${projectSheets.folderName}» буде замінено поточними даними із системи ec0.si5.`,
          confirmLabel: 'Записати',
          danger: false,
        };
      case 'pull_one':
        return {
          title: `Завантажити дані з таблиці «${action.key}»?`,
          message: `Відповідні локальні записи в системі буде замінено рядками з Google-таблиці «${action.key}».`,
          confirmLabel: 'Завантажити',
          danger: true,
        };
      case 'push_all':
        return {
          title: 'Перезаписати всі знайдені таблиці?',
          message: `Усі підключені таблиці (${connectedCount} із ${PROJECT_TABLES.length}) у папці «${projectSheets.folderName}» буде перезаписано поточними даними ec0.si5.`,
          confirmLabel: 'Записати все',
          danger: false,
        };
      case 'pull_all':
        return {
          title: 'Завантажити дані з усіх таблиць?',
          message: `Поточні дані користувачів, майна, відпусток, графіка та локацій у системі буде замінено вмістом ${connectedCount} Google-таблиць із папки «${projectSheets.folderName}».`,
          confirmLabel: 'Завантажити все',
          danger: true,
        };
    }
  };

  const sheetConfirmCopy = getSheetConfirmCopy(confirmSheetAction);

  if (googleAuthChecking) {
    return (
      <Card className="p-6 flex items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
        Перевірка підключення Google Drive...
      </Card>
    );
  }

  if (!googleToken || !googleUser) {
    return (
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Google Drive та Google Sheets
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-xl">
                Підключіть ваш Google-акаунт, щоб синхронізувати 5 таблиць із папки{' '}
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  {projectSheets.folderName || 'project'}
                </span>{' '}
                (<span className="font-mono text-xs">users</span>,{' '}
                <span className="font-mono text-xs">maino</span>,{' '}
                <span className="font-mono text-xs">vacation</span>,{' '}
                <span className="font-mono text-xs">work</span>,{' '}
                <span className="font-mono text-xs">loc</span>) та зберігати резервні копії{' '}
                <span className="font-medium text-slate-700 dark:text-slate-300">ec0.si5</span>.
              </p>
              {authNotice && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{authNotice}</span>
                </div>
              )}
            </div>
          </div>
          <div className="shrink-0">
            <GoogleSignInButton
              onClick={() => void handleConnect()}
              loading={googleAuthLoading}
              label="Sign in with Google"
            />
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5 space-y-5">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {googleUser.photoURL ? (
            <img
              src={googleUser.photoURL}
              alt={googleUser.displayName ?? 'Google'}
              className="h-9 w-9 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Cloud className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Google Drive підключено
              </h3>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {googleUser.email}
              {projectSheets.lastSyncedAt
                ? ` · Таблиці синхронізовано: ${formatDateTimeRu(projectSheets.lastSyncedAt)}`
                : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {settings.syncMode !== 'google_drive' ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                updateSettings({ syncMode: 'google_drive' });
                pushToast('success', 'Google Drive обрано як активне джерело синхронізації');
              }}
            >
              <Cloud className="h-3.5 w-3.5" />
              Зробити основним
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              Активне джерело
            </span>
          )}
          {projectFolderMeta?.webViewLink && (
            <a
              href={projectFolderMeta.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Папка «{projectFolderMeta.name}»
            </a>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void disconnectGoogleDrive()}
            className="text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Відключити
          </Button>
        </div>
      </div>

      {/* 5 Project Google Sheets Section */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Table2 className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Таблиці папки «{projectSheets.folderName || 'project'}»
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Підключено {connectedCount} із {PROJECT_TABLES.length} таблиць
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none mr-1">
              <input
                type="checkbox"
                checked={projectSheets.autoSync}
                onChange={toggleAutoSync}
                className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
              />
              Автосинхронізація змін
            </label>

            <Button
              variant="primary"
              size="sm"
              onClick={() => setConfirmSheetAction({ type: 'push_all' })}
              disabled={scanningSheets || busyAction !== null || connectedCount === 0}
            >
              {busyAction === 'push-all' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowUpFromLine className="h-3.5 w-3.5" />
              )}
              Записати все
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmSheetAction({ type: 'pull_all' })}
              disabled={scanningSheets || busyAction !== null || connectedCount === 0}
            >
              {busyAction === 'pull-all' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowDownToLine className="h-3.5 w-3.5" />
              )}
              Завантажити все
            </Button>
          </div>
        </div>

        {/* Folder finder bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <input
              type="text"
              value={projectFolderInput}
              onChange={(e) => setProjectFolderInput(e.target.value)}
              placeholder="Назва папки (project)"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void scanProjectFolder(googleToken, projectFolderInput)}
            disabled={scanningSheets || busyAction !== null}
          >
            {scanningSheets ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            Знайти таблиці
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handlePreviewOreh()}
            disabled={scanningSheets || busyAction !== null}
            title="Видалити всіх користувачів окрім адміністратора та імпортувати з таблиці oreh"
          >
            {busyAction === 'oreh-preview' || busyAction === 'oreh-apply' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" />
            )}
            Імпорт з oreh
          </Button>
        </div>

        {/* Sheets Error / Reconnect prompt */}
        {sheetsError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{sheetsError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {needsReconnectForSheets ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleConnect()}
                  disabled={googleAuthLoading}
                >
                  Перепідключити Google
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void scanProjectFolder(googleToken, projectFolderInput)}
                >
                  Повторити
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Missing folder notice */}
        {!scanningSheets && sheetsScannedOnce && !sheetsError && !projectFolderMeta && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            Папку <span className="font-mono">{projectFolderInput || 'project'}</span> не знайдено на вашому Google Drive.
            Перевірте назву папки та права доступу, потім натисніть «Знайти таблиці».
          </div>
        )}

        {/* Partial missing spreadsheets hint */}
        {!scanningSheets &&
          projectFolderMeta &&
          connectedCount < PROJECT_TABLES.length &&
          !sheetsError && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-800/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
              У папці «{projectFolderMeta.name}» знайдено {foundSpreadsheets.length}{' '}
              {foundSpreadsheets.length === 1 ? 'таблицю' : 'таблиць'}
              {foundSpreadsheets.length > 0
                ? `: ${foundSpreadsheets.map((s) => s.name).join(', ')}.`
                : '.'}{' '}
              Очікувані назви: <span className="font-mono">users, maino, vacation, work, loc</span>.
            </div>
          )}

        {/* 5 Tables list */}
        <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          {scanningSheets ? (
            <div className="p-3 space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-9 rounded-md bg-slate-100 dark:bg-slate-800/60 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-medium">Таблиця</th>
                    <th className="px-3 py-2 font-medium hidden sm:table-cell">Призначення</th>
                    <th className="px-3 py-2 font-medium">Статус</th>
                    <th className="px-3 py-2 font-medium text-right">Записів</th>
                    <th className="px-3 py-2 font-medium text-right">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {PROJECT_TABLES.map((meta) => {
                    const sheetId = projectSheets.sheetIds[meta.key];
                    const sheetUrl = projectSheets.sheetUrls[meta.key];
                    const tabTitle = projectSheets.sheetTabTitles[meta.key];
                    const isConnected = Boolean(sheetId);
                    const count = getRecordCountForTable(db, meta.key);
                    const pushing = busyAction === `push-${meta.key}`;
                    const pulling = busyAction === `pull-${meta.key}`;

                    return (
                      <tr key={meta.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {meta.title}
                          </div>
                          {tabTitle && (
                            <div className="text-[11px] text-slate-400 truncate max-w-[140px]">
                              {tabTitle}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                          {meta.description}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {isConnected ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                              Підключено
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              Не знайдено
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                          {count}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={!isConnected || busyAction !== null}
                              onClick={() => setConfirmSheetAction({ type: 'push_one', key: meta.key })}
                              title={`Записати дані в таблицю ${meta.title}`}
                            >
                              {pushing ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                              ) : (
                                <ArrowUpFromLine className="h-3.5 w-3.5 text-indigo-500" />
                              )}
                              <span className="hidden md:inline">Записати</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={!isConnected || busyAction !== null}
                              onClick={() => setConfirmSheetAction({ type: 'pull_one', key: meta.key })}
                              title={`Завантажити дані з таблиці ${meta.title}`}
                            >
                              {pulling ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                              ) : (
                                <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              )}
                              <span className="hidden md:inline">Завантажити</span>
                            </Button>
                            {sheetUrl && (
                              <a
                                href={sheetUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Відкрити ${meta.title} у Google Sheets`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Backup & Files Action toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
        <Button
          variant="secondary"
          size="sm"
          onClick={handleBackupClick}
          disabled={loadingFiles || busyAction !== null || !folder}
        >
          {busyAction === 'backup' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          Зберегти JSON-копію на Drive
        </Button>

        {existingDbFile && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirmRestore(existingDbFile)}
            disabled={loadingFiles || busyAction !== null}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Відновити з JSON-копії
          </Button>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={loadingFiles || busyAction !== null || !folder}
        >
          {busyAction === 'upload' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          Завантажити файл
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => void handleFileUpload(e)}
        />

        <Button
          variant="ghost"
          size="sm"
          onClick={() => void refreshDrive()}
          disabled={loadingFiles || scanningSheets}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles || scanningSheets ? 'animate-spin' : ''}`} />
          Оновити
        </Button>
      </div>

      {/* API Error */}
      {apiError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{apiError}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void refreshDrive()}>
            Повторити
          </Button>
        </div>
      )}

      {/* Files List */}
      {!compact && (
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          {loadingFiles ? (
            <div className="p-4 space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse"
                />
              ))}
            </div>
          ) : files.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Папка <span className="font-mono text-xs">{targetFolderName}</span> поки порожня. Натисніть «Зберегти JSON-копію на Drive» або «Завантажити файл».
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Файл</th>
                    <th className="px-4 py-2.5 font-medium">Розмір</th>
                    <th className="px-4 py-2.5 font-medium">Змінено</th>
                    <th className="px-4 py-2.5 text-right font-medium">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {files.map((f) => {
                    const isJson = f.mimeType === 'application/json' || f.name.endsWith('.json');
                    return (
                      <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                            {isJson ? (
                              <FileJson className="h-4 w-4 shrink-0 text-indigo-500" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                            )}
                            <span className="truncate max-w-xs">{f.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-slate-500 dark:text-slate-400">
                          {formatBytes(f.size)}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {f.modifiedTime ? formatDateTimeRu(f.modifiedTime) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            {isJson && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmRestore(f)}
                                disabled={busyAction !== null}
                                title="Відновити базу даних із цього файлу"
                              >
                                <RotateCcw className="h-3.5 w-3.5 text-indigo-500" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleDownloadFile(f)}
                              disabled={busyAction !== null}
                              title="Завантажити"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                            {f.webViewLink && (
                              <a
                                href={f.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Відкрити у Google Drive"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDelete(f)}
                              disabled={busyAction !== null}
                              title="Видалити з Google Drive"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Explicit Confirmation Dialogs for all mutating/destructive Drive & Sheets operations */}
      <ConfirmDialog
        open={Boolean(confirmSheetAction)}
        title={sheetConfirmCopy.title}
        message={sheetConfirmCopy.message}
        confirmLabel={sheetConfirmCopy.confirmLabel}
        danger={sheetConfirmCopy.danger}
        onConfirm={() => {
          const action = confirmSheetAction;
          setConfirmSheetAction(null);
          if (action) void executeSheetAction(action);
        }}
        onCancel={() => setConfirmSheetAction(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmOverwrite)}
        title="Перезаписати резервну копію?"
        message={
          confirmOverwrite
            ? `Наявний файл «${confirmOverwrite.name}» на вашому Google Drive буде перезаписано поточними даними системи.`
            : ''
        }
        confirmLabel="Перезаписати"
        onConfirm={() => {
          const target = confirmOverwrite;
          setConfirmOverwrite(null);
          void executeBackup(target);
        }}
        onCancel={() => setConfirmOverwrite(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmRestore)}
        title="Відновити дані з Google Drive?"
        message={
          confirmRestore
            ? `Поточні локальні дані системи буде замінено вмістом файлу «${confirmRestore.name}».`
            : ''
        }
        confirmLabel="Відновити"
        danger
        onConfirm={() => {
          const target = confirmRestore;
          setConfirmRestore(null);
          if (target) void executeRestore(target);
        }}
        onCancel={() => setConfirmRestore(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Видалити файл з Google Drive?"
        message={
          confirmDelete
            ? `Файл «${confirmDelete.name}» буде остаточно видалено з вашого Google Drive. Цю дію не можна скасувати.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (target) void executeDeleteFile(target);
        }}
        onCancel={() => setConfirmDelete(null)}
      />

      <Modal
        open={Boolean(orehPreview)}
        onClose={() => setOrehPreview(null)}
        title="Імпорт користувачів з таблиці «oreh»"
        size="lg"
      >
        {orehPreview && (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
              <div className="font-semibold">Увага: поточні користувачі будуть замінені</div>
              <div>
                Знайдено в «{orehPreview.spreadsheet.name}» (аркуш «{orehPreview.tabTitle}»):{' '}
                <strong>{orehPreview.users.length}</strong> записів. Буде видалено{' '}
                <strong>{orehPreview.removedCount}</strong> користувачів, збережено адміністраторів:{' '}
                <strong>{orehPreview.keptAdminsCount}</strong>.
                {projectSheets.sheetIds.users
                  ? ' Після імпорту таблицю «users» буде оновлено автоматично.'
                  : ''}
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-medium w-10">#</th>
                    <th className="px-3 py-2 font-medium">Звання</th>
                    <th className="px-3 py-2 font-medium">ПІБ</th>
                    <th className="px-3 py-2 font-medium">Позивний</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {orehPreview.users.map((u, idx) => (
                    <tr key={`${u.fullName}-${idx}`}>
                      <td className="px-3 py-2 tabular-nums text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{u.rank || '—'}</td>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{u.fullName}</td>
                      <td className="px-3 py-2 text-indigo-600 dark:text-indigo-400">{u.callsign || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setOrehPreview(null)}>
                Скасувати
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleConfirmOrehImport()}>
                <UserPlus className="h-3.5 w-3.5" />
                Замінити користувачів ({orehPreview.users.length})
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
