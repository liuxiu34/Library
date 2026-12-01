import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BookRecord, DeskFontScale, DeskPaperTone } from '../types/room';
import {
  createBookClothBumpTexture,
  createBookPageBlockTexture,
  createWoodBumpTexture,
  createWoodTableTexture
} from './textures';

export type { DeskFontScale, DeskPaperTone };

export const MIN_DESK_BOOK_TILT_DEG = 15;
export const MAX_DESK_BOOK_TILT_DEG = 75;
export const DEFAULT_DESK_BOOK_TILT_DEG = 60;
export const DEFAULT_DESK_DISTANCE = 0.72;
export const DEFAULT_DESK_BOOK_SCALE = 1.06;
export const DEFAULT_DESK_CONTRAST_BOOST = 1.18;

export interface DeskBookContentState {
  book: BookRecord | null;
  chapterIndex: number;
  spreadIndex: number;
  wallpaperIndex: number;
  galleryMode: boolean;
  paperTone: DeskPaperTone;
  contrastBoost: number; // 0.85 .. 1.35
  fontScale: DeskFontScale;
}

export interface DeskPageSlice {
  kind: 'text' | 'wallpaper';
  chapterTitle: string;
  lines: string[];
  pageNumber: number;
  totalPagesInChapter: number;
  hasFrontispieceBanner?: boolean;
  wallpaperIdx?: number;
}

interface PageFlipAnim {
  direction: 'next' | 'prev';
  progress: number; // 0 -> 1
  duration: number;
}

export interface DeskBookRig {
  root: THREE.Group;
  bookTiltPivot: THREE.Group;
  standProp: THREE.Mesh;
  tiltDeg: number;
  coverMat: THREE.MeshStandardMaterial;
  leftPageMesh: THREE.Mesh;
  rightPageMesh: THREE.Mesh;
  leftCanvas: HTMLCanvasElement;
  rightCanvas: HTMLCanvasElement;
  leftTexture: THREE.CanvasTexture;
  rightTexture: THREE.CanvasTexture;
  turningGroup: THREE.Group;
  flipFrontMesh: THREE.Mesh;
  flipBackMesh: THREE.Mesh;
  flipFrontBasePos: Float32Array;
  flipBackBasePos: Float32Array;
  flipFrontCanvas: HTMLCanvasElement;
  flipBackCanvas: HTMLCanvasElement;
  flipFrontTexture: THREE.CanvasTexture;
  flipBackTexture: THREE.CanvasTexture;
  flipAnim: PageFlipAnim | null;
  hitMeshes: THREE.Object3D[];
  lastRenderKey: string;
  lastBookId: string | null;
  lastGlobalIndex: number;
}

const PAGE_W = 0.168;
const PAGE_H = 0.232;
const LOGICAL_CANVAS_W = 1024;
const LOGICAL_CANVAS_H = 1360;
const CANVAS_SUPERSAMPLE = 1.5;
const BODY_FONT_FAMILY = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Hiragino Sans GB", system-ui, sans-serif';
const NO_LINE_START = new Set([...'，。！？；：、,.!?;:）」』】》）"\'…—']);
const STAND_HINGE_Y = 0.017;
const STAND_HINGE_Z = 0.098;
const BOOK_BOTTOM_OFFSET_Y = -0.005;
const BOOK_BOTTOM_OFFSET_Z = 0.124;
const PAGE_SURFACE_OFFSET_Y = 0.013;

function computeTiltPivotPose(tiltDeg: number) {
  const clampedDeg = THREE.MathUtils.clamp(tiltDeg, MIN_DESK_BOOK_TILT_DEG, MAX_DESK_BOOK_TILT_DEG);
  const tiltRad = THREE.MathUtils.degToRad(clampedDeg);
  const pivotY =
    STAND_HINGE_Y - (BOOK_BOTTOM_OFFSET_Y * Math.cos(tiltRad) - BOOK_BOTTOM_OFFSET_Z * Math.sin(tiltRad));
  const pivotZ =
    STAND_HINGE_Z - (BOOK_BOTTOM_OFFSET_Y * Math.sin(tiltRad) + BOOK_BOTTOM_OFFSET_Z * Math.cos(tiltRad));
  const centerY = pivotY + PAGE_SURFACE_OFFSET_Y * Math.cos(tiltRad);
  const centerZ = pivotZ + PAGE_SURFACE_OFFSET_Y * Math.sin(tiltRad);
  return { clampedDeg, tiltRad, pivotY, pivotZ, centerY, centerZ };
}

export function getDeskBookCenterLocal(tiltDeg: number): { y: number; z: number } {
  const { centerY, centerZ } = computeTiltPivotPose(tiltDeg);
  return { y: centerY, z: centerZ };
}

