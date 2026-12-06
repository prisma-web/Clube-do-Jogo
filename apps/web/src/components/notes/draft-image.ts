const DATABASE = "clube-do-jogo-note-drafts";
const STORE = "images";

let opening: Promise<IDBDatabase> | null = null;

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function run(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest) {
  const db = await database();
  return new Promise<unknown>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function readDraftImage(key: string): Promise<string | undefined> {
  try {
    const value = await run("readonly", (store) => store.get(key));
    return typeof value === "string" && value.startsWith("data:image/") ? value : undefined;
  } catch {
    return undefined;
  }
}

export async function writeDraftImage(key: string, dataUrl: string | undefined) {
  try {
    await run("readwrite", (store) => (dataUrl ? store.put(dataUrl, key) : store.delete(key)));
  } catch {
  }
}
