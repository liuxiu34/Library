import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BOT_TEMPLATES,
  ENTRANCE_SPAWN,
  LIBRARY_BAY_LAYOUTS,
  ROOM_BOUNDS,
  ROOM_COLLIDERS,
  SEAT_LAYOUTS
} from '../data/presets';
import type {
  AvatarConfig,
  BoxCollider,
  CameraMode,
  HudSnapshot,
  ReaderPeer,
  SeatLayout,
  SeatRuntimeState,
  ShelfBookHitInfo
} from '../types/room';
import {
  animateAvatarRig,
  applyAvatarCustomization,
  createAvatarRig,
  disposeAvatarRig,
  preloadAvatarAssets,
  updateAvatarNameplate,
  type AvatarRig
} from './avatarBuilder';
import { buildReadingRoom, updateSeatVisual, type RoomVisuals } from './roomBuilder';
import {
  animateDeskBookRig,
  createDeskBookRig,
  DEFAULT_DESK_BOOK_TILT_DEG,
  disposeDeskBookRig,
  getDeskBookCenterLocal,
  setDeskBookTilt,
  updateDeskBookContent,
  type DeskBookContentState,
  type DeskBookRig
} from './deskBookBuilder';

interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onSeatClick: (seatId: string) => void;
  onPeerClick: (peer: ReaderPeer) => void;
  onCameraModeChange: (mode: CameraMode) => void;
  onDeskBookAction?: (action: 'prev' | 'next') => void;
  onCatalogTerminalClick?: () => void;
  onShelfBookClick?: (book: ShelfBookHitInfo) => void;
}

interface EngineOptions {
  startPausedForSplash?: boolean;
}

function nextEngineFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' && !document.hidden) {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

interface InternalBot {
  peer: ReaderPeer;
  rig: AvatarRig;
  phase: 'reading' | 'walking-break' | 'walking-to-seat';
  breakTimer: number;
  waypoints: Array<{ x: number; z: number }>;
  targetSeatId: string;
}

interface RemotePeerEntry {
  peer: ReaderPeer;
  rig: AvatarRig;
  targetX: number;
  targetZ: number;
  targetYaw: number;
}

// Clear aisle waypoints around the two central tables, window desks, and two-row stack corridors
const AISLE_NODES: Array<{ x: number; z: number }> = [
  { x: 0, z: 6.8 },     // 0: entrance hall
  { x: 0, z: 2.5 },     // 1: center south cross
  { x: 0, z: -0.6 },    // 2: center aisle between tables
  { x: 0, z: -3.6 },    // 3: center north cross
  { x: -4.2, z: 2.5 },  // 4: south of left table
  { x: 4.2, z: 2.5 },   // 5: south of right table
  { x: -4.2, z: -3.6 }, // 6: north of left table
  { x: 4.2, z: -3.6 },  // 7: north of right table
  { x: -8.2, z: 7.0 },  // 8: west-inner south cross
  { x: -8.2, z: 2.5 },  // 9: west hall south
  { x: -8.2, z: -0.6 }, // 10: west hall mid
  { x: -8.2, z: -3.6 }, // 11: west hall north
  { x: -8.2, z: -8.35 },// 12: west-inner north cross
  { x: 8.2, z: 7.0 },   // 13: east-inner south cross
  { x: 8.2, z: 2.5 },   // 14: east hall south
  { x: 8.2, z: -0.6 },  // 15: east hall mid
  { x: 8.2, z: -3.6 },  // 16: east hall north
  { x: 8.2, z: -8.35 }, // 17: east-inner north cross
  { x: -12.55, z: 7.0 }, // 18: west stack south mouth
  { x: -12.55, z: 2.5 }, // 19: west stack south
  { x: -12.55, z: -0.6 },// 20: west stack mid
  { x: -12.55, z: -3.6 },// 21: west stack north
  { x: -12.55, z: -8.35},// 22: west stack north mouth
  { x: 12.55, z: 7.0 },  // 23: east stack south mouth
  { x: 12.55, z: 2.5 },  // 24: east stack south
  { x: 12.55, z: -0.6 }, // 25: east stack mid
  { x: 12.55, z: -3.6 }, // 26: east stack north
  { x: 12.55, z: -8.35 } // 27: east stack north mouth
];

function segmentIntersectsBox(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: BoxCollider,
  pad: number
): boolean {
  const minX = box.minX - pad;
  const maxX = box.maxX + pad;
  const minZ = box.minZ - pad;
  const maxZ = box.maxZ + pad;

  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;

  const checks: Array<[number, number]> = [
    [-dx, ax - minX],
    [dx, maxX - ax],
    [-dz, az - minZ],
    [dz, maxZ - az]
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-6) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function isLineClear(ax: number, az: number, bx: number, bz: number, pad = 0.34): boolean {
  for (const box of ROOM_COLLIDERS) {
    if (segmentIntersectsBox(ax, az, bx, bz, box, pad)) return false;
  }
  return true;
}

function findAislePath(
  startX: number,
  startZ: number,
  endX: number,
  endZ: number
): Array<{ x: number; z: number }> {
  if (isLineClear(startX, startZ, endX, endZ, 0.32)) {
    return [{ x: endX, z: endZ }];
  }

  // Dijkstra over AISLE_NODES + start (idx N) + end (idx N+1)
  const pts = [...AISLE_NODES, { x: startX, z: startZ }, { x: endX, z: endZ }];
  const startIdx = AISLE_NODES.length;
  const endIdx = AISLE_NODES.length + 1;
  const n = pts.length;

  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const used = new Array<boolean>(n).fill(false);
  dist[startIdx] = 0;

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    for (let i = 0; i < n; i++) {
      if (!used[i] && (u === -1 || dist[i] < dist[u])) u = i;
    }
    if (u === -1 || dist[u] === Infinity || u === endIdx) break;
    used[u] = true;

    for (let v = 0; v < n; v++) {
      if (used[v] || u === v) continue;
      if (isLineClear(pts[u].x, pts[u].z, pts[v].x, pts[v].z, 0.3)) {
        const d = Math.hypot(pts[v].x - pts[u].x, pts[v].z - pts[u].z);
        if (dist[u] + d < dist[v]) {
          dist[v] = dist[u] + d;
          prev[v] = u;
        }
      }
    }
  }

  if (prev[endIdx] === -1) {
    return [{ x: 0, z: 2.5 }, { x: endX, z: endZ }];
  }

  const path: Array<{ x: number; z: number }> = [];
  let cur = endIdx;
  while (cur !== startIdx && cur !== -1) {
    path.push(pts[cur]);
    cur = prev[cur];
  }
  path.reverse();
  return path;
}

function resolveMovementCollision(x: number, z: number, radius = 0.36): { x: number; z: number } {
  let nx = THREE.MathUtils.clamp(x, ROOM_BOUNDS.minX + radius, ROOM_BOUNDS.maxX - radius);
  let nz = THREE.MathUtils.clamp(z, ROOM_BOUNDS.minZ + radius, ROOM_BOUNDS.maxZ - radius);

  for (const box of ROOM_COLLIDERS) {
    const closestX = THREE.MathUtils.clamp(nx, box.minX, box.maxX);
    const closestZ = THREE.MathUtils.clamp(nz, box.minZ, box.maxZ);
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        const push = radius - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        // Inside box center fallback: push out along nearest edge
        const leftPen = Math.abs(nx - box.minX);
        const rightPen = Math.abs(box.maxX - nx);
        const topPen = Math.abs(nz - box.minZ);
        const botPen = Math.abs(box.maxZ - nz);
        const minPen = Math.min(leftPen, rightPen, topPen, botPen);
        if (minPen === leftPen) nx = box.minX - radius;
        else if (minPen === rightPen) nx = box.maxX + radius;
        else if (minPen === topPen) nz = box.minZ - radius;
        else nz = box.maxZ + radius;
      }
    }
  }

  return { x: nx, z: nz };
}

