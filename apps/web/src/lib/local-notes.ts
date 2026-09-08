import type { LocalNote } from "./types";

const DB_NAME = "clube-do-jogo-local";
const STORE_NAME = "notes";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("game", ["userId", "gameId"]);
      } else {
        const store = request.transaction!.objectStore(STORE_NAME);
        if (store.indexNames.contains("context")) store.deleteIndex("context");
        if (!store.indexNames.contains("game"))
          store.createIndex("game", ["userId", "gameId"]);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadNotes(
  userId: string,
  gameId: string,
): Promise<LocalNote[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction
      .objectStore(STORE_NAME)
      .index("game")
      .getAll([userId, gameId]);
    request.onsuccess = () =>
      resolve(
        (request.result as LocalNote[]).sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        ),
      );
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

export async function exportLocalNotes(userId: string): Promise<LocalNote[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const notes: LocalNote[] = [];
    let bytes = 0;
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const note = cursor.value as LocalNote;
      if (note.userId === userId) {
        bytes += JSON.stringify(note).length;
        if (bytes > 20_000_000) {
          transaction.abort();
          return;
        }
        notes.push(note);
      }
      cursor.continue();
    };
    transaction.oncomplete = () => {
      database.close();
      resolve(notes);
    };
    transaction.onabort = transaction.onerror = () => {
      database.close();
      reject(
        new Error(
          "Não foi possível exportar. O volume local pode exceder 20 MB.",
        ),
      );
    };
  });
}

export async function saveNote(note: LocalNote) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(note);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

export async function deleteNote(id: string) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}
