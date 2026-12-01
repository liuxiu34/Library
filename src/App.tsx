import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Armchair,
  BookOpen,
  Clock,
  Compass,
  Eye,
  HardDrive,
  HelpCircle,
  LogOut,
  Radio,
  Search,
  ServerOff,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  Volume2,
  VolumeX
} from 'lucide-react';
import { playSoftChime } from './audio/chime';
import { AvatarCustomizerModal } from './components/AvatarCustomizerModal';
import { BookReaderModal } from './components/BookReaderModal';
import { BookShelfModal } from './components/BookShelfModal';
import { CameraGuideModal } from './components/CameraGuideModal';
import { DataBoundaryModal } from './components/DataBoundaryModal';
import { DeskReadingHud, GlassesViewportOverlay } from './components/DeskReadingHud';
import { LibraryCatalogModal } from './components/LibraryCatalogModal';
import { LibrarySplashOverlay } from './components/LibrarySplashOverlay';
import { SeatDirectoryDrawer } from './components/SeatDirectoryDrawer';
import { ShelfBookModal } from './components/ShelfBookModal';
import { INITIAL_CATALOG_BOOKS } from './data/catalog';
import {
  DEFAULT_AVATARS,
  normalizeAvatarConfig,
  READING_DURATION_PRESETS,
  SEAT_LAYOUTS
} from './data/presets';
import {
  borrowOnlineBook,
  detectOnlineLibrary,
  fetchOnlineBookAsRecord,
  fetchOnlineBooks,
  fetchOnlineShelf,
  getOnlineReaderId,
  mapOnlineShelfToHitInfo,
  returnOnlineBook,
  type OnlineLibraryBook
} from './network/onlineLibrary';
import { getDefaultOnlineWsUrl, RoomSyncClient, type SyncStatus } from './network/roomSync';
import { subscribeAvatarLoading } from './scene/avatarBuilder';
import {
  buildChapterSpreads,
  DEFAULT_DESK_BOOK_SCALE,
  DEFAULT_DESK_BOOK_TILT_DEG,
  DEFAULT_DESK_CONTRAST_BOOST,
  DEFAULT_DESK_DISTANCE,
  MAX_DESK_BOOK_TILT_DEG,
  MIN_DESK_BOOK_TILT_DEG,
  type DeskFontScale,
  type DeskPaperTone
} from './scene/deskBookBuilder';
import { ReadingRoomEngine } from './scene/ReadingRoomEngine';
import {
  deleteBook,
  getStorageStats,
  listAllBooks,
  listAllReadingProgress,
  loadLocalProfile,
  saveBook,
  saveLocalProfile,
  saveReadingProgress
} from './storage/bookDb';
import type {
  AvatarConfig,
  BookRecord,
  CameraMode,
  DeskReadingScheme,
  GlassesStyle,
  HudSnapshot,
  PresenceMode,
  ReadingProgress,
  ShelfBookHitInfo,
  StorageStats
} from './types/room';

const PROFILE_STORAGE_KEY = 'reading-room-profile-v1';
const DESK_SCHEMES_STORAGE_KEY = 'reading-room-desk-schemes-v1';
const PRESENCE_MODE_KEY = 'reading-room-presence-mode-v1';
const WS_URL_KEY = 'reading-room-ws-url-v1';

const VALID_GLASSES = new Set<GlassesStyle>(['none', 'half', 'round', 'square']);
const VALID_FONT_SCALES = new Set<DeskFontScale>(['compact', 'normal', 'large']);
const VALID_PAPER_TONES = new Set<DeskPaperTone>(['ivory', 'parchment', 'dark']);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeDeskScheme(raw: Partial<DeskReadingScheme> & { id?: unknown; name?: unknown }): DeskReadingScheme | null {
  if (typeof raw?.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '未命名方案',
    deskDistance: clampNum(raw.deskDistance, 0.34, 1.05, DEFAULT_DESK_DISTANCE),
    deskBookTiltDeg: Math.round(
      clampNum(raw.deskBookTiltDeg, MIN_DESK_BOOK_TILT_DEG, MAX_DESK_BOOK_TILT_DEG, DEFAULT_DESK_BOOK_TILT_DEG)
    ),
    deskBookScale: clampNum(raw.deskBookScale, 0.82, 1.42, DEFAULT_DESK_BOOK_SCALE),
    deskLookYaw: clampNum(raw.deskLookYaw, -1.95, 1.95, 0),
    deskLookPitch: clampNum(raw.deskLookPitch, -0.35, 0.92, 0),
    fontScale: VALID_FONT_SCALES.has(raw.fontScale as DeskFontScale)
      ? (raw.fontScale as DeskFontScale)
      : 'normal',
    paperTone: VALID_PAPER_TONES.has(raw.paperTone as DeskPaperTone)
      ? (raw.paperTone as DeskPaperTone)
      : 'parchment',
    contrastBoost: clampNum(raw.contrastBoost, 0.9, 1.3, DEFAULT_DESK_CONTRAST_BOOST),
    glasses: VALID_GLASSES.has(raw.glasses as GlassesStyle) ? (raw.glasses as GlassesStyle) : 'none',
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
  };
}

function loadSavedDeskSchemes(): { schemes: DeskReadingScheme[]; defaultSchemeId: string | null } {
  try {
    const raw = localStorage.getItem(DESK_SCHEMES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { schemes?: unknown[]; defaultSchemeId?: unknown };
      const list = Array.isArray(parsed?.schemes)
        ? parsed.schemes
            .map((item) => normalizeDeskScheme((item ?? {}) as Partial<DeskReadingScheme>))
            .filter((item): item is DeskReadingScheme => Boolean(item))
        : [];
      const defId =
        typeof parsed?.defaultSchemeId === 'string' && list.some((s) => s.id === parsed.defaultSchemeId)
          ? parsed.defaultSchemeId
          : null;
      return { schemes: list, defaultSchemeId: defId };
    }
  } catch {
    // ignore
  }
  return { schemes: [], defaultSchemeId: null };
}

function loadSavedProfile(): { name: string; avatar: AvatarConfig } {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.avatar?.gender && parsed?.name) {
        return {
          name: parsed.name,
          avatar: normalizeAvatarConfig(parsed.avatar)
        };
      }
    }
  } catch {
    // ignore
  }
  const initialGender = Math.random() > 0.5 ? 'female' : 'male';
  return {
    name: initialGender === 'female' ? '新入馆女生' : '新入馆男生',
    avatar: { ...DEFAULT_AVATARS[initialGender] }
  };
}

