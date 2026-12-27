const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const randomKey = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export const digest = async (value: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));

async function derive(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bytes = Uint8Array.from(salt.match(/../g)!, (pair) => parseInt(pair, 16));
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: 100000 },
    key,
    256
  );
}

export async function hashPassword(password: string) {
  const salt = randomKey();
  return salt + ':' + hex(new Uint8Array(await derive(password, salt)));
}

export async function verifyPassword(password: string, stored: string) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored)) return false;
  const [salt, hash] = stored.split(':');
  const actual = new Uint8Array(await derive(password, salt));
  const expected = Uint8Array.from(hash.match(/../g)!, (pair) => parseInt(pair, 16));
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?(a: Uint8Array, b: Uint8Array): boolean };
  if (subtle.timingSafeEqual) return subtle.timingSafeEqual(actual, expected);
  // Node Web Crypto lacks the Workers extension.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}
