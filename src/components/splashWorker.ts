import { createSplashRenderer, type SplashRendererHandle } from './splashCanvasRenderer';

export type SplashWorkerMessage =
  | { type: 'init'; canvas: OffscreenCanvas; width: number; height: number; dpr: number }
  | { type: 'resize'; width: number; height: number; dpr: number }
  | { type: 'startExit'; durationMs: number }
  | { type: 'dispose' };

export type SplashWorkerOutMessage = { type: 'started' };

interface WorkerGlobalLike {
  onmessage: ((ev: MessageEvent<SplashWorkerMessage>) => void) | null;
  postMessage: (msg: SplashWorkerOutMessage) => void;
  requestAnimationFrame?: (cb: FrameRequestCallback) => number;
  cancelAnimationFrame?: (id: number) => void;
}

const workerScope = globalThis as unknown as WorkerGlobalLike;

let renderer: SplashRendererHandle | null = null;
let rafId = 0;
let isTimeoutRaf = false;
let running = false;

const scheduleNext = (cb: (now: number) => void) => {
  if (typeof workerScope.requestAnimationFrame === 'function') {
    isTimeoutRaf = false;
    rafId = workerScope.requestAnimationFrame(cb);
  } else {
    isTimeoutRaf = true;
    rafId = setTimeout(() => cb(performance.now()), 16) as unknown as number;
  }
};

const stopLoop = () => {
  running = false;
  if (!rafId) return;
  if (isTimeoutRaf) {
    clearTimeout(rafId);
  } else if (typeof workerScope.cancelAnimationFrame === 'function') {
    workerScope.cancelAnimationFrame(rafId);
  }
  rafId = 0;
};

const loop = (now: number) => {
  if (!running || !renderer) return;
  renderer.step(now);
  scheduleNext(loop);
};

workerScope.onmessage = (ev: MessageEvent<SplashWorkerMessage>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    stopLoop();
    renderer?.dispose();
    renderer = createSplashRenderer(msg.canvas, (w, h) => new OffscreenCanvas(w, h));
    renderer.resize(msg.width, msg.height, msg.dpr);
    running = true;
    renderer.step(performance.now());
    workerScope.postMessage({ type: 'started' });
    scheduleNext(loop);
  } else if (msg.type === 'resize') {
    renderer?.resize(msg.width, msg.height, msg.dpr);
  } else if (msg.type === 'startExit') {
    renderer?.startExit(msg.durationMs, performance.now());
  } else if (msg.type === 'dispose') {
    stopLoop();
    renderer?.dispose();
    renderer = null;
  }
};
