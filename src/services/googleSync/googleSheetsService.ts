import { GoogleAuthExpiredError } from './googleDriveService';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

async function sheetsFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new GoogleAuthExpiredError();
  }
  if (!res.ok) {
    let detail = '';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      detail = json.error?.message ?? '';
    } catch {
      // ignore parse errors
    }
    const err = new Error(
      detail ? `Google Sheets (${res.status}): ${detail}` : `Помилка Google Sheets (HTTP ${res.status})`
    );
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return res;
}

function quoteSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export async function getSpreadsheetMeta(
  token: string,
  spreadsheetId: string
): Promise<{ title: string; firstSheetTitle: string }> {
  const params = new URLSearchParams({
    fields: 'properties.title,sheets.properties(title,sheetId,index)',
  });
  const res = await sheetsFetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?${params.toString()}`,
    token
  );
  const data = (await res.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string; index?: number } }>;
  };
  const sortedSheets = [...(data.sheets ?? [])].sort(
    (a, b) => (a.properties?.index ?? 0) - (b.properties?.index ?? 0)
  );
  const firstSheetTitle = sortedSheets[0]?.properties?.title;
  if (!firstSheetTitle) {
    throw new Error('У таблиці не знайдено жодного аркуша');
  }
  return {
    title: data.properties?.title ?? spreadsheetId,
    firstSheetTitle,
  };
}

export async function readSheetRows(
  token: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = encodeURIComponent(`${quoteSheetTitle(sheetTitle)}!A1:ZZ5000`);
  const res = await sheetsFetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${range}?valueRenderOption=UNFORMATTED_VALUE`,
    token
  );
  const data = (await res.json()) as { values?: unknown[][] };
  return (data.values ?? []).map((row) => row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))));
}

export async function writeSheetRows(
  token: string,
  spreadsheetId: string,
  sheetTitle: string,
  rows: Array<Array<string | number | boolean>>
): Promise<void> {
  const clearRange = encodeURIComponent(`${quoteSheetTitle(sheetTitle)}!A1:ZZ5000`);
  await sheetsFetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    token,
    { method: 'POST' }
  );

  if (rows.length === 0) return;

  const writeRange = encodeURIComponent(`${quoteSheetTitle(sheetTitle)}!A1`);
  await sheetsFetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range: `${quoteSheetTitle(sheetTitle)}!A1`,
        majorDimension: 'ROWS',
        values: rows.map((row) => row.map((cell) => (cell === undefined || cell === null ? '' : cell))),
      }),
    }
  );
}
