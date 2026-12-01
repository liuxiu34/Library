export const MIN_SPLASH_MS = 5600;
export const MAX_WAIT_MS = 18000;
export const FADE_OUT_MS = 860;
export const SKIP_FADE_OUT_MS = 560;

export type SplashCanvasSurface = HTMLCanvasElement | OffscreenCanvas;
export type SplashContext2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface BookBirdSpec {
  isHero: boolean;
  delay: number;
  duration: number;
  startPos: Vec3;
  ctrl1: Vec3;
  ctrl2: Vec3;
  endPos: Vec3;
  flapFreq: number;
  flapAmp: number;
  wingSpan: number;
  chordLen: number;
  coverHex: string;
  pageHex: string;
  pageShadeHex: string;
  trimHex: string;
  ribbonHex: string;
  phaseOffset: number;
  swayAmp: number;
  swayFreq: number;
  maxAlpha: number;
  idleOrbit?: boolean;
}

interface DustParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  isMote?: boolean;
  rot?: number;
  vrot?: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function vecSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vecCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  };
}

function vecNorm(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return { x: 0, y: 0, z: -1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function vecDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function cubicBezier(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    z: uuu * p0.z + 3 * uu * t * p1.z + 3 * u * tt * p2.z + ttt * p3.z
  };
}

function cubicBezierDeriv(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  return {
    x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
    z: 3 * u * u * (p1.z - p0.z) + 6 * u * t * (p2.z - p1.z) + 3 * t * t * (p3.z - p2.z)
  };
}

function rotateAroundAxis(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = vecDot(axis, v);
  const cr = vecCross(axis, v);
  return {
    x: v.x * c + cr.x * s + axis.x * d * (1 - c),
    y: v.y * c + cr.y * s + axis.y * d * (1 - c),
    z: v.z * c + cr.z * s + axis.z * d * (1 - c)
  };
}

const rgbCache = new Map<string, [number, number, number]>();

function hexToRgb(hex: string): [number, number, number] {
  const cached = rgbCache.get(hex);
  if (cached) return cached;
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const tuple: [number, number, number] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache.set(hex, tuple);
  return tuple;
}

function shadeColor(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const sr = Math.min(255, Math.max(0, Math.round(r * factor)));
  const sg = Math.min(255, Math.max(0, Math.round(g * factor)));
  const sb = Math.min(255, Math.max(0, Math.round(b * factor)));
  return `rgb(${sr},${sg},${sb})`;
}

function createDustSprite(
  createSurface: (w: number, h: number) => SplashCanvasSurface
): SplashCanvasSurface {
  const c = createSurface(48, 48);
  const gCtx = c.getContext('2d') as SplashContext2D;
  const g = gCtx.createRadialGradient(24, 24, 0, 24, 24, 24);
  g.addColorStop(0, 'rgba(255, 246, 214, 0.96)');
  g.addColorStop(0.38, 'rgba(244, 202, 122, 0.45)');
  g.addColorStop(1, 'rgba(244, 202, 122, 0)');
  gCtx.fillStyle = g;
  gCtx.fillRect(0, 0, 48, 48);
  return c;
}

function createAuraSprite(
  createSurface: (w: number, h: number) => SplashCanvasSurface
): SplashCanvasSurface {
  const c = createSurface(256, 256);
  const gCtx = c.getContext('2d') as SplashContext2D;
  const g = gCtx.createRadialGradient(128, 128, 6, 128, 128, 128);
  g.addColorStop(0, 'rgba(255, 228, 164, 0.34)');
  g.addColorStop(0.45, 'rgba(236, 192, 110, 0.14)');
  g.addColorStop(1, 'rgba(236, 192, 110, 0)');
  gCtx.fillStyle = g;
  gCtx.fillRect(0, 0, 256, 256);
  return c;
}

function buildFlockSpecs(): BookBirdSpec[] {
  const hero: BookBirdSpec = {
    isHero: true,
    delay: 0,
    duration: 5.25,
    startPos: { x: 0, y: -0.58, z: 4.5 },
    ctrl1: { x: 0.95, y: 0.62, z: 1.9 },
    ctrl2: { x: -1.75, y: 1.88, z: -1.1 },
    endPos: { x: 0.28, y: 2.75, z: -6.4 },
    flapFreq: 2.2,
    flapAmp: 0.7,
    wingSpan: 1.02,
    chordLen: 0.72,
    coverHex: '#23533f',
    pageHex: '#fcf5e6',
    pageShadeHex: '#e6d8be',
    trimHex: '#e4be73',
    ribbonHex: '#b34139',
    phaseOffset: 0,
    swayAmp: 0.1,
    swayFreq: 1.35,
    maxAlpha: 1
  };

  const palettes = [
    { cover: '#2a5a46', trim: '#e5bf74', ribbon: '#b5453d' },
    { cover: '#2d4660', trim: '#d9c08a', ribbon: '#c78a3a' },
    { cover: '#6e343c', trim: '#eac985', ribbon: '#e2bd70' },
    { cover: '#7d562d', trim: '#f2d999', ribbon: '#a53b34' },
    { cover: '#39554d', trim: '#dfca96', ribbon: '#b5453d' }
  ];

  const routes: Array<{
    delay: number;
    dur: number;
    p0: Vec3;
    p1: Vec3;
    p2: Vec3;
    p3: Vec3;
    scale: number;
    freq: number;
    alpha: number;
    idleOrbit?: boolean;
  }> = [
    {
      delay: 0.28,
      dur: 3.9,
      p0: { x: -4.2, y: -2.2, z: 4.1 },
      p1: { x: -2.0, y: -0.2, z: 1.6 },
      p2: { x: 1.4, y: 1.4, z: -2.0 },
      p3: { x: -0.4, y: 2.9, z: -6.8 },
      scale: 0.78,
      freq: 2.5,
      alpha: 0.94
    },
    {
      delay: 0.52,
      dur: 3.85,
      p0: { x: 4.1, y: -2.1, z: 3.9 },
      p1: { x: 2.1, y: 0.0, z: 1.4 },
      p2: { x: -1.1, y: 1.6, z: -2.4 },
      p3: { x: 0.9, y: 3.0, z: -7.0 },
      scale: 0.74,
      freq: 2.7,
      alpha: 0.92
    },
    {
      delay: 1.62,
      dur: 3.25,
      p0: { x: -5.2, y: -1.3, z: 2.6 },
      p1: { x: -2.8, y: 0.7, z: 0.5 },
      p2: { x: -0.4, y: 2.0, z: -3.2 },
      p3: { x: -1.2, y: 3.2, z: -7.4 },
      scale: 0.62,
      freq: 2.9,
      alpha: 0.85
    },
    {
      delay: 1.76,
      dur: 3.35,
      p0: { x: 5.0, y: -1.4, z: 2.2 },
      p1: { x: 2.8, y: 0.8, z: 0.1 },
      p2: { x: 0.6, y: 2.1, z: -3.6 },
      p3: { x: 1.5, y: 3.1, z: -7.5 },
      scale: 0.58,
      freq: 3.05,
      alpha: 0.84
    },
    {
      delay: 1.92,
      dur: 3.2,
      p0: { x: -1.8, y: -2.8, z: 4.8 },
      p1: { x: -3.1, y: -0.6, z: 2.8 },
      p2: { x: 0.9, y: 1.3, z: -1.6 },
      p3: { x: -0.2, y: 2.75, z: -6.4 },
      scale: 0.84,
      freq: 2.4,
      alpha: 0.95
    },
    {
      delay: 2.1,
      dur: 3.25,
      p0: { x: 1.9, y: -2.7, z: 4.5 },
      p1: { x: 3.3, y: -0.4, z: 2.2 },
      p2: { x: -0.8, y: 1.5, z: -2.0 },
      p3: { x: 0.5, y: 2.9, z: -6.9 },
      scale: 0.72,
      freq: 2.65,
      alpha: 0.9
    },
    {
      delay: 2.3,
      dur: 3.05,
      p0: { x: -3.8, y: -0.7, z: 0.4 },
      p1: { x: -1.8, y: 1.2, z: -2.2 },
      p2: { x: 0.7, y: 2.2, z: -5.0 },
      p3: { x: -0.8, y: 3.2, z: -8.2 },
      scale: 0.48,
      freq: 3.25,
      alpha: 0.72
    },
    {
      delay: 2.45,
      dur: 3.1,
      p0: { x: 3.9, y: -0.5, z: 0.2 },
      p1: { x: 1.6, y: 1.4, z: -2.5 },
      p2: { x: -0.6, y: 2.3, z: -5.2 },
      p3: { x: 1.1, y: 3.25, z: -8.4 },
      scale: 0.45,
      freq: 3.35,
      alpha: 0.7
    },
    {
      delay: 2.65,
      dur: 3.0,
      p0: { x: -2.6, y: -2.6, z: 3.2 },
      p1: { x: 0.4, y: -0.2, z: 0.8 },
      p2: { x: -1.4, y: 1.7, z: -3.0 },
      p3: { x: 0.1, y: 3.0, z: -7.1 },
      scale: 0.64,
      freq: 2.8,
      alpha: 0.86,
      idleOrbit: true
    },
    {
      delay: 2.82,
      dur: 2.95,
      p0: { x: 2.7, y: -2.4, z: 3.1 },
      p1: { x: -0.3, y: 0.0, z: 0.6 },
      p2: { x: 1.3, y: 1.8, z: -3.2 },
      p3: { x: -0.3, y: 3.05, z: -7.3 },
      scale: 0.6,
      freq: 2.9,
      alpha: 0.84,
      idleOrbit: true
    },
    {
      delay: 3.15,
      dur: 3.55,
      p0: { x: -4.8, y: 0.55, z: 2.2 },
      p1: { x: -1.6, y: 1.8, z: 0.4 },
      p2: { x: 1.8, y: 2.15, z: -2.4 },
      p3: { x: 4.6, y: 2.85, z: -5.8 },
      scale: 0.56,
      freq: 2.7,
      alpha: 0.8,
      idleOrbit: true
    },
    {
      delay: 3.45,
      dur: 3.65,
      p0: { x: 4.8, y: 0.5, z: 2.0 },
      p1: { x: 1.6, y: 1.75, z: 0.2 },
      p2: { x: -1.8, y: 2.25, z: -2.6 },
      p3: { x: -4.6, y: 2.95, z: -6.0 },
      scale: 0.54,
      freq: 2.85,
      alpha: 0.78,
      idleOrbit: true
    }
  ];

  const companions: BookBirdSpec[] = routes.map((r, idx) => {
    const pal = palettes[idx % palettes.length];
    return {
      isHero: false,
      delay: r.delay,
      duration: r.dur,
      startPos: r.p0,
      ctrl1: r.p1,
      ctrl2: r.p2,
      endPos: r.p3,
      flapFreq: r.freq,
      flapAmp: 0.64 + (idx % 3) * 0.08,
      wingSpan: 0.86 * r.scale,
      chordLen: 0.62 * r.scale,
      coverHex: pal.cover,
      pageHex: '#fcf5e6',
      pageShadeHex: '#e3d4b8',
      trimHex: pal.trim,
      ribbonHex: pal.ribbon,
      phaseOffset: idx * 1.15,
      swayAmp: 0.08 + (idx % 3) * 0.03,
      swayFreq: 1.2 + (idx % 4) * 0.25,
      maxAlpha: r.alpha,
      idleOrbit: r.idleOrbit
    };
  });

  return [hero, ...companions];
}

export interface SplashRendererHandle {
  resize: (width: number, height: number, dpr: number) => void;
  startExit: (durationMs: number, atNow?: number) => void;
  step: (now: number) => void;
  dispose: () => void;
}

/**
 * Pure Canvas2D / OffscreenCanvas 3D-projected flying-books splash renderer.
 * Has zero DOM dependencies so it executes seamlessly inside a Dedicated Web Worker.
 */
export function createSplashRenderer(
  canvas: SplashCanvasSurface,
  createSurface: (w: number, h: number) => SplashCanvasSurface
): SplashRendererHandle {
  const ctx = canvas.getContext('2d') as SplashContext2D | null;
  if (!ctx) {
    return {
      resize: () => {},
      startExit: () => {},
      step: () => {},
      dispose: () => {}
    };
  }

  const dustSprite = createDustSprite(createSurface);
  const auraSprite = createAuraSprite(createSurface);

  let width = 1280;
  let height = 720;
  let dpr = 1;
  let bgGrad: CanvasGradient | null = null;
  let winGlowGrad: CanvasGradient | null = null;

  const rebuildCachedGradients = () => {
    bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#122c22');
    bgGrad.addColorStop(0.55, '#1e4234');
    bgGrad.addColorStop(1, '#283d30');

    const winCenterX = width * 0.5;
    const winCenterY = height * 0.28;
    winGlowGrad = ctx.createRadialGradient(
      winCenterX,
      winCenterY,
      12,
      winCenterX,
      winCenterY,
      Math.max(width, height) * 0.64
    );
    winGlowGrad.addColorStop(0, 'rgba(255, 238, 196, 0.56)');
    winGlowGrad.addColorStop(0.36, 'rgba(235, 198, 130, 0.24)');
    winGlowGrad.addColorStop(1, 'rgba(20, 48, 37, 0)');
  };

  const resize = (nextW: number, nextH: number, nextDpr: number) => {
    width = Math.max(1, nextW);
    height = Math.max(1, nextH);
    dpr = Math.min(Math.max(nextDpr || 1, 1), 1.5);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuildCachedGradients();
  };

  const birds = buildFlockSpecs();
  const particles: DustParticle[] = [];
  for (let i = 0; i < 42; i++) {
    particles.push({
      x: (Math.random() - 0.5) * 14,
      y: (Math.random() - 0.35) * 7,
      z: -5 + Math.random() * 10.5,
      vx: (Math.random() - 0.5) * 0.08,
      vy: 0.06 + Math.random() * 0.14,
      size: 1.2 + Math.random() * 2.6,
      alpha: 0.18 + Math.random() * 0.42,
      life: Math.random() * 8,
      maxLife: 8 + Math.random() * 6
    });
  }

  const camPos: Vec3 = { x: 0, y: 0.35, z: 11.5 };
  const sunDir = vecNorm({ x: 0.32, y: 0.85, z: 0.42 });

  const project = (p: Vec3): { x: number; y: number; depth: number; scale: number } | null => {
    const rx = p.x - camPos.x;
    const ry = p.y - camPos.y;
    const rz = camPos.z - p.z;
    if (rz < 0.4) return null;
    const focal = Math.min(width, height) * 0.96;
    return {
      x: width * 0.5 + (rx / rz) * focal,
      y: height * 0.5 - (ry / rz) * focal,
      depth: rz,
      scale: focal / rz
    };
  };

  const drawWingLayer = (
    origin: Vec3,
    sideDir: Vec3,
    upDir: Vec3,
    fwdDir: Vec3,
    span: number,
    chord: number,
    phase: number,
    flapAmp: number,
    openFactor: number,
    sideSign: number,
    isInnerPageLayer: boolean,
    layerAlpha: number,
    coverHex: string,
    pageHex: string,
    pageShadeHex: string,
    trimHex: string
  ) => {
    const segs = 6;
    const rootPtsF: Array<{ x: number; y: number; depth: number; scale: number } | null> = [];
    const rootPtsB: Array<{ x: number; y: number; depth: number; scale: number } | null> = [];
    const worldPtsF: Vec3[] = [];
    const worldPtsB: Vec3[] = [];

    const effectiveSpan = isInnerPageLayer ? span * 0.92 : span;
    const effectiveChord = isInnerPageLayer ? chord * 0.9 : chord;
    const liftOffset = isInnerPageLayer ? 0.028 : 0;

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const waveAngle =
        (0.14 + flapAmp * Math.sin(phase - u * 1.48) - 0.12 * u * Math.cos(phase - u * 1.48)) *
        openFactor;
      const foldAngle = (1 - openFactor) * 1.38 + waveAngle;

      const r = u * effectiveSpan;
      const alongSide = Math.cos(foldAngle) * r * sideSign;
      const alongUp = Math.sin(foldAngle) * r + liftOffset * (1 + u * 0.8);
      const sweepBack = -u * u * effectiveChord * 0.44 * openFactor;
      const localChord = effectiveChord * (1 - 0.24 * u * u * openFactor);

      const mid: Vec3 = {
        x: origin.x + sideDir.x * alongSide + upDir.x * alongUp + fwdDir.x * sweepBack,
        y: origin.y + sideDir.y * alongSide + upDir.y * alongUp + fwdDir.y * sweepBack,
        z: origin.z + sideDir.z * alongSide + upDir.z * alongUp + fwdDir.z * sweepBack
      };

      const front: Vec3 = {
        x: mid.x + fwdDir.x * localChord * 0.5,
        y: mid.y + fwdDir.y * localChord * 0.5,
        z: mid.z + fwdDir.z * localChord * 0.5
      };
      const back: Vec3 = {
        x: mid.x - fwdDir.x * localChord * 0.5,
        y: mid.y - fwdDir.y * localChord * 0.5,
        z: mid.z - fwdDir.z * localChord * 0.5
      };

      worldPtsF.push(front);
      worldPtsB.push(back);
      rootPtsF.push(project(front));
      rootPtsB.push(project(back));
    }

    let wingFacingTop = true;
    if (!isInnerPageLayer) {
      const midIdx = 3;
      const we1 = vecSub(worldPtsF[midIdx], worldPtsF[0]);
      const we2 = vecSub(worldPtsB[0], worldPtsF[0]);
      let wingNorm = vecNorm(vecCross(we1, we2));
      if (sideSign < 0) {
        wingNorm = { x: -wingNorm.x, y: -wingNorm.y, z: -wingNorm.z };
      }
      const wingToCam = vecNorm(vecSub(camPos, worldPtsF[midIdx]));
      wingFacingTop = vecDot(wingNorm, wingToCam) >= -0.05;
    }

    ctx.save();
    for (let i = 0; i < segs; i++) {
      const f0 = rootPtsF[i];
      const f1 = rootPtsF[i + 1];
      const b1 = rootPtsB[i + 1];
      const b0 = rootPtsB[i];
      if (!f0 || !f1 || !b1 || !b0) continue;

      const e1 = vecSub(worldPtsF[i + 1], worldPtsF[i]);
      const e2 = vecSub(worldPtsB[i], worldPtsF[i]);
      let normal = vecNorm(vecCross(e1, e2));
      if (sideSign < 0) {
        normal = { x: -normal.x, y: -normal.y, z: -normal.z };
      }

      const light = 0.72 + 0.34 * Math.max(-0.5, vecDot(normal, sunDir));
      ctx.globalAlpha = layerAlpha;

      ctx.beginPath();
      ctx.moveTo(f0.x, f0.y);
      ctx.lineTo(f1.x, f1.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.lineTo(b0.x, b0.y);
      ctx.closePath();

      if (isInnerPageLayer) {
        ctx.fillStyle = shadeColor(pageHex, Math.min(1.06, light + 0.04));
        ctx.fill();
        ctx.strokeStyle = 'rgba(186, 162, 122, 0.25)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      } else if (wingFacingTop) {
        ctx.fillStyle = shadeColor(i === segs - 1 ? pageShadeHex : pageHex, light);
        ctx.fill();
        if (i >= 1 && i <= segs - 2) {
          ctx.strokeStyle = 'rgba(116, 98, 76, 0.16)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (const frac of [0.28, 0.5, 0.72]) {
            const lx0 = f0.x + (b0.x - f0.x) * frac;
            const ly0 = f0.y + (b0.y - f0.y) * frac;
            const lx1 = f1.x + (b1.x - f1.x) * frac;
            const ly1 = f1.y + (b1.y - f1.y) * frac;
            ctx.moveTo(lx0, ly0);
            ctx.lineTo(lx1, ly1);
          }
          ctx.stroke();
        }
        if (i === segs - 1) {
          ctx.strokeStyle = trimHex;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(f1.x, f1.y);
          ctx.lineTo(b1.x, b1.y);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = shadeColor(coverHex, light * 0.96);
        ctx.fill();
        ctx.strokeStyle = trimHex;
        ctx.lineWidth = i === segs - 1 ? 1.5 : 0.9;
        ctx.beginPath();
        ctx.moveTo(f0.x, f0.y);
        ctx.lineTo(f1.x, f1.y);
        if (i === segs - 1) {
          ctx.lineTo(b1.x, b1.y);
        }
        ctx.moveTo(b0.x, b0.y);
        ctx.lineTo(b1.x, b1.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  const drawSilkRibbon = (
    spineTail: Vec3,
    fwdDir: Vec3,
    sideDir: Vec3,
    upDir: Vec3,
    t: number,
    chord: number,
    ribbonHex: string,
    alpha: number
  ) => {
    const pts: Array<{ x: number; y: number }> = [];
    const len = chord * 1.15;
    for (let i = 0; i <= 7; i++) {
      const u = i / 7;
      const waveSide = Math.sin(t * 9.5 - u * 4.2) * 0.12 * u;
      const waveUp = Math.cos(t * 7.2 - u * 3.6) * 0.08 * u;
      const p: Vec3 = {
        x: spineTail.x - fwdDir.x * len * u + sideDir.x * waveSide + upDir.x * waveUp,
        y: spineTail.y - fwdDir.y * len * u + sideDir.y * waveSide + upDir.y * waveUp,
        z: spineTail.z - fwdDir.z * len * u + sideDir.z * waveSide + upDir.z * waveUp
      };
      const sp = project(p);
      if (sp) pts.push({ x: sp.x, y: sp.y });
    }
    if (pts.length < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha * 0.88;
    ctx.strokeStyle = ribbonHex;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    ctx.restore();
  };

  let lastEmitAt = 0;
  let firstFrameWall = 0;
  let prevTs = 0;
  let animTime = 0;
  let isExiting = false;
  let exitAt = 0;
  let exitDurationMs = FADE_OUT_MS;

  const startExit = (durationMs: number, atNow?: number) => {
    if (isExiting) return;
    isExiting = true;
    exitAt = atNow ?? performance.now();
    exitDurationMs = Math.max(1, durationMs);
  };

  const step = (now: number) => {
    if (!firstFrameWall) {
      firstFrameWall = now;
      prevTs = now;
    }
    const rawDt = Math.max(0.001, (now - prevTs) / 1000);
    prevTs = now;
    const wallSec = (now - firstFrameWall) / 1000;

    // Steady frame delta; gently catch up only if tab was paused or fallback frame lagged
    const gap = wallSec - animTime;
    const dt =
      gap > 0.2
        ? Math.min(0.05, Math.max(Math.min(0.04, rawDt), gap * 0.14))
        : Math.min(0.04, rawDt);
    animTime += dt;
    const t = animTime;
    const uiSec = Math.max(t, wallSec);

    const exitProgress = isExiting ? clamp01((now - exitAt) / exitDurationMs) : 0;

    // 1. Rich warm library morning-light background
    if (bgGrad) {
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);
    }

    const dawnGlowMix = isExiting ? clamp01(easeOutCubic(exitProgress) * 0.42) : 0;

    if (winGlowGrad) {
      ctx.save();
      ctx.globalAlpha = 0.52 + 0.48 * easeInOutCubic(clamp01(uiSec / 4.0));
      ctx.fillStyle = winGlowGrad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    const archFadeOut =
      (1 - easeInOutCubic(clamp01((uiSec - 3.2) / 1.25))) * Math.max(0, 1 - exitProgress * 2.2);
    const archBaseAlpha =
      (0.05 + 0.08 * easeInOutCubic(clamp01((uiSec - 0.5) / 2.2))) * archFadeOut;
    if (archBaseAlpha > 0.004) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 240, 204, ${archBaseAlpha})`;
      const archPositions = [-0.28, -0.095, 0.095, 0.28];
      const archW = Math.min(120, width * 0.088);
      const archH = Math.min(260, height * 0.34);
      const archY = height * 0.14;
      for (const offset of archPositions) {
        const ax = width * (0.5 + offset) - archW * 0.5;
        ctx.beginPath();
        ctx.moveTo(ax, archY + archH);
        ctx.lineTo(ax, archY + archW * 0.5);
        ctx.arc(ax + archW * 0.5, archY + archW * 0.5, archW * 0.5, Math.PI, 0, false);
        ctx.lineTo(ax + archW, archY + archH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beamPresence = clamp01(0.65 + t * 0.22) * (1 - exitProgress * 0.5);
    for (let i = 0; i < 3; i++) {
      const bx = width * (0.32 + i * 0.18);
      const bAlpha = (0.042 + 0.025 * Math.sin(t * 0.8 + i)) * beamPresence;
      ctx.fillStyle = `rgba(255, 228, 168, ${bAlpha})`;
      ctx.beginPath();
      ctx.moveTo(bx - 55, 0);
      ctx.lineTo(bx + 75, 0);
      ctx.lineTo(bx - width * 0.08 + 160, height);
      ctx.lineTo(bx - width * 0.08 - 110, height);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 2. Compute active book-birds and depth-sort back-to-front
    interface ActiveBirdRender {
      spec: BookBirdSpec;
      pos: Vec3;
      fwd: Vec3;
      side: Vec3;
      up: Vec3;
      phase: number;
      openFactor: number;
      alpha: number;
      depth: number;
    }

    const activeBirds: ActiveBirdRender[] = [];

    for (const spec of birds) {
      if (t < spec.delay) continue;
      const localT = t - spec.delay;

      let pos: Vec3;
      let vel: Vec3;
      let openFactor = 1;
      let alpha = spec.maxAlpha;
      let bankBlend = 1;

      if (spec.isHero) {
        const takeoffStart = 0.95;
        const takeoffEnd = 1.55;
        const takeoffBlend = easeInOutCubic(
          clamp01((localT - takeoffStart) / (takeoffEnd - takeoffStart))
        );

        const openEase = easeOutCubic(clamp01(localT / 0.85));
        openFactor = 0.34 + 0.66 * openEase;

        const posHover: Vec3 = {
          x: spec.startPos.x + Math.sin(localT * 2.1) * 0.04,
          y: spec.startPos.y + Math.sin(localT * 2.5) * 0.06 + openEase * 0.24,
          z: spec.startPos.z
        };
        const velHover: Vec3 = {
          x: 0.08 * Math.cos(localT * 1.6),
          y: 0.26 + 0.16 * openEase,
          z: -0.92
        };

        const flightDur = spec.duration - takeoffStart;
        const uRaw = clamp01((localT - takeoffStart) / flightDur);
        const u = 0.22 * uRaw + 0.78 * easeInOutCubic(uRaw);
        const p0Adj = { ...spec.startPos, y: spec.startPos.y + 0.24 };
        const posFlight = cubicBezier(p0Adj, spec.ctrl1, spec.ctrl2, spec.endPos, u);
        const velFlight = cubicBezierDeriv(p0Adj, spec.ctrl1, spec.ctrl2, spec.endPos, u);

        const phase = localT * spec.flapFreq * Math.PI * 2 + spec.phaseOffset;
        posFlight.y += -Math.cos(phase) * 0.07 * (1 - uRaw * 0.4);
        posFlight.x += Math.sin(localT * spec.swayFreq) * spec.swayAmp;

        pos = {
          x: lerpNum(posHover.x, posFlight.x, takeoffBlend),
          y: lerpNum(posHover.y, posFlight.y, takeoffBlend),
          z: lerpNum(posHover.z, posFlight.z, takeoffBlend)
        };
        vel = {
          x: lerpNum(velHover.x, velFlight.x, takeoffBlend),
          y: lerpNum(velHover.y, velFlight.y, takeoffBlend),
          z: lerpNum(velHover.z, velFlight.z, takeoffBlend)
        };
        bankBlend = takeoffBlend;

        const fadeIn = 0.55 + 0.45 * clamp01(localT / 0.32);
        const fadeOut = uRaw > 0.78 ? 1 - clamp01((uRaw - 0.78) / 0.22) : 1;
        alpha *= fadeIn * fadeOut;
      } else {
        const rawProgress = localT / spec.duration;
        if (rawProgress > 1) {
          if (!spec.idleOrbit) continue;
          const loopU = (localT % spec.duration) / spec.duration;
          const u = 0.18 * loopU + 0.82 * easeInOutCubic(loopU);
          pos = cubicBezier(spec.startPos, spec.ctrl1, spec.ctrl2, spec.endPos, u);
          vel = cubicBezierDeriv(spec.startPos, spec.ctrl1, spec.ctrl2, spec.endPos, u);
          alpha *= Math.sin(loopU * Math.PI) * 0.82;
        } else {
          const u = 0.18 * rawProgress + 0.82 * easeInOutCubic(rawProgress);
          pos = cubicBezier(spec.startPos, spec.ctrl1, spec.ctrl2, spec.endPos, u);
          vel = cubicBezierDeriv(spec.startPos, spec.ctrl1, spec.ctrl2, spec.endPos, u);
          pos.y += Math.sin(localT * spec.swayFreq + spec.phaseOffset) * spec.swayAmp;
          const fadeIn = clamp01(rawProgress / 0.14);
          const fadeOut = rawProgress > 0.74 ? 1 - clamp01((rawProgress - 0.74) / 0.26) : 1;
          alpha *= fadeIn * fadeOut;
        }
      }

      if (alpha <= 0.01) continue;

      const projCenter = project(pos);
      if (!projCenter) continue;

      let fwd = vecNorm(vel);
      const worldUp = { x: 0, y: 1, z: 0 };
      let side = vecCross(fwd, worldUp);
      if (Math.hypot(side.x, side.y, side.z) < 1e-4) {
        side = { x: 1, y: 0, z: 0 };
      } else {
        side = vecNorm(side);
      }
      let up = vecNorm(vecCross(side, fwd));

      const phase = localT * spec.flapFreq * Math.PI * 2 + spec.phaseOffset;
      const bankAngle =
        clamp01(Math.abs(vel.x) / 6) * -Math.sign(vel.x) * 0.38 * bankBlend;
      side = rotateAroundAxis(side, fwd, bankAngle);
      up = rotateAroundAxis(up, fwd, bankAngle);

      const pitchBob = -0.075 * Math.cos(phase) * openFactor;
      fwd = rotateAroundAxis(fwd, side, pitchBob);
      up = rotateAroundAxis(up, side, pitchBob);

      activeBirds.push({
        spec,
        pos,
        fwd,
        side,
        up,
        phase,
        openFactor,
        alpha,
        depth: projCenter.depth
      });
    }

    activeBirds.sort((a, b) => b.depth - a.depth);

    if (now - lastEmitAt > 44 && activeBirds.length > 0 && particles.length < 95) {
      lastEmitAt = now;
      for (const b of activeBirds) {
        if (!b.spec.isHero && b.depth > 9.5) continue;
        if (Math.random() > (b.spec.isHero ? 0.8 : 0.38)) continue;
        const sideSign = Math.random() > 0.5 ? 1 : -1;
        const span = b.spec.wingSpan * 0.85 * b.openFactor;
        particles.push({
          x: b.pos.x + b.side.x * span * sideSign + (Math.random() - 0.5) * 0.14,
          y: b.pos.y + b.side.y * span * sideSign + (Math.random() - 0.5) * 0.14,
          z: b.pos.z + b.side.z * span * sideSign,
          vx: (Math.random() - 0.5) * 0.24,
          vy: 0.14 + Math.random() * 0.28,
          size: b.spec.isHero ? 2.2 + Math.random() * 2.3 : 1.4 + Math.random() * 1.5,
          alpha: b.alpha * 0.82,
          life: 0,
          maxLife: 1.05 + Math.random() * 0.85,
          isMote: Math.random() > 0.65,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 3.4
        });
      }
    }

    // 3. Advance dust motes
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        if (!p.isMote && particles.length <= 50) {
          p.life = 0;
          p.x = (Math.random() - 0.5) * 14;
          p.y = -2.8;
          p.z = -5 + Math.random() * 10.5;
        } else {
          particles.splice(i, 1);
          continue;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.rot !== undefined && p.vrot !== undefined) {
        p.rot += p.vrot * dt;
      }
    }

    // 4. Draw birds + cached wingtip aura
    for (const b of activeBirds) {
      const { spec, pos, fwd, side, up, phase, openFactor, alpha } = b;

      if (spec.isHero) {
        const sp = project(pos);
        if (sp) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha;
          const auraR = Math.max(46, 150 * (sp.scale / 140));
          ctx.drawImage(auraSprite, sp.x - auraR, sp.y - auraR, auraR * 2, auraR * 2);
          ctx.restore();
        }
      }

      const spineTail: Vec3 = {
        x: pos.x - fwd.x * spec.chordLen * 0.44,
        y: pos.y - fwd.y * spec.chordLen * 0.44,
        z: pos.z - fwd.z * spec.chordLen * 0.44
      };
      drawSilkRibbon(spineTail, fwd, side, up, t, spec.chordLen, spec.ribbonHex, alpha * openFactor);

      for (const sideSign of [-1, 1]) {
        drawWingLayer(
          pos,
          side,
          up,
          fwd,
          spec.wingSpan,
          spec.chordLen,
          phase,
          spec.flapAmp,
          openFactor,
          sideSign,
          false,
          alpha,
          spec.coverHex,
          spec.pageHex,
          spec.pageShadeHex,
          spec.trimHex
        );

        const layers = spec.isHero ? 2 : 1;
        for (let l = 1; l <= layers; l++) {
          drawWingLayer(
            pos,
            side,
            up,
            fwd,
            spec.wingSpan,
            spec.chordLen,
            phase - l * 0.46,
            spec.flapAmp * (1 + l * 0.08),
            openFactor,
            sideSign,
            true,
            alpha * (0.76 - l * 0.2),
            spec.coverHex,
            spec.pageHex,
            spec.pageShadeHex,
            spec.trimHex
          );
        }
      }

      const spineF = project({
        x: pos.x + fwd.x * spec.chordLen * 0.5,
        y: pos.y + fwd.y * spec.chordLen * 0.5,
        z: pos.z + fwd.z * spec.chordLen * 0.5
      });
      const spineB = project({
        x: pos.x - fwd.x * spec.chordLen * 0.5,
        y: pos.y - fwd.y * spec.chordLen * 0.5,
        z: pos.z - fwd.z * spec.chordLen * 0.5
      });
      if (spineF && spineB) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = spec.trimHex;
        ctx.lineWidth = Math.max(1.4, Math.min(3.4, spineF.scale * 0.022));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(spineF.x, spineF.y);
        ctx.lineTo(spineB.x, spineB.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Render glowing dust & fluttering miniature page motes via cached sprite
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      const sp = project(p);
      if (!sp) continue;
      const lifeFrac = p.life / p.maxLife;
      const fade = Math.sin(lifeFrac * Math.PI);
      const a = p.alpha * fade;
      if (a <= 0.01) continue;

      if (p.isMote) {
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(p.rot || 0);
        ctx.globalAlpha = a * 0.72;
        ctx.fillStyle = '#fff3d2';
        const w = p.size * 2.2;
        const h = p.size * 1.25;
        ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
        ctx.restore();
      } else {
        const r = p.size * Math.max(0.55, Math.min(2.1, sp.scale / 110)) * 2.8;
        ctx.globalAlpha = a;
        ctx.drawImage(dustSprite, sp.x - r, sp.y - r, r * 2, r * 2);
      }
    }
    ctx.restore();

    // 6. Soft sunlit morning veil strictly during exit crossfade into the 3D reading hall
    if (dawnGlowMix > 0.004) {
      ctx.fillStyle = `rgba(242, 234, 216, ${dawnGlowMix * 0.48})`;
      ctx.fillRect(0, 0, width, height);
    }
  };

  return {
    resize,
    startExit,
    step,
    dispose: () => {
      bgGrad = null;
      winGlowGrad = null;
    }
  };
}
