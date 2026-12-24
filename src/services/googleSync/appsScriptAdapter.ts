import { DatabaseState, OutboxOp, SheetName } from '../../core/types';
import { nowIso } from '../../core/utils';
import { BatchApplyResult, SyncAdapter } from './types';

/**
 * Optional proxy adapter for a user-deployed Google Apps Script Web App.
 * Does not use OAuth client tokens inside the browser; expects a deployed HTTPS URL.
 */
export class AppsScriptSyncAdapter implements SyncAdapter {
  readonly mode = 'apps_script' as const;
  private getUrl: () => string;

  constructor(getUrl: () => string) {
    this.getUrl = getUrl;
  }

  private assertUrl(): string {
    const url = this.getUrl().trim();
    if (!url || !url.startsWith('https://')) {
      throw new Error('Вкажіть коректний HTTPS URL Google Apps Script Web App у налаштуваннях');
    }
    return url;
  }

  async ensureWorkspace(): Promise<{ folderId: string; spreadsheetId: string; validatedSheets: SheetName[] }> {
    const url = this.assertUrl();
    const res = await fetch(`${url}?action=ping`, { method: 'GET' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: не вдалося підключитися до Apps Script Proxy`);
    }
    const json = (await res.json()) as {
      folderId?: string;
      spreadsheetId?: string;
      sheets?: SheetName[];
    };
    return {
      folderId: json.folderId ?? 'proxy-folder',
      spreadsheetId: json.spreadsheetId ?? 'proxy-sheet',
      validatedSheets: json.sheets ?? [],
    };
  }

  async pullAll(): Promise<{ data: DatabaseState; serverTime: string }> {
    const url = this.assertUrl();
    const res = await fetch(`${url}?action=pullAll`, { method: 'GET' });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: помилка читання з проксі`);
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }
    const json = (await res.json()) as { data: DatabaseState; serverTime?: string };
    return {
      data: json.data,
      serverTime: json.serverTime ?? nowIso(),
    };
  }

  async batchUpdate(ops: OutboxOp[]): Promise<BatchApplyResult> {
    const url = this.assertUrl();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'batchUpdate', ops }),
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: помилка batchUpdate`);
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }
    return (await res.json()) as BatchApplyResult;
  }

  async forceOverwrite(sheet: SheetName, record: Record<string, unknown>): Promise<void> {
    const url = this.assertUrl();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'forceOverwrite', sheet, record }),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: помилка примусового оновлення`);
    }
  }
}
