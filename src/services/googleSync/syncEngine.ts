import {
  AppSettings,
  AuditLogEntry,
  ConflictItem,
  DatabaseState,
  OutboxOp,
  SheetName,
  SyncState,
} from '../../core/types';
import { eventBus } from '../../core/eventBus';
import { validateRecord } from '../../core/schemas';
import { loadLocalDb, loadOutbox, saveLocalDb, saveOutbox } from '../../core/storage';
import { nowIso, uid } from '../../core/utils';
import { MockSyncAdapter } from './mockAdapter';
import { AppsScriptSyncAdapter } from './appsScriptAdapter';
import { GoogleDriveSyncAdapter } from './driveAdapter';
import { SyncAdapter } from './types';

export class SyncEngine {
  private db: DatabaseState;
  private outbox: OutboxOp[];
  private conflicts: ConflictItem[] = [];
  private settings: AppSettings;
  private mockAdapter: MockSyncAdapter;
  private proxyAdapter: AppsScriptSyncAdapter;
  private driveAdapter: GoogleDriveSyncAdapter;
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private isSyncing = false;
  private pollTimer: number | null = null;
  private seedFactory: () => DatabaseState;
  private onDriveWorkspace?: (info: { folderId: string; fileId: string }) => void;

  constructor(
    settings: AppSettings,
    seedFactory: () => DatabaseState,
    onDriveWorkspace?: (info: { folderId: string; fileId: string }) => void
  ) {
    this.settings = settings;
    this.seedFactory = seedFactory;
    this.onDriveWorkspace = onDriveWorkspace;
    this.db = loadLocalDb(seedFactory);
    this.outbox = loadOutbox();
    this.lastSyncedAt = nowIso();

    this.mockAdapter = new MockSyncAdapter({
      getLatency: () => this.settings.simulatedLatencyMs,
      getOffline: () => this.settings.simulateOffline,
      seedFactory,
    });
    this.proxyAdapter = new AppsScriptSyncAdapter(() => this.settings.appsScriptUrl);
    this.driveAdapter = new GoogleDriveSyncAdapter({
      getFolderName: () => this.settings.folderName,
      getDriveFileId: () => this.settings.driveFileId ?? '',
      getLocalDb: () => this.db,
      onWorkspaceResolved: (info) => this.onDriveWorkspace?.(info),
    });
    this.restartPolling();
  }

  private getAdapter(): SyncAdapter {
    if (this.settings.syncMode === 'google_drive') return this.driveAdapter;
    if (this.settings.syncMode === 'apps_script') return this.proxyAdapter;
    return this.mockAdapter;
  }

  public getDatabase(): DatabaseState {
    return this.db;
  }

  public getOutbox(): OutboxOp[] {
    return [...this.outbox];
  }

  public getSyncState(): SyncState {
    let status: SyncState['status'] = 'synced';
    if (this.isSyncing) status = 'syncing';
    else if (this.lastError && !this.settings.simulateOffline) status = 'error';
    else if (this.settings.simulateOffline || this.outbox.length > 0) status = 'queued';

    return {
      status,
      lastSyncedAt: this.lastSyncedAt,
      pendingCount: this.outbox.length,
      lastError: this.lastError,
      isOffline: this.settings.simulateOffline,
      conflicts: [...this.conflicts],
    };
  }

  private emitState(): void {
    eventBus.emit('sync:state', this.getSyncState());
  }

  public updateSettings(next: AppSettings): void {
    this.settings = next;
    this.restartPolling();
    this.emitState();
  }

