import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  MToonMaterial,
  VRMLoaderPlugin,
  VRMUtils,
  type VRM
} from '@pixiv/three-vrm';
import {
  READING_CLIP_NAMES,
  retargetHumanoidAnimationClips
} from '../avatar/vrmAnimation';
import {
  ANIME_MODEL_HEIGHTS,
  EYE_COLOR_OPTIONS,
  SKIN_TONES
} from '../data/presets';
import type {
  AvatarConfig,
  GlassesStyle,
  HairStyleId,
  OutfitStyleId
} from '../types/room';

export type AvatarAnimState = 'idle' | 'walk' | 'sit';

const MODEL_ROOT = '/anime-avatars/';
const bufferCache = new Map<string, Promise<ArrayBuffer>>();
let animClipsPromise: Promise<THREE.AnimationClip[]> | null = null;

// Priority parse queue so self avatar loads immediately and AI bots stagger without blocking UI frames
interface ParseJob {
  priority: number;
  run: () => Promise<void>;
}
const parseQueue: ParseJob[] = [];
let parseRunning = false;
let pendingAvatarLoads = 0;
let totalQueuedLoads = 0;
let failedAvatarLoads = 0;
let lastAvatarError: string | null = null;
const loadListeners = new Set<
  (state: { pending: number; total: number; failed: number; lastError: string | null }) => void
>();

function notifyLoadListeners(): void {
  const snapshot = {
    pending: pendingAvatarLoads,
    total: totalQueuedLoads,
    failed: failedAvatarLoads,
    lastError: lastAvatarError
  };
  for (const fn of loadListeners) fn(snapshot);
}

export function subscribeAvatarLoading(
  fn: (state: { pending: number; total: number; failed: number; lastError: string | null }) => void
): () => void {
  loadListeners.add(fn);
  fn({
    pending: pendingAvatarLoads,
    total: totalQueuedLoads,
    failed: failedAvatarLoads,
    lastError: lastAvatarError
  });
  return () => {
    loadListeners.delete(fn);
  };
}

function nextFrameYield(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' && !document.hidden) {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function nextTaskTick(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function enqueueParseTask<T>(priority: number, task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    parseQueue.push({
      priority,
      run: async () => {
        try {
          resolve(await task());
        } catch (err) {
          reject(err);
        }
      }
    });
    parseQueue.sort((a, b) => a.priority - b.priority);
    if (!parseRunning) {
      parseRunning = true;
      void (async () => {
        while (parseQueue.length > 0) {
          const next = parseQueue.shift()!;
          await next.run();
          await nextTaskTick();
        }
        parseRunning = false;
      })();
    }
  });
}

export function preloadAvatarAssets(configs: readonly AvatarConfig[]): void {
  void fetchAnimationClips().catch(() => {});
  for (const cfg of configs) {
    void fetchVrmBuffer(cfg.outfitStyle).catch(() => {});
    if (cfg.hairStyle !== cfg.outfitStyle) {
      void fetchVrmBuffer(cfg.hairStyle).catch(() => {});
    }
  }
}

function fetchVrmBuffer(modelId: HairStyleId | OutfitStyleId): Promise<ArrayBuffer> {
  if (!bufferCache.has(modelId)) {
    const url = `${MODEL_ROOT}${modelId}.vrm`;
    const job = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Failed to fetch ${url}`);
      return r.arrayBuffer();
    });
    job.catch(() => bufferCache.delete(modelId));
    bufferCache.set(modelId, job);
  }
  return bufferCache.get(modelId)!;
}

function fetchAnimationClips(): Promise<THREE.AnimationClip[]> {
  if (!animClipsPromise) {
    const url = `${MODEL_ROOT}reading-animations.glb`;
    const job = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch ${url}`);
        return r.arrayBuffer();
      })
      .then((buf) => new GLTFLoader().parseAsync(buf, ''))
      .then((gltf) => gltf.animations);
    job.catch(() => {
      animClipsPromise = null;
    });
    animClipsPromise = job;
  }
  return animClipsPromise;
}

export interface CreateAvatarRigOptions {
  showNameplate?: boolean;
  onBeforeReveal?: (rig: AvatarRig) => Promise<void> | void;
}

export interface AvatarRig {
  root: THREE.Group;
  modelHolder: THREE.Group;
  loadingRing: THREE.Mesh;
  priority: number;
  showNameplate: boolean;
  revealProgress: number;
  onBeforeReveal?: (rig: AvatarRig) => Promise<void> | void;
  vrm: VRM | null;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<AvatarAnimState, THREE.AnimationAction>>;
  activeAction: THREE.AnimationAction | null;
  activeAnimState: AvatarAnimState;
  sitBlend: number;
  readingBlend: number;
  standOffsetY: number;
  sitOffset: THREE.Vector2;
  hairVrm: VRM | null;
  hairPivot: THREE.Group | null;
  glassesGroup: THREE.Group | null;
  loadedOutfit: OutfitStyleId | null;
  loadedHair: HairStyleId | null;
  buildSeq: number;
  nextBlinkAt: number;
  blinkStartAt: number;
  springTick: number;
  springAccumDt: number;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
  config: AvatarConfig;
  lastLabelKey: string;
  disposed: boolean;
}

