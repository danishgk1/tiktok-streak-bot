const TIKTOK_USERNAME_REGEX = /^[a-z0-9._]{2,24}$/;

/**
 * Normalisasi username TikTok: hapus spasi, ubah lowercase, hapus prefix '@'.
 * Menyimpan canonical username tanpa '@', UI menampilkan dengan '@'.
 */
export function normalizeTikTokUsername(raw: string): string | null {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!TIKTOK_USERNAME_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Validasi URL video TikTok:
 * - https://www.tiktok.com/@user/video/1234567890
 * - https://m.tiktok.com/v/1234567890.html
 * - https://vm.tiktok.com/ZM.../
 * - https://vt.tiktok.com/ZS.../
 * - https://www.tiktok.com/t/ZT.../
 */
export function validateTikTokVideoUrl(rawUrl: string): { valid: boolean; normalizedUrl?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'URL video tidak boleh kosong' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Format URL tidak valid' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'URL harus menggunakan protokol http atau https' };
  }

  const host = parsed.hostname.toLowerCase();
  const isShortHost = host === 'vm.tiktok.com' || host === 'vt.tiktok.com';
  const isMainHost = host === 'tiktok.com' || host === 'www.tiktok.com' || host === 'm.tiktok.com';

  if (!isShortHost && !isMainHost) {
    return { valid: false, error: 'Domain harus berasal dari tiktok.com, vm.tiktok.com, atau vt.tiktok.com' };
  }

  if (isShortHost) {
    if (parsed.pathname.length < 3) {
      return { valid: false, error: 'Shortlink TikTok tidak lengkap' };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  const path = parsed.pathname;
  const validPathPatterns = [
    /^\/@[^/]+\/video\/\d+/i,
    /^\/@[^/]+\/photo\/\d+/i,
    /^\/t\/[a-zA-Z0-9_-]+/i,
    /^\/v\/\d+/i,
  ];

  if (!validPathPatterns.some((pattern) => pattern.test(path))) {
    return {
      valid: false,
      error: 'Format path video TikTok tidak valid (contoh: tiktok.com/@user/video/123456 atau vt.tiktok.com/...)',
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

/**
 * Parse teks bulk import (dipisah baris baru, koma, atau CSV "username,note").
 */
export function parseBulkUsernames(input: string): Array<{ raw: string; username: string | null; note: string }> {
  const lines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: Array<{ raw: string; username: string | null; note: string }> = [];

  for (const line of lines) {
    // Skip CSV header jika ada
    if (/^username\s*(,|$)/i.test(line)) continue;

    // Jika berisi banyak username dipisah koma dalam satu baris (misal: @a, @b, @c)
    const commaParts = line.split(',').map((p) => p.trim());
    if (commaParts.length > 2 || (commaParts.length === 2 && commaParts[1].startsWith('@'))) {
      for (const part of commaParts) {
        if (!part) continue;
        results.push({ raw: part, username: normalizeTikTokUsername(part), note: '' });
      }
    } else if (commaParts.length === 2) {
      results.push({
        raw: commaParts[0],
        username: normalizeTikTokUsername(commaParts[0]),
        note: commaParts[1].replace(/^"|"$/g, ''),
      });
    } else {
      results.push({
        raw: line,
        username: normalizeTikTokUsername(line),
        note: '',
      });
    }
  }

  return results;
}

export interface NormalizedStorageState {
  cookies: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Strict' | 'Lax' | 'None';
  }>;
  origins: Array<{
    origin: string;
    localStorage: Array<{ name: string; value: string }>;
  }>;
}

/**
 * Menerima Playwright storageState JSON ATAU array cookies mentah dari ekstensi browser
 * (seperti EditThisCookie / Cookie-Editor) lalu menormalkannya menjadi format Playwright storageState.
 */
export function normalizePlaywrightStorageState(rawJson: string): NormalizedStorageState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('JSON tidak valid. Pastikan teks cookies / storageState berbentuk JSON yang benar.');
  }

  let rawCookies: unknown[] = [];
  let rawOrigins: Array<{ origin: string; localStorage: Array<{ name: string; value: string }> }> = [];

  if (Array.isArray(parsed)) {
    rawCookies = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).cookies)) {
    rawCookies = (parsed as { cookies: unknown[] }).cookies;
    const maybeOrigins = (parsed as { origins?: unknown }).origins;
    if (Array.isArray(maybeOrigins)) {
      rawOrigins = maybeOrigins as NormalizedStorageState['origins'];
    }
  } else {
    throw new Error('Struktur JSON harus berupa array cookies [...] atau objek Playwright storageState { cookies: [...] }.');
  }

  if (rawCookies.length === 0) {
    throw new Error('Daftar cookies kosong.');
  }

  const normalizeSameSite = (val: unknown): 'Strict' | 'Lax' | 'None' => {
    if (typeof val !== 'string') return 'Lax';
    const lower = val.toLowerCase();
    if (lower === 'strict') return 'Strict';
    if (lower === 'none' || lower === 'no_restriction') return 'None';
    return 'Lax';
  };

  const cookies = rawCookies
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => {
      const name = String(c.name ?? '').trim();
      const value = String(c.value ?? '');
      const domain = String(c.domain ?? '.tiktok.com').trim();
      const path = String(c.path ?? '/').trim() || '/';
      const rawExp = c.expires ?? c.expirationDate;
      const expires = typeof rawExp === 'number' && Number.isFinite(rawExp) ? rawExp : -1;
      return {
        name,
        value,
        domain,
        path,
        expires,
        httpOnly: Boolean(c.httpOnly),
        secure: Boolean(c.secure ?? true),
        sameSite: normalizeSameSite(c.sameSite),
      };
    })
    .filter((c) => c.name.length > 0);

  if (cookies.length === 0) {
    throw new Error('Tidak ada cookie valid yang ditemukan di dalam JSON.');
  }

  return { cookies, origins: rawOrigins };
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
