export interface StoredCredential {
  employeeId: string;
  email: string; // normalized lowercase trimmed
  saltHex: string;
  hashHex: string;
  iterations: number;
  updatedAt: string;
}

const AUTH_STORE_KEY = 'staffsystem_auth_v1';
const PBKDF2_ITERATIONS = 100000;
const MIN_PASSWORD_LENGTH = 6;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length) return false;
  let diff = 0;
  for (let i = 0; i < aHex.length; i++) {
    diff |= aHex.charCodeAt(i) ^ bHex.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(
  password: string,
  saltHex?: string,
  iterations = PBKDF2_ITERATIONS
): Promise<{ saltHex: string; hashHex: string; iterations: number }> {
  const encoder = new TextEncoder();
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const saltBuffer = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;

  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );

  return {
    saltHex: bytesToHex(salt),
    hashHex: bytesToHex(new Uint8Array(derivedBits)),
    iterations,
  };
}

export async function verifyPassword(password: string, cred: StoredCredential): Promise<boolean> {
  if (!password || !cred.saltHex || !cred.hashHex) return false;
  const computed = await hashPassword(password, cred.saltHex, cred.iterations || PBKDF2_ITERATIONS);
  return constantTimeEqualHex(computed.hashHex, cred.hashHex);
}

export function loadCredentials(): StoredCredential[] {
  try {
    const raw = localStorage.getItem(AUTH_STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    let changed = false;
    const creds = (parsed as StoredCredential[]).map((c) => {
      const nextEmail = typeof c.email === 'string'
        ? c.email.replace(/@(staffsystem|company)\.local\b/gi, '@sy5.com')
        : c.email;
      if (nextEmail !== c.email) {
        changed = true;
        return { ...c, email: nextEmail };
      }
      return c;
    });
    if (changed) {
      saveCredentials(creds);
    }
    return creds;
  } catch {
    return [];
  }
}

export function saveCredentials(creds: StoredCredential[]): void {
  try {
    localStorage.setItem(AUTH_STORE_KEY, JSON.stringify(creds));
  } catch (err) {
    console.error('[Auth] saveCredentials error', err);
  }
}

export function hasAnyCredential(): boolean {
  return loadCredentials().length > 0;
}

export function findCredentialByEmail(email: string): StoredCredential | undefined {
  const norm = normalizeEmail(email);
  return loadCredentials().find((c) => normalizeEmail(c.email) === norm);
}

export function findCredentialByEmployeeId(employeeId: string): StoredCredential | undefined {
  return loadCredentials().find((c) => c.employeeId === employeeId);
}

export async function registerFirstAdmin(
  employeeId: string,
  email: string,
  password: string
): Promise<{ ok: true; cred: StoredCredential } | { ok: false; error: string }> {
  if (hasAnyCredential()) {
    return { ok: false, error: 'Обліковий запис адміністратора вже налаштовано' };
  }
  const normEmail = normalizeEmail(email);
  if (!isValidEmail(normEmail)) {
    return { ok: false, error: 'Введіть коректний email' };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Пароль має містити щонайменше ${MIN_PASSWORD_LENGTH} символів` };
  }

  const hashed = await hashPassword(password);
  const cred: StoredCredential = {
    employeeId,
    email: normEmail,
    saltHex: hashed.saltHex,
    hashHex: hashed.hashHex,
    iterations: hashed.iterations,
    updatedAt: new Date().toISOString(),
  };
  saveCredentials([cred]);
  return { ok: true, cred };
}

export async function authenticate(
  email: string,
  password: string
): Promise<{ ok: true; cred: StoredCredential } | { ok: false; error: string }> {
  const normEmail = normalizeEmail(email);
  if (!isValidEmail(normEmail) || !password) {
    return { ok: false, error: 'Введіть коректний email та пароль' };
  }
  const cred = findCredentialByEmail(normEmail);
  if (!cred) {
    return { ok: false, error: 'Невірний email або пароль' };
  }
  const valid = await verifyPassword(password, cred);
  if (!valid) {
    return { ok: false, error: 'Невірний email або пароль' };
  }
  return { ok: true, cred };
}

export async function updateOwnCredentials(params: {
  employeeId: string;
  currentPassword: string;
  newEmail: string;
  newPassword?: string;
}): Promise<{ ok: true; cred: StoredCredential } | { ok: false; error: string }> {
  const creds = loadCredentials();
  const idx = creds.findIndex((c) => c.employeeId === params.employeeId);
  if (idx === -1) {
    return { ok: false, error: 'Обліковий запис для входу не знайдено' };
  }
  const existing = creds[idx];

  const validCurrent = await verifyPassword(params.currentPassword, existing);
  if (!validCurrent) {
    return { ok: false, error: 'Невірний поточний пароль' };
  }

  const normEmail = normalizeEmail(params.newEmail);
  if (!isValidEmail(normEmail)) {
    return { ok: false, error: 'Введіть коректний email' };
  }

  const emailTaken = creds.some(
    (c, i) => i !== idx && normalizeEmail(c.email) === normEmail
  );
  if (emailTaken) {
    return { ok: false, error: 'Цей email вже використовується іншим користувачем' };
  }

  let nextHash = {
    saltHex: existing.saltHex,
    hashHex: existing.hashHex,
    iterations: existing.iterations,
  };

  if (params.newPassword && params.newPassword.length > 0) {
    if (params.newPassword.length < MIN_PASSWORD_LENGTH) {
      return { ok: false, error: `Новий пароль має містити щонайменше ${MIN_PASSWORD_LENGTH} символів` };
    }
    nextHash = await hashPassword(params.newPassword);
  }

  const updated: StoredCredential = {
    employeeId: existing.employeeId,
    email: normEmail,
    saltHex: nextHash.saltHex,
    hashHex: nextHash.hashHex,
    iterations: nextHash.iterations,
    updatedAt: new Date().toISOString(),
  };

  const nextList = [...creds];
  nextList[idx] = updated;
  saveCredentials(nextList);

  return { ok: true, cred: updated };
}