export function setDeskBookTilt(rig: DeskBookRig, tiltDeg: number): number {
  const { clampedDeg, tiltRad, pivotY, pivotZ } = computeTiltPivotPose(tiltDeg);
  rig.tiltDeg = clampedDeg;
  rig.bookTiltPivot.rotation.x = tiltRad;
  rig.bookTiltPivot.position.set(0, pivotY, pivotZ);

  const anchorY = 0.01;
  const anchorZ = -0.088;
  const contactY = pivotY - 0.006 * Math.cos(tiltRad);
  const contactZ = pivotZ - 0.006 * Math.sin(tiltRad);
  const dy = contactY - anchorY;
  const dz = contactZ - anchorZ;
  const len = Math.max(0.02, Math.hypot(dy, dz));

  rig.standProp.position.set(0, (anchorY + contactY) * 0.5, (anchorZ + contactZ) * 0.5);
  rig.standProp.scale.set(1, 1, len);
  rig.standProp.rotation.x = -Math.atan2(dy, dz);

  return clampedDeg;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadBookImage(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  if (!imageCache.has(url)) {
    const p = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return imageCache.get(url)!;
}

const FONT_CONFIG: Record<
  DeskFontScale,
  { bodySize: number; lineHeight: number; titleSize: number; maxWidth: number; bodyTop: number; bodyBottom: number }
> = {
  compact: { bodySize: 29, lineHeight: 46, titleSize: 38, maxWidth: 820, bodyTop: 188, bodyBottom: 1228 },
  normal: { bodySize: 34, lineHeight: 55, titleSize: 42, maxWidth: 820, bodyTop: 188, bodyBottom: 1228 },
  large: { bodySize: 40, lineHeight: 63, titleSize: 46, maxWidth: 820, bodyTop: 192, bodyBottom: 1222 }
};

function wrapParagraph(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const result: string[] = [];
  const rawParagraphs = text.replace(/\r/g, '').split('\n');

  for (const para of rawParagraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      result.push('');
      continue;
    }
    let line = '';
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      const next = line + ch;
      if (ctx.measureText(next).width > maxWidth && line.length > 0) {
        if (NO_LINE_START.has(ch)) {
          result.push(next);
          line = '';
          continue;
        }
        result.push(line);
        line = ch === ' ' ? '' : ch;
      } else {
        line = next;
      }
    }
    if (line.length > 0) result.push(line);
  }

  return result;
}

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (!measureCanvas && typeof document !== 'undefined') {
    measureCanvas = document.createElement('canvas');
    measureCanvas.width = LOGICAL_CANVAS_W;
    measureCanvas.height = LOGICAL_CANVAS_H;
  }
  return measureCanvas && typeof measureCanvas.getContext === 'function'
    ? measureCanvas.getContext('2d')
    : null;
}

/** Build ordered 2-page spreads for current chapter / wallpaper mode. */
export function buildChapterSpreads(
  book: BookRecord,
  chapterIndex: number,
  fontScale: DeskFontScale,
  galleryMode: boolean
): Array<[DeskPageSlice | null, DeskPageSlice | null]> {
  const chapter = book.chapters[chapterIndex] ?? book.chapters[0];
  const chapterTitle = chapter?.title ?? `第 ${chapterIndex + 1} 节`;

  if (galleryMode && book.wallpapers.length > 0) {
    const spreads: Array<[DeskPageSlice | null, DeskPageSlice | null]> = [];
    for (let i = 0; i < book.wallpapers.length; i += 2) {
      const left: DeskPageSlice = {
        kind: 'wallpaper',
        chapterTitle,
        lines: [],
        pageNumber: i + 1,
        totalPagesInChapter: book.wallpapers.length,
        wallpaperIdx: i
      };
      const right: DeskPageSlice | null =
        i + 1 < book.wallpapers.length
          ? {
              kind: 'wallpaper',
              chapterTitle,
              lines: [],
              pageNumber: i + 2,
              totalPagesInChapter: book.wallpapers.length,
              wallpaperIdx: i + 1
            }
          : null;
      spreads.push([left, right]);
    }
    return spreads;
  }

  const cfg = FONT_CONFIG[fontScale];
  const ctx = getMeasureCtx();
  let allLines: string[] = [];
  if (ctx) {
    ctx.font = `600 ${cfg.bodySize}px ${BODY_FONT_FAMILY}`;
    allLines = wrapParagraph(ctx, chapter?.content ?? '暂无正文内容。', cfg.maxWidth);
  } else {
    allLines = (chapter?.content ?? '').split('\n');
  }

  const hasCoverBanner = chapterIndex === 0 && book.wallpapers.length > 0 && Boolean(book.wallpapers[0]?.url);
  const pages: DeskPageSlice[] = [];
  let cursor = 0;
  let pageNum = 1;
  while (cursor < allLines.length || pageNum === 1) {
    // Reserve dedicated non-overlapping banner area above page 1 title/text when cover image exists
    const firstPageOverhead = pageNum === 1 ? (hasCoverBanner ? 345 : 95) : 0;
    const availH = cfg.bodyBottom - (cfg.bodyTop + firstPageOverhead);
    const linesPerPage = Math.max(4, Math.floor(availH / cfg.lineHeight));
    const sliceLines = allLines.slice(cursor, cursor + linesPerPage);
    cursor += sliceLines.length;
    pages.push({
      kind: 'text',
      chapterTitle,
      lines: sliceLines,
      pageNumber: pageNum,
      totalPagesInChapter: 1,
      hasFrontispieceBanner: pageNum === 1 && hasCoverBanner
    });
    pageNum += 1;
    if (cursor >= allLines.length) break;
  }

  for (const p of pages) p.totalPagesInChapter = pages.length;

  const spreads: Array<[DeskPageSlice | null, DeskPageSlice | null]> = [];
  for (let i = 0; i < pages.length; i += 2) {
    spreads.push([pages[i] ?? null, pages[i + 1] ?? null]);
  }
  return spreads;
}