function buildGlassesAccessory(style: GlassesStyle): THREE.Group {
  const group = new THREE.Group();
  if (style === 'none') return group;

  const frameMat = new THREE.MeshStandardMaterial({
    color: style === 'round' ? '#c8a359' : style === 'half' ? '#3d4554' : '#22242a',
    metalness: style === 'round' ? 0.8 : 0.35,
    roughness: 0.28
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: '#eef8ff',
    transparent: true,
    opacity: 0.2,
    roughness: 0.06,
    reflectivity: 0.9
  });

  // In raw VRoid head-local coords, eyes sit at y≈+0.062, z≈-0.102 (facing -Z)
  const eyeX = 0.032;
  const eyeY = 0.062;
  const rimZ = -0.103;

  if (style === 'round') {
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0024, 10, 24), frameMat);
      rim.position.set(s * eyeX, eyeY, rimZ);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 20), lensMat);
      lens.position.set(s * eyeX, eyeY, rimZ);
      lens.rotation.y = Math.PI;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.09, 6), frameMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(s * (eyeX + 0.025), eyeY + 0.003, rimZ + 0.045);
      group.add(rim, lens, arm);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.003, 0.003), frameMat);
    bridge.position.set(0, eyeY + 0.004, rimZ);
    group.add(bridge);
  } else {
    const isHalf = style === 'half';
    for (const s of [-1, 1]) {
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.0045, 0.004), frameMat);
      topBar.position.set(s * eyeX, eyeY + 0.014, rimZ);
      const leftBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.004, isHalf ? 0.018 : 0.028, 0.004),
        frameMat
      );
      leftBar.position.set(s * eyeX - 0.019, eyeY + (isHalf ? 0.006 : 0), rimZ);
      const rightBar = leftBar.clone();
      rightBar.position.x = s * eyeX + 0.019;
      group.add(topBar, leftBar, rightBar);

      if (!isHalf) {
        const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.0035, 0.004), frameMat);
        botBar.position.set(s * eyeX, eyeY - 0.014, rimZ);
        group.add(botBar);
      }

      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.024), lensMat);
      lens.position.set(s * eyeX, eyeY, rimZ);
      lens.rotation.y = Math.PI;

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.09, 6), frameMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(s * (eyeX + 0.025), eyeY + 0.006, rimZ + 0.045);
      group.add(lens, arm);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0045, 0.004), frameMat);
    bridge.position.set(0, eyeY + 0.01, rimZ);
    group.add(bridge);
  }

  return group;
}

function tintMToonMaterial(mat: THREE.Material, litHex: string, shadeHex?: string): void {
  const mtoon = mat as unknown as MToonMaterial;
  if (mtoon.color) {
    mtoon.color.set(litHex);
  }
  if (mtoon.shadeColorFactor) {
    if (shadeHex) {
      mtoon.shadeColorFactor.set(shadeHex);
    } else {
      const c = new THREE.Color(litHex);
      c.multiplyScalar(0.76);
      mtoon.shadeColorFactor.copy(c);
    }
  }
}

