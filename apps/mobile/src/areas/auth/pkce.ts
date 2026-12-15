export interface PkceCrypto {
  randomBytes(length: number): Uint8Array;
  sha256(data: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
}

export interface PkcePair {
  verifier: string;
  challenge: string;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function base64Url(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const chunk = (bytes[index] << 16) | ((bytes[index + 1] ?? 0) << 8) | (bytes[index + 2] ?? 0);
    const left = bytes.length - index;
    out += ALPHABET[(chunk >> 18) & 63] + ALPHABET[(chunk >> 12) & 63];
    if (left > 1) out += ALPHABET[(chunk >> 6) & 63];
    if (left > 2) out += ALPHABET[chunk & 63];
  }
  return out;
}

export async function createPkcePair(crypto: PkceCrypto): Promise<PkcePair> {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(new Uint8Array(await crypto.sha256(new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

let pendingVerifier: string | null = null;

export function holdVerifier(verifier: string): void {
  pendingVerifier = verifier;
}

export function takeVerifier(): string | null {
  const verifier = pendingVerifier;
  pendingVerifier = null;
  return verifier;
}

export function dropVerifier(verifier: string): void {
  if (pendingVerifier === verifier) pendingVerifier = null;
}

type Outcome = { code: string } | null;

const redemptions = new Map<string, Promise<Outcome>>();

export function redeemOnce(code: string, run: () => Promise<Outcome>): Promise<Outcome> {
  const known = redemptions.get(code);
  if (known) return known;
  const started = run();
  redemptions.set(code, started);
  return started;
}

export async function redeemGoogleCode(code: string, exchange: (code: string, verifier: string) => Promise<unknown>): Promise<Outcome> {
  return redeemOnce(code, async () => {
    const verifier = takeVerifier();
    if (!verifier) return { code: 'missing_verifier' };
    try {
      await exchange(code, verifier);
      return null;
    } catch (error) {
      const known = error && typeof error === 'object' && 'code' in error ? (error as { code: unknown }).code : null;
      return { code: typeof known === 'string' ? known : 'exchange_failed' };
    }
  });
}
