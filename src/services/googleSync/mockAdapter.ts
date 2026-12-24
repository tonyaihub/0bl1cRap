import { DatabaseState, OutboxOp, SheetName } from '../../core/types';
import { nowIso } from '../../core/utils';
import { validateRecord } from '../../core/schemas';
import { BatchApplyResult, SyncAdapter } from './types';

const REMOTE_STORAGE_KEY = 'staffsystem_mock_remote_v1';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class MockSyncAdapter implements SyncAdapter {
  readonly mode = 'mock' as const;
  private getLatency: () => number;
  private getOffline: () => boolean;
  private seedFactory: () => DatabaseState;
  private simulateRateLimitOnce = false;

  constructor(options: {
    getLatency: () => number;
    getOffline: () => boolean;
    seedFactory: () => DatabaseState;
  }) {
    this.getLatency = options.getLatency;
    this.getOffline = options.getOffline;
    this.seedFactory = options.seedFactory;
  }

  private readRemote(): DatabaseState {
    try {
      const raw = localStorage.getItem(REMOTE_STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as DatabaseState;
      }
    } catch {
      // fallback to seed
    }
    const seeded = this.seedFactory();
    this.writeRemote(seeded);
    return seeded;
  }

  private writeRemote(data: DatabaseState): void {
    try {
      localStorage.setItem(REMOTE_STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      console.error('[MockSyncAdapter] Failed to write remote snapshot', err);
    }
  }

  public triggerSimulatedConflict(sheet: SheetName, entityId: string, mutate: (row: Record<string, unknown>) => Record<string, unknown>): boolean {
    const db = this.readRemote();
    const list = db[sheet] as unknown as Array<Record<string, unknown>>;
    const idx = list.findIndex((r) => r.id === entityId);
    if (idx === -1) return false;
    const current = list[idx];
    const nextVersion = (typeof current.version === 'number' ? current.version : 1) + 1;
    list[idx] = {
      ...mutate(current),
      version: nextVersion,
      updatedAt: nowIso(),
      updatedBy: 'remote.colleague@staffsystem.local',
    };
    this.writeRemote(db);
    return true;
  }

  public triggerRateLimitOnce(): void {
    this.simulateRateLimitOnce = true;
  }

  public resetRemote(data: DatabaseState): void {
    this.writeRemote(data);
  }

  async ensureWorkspace(): Promise<{ folderId: string; spreadsheetId: string; validatedSheets: SheetName[] }> {
    await delay(Math.min(this.getLatency(), 300));
    const db = this.readRemote();
    return {
      folderId: 'local-folder-StaffSystem_Data',
      spreadsheetId: 'local-sheet-StaffSystem_Master',
      validatedSheets: Object.keys(db) as SheetName[],
    };
  }

  async pullAll(): Promise<{ data: DatabaseState; serverTime: string }> {
    if (this.getOffline()) {
      throw new Error('Немає підключення до мережі (Offline-режим)');
    }
    await delay(this.getLatency());
    return {
      data: this.readRemote(),
      serverTime: nowIso(),
    };
  }

  async batchUpdate(ops: OutboxOp[]): Promise<BatchApplyResult> {
    if (this.getOffline()) {
      throw new Error('Немає підключення до мережі (Offline-режим)');
    }
    await delay(this.getLatency());

    if (this.simulateRateLimitOnce) {
      this.simulateRateLimitOnce = false;
      const err = new Error('HTTP 429: Перевищено квоту запитів (емуляція backoff)');
      (err as Error & { status?: number }).status = 429;
      throw err;
    }

    const db = this.readRemote();
    const appliedIds: string[] = [];
    const conflicts: BatchApplyResult['conflicts'] = [];

    for (const op of ops) {
      const list = db[op.sheet] as unknown as Array<Record<string, unknown>>;
      if (op.opType === 'delete') {
        const delIdx = list.findIndex((r) => r.id === op.entityId);
        if (delIdx >= 0) {
          list.splice(delIdx, 1);
        }
        appliedIds.push(op.id);
        continue;
      }

      const validation = validateRecord<Record<string, unknown>>(op.sheet, op.payload);
      if (!validation.ok) {
        throw new Error(`Валідація аркуша ${op.sheet} не пройдена: ${validation.error}`);
      }

      if (op.opType === 'append') {
        const exists = list.some((r) => r.id === op.entityId);
        if (!exists) {
          list.unshift(validation.data);
        }
        appliedIds.push(op.id);
        continue;
      }

      const idx = list.findIndex((r) => r.id === op.entityId);
      if (idx === -1) {
        list.unshift(validation.data);
        appliedIds.push(op.id);
        continue;
      }

      const remote = list[idx];
      const remoteVersion = typeof remote.version === 'number' ? remote.version : 1;
      if (remoteVersion > op.baseVersion && op.sheet !== 'AuditLog') {
        conflicts.push({
          opId: op.id,
          sheet: op.sheet,
          entityId: op.entityId,
          localRecord: validation.data,
          remoteRecord: remote,
        });
        continue;
      }

      list[idx] = validation.data;
      appliedIds.push(op.id);
    }

    this.writeRemote(db);
    return {
      appliedIds,
      conflicts,
      serverTime: nowIso(),
    };
  }

  async forceOverwrite(sheet: SheetName, record: Record<string, unknown>): Promise<void> {
    await delay(Math.min(this.getLatency(), 250));
    const db = this.readRemote();
    const list = db[sheet] as unknown as Array<Record<string, unknown>>;
    const idx = list.findIndex((r) => r.id === record.id);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    this.writeRemote(db);
  }
}
