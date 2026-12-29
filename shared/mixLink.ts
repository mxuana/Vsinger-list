export const MIX_VERSION = '1';
export const MIX_MAX_SONGS = 12;
export const MIX_MAX_NOTE_CHARS = 60;
export const MIX_MAX_HASH_LEN = 1800;
export const MIX_QR_MAX_URL_LEN = 520;

const VALID_ID_RE = /^[\w-]{1,100}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]*$/;

export interface MixPayload {
  singerId: string;
  ids: string[];
  note: string;
}

const stripControls = (text: string) => text.replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '');

export function sanitizeMixNoteInput(raw: string): string {
  return Array.from(stripControls(raw)).slice(0, MIX_MAX_NOTE_CHARS).join('');
}

export function truncateUnicode(input: string, maxChars = MIX_MAX_NOTE_CHARS): string {
  const cleaned = stripControls(input).trim();
  const chars = Array.from(cleaned);
  return chars.length > maxChars ? chars.slice(0, maxChars).join('') : cleaned;
}

function utf8Encode(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const encoded = encodeURIComponent(text);
  const out: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    if (encoded[i] === '%') {
      out.push(parseInt(encoded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      out.push(encoded.charCodeAt(i));
    }
  }
  return new Uint8Array(out);
}

function utf8Decode(bytes: Uint8Array): string | null {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  let pct = '';
  for (let i = 0; i < bytes.length; i++) {
    pct += '%' + bytes[i].toString(16).padStart(2, '0');
  }
  return decodeURIComponent(pct);
}

function encodeBase64Url(text: string): string {
  if (!text) return '';
  const bytes = utf8Encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(encoded: string): string | null {
  if (!encoded) return '';
  if (encoded.length > 360 || !BASE64URL_RE.test(encoded)) return null;
  if (encoded.length % 4 === 1) return null;
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return utf8Decode(bytes);
  } catch {
    return null;
  }
}

export function buildMixUrl(baseUrl: string, payload: MixPayload): string {
  if (!VALID_ID_RE.test(payload.singerId)) return baseUrl;
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const id of payload.ids) {
    if (!VALID_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    uniqueIds.push(id);
    if (uniqueIds.length >= MIX_MAX_SONGS) break;
  }
  if (uniqueIds.length === 0) return baseUrl;

  const cleanNote = sanitizeMixNoteInput(payload.note ?? '').trim();
  const encodedNote = encodeBase64Url(cleanNote);
  const hashBody = encodedNote
    ? `mix=${MIX_VERSION}.${payload.singerId}.${uniqueIds.join(',')}.${encodedNote}`
    : `mix=${MIX_VERSION}.${payload.singerId}.${uniqueIds.join(',')}`;

  try {
    const u = new URL(baseUrl);
    u.search = '';
    u.hash = hashBody;
    return u.toString();
  } catch {
    const cleanBase = baseUrl.split('#')[0].split('?')[0];
    return `${cleanBase}#${hashBody}`;
  }
}

export function buildMixQrUrl(
  baseUrl: string,
  payload: MixPayload
): { url: string; noteOmitted: boolean } {
  const full = buildMixUrl(baseUrl, payload);
  if (full.length <= MIX_QR_MAX_URL_LEN || !payload.note.trim()) {
    return { url: full, noteOmitted: false };
  }
  const compact = buildMixUrl(baseUrl, { ...payload, note: '' });
  return { url: compact, noteOmitted: true };
}

export function parseMixHash(hash: string): MixPayload | null {
  if (!hash) return null;
  const trimmed = hash.trim();
  if (trimmed.length > MIX_MAX_HASH_LEN) return null;

  const raw = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (!raw.startsWith('mix=')) return null;

  const body = raw.slice(4);
  if (!body || body.length > MIX_MAX_HASH_LEN) return null;

  const parts = body.split('.');
  if (parts.length !== 3 && parts.length !== 4) return null;

  const [ver, singerId, idsPart, notePart = ''] = parts;
  if (ver !== MIX_VERSION) return null;
  if (!VALID_ID_RE.test(singerId)) return null;
  if (!idsPart) return null;

  const rawIds = idsPart.split(',');
  if (rawIds.length === 0 || rawIds.length > MIX_MAX_SONGS) return null;

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of rawIds) {
    if (!VALID_ID_RE.test(id)) return null;
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  if (ids.length === 0 || ids.length > MIX_MAX_SONGS) return null;

  const decodedNote = decodeBase64Url(notePart);
  if (decodedNote === null) return null;

  const cleanedNote = stripControls(decodedNote).trim();
  if (Array.from(cleanedNote).length > MIX_MAX_NOTE_CHARS) return null;

  return { singerId, ids, note: cleanedNote };
}
