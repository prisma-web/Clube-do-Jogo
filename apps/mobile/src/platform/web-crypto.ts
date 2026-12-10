export type DigestAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';
export type IntegerArray = Int8Array | Int16Array | Int32Array | Uint8Array | Uint16Array | Uint32Array | Uint8ClampedArray;

export interface NativeCrypto {
  digest(algorithm: DigestAlgorithm, data: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
  getRandomValues(array: IntegerArray): IntegerArray;
}

type CryptoHost = { crypto?: Partial<Crypto> };

const ALGORITHMS: readonly DigestAlgorithm[] = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];
const INTEGER_ARRAYS = [Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray];

function digestAlgorithm(algorithm: AlgorithmIdentifier): DigestAlgorithm {
  const name = (typeof algorithm === 'string' ? algorithm : algorithm.name).toUpperCase();
  const known = ALGORITHMS.find((value) => value === name);
  if (!known) throw new Error(`Unsupported digest ${name}`);
  return known;
}

function bytesOf(data: BufferSource): Uint8Array<ArrayBuffer> {
  const view = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
  const bytes = new Uint8Array(view.byteLength);
  bytes.set(view);
  return bytes;
}

function isIntegerArray(value: unknown): value is IntegerArray {
  return INTEGER_ARRAYS.some((type) => value instanceof type);
}

export function installWebCrypto(native: NativeCrypto, host: CryptoHost = globalThis): void {
  const current = host.crypto;
  const crypto: Partial<Crypto> = current && Object.isExtensible(current) ? current : {};
  if (current && crypto !== current && typeof current.getRandomValues === 'function') {
    Object.defineProperty(crypto, 'getRandomValues', { value: current.getRandomValues.bind(current), configurable: true, enumerable: true, writable: true });
  }
  if (typeof crypto.getRandomValues !== 'function') {
    const getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
      if (!isIntegerArray(array)) throw new TypeError('getRandomValues needs an integer typed array');
      native.getRandomValues(array);
      return array;
    };
    Object.defineProperty(crypto, 'getRandomValues', { value: getRandomValues, configurable: true, enumerable: true, writable: true });
  }
  if (typeof crypto.subtle?.digest !== 'function') {
    const subtle = { digest: (algorithm: AlgorithmIdentifier, data: BufferSource) => native.digest(digestAlgorithm(algorithm), bytesOf(data)) };
    Object.defineProperty(crypto, 'subtle', { value: subtle, configurable: true, enumerable: true });
  }
  if (host.crypto !== crypto) Object.defineProperty(host, 'crypto', { value: crypto, configurable: true, enumerable: true, writable: true });
}
