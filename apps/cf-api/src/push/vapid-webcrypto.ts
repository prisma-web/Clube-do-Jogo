import { base64url, fromBase64url } from "../crypto";

const encoder = new TextEncoder();
const RECORD_SIZE = 4096;
const HEADER_LENGTH = 16 + 4 + 1 + 65;
export const MAX_PLAINTEXT_BYTES = RECORD_SIZE - HEADER_LENGTH - 1 - 16;
export const VAPID_TOKEN_TTL_SECONDS = 12 * 60 * 60;

export type VapidKeys = { publicKey: string; privateKey: string; subject: string };

const MAILTO_SUBJECT = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isVapidSubject(subject: string): boolean {
  return MAILTO_SUBJECT.test(subject) || (URL.canParse(subject) && new URL(subject).protocol === "https:");
}

export type SenderOverrides = { salt?: Uint8Array<ArrayBuffer>; senderKeys?: CryptoKeyPair };

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function uncompressedPoint(value: string, name: string): Uint8Array<ArrayBuffer> {
  const point = fromBase64url(value);
  if (point?.length !== 65 || point[0] !== 4) throw new Error(`${name} must be an uncompressed P-256 point`);
  return point;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

export async function encryptAes128gcm(
  plaintext: Uint8Array,
  subscription: { p256dh: string; auth: string },
  overrides: SenderOverrides = {},
): Promise<Uint8Array<ArrayBuffer>> {
  if (plaintext.length > MAX_PLAINTEXT_BYTES) throw new Error("push payload is larger than one aes128gcm record");
  const uaPublic = uncompressedPoint(subscription.p256dh, "p256dh");
  const authSecret = fromBase64url(subscription.auth);
  if (authSecret?.length !== 16) throw new Error("auth must be 16 bytes");

  const sender =
    overrides.senderKeys ?? ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", sender.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = { name: "ECDH", public: uaKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(ecdh, sender.privateKey, 256));

  const ikm = await hkdf(authSecret, ecdhSecret, concat(encoder.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = overrides.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, concat(plaintext, Uint8Array.of(2)));

  const header = new Uint8Array(HEADER_LENGTH);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, new Uint8Array(ciphertext));
}

function base64json(value: unknown): string {
  return base64url(encoder.encode(JSON.stringify(value)));
}

export async function vapidAuthorization(endpoint: string, keys: VapidKeys, nowMs: number): Promise<string> {
  if (!isVapidSubject(keys.subject)) throw new Error("VAPID_SUBJECT must be a mailto: address or an https: URL");
  const publicPoint = uncompressedPoint(keys.publicKey, "VAPID_PUBLIC_KEY");
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", d: keys.privateKey, x: base64url(publicPoint.slice(1, 33)), y: base64url(publicPoint.slice(33)) },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + VAPID_TOKEN_TTL_SECONDS, sub: keys.subject };
  const signingInput = `${base64json({ typ: "JWT", alg: "ES256" })}.${base64json(claims)}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, encoder.encode(signingInput));
  return `vapid t=${signingInput}.${base64url(new Uint8Array(signature))}, k=${keys.publicKey}`;
}
