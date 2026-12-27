import type { PdfBookMeta } from '../types';

const DB_NAME = 'tobeguitarhero-books';
const DB_VERSION = 2;
const LEGACY_STORE = 'books';
const STORE_META = 'books_meta';
const STORE_DATA = 'books_data';

interface LegacyPdfRecord extends PdfBookMeta {
  data: ArrayBuffer;
}

interface PdfBlobRecord {
  id: string;
  data: ArrayBuffer;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      const tx = req.transaction!;

      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DATA)) {
        db.createObjectStore(STORE_DATA, { keyPath: 'id' });
      }

      // Migrate v1 single store (`books`) into split metadata + binary stores
      if (db.objectStoreNames.contains(LEGACY_STORE)) {
        const legacyStore = tx.objectStore(LEGACY_STORE);
        const metaStore = tx.objectStore(STORE_META);
        const dataStore = tx.objectStore(STORE_DATA);
        const cursorReq = legacyStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            db.deleteObjectStore(LEGACY_STORE);
            return;
          }
          const rec = cursor.value as LegacyPdfRecord;
          const { data, ...meta } = rec;
          metaStore.put(meta);
          if (data) {
            dataStore.put({ id: meta.id, data });
          }
          cursor.continue();
        };
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('打开本地书架数据库失败'));
    };
  });

  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('本地书架写入失败'));
    tx.onabort = () => reject(tx.error ?? new Error('本地书架存储空间不足或事务已中止'));
  });
}

export async function listPdfBooks(): Promise<PdfBookMeta[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).getAll();
    req.onsuccess = () => {
      const metas = ((req.result as PdfBookMeta[]) ?? []).sort((a, b) =>
        b.addedAt.localeCompare(a.addedAt),
      );
      resolve(metas);
    };
    req.onerror = () => reject(req.error ?? new Error('读取书架列表失败'));
    tx.onabort = () => reject(tx.error ?? new Error('读取书架事务中止'));
  });
}

export async function savePdfBook(
  file: File,
  pageCount: number,
  preloadedBuffer?: ArrayBuffer,
): Promise<PdfBookMeta> {
  const data = preloadedBuffer ?? (await file.arrayBuffer());
  const db = await openDb();
  const title = file.name.replace(/\.pdf$/i, '');
  const meta: PdfBookMeta = {
    id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    fileName: file.name,
    fileSize: file.size,
    pageCount,
    lastPage: 1,
    addedAt: new Date().toISOString(),
  };

  const tx = db.transaction([STORE_META, STORE_DATA], 'readwrite');
  tx.objectStore(STORE_META).put(meta);
  tx.objectStore(STORE_DATA).put({ id: meta.id, data } satisfies PdfBlobRecord);
  await txDone(tx);
  return meta;
}

export async function getPdfBookBuffer(id: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_DATA, 'readonly');
    const req = tx.objectStore(STORE_DATA).get(id);
    req.onsuccess = () => {
      const rec = req.result as PdfBlobRecord | undefined;
      resolve(rec ? rec.data : null);
    };
    req.onerror = () => reject(req.error ?? new Error('读取电子书内容失败'));
    tx.onabort = () => reject(tx.error ?? new Error('读取电子书事务中止'));
  });
}

export async function updatePdfLastPage(id: string, lastPage: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  const store = tx.objectStore(STORE_META);
  const getReq = store.get(id);
  getReq.onsuccess = () => {
    const meta = getReq.result as PdfBookMeta | undefined;
    if (!meta) return;
    meta.lastPage = lastPage;
    store.put(meta);
  };
  await txDone(tx);
}

export async function deletePdfBook(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_DATA], 'readwrite');
  tx.objectStore(STORE_META).delete(id);
  tx.objectStore(STORE_DATA).delete(id);
  await txDone(tx);
}