function pageProfileY(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  // Real bound book profile: dips softly into the center spine crease, arches smoothly across the page
  const spineDip = -0.0034 * Math.pow(1 - clamped, 3.0);
  const arch = Math.sin(clamped * Math.PI * 0.95) * 0.0115;
  return spineDip + arch;
}

function createCurvedPageGeometry(width: number, height: number, isRight: boolean): THREE.PlaneGeometry {
  const segX = 20;
  const segY = 4;
  const geom = new THREE.PlaneGeometry(width, height, segX, segY);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const t = isRight ? (x + width * 0.5) / width : (width * 0.5 - x) / width;
    pos.setY(i, pageProfileY(t));
  }
  geom.computeVertexNormals();
  return geom;
}

function createFlipLeafGeometry(width: number, height: number, mirrorU: boolean): THREE.PlaneGeometry {
  const segX = 22;
  const segY = 10;
  const geom = new THREE.PlaneGeometry(width, height, segX, segY);
  geom.rotateX(-Math.PI / 2);
  // Shift pivot to left spine edge x = 0..width
  geom.translate(width * 0.5, 0, 0);

  if (mirrorU) {
    const uv = geom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, 1 - uv.getX(i));
    }
    uv.needsUpdate = true;
  }

  geom.computeVertexNormals();
  return geom;
}

export interface OpenBookShell {
  group: THREE.Group;
  coverMat: THREE.MeshStandardMaterial;
  leftPageMesh: THREE.Mesh;
  rightPageMesh: THREE.Mesh;
}

/**
 * Shared realistic open hardcover book assembly (boards, solid spine, cream page blocks,
 * headbands, bookmark ribbon, and seamless spine-valley curved pages) used by both
 * the interactive 3D reading book and seat desk books.
 */
export function buildOpenBookShell(options: {
  leftPageMat: THREE.Material;
  rightPageMat: THREE.Material;
  coverColor?: string;
  castShadow?: boolean;
  receiveShadow?: boolean;
  sharedStackMat?: THREE.Material;
  sharedHeadbandMat?: THREE.Material;
  sharedRibbonMat?: THREE.Material;
}): OpenBookShell {
  const group = new THREE.Group();
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;

  const coverBumpTex = createBookClothBumpTexture();
  const coverMat = new THREE.MeshStandardMaterial({
    color: options.coverColor ?? '#3f6a58',
    bumpMap: coverBumpTex,
    bumpScale: 0.004,
    roughness: 0.62,
    metalness: 0.05
  });

  const boardW = 0.184;
  const boardH = 0.248;
  const boardL = new THREE.Mesh(new RoundedBoxGeometry(boardW, 0.007, boardH, 2, 0.0025), coverMat);
  boardL.position.set(-0.092, 0, 0);
  boardL.rotation.z = -0.032;
  boardL.castShadow = castShadow;
  boardL.receiveShadow = receiveShadow;

  const boardR = new THREE.Mesh(new RoundedBoxGeometry(boardW, 0.007, boardH, 2, 0.0025), coverMat);
  boardR.position.set(0.092, 0, 0);
  boardR.rotation.z = 0.032;
  boardR.castShadow = castShadow;
  boardR.receiveShadow = receiveShadow;

  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.008, boardH, 2, 0.003), coverMat);
  spine.position.set(0, -0.0018, 0);
  spine.castShadow = castShadow;
  spine.receiveShadow = receiveShadow;

  const stackMat =
    options.sharedStackMat ??
    new THREE.MeshStandardMaterial({
      map: createBookPageBlockTexture(),
      color: '#eee4cf',
      roughness: 0.94,
      envMapIntensity: 0.12
    });
  const stackL = new THREE.Mesh(new RoundedBoxGeometry(PAGE_W, 0.011, PAGE_H, 1, 0.002), stackMat);
  stackL.position.set(-PAGE_W * 0.5, 0.0064, 0);
  stackL.rotation.z = -0.03;
  const stackR = new THREE.Mesh(new RoundedBoxGeometry(PAGE_W, 0.011, PAGE_H, 1, 0.002), stackMat);
  stackR.position.set(PAGE_W * 0.5, 0.0064, 0);
  stackR.rotation.z = 0.03;

  const stackGutter = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.0088, PAGE_H, 1, 0.0018), stackMat);
  stackGutter.position.set(0, 0.0046, 0);

  const headbandMat =
    options.sharedHeadbandMat ?? new THREE.MeshStandardMaterial({ color: '#7f3532', roughness: 0.72 });
  const headbandGeom = new RoundedBoxGeometry(0.024, 0.0082, 0.0042, 1, 0.0014);
  const headbandTop = new THREE.Mesh(headbandGeom, headbandMat);
  headbandTop.position.set(0, 0.0046, -(PAGE_H * 0.5 + 0.0015));
  const headbandBottom = new THREE.Mesh(headbandGeom, headbandMat);
  headbandBottom.position.set(0, 0.0046, PAGE_H * 0.5 + 0.0015);

  const ribbonMat =
    options.sharedRibbonMat ?? new THREE.MeshStandardMaterial({ color: '#a83c3c', roughness: 0.55 });
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.0015, 0.032), ribbonMat);
  ribbon.position.set(0.038, 0.0115, 0.12);
  ribbon.rotation.x = 0.14;

  const leftPageMesh = new THREE.Mesh(createCurvedPageGeometry(PAGE_W, PAGE_H, false), options.leftPageMat);
  leftPageMesh.position.set(-PAGE_W * 0.5 + 0.0005, 0.0136, 0);
  leftPageMesh.receiveShadow = receiveShadow;

  const rightPageMesh = new THREE.Mesh(createCurvedPageGeometry(PAGE_W, PAGE_H, true), options.rightPageMat);
  rightPageMesh.position.set(PAGE_W * 0.5 - 0.0005, 0.0136, 0);
  rightPageMesh.receiveShadow = receiveShadow;

  group.add(
    boardL,
    boardR,
    spine,
    stackL,
    stackR,
    stackGutter,
    headbandTop,
    headbandBottom,
    ribbon,
    leftPageMesh,
    rightPageMesh
  );

  return { group, coverMat, leftPageMesh, rightPageMesh };
}

