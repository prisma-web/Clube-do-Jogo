import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { constants, createReadStream, createWriteStream } from "node:fs";
import { chmod, open, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";

export const MAGIC = Buffer.from("CDJBAK01", "ascii");
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
export const HEADER_BYTES = MAGIC.length + SALT_BYTES + IV_BYTES;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const MIN_SECRET_LENGTH = 32;

export class BackupCryptoError extends Error {
  constructor(message) {
    super(message);
    this.name = "BackupCryptoError";
  }
}

function deriveKey(secret, salt) {
  if (typeof secret !== "string" || secret.length < MIN_SECRET_LENGTH)
    throw new BackupCryptoError(`BACKUP_ENCRYPTION_KEY precisa de pelo menos ${MIN_SECRET_LENGTH} caracteres.`);
  return new Promise((resolve, reject) =>
    scrypt(secret.normalize("NFC"), salt, 32, SCRYPT, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

export async function encryptFile(input, output, secret) {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const header = Buffer.concat([MAGIC, salt, iv]);
  const cipher = createCipheriv("aes-256-gcm", await deriveKey(secret, salt), iv);
  cipher.setAAD(header);
  const sink = createWriteStream(output, { mode: 0o600 });
  sink.write(header);
  await pipeline(createReadStream(input), cipher, sink, { end: false });
  await new Promise((resolve, reject) => sink.end(cipher.getAuthTag(), (error) => (error ? reject(error) : resolve())));
}

export async function decryptFile(input, output, secret) {
  const { size } = await stat(input);
  if (size < HEADER_BYTES + TAG_BYTES) throw new BackupCryptoError("O arquivo não é um backup criptografado do Clube.");
  const handle = await open(input, "r");
  const header = Buffer.alloc(HEADER_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    await handle.read(header, 0, HEADER_BYTES, 0);
    await handle.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await handle.close();
  }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new BackupCryptoError("O arquivo não é um backup criptografado do Clube.");
  const salt = header.subarray(MAGIC.length, MAGIC.length + SALT_BYTES);
  const iv = header.subarray(MAGIC.length + SALT_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", await deriveKey(secret, salt), iv);
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  const pending = join(dirname(output), `.${basename(output)}.${randomBytes(8).toString("hex")}.partial`);
  const sink = await open(pending, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
  let verified = false;
  try {
    try {
      await pipeline(
        createReadStream(input, { start: HEADER_BYTES, end: size - TAG_BYTES - 1 }),
        decipher,
        createWriteStream(null, { fd: sink, flush: true }),
      );
    } catch {
      throw new BackupCryptoError("O backup foi alterado ou a chave está errada; nada foi restaurado.");
    }
    await chmod(pending, 0o600);
    await rename(pending, output);
    verified = true;
  } finally {
    if (!verified) {
      await sink.close().catch(() => undefined);
      await rm(pending, { force: true });
    }
  }
}