function applyAnimeAppearance(rig: AvatarRig): void {
  const vrm = rig.vrm;
  if (!vrm) return;

  const hairCol = new THREE.Color(rig.config.hairColor);
  const hairShade = hairCol.clone().multiplyScalar(0.68);
  const hairShadeHex = `#${hairShade.getHexString()}`;

  const skinSpec = SKIN_TONES.find((s) => s.id === rig.config.skinTone) ?? SKIN_TONES[0];
  const eyeSpec = EYE_COLOR_OPTIONS.find((e) => e.id === rig.config.eyeColor) ?? EYE_COLOR_OPTIONS[0];
  const outfitTint =
    rig.config.outfitColor === '#ffffff'
      ? '#ffffff'
      : `#${new THREE.Color(rig.config.outfitColor).lerp(new THREE.Color('#ffffff'), 0.42).getHexString()}`;
  const slackLitHex =
    rig.config.outfitColor === '#ffffff'
      ? '#354052'
      : `#${new THREE.Color(rig.config.outfitColor)
          .multiplyScalar(0.45)
          .lerp(new THREE.Color('#2c3442'), 0.55)
          .getHexString()}`;
  const slackShadeHex = `#${new THREE.Color(slackLitHex).multiplyScalar(0.68).getHexString()}`;

  const usingDonorHair = rig.loadedHair !== null && rig.loadedHair !== rig.loadedOutfit;

  const processSceneMaterials = (sceneRoot: THREE.Object3D, isDonor: boolean) => {
    sceneRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      for (const m of mats) {
        if (!m) continue;
        const n = m.name || '';
        if (n.includes('HAIR')) {
          if (!isDonor && usingDonorHair && n.includes('HairBack')) {
            m.visible = false;
          } else {
            m.visible = true;
            tintMToonMaterial(m, rig.config.hairColor, hairShadeHex);
          }
        } else if (n.includes('FaceBrow')) {
          tintMToonMaterial(m, rig.config.hairColor, hairShadeHex);
        } else if (n.includes('EyeIris')) {
          tintMToonMaterial(m, eyeSpec.color, eyeSpec.color);
        } else if (n.includes('SKIN')) {
          tintMToonMaterial(m, skinSpec.hex, skinSpec.shade);
        } else if (n.includes('CLOTH')) {
          if (n.includes('Tops') || n.includes('AccessoryNeck')) {
            tintMToonMaterial(m, outfitTint);
          } else if (n.includes('F00_001_01_Pants')) {
            // Tailored school trousers from converted female uniform slacks material
            tintMToonMaterial(m, slackLitHex, slackShadeHex);
          } else {
            // Natural trousers / shoes preserve authentic base textures
            tintMToonMaterial(m, '#ffffff');
          }
        }
      }
    });
  };

  processSceneMaterials(vrm.scene, false);
  if (rig.hairVrm) {
    processSceneMaterials(rig.hairVrm.scene, true);
  }

  // Update 3D glasses on head bone
  const headBone = vrm.humanoid.getRawBoneNode('head');
  if (headBone) {
    if (rig.glassesGroup) {
      headBone.remove(rig.glassesGroup);
      rig.glassesGroup = null;
    }
    if (rig.config.glasses !== 'none') {
      const glasses = buildGlassesAccessory(rig.config.glasses);
      headBone.add(glasses);
      rig.glassesGroup = glasses;
    }
  }
}

async function mountDonorHair(hairId: HairStyleId): Promise<{ vrm: VRM; pivot: THREE.Group }> {
  const buf = await fetchVrmBuffer(hairId);
  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const gltf = await loader.parseAsync(buf, '');
  const donorVrm = gltf.userData.vrm as VRM;
  // Do NOT rotate donorVrm: it mounts inside the rotated base VRM's head bone

  donorVrm.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const isHairMesh = obj.name.includes('Hair');
      obj.visible = isHairMesh;
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.frustumCulled = false;
    }
  });

  await nextFrameYield();
  donorVrm.update(0);
  donorVrm.scene.updateMatrixWorld(true);
  const donorHead = donorVrm.humanoid.getRawBoneNode('head');
  const headWorld = donorHead
    ? donorHead.getWorldPosition(new THREE.Vector3())
    : new THREE.Vector3(0, 1.42, 0);

  const pivot = new THREE.Group();
  donorVrm.scene.position.set(-headWorld.x, -headWorld.y, -headWorld.z);
  pivot.add(donorVrm.scene);

  for (let i = 0; i < 8; i++) {
    donorVrm.update(1 / 60);
  }

  return { vrm: donorVrm, pivot };
}

function disposeMountedHair(rig: AvatarRig): void {
  if (rig.hairPivot && rig.hairPivot.parent) {
    rig.hairPivot.parent.remove(rig.hairPivot);
  }
  if (rig.hairVrm) {
    VRMUtils.deepDispose(rig.hairVrm.scene);
  }
  rig.hairPivot = null;
  rig.hairVrm = null;
}