/** Shared decorative printed-page materials for seat desk books visible in 1st/3rd person & overview. */
export function createDecorativeBookMaterials(): {
  leftMat: THREE.MeshStandardMaterial;
  rightMat: THREE.MeshStandardMaterial;
} {
  const makeMat = (isRight: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 680;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#efe6d2';
    ctx.fillRect(0, 0, 512, 680);

    // Spine valley shading
    const grad = ctx.createLinearGradient(isRight ? 0 : 420, 0, isRight ? 92 : 512, 0);
    if (isRight) {
      grad.addColorStop(0, 'rgba(54, 38, 22, 0.34)');
      grad.addColorStop(0.22, 'rgba(84, 62, 38, 0.18)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.78, 'rgba(84, 62, 38, 0.18)');
      grad.addColorStop(1, 'rgba(54, 38, 22, 0.34)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 680);

    // Subtle printed header & paragraph lines
    ctx.fillStyle = 'rgba(72, 58, 42, 0.34)';
    ctx.fillRect(46, 56, 420, 2);
    if (!isRight) {
      ctx.fillStyle = 'rgba(32, 26, 20, 0.68)';
      ctx.fillRect(46, 88, 210, 12);
    }
    ctx.fillStyle = 'rgba(42, 34, 26, 0.44)';
    const startY = isRight ? 92 : 128;
    for (let y = startY; y < 590; y += 26) {
      if ((y - startY) % 156 === 130) continue;
      const lineW = y + 26 >= 590 ? 240 : ((y * 37) % 90) + 320;
      ctx.fillRect(46, y, Math.min(420, lineW), 6);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: tex,
      color: '#e6decc',
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.1
    });
  };

  return { leftMat: makeMat(false), rightMat: makeMat(true) };
}

export function createDeskBookRig(maxAnisotropy: number): DeskBookRig {
  const root = new THREE.Group();
  const bookTiltPivot = new THREE.Group();
  // Local +Z faces toward the reader, -Z is top of pages; positive rotation.x lifts -Z (top) up toward viewer!
  root.add(bookTiltPivot);

  const standWoodMat = new THREE.MeshStandardMaterial({
    map: createWoodTableTexture('#6a482d'),
    bumpMap: createWoodBumpTexture(),
    bumpScale: 0.005,
    roughness: 0.54,
    metalness: 0.05
  });
  const standBrassMat = new THREE.MeshStandardMaterial({
    color: '#cfa659',
    metalness: 0.84,
    roughness: 0.24
  });
  const standFeltMat = new THREE.MeshStandardMaterial({
    color: '#253d32',
    roughness: 0.92,
    metalness: 0.02
  });
  const standBase = new THREE.Mesh(
    new RoundedBoxGeometry(0.32, 0.01, 0.22, 2, 0.004),
    standWoodMat
  );
  standBase.position.set(0, 0.005, -0.005);
  standBase.castShadow = true;
  standBase.receiveShadow = true;
  root.add(standBase);

  // Subtle brass corner accents on the reading stand base
  for (const bx of [-0.145, 0.145]) {
    for (const bz of [-0.102, 0.092]) {
      const cap = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.011, 0.022, 1, 0.002), standBrassMat);
      cap.position.set(bx, 0.0052, bz);
      root.add(cap);
    }
  }

  const standProp = new THREE.Mesh(
    new RoundedBoxGeometry(0.056, 0.009, 1, 1, 0.003),
    standBrassMat
  );
  standProp.castShadow = true;
  standProp.receiveShadow = true;
  root.add(standProp);

  // Attach lip to bookTiltPivot so it always cradles the bottom cover edge at any tilt angle
  const standLip = new THREE.Mesh(
    new RoundedBoxGeometry(0.31, 0.016, 0.011, 2, 0.003),
    standWoodMat
  );
  standLip.position.set(0, 0.005, 0.129);
  standLip.castShadow = true;
  standLip.receiveShadow = true;
  const standLipTrim = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.004, 0.004, 1, 0.001),
    standBrassMat
  );
  standLipTrim.position.set(0, 0.0085, 0.134);
  const standLipFelt = new THREE.Mesh(
    new RoundedBoxGeometry(0.295, 0.004, 0.007, 1, 0.0015),
    standFeltMat
  );
  standLipFelt.position.set(0, 0.0095, 0.126);
  bookTiltPivot.add(standLip, standLipTrim, standLipFelt);

  const makePageCanvas = () => {
    const c = document.createElement('canvas');
    c.width = Math.round(LOGICAL_CANVAS_W * CANVAS_SUPERSAMPLE);
    c.height = Math.round(LOGICAL_CANVAS_H * CANVAS_SUPERSAMPLE);
    return c;
  };
  const setupTex = (canvas: HTMLCanvasElement) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(16, maxAnisotropy);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  };

  const leftCanvas = makePageCanvas();
  const rightCanvas = makePageCanvas();
  const flipFrontCanvas = makePageCanvas();
  const flipBackCanvas = makePageCanvas();

  const leftTexture = setupTex(leftCanvas);
  const rightTexture = setupTex(rightCanvas);
  const flipFrontTexture = setupTex(flipFrontCanvas);
  const flipBackTexture = setupTex(flipBackCanvas);

  // Anti-glare matte paper with subtle emissiveMap fill so ink stays crisp black across both sunlit and shaded seats
  const makePaperMat = (tex: THREE.CanvasTexture, side: THREE.Side = THREE.FrontSide) =>
    new THREE.MeshStandardMaterial({
      map: tex,
      color: '#e2dac9',
      emissive: new THREE.Color('#fffaf0'),
      emissiveMap: tex,
      emissiveIntensity: 0.24,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.08,
      side
    });

  const bookShell = buildOpenBookShell({
    leftPageMat: makePaperMat(leftTexture),
    rightPageMat: makePaperMat(rightTexture),
    coverColor: '#3f6a58',
    castShadow: true,
    receiveShadow: true
  });
  const { coverMat, leftPageMesh, rightPageMesh } = bookShell;
  leftPageMesh.userData = { deskBookAction: 'prev' };
  rightPageMesh.userData = { deskBookAction: 'next' };

  // Dynamic turning leaf anchored at center spine
  const turningGroup = new THREE.Group();
  turningGroup.position.set(0, 0.0138, 0);
  turningGroup.visible = false;

  const flipFrontGeom = createFlipLeafGeometry(PAGE_W, PAGE_H, false);
  const flipBackGeom = createFlipLeafGeometry(PAGE_W, PAGE_H, true);
  const flipFrontBasePos = new Float32Array((flipFrontGeom.attributes.position as THREE.BufferAttribute).array);
  const flipBackBasePos = new Float32Array((flipBackGeom.attributes.position as THREE.BufferAttribute).array);

  const flipFrontMesh = new THREE.Mesh(flipFrontGeom, makePaperMat(flipFrontTexture, THREE.FrontSide));
  flipFrontMesh.castShadow = true;
  flipFrontMesh.receiveShadow = true;

  const flipBackMesh = new THREE.Mesh(flipBackGeom, makePaperMat(flipBackTexture, THREE.BackSide));
  flipBackMesh.castShadow = true;
  flipBackMesh.receiveShadow = true;

  turningGroup.add(flipFrontMesh, flipBackMesh);

  bookTiltPivot.add(bookShell.group, turningGroup);

  root.visible = false;

  const rig: DeskBookRig = {
    root,
    bookTiltPivot,
    standProp,
    tiltDeg: DEFAULT_DESK_BOOK_TILT_DEG,
    coverMat,
    leftPageMesh,
    rightPageMesh,
    leftCanvas,
    rightCanvas,
    leftTexture,
    rightTexture,
    turningGroup,
    flipFrontMesh,
    flipBackMesh,
    flipFrontBasePos,
    flipBackBasePos,
    flipFrontCanvas,
    flipBackCanvas,
    flipFrontTexture,
    flipBackTexture,
    flipAnim: null,
    hitMeshes: [leftPageMesh, rightPageMesh],
    lastRenderKey: '',
    lastBookId: null,
    lastGlobalIndex: -1
  };
  setDeskBookTilt(rig, DEFAULT_DESK_BOOK_TILT_DEG);
  return rig;
}