function loadInitialPresenceMode(): PresenceMode {
  try {
    const saved = localStorage.getItem(PRESENCE_MODE_KEY) as PresenceMode | null;
    if (saved === 'offline-local' || saved === 'online-presence') return saved;
  } catch {
    // ignore
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'client' ? 'offline-local' : 'online-presence';
}

function loadInitialWsUrl(): string {
  try {
    return localStorage.getItem(WS_URL_KEY) || getDefaultOnlineWsUrl();
  } catch {
    return getDefaultOnlineWsUrl();
  }
}

function getTabClientId(): string {
  const existing = sessionStorage.getItem('reading-room-client-id');
  if (existing) return existing;
  const fresh = `reader-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  sessionStorage.setItem('reading-room-client-id', fresh);
  return fresh;
}

function formatClock(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.floor(Math.max(0, sec) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ReadingRoomEngine | null>(null);
  const syncRef = useRef<RoomSyncClient | null>(null);

  const [selfId] = useState(getTabClientId);
  const initialProfile = useRef(loadSavedProfile());
  const initialSchemesState = useRef(loadSavedDeskSchemes());
  const initialDefaultScheme =
    initialSchemesState.current.schemes.find(
      (s) => s.id === initialSchemesState.current.defaultSchemeId
    ) ?? null;

  const [userName, setUserName] = useState(initialProfile.current.name);
  const [avatar, setAvatar] = useState<AvatarConfig>(() =>
    initialDefaultScheme
      ? { ...initialProfile.current.avatar, glasses: initialDefaultScheme.glasses }
      : initialProfile.current.avatar
  );

  const [books, setBooks] = useState<BookRecord[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>({});
  const [storageStats, setStorageStats] = useState<StorageStats>({
    backend: 'browser-indexeddb',
    bookCount: 0,
    wallpaperCount: 0,
    booksBytes: 0,
    quotaBytes: null,
    usageBytes: null
  });

  const [presenceMode, setPresenceMode] = useState<PresenceMode>(loadInitialPresenceMode);
  const [wsUrl, setWsUrl] = useState<string>(loadInitialWsUrl);
  const [lastPacket, setLastPacket] = useState<Record<string, unknown> | null>(null);

  const [sessionDurationSec, setSessionDurationSec] = useState<number>(25 * 60);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [isSeated, setIsSeated] = useState(false);
  const [currentSeatId, setCurrentSeatId] = useState<string | null>(null);
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [readingMode, setReadingMode] = useState<'none' | 'desk' | 'full'>('none');
  const [deskChapterIdx, setDeskChapterIdx] = useState(0);
  const [deskSpreadIdx, setDeskSpreadIdx] = useState(0);
  const [deskWallpaperIdx, setDeskWallpaperIdx] = useState(0);
  const [deskGalleryMode, setDeskGalleryMode] = useState(false);
  const [deskPaperTone, setDeskPaperTone] = useState<DeskPaperTone>(
    initialDefaultScheme?.paperTone ?? 'parchment'
  );
  const [deskContrastBoost, setDeskContrastBoost] = useState(
    initialDefaultScheme?.contrastBoost ?? DEFAULT_DESK_CONTRAST_BOOST
  );
  const [deskFontScale, setDeskFontScale] = useState<DeskFontScale>(
    initialDefaultScheme?.fontScale ?? 'normal'
  );
  const [deskBookScale, setDeskBookScale] = useState(
    initialDefaultScheme?.deskBookScale ?? DEFAULT_DESK_BOOK_SCALE
  );
  const [deskBookTiltDeg, setDeskBookTiltDeg] = useState(
    initialDefaultScheme?.deskBookTiltDeg ?? DEFAULT_DESK_BOOK_TILT_DEG
  );
  const [deskSchemes, setDeskSchemes] = useState<DeskReadingScheme[]>(
    initialSchemesState.current.schemes
  );
  const [defaultSchemeId, setDefaultSchemeId] = useState<string | null>(
    initialSchemesState.current.defaultSchemeId
  );
  const [activeSchemeId, setActiveSchemeId] = useState<string | null>(
    initialDefaultScheme?.id ?? null
  );
  const [avatarLoadState, setAvatarLoadState] = useState<{
    pending: number;
    total: number;
    failed: number;
    lastError: string | null;
  }>({
    pending: 0,
    total: 0,
    failed: 0,
    lastError: null
  });

  const [isAvatarOpen, setIsAvatarOpen] = useState(false);
  const [isShelfOpen, setIsShelfOpen] = useState(false);
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [selectedShelfBook, setSelectedShelfBook] = useState<ShelfBookHitInfo | null>(null);
  const [onlineAvailable, setOnlineAvailable] = useState(false);
  const [onlineBooks, setOnlineBooks] = useState<OnlineLibraryBook[]>([]);
  const [onlineShelfList, setOnlineShelfList] = useState<OnlineLibraryBook[]>([]);
  const [isSeatDrawerOpen, setIsSeatDrawerOpen] = useState(false);
  const [isCameraGuideOpen, setIsCameraGuideOpen] = useState(false);
  const [isBoundaryOpen, setIsBoundaryOpen] = useState(false);

  const [botsEnabled, setBotsEnabled] = useState(true);
  const [muted, setMuted] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    presenceMode === 'offline-local' ? 'offline' : 'connecting'
  );
  const [toast, setToast] = useState<string | null>(null);
  const [isSplashOpen, setIsSplashOpen] = useState(true);
  const [hintVisible, setHintVisible] = useState(false);
  const [isImmersiveCollapsed, setIsImmersiveCollapsed] = useState(false);
  const [hudSubMenuOpen, setHudSubMenuOpen] = useState(false);
  const [hudHovered, setHudHovered] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>({
    cameraMode: 'overview',
    pointerLocked: false,
    nearbySeatId: null,
    hoveredSeatId: null,
    hoveredTerminal: false,
    hoveredShelfBook: null,
    nearTerminal: false,
    nearBookshelf: false,
    shelfZoom: 1,
    highlightedBayId: null,
    selectedPeer: null,
    isWalkingToSeat: false,
    autoSeatTargetId: null,
    deskDistance: initialDefaultScheme?.deskDistance ?? DEFAULT_DESK_DISTANCE,
    deskLookYaw: initialDefaultScheme?.deskLookYaw ?? 0,
    deskLookPitch: initialDefaultScheme?.deskLookPitch ?? 0,
    seatStates: [],
    peers: [],
    fpsHint: '点击发光绿圈空座即可自动走过去入座'
  });

  const pendingBookRef = useRef<BookRecord | null>(null);
  const diskHydratedRef = useRef(false);
  const initialEngineDeskRef = useRef({
    deskDistance: initialDefaultScheme?.deskDistance ?? DEFAULT_DESK_DISTANCE,
    deskBookScale: initialDefaultScheme?.deskBookScale ?? DEFAULT_DESK_BOOK_SCALE,
    deskBookTiltDeg: initialDefaultScheme?.deskBookTiltDeg ?? DEFAULT_DESK_BOOK_TILT_DEG,
    deskLookYaw: initialDefaultScheme?.deskLookYaw ?? 0,
    deskLookPitch: initialDefaultScheme?.deskLookPitch ?? 0
  });
  const activeOrDefaultSchemeRef = useRef<DeskReadingScheme | null>(initialDefaultScheme);
  activeOrDefaultSchemeRef.current =
    deskSchemes.find((s) => s.id === activeSchemeId) ??
    deskSchemes.find((s) => s.id === defaultSchemeId) ??
    null;
  const warnedRef = useRef(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const sessionDurationRef = useRef(sessionDurationSec);
  sessionDurationRef.current = sessionDurationSec;
  const turnDeskPageRef = useRef<(action: 'prev' | 'next') => void>(() => {});
  const progressMapRef = useRef(progressMap);
  progressMapRef.current = progressMap;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Show contextual dark hint pill briefly after splash settles and on mode transitions
  useEffect(() => {
    if (isSplashOpen) {
      setHintVisible(false);
      return;
    }
    let hideTimer = 0;
    const showTimer = window.setTimeout(() => {
      setHintVisible(true);
      hideTimer = window.setTimeout(() => setHintVisible(false), 4500);
    }, 240);
    return () => {
      window.clearTimeout(showTimer);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, [isSplashOpen, hud.cameraMode, hud.pointerLocked, readingMode]);

  const isDeskReading = readingMode === 'desk' && isSeated && Boolean(activeBook);
  const isMinimalReadingHud = isDeskReading && isImmersiveCollapsed;

  // Reset immersive collapse whenever entering/leaving active desk reading state
  useEffect(() => {
    if (!isDeskReading) {
      setIsImmersiveCollapsed(false);
      setHudSubMenuOpen(false);
      setHudHovered(false);
    } else {
      setIsImmersiveCollapsed(false);
    }
  }, [isDeskReading]);

  // Auto-collapse reading HUD & side cards into immersive rings after 10s of inactivity
  useEffect(() => {
    if (!isDeskReading || isImmersiveCollapsed || hudSubMenuOpen || hudHovered) return;
    const timer = window.setTimeout(() => {
      setIsImmersiveCollapsed(true);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [isDeskReading, isImmersiveCollapsed, hudSubMenuOpen, hudHovered]);

  // While collapsed, reveal bottom & top-center menus only if cursor stays motionless in bottom menu zone for 2s
  useEffect(() => {
    if (!isDeskReading || !isImmersiveCollapsed) return;
    let dwellTimer: number | null = null;
    let lastX = -1;
    let lastY = -1;

    const clearDwell = () => {
      if (dwellTimer !== null) {
        window.clearTimeout(dwellTimer);
        dwellTimer = null;
      }
    };

    const isInBottomMenuZone = (x: number, y: number) => {
      const halfW = Math.min(460, window.innerWidth * 0.45);
      return Math.abs(x - window.innerWidth * 0.5) <= halfW && y >= window.innerHeight - 84;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.clientX === lastX && e.clientY === lastY) return;
      lastX = e.clientX;
      lastY = e.clientY;
      clearDwell();
      if (e.buttons !== 0) return;
      if (isInBottomMenuZone(e.clientX, e.clientY)) {
        dwellTimer = window.setTimeout(() => {
          setIsImmersiveCollapsed(false);
        }, 2000);
      }
    };

    const onInterrupt = () => {
      clearDwell();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onInterrupt, { passive: true });
    window.addEventListener('wheel', onInterrupt, { passive: true });
    window.addEventListener('blur', onInterrupt);
    document.addEventListener('mouseleave', onInterrupt);

    return () => {
      clearDwell();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onInterrupt);
      window.removeEventListener('wheel', onInterrupt);
      window.removeEventListener('blur', onInterrupt);
      document.removeEventListener('mouseleave', onInterrupt);
    };
  }, [isDeskReading, isImmersiveCollapsed]);

  useEffect(() => {
    return subscribeAvatarLoading(setAvatarLoadState);
  }, []);

  const avatarErrorWarnedRef = useRef(false);
  useEffect(() => {
    if (
      !isSplashOpen &&
      avatarLoadState.failed > 0 &&
      avatarLoadState.pending === 0 &&
      !avatarErrorWarnedRef.current
    ) {
      avatarErrorWarnedRef.current = true;
      showToast(
        `提示：${avatarLoadState.failed} 位 3D 人物模型加载失败（${avatarLoadState.lastError ?? '资源缺失'}），请确认服务端已完整部署 /anime-avatars/ 目录`
      );
    }
  }, [isSplashOpen, avatarLoadState, showToast]);

  const refreshOnlineLibrary = useCallback(async () => {
    const readerId = getOnlineReaderId();
    try {
      const [booksRes, shelfRes] = await Promise.all([
        fetchOnlineBooks(readerId),
        fetchOnlineShelf(readerId)
      ]);
      setOnlineBooks(booksRes.books);
      setOnlineShelfList(shelfRes);
      if (booksRes.expired.length > 0) {
        showToast(`借阅到期自动归还：${booksRes.expired.map((x) => `《${x.title}》`).join('、')}`);
      }
    } catch {
      // ignore transient network errors during background poll
    }
  }, [showToast]);

  useEffect(() => {
    let cancelled = false;
    let pollTimer = 0;
    void detectOnlineLibrary().then((ok) => {
      if (cancelled || !ok) return;
      setOnlineAvailable(true);
      void refreshOnlineLibrary();
      pollTimer = window.setInterval(() => {
        void refreshOnlineLibrary();
      }, 20000);
    });
    return () => {
      cancelled = true;
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [refreshOnlineLibrary]);

  // Sync 3D bookshelf spine labels with either online server shelf mapping or local catalog + imported books
  const lastShelfCatalogSigRef = useRef<string>(
    `seed:${INITIAL_CATALOG_BOOKS.map((b) => b.id).join(',')}`
  );
  useEffect(() => {
    if (!diskHydratedRef.current && !onlineAvailable) return;

    let nextCatalog: ShelfBookHitInfo[];
    let nextSig: string;

    if (onlineAvailable && onlineShelfList.length > 0) {
      const mapped = onlineShelfList
        .map((b) => mapOnlineShelfToHitInfo(b))
        .filter((x): x is ShelfBookHitInfo => Boolean(x));
      if (mapped.length > 0) {
        nextCatalog = mapped;
        nextSig = `online:${mapped.map((m) => `${m.id}:${m.status ?? ''}:${m.mine ? 1 : 0}`).join(',')}`;
      } else {
        return;
      }
    } else {
      const existingTitles = new Set<string>();
      for (const item of INITIAL_CATALOG_BOOKS) {
        existingTitles.add(item.titleZh.toLowerCase());
        existingTitles.add(item.titleOriginal.toLowerCase());
      }
      const extraSlots: Array<{ bayId: string; tier: number; compartment: number; callPrefix: string }> = [
        { bayId: 'WI-1', tier: 4, compartment: 3, callPrefix: 'I247' },
        { bayId: 'WI-1', tier: 3, compartment: 3, callPrefix: 'I247' },
        { bayId: 'WI-1', tier: 4, compartment: 1, callPrefix: 'I247' },
        { bayId: 'WO-1', tier: 4, compartment: 2, callPrefix: 'B2' },
        { bayId: 'WO-1', tier: 3, compartment: 2, callPrefix: 'B2' },
        { bayId: 'EO-4', tier: 3, compartment: 1, callPrefix: 'K204' }
      ];
      const extraLocalEntries: ShelfBookHitInfo[] = [];
      let extraIdx = 0;
      for (const lb of books) {
        const norm = lb.title.trim().toLowerCase();
        if (!norm || existingTitles.has(norm)) continue;
        const slot = extraSlots[extraIdx];
        if (!slot) break;
        extraIdx += 1;
        extraLocalEntries.push({
          id: `local-shelf-${lb.id}`,
          titleOriginal: lb.title,
          titleZh: lb.title,
          authorOriginal: lb.author || '本地藏书',
          authorZh: lb.author || '本地藏书',
          callNumber: `${slot.callPrefix}.${10 + extraIdx}`,
          countryZh: '本地导入',
          bayId: slot.bayId,
          faceIdx: 0,
          tier: slot.tier,
          compartment: slot.compartment,
          sourceBytes: Math.max(12000, lb.totalBytes || 0),
          publicDomainNote: '本地导入书籍 · 点击即可直接阅读'
        });
      }
      nextCatalog = [...INITIAL_CATALOG_BOOKS, ...extraLocalEntries];
      nextSig = `seed:${nextCatalog.map((b) => b.id).join(',')}`;
    }

    if (nextSig === lastShelfCatalogSigRef.current) return;
    lastShelfCatalogSigRef.current = nextSig;
    engineRef.current?.updateShelfCatalog(nextCatalog);
  }, [onlineAvailable, onlineShelfList, books]);

  const applyDeskReadingScheme = useCallback(
    (scheme: DeskReadingScheme, quiet = false) => {
      setDeskPaperTone(scheme.paperTone);
      setDeskContrastBoost(scheme.contrastBoost);
      setDeskFontScale(scheme.fontScale);
      setDeskSpreadIdx(0);
      setDeskBookScale(scheme.deskBookScale);
      setDeskBookTiltDeg(scheme.deskBookTiltDeg);
      setAvatar((prev) => (prev.glasses === scheme.glasses ? prev : { ...prev, glasses: scheme.glasses }));
      setActiveSchemeId(scheme.id);
      engineRef.current?.setDeskDistance(scheme.deskDistance);
      engineRef.current?.setDeskBookScale(scheme.deskBookScale);
      engineRef.current?.setDeskBookTilt(scheme.deskBookTiltDeg);
      engineRef.current?.setDeskLook(scheme.deskLookYaw, scheme.deskLookPitch);
      if (!quiet) {
        showToast(`已应用阅读方案「${scheme.name}」`);
      }
    },
    [showToast]
  );

  // Load books, progress, and disk profile (if local disk vault is running)
  const refreshLocalLibrary = useCallback(async () => {
    const [loadedBooks, loadedProgress, diskProfile] = await Promise.all([
      listAllBooks(),
      listAllReadingProgress(),
      loadLocalProfile()
    ]);
    diskHydratedRef.current = true;
    setBooks(loadedBooks);
    setProgressMap(loadedProgress);
    setStorageStats(await getStorageStats(loadedBooks));
    if (diskProfile) {
      setUserName(diskProfile.name);
      const normAvatar = normalizeAvatarConfig(diskProfile.avatar);
      setAvatar(normAvatar);
      if (Array.isArray(diskProfile.deskSchemes)) {
        const cleanSchemes = diskProfile.deskSchemes
          .map((item) => normalizeDeskScheme(item))
          .filter((item): item is DeskReadingScheme => Boolean(item));
        const cleanDefId =
          typeof diskProfile.defaultSchemeId === 'string' &&
          cleanSchemes.some((s) => s.id === diskProfile.defaultSchemeId)
            ? diskProfile.defaultSchemeId
            : null;
        setDeskSchemes(cleanSchemes);
        setDefaultSchemeId(cleanDefId);
        const defScheme = cleanSchemes.find((s) => s.id === cleanDefId) ?? null;
        if (defScheme) {
          applyDeskReadingScheme(defScheme, true);
        }
      }
    }
  }, [applyDeskReadingScheme]);

  useEffect(() => {
    void refreshLocalLibrary();
  }, [refreshLocalLibrary]);

  // Persist avatar, nickname, and reading schemes strictly locally
  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ name: userName, avatar }));
      localStorage.setItem(
        DESK_SCHEMES_STORAGE_KEY,
        JSON.stringify({ schemes: deskSchemes, defaultSchemeId })
      );
    } catch {
      // ignore
    }
    if (diskHydratedRef.current) {
      void saveLocalProfile({
        name: userName,
        avatar,
        deskSchemes,
        defaultSchemeId
      });
    }
    engineRef.current?.updateSelfProfile(userName || '访客读者', avatar);
  }, [userName, avatar, deskSchemes, defaultSchemeId]);

  // Initialize 3D Engine & Presence Sync
  useEffect(() => {
    if (!mountRef.current) return;

    const engine = new ReadingRoomEngine(
      mountRef.current,
      {
        id: selfId,
        name: initialProfile.current.name,
        avatar: initialProfile.current.avatar
      },
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
          const selfSeat = snapshot.seatStates.find((s) => s.occupantId === selfId) ?? null;
          setIsSeated(Boolean(selfSeat));
          setCurrentSeatId(selfSeat?.id ?? null);
        },
        onSeatClick: (seatId) => {
          const ok = engine.walkToAndSit(seatId);
          if (!ok) {
            showToast(`座位 ${seatId} 当前已被占用，请选择绿圈空座`);
          }
        },
        onPeerClick: (peer) => {
          showToast(
            `${peer.name} 正在 ${peer.seatId ?? '馆内'} 阅读 ${peer.bookTitle ?? '书籍'}（剩余 ${formatClock(peer.remainingSeconds)}）`
          );
        },
        onCameraModeChange: () => {},
        onDeskBookAction: (action) => {
          turnDeskPageRef.current(action);
        },
        onCatalogTerminalClick: () => {
          setIsCatalogOpen(true);
        },
        onShelfBookClick: (book) => {
          setSelectedShelfBook(book);
        }
      },
      { startPausedForSplash: true }
    );
    engineRef.current = engine;
    engine.setDeskDistance(initialEngineDeskRef.current.deskDistance);
    engine.setDeskBookScale(initialEngineDeskRef.current.deskBookScale);
    engine.setDeskBookTilt(initialEngineDeskRef.current.deskBookTiltDeg);

    const sync = new RoomSyncClient(selfId, {
      onPeersSnapshot: (peers) => {
        for (const p of peers) engine.upsertRemotePeer(p);
      },
      onPeerUpdate: (peer) => {
        engine.upsertRemotePeer(peer);
      },
      onPeerLeave: (id) => {
        engine.removeRemotePeer(id);
      },
      onClearAllPeers: () => {
        engine.clearRemotePeers();
      },
      onStatusChange: setSyncStatus,
      onPayloadInspected: setLastPacket
    });
    sync.start(engine.getSelfState(), presenceMode, wsUrl);
    syncRef.current = sync;

    const syncInterval = window.setInterval(() => {
      sync.publishState(engine.getSelfState());
    }, 150);

    return () => {
      window.clearInterval(syncInterval);
      sync.dispose();
      engine.dispose();
      engineRef.current = null;
      syncRef.current = null;
    };
  }, [selfId, showToast]);

  const handleApplyPresenceMode = (nextMode: PresenceMode, nextWsUrl: string) => {
    const cleanUrl = nextWsUrl.trim() || getDefaultOnlineWsUrl();
    setPresenceMode(nextMode);
    setWsUrl(cleanUrl);
    try {
      localStorage.setItem(PRESENCE_MODE_KEY, nextMode);
      localStorage.setItem(WS_URL_KEY, cleanUrl);
    } catch {
      // ignore
    }
    syncRef.current?.setMode(nextMode, cleanUrl);
    showToast(
      nextMode === 'offline-local'
        ? '已切换为「纯离线本地客户端」：断开网络发包，书库/笔记/进度全留本地'
        : '已开启「在线共读表象」：仅同步座位与状态，书本/笔记/进度绝不上传'
    );
  };

  const handleProgressUpdate = useCallback((prog: ReadingProgress) => {
    setProgressMap((prev) => ({ ...prev, [prog.bookId]: prog }));
    void saveReadingProgress(prog);
  }, []);

  const openDeskReadingForBook = useCallback((book: BookRecord) => {
    const saved = progressMapRef.current[book.id];
    const safeChap = Math.min(
      Math.max(0, saved?.chapterIndex ?? 0),
      Math.max(0, book.chapters.length - 1)
    );
    const safeWp = Math.min(
      Math.max(0, saved?.wallpaperIndex ?? 0),
      Math.max(0, book.wallpapers.length - 1)
    );
    setActiveBook(book);
    setDeskChapterIdx(safeChap);
    setDeskSpreadIdx(0);
    setDeskWallpaperIdx(safeWp);
    setDeskGalleryMode(book.sourceType === 'image-book');
    setIsShelfOpen(false);
    setReadingMode('desk');
    engineRef.current?.setDeskReadingActive(true);
    const scheme = activeOrDefaultSchemeRef.current;
    if (scheme) {
      engineRef.current?.setDeskLook(scheme.deskLookYaw, scheme.deskLookPitch);
    }
  }, []);

  const activeDeskSpreads = React.useMemo(() => {
    if (!activeBook) return [];
    return buildChapterSpreads(activeBook, deskChapterIdx, deskFontScale, deskGalleryMode);
  }, [activeBook, deskChapterIdx, deskFontScale, deskGalleryMode]);

  turnDeskPageRef.current = (action: 'prev' | 'next') => {
    if (!activeBook) return;
    if (action === 'next') {
      if (deskSpreadIdx < activeDeskSpreads.length - 1) {
        setDeskSpreadIdx((i) => i + 1);
      } else if (deskChapterIdx < activeBook.chapters.length - 1) {
        setDeskChapterIdx((c) => c + 1);
        setDeskSpreadIdx(0);
      }
    } else {
      if (deskSpreadIdx > 0) {
        setDeskSpreadIdx((i) => i - 1);
      } else if (deskChapterIdx > 0) {
        const prevChap = deskChapterIdx - 1;
        const prevSpreads = buildChapterSpreads(
          activeBook,
          prevChap,
          deskFontScale,
          deskGalleryMode
        );
        setDeskChapterIdx(prevChap);
        setDeskSpreadIdx(Math.max(0, prevSpreads.length - 1));
      }
    }
  };

  // Keep 3D desktop open book synchronized with current spread / font / lighting
  useEffect(() => {
    if (readingMode !== 'desk' || !isSeated || !activeBook) {
      engineRef.current?.updateDeskBook({
        book: null,
        chapterIndex: 0,
        spreadIndex: 0,
        wallpaperIndex: 0,
        galleryMode: false,
        paperTone: 'parchment',
        contrastBoost: 1.14,
        fontScale: 'normal'
      });
      return;
    }
    engineRef.current?.updateDeskBook({
      book: activeBook,
      chapterIndex: deskChapterIdx,
      spreadIndex: deskSpreadIdx,
      wallpaperIndex: deskWallpaperIdx,
      galleryMode: deskGalleryMode,
      paperTone: deskPaperTone,
      contrastBoost: deskContrastBoost,
      fontScale: deskFontScale
    });
  }, [
    readingMode,
    isSeated,
    activeBook,
    deskChapterIdx,
    deskSpreadIdx,
    deskWallpaperIdx,
    deskGalleryMode,
    deskPaperTone,
    deskContrastBoost,
    deskFontScale
  ]);

  // Periodically track local reading time & chapter progress while in desk semi-immersive mode
  useEffect(() => {
    if (readingMode !== 'desk' || !isSeated || !activeBook) return;
    const prevSec = progressMapRef.current[activeBook.id]?.totalReadingSeconds ?? 0;
    handleProgressUpdate({
      bookId: activeBook.id,
      chapterIndex: deskChapterIdx,
      wallpaperIndex: deskWallpaperIdx,
      scrollRatio:
        activeDeskSpreads.length > 1
          ? Number((deskSpreadIdx / (activeDeskSpreads.length - 1)).toFixed(3))
          : 0,
      totalReadingSeconds: prevSec,
      lastReadAt: Date.now()
    });
    const timer = window.setInterval(() => {
      const latestSec = progressMapRef.current[activeBook.id]?.totalReadingSeconds ?? 0;
      handleProgressUpdate({
        bookId: activeBook.id,
        chapterIndex: deskChapterIdx,
        wallpaperIndex: deskWallpaperIdx,
        scrollRatio:
          activeDeskSpreads.length > 1
            ? Number((deskSpreadIdx / (activeDeskSpreads.length - 1)).toFixed(3))
            : 0,
        totalReadingSeconds: latestSec + 5,
        lastReadAt: Date.now()
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [
    readingMode,
    isSeated,
    activeBook,
    deskChapterIdx,
    deskSpreadIdx,
    deskWallpaperIdx,
    activeDeskSpreads.length,
    handleProgressUpdate
  ]);

  // Handle transitions when sitting down
  const prevSeatedRef = useRef(false);
  useEffect(() => {
    const justSat = isSeated && !prevSeatedRef.current;
    const justStood = !isSeated && prevSeatedRef.current;
    prevSeatedRef.current = isSeated;

    if (justSat) {
      warnedRef.current = false;
      setRemainingSeconds(sessionDurationRef.current);
      playSoftChime('sit', mutedRef.current);

      if (pendingBookRef.current) {
        const chosen = pendingBookRef.current;
        pendingBookRef.current = null;
        openDeskReadingForBook(chosen);
      } else if (books.length > 0 && !activeBook) {
        setActiveBook(books[0]);
      }
    } else if (justStood) {
      setReadingMode('none');
      setRemainingSeconds(0);
    }
  }, [isSeated, books, activeBook, openDeskReadingForBook]);

  // Countdown timer when seated
  useEffect(() => {
    if (!isSeated) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          playSoftChime('timeout', mutedRef.current);
          setReadingMode('none');
          engineRef.current?.standUp();
          showToast('本次限时阅读已结束，座位已自动释放！阅读进度与笔记已自动保存至本地');
          return 0;
        }
        if (prev === 16 && !warnedRef.current) {
          warnedRef.current = true;
          playSoftChime('warn', mutedRef.current);
          showToast('提示：当前阅览时长仅剩 15 秒');
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSeated, showToast]);

  // Sync lightweight reading title & timer to 3D scene (never sends book body/notes/progress)
  useEffect(() => {
    engineRef.current?.updateSelfReadingState({
      isReading: isSeated && Boolean(activeBook),
      bookTitle: isSeated && activeBook ? `《${activeBook.title}》` : null,
      bookColor: activeBook?.coverColor ?? null,
      remainingSeconds,
      sessionTotalSeconds: sessionDurationSec
    });
  }, [isSeated, activeBook, remainingSeconds, sessionDurationSec]);

  const handleSelectBookToRead = (book: BookRecord) => {
    if (isSeated) {
      openDeskReadingForBook(book);
      return;
    }

    const freeSeat = hud.seatStates.find((s) => !s.occupantId) ?? SEAT_LAYOUTS[0];
    if (!freeSeat) {
      showToast('当前阅览室已满座，请稍等其他读者离座');
      return;
    }
    pendingBookRef.current = book;
    setIsShelfOpen(false);
    engineRef.current?.walkToAndSit(freeSeat.id);
    showToast(`正在前往空座 ${freeSeat.id}，落座后将进入《${book.title}》桌面半沉浸视角`);
  };

  const handleImportBook = async (book: BookRecord) => {
    await saveBook(book);
    const updatedBooks = await listAllBooks();
    setBooks(updatedBooks);
    setStorageStats(await getStorageStats(updatedBooks));
    showToast(`已将《${book.title}》保存在本地端`);
  };

  const handleDeleteBook = async (bookId: string) => {
    await deleteBook(bookId);
    if (activeBook?.id === bookId) setActiveBook(null);
    const updatedBooks = await listAllBooks();
    setBooks(updatedBooks);
    setProgressMap(await listAllReadingProgress());
    setStorageStats(await getStorageStats(updatedBooks));
  };

  const handleStandUp = () => {
    setReadingMode('none');
    engineRef.current?.standUp();
    showToast('已起身离座，座位已释放（阅读进度与笔记已本地保存）');
  };

  const handleSaveScheme = (rawName: string) => {
    const name = rawName.trim() || `方案 ${deskSchemes.length + 1} (${Math.round(deskBookTiltDeg)}°)`;
    const created: DeskReadingScheme = {
      id: `scheme-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name,
      deskDistance: Number(hud.deskDistance.toFixed(3)),
      deskBookTiltDeg: Math.round(deskBookTiltDeg),
      deskBookScale: Number(deskBookScale.toFixed(2)),
      deskLookYaw: Number(hud.deskLookYaw.toFixed(3)),
      deskLookPitch: Number(hud.deskLookPitch.toFixed(3)),
      fontScale: deskFontScale,
      paperTone: deskPaperTone,
      contrastBoost: Number(deskContrastBoost.toFixed(2)),
      glasses: avatar.glasses,
      updatedAt: Date.now()
    };
    setDeskSchemes((prev) => [created, ...prev]);
    setActiveSchemeId(created.id);
    showToast(`已保存阅读方案「${created.name}」`);
  };

  const handleUpdateScheme = (schemeId: string) => {
    let updatedName = '';
    setDeskSchemes((prev) =>
      prev.map((s) => {
        if (s.id !== schemeId) return s;
        updatedName = s.name;
        return {
          ...s,
          deskDistance: Number(hud.deskDistance.toFixed(3)),
          deskBookTiltDeg: Math.round(deskBookTiltDeg),
          deskBookScale: Number(deskBookScale.toFixed(2)),
          deskLookYaw: Number(hud.deskLookYaw.toFixed(3)),
          deskLookPitch: Number(hud.deskLookPitch.toFixed(3)),
          fontScale: deskFontScale,
          paperTone: deskPaperTone,
          contrastBoost: Number(deskContrastBoost.toFixed(2)),
          glasses: avatar.glasses,
          updatedAt: Date.now()
        };
      })
    );
    setActiveSchemeId(schemeId);
    if (updatedName) showToast(`已覆盖更新方案「${updatedName}」`);
  };

  const handleToggleDefaultScheme = (schemeId: string) => {
    const target = deskSchemes.find((s) => s.id === schemeId);
    if (!target) return;
    if (defaultSchemeId === schemeId) {
      setDefaultSchemeId(null);
      showToast(`已取消「${target.name}」的默认启动设置`);
    } else {
      setDefaultSchemeId(schemeId);
      applyDeskReadingScheme(target, true);
      showToast(`已将「${target.name}」设为默认方案，下次进入将自动沿用`);
    }
  };

  const handleDeleteScheme = (schemeId: string) => {
    const target = deskSchemes.find((s) => s.id === schemeId);
    setDeskSchemes((prev) => prev.filter((s) => s.id !== schemeId));
    if (defaultSchemeId === schemeId) setDefaultSchemeId(null);
    if (activeSchemeId === schemeId) setActiveSchemeId(null);
    if (target) showToast(`已删除方案「${target.name}」`);
  };

  const handleResetDeskDefaults = () => {
    setDeskPaperTone('parchment');
    setDeskContrastBoost(DEFAULT_DESK_CONTRAST_BOOST);
    setDeskFontScale('normal');
    setDeskSpreadIdx(0);
    setDeskBookScale(DEFAULT_DESK_BOOK_SCALE);
    setDeskBookTiltDeg(DEFAULT_DESK_BOOK_TILT_DEG);
    setActiveSchemeId(null);
    engineRef.current?.setDeskDistance(DEFAULT_DESK_DISTANCE);
    engineRef.current?.setDeskBookScale(DEFAULT_DESK_BOOK_SCALE);
    engineRef.current?.setDeskBookTilt(DEFAULT_DESK_BOOK_TILT_DEG);
    engineRef.current?.resetDeskLook();
    showToast('已恢复默认视角、60° 倾角与排版参数');
  };

  const emptyCount = hud.seatStates.filter((s) => !s.occupantId).length;
  const totalSeats = hud.seatStates.length || SEAT_LAYOUTS.length;
  const currentSeatLabel =
    hud.seatStates.find((s) => s.id === currentSeatId)?.label ?? currentSeatId ?? '未入座';

  const cameraButtons: Array<{ mode: CameraMode; label: string; icon: React.ReactNode }> = [
    { mode: 'overview', label: '俯瞰找座', icon: <Compass size={14} /> },
    { mode: 'third-person', label: '第三人称', icon: <Users size={14} /> },
    { mode: 'first-person', label: '优化第一人称', icon: <Eye size={14} /> }
  ];

  const isDiskVault = storageStats.backend === 'local-disk';
  const peerCount = hud.peers.length + 1;
  const isOfflineMode = presenceMode === 'offline-local';
  const statusRingColor = isOfflineMode
    ? '#475569'
    : syncStatus === 'ws-online'
      ? '#16a34a'
      : '#d97706';
  const statusRingModeLabel = isOfflineMode
    ? '本地'
    : syncStatus === 'ws-online'
      ? '在线'
      : '本页';
  const countdownRatio = Math.max(
    0,
    Math.min(1, remainingSeconds / Math.max(1, sessionDurationSec))
  );
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const isUrgentCountdown = remainingSeconds <= 20;

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />
      <GlassesViewportOverlay glasses={avatar.glasses} cameraMode={hud.cameraMode} />

      {/* Top HUD Bar (CSS 3-column grid keeps camBar centered on maximized screens) */}
      <div className={`top-hud-bar ${isSplashOpen ? 'hud-chrome-hidden' : 'hud-chrome-visible'}`}>
        {/* Left: Full Status Card or Symmetric Compact Status Ring in Immersive Reading */}
        <div className="top-hud-left">
          {isMinimalReadingHud ? (
            <button
              onClick={() => setIsBoundaryOpen(true)}
              style={styles.cornerRingBtn}
              className="hud-glass"
              title={`${isOfflineMode ? '离线本地模式' : syncStatus === 'ws-online' ? '在线表象(0上传)' : '本地标签页同步'} · 同馆 ${peerCount} 人 · 空座 ${emptyCount}/${totalSeats}（点击查看数据边界）`}
            >
              <svg width="78" height="78" viewBox="0 0 78 78" style={styles.ringSvg} aria-hidden="true">
                <circle
                  cx="39"
                  cy="39"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(114, 92, 66, 0.14)"
                  strokeWidth="4"
                />
                <circle
                  cx="39"
                  cy="39"
                  r={ringRadius}
                  fill="none"
                  stroke={statusRingColor}
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </svg>
              <div style={styles.cornerRingInner}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: statusRingColor }}>
                  ● {statusRingModeLabel}
                </span>
                <span style={{ fontSize: 14, fontWeight: 800, color: '#241f1a', margin: '1px 0' }}>
                  {peerCount}人
                </span>
                <span style={{ fontSize: 9.5, color: '#615649' }}>
                  {isOfflineMode ? '离线' : '0上传'}
                </span>
              </div>
            </button>
          ) : (
            <div style={styles.topCard} className="hud-glass">
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <div style={styles.brandDot} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>静阅云馆 · 本地内核 × 在线表象</div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: '#615649',
                      display: 'flex',
                      gap: 9,
                      marginTop: 1,
                      flexWrap: 'wrap'
                    }}
                  >
                    <span>
                      空座 <strong style={{ color: '#1b6b4a' }}>{emptyCount}</strong> / {totalSeats}
                    </span>
                    <span>同馆 {peerCount} 人</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <HardDrive size={11} color="#2f5d4b" />
                      {isDiskVault ? '本地硬盘书库' : '浏览器本地库'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setIsBoundaryOpen(true)}
                style={{
                  ...styles.presenceBtn,
                  background: isOfflineMode ? 'rgba(71, 85, 105, 0.12)' : 'rgba(22, 163, 74, 0.12)',
                  color: isOfflineMode ? '#334155' : '#166534'
                }}
                title="切换离线/在线模式，查看本地数据与在线同步边界"
              >
                {isOfflineMode ? (
                  <>
                    <ServerOff size={13} /> 离线本地模式
                  </>
                ) : (
                  <>
                    <Radio size={13} color={syncStatus === 'ws-online' ? '#16a34a' : '#d97706'} />
                    {syncStatus === 'ws-online' ? '在线表象(0上传)' : '本地标签页同步'}
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Center Camera Optimization Switcher (hidden during collapsed immersive reading) */}
        <div className="top-hud-center">
          {!isMinimalReadingHud && (
            <div
              style={styles.camBar}
              className="hud-glass"
              onMouseEnter={() => {
                if (isDeskReading) setHudHovered(true);
              }}
              onMouseLeave={() => setHudHovered(false)}
            >
              {cameraButtons.map((btn) => {
                const active = hud.cameraMode === btn.mode;
                return (
                  <button
                    key={btn.mode}
                    onClick={() => {
                      if (readingMode === 'desk') setReadingMode('none');
                      engineRef.current?.setCameraMode(btn.mode);
                    }}
                    style={{
                      ...styles.camBtn,
                      background: active ? '#2f5d4b' : 'transparent',
                      color: active ? '#fff' : '#3a3229'
                    }}
                  >
                    {btn.icon} {btn.label}
                  </button>
                );
              })}

              {hud.cameraMode === 'first-person' && (
                <button
                  onClick={() => engineRef.current?.togglePointerLock()}
                  style={{
                    ...styles.camBtn,
                    background: hud.pointerLocked ? '#b45309' : 'rgba(47, 93, 75, 0.12)',
                    color: hud.pointerLocked ? '#fff' : '#244d3c'
                  }}
                >
                  {hud.pointerLocked ? 'ESC 退出锁鼠' : 'F 沉浸锁鼠'}
                </button>
              )}

              <button
                style={styles.iconBtn}
                title="视角优化说明"
                onClick={() => setIsCameraGuideOpen(true)}
              >
                <HelpCircle size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Right: Full Timer Card or Symmetric Countdown Progress Ring in Immersive Reading */}
        <div className="top-hud-right">
          {isMinimalReadingHud ? (
            <button
              onClick={() => setMuted((m) => !m)}
              style={styles.cornerRingBtn}
              className="hud-glass"
              title={`当前席位：${currentSeatLabel} · 剩余 ${formatClock(remainingSeconds)}（点击${muted ? '开启提示音' : '静音提示音'}）`}
            >
              <svg width="78" height="78" viewBox="0 0 78 78" style={styles.ringSvg} aria-hidden="true">
                <circle
                  cx="39"
                  cy="39"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(114, 92, 66, 0.16)"
                  strokeWidth="4"
                />
                <circle
                  cx="39"
                  cy="39"
                  r={ringRadius}
                  fill="none"
                  stroke={isUrgentCountdown ? '#c9382b' : '#2f5d4b'}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - countdownRatio)}
                  transform="rotate(-90 39 39)"
                />
              </svg>
              <div style={styles.cornerRingInner}>
                <span style={{ fontSize: 10, fontWeight: 700, color: '#615649' }}>
                  {currentSeatId ?? '自习'}
                </span>
                <span
                  style={{
                    fontSize: 13.5,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: isUrgentCountdown ? '#c9382b' : '#204a38',
                    margin: '1px 0'
                  }}
                >
                  {formatClock(remainingSeconds)}
                </span>
                <span style={{ fontSize: 9.5, color: '#615649' }}>
                  {muted ? '已静音' : '倒计时'}
                </span>
              </div>
            </button>
          ) : (
            <div style={styles.topCard} className="hud-glass">
              {isSeated ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Clock size={16} color={isUrgentCountdown ? '#c9382b' : '#2f5d4b'} />
                  <div>
                    <div style={{ fontSize: 11, color: '#615649' }}>当前席位：{currentSeatLabel}</div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 15,
                        color: isUrgentCountdown ? '#c9382b' : '#204a38'
                      }}
                    >
                      剩余 {formatClock(remainingSeconds)}
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock size={15} color="#2f5d4b" />
                  <span style={{ fontSize: 12, fontWeight: 600 }}>限时：</span>
                  <select
                    value={sessionDurationSec}
                    onChange={(e) => setSessionDurationSec(Number(e.target.value))}
                    style={styles.select}
                  >
                    {READING_DURATION_PRESETS.map((p) => (
                      <option key={p.seconds} value={p.seconds}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                style={styles.iconBtn}
                onClick={() => setMuted((m) => !m)}
                title={muted ? '开启提示音' : '静音提示音'}
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Contextual Hint / Toast */}
      <div style={styles.hintStack}>
        {hintVisible && !isMinimalReadingHud && (
          <div style={styles.hintPill} className="hud-dark-glass">
            {hud.fpsHint}
          </div>
        )}

        {!isSplashOpen && avatarLoadState.pending > 0 && (
          <div style={styles.loadingPill} className="hud-glass">
            正在快速载入 3D 读者模型（队列剩余 {avatarLoadState.pending} 位）...
          </div>
        )}

        {hud.nearbySeatId && !isSeated && (
          <button
            style={styles.quickActionPill}
            onClick={() => engineRef.current?.walkToAndSit(hud.nearbySeatId!)}
          >
            <Armchair size={15} /> 按 E 或点击坐下：{hud.nearbySeatId}
          </button>
        )}

        {(hud.nearTerminal || hud.hoveredTerminal) && !isCatalogOpen && (
          <button
            style={styles.quickActionPill}
            onClick={() => setIsCatalogOpen(true)}
          >
            <Search size={15} /> 点击打开接待台 · 馆藏数字检索终端
          </button>
        )}

        {hud.hoveredShelfBook && !isSplashOpen && readingMode !== 'desk' && (
          <div style={styles.loadingPill} className="hud-glass">
            <span>
              📖 <b>{hud.hoveredShelfBook.titleZh || hud.hoveredShelfBook.titleOriginal}</b>
              {hud.hoveredShelfBook.authorZh ? ` · ${hud.hoveredShelfBook.authorZh}` : ''}
              {' · '}
              <code>{hud.hoveredShelfBook.callNumber}</code>（{hud.hoveredShelfBook.bayId} 第{' '}
              {hud.hoveredShelfBook.tier} 层第 {hud.hoveredShelfBook.compartment} 栏）
              {hud.hoveredShelfBook.status === 'borrowed'
                ? hud.hoveredShelfBook.mine
                  ? ' · 我已借阅'
                  : ` · 已借出（${hud.hoveredShelfBook.borrowedBy || ''}）`
                : ' · 点击查看 / 取阅'}
            </span>
          </div>
        )}

        {hud.nearBookshelf && !isSplashOpen && (
          <div style={styles.loadingPill} className="hud-glass">
            <span>
              🔍 书架近览区：向上滚动滚轮可放大特写看书（当前 <b>{hud.shelfZoom.toFixed(1)}×</b> / 最高 2.8×）
            </span>
            {hud.shelfZoom > 1.05 && (
              <button
                type="button"
                style={{
                  marginLeft: 10,
                  padding: '2px 8px',
                  borderRadius: 6,
                  border: '1px solid rgba(47, 93, 75, 0.35)',
                  background: '#ffffff',
                  color: '#204a38',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
                onClick={() => engineRef.current?.resetShelfZoom()}
              >
                恢复 1.0×
              </button>
            )}
          </div>
        )}

        {toast && <div style={styles.toastPill}>{toast}</div>}
      </div>

      {/* Selected Peer Mini Card */}
      {hud.selectedPeer && (
        <div style={styles.peerPopup} className="hud-glass">
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            {hud.selectedPeer.name}（{hud.selectedPeer.avatar.gender === 'female' ? '女生模型' : '男生模型'}）
          </div>
          <div style={{ fontSize: 12.5, color: '#564c40', marginTop: 4 }}>
            {hud.selectedPeer.isSitting
              ? `正在 ${hud.selectedPeer.seatId} 阅读 ${hud.selectedPeer.bookTitle || '书籍'}`
              : '正在阅览室内漫步'}
          </div>
          {hud.selectedPeer.isSitting && (
            <div style={{ fontSize: 12, color: '#2f5d4b', fontWeight: 600, marginTop: 4 }}>
              本轮剩余：{formatClock(hud.selectedPeer.remainingSeconds)}
            </div>
          )}
          <button style={styles.peerClose} onClick={() => engineRef.current?.clearSelectedPeer()}>
            关闭
          </button>
        </div>
      )}

      {/* Bottom Dock vs Semi-Immersive Desk Reading HUD */}
      {readingMode === 'desk' && isSeated && activeBook ? (
        <DeskReadingHud
          book={activeBook}
          chapterIndex={deskChapterIdx}
          spreadIndex={deskSpreadIdx}
          totalSpreads={activeDeskSpreads.length}
          wallpaperIndex={deskWallpaperIdx}
          galleryMode={deskGalleryMode}
          paperTone={deskPaperTone}
          contrastBoost={deskContrastBoost}
          fontScale={deskFontScale}
          deskDistance={hud.deskDistance}
          deskBookScale={deskBookScale}
          deskBookTiltDeg={deskBookTiltDeg}
          deskLookYaw={hud.deskLookYaw}
          deskLookPitch={hud.deskLookPitch}
          glasses={avatar.glasses}
          schemes={deskSchemes}
          activeSchemeId={activeSchemeId}
          defaultSchemeId={defaultSchemeId}
          collapsed={isMinimalReadingHud}
          onPrevPage={() => turnDeskPageRef.current('prev')}
          onNextPage={() => turnDeskPageRef.current('next')}
          onToggleGallery={() => {
            setDeskGalleryMode((g) => !g);
            setDeskSpreadIdx(0);
          }}
          onSelectWallpaper={(idx) => {
            setDeskWallpaperIdx(idx);
            setDeskSpreadIdx(Math.floor(idx / 2));
          }}
          onSelectPaperTone={(tone) => {
            setDeskPaperTone(tone);
            setActiveSchemeId(null);
          }}
          onContrastChange={(val) => {
            setDeskContrastBoost(val);
            setActiveSchemeId(null);
          }}
          onSelectFontScale={(scale) => {
            setDeskSpreadIdx(0);
            setDeskFontScale(scale);
            setActiveSchemeId(null);
          }}
          onDistanceChange={(dist) => {
            engineRef.current?.setDeskDistance(dist);
            setActiveSchemeId(null);
          }}
          onBookScaleChange={(s) => {
            setDeskBookScale(s);
            engineRef.current?.setDeskBookScale(s);
            setActiveSchemeId(null);
          }}
          onBookTiltChange={(deg) => {
            setDeskBookTiltDeg(deg);
            engineRef.current?.setDeskBookTilt(deg);
            setActiveSchemeId(null);
          }}
          onGlassesChange={(glasses) => {
            setAvatar((prev) => ({
              ...prev,
              glasses
            }));
            setActiveSchemeId(null);
          }}
          onSaveScheme={handleSaveScheme}
          onUpdateScheme={handleUpdateScheme}
          onApplyScheme={(scheme) => applyDeskReadingScheme(scheme)}
          onToggleDefaultScheme={handleToggleDefaultScheme}
          onDeleteScheme={handleDeleteScheme}
          onResetDefaults={handleResetDeskDefaults}
          onEnterImmersive={() => {
            setHudSubMenuOpen(false);
            setHudHovered(false);
            setIsImmersiveCollapsed(true);
          }}
          onHudHoverChange={setHudHovered}
          onSubMenuOpenChange={setHudSubMenuOpen}
          onRecenterLook={() => engineRef.current?.resetDeskLook()}
          onEnterFullReader={() => {
            engineRef.current?.setDeskReadingActive(false);
            setReadingMode('full');
          }}
          onSwitchBook={() => {
            engineRef.current?.setDeskReadingActive(false);
            setReadingMode('none');
            setIsShelfOpen(true);
          }}
          onExitDeskView={() => {
            engineRef.current?.setDeskReadingActive(false);
            setReadingMode('none');
          }}
          onStandUp={handleStandUp}
        />
      ) : (
        <div
          style={{
            ...styles.bottomDock,
            opacity: isSplashOpen ? 0 : 1,
            transform: isSplashOpen
              ? 'translateX(-50%) translateY(14px)'
              : 'translateX(-50%) translateY(0)',
            pointerEvents: isSplashOpen ? 'none' : 'auto'
          }}
          className="hud-glass hud-dock-transition"
        >
          <button style={styles.dockBtn} onClick={() => setIsAvatarOpen(true)}>
            <User size={16} /> 换装定制
          </button>

          <button style={styles.dockBtn} onClick={() => setIsShelfOpen(true)}>
            <BookOpen size={16} /> 本地书架与进度（{books.length}）
          </button>

          <button style={styles.dockBtn} onClick={() => setIsCatalogOpen(true)}>
            <Search size={16} color="#2f5d4b" /> 查书终端
          </button>

          <button style={styles.dockBtn} onClick={() => setIsSeatDrawerOpen((o) => !o)}>
            <Armchair size={16} /> 座位与书友（空 {emptyCount}）
          </button>

          <button style={styles.dockBtn} onClick={() => setIsBoundaryOpen(true)}>
            <ShieldCheck size={16} color="#2f5d4b" /> 本地/在线切换
          </button>

          {isSeated ? (
            <>
              <button
                style={styles.dockPrimaryBtn}
                onClick={() => {
                  if (activeBook) {
                    openDeskReadingForBook(activeBook);
                  } else {
                    setIsShelfOpen(true);
                  }
                }}
              >
                <Sparkles size={16} />{' '}
                {activeBook ? `开始读书《${activeBook.title.slice(0, 7)}》` : '选书阅读'}
              </button>
              <button style={styles.dockDangerBtn} onClick={handleStandUp}>
                <LogOut size={15} /> 离座
              </button>
            </>
          ) : (
            <button
              style={styles.dockPrimaryBtn}
              onClick={() => {
                const firstEmpty = hud.seatStates.find((s) => !s.occupantId);
                if (firstEmpty) {
                  engineRef.current?.walkToAndSit(firstEmpty.id);
                } else {
                  showToast('暂无空座');
                }
              }}
            >
              <Armchair size={16} /> 一键入座最近空位
            </button>
          )}
        </div>
      )}

      {/* Modals */}
      <SeatDirectoryDrawer
        isOpen={isSeatDrawerOpen}
        seats={hud.seatStates}
        selfId={selfId}
        botsEnabled={botsEnabled}
        onToggleBots={(enabled) => {
          setBotsEnabled(enabled);
          engineRef.current?.setBotsEnabled(enabled);
        }}
        onPickSeat={(seatId) => {
          setIsSeatDrawerOpen(false);
          engineRef.current?.walkToAndSit(seatId);
        }}
        onClose={() => setIsSeatDrawerOpen(false)}
      />

      <AvatarCustomizerModal
        isOpen={isAvatarOpen}
        name={userName}
        avatar={avatar}
        onNameChange={setUserName}
        onAvatarChange={setAvatar}
        onClose={() => setIsAvatarOpen(false)}
      />

      <BookShelfModal
        isOpen={isShelfOpen}
        books={books}
        progressMap={progressMap}
        storageStats={storageStats}
        isSeated={isSeated}
        onSelectBookToRead={handleSelectBookToRead}
        onImportBook={handleImportBook}
        onDeleteBook={handleDeleteBook}
        onClose={() => setIsShelfOpen(false)}
      />

      <BookReaderModal
        book={activeBook}
        isOpen={readingMode === 'full' && isSeated}
        seatLabel={currentSeatLabel}
        remainingSeconds={remainingSeconds}
        sessionTotalSeconds={sessionDurationSec}
        initialProgress={activeBook ? progressMap[activeBook.id] ?? null : null}
        storageBackend={storageStats.backend}
        onProgressUpdate={handleProgressUpdate}
        onBackToDesk={() => {
          if (activeBook) {
            openDeskReadingForBook(activeBook);
          } else {
            setReadingMode('none');
          }
        }}
        onMinimize={() => setReadingMode('none')}
        onSwitchBook={() => {
          engineRef.current?.setDeskReadingActive(false);
          setReadingMode('none');
          setIsShelfOpen(true);
        }}
        onStandUp={handleStandUp}
      />

      <CameraGuideModal
        isOpen={isCameraGuideOpen}
        currentMode={hud.cameraMode}
        onSelectMode={(mode) => {
          if (readingMode === 'desk') setReadingMode('none');
          engineRef.current?.setCameraMode(mode);
          setIsCameraGuideOpen(false);
        }}
        onClose={() => setIsCameraGuideOpen(false)}
      />

      <DataBoundaryModal
        isOpen={isBoundaryOpen}
        presenceMode={presenceMode}
        syncStatus={syncStatus}
        wsUrl={wsUrl}
        storageStats={storageStats}
        lastPacket={lastPacket}
        onApplyMode={handleApplyPresenceMode}
        onClose={() => setIsBoundaryOpen(false)}
      />

      <LibraryCatalogModal
        isOpen={isCatalogOpen}
        highlightedBayId={hud.highlightedBayId}
        localBooks={books}
        onlineAvailable={onlineAvailable}
        onlineBooks={onlineBooks}
        onLocateShelf={(entry) => {
          setIsCatalogOpen(false);
          engineRef.current?.walkToBay(entry.bayId, entry.faceIdx);
          showToast(
            `正在导引至 ${entry.bayId}（${entry.countryZh}）· 索书号 ${entry.callNumber} · 第 ${entry.tier} 层第 ${entry.compartment} 栏`
          );
        }}
        onReadLocalBook={(book) => handleSelectBookToRead(book)}
        onBorrowOnlineBook={async (ob) => {
          const res = await borrowOnlineBook(ob.id, getOnlineReaderId(), userName || '访客读者');
          if (res.conflict) {
            showToast(`《${ob.title}》刚刚已被其他读者借走`);
          } else if (!res.ok) {
            showToast(`借阅失败：${res.error || '未知错误'}`);
          } else {
            showToast(`已借阅《${ob.title}》（借期 1 小时），正在准备阅读`);
            await refreshOnlineLibrary();
          }
        }}
        onReturnOnlineBook={async (ob) => {
          const ok = await returnOnlineBook(ob.id, getOnlineReaderId());
          if (ok) {
            showToast(`已归还《${ob.title}》`);
            await refreshOnlineLibrary();
          }
        }}
        onReadOnlineBook={async (ob) => {
          try {
            const record = await fetchOnlineBookAsRecord(ob, getOnlineReaderId());
            setIsCatalogOpen(false);
            handleSelectBookToRead(record);
          } catch (err) {
            showToast(`读取正文失败：${err instanceof Error ? err.message : String(err)}`);
          }
        }}
        onClose={() => setIsCatalogOpen(false)}
      />

      <ShelfBookModal
        book={selectedShelfBook}
        localMatch={
          selectedShelfBook
            ? books.find((b) => {
                const bt = b.title.trim().toLowerCase();
                const t1 = selectedShelfBook.titleZh.trim().toLowerCase();
                const t2 = selectedShelfBook.titleOriginal.trim().toLowerCase();
                return bt === t1 || bt === t2 || bt.includes(t1) || (t2.length > 3 && bt.includes(t2));
              }) ?? null
            : null
        }
        onlineBook={
          selectedShelfBook?.onlineBookId
            ? onlineBooks.find((ob) => ob.id === selectedShelfBook.onlineBookId) ??
              onlineShelfList.find((ob) => ob.id === selectedShelfBook.onlineBookId) ??
              null
            : null
        }
        onlineAvailable={onlineAvailable}
        onLocateBay={(bayId, faceIdx) => {
          engineRef.current?.walkToBay(bayId, faceIdx);
        }}
        onReadLocal={(book) => handleSelectBookToRead(book)}
        onOpenLocalShelf={() => setIsShelfOpen(true)}
        onOpenCatalog={() => setIsCatalogOpen(true)}
        onBorrowOnline={async (ob) => {
          const res = await borrowOnlineBook(ob.id, getOnlineReaderId(), userName || '访客读者');
          if (res.conflict) {
            showToast(`《${ob.title}》刚刚已被其他读者借走`);
          } else if (!res.ok) {
            showToast(`借阅失败：${res.error || '未知错误'}`);
          } else {
            showToast(`已借阅《${ob.title}》（借期 1 小时）`);
            await refreshOnlineLibrary();
          }
        }}
        onReturnOnline={async (ob) => {
          const ok = await returnOnlineBook(ob.id, getOnlineReaderId());
          if (ok) {
            showToast(`已归还《${ob.title}》`);
            await refreshOnlineLibrary();
          }
        }}
        onReadOnline={async (ob) => {
          try {
            const record = await fetchOnlineBookAsRecord(ob, getOnlineReaderId());
            handleSelectBookToRead(record);
          } catch (err) {
            showToast(`读取正文失败：${err instanceof Error ? err.message : String(err)}`);
          }
        }}
        onClose={() => setSelectedShelfBook(null)}
      />

      {isSplashOpen && (
        <LibrarySplashOverlay
          pendingCount={avatarLoadState.pending}
          totalCount={avatarLoadState.total}
          onVisualReady={() => engineRef.current?.notifySplashReady()}
          onExitStart={() => engineRef.current?.beginSplashReveal()}
          onComplete={() => setIsSplashOpen(false)}
        />
      )}
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  cornerRingBtn: {
    pointerEvents: 'auto',
    position: 'relative',
    width: 78,
    height: 78,
    borderRadius: '50%',
    padding: 0,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  ringSvg: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none'
  },
  cornerRingInner: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    lineHeight: 1.12,
    textAlign: 'center'
  },
  topCard: {
    pointerEvents: 'auto',
    borderRadius: 14,
    padding: '8px 13px',
    display: 'flex',
    alignItems: 'center',
    gap: 10
  },
  brandDot: {
    width: 11,
    height: 11,
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #2f5d4b, #69a988)',
    boxShadow: '0 0 0 4px rgba(47, 93, 75, 0.16)'
  },
  presenceBtn: {
    border: '1px solid rgba(47, 93, 75, 0.22)',
    borderRadius: 999,
    padding: '5px 10px',
    fontSize: 11.5,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 5
  },
  camBar: {
    pointerEvents: 'auto',
    borderRadius: 14,
    padding: 5,
    display: 'flex',
    alignItems: 'center',
    gap: 4
  },
  camBtn: {
    border: 'none',
    borderRadius: 10,
    padding: '7px 12px',
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 5
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    border: '1px solid rgba(114, 92, 66, 0.18)',
    background: 'rgba(255,255,255,0.6)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#3a3229'
  },
  select: {
    borderRadius: 8,
    border: '1px solid rgba(114, 92, 66, 0.28)',
    background: '#fff',
    padding: '4px 8px',
    fontSize: 12,
    fontWeight: 600
  },
  hintStack: {
    position: 'fixed',
    top: 76,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 25,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    pointerEvents: 'none'
  },
  hintPill: {
    padding: '6px 14px',
    borderRadius: 999,
    fontSize: 12,
    whiteSpace: 'nowrap',
    maxWidth: '90vw',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  loadingPill: {
    padding: '5px 13px',
    borderRadius: 999,
    fontSize: 11.5,
    fontWeight: 600,
    color: '#204a38',
    border: '1px solid rgba(47, 93, 75, 0.25)'
  },
  quickActionPill: {
    pointerEvents: 'auto',
    padding: '8px 16px',
    borderRadius: 999,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    boxShadow: '0 8px 24px rgba(27, 74, 55, 0.35)'
  },
  toastPill: {
    padding: '8px 16px',
    borderRadius: 12,
    background: '#22362d',
    color: '#f8f5ee',
    fontSize: 13,
    fontWeight: 600,
    boxShadow: '0 10px 28px rgba(0,0,0,0.28)'
  },
  peerPopup: {
    position: 'fixed',
    left: 18,
    bottom: 86,
    zIndex: 28,
    padding: '12px 15px',
    borderRadius: 14,
    maxWidth: 280
  },
  peerClose: {
    marginTop: 8,
    padding: '4px 10px',
    borderRadius: 7,
    border: '1px solid rgba(0,0,0,0.14)',
    background: '#fff',
    fontSize: 11.5,
    cursor: 'pointer'
  },
  bottomDock: {
    position: 'fixed',
    bottom: 16,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 30,
    borderRadius: 16,
    padding: 7,
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
    maxWidth: 'calc(100vw - 28px)'
  },
  dockBtn: {
    border: '1px solid rgba(114, 92, 66, 0.2)',
    background: 'rgba(255, 255, 255, 0.78)',
    color: '#2a231c',
    borderRadius: 11,
    padding: '9px 13px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6
  },
  dockPrimaryBtn: {
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    borderRadius: 11,
    padding: '9px 15px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6
  },
  dockDangerBtn: {
    border: 'none',
    background: '#b3463c',
    color: '#fff',
    borderRadius: 11,
    padding: '9px 13px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 5
  }
};