async function loadAnimeVrmForRig(
  rig: AvatarRig,
  config: AvatarConfig,
  seq: number
): Promise<void> {
  try {
    const outfitId = config.outfitStyle;
    const hairId = config.hairStyle;

    // Fast path: only colors / face / glasses changed
    if (rig.vrm && rig.loadedOutfit === outfitId && rig.loadedHair === hairId) {
      applyAnimeAppearance(rig);
      return;
    }

    // Medium path: same outfit base VRM, only hair swapped
    if (rig.vrm && rig.loadedOutfit === outfitId) {
      disposeMountedHair(rig);
      const isCrossHair = hairId !== outfitId;
      rig.vrm.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.name.includes('Hair')) {
          obj.visible = !isCrossHair;
        }
      });

      if (isCrossHair) {
        const mounted = await enqueueParseTask(rig.priority, () => mountDonorHair(hairId));
        if (rig.disposed || rig.buildSeq !== seq) {
          VRMUtils.deepDispose(mounted.vrm.scene);
          return;
        }
        const headBone = rig.vrm.humanoid.getRawBoneNode('head');
        if (headBone) {
          headBone.add(mounted.pivot);
          rig.hairVrm = mounted.vrm;
          rig.hairPivot = mounted.pivot;
        }
      }
      rig.loadedHair = hairId;
      applyAnimeAppearance(rig);
      return;
    }

    // Yield one macrotask tick before starting full load so React StrictMode unmount-remount cancels without queuing duplicate work
    await nextTaskTick();
    if (rig.disposed || rig.buildSeq !== seq) return;

    // Full load: outfit VRM + shared humanoid animation clips + retarget + warmup, all serialized by priority
    // so two characters never stack heavy CPU parsing/retargeting or GPU uploads onto the same frame.
    const isCrossHair = hairId !== outfitId;
    pendingAvatarLoads += 1;
    totalQueuedLoads += 1;
    notifyLoadListeners();

    // Prefetch model & animation buffers concurrently while build queue works sequentially
    void fetchVrmBuffer(outfitId).catch(() => {});
    void fetchAnimationClips().catch(() => {});
    if (isCrossHair) {
      void fetchVrmBuffer(hairId).catch(() => {});
    }

    try {
      const built = await enqueueParseTask(rig.priority, async () => {
        const [buffer, clips] = await Promise.all([
          fetchVrmBuffer(outfitId),
          fetchAnimationClips()
        ]);
        if (rig.disposed || rig.buildSeq !== seq) {
          return false;
        }

        const loader = new GLTFLoader();
        loader.register((p) => new VRMLoaderPlugin(p));
        const gltf = await loader.parseAsync(buffer, '');
        const vrm = gltf.userData.vrm as VRM;
        const sourceClips = clips;

        await nextTaskTick();
        if (rig.disposed || rig.buildSeq !== seq) {
          VRMUtils.deepDispose(vrm.scene);
          return false;
        }

        VRMUtils.combineSkeletons(vrm.scene);
        VRMUtils.rotateVRM0(vrm); // VRM 0.x VRoid models face -Z -> rotate PI to face +Z

        // Fixed height normalization for uniform Male (1.74m) & Female (1.62m) silhouettes
        const rawH = ANIME_MODEL_HEIGHTS[outfitId] || 1.65;
        const targetH = config.gender === 'male' ? 1.74 : 1.62;
        const scaleFactor = targetH / rawH;
        vrm.scene.scale.setScalar(scaleFactor);

        vrm.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            if (isCrossHair && obj.name.includes('Hair')) {
              obj.visible = false;
            }
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const isOutlineMesh = mats.some((m) => (m as { isOutline?: boolean } | null)?.isOutline);
            const isFaceOrHairDetail = mats.some((m) => {
              const mn = m?.name || '';
              return (
                mn.includes('HAIR') ||
                mn.includes('EYE') ||
                mn.includes('FaceMouth') ||
                mn.includes('FaceBrow') ||
                mn.includes('FaceEyelash') ||
                mn.includes('FaceEyeline')
              );
            });
            obj.castShadow = !isOutlineMesh && !isFaceOrHairDetail;
            obj.receiveShadow = false;
            obj.frustumCulled = false;
          }
        });

        vrm.update(0);
        vrm.scene.updateMatrixWorld(true);

        // Retarget Quaternius CC0 animations onto this VRM's normalized skeleton
        const retargeted = retargetHumanoidAnimationClips(sourceClips, vrm, READING_CLIP_NAMES);
        await nextTaskTick();
        if (rig.disposed || rig.buildSeq !== seq) {
          VRMUtils.deepDispose(vrm.scene);
          return false;
        }
        const mixer = new THREE.AnimationMixer(vrm.scene);

        const findClip = (name: string) => retargeted.find((c) => c.name === name);
        const idleClip = findClip('Idle_Loop');
        const walkClip = findClip('Walk_Loop') ?? findClip('Walk_Formal_Loop');
        const sitClip = findClip('Sitting_Idle_Loop');

        const actions: Partial<Record<AvatarAnimState, THREE.AnimationAction>> = {};
        if (idleClip) actions.idle = mixer.clipAction(idleClip);
        if (walkClip) actions.walk = mixer.clipAction(walkClip);
        if (sitClip) actions.sit = mixer.clipAction(sitClip);

        // Measure standing shoe sole clearance & exact seated ankle/thigh alignment so
        // characters rest flush on both the seat cushion and floor across all body heights.
        let nextStandOffsetY = 0;
        let soleOffset = 0.12;
        if (actions.idle) {
          actions.idle.play();
          mixer.setTime(0);
          vrm.update(0);
          vrm.scene.updateMatrixWorld(true);
          const idleMinY = measureStandingShoeMinY(vrm);
          const idleFoot = vrm.humanoid.getRawBoneNode('leftFoot');
          if (Number.isFinite(idleMinY)) {
            nextStandOffsetY = Math.max(0, -idleMinY);
            if (idleFoot) {
              soleOffset = idleFoot.getWorldPosition(_measureVec).y - idleMinY;
            }
          }
          actions.idle.stop();
        }

        const nextSitOffset = new THREE.Vector2(0, 0);
        if (actions.sit) {
          actions.sit.play();
          mixer.setTime(0);
          vrm.update(0);
          const savedPose: SavedBoneQuats = new Map();
          applySeatedBasePose(vrm, 1, savedPose);
          vrm.update(0);
          vrm.scene.updateMatrixWorld(true);

          const thighNode = vrm.humanoid.getRawBoneNode('leftUpperLeg');
          const leftFoot = vrm.humanoid.getRawBoneNode('leftFoot');
          const rightFoot = vrm.humanoid.getRawBoneNode('rightFoot');
          const thighZ = thighNode ? thighNode.getWorldPosition(_measureVec).z : -0.23;

          if (leftFoot && rightFoot) {
            const lowestAnkleY = Math.min(
              leftFoot.getWorldPosition(_measureVec).y,
              rightFoot.getWorldPosition(_measureVecB).y
            );
            nextSitOffset.set(soleOffset + 0.008 - lowestAnkleY, -0.015 - thighZ);
          } else if (thighNode) {
            const thighWorld = thighNode.getWorldPosition(_measureVec);
            nextSitOffset.set(0.55 - thighWorld.y, -0.015 - thighWorld.z);
          }

          restoreSavedBoneQuats(savedPose);
          actions.sit.stop();
        }

        // Start in idle pose smoothly
        const initialAction = actions.idle ?? actions.walk ?? actions.sit ?? null;
        if (initialAction) {
          initialAction.reset().play();
          mixer.update(0);
        }

        for (let i = 0; i < 8; i++) {
          vrm.update(1 / 60);
        }

        let nextHairVrm: VRM | null = null;
        let nextHairPivot: THREE.Group | null = null;
        if (isCrossHair) {
          await nextTaskTick();
          if (rig.disposed || rig.buildSeq !== seq) {
            VRMUtils.deepDispose(vrm.scene);
            return false;
          }
          const mounted = await mountDonorHair(hairId);
          if (rig.disposed || rig.buildSeq !== seq) {
            VRMUtils.deepDispose(mounted.vrm.scene);
            VRMUtils.deepDispose(vrm.scene);
            return false;
          }
          const headBone = vrm.humanoid.getRawBoneNode('head');
          if (headBone) {
            headBone.add(mounted.pivot);
            nextHairVrm = mounted.vrm;
            nextHairPivot = mounted.pivot;
          }
        }

        // Swap out previous VRM cleanly
        disposeMountedHair(rig);
        if (rig.mixer && rig.vrm) {
          rig.mixer.stopAllAction();
          rig.mixer.uncacheRoot(rig.vrm.scene);
        }
        if (rig.vrm) {
          rig.modelHolder.remove(rig.vrm.scene);
          VRMUtils.deepDispose(rig.vrm.scene);
        }

        rig.vrm = vrm;
        rig.mixer = mixer;
        rig.actions = actions;
        rig.activeAction = initialAction;
        rig.activeAnimState = 'idle';
        rig.standOffsetY = nextStandOffsetY;
        rig.sitOffset.copy(nextSitOffset);
        rig.hairVrm = nextHairVrm;
        rig.hairPivot = nextHairPivot;
        rig.glassesGroup = null;
        rig.loadedOutfit = outfitId;
        rig.loadedHair = hairId;
        rig.modelHolder.visible = false;
        rig.modelHolder.add(vrm.scene);

        applyAnimeAppearance(rig);
        return true;
      });

      if (!built || rig.disposed || rig.buildSeq !== seq) return;

      // Run async GPU shader compilation & texture pre-upload OUTSIDE the CPU parse queue
      // so subsequent characters can parse while GPU compiles shaders in parallel.
      if (rig.onBeforeReveal) {
        await rig.onBeforeReveal(rig);
        if (rig.disposed || rig.buildSeq !== seq) return;
      }

      rig.revealProgress = 0;
      rig.modelHolder.scale.setScalar(0.92);
      rig.modelHolder.visible = true;
      rig.loadingRing.visible = false;
      rig.labelSprite.visible = rig.showNameplate;
    } finally {
      pendingAvatarLoads = Math.max(0, pendingAvatarLoads - 1);
      if (pendingAvatarLoads === 0) totalQueuedLoads = 0;
      notifyLoadListeners();
    }
  } catch (err) {
    console.error('[AnimeVRM] Failed to load VRM model:', err);
    if (!rig.disposed && rig.buildSeq === seq) {
      rig.loadingRing.visible = false;
      failedAvatarLoads += 1;
      lastAvatarError = err instanceof Error ? err.message : String(err);
      notifyLoadListeners();
    }
  }
}

