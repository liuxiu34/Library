import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createSplashRenderer,
  FADE_OUT_MS,
  MAX_WAIT_MS,
  MIN_SPLASH_MS,
  SKIP_FADE_OUT_MS,
  type SplashRendererHandle
} from './splashCanvasRenderer';
import type { SplashWorkerMessage, SplashWorkerOutMessage } from './splashWorker';

interface LibrarySplashOverlayProps {
  pendingCount: number;
  totalCount: number;
  onVisualReady?: () => void;
  onExitStart?: () => void;
  onComplete: () => void;
}

const createHtmlSurface = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

export const LibrarySplashOverlay: React.FC<LibrarySplashOverlayProps> = ({
  pendingCount,
  totalCount,
  onVisualReady,
  onExitStart,
  onComplete
}) => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const titleStageRef = useRef<HTMLDivElement | null>(null);
  const subtitleRef = useRef<HTMLParagraphElement | null>(null);
  const tagLineRef = useRef<HTMLDivElement | null>(null);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);

  const [isExiting, setIsExiting] = useState(false);
  const [exitDurationMs, setExitDurationMs] = useState(FADE_OUT_MS);
  const [skipReady, setSkipReady] = useState(false);

  const pendingRef = useRef(pendingCount);
  pendingRef.current = pendingCount;

  const hasQueuedRef = useRef(totalCount > 0);
  const maxTotalRef = useRef(totalCount);
  if (totalCount > 0) {
    hasQueuedRef.current = true;
    if (totalCount > maxTotalRef.current) {
      maxTotalRef.current = totalCount;
    }
  }

  const mountedAtRef = useRef<number>(performance.now());
  const minReachedRef = useRef(false);
  const exitingRef = useRef(false);
  const completedRef = useRef(false);
  const notifyExitRendererRef = useRef<((dur: number) => void) | null>(null);

  const onVisualReadyRef = useRef(onVisualReady);
  onVisualReadyRef.current = onVisualReady;
  const onExitStartRef = useRef(onExitStart);
  onExitStartRef.current = onExitStart;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const triggerExit = useCallback((fast = false) => {
    if (exitingRef.current || completedRef.current) return;
    const dur = fast ? SKIP_FADE_OUT_MS : FADE_OUT_MS;
    exitingRef.current = true;
    setExitDurationMs(dur);
    setIsExiting(true);
    notifyExitRendererRef.current?.(dur);
    onExitStartRef.current?.();
    window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    }, dur);
  }, []);

  // OffscreenCanvas Worker playback + synchronized WAAPI typography & exit timeline
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    let worker: Worker | null = null;
    let fallbackRenderer: SplashRendererHandle | null = null;
    let fallbackRaf = 0;
    let activeCanvas: HTMLCanvasElement | null = null;

    let timelineStarted = false;
    const anims: Animation[] = [];
    const timers: number[] = [];

    const runWaapi = (
      el: HTMLElement | null,
      keyframes: Keyframe[],
      options: KeyframeAnimationOptions
    ) => {
      if (!el || typeof el.animate !== 'function') return false;
      anims.push(el.animate(keyframes, { ...options, fill: 'forwards' }));
      return true;
    };

    const beginTimeline = () => {
      if (disposed || timelineStarted) return;
      timelineStarted = true;
      mountedAtRef.current = performance.now();
      minReachedRef.current = false;
      onVisualReadyRef.current?.();

      const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
      const titleOk = runWaapi(
        titleStageRef.current,
        [
          { opacity: 0.001, transform: 'translate3d(0, 16px, 0) scale(0.97)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
        ],
        { delay: 3250, duration: 850, easing }
      );
      const subOk = runWaapi(
        subtitleRef.current,
        [
          { opacity: 0.001, transform: 'translate3d(0, 8px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' }
        ],
        { delay: 3750, duration: 750, easing }
      );
      const tagOk = runWaapi(
        tagLineRef.current,
        [{ opacity: 0.001 }, { opacity: 0.85 }],
        { delay: 3750, duration: 750, easing }
      );

      if (!titleOk || !subOk || !tagOk) {
        timers.push(
          window.setTimeout(() => {
            if (titleStageRef.current) {
              titleStageRef.current.style.opacity = '1';
              titleStageRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
            }
            if (subtitleRef.current) {
              subtitleRef.current.style.opacity = '1';
              subtitleRef.current.style.transform = 'translate3d(0, 0, 0)';
            }
            if (tagLineRef.current) {
              tagLineRef.current.style.opacity = '0.85';
            }
          }, 3500)
        );
      }

      timers.push(
        window.setTimeout(() => {
          minReachedRef.current = true;
          if (hasQueuedRef.current && pendingRef.current === 0) {
            triggerExit(false);
          }
        }, MIN_SPLASH_MS)
      );
    };

    const skipOk = runWaapi(
      skipBtnRef.current,
      [{ opacity: 0 }, { opacity: 0.9 }],
      { delay: 650, duration: 350, easing: 'ease' }
    );
    timers.push(
      window.setTimeout(() => {
        if (!exitingRef.current) {
          if (!skipOk && skipBtnRef.current) skipBtnRef.current.style.opacity = '0.9';
          setSkipReady(true);
        }
      }, 650)
    );
    timers.push(
      window.setTimeout(() => {
        beginTimeline();
      }, 1000)
    );
    timers.push(
      window.setTimeout(() => {
        triggerExit(false);
      }, MAX_WAIT_MS)
    );

    const getViewport = () => ({
      width: Math.max(1, window.innerWidth),
      height: Math.max(1, window.innerHeight),
      dpr: Math.min(window.devicePixelRatio || 1, 1.5)
    });

    const mountFreshCanvas = () => {
      if (activeCanvas && activeCanvas.parentElement === host) {
        host.removeChild(activeCanvas);
      }
      const { width, height, dpr } = getViewport();
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      host.appendChild(canvas);
      activeCanvas = canvas;
      return { canvas, width, height, dpr };
    };

    const startFallback = () => {
      if (disposed) return;
      if (worker) {
        worker.terminate();
        worker = null;
      }
      const { canvas, width, height, dpr } = mountFreshCanvas();
      fallbackRenderer = createSplashRenderer(canvas, createHtmlSurface);
      fallbackRenderer.resize(width, height, dpr);
      fallbackRenderer.step(performance.now());
      beginTimeline();
      if (exitingRef.current) {
        fallbackRenderer.startExit(FADE_OUT_MS);
      }
      notifyExitRendererRef.current = (dur) => {
        fallbackRenderer?.startExit(dur);
      };
      const tick = (now: number) => {
        if (disposed || !fallbackRenderer) return;
        fallbackRenderer.step(now);
        fallbackRaf = requestAnimationFrame(tick);
      };
      fallbackRaf = requestAnimationFrame(tick);
    };

    const { canvas, width, height, dpr } = mountFreshCanvas();
    const supportsOffscreenWorker =
      typeof Worker !== 'undefined' && typeof canvas.transferControlToOffscreen === 'function';

    if (supportsOffscreenWorker) {
      try {
        const offscreen = canvas.transferControlToOffscreen();
        const w = new Worker(new URL('./splashWorker.ts', import.meta.url), { type: 'module' });
        worker = w;
        w.onmessage = (ev: MessageEvent<SplashWorkerOutMessage>) => {
          if (ev.data?.type === 'started') {
            beginTimeline();
          }
        };
        const initMsg: SplashWorkerMessage = {
          type: 'init',
          canvas: offscreen,
          width,
          height,
          dpr
        };
        w.postMessage(initMsg, [offscreen]);
        w.onerror = () => {
          if (!disposed) {
            startFallback();
          }
        };
        notifyExitRendererRef.current = (dur) => {
          const msg: SplashWorkerMessage = { type: 'startExit', durationMs: dur };
          worker?.postMessage(msg);
        };
      } catch {
        startFallback();
      }
    } else {
      startFallback();
    }

    const onResize = () => {
      const next = getViewport();
      if (worker) {
        const msg: SplashWorkerMessage = {
          type: 'resize',
          width: next.width,
          height: next.height,
          dpr: next.dpr
        };
        worker.postMessage(msg);
      } else if (fallbackRenderer) {
        fallbackRenderer.resize(next.width, next.height, next.dpr);
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      notifyExitRendererRef.current = null;
      window.removeEventListener('resize', onResize);
      for (const a of anims) a.cancel();
      for (const t of timers) window.clearTimeout(t);
      if (fallbackRaf) cancelAnimationFrame(fallbackRaf);
      fallbackRenderer?.dispose();
      fallbackRenderer = null;
      if (worker) {
        const disposeMsg: SplashWorkerMessage = { type: 'dispose' };
        worker.postMessage(disposeMsg);
        worker.terminate();
        worker = null;
      }
      if (activeCanvas && activeCanvas.parentElement === host) {
        host.removeChild(activeCanvas);
      }
      activeCanvas = null;
    };
  }, [triggerExit]);

  useEffect(() => {
    if (hasQueuedRef.current && pendingCount === 0 && minReachedRef.current) {
      triggerExit(false);
    }
  }, [pendingCount, triggerExit]);

  const hasQueued = hasQueuedRef.current;
  const maxTotal = Math.max(1, maxTotalRef.current);
  const loadedCount = hasQueued ? Math.max(0, maxTotal - pendingCount) : 0;
  const isReady = hasQueued && pendingCount === 0;

  return (
    <div
      style={{
        ...styles.root,
        opacity: isExiting ? 0 : 1,
        transform: isExiting ? 'scale(1.028)' : 'scale(1)',
        transition: `opacity ${exitDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${exitDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        pointerEvents: isExiting ? 'none' : 'auto'
      }}
      aria-label="静阅云馆开屏动画"
    >
      <div ref={canvasHostRef} style={styles.canvasHost} />

      {/* Act III Poetic Brand Typography Reveal (compositor-thread WAAPI, pre-rasterized at mount) */}
      <div
        ref={titleStageRef}
        style={{
          ...styles.centerStage,
          opacity: 0.001,
          transform: 'translate3d(0, 16px, 0) scale(0.97)'
        }}
      >
        {/* Minimalist Flying-Book Crest */}
        <svg
          width="54"
          height="32"
          viewBox="0 0 54 32"
          fill="none"
          style={{ marginBottom: 14, opacity: 0.92 }}
          aria-hidden="true"
        >
          <path
            d="M27 25C20 18 11 16 3 19C7 11 16 7 27 14C38 7 47 11 51 19C43 16 34 18 27 25Z"
            stroke="#f0cb7f"
            strokeWidth="1.6"
            strokeLinejoin="round"
            fill="rgba(252, 245, 230, 0.12)"
          />
          <path
            d="M27 14V26"
            stroke="#f0cb7f"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M12 11C17 9 22 10 27 14C32 10 37 9 42 11"
            stroke="rgba(255, 243, 214, 0.65)"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </svg>

        <h1 style={styles.title}>静阅云馆</h1>

        <p ref={subtitleRef} style={{ ...styles.subtitle, opacity: 0.001 }}>
          择一静席 · 万卷化翼同行
        </p>

        <div ref={tagLineRef} style={{ ...styles.tagLine, opacity: 0.001 }}>
          LOCAL-FIRST · 3D 沉浸式共读阅览室
        </div>
      </div>

      {/* Bottom Discrete Status & Skip Action */}
      <div
        style={{
          ...styles.bottomBar,
          opacity: isExiting ? 0 : 1,
          transition: 'opacity 320ms ease'
        }}
      >
        <div style={styles.statusPill}>
          <span
            style={{
              ...styles.statusDot,
              background: isReady ? '#6ee7b7' : '#f3c669',
              boxShadow: isReady
                ? '0 0 10px rgba(110, 231, 183, 0.7)'
                : '0 0 8px rgba(243, 198, 105, 0.6)'
            }}
          />
          <span>
            {!hasQueued
              ? '正在唤醒馆内光影与书架…'
              : isReady
                ? '馆内光影与书友已全部就位，即将推门入馆…'
                : `书友正在陆续落座，布置光影书桌（${loadedCount}/${maxTotal}）…`}
          </span>
        </div>

        <button
          ref={skipBtnRef}
          type="button"
          onClick={() => triggerExit(true)}
          style={{
            ...styles.skipBtn,
            pointerEvents: skipReady && !isExiting ? 'auto' : 'none'
          }}
        >
          跳过开屏 →
        </button>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  root: {
    position: 'fixed',
    inset: 0,
    zIndex: 80,
    overflow: 'hidden',
    background:
      'radial-gradient(circle at 50% 28%, rgba(235, 198, 130, 0.24) 0%, rgba(30, 66, 52, 0.96) 48%, #122c22 100%)',
    willChange: 'opacity, transform'
  },
  canvasHost: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none'
  },
  centerStage: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 24,
    pointerEvents: 'none',
    textAlign: 'center',
    contain: 'layout style paint',
    backfaceVisibility: 'hidden',
    willChange: 'opacity, transform'
  },
  title: {
    margin: 0,
    fontSize: 'clamp(34px, 4.6vw, 54px)',
    fontWeight: 700,
    letterSpacing: '0.18em',
    color: '#fbf5e8',
    fontFamily: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", Georgia, serif',
    textShadow: '0 6px 32px rgba(0, 0, 0, 0.42), 0 0 24px rgba(240, 203, 127, 0.28)'
  },
  subtitle: {
    margin: '12px 0 0',
    fontSize: 'clamp(14px, 1.7vw, 18px)',
    fontWeight: 500,
    letterSpacing: '0.24em',
    color: '#eed7a8',
    textShadow: '0 2px 14px rgba(0, 0, 0, 0.45)',
    willChange: 'opacity, transform'
  },
  tagLine: {
    marginTop: 14,
    fontSize: 11.5,
    letterSpacing: '0.22em',
    color: 'rgba(245, 236, 217, 0.72)'
  },
  bottomBar: {
    position: 'fixed',
    left: 24,
    right: 24,
    bottom: 24,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    pointerEvents: 'none'
  },
  statusPill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 9,
    padding: '8px 15px',
    borderRadius: 999,
    background: 'rgba(14, 32, 25, 0.84)',
    border: '1px solid rgba(240, 203, 127, 0.24)',
    color: '#efe7d6',
    fontSize: 12.5,
    fontWeight: 500,
    letterSpacing: '0.02em',
    contain: 'layout style paint'
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    flexShrink: 0,
    transition: 'background 0.35s ease, box-shadow 0.35s ease'
  },
  skipBtn: {
    padding: '8px 15px',
    borderRadius: 999,
    border: '1px solid rgba(255, 245, 224, 0.28)',
    background: 'rgba(30, 56, 44, 0.78)',
    color: '#f8f2e4',
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
    opacity: 0,
    transition: 'background 0.2s ease'
  }
};
