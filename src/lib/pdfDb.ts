import type { PdfBookMeta } from '../types';

const DB_NAME = 'tobeguitarhero-books';
const DB_VERSION = 1;
const STORE_BOOKS = 'books';

interface StoredPdfRecord extends PdfBookMeta {
  data: ArrayBuffer;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listPdfBooks(): Promise<PdfBookMeta[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readonly');
    const store = tx.objectStore(STORE_BOOKS);
    const req = store.getAll();
    req.onsuccess = () => {
      const records = (req.result as StoredPdfRecord[]) ?? [];
      const metas: PdfBookMeta[] = records
        .map(({ data: _data, ...meta }) => meta)
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
      resolve(metas);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function savePdfBook(file: File, pageCount: number): Promise<PdfBookMeta> {
  const data = await file.arrayBuffer();
  const db = await openDb();
  const title = file.name.replace(/\.pdf$/i, '');
  const record: StoredPdfRecord = {
    id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    fileName: file.name,
    fileSize: file.size,
    pageCount,
    lastPage: 1,
    addedAt: new Date().toISOString(),
    data,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    tx.objectStore(STORE_BOOKS).put(record);
    tx.oncomplete = () => {
      const { data: _data, ...meta } = record;
      resolve(meta);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPdfBookBuffer(id: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readonly');
    const req = tx.objectStore(STORE_BOOKS).get(id);
    req.onsuccess = () => {
      const rec = req.result as StoredPdfRecord | undefined;
      resolve(rec ? rec.data : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function updatePdfLastPage(id: string, lastPage: number): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    const store = tx.objectStore(STORE_BOOKS);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const rec = getReq.result as StoredPdfRecord | undefined;
      if (!rec) return;
      rec.lastPage = lastPage;
      store.put(rec);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deletePdfBook(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    tx.objectStore(STORE_BOOKS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
