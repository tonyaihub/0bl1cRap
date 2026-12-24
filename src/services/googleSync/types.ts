import { DatabaseState, OutboxOp, SheetName } from '../../core/types';

export interface BatchApplyResult {
  appliedIds: string[];
  conflicts: Array<{
    opId: string;
    sheet: SheetName;
    entityId: string;
    localRecord: Record<string, unknown>;
    remoteRecord: Record<string, unknown>;
  }>;
  serverTime: string;
}

export interface SyncAdapter {
  readonly mode: 'mock' | 'apps_script' | 'google_drive';
  ensureWorkspace(): Promise<{ folderId: string; spreadsheetId: string; validatedSheets: SheetName[] }>;
  pullAll(): Promise<{ data: DatabaseState; serverTime: string }>;
  batchUpdate(ops: OutboxOp[]): Promise<BatchApplyResult>;
  forceOverwrite(sheet: SheetName, record: Record<string, unknown>): Promise<void>;
}

export interface SyncAdapterOptions {
  appsScriptUrl?: string;
  latencyMs?: number;
  simulateOffline?: boolean;
}
