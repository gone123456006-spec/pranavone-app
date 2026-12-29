'use client';

export interface PersistedUploadRecord {
  jobId: string;
  uploadToken: string;
  ownerId: string;
  clientUploadKey: string;
  courseId: string;
  courseTitle: string;
  title: string;
  fileName: string;
  mimeType: string;
  totalBytes: number;
  chunkSize: number;
  totalChunks: number;
  thumbnailUrl?: string;
  localPaused?: boolean;
  file?: Blob;
  updatedAt: number;
}

const DB_NAME = 'pranavone_persistent_uploads_v1';
const STORE_NAME = 'upload_jobs';

function openUploadDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'jobId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function savePersistedUpload(
  record: PersistedUploadRecord,
): Promise<void> {
  try {
    const db = await openUploadDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ ...record, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op when IndexedDB is restricted (e.g. private browsing)
  }
}

export async function getPersistedUpload(
  jobId: string,
): Promise<PersistedUploadRecord | null> {
  try {
    const db = await openUploadDb();
    const record = await new Promise<PersistedUploadRecord | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(jobId);
        req.onsuccess = () =>
          resolve((req.result as PersistedUploadRecord | undefined) ?? null);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function listPersistedUploads(): Promise<PersistedUploadRecord[]> {
  try {
    const db = await openUploadDb();
    const rows = await new Promise<PersistedUploadRecord[]>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () =>
          resolve((req.result as PersistedUploadRecord[]) ?? []);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function deletePersistedUpload(jobId: string): Promise<void> {
  try {
    const db = await openUploadDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(jobId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
