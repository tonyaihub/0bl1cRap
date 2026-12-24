const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export class GoogleAuthExpiredError extends Error {
  readonly status = 401;
  constructor(message = 'Сесія Google Drive завершилася. Увійдіть повторно.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
}

function escapeQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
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
    const err = new Error(detail ? `Google Drive (${res.status}): ${detail}` : `Помилка Google Drive (HTTP ${res.status})`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return res;
}

export async function findOrCreateFolder(token: string, folderName: string): Promise<DriveFileMeta> {
  const q = `mimeType = '${FOLDER_MIME}' and name = '${escapeQueryValue(folderName)}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
    pageSize: '1',
    spaces: 'drive',
  });
  const searchRes = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token);
  const searchData = (await searchRes.json()) as { files?: DriveFileMeta[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0];
  }

  const createRes = await driveFetch(`${DRIVE_API}/files?fields=id,name,mimeType,modifiedTime,webViewLink`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: FOLDER_MIME,
    }),
  });
  return (await createRes.json()) as DriveFileMeta;
}

export async function listDriveFiles(token: string, folderId?: string): Promise<DriveFileMeta[]> {
  const parts = ['trashed = false', `mimeType != '${FOLDER_MIME}'`];
  if (folderId) {
    parts.push(`'${escapeQueryValue(folderId)}' in parents`);
  }
  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
    orderBy: 'modifiedTime desc',
    pageSize: '50',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token);
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files ?? [];
}

export async function findExistingFolderByName(
  token: string,
  folderName: string
): Promise<DriveFileMeta | null> {
  const target = folderName.trim().toLowerCase();
  const q = `mimeType = '${FOLDER_MIME}' and name = '${escapeQueryValue(folderName.trim())}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
    pageSize: '10',
    spaces: 'drive',
  });
  const exactRes = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token);
  const exactData = (await exactRes.json()) as { files?: DriveFileMeta[] };
  if (exactData.files && exactData.files.length > 0) {
    return exactData.files[0];
  }

  // Fallback case-insensitive search across visible folders
  const allParams = new URLSearchParams({
    q: `mimeType = '${FOLDER_MIME}' and trashed = false`,
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
    pageSize: '100',
    spaces: 'drive',
  });
  const allRes = await driveFetch(`${DRIVE_API}/files?${allParams.toString()}`, token);
  const allData = (await allRes.json()) as { files?: DriveFileMeta[] };
  return (allData.files ?? []).find((f) => f.name.trim().toLowerCase() === target) ?? null;
}

export async function listSpreadsheetsInFolder(
  token: string,
  folderId: string
): Promise<DriveFileMeta[]> {
  const q = `'${escapeQueryValue(folderId)}' in parents and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
    orderBy: 'name',
    pageSize: '100',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token);
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files ?? [];
}

export async function findFileByNameInFolder(
  token: string,
  folderId: string,
  fileName: string
): Promise<DriveFileMeta | null> {
  const q = `'${escapeQueryValue(folderId)}' in parents and name = '${escapeQueryValue(fileName)}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
    pageSize: '1',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token);
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function uploadOrUpdateJsonFile(
  token: string,
  options: {
    folderId: string;
    fileName: string;
    fileId?: string | null;
    data: unknown;
  }
): Promise<DriveFileMeta> {
  const jsonText = JSON.stringify(options.data, null, 2);

  if (options.fileId) {
    const res = await driveFetch(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(options.fileId)}?uploadType=media&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`,
      token,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: jsonText,
      }
    );
    return (await res.json()) as DriveFileMeta;
  }

  const boundary = `ec0si5_${Date.now()}`;
  const metadata = JSON.stringify({
    name: options.fileName,
    mimeType: 'application/json',
    parents: [options.folderId],
  });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonText}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  return (await res.json()) as DriveFileMeta;
}

export async function downloadJsonFile<T>(token: string, fileId: string): Promise<T> {
  const res = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, token);
  return (await res.json()) as T;
}

export async function uploadFileToFolder(
  token: string,
  folderId: string,
  file: File
): Promise<DriveFileMeta> {
  const metadata = {
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    parents: [folderId],
  };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', file);

  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`,
    token,
    {
      method: 'POST',
      body: form,
    }
  );
  return (await res.json()) as DriveFileMeta;
}

export async function downloadFileBlob(token: string, fileId: string): Promise<Blob> {
  const res = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, token);
  return await res.blob();
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, token, {
    method: 'DELETE',
  });
}