function getTonePalette(tone: DeskPaperTone, contrastBoost: number) {
  if (tone === 'dark') {
    return {
      paper: '#171b19',
      inkMain: contrastBoost >= 1.15 ? '#fcf9f0' : '#efe8da',
      inkMuted: '#b5ab9a',
      rule: 'rgba(232, 224, 207, 0.22)',
      gutter: 'rgba(0, 0, 0, 0.56)',
      seam: 'rgba(0, 0, 0, 0.72)'
    };
  }
  if (tone === 'parchment') {
    return {
      paper: '#f1e7d0',
      inkMain: contrastBoost >= 1.15 ? '#060504' : contrastBoost >= 1.0 ? '#110d09' : '#241c14',
      inkMuted: '#4c3e30',
      rule: 'rgba(92, 70, 44, 0.26)',
      gutter: 'rgba(84, 62, 38, 0.24)',
      seam: 'rgba(54, 38, 22, 0.34)'
    };
  }
  // Ivory high-contrast daylight paper (subdued luminance avoids white light clipping)
  return {
    paper: '#f7f3e8',
    inkMain: contrastBoost >= 1.15 ? '#050403' : contrastBoost >= 1.0 ? '#100c08' : '#221b14',
    inkMuted: '#4a4035',
    rule: 'rgba(96, 78, 56, 0.24)',
    gutter: 'rgba(96, 76, 52, 0.20)',
    seam: 'rgba(60, 46, 32, 0.30)'
  };
}

function paintPageBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isRight: boolean,
  tone: DeskPaperTone,
  contrastBoost: number
): void {
  const pal = getTonePalette(tone, contrastBoost);
  ctx.fillStyle = pal.paper;
  ctx.fillRect(0, 0, w, h);

  // Soft natural binding-valley shadow curving into the center seam (no harsh box border along spine)
  const gutterW = 148;
  const gutterGrad = ctx.createLinearGradient(isRight ? 0 : w - gutterW, 0, isRight ? gutterW : w, 0);
  if (isRight) {
    gutterGrad.addColorStop(0, pal.seam);
    gutterGrad.addColorStop(0.14, pal.gutter);
    gutterGrad.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    gutterGrad.addColorStop(0, 'rgba(0,0,0,0)');
    gutterGrad.addColorStop(0.86, pal.gutter);
    gutterGrad.addColorStop(1, pal.seam);
  }
  ctx.fillStyle = gutterGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle top, bottom & outer margin editorial rules (open toward spine like a real bound spread)
  ctx.strokeStyle = pal.rule;
  ctx.lineWidth = 2;
  const outerX = isRight ? w - 56 : 56;
  const innerX = isRight ? 28 : w - 28;
  ctx.beginPath();
  ctx.moveTo(innerX, 60);
  ctx.lineTo(outerX, 60);
  ctx.lineTo(outerX, h - 60);
  ctx.lineTo(innerX, h - 60);
  ctx.stroke();
}