const _deltaEuler = new THREE.Euler();
const _deltaQuat = new THREE.Quaternion();
const _measureVec = new THREE.Vector3();
const _measureVecB = new THREE.Vector3();

type HumanoidBoneName = Parameters<VRM['humanoid']['getNormalizedBoneNode']>[0];
type SavedBoneQuats = Map<HumanoidBoneName, { node: THREE.Object3D; quat: THREE.Quaternion }>;

function measureStandingShoeMinY(vrm: VRM): number {
  let minY = Infinity;
  vrm.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const pos = mesh.geometry.attributes.position;
    if (!pos) return;
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) skinned.skeleton.update();
    for (let i = 0; i < pos.count; i += 2) {
      // Only sample lower-leg/shoe vertices to keep load-time scan negligible
      if (pos.getY(i) > 0.25) continue;
      if (skinned.isSkinnedMesh) {
        skinned.getVertexPosition(i, _measureVec);
        _measureVec.applyMatrix4(mesh.matrixWorld);
      } else {
        _measureVec.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      }
      if (_measureVec.y < minY) minY = _measureVec.y;
    }
  });
  return minY;
}

function addNormalizedBoneDelta(
  vrm: VRM,
  boneName: HumanoidBoneName,
  rx: number,
  ry: number,
  rz: number,
  weight: number,
  saved?: SavedBoneQuats
): void {
  if (weight <= 0.001) return;
  const node = vrm.humanoid.getNormalizedBoneNode(boneName);
  if (!node) return;
  if (saved && !saved.has(boneName)) {
    saved.set(boneName, { node, quat: node.quaternion.clone() });
  }
  _deltaEuler.set(rx * weight, ry * weight, rz * weight, 'XYZ');
  _deltaQuat.setFromEuler(_deltaEuler);
  node.quaternion.multiply(_deltaQuat);
}

