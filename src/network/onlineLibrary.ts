import type { BookRecord, ShelfBookHitInfo } from '../types/room';

export interface OnlineLibraryBook {
  id: number;
  title: string;
  alt_title: string | null;
  author: string;
  country: string;
  bytes: number;
  status: 'available' | 'borrowed';
  borrowed_by: string | null;
  mine: boolean;
  seconds_left: number | null;
  borrowed_at?: string;
  expires_at?: string;
  shelf_slot: number | null;
  shelf_bay: string | null;
  shelf_face: number | null;
  shelf_tier: number | null;
  shelf_compartment: number | null;
  call_number: string | null;
}

export interface OnlineReadPageResult {
  title: string;
  text: string;
  page: number;
  total_pages: number;
  expires_at?: string;
}

const READER_ID_KEY = 'rr_reader_id';

export function getOnlineReaderId(): string {
  try {
    let v = localStorage.getItem(READER_ID_KEY);
    if (!v) {
      v = 'r-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(READER_ID_KEY, v);
    }
    return v;
  } catch {
    return 'r-anon';
  }
}

export async function detectOnlineLibrary(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2800);
    const res = await fetch('/api/shelf', { cache: 'no-store', signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const data = (await res.json()) as { books?: unknown };
    return Array.isArray(data?.books);
  } catch {
    return false;
  }
}

export async function fetchOnlineBooks(
  readerId: string
): Promise<{ books: OnlineLibraryBook[]; expired: Array<{ id: number; title: string }> }> {
  const res = await fetch(`/api/books?reader_id=${encodeURIComponent(readerId)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as {
    books?: OnlineLibraryBook[];
    expired?: Array<{ id: number; title: string }>;
  };
  return {
    books: Array.isArray(data.books) ? data.books : [],
    expired: Array.isArray(data.expired) ? data.expired : []
  };
}

export async function fetchOnlineShelf(readerId: string): Promise<OnlineLibraryBook[]> {
  const res = await fetch(`/api/shelf?reader_id=${encodeURIComponent(readerId)}`, { cache: 'no-store' });
  if (!res.ok) return [];
  const data = (await res.json()) as { books?: OnlineLibraryBook[] };
  return Array.isArray(data.books) ? data.books : [];
}

export async function borrowOnlineBook(
  id: number,
  readerId: string,
  nickname: string
): Promise<{ ok: boolean; conflict?: boolean; error?: string; book?: OnlineLibraryBook }> {
  const res = await fetch('/api/borrow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, reader_id: readerId, nickname })
  });
  const body = (await res.json().catch(() => ({}))) as OnlineLibraryBook & { error?: string };
  if (res.status === 409) {
    return { ok: false, conflict: true, error: body.error || 'already_borrowed' };
  }
  if (!res.ok) {
    return { ok: false, error: body.error || `HTTP ${res.status}` };
  }
  return { ok: true, book: body };
}

export async function returnOnlineBook(id: number, readerId: string): Promise<boolean> {
  const res = await fetch('/api/return', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, reader_id: readerId })
  });
  return res.ok;
}

export async function fetchOnlineBookAsRecord(
  book: OnlineLibraryBook,
  readerId: string,
  maxPages = 8
): Promise<BookRecord> {
  const chapters: BookRecord['chapters'] = [];
  const firstRes = await fetch(
    `/api/read/${book.id}?reader_id=${encodeURIComponent(readerId)}&page=0`,
    { cache: 'no-store' }
  );
  if (!firstRes.ok) {
    const errBody = (await firstRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `HTTP ${firstRes.status}`);
  }
  const first = (await firstRes.json()) as OnlineReadPageResult;
  const totalPages = Math.max(1, first.total_pages || 1);
  const fetchCount = Math.min(totalPages, maxPages);

  chapters.push({
    title: `第 1 / ${totalPages} 节`,
    content: first.text || ''
  });

  for (let p = 1; p < fetchCount; p++) {
    const r = await fetch(`/api/read/${book.id}?reader_id=${encodeURIComponent(readerId)}&page=${p}`, {
      cache: 'no-store'
    });
    if (!r.ok) break;
    const d = (await r.json()) as OnlineReadPageResult;
    chapters.push({
      title: `第 ${p + 1} / ${totalPages} 节`,
      content: d.text || ''
    });
  }

  return {
    id: `online-book-${book.id}`,
    title: book.alt_title ? `${book.title}（${book.alt_title}）` : book.title,
    author: book.author || '馆藏作者',
    coverColor: '#284b3e',
    sourceType: 'text',
    chapters,
    wallpapers: [],
    totalBytes: book.bytes || chapters.reduce((acc, c) => acc + c.content.length * 2, 0),
    createdAt: Date.now()
  };
}

export function mapOnlineShelfToHitInfo(book: OnlineLibraryBook): ShelfBookHitInfo | null {
  if (!book.shelf_bay || !book.shelf_tier || !book.shelf_compartment) return null;
  return {
    id: `online-${book.id}`,
    onlineBookId: book.id,
    titleOriginal: book.title,
    titleZh: book.alt_title || book.title,
    authorOriginal: book.author,
    authorZh: book.author,
    callNumber: book.call_number || `S${book.shelf_slot ?? book.id}`,
    countryZh: book.country || '馆藏',
    bayId: book.shelf_bay,
    faceIdx: book.shelf_face ?? 0,
    tier: book.shelf_tier,
    compartment: book.shelf_compartment,
    sourceBytes: book.bytes || 180000,
    publicDomainNote: '在线馆藏 · 支持借阅与阅读',
    status: book.status,
    borrowedBy: book.borrowed_by,
    mine: book.mine,
    secondsLeft: book.seconds_left
  };
}