function shortestAngleDiff(current: number, target: number): number {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export class ReadingRoomEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer | null = null;
  private roomVisuals: RoomVisuals | null = null;

  private selfPeer: ReaderPeer;
  private selfRig: AvatarRig | null = null;

  private bots: InternalBot[] = [];
  private botsEnabled = true;
  private remotePeers = new Map<string, RemotePeerEntry>();
  private pendingRemotePeers = new Map<string, ReaderPeer>();

  // Camera & Input state
  private cameraMode: CameraMode = 'overview';
  private preferredWalkMode: 'third-person' | 'first-person' = 'third-person';
  private preDeskCameraMode: 'overview' | 'third-person' | 'first-person' = 'third-person';
  private camYaw = Math.PI; // Look toward north (-Z)
  private camPitch = -0.14;
  private thirdPersonDist = 3.8;
  private overviewYaw = 0;
  private overviewPitch = 0.33;
  private overviewDist = 11.2;
  private shelfZoomBoost = 1;
  private lastNearBookshelf = false;
  private deskDistance = 0.72;
  private deskBookScale = 1.06;
  private deskBookTiltDeg = DEFAULT_DESK_BOOK_TILT_DEG;
  private deskLookYaw = 0;
  private deskLookPitch = 0;
  private smoothCamPos = new THREE.Vector3(0, 4.18, 8.59);
  private smoothCamLook = new THREE.Vector3(0, 0.55, -2.0);
  private deskBookRig: DeskBookRig | null = null;

  private keysPressed = new Set<string>();
  private isDragging = false;
  private dragMoved = 0;
  private dragButton = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerLocked = false;

  // Autopilot walk-to-seat & shelf-guide state
  private autoWaypoints: Array<{ x: number; z: number }> = [];
  private autoSeatTarget: SeatLayout | null = null;
  private autoShelfTarget: {
    x: number;
    z: number;
    lookAtX: number;
    lookAtZ: number;
    bayId: string;
  } | null = null;
  private hoveredSeatId: string | null = null;
  private hoveredTerminal = false;
  private hoveredShelfBook: ShelfBookHitInfo | null = null;
  private pendingShelfCatalog: ShelfBookHitInfo[] | null = null;
  private highlightedBayId: string | null = null;
  private selectedPeerId: string | null = null;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private animFrameId = 0;
  private initTimer = 0;
  private lastTickTime = 0;
  private elapsedTime = 0;
  private hudEmitAccum = 0;
  private selfSpeed = 0;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private splashSuspended = false;
  private entranceGlide = 1;
  private entranceGlideActive = false;
  private shadowFrameTick = 0;
  private sceneReady = false;
  private disposed = false;
  private splashReadyResolve: (() => void) | null = null;
  private splashReadyPromise: Promise<void>;
  private sceneReadyResolve: (() => void) | null = null;
  private sceneReadyPromise: Promise<void>;
  private precompiledKeys = new Set<string>();
  private compileChain: Promise<void> = Promise.resolve();

  // Reusable scratch vectors for per-frame camera updates (avoids GC churn)
  private tmpCamTargetPos = new THREE.Vector3();
  private tmpCamTargetLook = new THREE.Vector3();
  private tmpAnchor = new THREE.Vector3();
  private tmpDirToCam = new THREE.Vector3();
  private tmpRayDir = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialSelf: { id: string; name: string; avatar: AvatarConfig },
    callbacks: EngineCallbacks,
    options: EngineOptions = {}
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.splashSuspended = Boolean(options.startPausedForSplash);
    this.entranceGlide = this.splashSuspended ? 0 : 1;
    if (this.splashSuspended) {
      this.splashReadyPromise = new Promise<void>((resolve) => {
        this.splashReadyResolve = resolve;
      });
    } else {
      this.splashReadyPromise = Promise.resolve();
    }
    this.sceneReadyPromise = new Promise<void>((resolve) => {
      this.sceneReadyResolve = resolve;
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dce8ee');
    this.scene.fog = new THREE.Fog('#e6e2d8', 22, 46);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.08, 90);

    this.selfPeer = {
      id: initialSelf.id,
      name: initialSelf.name,
      isBot: false,
      avatar: { ...initialSelf.avatar },
      x: ENTRANCE_SPAWN.x,
      y: 0,
      z: ENTRANCE_SPAWN.z,
      yaw: ENTRANCE_SPAWN.yaw,
      seatId: null,
      isSitting: false,
      isReading: false,
      bookTitle: null,
      bookColor: null,
      remainingSeconds: 0,
      sessionTotalSeconds: 0
    };

    // Defer heavy WebGL context, PMREM, room geometry, and VRM queuing by 1 tick so React StrictMode
    // immediate unmount-remount cancels cleanly without double-compiling WebGL or duplicating VRM jobs.
    this.initTimer = window.setTimeout(() => {
      this.initTimer = 0;
      void this.initializeSceneAsync();
    }, 0);
  }

  public notifySplashReady(): void {
    this.splashReadyResolve?.();
    this.splashReadyResolve = null;
  }

  private async initializeSceneAsync(): Promise<void> {
    if (this.disposed) return;

    // Immediately kick off network fetches for all avatar models & shared animations in parallel,
    // and wait briefly for the splash OffscreenCanvas Worker to paint frame 0 before WebGL touches the GPU process.
    // Wait briefly for the splash OffscreenCanvas Worker to fetch & paint frame 0 before
    // saturating HTTP connections with 12MB of VRM fetches or touching the WebGL GPU process.
    await Promise.race([
      this.splashReadyPromise,
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 750);
      })
    ]);
    if (this.disposed) return;

    preloadAvatarAssets([this.selfPeer.avatar, ...BOT_TEMPLATES.map((tpl) => tpl.avatar)]);

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.renderer = renderer;
    this.container.appendChild(renderer.domElement);

    this.setupLighting();
    this.bindEvents();
    this.snapCameraImmediate();

    let warmedSkinnedShadow = false;
    const precompileRig = async (rig: AvatarRig) => {
      await this.sceneReadyPromise;
      if (this.disposed || !this.renderer) return;
      await this.precompileObject(rig.root);
      if (this.disposed || !this.renderer || !this.splashSuspended) return;
      // Warm up the shared skinned shadow depth shader & first avatar draw pass once behind the opaque splash
      // instead of triggering a 1024x1024 shadow pass for every single character.
      if (!warmedSkinnedShadow) {
        warmedSkinnedShadow = true;
        await nextEngineFrame();
        if (this.disposed || !this.renderer || !this.splashSuspended) return;
        const prevVisible = rig.modelHolder.visible;
        rig.modelHolder.visible = true;
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.renderer.setViewport(0, 0, 16, 16);
        this.renderer.setScissor(0, 0, 16, 16);
        this.renderer.setScissorTest(true);
        this.renderer.shadowMap.needsUpdate = true;
        this.renderer.render(this.scene, this.camera);
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, w, h);
        rig.modelHolder.visible = prevVisible;
      }
    };

    // Start avatar parsing/retargeting immediately (before PMREM & room shaders) so 0/6 -> 6/6 finishes early
    this.selfRig = createAvatarRig(this.selfPeer.avatar, this.selfPeer.name, 0, {
      showNameplate: false,
      onBeforeReveal: precompileRig
    });
    this.selfRig.root.position.set(this.selfPeer.x, 0, this.selfPeer.z);
    this.selfRig.root.rotation.y = this.selfPeer.yaw;
    this.selfRig.root.visible = this.cameraMode !== 'first-person' && this.cameraMode !== 'desk-reading';
    this.scene.add(this.selfRig.root);

    this.initBots(precompileRig);

    for (const peer of this.pendingRemotePeers.values()) {
      this.upsertRemotePeer(peer);
    }
    this.pendingRemotePeers.clear();

    await nextEngineFrame();
    if (this.disposed) return;

    // Physically based IBL reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.62;
    roomEnv.dispose();
    pmrem.dispose();

    await nextEngineFrame();
    if (this.disposed) return;

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    this.roomVisuals = buildReadingRoom(maxAniso);
    if (this.pendingShelfCatalog) {
      this.roomVisuals.updateShelfCatalog(this.pendingShelfCatalog);
    }
    this.scene.add(this.roomVisuals.group);

    this.deskBookRig = createDeskBookRig(maxAniso);
    this.deskBookRig.root.scale.setScalar(this.deskBookScale);
    setDeskBookTilt(this.deskBookRig, this.deskBookTiltDeg);
    this.scene.add(this.deskBookRig.root);

    this.sceneReady = true;
    this.updateSeatVisuals();
    this.snapCameraImmediate();
    this.emitHud();
    this.startLoop();

    // Release avatar GPU precompilation immediately so room & character shaders compile in parallel
    this.sceneReadyResolve?.();
    this.sceneReadyResolve = null;

    await this.precompileObject(this.scene);
    if (this.disposed) return;

    // Warm up 1 initial render pass behind the opaque splash using a 16x16 scissor
    if (this.splashSuspended) {
      const initW = this.container.clientWidth || window.innerWidth;
      const initH = this.container.clientHeight || window.innerHeight;
      renderer.setViewport(0, 0, 16, 16);
      renderer.setScissor(0, 0, 16, 16);
      renderer.setScissorTest(true);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(this.scene, this.camera);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, initW, initH);
    }
  }

  private async precompileObject(object: THREE.Object3D): Promise<void> {
    if (this.disposed || !this.renderer) return;
    // Deduplicate across the whole engine session and serialize compileAsync one target per ~28ms
    // so room + 6 avatars never burst-compile shaders in the same frame while the splash plays.
    const targets: THREE.Object3D[] = [];
    object.traverse((child) => {
      if (!child.visible) return;
      const asMesh = child as THREE.Mesh;
      if (
        !(
          asMesh.isMesh ||
          (child as THREE.Points).isPoints ||
          (child as THREE.Line).isLine ||
          (child as THREE.Sprite).isSprite
        )
      ) {
        return;
      }
      const mat = asMesh.material;
      if (!mat) return;
      const meshKind = (child as THREE.InstancedMesh).isInstancedMesh
        ? 'I'
        : (child as THREE.SkinnedMesh).isSkinnedMesh
          ? 'S'
          : 'M';
      const mats = Array.isArray(mat) ? mat : [mat];
      let hasNew = false;
      for (const m of mats) {
        if (!m) continue;
        const key = `${m.id}:${meshKind}`;
        if (!this.precompiledKeys.has(key)) {
          this.precompiledKeys.add(key);
          hasNew = true;
        }
      }
      if (hasNew) {
        targets.push(child);
      }
    });

    if (targets.length === 0) return;

    const run = this.compileChain.then(async () => {
      for (const target of targets) {
        if (this.disposed || !this.renderer) return;
        try {
          await this.renderer.compileAsync(target, this.camera, this.scene);
        } catch {
          // Fallback safely if driver does not support parallel shader compile
        }
        if (this.disposed) return;
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, this.splashSuspended ? 28 : 16);
        });
      }
    });
    this.compileChain = run.catch(() => {});
    await run;
  }

  public beginSplashReveal(): void {
    if (this.disposed) return;
    this.splashSuspended = false;
    if (this.cameraMode === 'overview') {
      this.entranceGlide = 0;
      this.entranceGlideActive = true;
    } else {
      this.entranceGlide = 1;
      this.entranceGlideActive = false;
    }
    if (this.sceneReady) {
      // Settle seated bots into chair posture before the first visible reveal frame
      for (let i = 0; i < 4; i++) {
        this.updateSelfMovement(0.25);
        this.updateBots(0.25);
      }
      this.updateSeatVisuals();
      this.snapCameraImmediate();
      if (this.renderer) {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, w, h);
        this.renderer.shadowMap.needsUpdate = true;
        // Render the first full-viewport frame immediately so fading the splash out never reveals a blank canvas
        this.renderer.render(this.scene, this.camera);
      }
      this.emitHud();
    }
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#fff8eb', '#9f8f7a', 0.96);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff2da', 1.45);
    sun.position.set(5, 11, -7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 36;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);

    // Warm interior ceiling fill light (single shared fill keeps PBR shader cost low)
    const fill = new THREE.PointLight('#ffdca8', 1.2, 32, 1.1);
    fill.position.set(0, 4.4, -0.5);
    this.scene.add(fill);
  }

  private initBots(onBeforeReveal?: (rig: AvatarRig) => Promise<void> | void): void {
    for (const tpl of BOT_TEMPLATES) {
      const seat = SEAT_LAYOUTS.find((s) => s.id === tpl.seatId);
      if (!seat) continue;

      const peer: ReaderPeer = {
        id: tpl.id,
        name: tpl.name,
        isBot: true,
        avatar: { ...tpl.avatar },
        x: seat.x,
        y: 0,
        z: seat.z,
        yaw: seat.chairYaw,
        seatId: seat.id,
        isSitting: true,
        isReading: true,
        bookTitle: tpl.bookTitle,
        bookColor: tpl.bookColor,
        remainingSeconds: tpl.remainingSeconds,
        sessionTotalSeconds: tpl.sessionTotalSeconds
      };

      const rig = createAvatarRig(peer.avatar, peer.name, 10, {
        showNameplate: true,
        onBeforeReveal
      });
      rig.root.position.set(peer.x, 0, peer.z);
      rig.root.rotation.y = peer.yaw;
      this.scene.add(rig.root);

      this.bots.push({
        peer,
        rig,
        phase: 'reading',
        breakTimer: 0,
        waypoints: [],
        targetSeatId: seat.id
      });
    }
  }

  private snapCameraImmediate(): void {
    const pos = this.tmpCamTargetPos;
    const look = this.tmpCamTargetLook;
    this.computeDesiredCamera(pos, look);
    this.smoothCamPos.copy(pos);
    this.smoothCamLook.copy(look);
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }

  private bindEvents(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.dragMoved = 0;
    this.dragButton = e.button;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.renderer || this.disposed) return;
    if (this.pointerLocked && this.cameraMode === 'first-person') {
      this.camYaw -= e.movementX * 0.0024;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch - e.movementY * 0.0022, -0.75, 0.65);
      if (!this.selfPeer.isSitting) {
        this.selfPeer.yaw = this.camYaw;
      }
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (this.isDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.dragMoved += Math.abs(dx) + Math.abs(dy);
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      // Rotate view via right-drag OR left-drag (> 4px) — never traps cursor!
      if (this.dragButton === 2 || this.dragMoved > 4) {
        if (this.cameraMode === 'overview') {
          this.entranceGlideActive = false;
          this.entranceGlide = 1;
          this.overviewYaw -= dx * 0.0055;
          this.overviewPitch = THREE.MathUtils.clamp(this.overviewPitch + dy * 0.0045, 0.16, 0.52);
        } else if (this.cameraMode === 'desk-reading') {
          this.deskLookYaw = THREE.MathUtils.clamp(this.deskLookYaw - dx * 0.0046, -1.95, 1.95);
          this.deskLookPitch = THREE.MathUtils.clamp(this.deskLookPitch - dy * 0.0042, -0.35, 0.92);
        } else {
          this.camYaw -= dx * 0.0052;
          this.camPitch = THREE.MathUtils.clamp(this.camPitch - dy * 0.0042, -0.75, 0.65);
          if (this.cameraMode === 'first-person' && !this.selfPeer.isSitting) {
            this.selfPeer.yaw = this.camYaw;
          }
        }
      }
    } else {
      this.updateHoverRaycast();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const wasClick = this.isDragging && this.dragMoved < 6 && e.button === 0;
    this.isDragging = false;
    if (!wasClick || this.pointerLocked || !this.renderer) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return;
    }

    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.handleClickRaycast();
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const nearShelf = this.isNearBookshelfZone(this.selfPeer.x, this.selfPeer.z);

    if (this.cameraMode === 'overview') {
      this.overviewDist = THREE.MathUtils.clamp(this.overviewDist + e.deltaY * 0.01, 4.2, 12.6);
    } else if (this.cameraMode === 'third-person') {
      if (nearShelf) {
        if (e.deltaY < 0) {
          if (this.thirdPersonDist > 0.72) {
            this.thirdPersonDist = THREE.MathUtils.clamp(this.thirdPersonDist + e.deltaY * 0.005, 0.68, 6.8);
          } else {
            this.shelfZoomBoost = THREE.MathUtils.clamp(this.shelfZoomBoost - e.deltaY * 0.0022, 1, 2.8);
          }
        } else {
          if (this.shelfZoomBoost > 1.01) {
            this.shelfZoomBoost = THREE.MathUtils.clamp(this.shelfZoomBoost - e.deltaY * 0.0022, 1, 2.8);
          } else {
            this.thirdPersonDist = THREE.MathUtils.clamp(this.thirdPersonDist + e.deltaY * 0.005, 0.68, 6.8);
          }
        }
        this.emitHud();
      } else {
        this.shelfZoomBoost = 1;
        this.thirdPersonDist = THREE.MathUtils.clamp(this.thirdPersonDist + e.deltaY * 0.005, 2.1, 6.8);
      }
    } else if (this.cameraMode === 'first-person') {
      if (nearShelf) {
        this.shelfZoomBoost = THREE.MathUtils.clamp(this.shelfZoomBoost - e.deltaY * 0.0022, 1, 2.8);
        this.emitHud();
      } else if (this.shelfZoomBoost !== 1) {
        this.shelfZoomBoost = 1;
        this.emitHud();
      }
    } else if (this.cameraMode === 'desk-reading') {
      this.deskDistance = THREE.MathUtils.clamp(this.deskDistance + e.deltaY * 0.00045, 0.34, 1.05);
      this.emitHud();
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;
    this.keysPressed.add(code);

    if (this.cameraMode === 'desk-reading') {
      if (code === 'ArrowLeft') {
        e.preventDefault();
        this.callbacks.onDeskBookAction?.('prev');
        return;
      }
      if (code === 'ArrowRight') {
        e.preventDefault();
        this.callbacks.onDeskBookAction?.('next');
        return;
      }
      if (code === 'KeyR') {
        this.resetDeskLook();
        return;
      }
    }

    if (code === 'KeyV') {
      this.cycleCameraMode();
    } else if (code === 'Digit1') {
      this.setCameraMode('overview');
    } else if (code === 'Digit2') {
      this.setCameraMode('third-person');
    } else if (code === 'Digit3') {
      this.setCameraMode('first-person');
    } else if (code === 'Tab') {
      e.preventDefault();
      this.setCameraMode(this.cameraMode === 'overview' ? this.preferredWalkMode : 'overview');
    } else if (code === 'KeyF' && this.cameraMode === 'first-person') {
      this.togglePointerLock();
    } else if (code === 'KeyE') {
      if (this.selfPeer.isSitting) {
        this.standUp();
      } else {
        const nearby = this.findNearestAvailableSeat(1.8);
        if (nearby) this.callbacks.onSeatClick(nearby.id);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  private onResize = () => {
    if (this.disposed || !this.renderer) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private onPointerLockChange = () => {
    if (!this.renderer) return;
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private updateHoverRaycast(): void {
    if (!this.renderer || !this.roomVisuals || !this.deskBookRig) return;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.cameraMode === 'desk-reading' && this.deskBookRig.root.visible) {
      const bookHits = this.raycaster.intersectObjects(this.deskBookRig.hitMeshes, false);
      if (bookHits.length > 0) {
        this.renderer.domElement.style.cursor = 'pointer';
        return;
      }
    }
    const hits = this.raycaster.intersectObjects(this.roomVisuals.hitMeshes, false);
    const hitData = hits.length > 0 ? hits[0].object.userData : null;
    const nextHoverSeat = hitData?.seatId ? (hitData.seatId as string) : null;
    const nextHoverTerminal = hitData?.kioskId === 'catalog-terminal';

    let nextShelfBook: ShelfBookHitInfo | null = null;
    if (!nextHoverSeat && !nextHoverTerminal && this.cameraMode !== 'desk-reading') {
      const shelfHits = this.raycaster.intersectObjects(this.roomVisuals.shelfBookHitMeshes, false);
      if (shelfHits.length > 0 && shelfHits[0].distance <= 9.5) {
        nextShelfBook = (shelfHits[0].object.userData?.shelfBook as ShelfBookHitInfo | undefined) ?? null;
      }
    }

    const prevShelfKey = this.hoveredShelfBook
      ? `${this.hoveredShelfBook.id}:${this.hoveredShelfBook.status ?? ''}`
      : '';
    const nextShelfKey = nextShelfBook ? `${nextShelfBook.id}:${nextShelfBook.status ?? ''}` : '';

    if (
      nextHoverSeat !== this.hoveredSeatId ||
      nextHoverTerminal !== this.hoveredTerminal ||
      prevShelfKey !== nextShelfKey
    ) {
      this.hoveredSeatId = nextHoverSeat;
      this.hoveredTerminal = nextHoverTerminal;
      this.hoveredShelfBook = nextShelfBook;
      this.renderer.domElement.style.cursor =
        nextHoverSeat || nextHoverTerminal || nextShelfBook ? 'pointer' : 'grab';
      if (prevShelfKey !== nextShelfKey) {
        this.emitHud();
      }
    } else if (this.cameraMode === 'desk-reading') {
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  private handleClickRaycast(): void {
    if (!this.roomVisuals || !this.deskBookRig) return;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 0. Check open 3D desk book pages when in semi-immersive reading mode
    if (this.cameraMode === 'desk-reading' && this.deskBookRig.root.visible) {
      const bookHits = this.raycaster.intersectObjects(this.deskBookRig.hitMeshes, false);
      if (bookHits.length > 0) {
        const action = bookHits[0].object.userData.deskBookAction as 'prev' | 'next' | undefined;
        if (action) {
          this.callbacks.onDeskBookAction?.(action);
        }
        return;
      }
    }

    // 1. Check reception digital catalog terminal & seats
    const interactiveHits = this.raycaster.intersectObjects(this.roomVisuals.hitMeshes, false);
    if (interactiveHits.length > 0) {
      const data = interactiveHits[0].object.userData;
      if (data.kioskId === 'catalog-terminal') {
        this.callbacks.onCatalogTerminalClick?.();
        return;
      }
      if (data.seatId) {
        this.callbacks.onSeatClick(data.seatId as string);
        return;
      }
    }

    // 2. Check clicking another reader (bot or remote peer)
    const peerRoots: THREE.Object3D[] = [];
    for (const bot of this.bots) {
      if (this.botsEnabled) peerRoots.push(bot.rig.root);
    }
    for (const entry of this.remotePeers.values()) {
      peerRoots.push(entry.rig.root);
    }

    if (peerRoots.length > 0) {
      const peerHits = this.raycaster.intersectObjects(peerRoots, true);
      if (peerHits.length > 0) {
        let obj: THREE.Object3D | null = peerHits[0].object;
        while (obj && !peerRoots.includes(obj)) obj = obj.parent;
        if (obj) {
          const botMatch = this.bots.find((b) => b.rig.root === obj);
          if (botMatch) {
            this.selectedPeerId = botMatch.peer.id;
            this.callbacks.onPeerClick({ ...botMatch.peer });
            this.emitHud();
            return;
          }
          for (const entry of this.remotePeers.values()) {
            if (entry.rig.root === obj) {
              this.selectedPeerId = entry.peer.id;
              this.callbacks.onPeerClick({ ...entry.peer });
              this.emitHud();
              return;
            }
          }
        }
      }
    }

    // 3. Check clicking a named 3D book on any bookshelf
    if (this.cameraMode !== 'desk-reading') {
      const shelfHits = this.raycaster.intersectObjects(this.roomVisuals.shelfBookHitMeshes, false);
      if (shelfHits.length > 0 && shelfHits[0].distance <= 11.5) {
        const shelfBook = shelfHits[0].object.userData?.shelfBook as ShelfBookHitInfo | undefined;
        if (shelfBook) {
          this.callbacks.onShelfBookClick?.(shelfBook);
          return;
        }
      }
    }

    if (this.selectedPeerId) {
      this.selectedPeerId = null;
      this.emitHud();
    }
  }

  private isNearBookshelfZone(x: number, z: number): boolean {
    if (this.selfPeer.isSitting) return false;
    for (const bay of LIBRARY_BAY_LAYOUTS) {
      if (Math.abs(x - bay.x) <= 2.4 && Math.abs(z - bay.z) <= 2.1) {
        return true;
      }
    }
    return false;
  }

  public resetShelfZoom(): void {
    this.shelfZoomBoost = 1;
    if (this.thirdPersonDist < 2.1) {
      this.thirdPersonDist = 2.6;
    }
    this.emitHud();
  }

  private getBaseFov(mode: CameraMode): number {
    return mode === 'first-person'
      ? 66
      : mode === 'desk-reading'
        ? 52
        : mode === 'third-person'
          ? 58
          : 60;
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.entranceGlideActive = false;
    this.entranceGlide = 1;
    if (mode !== 'first-person' && this.pointerLocked) {
      document.exitPointerLock?.();
    }
    this.cameraMode = mode;
    if (mode === 'first-person' || mode === 'third-person') {
      this.preferredWalkMode = mode;
    }
    if (mode !== 'desk-reading') {
      this.preDeskCameraMode = mode;
    }
    if (this.selfRig) {
      this.selfRig.root.visible = mode !== 'first-person' && mode !== 'desk-reading';
    }
    this.camera.fov = this.getBaseFov(mode);
    this.camera.updateProjectionMatrix();

    if (mode === 'first-person') {
      this.camYaw = this.selfPeer.yaw;
      this.camPitch = this.selfPeer.isSitting ? -0.26 : -0.05;
    } else if (mode === 'third-person') {
      this.camYaw = this.selfPeer.yaw;
      this.camPitch = this.selfPeer.isSitting ? -0.24 : -0.18;
    } else if (mode === 'desk-reading') {
      this.deskLookYaw = 0;
      this.deskLookPitch = 0;
    }

    this.callbacks.onCameraModeChange(mode);
    this.emitHud();
  }

  public setDeskReadingActive(active: boolean): void {
    if (active) {
      if (!this.selfPeer.isSitting) return;
      if (this.cameraMode !== 'desk-reading') {
        this.preDeskCameraMode = this.cameraMode;
        this.setCameraMode('desk-reading');
      }
    } else if (this.cameraMode === 'desk-reading') {
      this.setCameraMode(this.preDeskCameraMode);
    }
  }

  public updateDeskBook(state: DeskBookContentState): void {
    if (this.deskBookRig) {
      updateDeskBookContent(this.deskBookRig, state);
    }
  }

  public setDeskDistance(distance: number): void {
    this.deskDistance = THREE.MathUtils.clamp(distance, 0.34, 1.05);
    this.emitHud();
  }

  public setDeskBookScale(scale: number): void {
    this.deskBookScale = THREE.MathUtils.clamp(scale, 0.82, 1.42);
    this.deskBookRig?.root.scale.setScalar(this.deskBookScale);
  }

  public setDeskBookTilt(tiltDeg: number): void {
    this.deskBookTiltDeg = this.deskBookRig
      ? setDeskBookTilt(this.deskBookRig, tiltDeg)
      : THREE.MathUtils.clamp(Math.round(tiltDeg), 15, 75);
  }

  public resetDeskLook(): void {
    this.deskLookYaw = 0;
    this.deskLookPitch = 0;
    this.emitHud();
  }

  public setDeskLook(yaw: number, pitch: number): void {
    this.deskLookYaw = THREE.MathUtils.clamp(yaw, -1.95, 1.95);
    this.deskLookPitch = THREE.MathUtils.clamp(pitch, -0.35, 0.92);
    this.emitHud();
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['overview', 'third-person', 'first-person'];
    const idx = order.indexOf(this.cameraMode);
    const next = order[(idx + 1) % order.length];
    this.setCameraMode(next);
  }

  public togglePointerLock(): void {
    if (this.cameraMode !== 'first-person' || !this.renderer) return;
    if (this.pointerLocked) {
      document.exitPointerLock?.();
    } else {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public releasePointerLock(): void {
    if (this.pointerLocked) {
      document.exitPointerLock?.();
    }
  }

  public updateSelfProfile(name: string, avatar: AvatarConfig): void {
    this.selfPeer.name = name;
    const prevAvatar = JSON.stringify(this.selfPeer.avatar);
    const nextAvatar = JSON.stringify(avatar);
    this.selfPeer.avatar = { ...avatar };
    if (this.selfRig && prevAvatar !== nextAvatar) {
      applyAvatarCustomization(this.selfRig, avatar);
    }
  }

  public updateSelfReadingState(params: {
    isReading: boolean;
    bookTitle: string | null;
    bookColor: string | null;
    remainingSeconds: number;
    sessionTotalSeconds: number;
  }): void {
    this.selfPeer.isReading = params.isReading;
    this.selfPeer.bookTitle = params.bookTitle;
    this.selfPeer.bookColor = params.bookColor;
    this.selfPeer.remainingSeconds = params.remainingSeconds;
    this.selfPeer.sessionTotalSeconds = params.sessionTotalSeconds;
  }

  public getSelfState(): ReaderPeer {
    return { ...this.selfPeer };
  }

  public setBotsEnabled(enabled: boolean): void {
    this.botsEnabled = enabled;
    for (const bot of this.bots) {
      bot.rig.root.visible = enabled;
    }
    this.emitHud();
  }

  public walkToAndSit(seatId: string): boolean {
    const seat = SEAT_LAYOUTS.find((s) => s.id === seatId);
    if (!seat) return false;
    if (this.isSeatOccupied(seatId, this.selfPeer.id)) return false;

    if (this.selfPeer.isSitting) {
      this.standUp();
    }

    // If user is currently in overview, smoothly bring them into their walk camera so they feel the arrival!
    if (this.cameraMode === 'overview') {
      this.setCameraMode(this.preferredWalkMode);
    }

    const dist = Math.hypot(seat.x - this.selfPeer.x, seat.z - this.selfPeer.z);
    if (dist < 1.15) {
      this.sitImmediately(seat);
      return true;
    }

    const pathToApproach = findAislePath(
      this.selfPeer.x,
      this.selfPeer.z,
      seat.approachX,
      seat.approachZ
    );
    this.autoWaypoints = [...pathToApproach, { x: seat.x, z: seat.z }];
    this.autoSeatTarget = seat;
    this.autoShelfTarget = null;
    this.emitHud();
    return true;
  }

  public highlightBay(bayId: string | null, faceIdx = 0): void {
    this.highlightedBayId = bayId;
    this.roomVisuals?.setHighlightedBay(bayId, faceIdx);
    this.emitHud();
  }

  public updateShelfCatalog(books: ShelfBookHitInfo[]): void {
    this.pendingShelfCatalog = books;
    if (this.roomVisuals) {
      this.roomVisuals.updateShelfCatalog(books);
      this.hoveredShelfBook = null;
      this.emitHud();
    }
  }

  public walkToBay(bayId: string, faceIdx = 0): boolean {
    const bay = LIBRARY_BAY_LAYOUTS.find((b) => b.id === bayId);
    if (!bay) return false;

    if (this.selfPeer.isSitting) {
      this.standUp();
    }
    if (this.cameraMode === 'overview') {
      this.setCameraMode(this.preferredWalkMode);
    }

    const faceSign = bay.doubleSided && faceIdx === 1 ? -1 : 1;
    const fwdX = Math.sin(bay.rotY) * faceSign;
    const fwdZ = Math.cos(bay.rotY) * faceSign;
    const standDist = bay.doubleSided ? 1.25 : 1.15;
    const targetX = bay.x + fwdX * standDist;
    const targetZ = bay.z + fwdZ * standDist;

    this.highlightBay(bayId, faceIdx);
    this.autoSeatTarget = null;
    this.autoShelfTarget = {
      x: targetX,
      z: targetZ,
      lookAtX: bay.x,
      lookAtZ: bay.z,
      bayId: bay.id
    };
    this.autoWaypoints = findAislePath(this.selfPeer.x, this.selfPeer.z, targetX, targetZ);
    this.emitHud();
    return true;
  }

  public sitImmediately(seat: SeatLayout): void {
    this.autoWaypoints = [];
    this.autoSeatTarget = null;
    this.selfPeer.x = seat.x;
    this.selfPeer.z = seat.z;
    this.selfPeer.yaw = seat.chairYaw;
    this.selfPeer.seatId = seat.id;
    this.selfPeer.isSitting = true;
    this.selfSpeed = 0;

    // Gentle seated camera framing
    this.camYaw = seat.chairYaw;
    this.camPitch = this.cameraMode === 'first-person' ? -0.28 : -0.22;
    this.releasePointerLock();
    this.emitHud();
  }

  public standUp(): void {
    if (!this.selfPeer.isSitting) return;
    const seat = SEAT_LAYOUTS.find((s) => s.id === this.selfPeer.seatId);
    this.selfPeer.isSitting = false;
    this.selfPeer.isReading = false;
    this.selfPeer.seatId = null;
    this.selfPeer.bookTitle = null;
    this.selfPeer.remainingSeconds = 0;
    this.selfPeer.sessionTotalSeconds = 0;

    if (this.cameraMode === 'desk-reading') {
      this.setCameraMode(this.preDeskCameraMode);
    }

    if (seat) {
      this.selfPeer.x = seat.approachX;
      this.selfPeer.z = seat.approachZ;
    }
    this.emitHud();
  }

  public upsertRemotePeer(peer: ReaderPeer): void {
    if (peer.id === this.selfPeer.id) return;
    if (!this.sceneReady) {
      this.pendingRemotePeers.set(peer.id, { ...peer });
      return;
    }
    let entry = this.remotePeers.get(peer.id);
    if (!entry) {
      const rig = createAvatarRig(peer.avatar, peer.name, 10, {
        showNameplate: true,
        onBeforeReveal: (r) => this.precompileObject(r.root)
      });
      rig.root.position.set(peer.x, 0, peer.z);
      rig.root.rotation.y = peer.yaw;
      this.scene.add(rig.root);
      entry = {
        peer: { ...peer },
        rig,
        targetX: peer.x,
        targetZ: peer.z,
        targetYaw: peer.yaw
      };
      this.remotePeers.set(peer.id, entry);
    } else {
      const prevAvatar = JSON.stringify(entry.peer.avatar);
      const nextAvatar = JSON.stringify(peer.avatar);
      if (prevAvatar !== nextAvatar) {
        applyAvatarCustomization(entry.rig, peer.avatar);
      }
      entry.peer = { ...peer };
      entry.targetX = peer.x;
      entry.targetZ = peer.z;
      entry.targetYaw = peer.yaw;
    }
  }

  public removeRemotePeer(id: string): void {
    this.pendingRemotePeers.delete(id);
    const entry = this.remotePeers.get(id);
    if (!entry) return;
    this.scene.remove(entry.rig.root);
    disposeAvatarRig(entry.rig);
    this.remotePeers.delete(id);
    this.emitHud();
  }

  public clearRemotePeers(): void {
    this.pendingRemotePeers.clear();
    for (const entry of this.remotePeers.values()) {
      this.scene.remove(entry.rig.root);
      disposeAvatarRig(entry.rig);
    }
    this.remotePeers.clear();
    this.emitHud();
  }

  public clearSelectedPeer(): void {
    this.selectedPeerId = null;
    this.emitHud();
  }

  private isSeatOccupied(seatId: string, ignoreId?: string): boolean {
    if (this.selfPeer.seatId === seatId && this.selfPeer.id !== ignoreId) return true;
    if (this.botsEnabled) {
      for (const b of this.bots) {
        if (b.peer.seatId === seatId && b.peer.id !== ignoreId) return true;
      }
    }
    for (const entry of this.remotePeers.values()) {
      if (entry.peer.seatId === seatId && entry.peer.id !== ignoreId) return true;
    }
    return false;
  }

  private findNearestAvailableSeat(maxDist: number): SeatLayout | null {
    let best: SeatLayout | null = null;
    let bestD = maxDist;
    for (const seat of SEAT_LAYOUTS) {
      if (this.isSeatOccupied(seat.id)) continue;
      const d = Math.hypot(seat.x - this.selfPeer.x, seat.z - this.selfPeer.z);
      if (d < bestD) {
        bestD = d;
        best = seat;
      }
    }
    return best;
  }

  private startLoop(): void {
    this.lastTickTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      this.animFrameId = requestAnimationFrame(tick);
      const dt = Math.min(Math.max((now - this.lastTickTime) / 1000, 0.001), 0.05);
      this.lastTickTime = now;

      // While the opaque opening splash plays, pause 3D rendering so the 2D splash runs at full 60 FPS
      if (this.splashSuspended || !this.renderer) {
        return;
      }

      this.elapsedTime += dt;

      if (this.entranceGlideActive) {
        this.entranceGlide = Math.min(1, this.entranceGlide + dt / 1.35);
        if (this.entranceGlide >= 1) {
          this.entranceGlideActive = false;
        }
      }

      this.updateSelfMovement(dt);
      this.updateBots(dt);
      this.updateRemotePeers(dt);
      this.updateSeatVisuals();
      this.roomVisuals?.updateBackdrop(this.elapsedTime);
      if (this.deskBookRig) {
        animateDeskBookRig(this.deskBookRig, dt);
      }
      this.updateCamera(dt);

      // Update shadow map every frame while someone walks, and every 3rd frame when everyone sits quietly
      this.shadowFrameTick += 1;
      const someoneMoving =
        this.selfSpeed > 0.05 || (this.botsEnabled && this.bots.some((b) => b.phase !== 'reading'));
      if (someoneMoving || this.shadowFrameTick % 3 === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }

      this.renderer.render(this.scene, this.camera);

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.25) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    };
    this.animFrameId = requestAnimationFrame(tick);
  }

  private updateSelfMovement(dt: number): void {
    if (!this.selfRig) return;
    if (this.cameraMode === 'desk-reading') {
      this.selfSpeed = 0;
      this.selfRig.root.position.set(this.selfPeer.x, 0, this.selfPeer.z);
      this.selfRig.root.rotation.y = this.selfPeer.yaw;
      animateAvatarRig(
        this.selfRig,
        {
          time: this.elapsedTime,
          speed: 0,
          isSitting: this.selfPeer.isSitting,
          isReading: this.selfPeer.isReading,
          bookColor: this.selfPeer.bookColor
        },
        dt
      );
      return;
    }

    // Manual WASD cancels autopilot
    const moveFwd =
      (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp') ? 1 : 0) -
      (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown') ? 1 : 0);
    const moveRight =
      (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight') ? 1 : 0) -
      (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft') ? 1 : 0);

    if (moveFwd !== 0 || moveRight !== 0) {
      if (this.autoWaypoints.length > 0) {
        this.autoWaypoints = [];
        this.autoSeatTarget = null;
        this.autoShelfTarget = null;
      }
      if (this.selfPeer.isSitting) {
        this.standUp();
      }

      const speed = 3.45;
      const refYaw = this.cameraMode === 'overview' ? this.overviewYaw + Math.PI : this.camYaw;
      const fwdX = Math.sin(refYaw);
      const fwdZ = Math.cos(refYaw);
      // Right vector relative to forward (fwdX, fwdZ) on XZ plane is (-fwdZ, fwdX)
      const rightX = -fwdZ;
      const rightZ = fwdX;

      let vx = fwdX * moveFwd + rightX * moveRight;
      let vz = fwdZ * moveFwd + rightZ * moveRight;
      const len = Math.hypot(vx, vz) || 1;
      vx /= len;
      vz /= len;

      const resolved = resolveMovementCollision(
        this.selfPeer.x + vx * speed * dt,
        this.selfPeer.z + vz * speed * dt
      );
      this.selfPeer.x = resolved.x;
      this.selfPeer.z = resolved.z;

      if (this.cameraMode !== 'first-person') {
        const moveYaw = Math.atan2(vx, vz);
        this.selfPeer.yaw += shortestAngleDiff(this.selfPeer.yaw, moveYaw) * Math.min(1, dt * 12);
      } else {
        this.selfPeer.yaw = this.camYaw;
      }
      this.selfSpeed = speed;
    } else if (this.autoWaypoints.length > 0) {
      const target = this.autoWaypoints[0];
      const dx = target.x - this.selfPeer.x;
      const dz = target.z - this.selfPeer.z;
      const dist = Math.hypot(dx, dz);
      const walkSpeed = 3.8;

      if (dist < 0.16) {
        this.selfPeer.x = target.x;
        this.selfPeer.z = target.z;
        this.autoWaypoints.shift();

        if (this.autoWaypoints.length === 0 && this.autoSeatTarget) {
          const seat = this.autoSeatTarget;
          this.autoSeatTarget = null;
          if (!this.isSeatOccupied(seat.id, this.selfPeer.id)) {
            this.sitImmediately(seat);
          }
        } else if (this.autoWaypoints.length === 0 && this.autoShelfTarget) {
          const shelfTarget = this.autoShelfTarget;
          this.autoShelfTarget = null;
          const faceYaw = Math.atan2(
            shelfTarget.lookAtX - this.selfPeer.x,
            shelfTarget.lookAtZ - this.selfPeer.z
          );
          this.selfPeer.yaw = faceYaw;
          this.camYaw = faceYaw;
          this.camPitch = -0.05;
          this.emitHud();
        }
      } else {
        const vx = (dx / dist) * walkSpeed;
        const vz = (dz / dist) * walkSpeed;
        this.selfPeer.x += vx * dt;
        this.selfPeer.z += vz * dt;
        const desiredYaw = Math.atan2(vx, vz);
        this.selfPeer.yaw += shortestAngleDiff(this.selfPeer.yaw, desiredYaw) * Math.min(1, dt * 12);
        if (this.cameraMode === 'first-person') {
          this.camYaw += shortestAngleDiff(this.camYaw, desiredYaw) * Math.min(1, dt * 6);
        }
        this.selfSpeed = walkSpeed;
      }
    } else {
      this.selfSpeed = 0;
    }

    this.selfRig.root.position.set(this.selfPeer.x, 0, this.selfPeer.z);
    this.selfRig.root.rotation.y = this.selfPeer.yaw;
    animateAvatarRig(
      this.selfRig,
      {
        time: this.elapsedTime,
        speed: this.selfSpeed,
        isSitting: this.selfPeer.isSitting,
        isReading: this.selfPeer.isReading,
        bookColor: this.selfPeer.bookColor
      },
      dt
    );
  }

  private updateBots(dt: number): void {
    if (!this.botsEnabled) return;

    for (const bot of this.bots) {
      let speed = 0;

      if (bot.phase === 'reading') {
        bot.peer.remainingSeconds = Math.max(0, bot.peer.remainingSeconds - dt);
        if (bot.peer.remainingSeconds <= 0) {
          // Timed reading finished -> stand up and take a short walk break!
          const curSeat = SEAT_LAYOUTS.find((s) => s.id === bot.peer.seatId);
          bot.peer.isSitting = false;
          bot.peer.isReading = false;
          bot.peer.seatId = null;
          if (curSeat) {
            bot.peer.x = curSeat.approachX;
            bot.peer.z = curSeat.approachZ;
          }
          bot.phase = 'walking-break';
          bot.breakTimer = 9;
          const browseSpot = bot.peer.x < 0 ? { x: -8.3, z: 1.5 } : { x: 8.3, z: 1.5 };
          bot.waypoints = findAislePath(bot.peer.x, bot.peer.z, browseSpot.x, browseSpot.z);
        }
      } else if (bot.phase === 'walking-break') {
        bot.breakTimer -= dt;
        if (bot.waypoints.length > 0) {
          speed = this.stepBotWaypoints(bot, dt, 1.9);
        }
        if (bot.breakTimer <= 0 && bot.waypoints.length === 0) {
          // Pick an available seat (prefer original or any free seat)
          const freeSeats = SEAT_LAYOUTS.filter((s) => !this.isSeatOccupied(s.id, bot.peer.id));
          if (freeSeats.length > 0) {
            const nextSeat =
              freeSeats.find((s) => s.id === bot.targetSeatId) ??
              freeSeats[Math.floor(Math.random() * freeSeats.length)];
            bot.targetSeatId = nextSeat.id;
            bot.waypoints = [
              ...findAislePath(bot.peer.x, bot.peer.z, nextSeat.approachX, nextSeat.approachZ),
              { x: nextSeat.x, z: nextSeat.z }
            ];
            bot.phase = 'walking-to-seat';
          } else {
            bot.breakTimer = 4;
          }
        }
      } else if (bot.phase === 'walking-to-seat') {
        if (bot.waypoints.length > 0) {
          speed = this.stepBotWaypoints(bot, dt, 2.1);
        }
        if (bot.waypoints.length === 0) {
          const targetSeat = SEAT_LAYOUTS.find((s) => s.id === bot.targetSeatId);
          if (targetSeat && !this.isSeatOccupied(targetSeat.id, bot.peer.id)) {
            bot.peer.x = targetSeat.x;
            bot.peer.z = targetSeat.z;
            bot.peer.yaw = targetSeat.chairYaw;
            bot.peer.seatId = targetSeat.id;
            bot.peer.isSitting = true;
            bot.peer.isReading = true;
            bot.peer.remainingSeconds = bot.peer.sessionTotalSeconds;
            bot.phase = 'reading';
          } else {
            bot.phase = 'walking-break';
            bot.breakTimer = 3;
          }
        }
      }

      bot.rig.root.position.set(bot.peer.x, 0, bot.peer.z);
      bot.rig.root.rotation.y = bot.peer.yaw;
      updateAvatarNameplate(
        bot.rig,
        bot.peer.name,
        bot.peer.isReading,
        bot.peer.bookTitle,
        bot.peer.remainingSeconds
      );
      animateAvatarRig(
        bot.rig,
        {
          time: this.elapsedTime + bot.peer.x,
          speed,
          isSitting: bot.peer.isSitting,
          isReading: bot.peer.isReading,
          bookColor: bot.peer.bookColor
        },
        dt
      );
    }
  }

  private stepBotWaypoints(bot: InternalBot, dt: number, walkSpeed: number): number {
    const wp = bot.waypoints[0];
    const dx = wp.x - bot.peer.x;
    const dz = wp.z - bot.peer.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.14) {
      bot.peer.x = wp.x;
      bot.peer.z = wp.z;
      bot.waypoints.shift();
      return 0;
    }
    const vx = (dx / dist) * walkSpeed;
    const vz = (dz / dist) * walkSpeed;
    bot.peer.x += vx * dt;
    bot.peer.z += vz * dt;
    const targetYaw = Math.atan2(vx, vz);
    bot.peer.yaw += shortestAngleDiff(bot.peer.yaw, targetYaw) * Math.min(1, dt * 8);
    return walkSpeed;
  }

  private updateRemotePeers(dt: number): void {
    const blend = Math.min(1, dt * 10);
    for (const entry of this.remotePeers.values()) {
      const prevX = entry.rig.root.position.x;
      const prevZ = entry.rig.root.position.z;
      const nextX = THREE.MathUtils.lerp(prevX, entry.targetX, blend);
      const nextZ = THREE.MathUtils.lerp(prevZ, entry.targetZ, blend);
      const speed = Math.hypot(nextX - prevX, nextZ - prevZ) / Math.max(dt, 0.001);

      entry.rig.root.position.set(nextX, 0, nextZ);
      entry.rig.root.rotation.y +=
        shortestAngleDiff(entry.rig.root.rotation.y, entry.targetYaw) * blend;

      updateAvatarNameplate(
        entry.rig,
        entry.peer.name,
        entry.peer.isReading,
        entry.peer.bookTitle,
        entry.peer.remainingSeconds
      );
      animateAvatarRig(
        entry.rig,
        {
          time: this.elapsedTime,
          speed: entry.peer.isSitting ? 0 : speed,
          isSitting: entry.peer.isSitting,
          isReading: entry.peer.isReading,
          bookColor: entry.peer.bookColor
        },
        dt
      );
    }
  }

  private updateSeatVisuals(): void {
    if (!this.roomVisuals || !this.deskBookRig) return;
    const showRealDeskBook =
      this.cameraMode === 'desk-reading' &&
      this.selfPeer.isSitting &&
      Boolean(this.selfPeer.seatId) &&
      this.selfPeer.isReading;

    if (showRealDeskBook) {
      const activeSeat = SEAT_LAYOUTS.find((s) => s.id === this.selfPeer.seatId);
      if (activeSeat) {
        this.deskBookRig.root.visible = true;
        this.deskBookRig.root.position.set(activeSeat.deskX, 0.812, activeSeat.deskZ);
        // Rotate +PI so local -X (LeftPage) aligns to viewer Left and local -Z (Page Top) faces away from reader
        this.deskBookRig.root.rotation.y = activeSeat.chairYaw + Math.PI;
      } else {
        this.deskBookRig.root.visible = false;
      }
    } else {
      this.deskBookRig.root.visible = false;
    }

    for (const seat of SEAT_LAYOUTS) {
      const handle = this.roomVisuals.seatHandles.get(seat.id);
      if (!handle) continue;

      const occupant = this.findSeatOccupant(seat.id);
      const isSelf = occupant?.id === this.selfPeer.id;
      const isHighlighted = !occupant && (this.hoveredSeatId === seat.id || this.autoSeatTarget?.id === seat.id);
      updateSeatVisual(
        handle,
        Boolean(occupant),
        isSelf,
        isHighlighted,
        occupant?.bookColor ?? null,
        occupant?.name ?? null
      );
      if (showRealDeskBook && isSelf) {
        handle.deskBookGroup.visible = false;
      }
    }
  }

  private findSeatOccupant(seatId: string): ReaderPeer | null {
    if (this.selfPeer.seatId === seatId) return this.selfPeer;
    if (this.botsEnabled) {
      const b = this.bots.find((bot) => bot.peer.seatId === seatId);
      if (b) return b.peer;
    }
    for (const entry of this.remotePeers.values()) {
      if (entry.peer.seatId === seatId) return entry.peer;
    }
    return null;
  }

  private computeDesiredCamera(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const scale = this.selfPeer.avatar.gender === 'female' ? 0.96 : 1.02;

    if (this.cameraMode === 'overview') {
      // Keep overview camera strictly below ceiling timber beams (beam bottom y = 5.12) and inside room walls
      const center = new THREE.Vector3(0, 0.55, -2.0);
      const horiz = Math.cos(this.overviewPitch) * this.overviewDist;
      const vert = Math.sin(this.overviewPitch) * this.overviewDist;
      const dx = Math.sin(this.overviewYaw) * horiz;
      const dy = vert;
      const dz = Math.cos(this.overviewYaw) * horiz;

      let scaleT = 1;
      const maxX = 13.4;
      const maxY = 4.72;
      const minZ = -8.2;
      const maxZ = 8.6;

      if (Math.abs(dx) > 1e-4) {
        scaleT = Math.min(scaleT, maxX / Math.abs(dx));
      }
      if (dy > 1e-4) {
        scaleT = Math.min(scaleT, (maxY - center.y) / dy);
      }
      if (center.z + dz > maxZ && dz > 1e-4) {
        scaleT = Math.min(scaleT, (maxZ - center.z) / dz);
      } else if (center.z + dz < minZ && dz < -1e-4) {
        scaleT = Math.min(scaleT, (minZ - center.z) / dz);
      }

      scaleT = Math.max(0.25, scaleT);
      outPos.set(center.x + dx * scaleT, center.y + dy * scaleT, center.z + dz * scaleT);
      outLook.copy(center);

      // Gentle entrance glide from sunlit doorway ceiling level down into settled overview framing
      if (this.entranceGlide < 1) {
        const ease = 1 - Math.pow(1 - this.entranceGlide, 3);
        const startPosX = outPos.x * 0.9;
        const startPosY = Math.min(4.7, outPos.y + 0.42);
        const startPosZ = Math.min(8.72, outPos.z + 0.28);
        const startLookY = outLook.y + 0.95;
        const startLookZ = outLook.z - 1.1;
        outPos.set(
          THREE.MathUtils.lerp(startPosX, outPos.x, ease),
          THREE.MathUtils.lerp(startPosY, outPos.y, ease),
          THREE.MathUtils.lerp(startPosZ, outPos.z, ease)
        );
        outLook.set(
          outLook.x,
          THREE.MathUtils.lerp(startLookY, outLook.y, ease),
          THREE.MathUtils.lerp(startLookZ, outLook.z, ease)
        );
      }
      return;
    }

    if (this.cameraMode === 'desk-reading') {
      const seat = SEAT_LAYOUTS.find((s) => s.id === this.selfPeer.seatId);
      const baseYaw = seat ? seat.chairYaw : this.selfPeer.yaw;
      const targetX = seat ? seat.deskX : this.selfPeer.x + Math.sin(baseYaw) * 0.83;
      const targetZ = seat ? seat.deskZ : this.selfPeer.z + Math.cos(baseYaw) * 0.83;

      const localCenter = getDeskBookCenterLocal(this.deskBookTiltDeg);
      const bookCenter = new THREE.Vector3(
        targetX - Math.sin(baseYaw) * localCenter.z * this.deskBookScale,
        0.812 + localCenter.y * this.deskBookScale,
        targetZ - Math.cos(baseYaw) * localCenter.z * this.deskBookScale
      );

      const tiltRad = THREE.MathUtils.degToRad(this.deskBookTiltDeg);
      const restElevation = THREE.MathUtils.clamp(0.74 - tiltRad * 0.17, 0.48, 0.72);
      const backHoriz = Math.cos(restElevation) * this.deskDistance;
      const backVert = Math.sin(restElevation) * this.deskDistance;

      outPos.set(
        bookCenter.x - Math.sin(baseYaw) * backHoriz,
        bookCenter.y + backVert,
        bookCenter.z - Math.cos(baseYaw) * backHoriz
      );

      // Bias default pitch slightly downward so the 3D book stays comfortably above the bottom HUD bar
      const framePitchBias = 0.082;
      const lookYaw = baseYaw + this.deskLookYaw;
      const lookPitch = THREE.MathUtils.clamp(
        -restElevation - framePitchBias + this.deskLookPitch,
        -1.25,
        0.72
      );
      const dirX = Math.sin(lookYaw) * Math.cos(lookPitch);
      const dirY = Math.sin(lookPitch);
      const dirZ = Math.cos(lookYaw) * Math.cos(lookPitch);

      outLook.set(
        outPos.x + dirX * this.deskDistance,
        outPos.y + dirY * this.deskDistance,
        outPos.z + dirZ * this.deskDistance
      );
      return;
    }

    if (this.cameraMode === 'first-person') {
      const fwdX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
      const fwdY = Math.sin(this.camPitch);
      const fwdZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);

      const eyeY = this.selfPeer.isSitting ? 1.16 * scale : 1.56 * scale;
      const fwdPush = this.selfPeer.isSitting ? 0.14 : 0.04;
      outPos.set(
        this.selfPeer.x + Math.sin(this.selfPeer.yaw) * fwdPush,
        eyeY,
        this.selfPeer.z + Math.cos(this.selfPeer.yaw) * fwdPush
      );
      outLook.set(outPos.x + fwdX * 4, outPos.y + fwdY * 4, outPos.z + fwdZ * 4);
      return;
    }

    // Third-person camera with occlusion pull-in & close-range bookshelf inspection zoom
    const nearShelf = this.isNearBookshelfZone(this.selfPeer.x, this.selfPeer.z);
    const anchorY = this.selfPeer.isSitting ? 1.15 * scale : 1.48 * scale;
    const anchor = this.tmpAnchor.set(this.selfPeer.x, anchorY, this.selfPeer.z);

    const dist = this.selfPeer.isSitting
      ? Math.min(this.thirdPersonDist, 2.75)
      : nearShelf
        ? this.thirdPersonDist
        : Math.max(2.1, this.thirdPersonDist);

    // Gently shift camera anchor toward right shoulder during close-up shelf zoom so avatar doesn't block spines
    const rightX = -Math.cos(this.camYaw);
    const rightZ = Math.sin(this.camYaw);
    const shoulderOffset = nearShelf && dist < 1.9 ? THREE.MathUtils.clamp((1.9 - dist) * 0.24, 0, 0.26) : 0;
    anchor.x += rightX * shoulderOffset;
    anchor.z += rightZ * shoulderOffset;

    const cosP = Math.cos(-this.camPitch);
    const sinP = Math.sin(-this.camPitch);
    const dirToCam = this.tmpDirToCam
      .set(-Math.sin(this.camYaw) * cosP, sinP + (dist < 1.3 ? 0.06 : 0.22), -Math.cos(this.camYaw) * cosP)
      .normalize();

    const desiredPos = outPos.copy(anchor).addScaledVector(dirToCam, dist);
    desiredPos.y = Math.max(0.55, Math.min(4.8, desiredPos.y));

    // Raycast against walls/shelves/tables to prevent camera clipping behind shelves
    if (this.roomVisuals) {
      const rayDir = this.tmpRayDir.copy(desiredPos).sub(anchor);
      const rayLen = rayDir.length();
      if (rayLen > 0.1) {
        this.raycaster.set(anchor, rayDir.normalize());
        this.raycaster.far = rayLen;
        const hits = this.raycaster.intersectObjects(this.roomVisuals.obstacleMeshes, true);
        if (hits.length > 0 && hits[0].distance < rayLen) {
          const safeDist = Math.max(nearShelf ? 0.48 : 0.85, hits[0].distance - 0.24);
          desiredPos.copy(anchor).addScaledVector(rayDir, safeDist);
        }
        this.raycaster.far = Infinity;
      }
    }

    if (this.selfRig) {
      const hideForCloseup = nearShelf && dist < 1.15;
      this.selfRig.root.visible = !hideForCloseup;
    }

    outLook.set(
      anchor.x + Math.sin(this.camYaw) * 1.4,
      anchorY - (nearShelf && dist < 1.5 ? 0.02 : 0.08),
      anchor.z + Math.cos(this.camYaw) * 1.4
    );
  }

  private updateCamera(dt: number): void {
    const nearShelf = this.isNearBookshelfZone(this.selfPeer.x, this.selfPeer.z);
    if (!nearShelf) {
      if (this.shelfZoomBoost > 1) {
        this.shelfZoomBoost = Math.max(1, this.shelfZoomBoost - dt * 3.5);
      }
      if (this.thirdPersonDist < 2.1) {
        this.thirdPersonDist = Math.min(2.1, this.thirdPersonDist + dt * 2.8);
      }
    }
    if (nearShelf !== this.lastNearBookshelf) {
      this.lastNearBookshelf = nearShelf;
      this.emitHud();
    }

    const baseFov = this.getBaseFov(this.cameraMode);
    const activeBoost =
      nearShelf && (this.cameraMode === 'first-person' || this.cameraMode === 'third-person')
        ? this.shelfZoomBoost
        : 1;
    const targetFov = baseFov / activeBoost;
    if (Math.abs(this.camera.fov - targetFov) > 0.03) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 11));
      this.camera.updateProjectionMatrix();
    }

    const targetPos = this.tmpCamTargetPos;
    const targetLook = this.tmpCamTargetLook;
    this.computeDesiredCamera(targetPos, targetLook);

    if (this.entranceGlideActive) {
      this.smoothCamPos.copy(targetPos);
      this.smoothCamLook.copy(targetLook);
    } else {
      const posRate =
        this.cameraMode === 'first-person' && !this.autoSeatTarget
          ? 26
          : this.cameraMode === 'desk-reading'
            ? 6.4
            : 10;
      const lookRate = this.cameraMode === 'desk-reading' ? 13 : posRate;
      this.smoothCamPos.lerp(targetPos, Math.min(1, dt * posRate));
      this.smoothCamLook.lerp(targetLook, Math.min(1, dt * lookRate));
    }

    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothCamLook);
  }

  private emitHud(): void {
    const seatStates: SeatRuntimeState[] = SEAT_LAYOUTS.map((layout) => {
      const occ = this.findSeatOccupant(layout.id);
      return {
        ...layout,
        occupantId: occ?.id ?? null,
        occupantName: occ?.name ?? null,
        occupantIsBot: occ?.isBot ?? false,
        bookTitle: occ?.bookTitle ?? null,
        remainingSeconds: occ?.remainingSeconds ?? 0,
        sessionTotalSeconds: occ?.sessionTotalSeconds ?? 0
      };
    });

    const peers: ReaderPeer[] = [
      ...(this.botsEnabled ? this.bots.map((b) => ({ ...b.peer })) : []),
      ...Array.from(this.remotePeers.values()).map((e) => ({ ...e.peer }))
    ];

    const nearby = !this.selfPeer.isSitting ? this.findNearestAvailableSeat(1.8) : null;
    const nearTerminal = Math.hypot(this.selfPeer.x - 5.05, this.selfPeer.z - 5.12) < 2.8;
    const nearBookshelf = this.isNearBookshelfZone(this.selfPeer.x, this.selfPeer.z);
    const selectedPeer = peers.find((p) => p.id === this.selectedPeerId) ?? null;

    const shelfZoom =
      nearBookshelf && (this.cameraMode === 'first-person' || this.cameraMode === 'third-person')
        ? Number(this.shelfZoomBoost.toFixed(1))
        : 1;

    const fpsHint =
      this.cameraMode === 'desk-reading'
        ? '半沉浸桌面读书：点左右书页/← →翻页 · 拖拽环顾书友 · 滚轮调远近（点上方 ? 查看说明）'
        : this.cameraMode === 'overview'
          ? '点击发光绿圈空座即可自动走过去入座 · 右键拖拽旋转全景 · 滚轮缩放'
          : nearBookshelf
            ? '已进入书架前近览区：向上滚动滚轮可拉近并最高放大 2.8× 看清书脊与架签（右键拖拽调角度）'
            : this.cameraMode === 'first-person'
              ? this.pointerLocked
                ? '已开启锁鼠第一人称 · WASD 漫步 · 按 ESC 释放鼠标选座或点书架'
                : '优化第一人称（免锁鼠）：左键直接点空座/终端 · 右键拖拽转向 · F 切换锁鼠'
              : '第三人称：WASD 漫步 · 右键拖拽视角 · 滚轮缩放 · 点击空座自动走入坐下';

    this.callbacks.onHudUpdate({
      cameraMode: this.cameraMode,
      pointerLocked: this.pointerLocked,
      nearbySeatId: nearby?.id ?? null,
      hoveredSeatId: this.hoveredSeatId,
      hoveredTerminal: this.hoveredTerminal,
      hoveredShelfBook: this.hoveredShelfBook,
      nearTerminal,
      nearBookshelf,
      shelfZoom,
      highlightedBayId: this.highlightedBayId,
      selectedPeer,
      isWalkingToSeat: this.autoWaypoints.length > 0,
      autoSeatTargetId: this.autoSeatTarget?.id ?? null,
      deskDistance: this.deskDistance,
      deskLookYaw: this.deskLookYaw,
      deskLookPitch: this.deskLookPitch,
      seatStates,
      peers,
      fpsHint
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.splashReadyResolve?.();
    this.splashReadyResolve = null;
    this.sceneReadyResolve?.();
    this.sceneReadyResolve = null;
    if (this.initTimer) {
      window.clearTimeout(this.initTimer);
      this.initTimer = 0;
    }
    cancelAnimationFrame(this.animFrameId);
    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('contextmenu', this.onContextMenu);
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('wheel', this.onWheel);
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.releasePointerLock();
    if (this.deskBookRig) {
      disposeDeskBookRig(this.deskBookRig);
      this.deskBookRig = null;
    }
    if (this.selfRig) {
      disposeAvatarRig(this.selfRig);
      this.selfRig = null;
    }
    for (const bot of this.bots) disposeAvatarRig(bot.rig);
    this.bots = [];
    for (const entry of this.remotePeers.values()) disposeAvatarRig(entry.rig);
    this.remotePeers.clear();
    this.pendingRemotePeers.clear();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    if (this.renderer) {
      this.renderer.dispose();
      if (dom && dom.parentElement === this.container) {
        this.container.removeChild(dom);
      }
      this.renderer = null;
    }
  }
}