function restoreSavedBoneQuats(saved: SavedBoneQuats): void {
  for (const entry of saved.values()) {
    entry.node.quaternion.copy(entry.quat);
  }
  saved.clear();
}

/**
 * Corrects Quaternius Sitting_Idle_Loop asymmetries (slumped spine, drooping ankles, flared right elbow)
 * so all 6 VRM rigs sit upright inside armrests with shoes resting flat on the floor.
 */
function applySeatedBasePose(vrm: VRM, weight: number, saved?: SavedBoneQuats): void {
  if (weight <= 0.001) return;
  const v0 = vrm.meta?.metaVersion === '0' ? -1 : 1;
  addNormalizedBoneDelta(vrm, 'spine', 0.06 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'leftFoot', -0.34 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'rightFoot', -0.34 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'leftUpperLeg', -0.06 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'rightUpperLeg', -0.06 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'leftLowerLeg', 0.06 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'rightLowerLeg', 0.06 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'leftUpperArm', 0, 0, -0.06 * v0, weight, saved);
  addNormalizedBoneDelta(vrm, 'rightUpperArm', 0, 0, 0.1 * v0, weight, saved);
  addNormalizedBoneDelta(vrm, 'rightLowerArm', 0, 0, -0.04 * v0, weight, saved);
}

function applySeatedReadingPose(
  vrm: VRM,
  time: number,
  weight: number,
  saved?: SavedBoneQuats
): void {
  if (weight <= 0.001) return;
  const v0 = vrm.meta?.metaVersion === '0' ? -1 : 1;
  const pageWave = Math.max(0, Math.sin(time * 0.85)) ** 2;
  const headBob = Math.sin(time * 1.1) * 0.02 + 0.16;

  addNormalizedBoneDelta(vrm, 'head', headBob * v0, Math.sin(time * 0.35) * 0.035, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'spine', 0.04 * v0, 0, 0, weight, saved);
  addNormalizedBoneDelta(vrm, 'leftUpperArm', 0.02 * v0, 0.07 * v0, -0.03 * v0, weight, saved);
  addNormalizedBoneDelta(vrm, 'leftLowerArm', 0, 0.06 * v0, -0.02 * v0, weight, saved);
  addNormalizedBoneDelta(
    vrm,
    'rightUpperArm',
    0.02 * v0,
    (-0.07 - pageWave * 0.05) * v0,
    0.03 * v0,
    weight,
    saved
  );
  addNormalizedBoneDelta(
    vrm,
    'rightLowerArm',
    0,
    (-0.06 - pageWave * 0.1) * v0,
    0.02 * v0,
    weight,
    saved
  );
}

