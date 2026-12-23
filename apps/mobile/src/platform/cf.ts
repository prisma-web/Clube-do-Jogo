import { randomUUID } from 'expo-crypto';
import { getCloudflareBackend } from './config';
import { createMobileCfBackend, type MobileCfBackend } from './cf-backend';
import { secureSessionStorage } from './storage';

let shared: MobileCfBackend | null | undefined;

export function getMobileCf(): MobileCfBackend | null {
  if (shared !== undefined) return shared;
  const backend = getCloudflareBackend();
  shared = backend ? createMobileCfBackend(backend, { storage: secureSessionStorage, createCode: randomUUID }) : null;
  return shared;
}

export function resetMobileCfForTests() {
  shared = undefined;
}
