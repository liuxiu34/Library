import { createInitialSampleBooks } from '../data/sampleBooks';
import type {
  BookChapter,
  BookRecord,
  BookWallpaper,
  LocalProfile,
  ReadingNote,
  ReadingProgress,
  StorageBackendKind,
  StorageStats
} from '../types/room';

const DB_NAME = 'reading-room-books-db';
const DB_VERSION = 2;
const STORE_BOOKS = 'books';
const STORE_PROGRESS = 'progress';
const STORE_NOTES = 'notes';

interface VaultBackendState {
  checked: boolean;
  kind: StorageBackendKind;
  vaultPath?: string;
}

const vaultState: VaultBackendState = {
  checked: false,
  kind: 'browser-indexeddb'
};

export async function detectLocalVault(): Promise<VaultBackendState> {
  if (vaultState.checked) return vaultState;
  try {
    const res = await fetch('/api/vault/ping', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok && data?.backend === 'local-disk') {
        vaultState.checked = true;
        vaultState.kind = 'local-disk';
        vaultState.vaultPath = data.vaultDir;
        return vaultState;
      }
    }
  } catch {
    // Running without local disk vault daemon -> fall back cleanly to browser IndexedDB
  }
  vaultState.checked = true;
  vaultState.kind = 'browser-indexeddb';
  return vaultState;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
        db.createObjectStore(STORE_PROGRESS, { keyPath: 'bookId' });
      }
      if (!db.objectStoreNames.contains(STORE_NOTES)) {
        db.createObjectStore(STORE_NOTES, { keyPath: 'bookId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function uploadBookToDiskVault(book: BookRecord): Promise<void> {
  const diskWallpapers: BookWallpaper[] = [];
  for (const wp of book.wallpapers) {
    if (wp.blob) {
      await fetch(`/api/vault/books/${encodeURIComponent(book.id)}/wallpapers/${encodeURIComponent(wp.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': wp.mimeType || 'image/webp'
        },
        body: wp.blob
      });
    }
    diskWallpapers.push({
      id: wp.id,
      name: wp.name,
      role: wp.role,
      mimeType: wp.mimeType,
      sizeBytes: wp.sizeBytes,
      url: `/api/vault/books/${encodeURIComponent(book.id)}/wallpapers/${encodeURIComponent(wp.id)}`
    });
  }

  const diskMeta: BookRecord = {
    ...book,
    wallpapers: diskWallpapers
  };

  await fetch('/api/vault/books', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(diskMeta)
  });
}

export async function listAllBooks(): Promise<BookRecord[]> {
  const backend = await detectLocalVault();

  if (backend.kind === 'local-disk') {
    const res = await fetch('/api/vault/books', { cache: 'no-store' });
    const data = await res.json();
    const existing = (data?.books ?? []) as BookRecord[];
    if (existing.length > 0) {
      return existing.sort((a, b) => b.createdAt - a.createdAt);
    }

    const samples = await createInitialSampleBooks();
    for (const book of samples) {
      await uploadBookToDiskVault(book);
    }
    const seededRes = await fetch('/api/vault/books', { cache: 'no-store' });
    const seededData = await seededRes.json();
    return ((seededData?.books ?? []) as BookRecord[]).sort((a, b) => b.createdAt - a.createdAt);
  }

  // Browser IndexedDB Local Storage
  const db = await openDb();
  const tx = db.transaction(STORE_BOOKS, 'readonly');
  const existing = (await txPromise(tx.objectStore(STORE_BOOKS).getAll())) as BookRecord[];
  if (existing.length > 0) {
    return existing.sort((a, b) => b.createdAt - a.createdAt);
  }

  const samples = await createInitialSampleBooks();
  const writeTx = db.transaction(STORE_BOOKS, 'readwrite');
  const writeStore = writeTx.objectStore(STORE_BOOKS);
  for (const book of samples) {
    writeStore.put(book);
  }
  await new Promise<void>((resolve, reject) => {
    writeTx.oncomplete = () => resolve();
    writeTx.onerror = () => reject(writeTx.error);
  });
  return samples;
}

export async function saveBook(book: BookRecord): Promise<void> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    await uploadBookToDiskVault(book);
    return;
  }

  const db = await openDb();
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  tx.objectStore(STORE_BOOKS).put(book);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteBook(bookId: string): Promise<void> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    await fetch(`/api/vault/books/${encodeURIComponent(bookId)}`, { method: 'DELETE' });
    return;
  }

  const db = await openDb();
  const tx = db.transaction([STORE_BOOKS, STORE_PROGRESS, STORE_NOTES], 'readwrite');
  tx.objectStore(STORE_BOOKS).delete(bookId);
  tx.objectStore(STORE_PROGRESS).delete(bookId);
  tx.objectStore(STORE_NOTES).delete(bookId);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listAllReadingProgress(): Promise<Record<string, ReadingProgress>> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    const res = await fetch('/api/vault/progress', { cache: 'no-store' });
    const data = await res.json();
    return (data?.progress ?? {}) as Record<string, ReadingProgress>;
  }

  const db = await openDb();
  const tx = db.transaction(STORE_PROGRESS, 'readonly');
  const rows = (await txPromise(tx.objectStore(STORE_PROGRESS).getAll())) as ReadingProgress[];
  const map: Record<string, ReadingProgress> = {};
  for (const row of rows) {
    map[row.bookId] = row;
  }
  return map;
}

export async function saveReadingProgress(progress: ReadingProgress): Promise<void> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    await fetch(`/api/vault/progress/${encodeURIComponent(progress.bookId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(progress)
    });
    return;
  }

  const db = await openDb();
  const tx = db.transaction(STORE_PROGRESS, 'readwrite');
  tx.objectStore(STORE_PROGRESS).put(progress);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listNotesForBook(bookId: string): Promise<ReadingNote[]> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    const res = await fetch(`/api/vault/notes/${encodeURIComponent(bookId)}`, { cache: 'no-store' });
    const data = await res.json();
    return (data?.notes ?? []) as ReadingNote[];
  }

  const db = await openDb();
  const tx = db.transaction(STORE_NOTES, 'readonly');
  const row = (await txPromise(tx.objectStore(STORE_NOTES).get(bookId))) as
    | { bookId: string; notes: ReadingNote[] }
    | undefined;
  return row?.notes ?? [];
}

export async function saveNotesForBook(bookId: string, notes: ReadingNote[]): Promise<void> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    await fetch(`/api/vault/notes/${encodeURIComponent(bookId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes })
    });
    return;
  }

  const db = await openDb();
  const tx = db.transaction(STORE_NOTES, 'readwrite');
  tx.objectStore(STORE_NOTES).put({ bookId, notes });
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLocalProfile(): Promise<LocalProfile | null> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    try {
      const res = await fetch('/api/vault/profile', { cache: 'no-store' });
      const data = await res.json();
      if (data?.profile?.name && data?.profile?.avatar) return data.profile as LocalProfile;
    } catch {
      // fall through
    }
  }
  return null;
}

export async function saveLocalProfile(profile: LocalProfile): Promise<void> {
  const backend = await detectLocalVault();
  if (backend.kind === 'local-disk') {
    await fetch('/api/vault/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile)
    });
  }
}

export async function getStorageStats(books: BookRecord[]): Promise<StorageStats> {
  const backend = await detectLocalVault();
  const booksBytes = books.reduce((sum, b) => sum + b.totalBytes, 0);
  const wallpaperCount = books.reduce((sum, b) => sum + b.wallpapers.length, 0);

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  if (backend.kind === 'browser-indexeddb' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota ?? null;
      usageBytes = est.usage ?? null;
    } catch {
      // ignore
    }
  }

  return {
    backend: backend.kind,
    vaultPath: backend.vaultPath,
    bookCount: books.length,
    wallpaperCount,
    booksBytes,
    quotaBytes,
    usageBytes
  };
}

export async function decodeSmartText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  }
}

export function splitTextIntoChapters(rawText: string, fallbackTitle: string): BookChapter[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [{ title: fallbackTitle, content: '（空白文本内容）' }];
  }

  const headingRegex = /^(?:#{1,3}\s+.+|第[一二三四五六七八九十百千0-9]+[章节回卷部篇].*)$/gm;
  const matches = [...normalized.matchAll(headingRegex)];

  if (matches.length >= 2) {
    const chapters: BookChapter[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index ?? 0;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;
      const chunk = normalized.slice(start, end).trim();
      const firstNewline = chunk.indexOf('\n');
      const title = firstNewline === -1 ? chunk : chunk.slice(0, firstNewline).replace(/^#+\s*/, '').trim();
      const body = firstNewline === -1 ? '' : chunk.slice(firstNewline + 1).trim();
      if (body.length > 1800) {
        chapters.push(...paginateChunk(title, body, 1500));
      } else {
        chapters.push({ title: title || `第 ${chapters.length + 1} 节`, content: body || title });
      }
    }
    return chapters;
  }

  return paginateChunk(fallbackTitle, normalized, 1400);
}

function paginateChunk(baseTitle: string, text: string, maxChars: number): BookChapter[] {
  const paragraphs = text.split(/\n{2,}/);
  const chapters: BookChapter[] = [];
  let buffer = '';
  let pageIndex = 1;

  for (const para of paragraphs) {
    if (buffer.length + para.length > maxChars && buffer.length > 0) {
      chapters.push({
        title: `${baseTitle}（第 ${pageIndex} 页）`,
        content: buffer.trim()
      });
      buffer = para;
      pageIndex++;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  if (buffer.trim()) {
    chapters.push({
      title: pageIndex === 1 ? baseTitle : `${baseTitle}（第 ${pageIndex} 页）`,
      content: buffer.trim()
    });
  }
  return chapters;
}

export async function processWallpaperFile(
  file: File,
  index: number,
  compress: boolean,
  roleOverride?: BookWallpaper['role']
): Promise<{ wallpaper: BookWallpaper; originalBytes: number }> {
  const originalBytes = file.size;
  const role: BookWallpaper['role'] = roleOverride ?? (index === 0 ? 'cover' : index === 1 ? 'backdrop' : 'page');

  if (!compress) {
    return {
      originalBytes,
      wallpaper: {
        id: `wp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        role,
        mimeType: file.type || 'image/png',
        sizeBytes: file.size,
        blob: file
      }
    };
  }

  const bitmap = await createImageBitmap(file);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx?.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const compressedBlob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b ?? file), 'image/webp', 0.82);
  });

  const finalBlob = compressedBlob.size < file.size ? compressedBlob : file;

  return {
    originalBytes,
    wallpaper: {
      id: `wp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      role,
      mimeType: finalBlob.type || file.type,
      sizeBytes: finalBlob.size,
      blob: finalBlob
    }
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