export function createAvatarRig(
  config: AvatarConfig,
  name: string,
  priority = 10,
  options: CreateAvatarRigOptions = {}
): AvatarRig {
  const root = new THREE.Group();
  const modelHolder = new THREE.Group();
  root.add(modelHolder);

  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 24),
    new THREE.MeshBasicMaterial({
      color: '#1a1510',
      transparent: true,
      opacity: 0.22,
      depthWrite: false
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.008;
  root.add(contactShadow);

  const loadingRing = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 0.24, 24),
    new THREE.MeshBasicMaterial({
      color: '#3b7a5e',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    })
  );
  loadingRing.rotation.x = -Math.PI / 2;
  loadingRing.position.y = 0.03;
  root.add(loadingRing);

  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 380;
  labelCanvas.height = 96;
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.colorSpace = THREE.SRGBColorSpace;
  const labelSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: labelTexture, transparent: true, depthTest: false })
  );
  labelSprite.position.set(0, 1.94, 0);
  labelSprite.scale.set(1.5, 0.38, 1);
  labelSprite.renderOrder = 20;
  // Hide floating nameplate until the VRM finishes loading so empty seats never show orphaned labels
  labelSprite.visible = false;
  root.add(labelSprite);

  const rig: AvatarRig = {
    root,
    modelHolder,
    loadingRing,
    priority,
    showNameplate: options.showNameplate ?? true,
    revealProgress: 0,
    onBeforeReveal: options.onBeforeReveal,
    vrm: null,
    mixer: null,
    actions: {},
    activeAction: null,
    activeAnimState: 'idle',
    sitBlend: 0,
    readingBlend: 0,
    standOffsetY: 0,
    sitOffset: new THREE.Vector2(0, 0),
    hairVrm: null,
    hairPivot: null,
    glassesGroup: null,
    loadedOutfit: null,
    loadedHair: null,
    buildSeq: 1,
    nextBlinkAt: 2 + Math.random() * 3,
    blinkStartAt: -1,
    springTick: Math.floor(Math.random() * 3),
    springAccumDt: 0,
    labelSprite,
    labelCanvas,
    labelTexture,
    config: { ...config },
    lastLabelKey: '',
    disposed: false
  };

  updateAvatarNameplate(rig, name, false, null, 0);
  void loadAnimeVrmForRig(rig, config, rig.buildSeq);

  return rig;
}

export function applyAvatarCustomization(rig: AvatarRig, next: AvatarConfig): void {
  rig.config = { ...next };
  rig.buildSeq += 1;
  void loadAnimeVrmForRig(rig, next, rig.buildSeq);
}

export function disposeAvatarRig(rig: AvatarRig): void {
  rig.disposed = true;
  disposeMountedHair(rig);
  if (rig.mixer && rig.vrm) {
    rig.mixer.stopAllAction();
    rig.mixer.uncacheRoot(rig.vrm.scene);
  }
  rig.mixer = null;
  rig.actions = {};
  rig.activeAction = null;
  if (rig.vrm) {
    VRMUtils.deepDispose(rig.vrm.scene);
    rig.vrm = null;
  }
  rig.labelTexture.dispose();
}

export function updateAvatarNameplate(
  rig: AvatarRig,
  name: string,
  isReading: boolean,
  bookTitle: string | null,
  remainingSeconds: number
): void {
  const mins = Math.floor(Math.max(0, remainingSeconds) / 60);
  const secs = Math.floor(Math.max(0, remainingSeconds) % 60);
  const timerStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const key = `${name}|${isReading}|${bookTitle ?? ''}|${isReading ? timerStr : ''}`;
  if (key === rig.lastLabelKey) return;
  rig.lastLabelKey = key;

  const ctx = rig.labelCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, 380, 96);

  ctx.fillStyle = isReading ? 'rgba(24, 38, 32, 0.86)' : 'rgba(28, 30, 36, 0.76)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 352, 68, 22);
  ctx.fill();

  ctx.strokeStyle = isReading ? 'rgba(229, 190, 122, 0.78)' : 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#faf6ee';
  ctx.font = '600 23px system-ui, "Microsoft YaHei", sans-serif';

  if (isReading) {
    const shortBook = bookTitle ? bookTitle.slice(0, 11) : '阅读中';
    ctx.fillText(`${name} · ${timerStr}`, 190, 44);
    ctx.fillStyle = '#e7c98f';
    ctx.font = '500 18px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText(shortBook, 190, 69);
  } else {
    ctx.fillText(name, 190, 56);
  }

  rig.labelTexture.needsUpdate = true;
}