  public restartPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.settings.pollingIntervalSec > 0) {
      this.pollTimer = window.setInterval(() => {
        if (!this.isSyncing && this.outbox.length > 0 && !this.settings.simulateOffline) {
          void this.syncNow();
        }
      }, this.settings.pollingIntervalSec * 1000);
    }
  }

  public dispose(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /**
   * Optimistically saves a validated record to local cache, appends AuditLog, and enqueues Outbox op.
   */
  public upsert<T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
    sheet: SheetName,
    record: T,
    actorEmail: string,
    actionOverride?: AuditLogEntry['action']
  ): { ok: true; record: T } | { ok: false; error: string } {
    const list = this.db[sheet] as unknown as Array<Record<string, unknown>>;
    const existingIdx = list.findIndex((r) => r.id === record.id);
    const previous = existingIdx >= 0 ? list[existingIdx] : null;
    const baseVersion = previous && typeof previous.version === 'number' ? previous.version : 0;

    const prepared: T = {
      ...record,
      version: previous ? baseVersion + 1 : Math.max(record.version, 1),
      updatedAt: nowIso(),
      updatedBy: actorEmail,
    };

    const validation = validateRecord<T>(sheet, prepared);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    if (existingIdx >= 0) {
      list[existingIdx] = validation.data as unknown as Record<string, unknown>;
    } else {
      list.unshift(validation.data as unknown as Record<string, unknown>);
    }

    const op: OutboxOp = {
      id: uid('op'),
      sheet,
      entityId: prepared.id,
      opType: prepared.isArchived ? 'archive' : 'upsert',
      payload: validation.data as unknown as Record<string, unknown>,
      previous,
      baseVersion: previous ? baseVersion : 0,
      createdAt: nowIso(),
      attempts: 0,
    };
    this.enqueue(op);

    if (sheet !== 'AuditLog') {
      const action: AuditLogEntry['action'] =
        actionOverride ??
        (previous
          ? prepared.isArchived
            ? 'archive'
            : 'update'
          : 'create');
      this.appendAuditInternal(actorEmail, sheet, prepared.id, action, previous, validation.data);
    }

    saveLocalDb(this.db);
    eventBus.emit('data:changed', { sheet, ids: [prepared.id] });
    this.emitState();

    // Auto-flush gently when online
    if (!this.settings.simulateOffline && this.settings.syncMode === 'mock') {
      window.setTimeout(() => {
        if (!this.isSyncing && this.outbox.length > 0 && !this.settings.simulateOffline) {
          void this.syncNow();
        }
      }, 280);
    }

    return { ok: true, record: validation.data };
  }

  public batchUpsert<T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
    sheet: SheetName,
    records: T[],
    actorEmail: string
  ): { ok: true; count: number } | { ok: false; error: string } {
    for (const r of records) {
      const list = this.db[sheet] as unknown as Array<Record<string, unknown>>;
      const existingIdx = list.findIndex((item) => item.id === r.id);
      const previous = existingIdx >= 0 ? list[existingIdx] : null;
      const baseVersion = previous && typeof previous.version === 'number' ? previous.version : 0;
      const prepared: T = {
        ...r,
        version: previous ? baseVersion + 1 : 1,
        updatedAt: nowIso(),
        updatedBy: actorEmail,
      };
      const validation = validateRecord<T>(sheet, prepared);
      if (!validation.ok) {
        return { ok: false, error: `${r.id}: ${validation.error}` };
      }
      if (existingIdx >= 0) list[existingIdx] = validation.data as unknown as Record<string, unknown>;
      else list.unshift(validation.data as unknown as Record<string, unknown>);

      this.enqueue({
        id: uid('op'),
        sheet,
        entityId: prepared.id,
        opType: 'upsert',
        payload: validation.data as unknown as Record<string, unknown>,
        previous,
        baseVersion: previous ? baseVersion : 0,
        createdAt: nowIso(),
        attempts: 0,
      });
    }

    this.appendAuditInternal(
      actorEmail,
      sheet,
      'batch',
      'batch_update',
      null,
      { count: records.length, ids: records.map((x) => x.id).slice(0, 12) }
    );

    saveLocalDb(this.db);
    eventBus.emit('data:changed', { sheet });
    this.emitState();

    if (!this.settings.simulateOffline && this.settings.syncMode === 'mock') {
      window.setTimeout(() => void this.syncNow(), 300);
    }

    return { ok: true, count: records.length };
  }

  public deleteRecord(
    sheet: SheetName,
    id: string,
    actorEmail: string
  ): { ok: true } | { ok: false; error: string } {
    if (sheet === 'AuditLog') {
      return { ok: false, error: 'Журнал аудиту доступний лише для додавання' };
    }
    const list = this.db[sheet] as unknown as Array<Record<string, unknown>>;
    const existingIdx = list.findIndex((item) => item.id === id);
    if (existingIdx === -1) {
      return { ok: false, error: 'Запис не знайдено' };
    }
    const previous = list[existingIdx];
    const baseVersion = typeof previous.version === 'number' ? previous.version : 1;
    list.splice(existingIdx, 1);

    this.enqueue({
      id: uid('op'),
      sheet,
      entityId: id,
      opType: 'delete',
      payload: { id },
      previous,
      baseVersion,
      createdAt: nowIso(),
      attempts: 0,
    });

    this.appendAuditInternal(actorEmail, sheet, id, 'delete', previous, null);
    saveLocalDb(this.db);
    eventBus.emit('data:changed', { sheet, ids: [id] });
    this.emitState();

    if (!this.settings.simulateOffline && this.settings.syncMode === 'mock') {
      window.setTimeout(() => {
        if (!this.isSyncing && this.outbox.length > 0 && !this.settings.simulateOffline) {
          void this.syncNow();
        }
      }, 280);
    }

    return { ok: true };
  }

  public batchDelete(
    sheet: SheetName,
    ids: string[],
    actorEmail: string
  ): { ok: true; count: number } | { ok: false; error: string } {
    if (sheet === 'AuditLog') {
      return { ok: false, error: 'Журнал аудиту доступний лише для додавання' };
    }
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) {
      return { ok: true, count: 0 };
    }
    const list = this.db[sheet] as unknown as Array<Record<string, unknown>>;
    const removed: Array<Record<string, unknown>> = [];

    for (const id of uniqueIds) {
      const existingIdx = list.findIndex((item) => item.id === id);
      if (existingIdx === -1) continue;
      const previous = list[existingIdx];
      const baseVersion = typeof previous.version === 'number' ? previous.version : 1;
      list.splice(existingIdx, 1);
      removed.push(previous);

      this.enqueue({
        id: uid('op'),
        sheet,
        entityId: id,
        opType: 'delete',
        payload: { id },
        previous,
        baseVersion,
        createdAt: nowIso(),
        attempts: 0,
      });

      if (uniqueIds.length <= 15) {
        this.appendAuditInternal(actorEmail, sheet, id, 'delete', previous, null);
      }
    }

    if (removed.length === 0) {
      return { ok: true, count: 0 };
    }

    if (uniqueIds.length > 15) {
      this.appendAuditInternal(
        actorEmail,
        sheet,
        'batch',
        'delete',
        { count: removed.length, ids: removed.map((x) => x.id).slice(0, 20) },
        null
      );
    }

    saveLocalDb(this.db);
    eventBus.emit('data:changed', { sheet, ids: removed.map((x) => String(x.id)) });
    this.emitState();

    if (!this.settings.simulateOffline && this.settings.syncMode === 'mock') {
      window.setTimeout(() => void this.syncNow(), 300);
    }

    return { ok: true, count: removed.length };
  }

  private appendAuditInternal(
    actorEmail: string,
    entityType: AuditLogEntry['entityType'],
    entityId: string,
    action: AuditLogEntry['action'],
    before: unknown,
    after: unknown
  ): void {
    const entry: AuditLogEntry = {
      id: uid('aud'),
      timestamp: nowIso(),
      actorEmail,
      entityType,
      entityId,
      action,
      beforeJson: before ? JSON.stringify(before) : '',
      afterJson: after ? JSON.stringify(after) : '',
    };
    this.db.AuditLog.unshift(entry);
    // Keep audit log bounded in local storage
    if (this.db.AuditLog.length > 500) {
      this.db.AuditLog.length = 500;
    }
    this.enqueue({
      id: uid('op'),
      sheet: 'AuditLog',
      entityId: entry.id,
      opType: 'append',
      payload: entry as unknown as Record<string, unknown>,
      baseVersion: 0,
      createdAt: entry.timestamp,
      attempts: 0,
    });
    eventBus.emit('data:changed', { sheet: 'AuditLog', ids: [entry.id] });
  }

  private enqueue(op: OutboxOp): void {
    // Coalesce multiple updates to the same entity (except append-only AuditLog)
    if (op.opType !== 'append') {
      const existingIdx = this.outbox.findIndex(
        (item) => item.sheet === op.sheet && item.entityId === op.entityId && item.opType !== 'append'
      );
      if (existingIdx >= 0) {
        const prev = this.outbox[existingIdx];
        this.outbox[existingIdx] = {
          ...op,
          baseVersion: prev.baseVersion,
          previous: prev.previous,
        };
        saveOutbox(this.outbox);
        return;
      }
    }
    this.outbox.push(op);
    saveOutbox(this.outbox);
  }

  public async syncNow(retries = 0): Promise<void> {
    if (this.isSyncing) return;
    if (this.settings.simulateOffline) {
      this.lastError = 'Офлайн-режим: операції залишаються в черзі';
      this.emitState();
      return;
    }

    this.isSyncing = true;
    this.lastError = null;
    this.emitState();

    try {
      const adapter = this.getAdapter();
      if (this.outbox.length > 0) {
        const batch = [...this.outbox];
        const result = await adapter.batchUpdate(batch);

        const appliedSet = new Set(result.appliedIds);
        const conflictOpIds = new Set(result.conflicts.map((c) => c.opId));

        this.outbox = this.outbox.filter((op) => !appliedSet.has(op.id) && !conflictOpIds.has(op.id));
        saveOutbox(this.outbox);

        if (result.conflicts.length > 0) {
          for (const c of result.conflicts) {
            const exists = this.conflicts.some((x) => x.sheet === c.sheet && x.entityId === c.entityId);
            if (!exists) {
              this.conflicts.push({
                id: uid('conf'),
                sheet: c.sheet,
                entityId: c.entityId,
                localRecord: c.localRecord,
                remoteRecord: c.remoteRecord,
                detectedAt: nowIso(),
              });
            }
          }
          eventBus.emit('toast:push', {
            id: uid('toast'),
            type: 'warning',
            message: `Виявлено конфліктів версій: ${result.conflicts.length}`,
          });
        }
        this.lastSyncedAt = result.serverTime;
      } else {
        const res = await adapter.pullAll();
        // Keep local data if pull succeeds in mock mode (avoid clobbering uncommitted edits)
        if (this.settings.syncMode === 'apps_script' || this.settings.syncMode === 'google_drive') {
          this.db = res.data;
          saveLocalDb(this.db);
          (['Employees', 'Locations', 'Actions', 'DailyLogs', 'LocationAssignments', 'Shifts', 'Assets', 'Vacations', 'Dictionaries', 'RolePermissions', 'UsersRoles', 'AuditLog'] as SheetName[]).forEach(
            (s) => eventBus.emit('data:changed', { sheet: s })
          );
        }
        this.lastSyncedAt = res.serverTime;
      }
      this.lastError = null;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 429 && retries < 2) {
        const backoffMs = Math.pow(2, retries) * 500;
        eventBus.emit('toast:push', {
          id: uid('toast'),
          type: 'warning',
          message: `Квота API (429): повтор через ${backoffMs} мс`,
        });
        this.isSyncing = false;
        this.emitState();
        await new Promise((r) => setTimeout(r, backoffMs));
        return this.syncNow(retries + 1);
      }
      this.lastError = err instanceof Error ? err.message : 'Помилка синхронізації';
      eventBus.emit('toast:push', {
        id: uid('toast'),
        type: 'error',
        message: this.lastError,
      });
    } finally {
      this.isSyncing = false;
      this.emitState();
    }
  }

  public async resolveConflict(
    conflictId: string,
    resolution: 'keep_local' | 'accept_remote',
    actorEmail: string
  ): Promise<void> {
    const conflict = this.conflicts.find((c) => c.id === conflictId);
    if (!conflict) return;

    const adapter = this.getAdapter();
    const list = this.db[conflict.sheet] as unknown as Array<Record<string, unknown>>;
    const idx = list.findIndex((r) => r.id === conflict.entityId);

    if (resolution === 'keep_local') {
      const remoteVer = typeof conflict.remoteRecord.version === 'number' ? conflict.remoteRecord.version : 1;
      const merged = {
        ...conflict.localRecord,
        version: remoteVer + 1,
        updatedAt: nowIso(),
        updatedBy: actorEmail,
      };
      if (idx >= 0) list[idx] = merged;
      else list.unshift(merged);
      await adapter.forceOverwrite(conflict.sheet, merged);
      this.appendAuditInternal(actorEmail, conflict.sheet, conflict.entityId, 'conflict_resolved', conflict.remoteRecord, merged);
    } else {
      if (idx >= 0) list[idx] = conflict.remoteRecord;
      else list.unshift(conflict.remoteRecord);
      this.appendAuditInternal(actorEmail, conflict.sheet, conflict.entityId, 'conflict_resolved', conflict.localRecord, conflict.remoteRecord);
    }

    this.conflicts = this.conflicts.filter((c) => c.id !== conflictId);
    saveLocalDb(this.db);
    eventBus.emit('data:changed', { sheet: conflict.sheet, ids: [conflict.entityId] });
    eventBus.emit('toast:push', {
      id: uid('toast'),
      type: 'success',
      message: resolution === 'keep_local' ? 'Локальну версію збережено' : 'Прийнято віддалену версію',
    });
    this.emitState();
  }

  public simulateConflictDemo(): void {
    const target = this.db.Employees.find((e) => !e.isArchived);
    if (!target) return;
    const ok = this.mockAdapter.triggerSimulatedConflict('Employees', target.id, (row) => ({
      ...row,
      notes: `${String(row.notes || '')} [Правка з віддаленої таблиці]`.trim(),
      phone: '+380 (67) 888-77-66',
    }));
    if (ok) {
      this.upsert(
        'Employees',
        {
          ...target,
          notes: `${target.notes} [Локальна правка]`.trim(),
        },
        'admin@staffsystem.local'
      );
      eventBus.emit('toast:push', {
        id: uid('toast'),
        type: 'info',
        message: `Змодельовано конфлікт по співробітнику ${target.fullName}`,
      });
    }
  }

  public simulateRateLimit(): void {
    this.mockAdapter.triggerRateLimitOnce();
    const target = this.db.Employees.find((e) => !e.isArchived);
    if (target) {
      this.upsert(
        'Employees',
        { ...target, updatedAt: nowIso() },
        'admin@staffsystem.local'
      );
    }
  }

  public replaceDatabase(nextDb: DatabaseState): void {
    this.db = nextDb;
    this.outbox = [];
    this.conflicts = [];
    this.lastError = null;
    this.lastSyncedAt = nowIso();
    saveLocalDb(nextDb);
    saveOutbox([]);
    this.mockAdapter.resetRemote(nextDb);
    (['Employees', 'Locations', 'Actions', 'DailyLogs', 'LocationAssignments', 'Shifts', 'Assets', 'Vacations', 'Dictionaries', 'RolePermissions', 'UsersRoles', 'AuditLog'] as SheetName[]).forEach(
      (s) => eventBus.emit('data:changed', { sheet: s })
    );
    this.emitState();
  }

  public resetAllDemoData(): void {
    const fresh = this.seedFactory();
    this.db = fresh;
    this.outbox = [];
    this.conflicts = [];
    this.lastError = null;
    this.lastSyncedAt = nowIso();
    saveLocalDb(fresh);
    saveOutbox([]);
    this.mockAdapter.resetRemote(fresh);
    (['Employees', 'Locations', 'Actions', 'DailyLogs', 'LocationAssignments', 'Shifts', 'Assets', 'Vacations', 'Dictionaries', 'RolePermissions', 'UsersRoles', 'AuditLog'] as SheetName[]).forEach(
      (s) => eventBus.emit('data:changed', { sheet: s })
    );
    this.emitState();
  }
}
