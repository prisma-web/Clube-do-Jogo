import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SERVER_SNAPSHOT,
  buildStorageKey,
  decodeSnapshot,
  storedSnapshot,
  type ViewStorage,
} from "../../apps/web/src/hooks/use-persistent-state";

function storage(entries: Record<string, string> = {}): ViewStorage {
  const values = new Map(Object.entries(entries));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

test("the server render and an unknown account are not ready and show the fallback", () => {
  assert.deepEqual(decodeSnapshot(SERVER_SNAPSHOT, "popular"), { value: "popular", ready: false });
  const pending = storedSnapshot(storage({ [buildStorageKey("user-a", "discover:source")]: '"rated"' }), null, "discover:source");
  assert.deepEqual(decodeSnapshot(pending, "popular"), { value: "popular", ready: false });
});

test("a known account reads its saved value and is ready", () => {
  const saved = storage({ [buildStorageKey("user-a", "discover:source")]: '"rated"' });
  assert.deepEqual(decodeSnapshot(storedSnapshot(saved, "user-a", "discover:source"), "popular"), { value: "rated", ready: true });
});

test("nothing saved or a broken value is ready with the fallback", () => {
  assert.deepEqual(decodeSnapshot(storedSnapshot(storage(), "user-a", "discover:year"), ""), { value: "", ready: true });
  const broken = storage({ [buildStorageKey("user-a", "discover:year")]: "{not json" });
  assert.deepEqual(decodeSnapshot(storedSnapshot(broken, "user-a", "discover:year"), ""), { value: "", ready: true });
});

test("storage that throws counts as nothing saved", () => {
  const blocked: ViewStorage = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {},
  };
  assert.deepEqual(decodeSnapshot(storedSnapshot(blocked, "user-a", "ranking:view"), "ranking"), { value: "ranking", ready: true });
});

test("a saved value equal to a sentinel-looking string still round-trips", () => {
  const saved = storage({ [buildStorageKey("anonymous", "tab:x")]: JSON.stringify("pending") });
  assert.deepEqual(decodeSnapshot(storedSnapshot(saved, "anonymous", "tab:x"), "a"), { value: "pending", ready: true });
});