export function animateAvatarRig(
  rig: AvatarRig,
  params: {
    time: number;
    speed: number;
    isSitting: boolean;
    isReading: boolean;
    bookColor?: string | null;
  },
  dt: number
): void {
  const { time, speed, isSitting, isReading } = params;
  const alpha = Math.min(1, dt * 11);

  if (rig.loadingRing.visible) {
    rig.loadingRing.rotation.z += dt * 3;
  }

  rig.labelSprite.position.y = THREE.MathUtils.lerp(
    rig.labelSprite.position.y,
    isSitting ? 1.54 : 1.9,
    alpha
  );

  const vrm = rig.vrm;
  const mixer = rig.mixer;
  rig.labelSprite.visible = rig.showNameplate && Boolean(vrm) && rig.modelHolder.visible;
  if (!vrm || !mixer) return;

  if (rig.revealProgress < 1) {
    rig.revealProgress = Math.min(1, rig.revealProgress + dt * 3.4);
    const ease = 1 - Math.pow(1 - rig.revealProgress, 3);
    rig.modelHolder.scale.setScalar(0.92 + 0.08 * ease);
  }

  // Crossfade between motion-authored Idle / Walk / Sit clips
  const desiredState: AvatarAnimState = isSitting ? 'sit' : speed > 0.15 ? 'walk' : 'idle';
  const nextAction = rig.actions[desiredState] ?? rig.actions.idle ?? rig.activeAction;

  if (nextAction && nextAction !== rig.activeAction) {
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    if (rig.activeAction) {
      nextAction.crossFadeFrom(rig.activeAction, 0.22, false);
    }
    rig.activeAction = nextAction;
    rig.activeAnimState = desiredState;
  }

  if (desiredState === 'walk' && rig.actions.walk) {
    rig.actions.walk.timeScale = THREE.MathUtils.clamp(speed / 1.55, 0.65, 1.45);
  } else if (rig.activeAction) {
    rig.activeAction.timeScale = 1.0;
  }

  mixer.update(dt);

  // Align seated hips & standing shoe soles cleanly onto chair cushion and floor
  const targetY = isSitting ? rig.sitOffset.x : rig.standOffsetY;
  const targetZ = isSitting ? rig.sitOffset.y : 0;
  vrm.scene.position.y = THREE.MathUtils.lerp(vrm.scene.position.y, targetY, alpha);
  vrm.scene.position.z = THREE.MathUtils.lerp(vrm.scene.position.z, targetZ, alpha);

  rig.sitBlend = THREE.MathUtils.lerp(rig.sitBlend, isSitting ? 1 : 0, alpha);
  rig.readingBlend = THREE.MathUtils.lerp(
    rig.readingBlend,
    isSitting && isReading ? 1 : 0,
    Math.min(1, dt * 6)
  );

  // Save pure mixer normalized bone quaternions and restore right after vrm.update(dt),
  // preventing Three.js PropertyMixer from accumulating deltas across constant keyframes.
  const savedPose: SavedBoneQuats = new Map();
  applySeatedBasePose(vrm, rig.sitBlend, savedPose);
  applySeatedReadingPose(vrm, time, rig.readingBlend, savedPose);

  // Anime facial expression + natural blinking (avoid Object.keys allocation per frame)
  const em = vrm.expressionManager;
  if (em) {
    const face = rig.config.faceStyle;
    em.setValue('happy', face === 'smile' ? 0.45 : face === 'bright' ? 0.78 : 0);
    em.setValue('relaxed', face === 'cool' ? 0.32 : face === 'cozy' ? 0.58 : face === 'calm' ? 0.12 : 0);

    if (time >= rig.nextBlinkAt) {
      rig.blinkStartAt = time;
      rig.nextBlinkAt = time + 2.4 + Math.random() * 3.8;
    }
    const elapsedBlink = time - rig.blinkStartAt;
    let blinkVal = face === 'cozy' ? 0.52 : 0;
    if (rig.blinkStartAt >= 0 && elapsedBlink < 0.18) {
      blinkVal = Math.max(blinkVal, Math.sin((Math.PI * elapsedBlink) / 0.18));
    }
    em.setValue('blink', blinkVal);
  }

  rig.springTick += 1;
  rig.springAccumDt += dt;
  const shouldStepSpring = !isSitting || speed > 0.15 || rig.springTick % 3 === 0;
  if (shouldStepSpring) {
    const springDt = Math.min(0.05, rig.springAccumDt);
    rig.springAccumDt = 0;
    vrm.update(springDt);
    if (rig.hairVrm) {
      rig.hairVrm.update(springDt);
    }
  } else {
    vrm.humanoid.update();
    vrm.lookAt?.update(dt);
    vrm.expressionManager?.update();
    vrm.nodeConstraintManager?.update();
  }
  restoreSavedBoneQuats(savedPose);
}
