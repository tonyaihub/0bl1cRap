import { DatabaseState, OutboxOp, SheetName } from '../../core/types';
import { validateRecord } from '../../core/schemas';
import { nowIso } from '../../core/utils';
import { getAccessToken } from './googleAuth';
import {
  downloadJsonFile,
  findFileByNameInFolder,
  findOrCreateFolder,
  GoogleAuthExpiredError,
  uploadOrUpdateJsonFile,
} from './googleDriveService';
import { BatchApplyResult, SyncAdapter } from './types';

export const DRIVE_DB_FILENAME = 'ec0_si5_database.json';

export class GoogleDriveSyncAdapter implements SyncAdapter {
  readonly mode = 'google_drive' as const;
  private getFolderName: () => string;
  private getDriveFileId: () => string;
  private getLocalDb: () => DatabaseState;
  private onWorkspaceResolved: (info: { folderId: string; fileId: string }) => void;

  constructor(options: {
    getFolderName: () => string;
    getDriveFileId: () => string;
    getLocalDb: () => DatabaseState;
    onWorkspaceResolved: (info: { folderId: string; fileId: string }) => void;
  }) {
    this.getFolderName = options.getFolderName;
    this.getDriveFileId = options.getDriveFileId;
    this.getLocalDb = options.getLocalDb;
    this.onWorkspaceResolved = options.onWorkspaceResolved;
  }

  private assertToken(): string {
    const token = getAccessToken();
    if (!token) {
      throw new GoogleAuthExpiredError('Google Drive не підключено. Натисніть «Увійти через Google».');
    }
    return token;
  }

  private async ensureDbFile(token: string): Promise<{ folderId: string; fileId: string; created: boolean }> {
    const folder = await findOrCreateFolder(token, this.getFolderName() || 'ec0.si5_Data');
    const existingId = this.getDriveFileId();
    if (existingId) {
      const files = await findFileByNameInFolder(token, folder.id, DRIVE_DB_FILENAME);
      if (files) {
        this.onWorkspaceResolved({ folderId: folder.id, fileId: files.id });
        return { folderId: folder.id, fileId: files.id, created: false };
      }
    } else {
      const found = await findFileByNameInFolder(token, folder.id, DRIVE_DB_FILENAME);
      if (found) {
        this.onWorkspaceResolved({ folderId: folder.id, fileId: found.id });
        return { folderId: folder.id, fileId: found.id, created: false };
      }
    }

    const uploaded = await uploadOrUpdateJsonFile(token, {
      folderId: folder.id,
      fileName: DRIVE_DB_FILENAME,
      data: this.getLocalDb(),
    });
    this.onWorkspaceResolved({ folderId: folder.id, fileId: uploaded.id });
    return { folderId: folder.id, fileId: uploaded.id, created: true };
  }

  async ensureWorkspace(): Promise<{ folderId: string; spreadsheetId: string; validatedSheets: SheetName[] }> {
    const token = this.assertToken();
    const { folderId, fileId } = await this.ensureDbFile(token);
    return {
      folderId,
      spreadsheetId: fileId,
      validatedSheets: Object.keys(this.getLocalDb()) as SheetName[],
    };
  }

  async pullAll(): Promise<{ data: DatabaseState; serverTime: string }> {
    const token = this.assertToken();
    const { fileId, created } = await this.ensureDbFile(token);
    if (created) {
      return {
        data: this.getLocalDb(),
        serverTime: nowIso(),
      };
    }
    const remote = await downloadJsonFile<DatabaseState>(token, fileId);
    return {
      data: remote,
      serverTime: nowIso(),
    };
  }

  async batchUpdate(ops: OutboxOp[]): Promise<BatchApplyResult> {
    const token = this.assertToken();
    const { folderId, fileId } = await this.ensureDbFile(token);
    const db = await downloadJsonFile<DatabaseState>(token, fileId);

    const appliedIds: string[] = [];
    const conflicts: BatchApplyResult['conflicts'] = [];

    for (const op of ops) {
      const list = db[op.sheet] as unknown as Array<Record<string, unknown>>;
      if (!Array.isArray(list)) {
        appliedIds.push(op.id);
        continue;
      }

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

    await uploadOrUpdateJsonFile(token, {
      folderId,
      fileName: DRIVE_DB_FILENAME,
      fileId,
      data: db,
    });

    return {
      appliedIds,
      conflicts,
      serverTime: nowIso(),
    };
  }

  async forceOverwrite(sheet: SheetName, record: Record<string, unknown>): Promise<void> {
    const token = this.assertToken();
    const { folderId, fileId } = await this.ensureDbFile(token);
    const db = await downloadJsonFile<DatabaseState>(token, fileId);
    const list = db[sheet] as unknown as Array<Record<string, unknown>>;
    const idx = list.findIndex((r) => r.id === record.id);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    await uploadOrUpdateJsonFile(token, {
      folderId,
      fileName: DRIVE_DB_FILENAME,
      fileId,
      data: db,
    });
  }
}