async function renderSinglePageCanvas(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  slice: DeskPageSlice | null,
  book: BookRecord,
  isRight: boolean,
  state: DeskBookContentState,
  coverUrl: string
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(CANVAS_SUPERSAMPLE, 0, 0, CANVAS_SUPERSAMPLE, 0, 0);

  const w = LOGICAL_CANVAS_W;
  const h = LOGICAL_CANVAS_H;
  const pal = getTonePalette(state.paperTone, state.contrastBoost);
  const boldWeight = state.contrastBoost >= 1.1 ? '600' : '500';

  paintPageBackground(ctx, w, h, isRight, state.paperTone, state.contrastBoost);

  // Header line
  ctx.fillStyle = pal.inkMuted;
  ctx.font = `600 25px ${BODY_FONT_FAMILY}`;
  ctx.textAlign = isRight ? 'right' : 'left';
  ctx.fillText(
    isRight ? slice?.chapterTitle ?? '' : `《${book.title}》`,
    isRight ? w - 92 : 92,
    112
  );

  ctx.strokeStyle = pal.rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(92, 132);
  ctx.lineTo(w - 92, 132);
  ctx.stroke();

  if (!slice) {
    ctx.fillStyle = pal.inkMuted;
    ctx.textAlign = 'center';
    ctx.font = `600 32px ${BODY_FONT_FAMILY}`;
    ctx.fillText('— 本节阅览完毕 —', w / 2, h / 2 - 20);
    ctx.font = `500 25px ${BODY_FONT_FAMILY}`;
    ctx.fillText('点击右页或按 → 继续下一节', w / 2, h / 2 + 36);
    texture.needsUpdate = true;
    return;
  }

  if (slice.kind === 'wallpaper' && typeof slice.wallpaperIdx === 'number') {
    const wp = book.wallpapers[slice.wallpaperIdx];
    const url = wp?.url || (wp?.blob ? URL.createObjectURL(wp.blob) : '');
    const img = url ? await loadBookImage(url) : null;
    if (wp && !wp.url && url) URL.revokeObjectURL(url);

    if (img) {
      const padX = 96;
      const boxY = 178;
      const boxW = w - padX * 2;
      const boxH = 960;
      const ratio = Math.min(boxW / img.width, boxH / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      const dx = (w - dw) / 2;
      const dy = boxY + (boxH - dh) / 2;

      ctx.fillStyle = state.paperTone === 'dark' ? 'rgba(0,0,0,0.32)' : '#ffffff';
      ctx.fillRect(dx - 14, dy - 14, dw + 28, dh + 28);
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.strokeStyle = pal.rule;
      ctx.strokeRect(dx - 14, dy - 14, dw + 28, dh + 28);
    }
    ctx.fillStyle = pal.inkMuted;
    ctx.textAlign = 'center';
    ctx.font = `600 26px ${BODY_FONT_FAMILY}`;
    ctx.fillText(wp?.name || `插图壁纸 ${slice.pageNumber}`, w / 2, 1215);
  } else {
    const cfg = FONT_CONFIG[state.fontScale];
    let y = cfg.bodyTop;

    // Draw frontispiece image neatly in dedicated box ABOVE chapter heading so zero overlap occurs
    if (slice.hasFrontispieceBanner && coverUrl) {
      const img = await loadBookImage(coverUrl);
      if (img) {
        const boxW = 420;
        const boxH = 210;
        const r = Math.min(boxW / img.width, boxH / img.height);
        const dw = img.width * r;
        const dh = img.height * r;
        const dx = 92;
        const dy = 152;
        ctx.fillStyle = state.paperTone === 'dark' ? 'rgba(0,0,0,0.28)' : '#ffffff';
        ctx.fillRect(dx - 8, dy - 8, dw + 16, dh + 16);
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.strokeStyle = pal.rule;
        ctx.strokeRect(dx - 8, dy - 8, dw + 16, dh + 16);
      }
      y = cfg.bodyTop + 250;
    }

    if (slice.pageNumber === 1) {
      ctx.fillStyle = pal.inkMain;
      ctx.textAlign = 'left';
      ctx.font = `700 ${cfg.titleSize}px ${BODY_FONT_FAMILY}`;
      ctx.fillText(slice.chapterTitle, 92, y + 8);
      y += 92;
    }

    ctx.fillStyle = pal.inkMain;
    ctx.textAlign = 'left';
    ctx.font = `${boldWeight} ${cfg.bodySize}px ${BODY_FONT_FAMILY}`;
    for (const line of slice.lines) {
      if (line.length > 0) {
        ctx.fillText(line, 92, y);
      }
      y += cfg.lineHeight;
    }
  }

  ctx.fillStyle = pal.inkMuted;
  ctx.font = `600 23px ${BODY_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.fillText(`第 ${slice.pageNumber} / ${slice.totalPagesInChapter} 页`, w / 2, h - 72);

  ctx.textAlign = isRight ? 'right' : 'left';
  ctx.font = `600 22px ${BODY_FONT_FAMILY}`;
  ctx.fillText(isRight ? '点击翻下一页 ›' : '‹ 点击翻上一页', isRight ? w - 92 : 92, h - 72);

  texture.needsUpdate = true;
}

function copyCanvas(src: HTMLCanvasElement, dst: HTMLCanvasElement, dstTex: THREE.CanvasTexture): void {
  const ctx = dst.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dst.width, dst.height);
  ctx.drawImage(src, 0, 0, dst.width, dst.height);
  dstTex.needsUpdate = true;
}

function finalizeActiveFlip(rig: DeskBookRig): void {
  if (!rig.flipAnim) return;
  if (rig.flipAnim.direction === 'next') {
    copyCanvas(rig.flipBackCanvas, rig.leftCanvas, rig.leftTexture);
  } else {
    copyCanvas(rig.flipFrontCanvas, rig.rightCanvas, rig.rightTexture);
  }
  rig.flipAnim = null;
  rig.turningGroup.visible = false;
}

export function updateDeskBookContent(rig: DeskBookRig, state: DeskBookContentState): void {
  const book = state.book;
  if (!book) {
    rig.flipAnim = null;
    rig.turningGroup.visible = false;
    rig.root.visible = false;
    rig.lastBookId = null;
    rig.lastGlobalIndex = -1;
    return;
  }

  rig.coverMat.color.set(book.coverColor || '#3f6a58');

  // Calibrate matte paper tint & self-illumination fill so ink contrast stays crisp across all seats
  const matTint = state.paperTone === 'dark' ? '#ece8df' : '#e2dac9';
  const emissiveBoost =
    state.paperTone === 'dark'
      ? 0.1 + Math.max(0, state.contrastBoost - 0.9) * 0.14
      : 0.2 + Math.max(0, state.contrastBoost - 0.9) * 0.22;
  for (const mesh of [rig.leftPageMesh, rig.rightPageMesh, rig.flipFrontMesh, rig.flipBackMesh]) {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.color.set(matTint);
    mat.emissiveIntensity = emissiveBoost;
  }

  const spreads = buildChapterSpreads(book, state.chapterIndex, state.fontScale, state.galleryMode);
  const safeSpread = Math.min(Math.max(0, state.spreadIndex), Math.max(0, spreads.length - 1));

  const key = [
    book.id,
    state.chapterIndex,
    safeSpread,
    state.wallpaperIndex,
    state.galleryMode,
    state.paperTone,
    state.contrastBoost.toFixed(2),
    state.fontScale
  ].join('|');

  if (key === rig.lastRenderKey) return;
  rig.lastRenderKey = key;

  const [leftSlice, rightSlice] = spreads[safeSpread] ?? [null, null];
  const wp = book.wallpapers[state.wallpaperIndex] ?? book.wallpapers[0];
  const coverUrl = wp?.url || '';

  const globalIdx = state.galleryMode
    ? state.wallpaperIndex
    : state.chapterIndex * 1000 + safeSpread;

  const sameBookTurn = rig.lastBookId === book.id && rig.lastGlobalIndex !== -1 && rig.lastGlobalIndex !== globalIdx;
  const turnDir: 'next' | 'prev' | null = sameBookTurn
    ? globalIdx > rig.lastGlobalIndex
      ? 'next'
      : 'prev'
    : null;

  rig.lastBookId = book.id;
  rig.lastGlobalIndex = globalIdx;

  // Flush any in-progress page flip cleanly before starting a new turn
  finalizeActiveFlip(rig);

  if (turnDir === 'next') {
    copyCanvas(rig.rightCanvas, rig.flipFrontCanvas, rig.flipFrontTexture);
    rig.flipAnim = { direction: 'next', progress: 0, duration: 0.44 };
    rig.turningGroup.visible = true;
    deformTurningLeaf(rig, 0);

    // Render incoming right page underneath + new left page onto back of turning leaf
    void renderSinglePageCanvas(
      rig.rightCanvas,
      rig.rightTexture,
      rightSlice,
      book,
      true,
      state,
      coverUrl
    );
    void renderSinglePageCanvas(
      rig.flipBackCanvas,
      rig.flipBackTexture,
      leftSlice,
      book,
      false,
      state,
      coverUrl
    );
    return;
  }

  if (turnDir === 'prev') {
    copyCanvas(rig.leftCanvas, rig.flipBackCanvas, rig.flipBackTexture);
    rig.flipAnim = { direction: 'prev', progress: 0, duration: 0.44 };
    rig.turningGroup.visible = true;
    deformTurningLeaf(rig, 0);

    // Render incoming left page underneath + new right page onto front of turning leaf
    void renderSinglePageCanvas(
      rig.leftCanvas,
      rig.leftTexture,
      leftSlice,
      book,
      false,
      state,
      coverUrl
    );
    void renderSinglePageCanvas(
      rig.flipFrontCanvas,
      rig.flipFrontTexture,
      rightSlice,
      book,
      true,
      state,
      coverUrl
    );
    return;
  }

  // Direct render (book open / resize / font / tone change)
  void renderSinglePageCanvas(rig.leftCanvas, rig.leftTexture, leftSlice, book, false, state, coverUrl);
  void renderSinglePageCanvas(rig.rightCanvas, rig.rightTexture, rightSlice, book, true, state, coverUrl);
}

function deformTurningLeaf(rig: DeskBookRig, t: number): void {
  const dir = rig.flipAnim?.direction ?? 'next';
  // progress u runs 0..1 visually from resting side to opposite side
  const u = dir === 'next' ? t : 1 - t;
  // Smooth ease-in-out
  const ease = u * u * (3 - 2 * u);
  const sinMid = Math.sin(ease * Math.PI);

  const applyMesh = (mesh: THREE.Mesh, base: Float32Array, yOffset: number) => {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x0 = base[i * 3];
      const y0 = base[i * 3 + 1];
      const z0 = base[i * 3 + 2];

      const s = x0 / PAGE_W; // 0 at spine -> 1 at outer margin
      const zNorm = z0 / PAGE_H; // -0.5 top -> +0.5 bottom

      // Outer corner lags gracefully behind the spine hinge, plus natural bottom-corner peel curl
      const lag = -sinMid * (0.34 * s * s + (dir === 'next' ? 0.08 : -0.08) * (zNorm + 0.5) * s);
      const angle = THREE.MathUtils.clamp(ease * Math.PI + lag, 0.02, Math.PI - 0.02);

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const rx = x0 * cosA - (y0 + yOffset) * sinA;
      // Gutter paper arch follows the open book crease profile on landing and lifts smoothly mid-flip
      const arch = pageProfileY(s) * (1 - sinMid * 0.65) + Math.sin(s * Math.PI) * 0.008 * sinMid;
      const ry = x0 * sinA + (y0 + yOffset) * cosA + arch;
      pos.setXYZ(i, rx, ry, z0);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  };

  applyMesh(rig.flipFrontMesh, rig.flipFrontBasePos, 0.0005);
  applyMesh(rig.flipBackMesh, rig.flipBackBasePos, -0.0002);
}

export function animateDeskBookRig(rig: DeskBookRig, dt: number): void {
  if (!rig.flipAnim) return;
  rig.flipAnim.progress = Math.min(1, rig.flipAnim.progress + dt / rig.flipAnim.duration);
  deformTurningLeaf(rig, rig.flipAnim.progress);
  if (rig.flipAnim.progress >= 1) {
    finalizeActiveFlip(rig);
  }
}

export function disposeDeskBookRig(rig: DeskBookRig): void {
  rig.leftTexture.dispose();
  rig.rightTexture.dispose();
  rig.flipFrontTexture.dispose();
  rig.flipBackTexture.dispose();
}
