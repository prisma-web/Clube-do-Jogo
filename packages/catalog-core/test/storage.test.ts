import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  uploadVerified,
  type ObjectStorage,
} from "../../../apps/catalog-worker/src/storage.ts";
test("verified object bytes allow local cleanup; bad or failed uploads preserve the artifact", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-storage-test-"));
  const file = join(dir, "artifact");
  let remote = new Uint8Array();
  const storage: ObjectStorage = {
    async put(_key, body) {
      remote = new Uint8Array(body);
    },
    async get() {
      return remote;
    },
  };
  try {
    await writeFile(file, "original bytes");
    await uploadVerified(file, "game/cover.webp", "image/webp", "CC0", {
      storage,
    });
    await assert.rejects(stat(file));
    await writeFile(file, "original bytes");
    await assert.rejects(
      uploadVerified(file, "game/cover.webp", "image/webp", "CC0", {
        storage: {
          ...storage,
          async get() {
            return new Uint8Array([1]);
          },
        },
      }),
    );
    assert.equal(await readFile(file, "utf8"), "original bytes");
    await assert.rejects(
      uploadVerified(file, "game/cover.webp", "image/webp", "CC0", {
        storage: {
          ...storage,
          async put() {
            throw Error("offline");
          },
        },
      }),
    );
    assert.equal(await readFile(file, "utf8"), "original bytes");
    await assert.rejects(
      uploadVerified(file, "../escape", "image/webp", "CC0", { storage }),
    );
    await assert.rejects(
      uploadVerified(file, "game/cover", "image/webp", "unknown", { storage }),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
