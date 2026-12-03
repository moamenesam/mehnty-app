/* Mehnty app - request photos kept in IndexedDB (localStorage only holds ids) */

export interface Photo {
  id: string;
  requestId: string;
  dataUrl: string;
  w: number;
  h: number;
  bytes: number;
  createdAt: string;
}

const DB_NAME = 'mehnty.photos';
const STORE = 'photos';
const VERSION = 1;

let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('no-idb'));
      return;
    }
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id' });
        s.createIndex('requestId', 'requestId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('idb-open'));
  });
  return dbp;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error || new Error('idb'));
      })
  );
}

export function newPhotoId(): string {
  return 'ph_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export async function savePhoto(p: Photo): Promise<void> {
  await tx('readwrite', (s) => s.put(p) as unknown as IDBRequest<IDBValidKey>);
}

export async function getPhoto(id: string): Promise<Photo | null> {
  const p = await tx<Photo | undefined>('readonly', (s) => s.get(id) as IDBRequest<Photo | undefined>);
  return p || null;
}

export async function getPhotos(ids: string[]): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const id of ids) {
    try {
      const p = await getPhoto(id);
      if (p) out.push(p);
    } catch (e) {
      /* skip a missing photo */
    }
  }
  return out;
}

export async function deletePhoto(id: string): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(id) as unknown as IDBRequest<undefined>);
  } catch (e) {
    /* ignore */
  }
}

/* ---------- compression ---------- */

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

export const MAX_SIDE = 1280;
export const TARGET_BYTES = 320 * 1024;

export async function compressImage(
  file: File
): Promise<{ dataUrl: string; w: number; h: number; bytes: number }> {
  const img = await loadImage(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scale = Math.min(1, MAX_SIDE / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  let quality = 0.72;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length * 0.75 > TARGET_BYTES && quality > 0.35) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return { dataUrl, w, h, bytes: Math.round(dataUrl.length * 0.75) };
}

/* ---------- space ---------- */

export async function storageInfo(): Promise<{ usage: number | null; quota: number | null }> {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      return { usage: e.usage ?? null, quota: e.quota ?? null };
    }
  } catch (e) {
    /* ignore */
  }
  return { usage: null, quota: null };
}
