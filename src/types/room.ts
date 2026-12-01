export type Gender = 'male' | 'female';

export type HairStyleId =
  | 'male_hoodie'
  | 'male_uniform'
  | 'female_casual'
  | 'female_longhair'
  | 'female_sporty'
  | 'female_uniform'
  | 'female_twintail';

export type SkinToneId = 'fair' | 'natural' | 'warm' | 'tan';
export type EyeColorId = 'brown' | 'amber' | 'blue' | 'green' | 'purple' | 'grey';
export type FaceStyleId = 'calm' | 'smile' | 'bright' | 'cool' | 'cozy';

export type GlassesStyle = 'none' | 'round' | 'square' | 'half';

export type OutfitStyleId =
  | 'male_hoodie'
  | 'male_uniform'
  | 'female_casual'
  | 'female_sporty'
  | 'female_uniform'
  | 'female_twintail';

export interface AvatarConfig {
  gender: Gender;
  hairStyle: HairStyleId;
  hairColor: string;
  skinTone: SkinToneId;
  eyeColor: EyeColorId;
  faceStyle: FaceStyleId;
  glasses: GlassesStyle;
  outfitStyle: OutfitStyleId;
  outfitColor: string;
  accentColor: string;
}

export type CameraMode = 'overview' | 'third-person' | 'first-person' | 'desk-reading';
export type DeskFontScale = 'compact' | 'normal' | 'large';
export type DeskPaperTone = 'ivory' | 'parchment' | 'dark';
export type PresenceMode = 'offline-local' | 'online-presence';
export type StorageBackendKind = 'local-disk' | 'browser-indexeddb';

export interface SeatLayout {
  id: string;
  label: string;
  zone: string;
  x: number;
  z: number;
  chairYaw: number;
  deskX: number;
  deskZ: number;
  lampX: number;
  lampZ: number;
  approachX: number;
  approachZ: number;
}

export interface SeatRuntimeState extends SeatLayout {
  occupantId: string | null;
  occupantName: string | null;
  occupantIsBot: boolean;
  bookTitle: string | null;
  remainingSeconds: number;
  sessionTotalSeconds: number;
}

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface ReaderPeer {
  id: string;
  name: string;
  isBot: boolean;
  avatar: AvatarConfig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  seatId: string | null;
  isSitting: boolean;
  isReading: boolean;
  bookTitle: string | null;
  bookColor: string | null;
  remainingSeconds: number;
  sessionTotalSeconds: number;
}

export interface BookChapter {
  title: string;
  content: string;
}

export interface BookWallpaper {
  id: string;
  name: string;
  role: 'cover' | 'backdrop' | 'page';
  mimeType: string;
  sizeBytes: number;
  blob?: Blob;
  url?: string;
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  coverColor: string;
  sourceType: 'sample' | 'text' | 'image-book';
  chapters: BookChapter[];
  wallpapers: BookWallpaper[];
  totalBytes: number;
  createdAt: number;
}

export interface ReadingProgress {
  bookId: string;
  chapterIndex: number;
  wallpaperIndex: number;
  scrollRatio: number;
  totalReadingSeconds: number;
  lastReadAt: number;
}

export interface ReadingNote {
  id: string;
  bookId: string;
  chapterIndex: number;
  chapterTitle: string;
  quote: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface StorageStats {
  backend: StorageBackendKind;
  vaultPath?: string;
  bookCount: number;
  wallpaperCount: number;
  booksBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
}

export interface DeskReadingScheme {
  id: string;
  name: string;
  deskDistance: number;
  deskBookTiltDeg: number;
  deskBookScale: number;
  deskLookYaw: number;
  deskLookPitch: number;
  fontScale: DeskFontScale;
  paperTone: DeskPaperTone;
  contrastBoost: number;
  glasses: GlassesStyle;
  updatedAt: number;
}

export interface LocalProfile {
  name: string;
  avatar: AvatarConfig;
  deskSchemes?: DeskReadingScheme[];
  defaultSchemeId?: string | null;
}

export interface ShelfBookHitInfo {
  id: string;
  titleOriginal: string;
  titleZh: string;
  authorOriginal: string;
  authorZh: string;
  callNumber: string;
  countryZh: string;
  bayId: string;
  faceIdx: number;
  tier: number;
  compartment: number;
  sourceBytes: number;
  publicDomainNote: string;
  status?: 'available' | 'borrowed';
  borrowedBy?: string | null;
  mine?: boolean;
  secondsLeft?: number | null;
  onlineBookId?: number;
}

export interface HudSnapshot {
  cameraMode: CameraMode;
  pointerLocked: boolean;
  nearbySeatId: string | null;
  hoveredSeatId: string | null;
  hoveredTerminal: boolean;
  hoveredShelfBook: ShelfBookHitInfo | null;
  nearTerminal: boolean;
  nearBookshelf: boolean;
  shelfZoom: number;
  highlightedBayId: string | null;
  selectedPeer: ReaderPeer | null;
  isWalkingToSeat: boolean;
  autoSeatTargetId: string | null;
  deskDistance: number;
  deskLookYaw: number;
  deskLookPitch: number;
  seatStates: SeatRuntimeState[];
  peers: ReaderPeer[];
  fpsHint: string;
}
