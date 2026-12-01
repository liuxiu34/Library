import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  LIBRARY_BAY_LAYOUTS,
  SEAT_LAYOUTS,
  type LibraryBaySpec
} from '../data/presets';
import { getCompartmentCallRange, INITIAL_CATALOG_BOOKS } from '../data/catalog';
import type { SeatLayout, ShelfBookHitInfo } from '../types/room';
import { buildOpenBookShell, createDecorativeBookMaterials } from './deskBookBuilder';
import {
  createBlotterTexture,
  createBookClothBumpTexture,
  createBookClothTexture,
  createBookPageBlockTexture,
  createBookSpineLabelTexture,
  createBookSpineTitleAtlas,
  createBorrowedBadgeTexture,
  createDoorGlassTexture,
  createDriftingCloudsTexture,
  createFabricBumpTexture,
  createKioskScreenTexture,
  createOakFloorTextures,
  createPlasterBumpTexture,
  createPlasterWallTexture,
  createRugTexture,
  createShelfLabelAtlas,
  createShelfPlaqueTexture,
  createSignTexture,
  createWallArtTexture,
  createWallClockTexture,
  createWindowSeascapeTexture,
  createWoodBumpTexture,
  createWoodTableTexture
} from './textures';

export interface SeatVisualHandle {
  layout: SeatLayout;
  hitMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  lampShadeMat: THREE.MeshStandardMaterial;
  lampBulbMat: THREE.MeshStandardMaterial;
  lampGlowSprite: THREE.Sprite;
  deskBookGroup: THREE.Group;
  deskBookCoverMat: THREE.MeshStandardMaterial;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTexture: THREE.CanvasTexture;
  lastBadgeKey: string;
}

export interface RoomVisuals {
  group: THREE.Group;
  seatHandles: Map<string, SeatVisualHandle>;
  hitMeshes: THREE.Object3D[];
  shelfBookHitMeshes: THREE.Object3D[];
  obstacleMeshes: THREE.Object3D[];
  updateBackdrop: (elapsedTime: number) => void;
  setHighlightedBay: (bayId: string | null, faceIdx?: number) => void;
  updateShelfCatalog: (books: ShelfBookHitInfo[]) => void;
}

function createGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 226, 152, 0.92)');
  grad.addColorStop(0.42, 'rgba(255, 200, 112, 0.34)');
  grad.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface MergePart {
  geo: THREE.BufferGeometry;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

const _tmpMatrix = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();

function mergeStaticParts(parts: MergePart[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.geo.index) part.geo.dispose();
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    const px = part.pos?.[0] ?? 0;
    const py = part.pos?.[1] ?? 0;
    const pz = part.pos?.[2] ?? 0;
    const rx = part.rot?.[0] ?? 0;
    const ry = part.rot?.[1] ?? 0;
    const rz = part.rot?.[2] ?? 0;
    const sx = part.scale?.[0] ?? 1;
    const sy = part.scale?.[1] ?? 1;
    const sz = part.scale?.[2] ?? 1;
    if (px || py || pz || rx || ry || rz || sx !== 1 || sy !== 1 || sz !== 1) {
      _tmpPos.set(px, py, pz);
      _tmpEuler.set(rx, ry, rz);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(sx, sy, sz);
      _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
      g.applyMatrix4(_tmpMatrix);
    }
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  return merged;
}

export const STANDARD_BOOK_THICKNESS = 0.056;
export const MIN_BOOK_THICKNESS = 0.032;
export const MAX_BOOK_THICKNESS = 0.092;
export const STANDARD_BOOK_HEIGHT = 0.335;
export const STANDARD_BOOK_DEPTH = 0.235;

/**
 * Compute physical spine thickness (meters) from the raw source text byte length.
 * Larger source texts produce proportionally thicker volumes within safe shelf bounds;
 * returns STANDARD_BOOK_THICKNESS when no file size is provided yet.
 */
export function computeBookThicknessFromBytes(textBytes?: number | null): number {
  if (typeof textBytes !== 'number' || !Number.isFinite(textBytes) || textBytes <= 0) {
    return STANDARD_BOOK_THICKNESS;
  }
  const kb = Math.max(8, textBytes / 1024);
  const norm = THREE.MathUtils.clamp((Math.log10(kb) - 0.9) / 2.9, 0, 1);
  return MIN_BOOK_THICKNESS + Math.pow(norm, 0.92) * (MAX_BOOK_THICKNESS - MIN_BOOK_THICKNESS);
}

interface BookshelfMeshSet {
  woodGeo: THREE.BufferGeometry;
  brassGeo: THREE.BufferGeometry;
  levels: number;
  shelfStartY: number;
  tierSpacing: number;
  faceOffsetZ: number;
  labelPlateOffsetZ: number;
  plankThick: number;
  plaqueZ: number;
  plaqueY: number;
}

/**
 * Architectural library shelving with stepped plinth base, fluted front pilasters,
 * three-column vertical dividers, beveled shelf lips, stepped crown cornice,
 * and brushed brass plaque frames & shelf index card holders directly beneath books.
 */
function createBookshelfGeometry(
  width: number,
  height: number,
  depth: number,
  doubleSided: boolean
): BookshelfMeshSet {
  const levels = 5;
  const plinthH = 0.16;
  const crownStart = height / 2 - 0.19;
  const usableBottom = -height / 2 + plinthH;
  const tierSpacing = (crownStart - usableBottom) / levels;
  const plankThick = 0.048;
  const innerH = crownStart - usableBottom;
  const innerCenterY = (crownStart + usableBottom) * 0.5;
  const sideThick = 0.068;
  const divThick = 0.044;
  const backThick = doubleSided ? 0.048 : 0.042;

  const woodParts: MergePart[] = [
    // Recessed stepped kickplate & beveled plinth molding (strictly below usableBottom - plankThick)
    { geo: new RoundedBoxGeometry(width - 0.05, 0.068, depth - 0.06, 1, 0.008), pos: [0, -height / 2 + 0.034, 0] },
    { geo: new RoundedBoxGeometry(width + 0.05, 0.052, depth + 0.048, 2, 0.012), pos: [0, usableBottom - plankThick - 0.024, 0] },
    // Back spine panel (beveled solid core)
    {
      geo: new RoundedBoxGeometry(width - sideThick * 1.95, innerH, backThick, 1, 0.006),
      pos: [0, innerCenterY, doubleSided ? 0 : -depth / 2 + backThick * 0.5]
    },
    // Outer side uprights + beveled column dividers
    { geo: new RoundedBoxGeometry(sideThick, innerH + 0.02, depth, 2, 0.009), pos: [-width / 2 + sideThick * 0.5, innerCenterY, 0] },
    { geo: new RoundedBoxGeometry(sideThick, innerH + 0.02, depth, 2, 0.009), pos: [width / 2 - sideThick * 0.5, innerCenterY, 0] },
    {
      geo: new RoundedBoxGeometry(divThick, innerH - plankThick, depth - 0.024, 2, 0.007),
      pos: [-width / 6, innerCenterY, doubleSided ? 0 : backThick * 0.4]
    },
    {
      geo: new RoundedBoxGeometry(divThick, innerH - plankThick, depth - 0.024, 2, 0.007),
      pos: [width / 6, innerCenterY, doubleSided ? 0 : backThick * 0.4]
    },
    // Classical upper frieze, necking fillet & 3-tier stepped crown cornice molding
    {
      geo: new RoundedBoxGeometry(width + 0.036, 0.195, depth + 0.034, 2, 0.012),
      pos: [0, height / 2 - 0.085, 0]
    },
    {
      geo: new RoundedBoxGeometry(width + 0.06, 0.028, depth + 0.056, 2, 0.008),
      pos: [0, crownStart + 0.012, 0]
    },
    {
      geo: new RoundedBoxGeometry(width + 0.12, 0.066, depth + 0.1, 2, 0.016),
      pos: [0, height / 2 + 0.038, 0]
    },
    {
      geo: new RoundedBoxGeometry(width + 0.19, 0.044, depth + 0.16, 2, 0.013),
      pos: [0, height / 2 + 0.085, 0]
    }
  ];

  const brassParts: MergePart[] = [];
  const faces = doubleSided ? [1, -1] : [1];

  // Beadboard vertical stiles along back panel so gaps behind shorter books show tailored joinery
  const backBeadXs = [-1.25, -1.03, -0.8, -0.24, 0, 0.24, 0.8, 1.03, 1.25];
  for (const dir of faces) {
    const beadZ = doubleSided ? dir * (backThick * 0.5 + 0.003) : -depth / 2 + backThick + 0.003;
    for (const bx of backBeadXs) {
      woodParts.push({
        geo: new RoundedBoxGeometry(0.018, innerH - plankThick, 0.008, 1, 0.002),
        pos: [bx, innerCenterY, beadZ]
      });
    }

    const frontEdgeZ = dir * (depth / 2 + 0.012);
    // Beveled front nose molding on intermediate column dividers
    for (const divX of [-width / 6, width / 6]) {
      woodParts.push({
        geo: new RoundedBoxGeometry(0.05, innerH - plankThick, 0.018, 2, 0.006),
        pos: [divX, innerCenterY, dir * (depth / 2 - 0.002)]
      });
    }

    // Fluted front pilasters with stepped plinth & capital collars + brushed brass inlay bands
    for (const px of [-width / 2 + 0.038, width / 2 - 0.038]) {
      woodParts.push(
        {
          geo: new RoundedBoxGeometry(0.08, innerH, 0.024, 2, 0.007),
          pos: [px, innerCenterY, frontEdgeZ]
        },
        // Pilaster base block & capital collar
        {
          geo: new RoundedBoxGeometry(0.094, 0.078, 0.034, 2, 0.008),
          pos: [px, usableBottom + 0.039, frontEdgeZ + dir * 0.003]
        },
        {
          geo: new RoundedBoxGeometry(0.094, 0.072, 0.034, 2, 0.008),
          pos: [px, crownStart - 0.036, frontEdgeZ + dir * 0.003]
        }
      );
      // 3 fine vertical flutes / reeds on each pilaster face
      for (const rx of [-0.019, 0, 0.019]) {
        woodParts.push({
          geo: new THREE.CylinderGeometry(0.0052, 0.0052, innerH - 0.18, 6),
          pos: [px + rx, innerCenterY, frontEdgeZ + dir * 0.012]
        });
      }
      brassParts.push(
        {
          geo: new RoundedBoxGeometry(0.078, 0.016, 0.01, 1, 0.003),
          pos: [px, usableBottom + 0.086, frontEdgeZ + dir * 0.014]
        },
        {
          geo: new RoundedBoxGeometry(0.078, 0.016, 0.01, 1, 0.003),
          pos: [px, crownStart - 0.08, frontEdgeZ + dir * 0.014]
        }
      );
    }

    // 4-sided chamfered brass plaque bezel + 4 corner rosettes on upper frieze
    const plaqueCenterY = height / 2 - 0.085;
    const plaqueFrameZ = dir * ((depth + 0.03) * 0.5 + 0.008);
    brassParts.push(
      { geo: new RoundedBoxGeometry(1.168, 0.022, 0.016, 1, 0.004), pos: [0, plaqueCenterY + 0.132, plaqueFrameZ] },
      { geo: new RoundedBoxGeometry(1.168, 0.022, 0.016, 1, 0.004), pos: [0, plaqueCenterY - 0.132, plaqueFrameZ] },
      { geo: new RoundedBoxGeometry(0.022, 0.284, 0.016, 1, 0.004), pos: [-0.575, plaqueCenterY, plaqueFrameZ] },
      { geo: new RoundedBoxGeometry(0.022, 0.284, 0.016, 1, 0.004), pos: [0.575, plaqueCenterY, plaqueFrameZ] }
    );
    for (const [rx, ry] of [
      [-0.575, plaqueCenterY + 0.132],
      [0.575, plaqueCenterY + 0.132],
      [-0.575, plaqueCenterY - 0.132],
      [0.575, plaqueCenterY - 0.132]
    ]) {
      brassParts.push({
        geo: new THREE.CylinderGeometry(0.014, 0.014, 0.022, 8),
        pos: [rx, ry, plaqueFrameZ + dir * 0.003],
        rot: [Math.PI / 2, 0, 0]
      });
    }
  }

  for (let i = 0; i <= levels; i++) {
    const sy = usableBottom + i * tierSpacing;
    woodParts.push({
      geo: new RoundedBoxGeometry(width - sideThick * 1.9, plankThick, depth + 0.012, 2, 0.01),
      pos: [0, sy - plankThick * 0.5, 0]
    });
    if (i < levels) {
      for (const dir of faces) {
        // Subtle under-shelf cove apron molding
        woodParts.push({
          geo: new RoundedBoxGeometry(width - sideThick * 2.1, 0.014, 0.022, 1, 0.004),
          pos: [0, sy - plankThick - 0.006, dir * (depth / 2 - 0.016)]
        });
        const cardBackZ = dir * (depth / 2 + 0.008);
        const railZ = dir * (depth / 2 + 0.012);
        for (const colCenter of [-width * 0.326, 0, width * 0.326]) {
          // Dark wood backing card pocket + 4-piece beveled brass index bezel framing call-number plate
          woodParts.push({
            geo: new RoundedBoxGeometry(0.356, 0.044, 0.005, 1, 0.0015),
            pos: [colCenter, sy - plankThick * 0.5, cardBackZ]
          });
          brassParts.push(
            { geo: new RoundedBoxGeometry(0.36, 0.0055, 0.008, 1, 0.0015), pos: [colCenter, sy - plankThick * 0.5 + 0.02, railZ] },
            { geo: new RoundedBoxGeometry(0.36, 0.0055, 0.008, 1, 0.0015), pos: [colCenter, sy - plankThick * 0.5 - 0.02, railZ] },
            { geo: new RoundedBoxGeometry(0.011, 0.045, 0.008, 1, 0.0015), pos: [colCenter - 0.174, sy - plankThick * 0.5, railZ] },
            { geo: new RoundedBoxGeometry(0.011, 0.045, 0.008, 1, 0.0015), pos: [colCenter + 0.174, sy - plankThick * 0.5, railZ] }
          );
        }
      }
    }
  }

  const safeBookCenterZ = doubleSided
    ? backThick * 0.5 + 0.075 + STANDARD_BOOK_DEPTH * 0.5
    : depth / 2 - STANDARD_BOOK_DEPTH * 0.5 - 0.055;

  return {
    woodGeo: mergeStaticParts(woodParts),
    brassGeo: mergeStaticParts(brassParts),
    levels,
    shelfStartY: height / 2 + usableBottom,
    tierSpacing,
    faceOffsetZ: safeBookCenterZ,
    labelPlateOffsetZ: depth / 2 + 0.0135,
    plankThick,
    plaqueZ: (depth + 0.03) * 0.5 + 0.01,
    plaqueY: height / 2 - 0.085
  };
}

interface FineBookGeometries {
  coverGeo: THREE.BufferGeometry;
  pagesGeo: THREE.BufferGeometry;
  bandsGeo: THREE.BufferGeometry;
  labelGeo: THREE.BufferGeometry;
  bookendGeo: THREE.BufferGeometry;
}

/**
 * Multi-layer upright hardcover book geometries anchored flush at bottom (y = 0) with spine facing +Z.
 */
function createFineBookGeometries(): FineBookGeometries {
  const W = STANDARD_BOOK_THICKNESS;
  const H = STANDARD_BOOK_HEIGHT;
  const D = STANDARD_BOOK_DEPTH;
  const boardT = 0.0044;

  const coverGeo = mergeStaticParts([
    // Left beveled board overhanging page fore-edge
    { geo: new RoundedBoxGeometry(boardT, H, D - 0.009, 1, 0.0015), pos: [-W / 2 + boardT * 0.5, H / 2, -0.0045] },
    // Right beveled board overhanging page fore-edge
    { geo: new RoundedBoxGeometry(boardT, H, D - 0.009, 1, 0.0015), pos: [W / 2 - boardT * 0.5, H / 2, -0.0045] },
    // True cambered half-cylindrical book spine flush at +Z
    {
      geo: new THREE.CylinderGeometry(W * 0.5, W * 0.5, H, 10, 1, false, -Math.PI * 0.5, Math.PI),
      pos: [0, H / 2, D / 2 - 0.009],
      scale: [1, 1, 0.42]
    }
  ]);

  // Inset rounded parchment page block visibly recessed inside overhanging cover boards
  const pagesGeo = new RoundedBoxGeometry(W - boardT * 2.15, H - 0.014, D - 0.018, 1, 0.0022);
  pagesGeo.translate(0, H / 2, -0.005);

  // Curved raised gilt spine hubs wrapping cleanly around the rounded spine + tail crest
  const bandPositions = [0.15, 0.34, 0.56, 0.89];
  const bandParts: MergePart[] = bandPositions.map((frac) => ({
    geo: new THREE.CylinderGeometry(W * 0.522, W * 0.522, 0.0046, 10, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
    pos: [0, H * frac, D / 2 - 0.0082],
    scale: [1, 1, 0.44]
  }));
  bandParts.push({
    geo: new RoundedBoxGeometry(W * 0.44, 0.012, 0.004, 1, 0.0012),
    pos: [0, H * 0.085, D / 2 + 0.0018]
  });
  const bandsGeo = mergeStaticParts(bandParts);

  // Beveled spine title plaque (mapped with archival label texture & tinted per volume)
  const labelGeo = new RoundedBoxGeometry(W * 0.72, H * 0.18, 0.0038, 1, 0.0012);
  labelGeo.translate(0, H * 0.75, D / 2 + 0.0016);

  // Sculpted beveled brushed-brass bookend strictly anchored above shelf surface (y >= 0)
  const bookendGeo = mergeStaticParts([
    { geo: new RoundedBoxGeometry(0.01, 0.175, 0.145, 2, 0.0025), pos: [0.005, 0.0875, 0] },
    { geo: new RoundedBoxGeometry(0.013, 0.014, 0.15, 1, 0.003), pos: [0.005, 0.174, 0] },
    { geo: new RoundedBoxGeometry(0.072, 0.006, 0.145, 1, 0.0018), pos: [0.04, 0.003, 0] }
  ]);

  return { coverGeo, pagesGeo, bandsGeo, labelGeo, bookendGeo };
}

/**
 * Ergonomic curved library armchair geometries shared via InstancedMesh across all 12 seats.
 */
function createChairGeometries(): {
  woodGeo: THREE.BufferGeometry;
  cushionGeo: THREE.BufferGeometry;
  shadowGeo: THREE.BufferGeometry;
} {
  const woodParts: MergePart[] = [
    { geo: new RoundedBoxGeometry(0.54, 0.042, 0.48, 2, 0.016), pos: [0, 0.415, 0] }
  ];

  for (const [lx, lz, rx, rz] of [
    [-0.22, -0.20, -0.08, 0.08],
    [0.22, -0.20, -0.08, -0.08],
    [-0.22, 0.20, 0.08, 0.08],
    [0.22, 0.20, 0.08, -0.08]
  ]) {
    woodParts.push({
      geo: new THREE.CylinderGeometry(0.021, 0.014, 0.425, 10),
      pos: [lx, 0.208, lz],
      rot: [rx, 0, rz]
    });
  }

  // Subtle lower H-stretcher rungs joining splayed chair legs
  woodParts.push(
    { geo: new THREE.CylinderGeometry(0.011, 0.011, 0.41, 8), pos: [-0.216, 0.15, 0], rot: [Math.PI / 2, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.011, 0.011, 0.41, 8), pos: [0.216, 0.15, 0], rot: [Math.PI / 2, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.011, 0.011, 0.432, 8), pos: [0, 0.15, 0], rot: [0, 0, Math.PI / 2] }
  );

  for (const bx of [-0.245, 0.245]) {
    const postCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx, 0.42, -0.215),
      new THREE.Vector3(bx * 1.04, 0.65, -0.25),
      new THREE.Vector3(bx * 1.02, 0.87, -0.235)
    ]);
    woodParts.push({ geo: new THREE.TubeGeometry(postCurve, 10, 0.018, 8, false) });

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx * 1.04, 0.655, -0.235),
      new THREE.Vector3(bx * 1.19, 0.635, -0.04),
      new THREE.Vector3(bx * 1.17, 0.61, 0.13),
      new THREE.Vector3(bx * 1.09, 0.425, 0.17)
    ]);
    woodParts.push({ geo: new THREE.TubeGeometry(armCurve, 12, 0.017, 8, false) });
  }

  const topRailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.255, 0.885, -0.23),
    new THREE.Vector3(-0.14, 0.896, -0.256),
    new THREE.Vector3(0, 0.9, -0.266),
    new THREE.Vector3(0.14, 0.896, -0.256),
    new THREE.Vector3(0.255, 0.885, -0.23)
  ]);
  woodParts.push({ geo: new THREE.TubeGeometry(topRailCurve, 14, 0.02, 8, false) });

  const cushionParts: MergePart[] = [
    { geo: new RoundedBoxGeometry(0.50, 0.058, 0.45, 2, 0.026), pos: [0, 0.447, 0] },
    {
      geo: new THREE.CylinderGeometry(1.057, 1.057, 0.23, 18, 1, true, Math.PI - 0.242, 0.484),
      pos: [0, 0.77, 0.792]
    }
  ];

  const shadowGeo = new THREE.CircleGeometry(0.36, 20);
  shadowGeo.rotateX(-Math.PI / 2);

  return {
    woodGeo: mergeStaticParts(woodParts),
    cushionGeo: mergeStaticParts(cushionParts),
    shadowGeo
  };
}

function createLampGeometries(): {
  brassGeo: THREE.BufferGeometry;
  shadeGeo: THREE.BufferGeometry;
  bulbGeo: THREE.BufferGeometry;
} {
  const basePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.098, 0.0),
    new THREE.Vector2(0.098, 0.014),
    new THREE.Vector2(0.088, 0.02),
    new THREE.Vector2(0.072, 0.032),
    new THREE.Vector2(0.048, 0.038),
    new THREE.Vector2(0.028, 0.048),
    new THREE.Vector2(0.016, 0.062)
  ];
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.055, 0),
    new THREE.Vector3(0, 0.22, -0.02),
    new THREE.Vector3(0, 0.34, 0.03),
    new THREE.Vector3(0, 0.36, 0.09)
  ]);
  const brassGeo = mergeStaticParts([
    { geo: new THREE.LatheGeometry(basePts, 20) },
    { geo: new THREE.TubeGeometry(neckCurve, 12, 0.011, 8, false) },
    // Sculpted brass end-caps sealing both ends of the emerald glass shade + side pivot finials
    { geo: new THREE.CylinderGeometry(0.066, 0.066, 0.008, 14, 1, false, 0, Math.PI), pos: [-0.105, 0.33, 0.11], rot: [0, Math.PI / 2, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(0.066, 0.066, 0.008, 14, 1, false, 0, Math.PI), pos: [0.105, 0.33, 0.11], rot: [0, Math.PI / 2, Math.PI / 2] },
    { geo: new THREE.SphereGeometry(0.011, 8, 6), pos: [-0.113, 0.33, 0.11] },
    { geo: new THREE.SphereGeometry(0.011, 8, 6), pos: [0.113, 0.33, 0.11] },
    // Slender pull-chain & brass acorn drop under the shade
    { geo: new THREE.CylinderGeometry(0.0018, 0.0018, 0.078, 6), pos: [0.055, 0.268, 0.092] },
    { geo: new THREE.SphereGeometry(0.0065, 8, 6), pos: [0.055, 0.226, 0.092] }
  ]);
  const shadeGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.21, 14, 1, false, 0, Math.PI);
  const bulbGeo = new THREE.SphereGeometry(0.025, 10, 8);
  return { brassGeo, shadeGeo, bulbGeo };
}

function buildBankerLampHeadFromShared(
  geos: { shadeGeo: THREE.BufferGeometry; bulbGeo: THREE.BufferGeometry },
  shadeMat: THREE.MeshStandardMaterial,
  bulbMat: THREE.MeshStandardMaterial,
  glowTex: THREE.CanvasTexture
): { group: THREE.Group; glowSprite: THREE.Sprite } {
  const lampGroup = new THREE.Group();

  const shade = new THREE.Mesh(geos.shadeGeo, shadeMat);
  shade.rotation.z = Math.PI / 2;
  shade.rotation.y = Math.PI / 2;
  shade.position.set(0, 0.33, 0.11);
  lampGroup.add(shade);

  const bulb = new THREE.Mesh(geos.bulbGeo, bulbMat);
  bulb.position.set(0, 0.31, 0.11);
  lampGroup.add(bulb);

  const glowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: '#ffd98a',
      transparent: true,
      opacity: 0.15,
      depthWrite: false
    })
  );
  glowSprite.position.set(0, 0.27, 0.11);
  glowSprite.scale.set(0.85, 0.85, 1);
  lampGroup.add(glowSprite);

  return { group: lampGroup, glowSprite };
}

function createMugGeometries(): { ceramicGeo: THREE.BufferGeometry; coffeeGeo: THREE.BufferGeometry } {
  // True hollow-rimmed mug profile + matching ceramic coaster saucer
  const mugPts = [
    new THREE.Vector2(0.0, 0.008),
    new THREE.Vector2(0.032, 0.008),
    new THREE.Vector2(0.034, 0.015),
    new THREE.Vector2(0.036, 0.048),
    new THREE.Vector2(0.039, 0.088),
    new THREE.Vector2(0.038, 0.094),
    new THREE.Vector2(0.034, 0.094),
    new THREE.Vector2(0.032, 0.076),
    new THREE.Vector2(0.0, 0.076)
  ];
  const saucerPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.056, 0.0),
    new THREE.Vector2(0.062, 0.007),
    new THREE.Vector2(0.058, 0.01),
    new THREE.Vector2(0.038, 0.006),
    new THREE.Vector2(0.0, 0.006)
  ];
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.035, 0.074, 0),
    new THREE.Vector3(0.056, 0.072, 0),
    new THREE.Vector3(0.06, 0.048, 0),
    new THREE.Vector3(0.052, 0.028, 0),
    new THREE.Vector3(0.034, 0.026, 0)
  ]);
  const ceramicGeo = mergeStaticParts([
    { geo: new THREE.LatheGeometry(saucerPts, 16) },
    { geo: new THREE.LatheGeometry(mugPts, 16) },
    { geo: new THREE.TubeGeometry(handleCurve, 10, 0.0055, 7, false) }
  ]);
  const coffeeGeo = new THREE.CircleGeometry(0.032, 14);
  coffeeGeo.rotateX(-Math.PI / 2);
  coffeeGeo.translate(0, 0.077, 0);
  return { ceramicGeo, coffeeGeo };
}

function createCurvedLeafGeometry(length: number, width: number): THREE.BufferGeometry {
  const segX = 4;
  const segY = 7;
  const geo = new THREE.PlaneGeometry(width, length, segX, segY);
  // Shift so stem base sits at (0,0,0) and blade extends along +Z with gentle natural arch
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, length * 0.5);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1); // 0 at petiole, 1 at leaf tip
    // Elliptical fiddle-leaf silhouette tapering smoothly to tip & base
    const profile = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const shapedX = x * (0.2 + 0.92 * profile);
    // Gentle midrib V-cup + graceful gravity droop toward tip
    const midribV = Math.abs(shapedX) * 0.16;
    const archY = Math.sin(t * Math.PI * 0.85) * (length * 0.14) - Math.pow(t, 2.2) * (length * 0.22) + midribV;
    pos.setXYZ(i, shapedX, archY, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPlantGeometries(): {
  potGeo: THREE.BufferGeometry;
  soilGeo: THREE.BufferGeometry;
  stemGeo: THREE.BufferGeometry;
  leafGeo: THREE.BufferGeometry;
} {
  // Sculpted stoneware planter pot with rolled rim, decorative waist band & saucer base
  const potPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.255, 0.025),
    new THREE.Vector2(0.185, 0.028),
    new THREE.Vector2(0.20, 0.14),
    new THREE.Vector2(0.248, 0.35),
    new THREE.Vector2(0.268, 0.39),
    new THREE.Vector2(0.262, 0.42),
    new THREE.Vector2(0.215, 0.42),
    new THREE.Vector2(0.21, 0.35),
    new THREE.Vector2(0, 0.35)
  ];
  const potGeo = new THREE.LatheGeometry(potPts, 22);
  const soilGeo = new THREE.CircleGeometry(0.21, 16);
  soilGeo.rotateX(-Math.PI / 2);
  soilGeo.translate(0, 0.36, 0);

  const leafDefs: Array<{
    tx: number;
    ty: number;
    tz: number;
    yaw: number;
    pitch: number;
    roll: number;
    len: number;
    w: number;
  }> = [
    { tx: 0.02, ty: 1.48, tz: -0.02, yaw: 0.3, pitch: -0.18, roll: 0.06, len: 0.36, w: 0.24 },
    { tx: -0.14, ty: 1.38, tz: 0.12, yaw: 2.35, pitch: -0.24, roll: -0.1, len: 0.38, w: 0.25 },
    { tx: 0.16, ty: 1.34, tz: 0.11, yaw: 0.95, pitch: -0.22, roll: 0.08, len: 0.35, w: 0.23 },
    { tx: 0.14, ty: 1.24, tz: -0.15, yaw: -0.9, pitch: -0.26, roll: -0.08, len: 0.37, w: 0.24 },
    { tx: -0.18, ty: 1.20, tz: -0.12, yaw: -2.35, pitch: -0.28, roll: 0.09, len: 0.36, w: 0.24 },
    { tx: -0.24, ty: 1.04, tz: 0.18, yaw: 2.65, pitch: -0.34, roll: -0.12, len: 0.34, w: 0.22 },
    { tx: 0.25, ty: 1.06, tz: -0.06, yaw: 0.25, pitch: -0.32, roll: 0.1, len: 0.34, w: 0.22 },
    { tx: 0.04, ty: 0.98, tz: 0.24, yaw: 1.45, pitch: -0.35, roll: -0.08, len: 0.32, w: 0.21 },
    { tx: -0.06, ty: 0.95, tz: -0.23, yaw: -1.65, pitch: -0.36, roll: 0.08, len: 0.32, w: 0.21 },
    { tx: -0.16, ty: 0.82, tz: 0.04, yaw: 3.05, pitch: -0.4, roll: 0.06, len: 0.28, w: 0.19 },
    { tx: 0.16, ty: 0.84, tz: 0.16, yaw: 0.85, pitch: -0.38, roll: -0.06, len: 0.28, w: 0.19 },
    { tx: -0.05, ty: 1.56, tz: 0.04, yaw: 1.9, pitch: -0.12, roll: 0.05, len: 0.29, w: 0.19 }
  ];

  const stemParts: MergePart[] = [];
  const leafParts: MergePart[] = [];
  for (const lf of leafDefs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.35, 0),
      new THREE.Vector3(lf.tx * 0.42, (lf.ty + 0.35) * 0.52, lf.tz * 0.42),
      new THREE.Vector3(lf.tx, lf.ty, lf.tz)
    ]);
    stemParts.push({ geo: new THREE.TubeGeometry(curve, 8, 0.014, 6, false) });
    leafParts.push({
      geo: createCurvedLeafGeometry(lf.len, lf.w),
      pos: [lf.tx, lf.ty, lf.tz],
      rot: [lf.pitch, lf.yaw, lf.roll]
    });
  }

  return {
    potGeo,
    soilGeo,
    stemGeo: mergeStaticParts(stemParts),
    leafGeo: mergeStaticParts(leafParts)
  };
}

export function buildReadingRoom(maxAnisotropy = 4): RoomVisuals {
  const group = new THREE.Group();
  const seatHandles = new Map<string, SeatVisualHandle>();
  const hitMeshes: THREE.Object3D[] = [];
  const shelfBookHitMeshes: THREE.Object3D[] = [];
  const obstacleMeshes: THREE.Object3D[] = [];

  const floorTex = createOakFloorTextures(9.7, 6);
  const wallTex = createPlasterWallTexture();
  const wallBump = createPlasterBumpTexture();
  const tableTex = createWoodTableTexture('#9e7248');
  const darkWoodTex = createWoodTableTexture('#69472b');
  const woodBump = createWoodBumpTexture();
  const fabricBump = createFabricBumpTexture();
  const rugTex = createRugTexture('#6e5c4e', '#c6aa81');
  const blotterTex = createBlotterTexture();
  const doorGlassTex = createDoorGlassTexture();

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex.map,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.012,
    roughness: 0.62,
    metalness: 0.04
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    bumpMap: wallBump,
    bumpScale: 0.005,
    roughness: 0.88
  });
  const tableWoodMat = new THREE.MeshStandardMaterial({
    map: tableTex,
    bumpMap: woodBump,
    bumpScale: 0.005,
    roughness: 0.44,
    metalness: 0.05
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: darkWoodTex,
    bumpMap: woodBump,
    bumpScale: 0.007,
    roughness: 0.52,
    metalness: 0.05
  });
  const metalLegMat = new THREE.MeshStandardMaterial({ color: '#262a31', metalness: 0.72, roughness: 0.34 });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: '#475e54',
    bumpMap: fabricBump,
    bumpScale: 0.01,
    roughness: 0.84,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#cfa659', metalness: 0.86, roughness: 0.22 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: '#f5efe6', roughness: 0.2, metalness: 0.05 });
  const glowTex = createGlowTexture();

  // Floor (widened to 31.0m to house two bookshelf rows per wing + central reading hall)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(31.0, 18.4), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Woven patterned area rugs under the two central reading zones
  const rugMat = new THREE.MeshStandardMaterial({
    map: rugTex,
    bumpMap: fabricBump,
    bumpScale: 0.014,
    roughness: 0.92,
    metalness: 0.02
  });
  for (const rx of [-4.2, 4.2]) {
    const rug = new THREE.Mesh(new RoundedBoxGeometry(5.8, 0.02, 4.3, 2, 0.008), rugMat);
    rug.position.set(rx, 0.01, -0.6);
    rug.receiveShadow = true;
    group.add(rug);
  }

  // Ceiling, timber beams, longitudinal coffer purlins & hanging warm glass pendant lights
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(31.0, 18.4),
    new THREE.MeshStandardMaterial({ map: wallTex, color: '#f6f1e6', roughness: 0.92 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 5.4;
  group.add(ceiling);

  // Use translucent StandardMaterial instead of transmission so WebGLRenderer skips the full-scene double pass
  const pendantGlassMat = new THREE.MeshStandardMaterial({
    color: '#fff6e3',
    emissive: '#ffcf82',
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.04,
    transparent: true,
    opacity: 0.9
  });

  const archWoodParts: MergePart[] = [];
  const archBrassParts: MergePart[] = [];
  const archMullionParts: MergePart[] = [];

  // Cross-beams + wall corbel brackets & brass strap ties (kept strictly >= y 4.92 so overview stays unobstructed)
  for (let z = -6.5; z <= 6.5; z += 3.25) {
    archWoodParts.push({
      geo: new RoundedBoxGeometry(30.6, 0.28, 0.24, 2, 0.03),
      pos: [0, 5.26, z]
    });
    for (const side of [-1, 1]) {
      archWoodParts.push({
        geo: new RoundedBoxGeometry(0.32, 0.22, 0.2, 2, 0.025),
        pos: [side * 15.04, 5.02, z]
      });
      archBrassParts.push({
        geo: new RoundedBoxGeometry(0.05, 0.3, 0.26, 1, 0.008),
        pos: [side * 14.55, 5.26, z]
      });
    }
  }
  // Longitudinal ceiling purlins & continuous perimeter ceiling crown cornice
  for (const px of [-8.4, -4.2, 0, 4.2, 8.4]) {
    archWoodParts.push({
      geo: new RoundedBoxGeometry(0.16, 0.14, 17.8, 2, 0.02),
      pos: [px, 5.33, 0]
    });
  }
  archWoodParts.push(
    { geo: new RoundedBoxGeometry(30.6, 0.16, 0.16, 2, 0.025), pos: [0, 5.32, -8.84] },
    { geo: new RoundedBoxGeometry(30.6, 0.16, 0.16, 2, 0.025), pos: [0, 5.32, 8.84] },
    { geo: new RoundedBoxGeometry(0.16, 0.16, 17.8, 2, 0.025), pos: [-15.14, 5.32, 0] },
    { geo: new RoundedBoxGeometry(0.16, 0.16, 17.8, 2, 0.025), pos: [15.14, 5.32, 0] }
  );

  // Sculpted brass pendant canopies, fitter galleries & finials merged into 1 static brass draw call
  const pendantCanopyPts = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.11, 0.04),
    new THREE.Vector2(0.095, 0.015),
    new THREE.Vector2(0.032, 0.0)
  ];
  const pendantFitterPts = [
    new THREE.Vector2(0.022, 0.075),
    new THREE.Vector2(0.052, 0.055),
    new THREE.Vector2(0.076, 0.02),
    new THREE.Vector2(0.082, 0.0)
  ];
  const globeParts: MergePart[] = [];
  for (const [px, pz] of [
    [-4.2, -0.6],
    [4.2, -0.6],
    [0, 3.8],
    [0, -4.5],
    [-12.55, -2.5],
    [-12.55, 2.5],
    [12.55, -2.5],
    [12.55, 2.5]
  ]) {
    archBrassParts.push(
      { geo: new THREE.LatheGeometry(pendantCanopyPts, 14), pos: [px, 5.36, pz] },
      { geo: new THREE.CylinderGeometry(0.014, 0.014, 1.24, 8), pos: [px, 4.74, pz] },
      { geo: new THREE.LatheGeometry(pendantFitterPts, 14), pos: [px, 4.10, pz] },
      { geo: new THREE.SphereGeometry(0.024, 10, 8), pos: [px, 3.69, pz] }
    );
    globeParts.push({ geo: new THREE.SphereGeometry(0.21, 18, 14), pos: [px, 3.92, pz] });
  }
  const mergedGlobes = new THREE.Mesh(mergeStaticParts(globeParts), pendantGlassMat);
  group.add(mergedGlobes);

  // Perimeter walls
  const addWall = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    obstacleMeshes.push(mesh);
    return mesh;
  };

  addWall(0.3, 5.4, 18.4, -15.35, 2.7, 0);
  addWall(0.3, 5.4, 18.4, 15.35, 2.7, 0);
  addWall(12.9, 5.4, 0.3, -9.05, 2.7, 9.05);
  addWall(12.9, 5.4, 0.3, 9.05, 2.7, 9.05);
  addWall(5.2, 2.0, 0.3, 0, 4.4, 9.05);

  // North wall with 4 central tall mullioned windows + solid side wing piers
  addWall(31.0, 1.05, 0.35, 0, 0.525, -9.05);
  addWall(31.0, 0.95, 0.35, 0, 4.925, -9.05);
  for (const px of [-4.2, 0, 4.2]) {
    addWall(1.4, 3.4, 0.35, px, 2.75, -9.05);
  }
  addWall(7.8, 3.4, 0.35, -11.6, 2.75, -9.05);
  addWall(7.8, 3.4, 0.35, 11.6, 2.75, -9.05);

  // Closed Entrance Double-Doorway & Sidelight Assembly (seals the south x=[-2.6, 2.6], y=[0, 3.4] opening)
  const doorGlassMat = new THREE.MeshStandardMaterial({
    map: doorGlassTex,
    emissiveMap: doorGlassTex,
    emissive: new THREE.Color('#f4e8d2'),
    emissiveIntensity: 0.24,
    roughness: 0.28,
    metalness: 0.06
  });
  const doorBackingMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 3.4, 0.08),
    new THREE.MeshStandardMaterial({ color: '#cfc4b2', roughness: 0.9 })
  );
  doorBackingMesh.position.set(0, 1.7, 9.16);
  group.add(doorBackingMesh);
  obstacleMeshes.push(doorBackingMesh);

  const doorGlassPane = new THREE.Mesh(new THREE.PlaneGeometry(4.92, 2.28), doorGlassMat);
  doorGlassPane.position.set(0, 2.19, 9.085);
  doorGlassPane.rotation.y = Math.PI;
  group.add(doorGlassPane);

  // Outer doorway portal casing, mullions, transom & cornice
  archWoodParts.push(
    { geo: new RoundedBoxGeometry(0.18, 3.42, 0.36, 2, 0.015), pos: [-2.52, 1.71, 9.04] },
    { geo: new RoundedBoxGeometry(0.18, 3.42, 0.36, 2, 0.015), pos: [2.52, 1.71, 9.04] },
    { geo: new RoundedBoxGeometry(0.11, 3.36, 0.34, 2, 0.012), pos: [-1.24, 1.68, 9.04] },
    { geo: new RoundedBoxGeometry(0.11, 3.36, 0.34, 2, 0.012), pos: [1.24, 1.68, 9.04] },
    { geo: new RoundedBoxGeometry(5.16, 0.11, 0.35, 2, 0.012), pos: [0, 2.68, 9.04] },
    { geo: new RoundedBoxGeometry(5.38, 0.14, 0.4, 2, 0.02), pos: [0, 3.4, 9.01] },
    // Center meeting astragal strip
    { geo: new RoundedBoxGeometry(0.06, 2.6, 0.11, 2, 0.008), pos: [0, 1.32, 9.03] }
  );
  // Threshold sill (dark stone/brass)
  archBrassParts.push({
    geo: new RoundedBoxGeometry(5.16, 0.022, 0.38, 2, 0.006),
    pos: [0, 0.011, 9.04]
  });

  // Two Closed Center Door Leaves
  for (const side of [-1, 1]) {
    const leafX = side * 0.6;
    archWoodParts.push(
      // Lower paneled door body & raised beveled wainscot panel
      { geo: new RoundedBoxGeometry(1.16, 1.04, 0.08, 2, 0.01), pos: [leafX, 0.54, 9.04] },
      { geo: new RoundedBoxGeometry(0.84, 0.72, 0.024, 2, 0.006), pos: [leafX, 0.56, 8.995] },
      // Upper glazed door stiles, top rail & 2x3 muntins
      { geo: new RoundedBoxGeometry(0.14, 1.56, 0.08, 2, 0.008), pos: [leafX - 0.51, 1.84, 9.04] },
      { geo: new RoundedBoxGeometry(0.14, 1.56, 0.08, 2, 0.008), pos: [leafX + 0.51, 1.84, 9.04] },
      { geo: new RoundedBoxGeometry(1.16, 0.15, 0.08, 2, 0.008), pos: [leafX, 2.55, 9.04] },
      { geo: new RoundedBoxGeometry(0.036, 1.44, 0.05, 1, 0.005), pos: [leafX, 1.8, 9.04] },
      { geo: new RoundedBoxGeometry(0.92, 0.036, 0.05, 1, 0.005), pos: [leafX, 1.56, 9.04] },
      { geo: new RoundedBoxGeometry(0.92, 0.036, 0.05, 1, 0.005), pos: [leafX, 2.04, 9.04] }
    );
    // Brass kickplate, curved pull handle, escutcheon & 3 barrel hinges
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.14, 1.32, 8.99),
      new THREE.Vector3(side * 0.14, 1.25, 8.925),
      new THREE.Vector3(side * 0.14, 1.09, 8.925),
      new THREE.Vector3(side * 0.14, 1.02, 8.99)
    ]);
    archBrassParts.push(
      { geo: new RoundedBoxGeometry(1.06, 0.14, 0.012, 1, 0.003), pos: [leafX, 0.09, 8.994] },
      { geo: new RoundedBoxGeometry(0.068, 0.36, 0.016, 2, 0.004), pos: [side * 0.14, 1.17, 8.992] },
      { geo: new THREE.TubeGeometry(handleCurve, 12, 0.013, 8, false) }
    );
    for (const hy of [0.42, 1.35, 2.28]) {
      archBrassParts.push({
        geo: new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8),
        pos: [side * 1.17, hy, 8.99]
      });
    }

    // Flanking Sidelight Bays (x = +-1.835)
    const slX = side * 1.835;
    archWoodParts.push(
      { geo: new RoundedBoxGeometry(1.08, 1.04, 0.075, 2, 0.01), pos: [slX, 0.54, 9.04] },
      { geo: new RoundedBoxGeometry(0.78, 0.72, 0.022, 2, 0.006), pos: [slX, 0.56, 8.998] },
      { geo: new RoundedBoxGeometry(0.036, 1.56, 0.05, 1, 0.005), pos: [slX, 1.84, 9.04] },
      { geo: new RoundedBoxGeometry(1.08, 0.036, 0.05, 1, 0.005), pos: [slX, 1.56, 9.04] },
      { geo: new RoundedBoxGeometry(1.08, 0.036, 0.05, 1, 0.005), pos: [slX, 2.04, 9.04] }
    );
  }
  // Upper Transom Mullions
  for (const tx of [-1.835, -0.6, 0.6, 1.835]) {
    archWoodParts.push({
      geo: new RoundedBoxGeometry(0.038, 0.58, 0.055, 1, 0.005),
      pos: [tx, 3.03, 9.04]
    });
  }

  // Welcoming woven threshold mat just inside the closed doors
  const doorMat = new THREE.Mesh(
    new RoundedBoxGeometry(2.68, 0.014, 0.96, 2, 0.006),
    rugMat
  );
  doorMat.position.set(0, 0.007, 8.32);
  doorMat.receiveShadow = true;
  group.add(doorMat);

  // Room-wide Architectural Wainscoting, Baseboards, Dado Rails & Wall Pilasters
  const addWainscotSpanZ = (xStart: number, xEnd: number, zFace: number, dirZ: 1 | -1) => {
    const span = xEnd - xStart;
    const cx = (xStart + xEnd) * 0.5;
    // Baseboard skirt & dado cap rail
    archWoodParts.push(
      { geo: new RoundedBoxGeometry(span, 0.14, 0.038, 1, 0.006), pos: [cx, 0.07, zFace + dirZ * 0.015] },
      { geo: new RoundedBoxGeometry(span, 0.056, 0.052, 2, 0.01), pos: [cx, 1.05, zFace + dirZ * 0.02] }
    );
    const panelCount = Math.max(1, Math.round(span / 1.9));
    const step = span / panelCount;
    for (let i = 0; i < panelCount; i++) {
      const px = xStart + (i + 0.5) * step;
      archWoodParts.push(
        { geo: new RoundedBoxGeometry(step - 0.24, 0.66, 0.022, 1, 0.005), pos: [px, 0.58, zFace + dirZ * 0.009] }
      );
    }
    for (let i = 0; i <= panelCount; i++) {
      const sx = xStart + i * step;
      archWoodParts.push({
        geo: new RoundedBoxGeometry(0.09, 0.9, 0.028, 1, 0.005),
        pos: [sx, 0.58, zFace + dirZ * 0.011]
      });
    }
  };
  addWainscotSpanZ(-15.18, -2.62, 8.9, -1);
  addWainscotSpanZ(2.62, 15.18, 8.9, -1);
  addWainscotSpanZ(-15.18, 15.18, -8.875, 1);

  // Side wall baseboards & exposed wing end wainscoting
  archWoodParts.push(
    { geo: new RoundedBoxGeometry(0.038, 0.14, 17.8, 1, 0.006), pos: [-15.18, 0.07, 0] },
    { geo: new RoundedBoxGeometry(0.038, 0.14, 17.8, 1, 0.006), pos: [15.18, 0.07, 0] }
  );
  for (const sideX of [-15.18, 15.18]) {
    const dirX = sideX < 0 ? 1 : -1;
    for (const [zs, ze] of [
      [-8.85, -7.65],
      [6.15, 8.85]
    ]) {
      const cz = (zs + ze) * 0.5;
      const len = ze - zs;
      archWoodParts.push(
        { geo: new RoundedBoxGeometry(0.05, 0.056, len, 2, 0.01), pos: [sideX + dirX * 0.02, 1.05, cz] },
        { geo: new RoundedBoxGeometry(0.022, 0.66, len - 0.28, 1, 0.005), pos: [sideX + dirX * 0.009, 0.58, cz] }
      );
    }
  }

  // Full-height South & North wall pilasters
  for (const px of [-12.6, -8.4, -4.2, 4.2, 8.4, 12.6]) {
    archWoodParts.push(
      { geo: new RoundedBoxGeometry(0.22, 5.28, 0.065, 2, 0.012), pos: [px, 2.64, 8.87] },
      { geo: new RoundedBoxGeometry(0.28, 0.18, 0.085, 2, 0.012), pos: [px, 0.09, 8.865] },
      { geo: new RoundedBoxGeometry(0.28, 0.12, 0.085, 2, 0.012), pos: [px, 5.2, 8.865] }
    );
  }
  for (const px of [-7.75, -4.2, 0, 4.2, 7.75]) {
    archWoodParts.push(
      { geo: new RoundedBoxGeometry(0.2, 5.28, 0.065, 2, 0.012), pos: [px, 2.64, -8.85] },
      { geo: new RoundedBoxGeometry(0.26, 0.16, 0.085, 2, 0.012), pos: [px, 1.08, -8.845] },
      { geo: new RoundedBoxGeometry(0.26, 0.12, 0.085, 2, 0.012), pos: [px, 5.2, -8.845] }
    );
  }

  // North Windows: beveled projecting oak windowsills, outer casings & multi-pane beveled mullions
  const mullionMat = new THREE.MeshStandardMaterial({ color: '#2b2d30', metalness: 0.6, roughness: 0.4 });
  const glassPaneMat = new THREE.MeshStandardMaterial({
    color: '#e8f4fa',
    transparent: true,
    opacity: 0.11,
    roughness: 0.08,
    metalness: 0.12,
    depthWrite: false
  });
  for (const wx of [-6.3, -2.1, 2.1, 6.3]) {
    // Deep beveled oak windowsill & perimeter wood casing
    archWoodParts.push(
      { geo: new RoundedBoxGeometry(3.04, 0.058, 0.42, 2, 0.014), pos: [wx, 1.06, -8.92] },
      { geo: new RoundedBoxGeometry(3.0, 0.09, 0.36, 2, 0.012), pos: [wx, 4.44, -9.02] },
      { geo: new RoundedBoxGeometry(0.09, 3.4, 0.36, 2, 0.012), pos: [wx - 1.41, 2.75, -9.02] },
      { geo: new RoundedBoxGeometry(0.09, 3.4, 0.36, 2, 0.012), pos: [wx + 1.41, 2.75, -9.02] }
    );
    // Multi-pane beveled metal mullions (3x2 lower + upper transom)
    archMullionParts.push(
      { geo: new RoundedBoxGeometry(2.78, 0.055, 0.11, 1, 0.008), pos: [wx, 3.55, -9.0] },
      { geo: new RoundedBoxGeometry(2.78, 0.045, 0.1, 1, 0.007), pos: [wx, 2.32, -9.0] },
      { geo: new RoundedBoxGeometry(0.045, 3.36, 0.1, 1, 0.007), pos: [wx - 0.46, 2.75, -9.0] },
      { geo: new RoundedBoxGeometry(0.045, 3.36, 0.1, 1, 0.007), pos: [wx + 0.46, 2.75, -9.0] }
    );
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.78, 3.38), glassPaneMat);
    pane.position.set(wx, 2.75, -9.0);
    group.add(pane);
  }

  // Warm Brass Wall Sconces on North & South Piers (emissive + glow sprite, zero extra dynamic lights)
  const sconceShadePts = [
    new THREE.Vector2(0.024, 0.0),
    new THREE.Vector2(0.042, 0.03),
    new THREE.Vector2(0.072, 0.11),
    new THREE.Vector2(0.082, 0.145)
  ];
  const sconceShadeGeo = new THREE.LatheGeometry(sconceShadePts, 14);
  const sconcePositions: Array<{ x: number; z: number; dirZ: 1 | -1 }> = [
    { x: -4.2, z: -8.81, dirZ: 1 },
    { x: 0, z: -8.81, dirZ: 1 },
    { x: 4.2, z: -8.81, dirZ: 1 },
    { x: -4.2, z: 8.83, dirZ: -1 },
    { x: 4.2, z: 8.83, dirZ: -1 }
  ];
  const sconceShadeParts: MergePart[] = [];
  for (const sc of sconcePositions) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sc.x, 2.68, sc.z),
      new THREE.Vector3(sc.x, 2.66, sc.z + sc.dirZ * 0.09),
      new THREE.Vector3(sc.x, 2.75, sc.z + sc.dirZ * 0.15)
    ]);
    archBrassParts.push(
      { geo: new THREE.CylinderGeometry(0.075, 0.075, 0.022, 14), pos: [sc.x, 2.68, sc.z], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TubeGeometry(armCurve, 8, 0.011, 7, false) },
      { geo: new THREE.CylinderGeometry(0.036, 0.024, 0.028, 10), pos: [sc.x, 2.75, sc.z + sc.dirZ * 0.15] }
    );
    sconceShadeParts.push({
      geo: sconceShadeGeo,
      pos: [sc.x, 2.76, sc.z + sc.dirZ * 0.15]
    });
    const scGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: '#ffdca0',
        transparent: true,
        opacity: 0.46,
        depthWrite: false
      })
    );
    scGlow.position.set(sc.x, 2.86, sc.z + sc.dirZ * 0.15);
    scGlow.scale.set(0.75, 0.75, 1);
    group.add(scGlow);
  }
  sconceShadeGeo.dispose();
  group.add(new THREE.Mesh(mergeStaticParts(sconceShadeParts), pendantGlassMat));

  // Framed Archival Library Art Prints along South Wall
  const artSpecs: Array<{ x: number; variant: 0 | 1 | 2 }> = [
    { x: -10.5, variant: 0 },
    { x: -6.3, variant: 1 },
    { x: 6.3, variant: 2 },
    { x: 10.5, variant: 1 }
  ];
  const artPlaneGeo = new THREE.PlaneGeometry(0.9, 1.22);
  for (const art of artSpecs) {
    // Walnut outer frame & 4-sided brushed brass inner fillet
    archWoodParts.push(
      { geo: new RoundedBoxGeometry(1.06, 0.07, 0.046, 2, 0.008), pos: [art.x, 3.16, 8.87] },
      { geo: new RoundedBoxGeometry(1.06, 0.07, 0.046, 2, 0.008), pos: [art.x, 1.88, 8.87] },
      { geo: new RoundedBoxGeometry(0.07, 1.35, 0.046, 2, 0.008), pos: [art.x - 0.495, 2.52, 8.87] },
      { geo: new RoundedBoxGeometry(0.07, 1.35, 0.046, 2, 0.008), pos: [art.x + 0.495, 2.52, 8.87] }
    );
    archBrassParts.push(
      { geo: new RoundedBoxGeometry(0.93, 0.02, 0.036, 1, 0.003), pos: [art.x, 3.122, 8.864] },
      { geo: new RoundedBoxGeometry(0.93, 0.02, 0.036, 1, 0.003), pos: [art.x, 1.918, 8.864] },
      { geo: new RoundedBoxGeometry(0.02, 1.22, 0.036, 1, 0.003), pos: [art.x - 0.455, 2.52, 8.864] },
      { geo: new RoundedBoxGeometry(0.02, 1.22, 0.036, 1, 0.003), pos: [art.x + 0.455, 2.52, 8.864] }
    );
    const artMesh = new THREE.Mesh(
      artPlaneGeo,
      new THREE.MeshStandardMaterial({
        map: createWallArtTexture(art.variant),
        roughness: 0.62,
        metalness: 0.02
      })
    );
    artMesh.position.set(art.x, 2.52, 8.868);
    artMesh.rotation.y = Math.PI;
    group.add(artMesh);
  }

  // Library Wall Clock above the Closed Entrance Doorway
  archWoodParts.push({
    geo: new THREE.CylinderGeometry(0.45, 0.45, 0.05, 24),
    pos: [0, 4.32, 8.875],
    rot: [Math.PI / 2, 0, 0]
  });
  archBrassParts.push({
    geo: new THREE.TorusGeometry(0.42, 0.028, 10, 28),
    pos: [0, 4.32, 8.85]
  });
  const clockDial = new THREE.Mesh(
    new THREE.CircleGeometry(0.395, 24),
    new THREE.MeshStandardMaterial({
      map: createWallClockTexture(),
      roughness: 0.35,
      metalness: 0.04
    })
  );
  clockDial.position.set(0, 4.32, 8.845);
  clockDial.rotation.y = Math.PI;
  group.add(clockDial);

  // Merge all room architectural trim into 3 clean static meshes
  const archWoodMesh = new THREE.Mesh(mergeStaticParts(archWoodParts), darkWoodMat);
  archWoodMesh.receiveShadow = true;
  const archBrassMesh = new THREE.Mesh(mergeStaticParts(archBrassParts), brassMat);
  const archMullionMesh = new THREE.Mesh(mergeStaticParts(archMullionParts), mullionMat);
  group.add(archWoodMesh, archBrassMesh, archMullionMesh);

  // Stylized 3D-anime coastal seascape backdrop outside north windows (replaces modeled trees)
  const seascapeTex = createWindowSeascapeTexture(maxAnisotropy);
  const seascapePanel = new THREE.Mesh(
    new THREE.PlaneGeometry(27, 9.0),
    new THREE.MeshBasicMaterial({ map: seascapeTex, fog: false })
  );
  seascapePanel.position.set(0, 3.05, -9.65);
  group.add(seascapePanel);

  // Drifting anime clouds overlay (UV-scrolled on GPU, zero per-frame CPU canvas redraw)
  const cloudTex = createDriftingCloudsTexture(maxAnisotropy);
  const cloudPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(27, 4.95),
    new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: false
    })
  );
  cloudPanel.position.set(0, 5.075, -9.56);
  group.add(cloudPanel);

  // Shimmering ocean ripples & sunlit water glints shader overlay (covers horizonY=2.60 down to -1.45)
  const seaShaderMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        // vUv.y: 1.0 at horizon, 0.0 at bottom of panel
        float depthT = clamp(1.0 - vUv.y, 0.0, 1.0);
        float persp = pow(depthT, 1.35);

        // Gentle multi-frequency drifting wave swells
        float waveA = sin(vUv.x * 38.0 + uTime * 0.85 + sin(vUv.y * 22.0 - uTime * 0.45) * 1.4);
        float waveB = sin(vUv.x * 64.0 - uTime * 0.62 + vUv.y * 54.0 + uTime * 0.75);
        float swellBand = sin(vUv.y * (18.0 + (1.0 - depthT) * 42.0) + uTime * 1.15 + waveA * 0.45);

        float crest = smoothstep(0.68, 0.98, swellBand * 0.55 + waveB * 0.45);
        float ripple = smoothstep(0.78, 1.0, waveA * 0.5 + waveB * 0.5);

        // Sunlit golden shimmer path aligned with sunX = W * 0.59
        float sunDist = abs(vUv.x - 0.59);
        float sunSpread = mix(0.035, 0.14, depthT);
        float sunCone = exp(-pow(sunDist / sunSpread, 2.0));
        float glint = smoothstep(0.45, 0.96, sin(vUv.x * 115.0 + uTime * 1.9) * cos(vUv.y * 92.0 - uTime * 1.35));
        float sunSparkle = sunCone * (0.35 + 0.65 * glint) * (0.45 + 0.55 * (1.0 - depthT));

        // Softly fade out at horizon shoreline & very bottom
        float horizonFade = smoothstep(0.02, 0.11, depthT);
        float bottomFade = smoothstep(0.0, 0.08, vUv.y);
        float mask = horizonFade * bottomFade;

        vec3 foamColor = vec3(0.78, 0.97, 0.99);
        vec3 sunColor = vec3(1.0, 0.96, 0.80);
        vec3 col = mix(foamColor, sunColor, clamp(sunSparkle * 1.4, 0.0, 1.0));

        float alpha = (crest * (0.14 + 0.10 * persp) + ripple * 0.08 + sunSparkle * 0.34) * mask;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.55));
      }
    `
  });
  const seaPanel = new THREE.Mesh(new THREE.PlaneGeometry(27, 4.05), seaShaderMat);
  seaPanel.position.set(0, 0.575, -9.5);
  group.add(seaPanel);

  const updateBackdrop = (elapsedTime: number) => {
    cloudTex.offset.x = (elapsedTime * 0.0042) % 1;
    cloudPanel.position.y = 5.075 + Math.sin(elapsedTime * 0.2) * 0.035;
    seaShaderMat.uniforms.uTime.value = elapsedTime;
  };

  // Sunbeam shafts angled onto window desks
  const sunbeamMat = new THREE.MeshBasicMaterial({
    color: '#fff3d6',
    transparent: true,
    opacity: 0.065,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  for (const wx of [-6.3, -2.1, 2.1, 6.3]) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 6.0), sunbeamMat);
    beam.position.set(wx, 2.1, -6.2);
    beam.rotation.x = -0.62;
    group.add(beam);
  }

  // Two-row West & East library stack wings organized by country / bilingual zones
  const bayWidth = 3.16;
  const bayHeight = 3.25;
  const singleShelfSet = createBookshelfGeometry(bayWidth, bayHeight, 0.62, false);
  const doubleShelfSet = createBookshelfGeometry(bayWidth, bayHeight, 0.86, true);
  const fineBookGeos = createFineBookGeometries();

  const bookClothTex = createBookClothTexture();
  const bookClothBump = createBookClothBumpTexture();
  const bookPageTex = createBookPageBlockTexture();
  const bookLabelTex = createBookSpineLabelTexture();
  const bookCoverMat = new THREE.MeshStandardMaterial({
    map: bookClothTex,
    bumpMap: bookClothBump,
    bumpScale: 0.008,
    roughness: 0.72,
    metalness: 0.04
  });
  const bookPageMat = new THREE.MeshStandardMaterial({
    map: bookPageTex,
    roughness: 0.92,
    metalness: 0.0
  });
  const bookLabelMat = new THREE.MeshStandardMaterial({
    map: bookLabelTex,
    roughness: 0.48,
    metalness: 0.04
  });

  // Rich archival bookcloth & leather cover palette (varied across adjacent volumes, never monochromatic rows)
  const coverPalette = [
    '#284b3e', '#7c3430', '#2b4766', '#8d6434', '#563c63', '#235e63',
    '#8c4e36', '#4c5e3a', '#3a4254', '#7d4658', '#6b533b', '#3b6659',
    '#a37544', '#4a556e', '#633842', '#3c6b78', '#736548', '#8a5968'
  ];
  const labelPalette = ['#f8f1e2', '#eadcc0', '#dbe3d7', '#edd9cd', '#d5dde7', '#e8d7ad'];

  interface BookInstanceEntry {
    matrix: THREE.Matrix4;
    coverColor: string;
    labelColor: string;
  }
  interface ShelfLabelEntry {
    matrix: THREE.Matrix4;
    text: string;
  }
  const bookEntries: BookInstanceEntry[] = [];
  const bookendMatrices: THREE.Matrix4[] = [];
  const shelfLabelEntries: ShelfLabelEntry[] = [];
  const compartmentSlots = new Map<string, THREE.Matrix4[]>();
  const seedBooksByComp = new Map<string, typeof INITIAL_CATALOG_BOOKS>();
  for (const item of INITIAL_CATALOG_BOOKS) {
    const key = `${item.bayId}:${item.faceIdx}:${item.tier - 1}:${item.compartment - 1}`;
    const list = seedBooksByComp.get(key) ?? [];
    list.push(item);
    seedBooksByComp.set(key, list);
  }

  const bayMat = new THREE.Matrix4();
  const bayPos = new THREE.Vector3();
  const bayQuat = new THREE.Quaternion();
  const bayScale = new THREE.Vector3(1, 1, 1);
  const localObj = new THREE.Object3D();
  const finalMat = new THREE.Matrix4();

  const plaqueGeo = new THREE.PlaneGeometry(1.12, 0.245);
  const plaqueBackingMat = new THREE.MeshStandardMaterial({ color: '#1b2b24', roughness: 0.5 });

  // Exact collision-free inner X spans for Left, Center, and Right compartments of width 3.16m
  // (outer side wall edge = +-1.512, divider spans [-0.5487,-0.5047] and [+0.5047,+0.5487], 2.5cm end clearance)
  const compartmentBounds: ReadonlyArray<[number, number]> = [
    [-1.486, -0.574],
    [-0.478, 0.478],
    [0.574, 1.486]
  ];
  const compPlateCenters = [-bayWidth * 0.326, 0, bayWidth * 0.326];

  const defaultThickness = computeBookThicknessFromBytes(null);
  const bookGap = 0.007;

  const hashUnit = (a: number, b: number, c: number, d: number): number => {
    let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  const pickColorIndex = (seed: number, prevIdx: number, aboveIdx: number): number => {
    let idx = Math.abs(seed) % coverPalette.length;
    if (idx === prevIdx || idx === aboveIdx) {
      idx = (idx + 5) % coverPalette.length;
    }
    if (idx === prevIdx) {
      idx = (idx + 3) % coverPalette.length;
    }
    return idx;
  };

  const populateShelfFace = (
    bay: LibraryBaySpec,
    shelfSet: BookshelfMeshSet,
    faceDir: 1 | -1,
    faceIdx: number,
    bayIdx: number
  ) => {
    const faceRotY = bay.rotY + (faceDir === 1 ? 0 : Math.PI);
    bayQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), faceRotY);
    bayPos.set(bay.x, 0, bay.z);
    bayMat.compose(bayPos, bayQuat, bayScale);

    let prevRowColorSeed = -1;
    for (let row = 0; row < shelfSet.levels; row++) {
      const shelfY = shelfSet.shelfStartY + row * shelfSet.tierSpacing + 0.0005;
      const plateY = shelfSet.shelfStartY + row * shelfSet.tierSpacing - shelfSet.plankThick * 0.5;
      const zCenter = shelfSet.faceOffsetZ;

      for (let col = 0; col < compartmentBounds.length; col++) {
        // Queue shelf call-number plate directly beneath this compartment on the shelf lip
        localObj.position.set(compPlateCenters[col], plateY, shelfSet.labelPlateOffsetZ);
        localObj.rotation.set(0, 0, 0);
        localObj.scale.set(1, 1, 1);
        localObj.updateMatrix();
        finalMat.multiplyMatrices(bayMat, localObj.matrix);
        shelfLabelEntries.push({
          matrix: finalMat.clone(),
          text: getCompartmentCallRange(bay.id, faceIdx, row, col, shelfSet.levels)
        });

        const [minX, maxX] = compartmentBounds[col];
        const leaveRoom = ((bayIdx + row + col) % 3) === 2 ? 0.12 : 0.088;
        const limitX = maxX - leaveRoom;
        const compKey = `${bay.id}:${faceIdx}:${row}:${col}`;
        const seededList = seedBooksByComp.get(compKey) ?? [];
        const slotMatrices: THREE.Matrix4[] = [];
        compartmentSlots.set(compKey, slotMatrices);

        let cursorX = minX;
        let prevIdx = -1;
        let slot = 0;

        while (cursorX < limitX - 0.045 && slot < 16) {
          const rW = hashUnit(bayIdx, row, col, slot * 3 + 1);
          const rH = hashUnit(bayIdx, row, col, slot * 3 + 2);
          const rD = hashUnit(bayIdx, row, col, slot * 3 + 3);

          const seededBook = seededList[slot];
          const isTranslationCompanion = bay.hasTranslationPairs && slot % 2 === 1;
          const scaleX = seededBook
            ? THREE.MathUtils.clamp(
                computeBookThicknessFromBytes(seededBook.sourceBytes) / STANDARD_BOOK_THICKNESS,
                0.78,
                1.48
              )
            : isTranslationCompanion
              ? 0.86 + rW * 0.24
              : 0.72 + rW * 0.54;
          const actualW = defaultThickness * scaleX;
          if (cursorX + actualW > limitX) break;

          const scaleY = seededBook ? 0.94 + rH * 0.09 : isTranslationCompanion ? 0.9 + rH * 0.1 : 0.84 + rH * 0.19;
          const scaleZ = seededBook ? 0.96 + rD * 0.05 : 0.88 + rD * 0.14;
          const zShift = -(1 - scaleZ) * STANDARD_BOOK_DEPTH * 0.35 + (seededBook ? 0.004 : (rW - 0.5) * 0.012);

          const rawSeed =
            slot * 7 +
            col * 19 +
            row * 29 +
            bayIdx * 43 +
            ((slot * 13 + row * 11) ^ (col * 23 + bayIdx * 5));
          const cIdx = pickColorIndex(rawSeed, prevIdx, prevRowColorSeed);
          prevIdx = cIdx;
          prevRowColorSeed = cIdx;

          // Determine if this might be the final book and gently lean onto the brass bookend
          const remainingAfter = limitX - (cursorX + actualW + bookGap);
          const shouldLeanEnd =
            !seededBook &&
            remainingAfter < 0.048 &&
            remainingAfter > 0.012 &&
            (bayIdx + row + col) % 2 === 0;
          const leanAngle = shouldLeanEnd ? -(0.055 + rH * 0.032) : 0;
          const yLift = leanAngle !== 0 ? actualW * 0.5 * Math.sin(Math.abs(leanAngle)) : 0;
          const leanedWidth =
            leanAngle !== 0
              ? actualW * Math.cos(Math.abs(leanAngle)) + STANDARD_BOOK_HEIGHT * scaleY * Math.sin(Math.abs(leanAngle))
              : actualW;

          if (leanAngle !== 0 && cursorX + leanedWidth > maxX - 0.08) {
            localObj.rotation.set(0, 0, 0);
            localObj.position.set(cursorX + actualW * 0.5, shelfY, zCenter + zShift);
            cursorX += actualW + bookGap;
          } else {
            localObj.rotation.set(0, 0, leanAngle);
            localObj.position.set(cursorX + actualW * 0.5, shelfY + yLift, zCenter + zShift);
            cursorX += leanedWidth + bookGap;
          }
          localObj.scale.set(scaleX, scaleY, scaleZ);
          localObj.updateMatrix();
          finalMat.multiplyMatrices(bayMat, localObj.matrix);

          const matCopy = finalMat.clone();
          slotMatrices.push(matCopy);
          bookEntries.push({
            matrix: matCopy,
            coverColor: coverPalette[cIdx],
            labelColor: isTranslationCompanion
              ? '#eadcc0'
              : labelPalette[(slot + row + col + bayIdx) % labelPalette.length]
          });
          slot += 1;
          if (shouldLeanEnd) break;
        }

        // Place sculpted brass bookend cleanly after the last book and well clear of compartment divider
        const bookendX = cursorX - bookGap + 0.004;
        if (bookendX + 0.075 <= maxX) {
          localObj.position.set(bookendX, shelfY, zCenter);
          localObj.rotation.set(0, 0, 0);
          localObj.scale.set(1, 1, 1);
          localObj.updateMatrix();
          finalMat.multiplyMatrices(bayMat, localObj.matrix);
          bookendMatrices.push(finalMat.clone());
        }
      }
    }
  };

  LIBRARY_BAY_LAYOUTS.forEach((bay, bayIdx) => {
    const shelfSet = bay.doubleSided ? doubleShelfSet : singleShelfSet;
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(bay.x, bayHeight / 2, bay.z);
    shelfGroup.rotation.y = bay.rotY;

    const woodMesh = new THREE.Mesh(shelfSet.woodGeo, darkWoodMat);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    const brassMesh = new THREE.Mesh(shelfSet.brassGeo, brassMat);
    shelfGroup.add(woodMesh, brassMesh);

    const plaqueTex = createShelfPlaqueTexture(bay.countryZh, bay.countryEn, bay.editionHint);
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      roughness: 0.42,
      metalness: 0.08
    });

    const plaqueFront = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaqueFront.position.set(0, shelfSet.plaqueY, shelfSet.plaqueZ + 0.004);
    shelfGroup.add(plaqueFront);

    if (bay.doubleSided) {
      const plaqueBack = new THREE.Mesh(plaqueGeo, plaqueMat);
      plaqueBack.position.set(0, shelfSet.plaqueY, -(shelfSet.plaqueZ + 0.004));
      plaqueBack.rotation.y = Math.PI;
      shelfGroup.add(plaqueBack);
    } else {
      const backPlate = new THREE.Mesh(plaqueGeo, plaqueBackingMat);
      backPlate.position.set(0, shelfSet.plaqueY, -(shelfSet.plaqueZ - 0.04));
      backPlate.visible = false;
      shelfGroup.add(backPlate);
    }

    group.add(shelfGroup);
    obstacleMeshes.push(woodMesh);

    populateShelfFace(bay, shelfSet, 1, 0, bayIdx);
    if (bay.doubleSided) {
      populateShelfFace(bay, shelfSet, -1, 1, bayIdx + 100);
    }
  });

  // Merge all shelf compartment call-number plates into 1 atlas-mapped BufferGeometry (1 draw call)
  if (shelfLabelEntries.length > 0) {
    const atlas = createShelfLabelAtlas(
      shelfLabelEntries.map((l) => l.text),
      maxAnisotropy
    );
    const labelGeos: THREE.BufferGeometry[] = [];
    const basePlate = new THREE.PlaneGeometry(0.335, 0.036);

    for (let i = 0; i < shelfLabelEntries.length; i++) {
      const col = i % atlas.cols;
      const row = Math.floor(i / atlas.cols);
      const padU = 0.025;
      const padV = 0.095;
      const g = basePlate.clone().toNonIndexed();
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let vIdx = 0; vIdx < uv.count; vIdx++) {
        const u0 = uv.getX(vIdx);
        const v0 = uv.getY(vIdx);
        const uMapped = (col + padU + u0 * (1 - 2 * padU)) / atlas.cols;
        const vMapped = 1 - (row + 1 - padV - v0 * (1 - 2 * padV)) / atlas.rows;
        uv.setXY(vIdx, uMapped, vMapped);
      }
      g.applyMatrix4(shelfLabelEntries[i].matrix);
      labelGeos.push(g);
    }
    basePlate.dispose();
    const mergedLabelsGeo = mergeGeometries(labelGeos, false);
    for (const lg of labelGeos) lg.dispose();
    const callPlateMesh = new THREE.Mesh(
      mergedLabelsGeo,
      new THREE.MeshBasicMaterial({ map: atlas.texture })
    );
    group.add(callPlateMesh);
  }

  // Upload all 4 detailed book layers via 4 total InstancedMesh draw calls
  const count = bookEntries.length;
  const coverInst = new THREE.InstancedMesh(fineBookGeos.coverGeo, bookCoverMat, count);
  const pagesInst = new THREE.InstancedMesh(fineBookGeos.pagesGeo, bookPageMat, count);
  const bandsInst = new THREE.InstancedMesh(fineBookGeos.bandsGeo, brassMat, count);
  const labelInst = new THREE.InstancedMesh(fineBookGeos.labelGeo, bookLabelMat, count);

  const tmpColor = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const entry = bookEntries[i];
    coverInst.setMatrixAt(i, entry.matrix);
    pagesInst.setMatrixAt(i, entry.matrix);
    bandsInst.setMatrixAt(i, entry.matrix);
    labelInst.setMatrixAt(i, entry.matrix);

    tmpColor.set(entry.coverColor);
    coverInst.setColorAt(i, tmpColor);
    tmpColor.set(entry.labelColor);
    labelInst.setColorAt(i, tmpColor);
  }
  coverInst.instanceMatrix.needsUpdate = true;
  pagesInst.instanceMatrix.needsUpdate = true;
  bandsInst.instanceMatrix.needsUpdate = true;
  labelInst.instanceMatrix.needsUpdate = true;
  if (coverInst.instanceColor) coverInst.instanceColor.needsUpdate = true;
  if (labelInst.instanceColor) labelInst.instanceColor.needsUpdate = true;
  group.add(coverInst, pagesInst, bandsInst, labelInst);

  if (bookendMatrices.length > 0) {
    const bookendInst = new THREE.InstancedMesh(
      fineBookGeos.bookendGeo,
      brassMat,
      bookendMatrices.length
    );
    for (let i = 0; i < bookendMatrices.length; i++) {
      bookendInst.setMatrixAt(i, bookendMatrices[i]);
    }
    bookendInst.instanceMatrix.needsUpdate = true;
    group.add(bookendInst);
  }

  // Named 3D Spine Titles + Interactive Hitboxes + Borrowed Badges (1 atlas draw call + 1 optional badge draw call)
  const namedBooksGroup = new THREE.Group();
  group.add(namedBooksGroup);
  const shelfBookHitGeo = new THREE.BoxGeometry(
    STANDARD_BOOK_THICKNESS * 1.18,
    STANDARD_BOOK_HEIGHT * 1.04,
    STANDARD_BOOK_DEPTH * 0.65
  );
  shelfBookHitGeo.translate(0, STANDARD_BOOK_HEIGHT * 0.5, STANDARD_BOOK_DEPTH * 0.22);
  const shelfBookHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const borrowedBadgeTex = createBorrowedBadgeTexture();
  const borrowedBadgeMat = new THREE.MeshBasicMaterial({
    map: borrowedBadgeTex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  let currentSpineTex: THREE.CanvasTexture | null = null;
  let currentSpineMat: THREE.MeshStandardMaterial | null = null;
  let currentSpineGeo: THREE.BufferGeometry | null = null;
  let currentBorrowedGeo: THREE.BufferGeometry | null = null;

  const updateShelfCatalog = (catalogBooks: ShelfBookHitInfo[]) => {
    namedBooksGroup.clear();
    shelfBookHitMeshes.length = 0;
    currentSpineGeo?.dispose();
    currentSpineGeo = null;
    currentSpineMat?.dispose();
    currentSpineMat = null;
    currentSpineTex?.dispose();
    currentSpineTex = null;
    currentBorrowedGeo?.dispose();
    currentBorrowedGeo = null;

    if (catalogBooks.length === 0) return;

    const compUsage = new Map<string, number>();
    const matched: Array<{ entry: ShelfBookHitInfo; matrix: THREE.Matrix4 }> = [];

    for (const book of catalogBooks) {
      const compKey = `${book.bayId}:${book.faceIdx}:${book.tier - 1}:${book.compartment - 1}`;
      const slots = compartmentSlots.get(compKey);
      if (!slots || slots.length === 0) continue;
      const idx = compUsage.get(compKey) ?? 0;
      if (idx >= slots.length) continue;
      compUsage.set(compKey, idx + 1);
      matched.push({ entry: book, matrix: slots[idx] });
    }

    if (matched.length === 0) return;

    const atlas = createBookSpineTitleAtlas(
      matched.map(({ entry }) => ({
        titlePrimary:
          entry.titleZh && /[\u4e00-\u9fff\u3040-\u30ff]/.test(entry.titleZh)
            ? entry.titleZh
            : entry.titleOriginal,
        callNumber: entry.callNumber,
        author: entry.authorZh || entry.authorOriginal
      })),
      maxAnisotropy
    );
    currentSpineTex = atlas.texture;
    currentSpineMat = new THREE.MeshStandardMaterial({
      map: atlas.texture,
      roughness: 0.48,
      metalness: 0.04
    });

    const baseSpinePlane = new THREE.PlaneGeometry(
      STANDARD_BOOK_THICKNESS * 0.78,
      STANDARD_BOOK_HEIGHT * 0.255
    );
    baseSpinePlane.translate(0, STANDARD_BOOK_HEIGHT * 0.725, STANDARD_BOOK_DEPTH * 0.5 + 0.0044);

    const baseBadgePlane = new THREE.PlaneGeometry(0.105, 0.105);
    baseBadgePlane.translate(0, STANDARD_BOOK_HEIGHT * 0.43, STANDARD_BOOK_DEPTH * 0.5 + 0.0085);

    const spineGeos: THREE.BufferGeometry[] = [];
    const borrowedGeos: THREE.BufferGeometry[] = [];

    for (let i = 0; i < matched.length; i++) {
      const { entry, matrix } = matched[i];
      const col = i % atlas.cols;
      const row = Math.floor(i / atlas.cols);
      const padU = 0.03;
      const padV = 0.02;

      const g = baseSpinePlane.clone().toNonIndexed();
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let vIdx = 0; vIdx < uv.count; vIdx++) {
        const u0 = uv.getX(vIdx);
        const v0 = uv.getY(vIdx);
        const uMapped = (col + padU + u0 * (1 - 2 * padU)) / atlas.cols;
        const vMapped = 1 - (row + 1 - padV - v0 * (1 - 2 * padV)) / atlas.rows;
        uv.setXY(vIdx, uMapped, vMapped);
      }
      g.applyMatrix4(matrix);
      spineGeos.push(g);

      const hitBox = new THREE.Mesh(shelfBookHitGeo, shelfBookHitMat);
      hitBox.matrixAutoUpdate = false;
      hitBox.matrix.copy(matrix);
      hitBox.matrixWorld.copy(matrix);
      hitBox.matrixWorldNeedsUpdate = false;
      hitBox.userData = { shelfBook: entry };
      namedBooksGroup.add(hitBox);
      shelfBookHitMeshes.push(hitBox);

      if (entry.status === 'borrowed') {
        const bg = baseBadgePlane.clone().toNonIndexed();
        bg.applyMatrix4(matrix);
        borrowedGeos.push(bg);
      }
    }

    baseSpinePlane.dispose();
    baseBadgePlane.dispose();

    currentSpineGeo = mergeGeometries(spineGeos, false);
    for (const sg of spineGeos) sg.dispose();
    namedBooksGroup.add(new THREE.Mesh(currentSpineGeo, currentSpineMat));

    if (borrowedGeos.length > 0) {
      currentBorrowedGeo = mergeGeometries(borrowedGeos, false);
      for (const bg of borrowedGeos) bg.dispose();
      namedBooksGroup.add(new THREE.Mesh(currentBorrowedGeo, borrowedBadgeMat));
    }
  };

  updateShelfCatalog(INITIAL_CATALOG_BOOKS);

  // Architectural Reception Counter & Library Signboard (layered wainscoting + overhanging oak top + counter books)
  const receptionGroup = new THREE.Group();
  receptionGroup.position.set(6.35, 0, 5.2);

  const recBaseParts: MergePart[] = [
    // Recessed dark plinth base
    { geo: new RoundedBoxGeometry(3.48, 0.1, 0.88, 2, 0.015), pos: [0, 0.05, 0] },
    // Main paneled desk body
    { geo: new RoundedBoxGeometry(3.52, 0.86, 0.9, 2, 0.02), pos: [0, 0.53, 0] }
  ];
  // 3 recessed raised panels on front (-Z) & back (+Z) faces
  for (const px of [-1.06, 0, 1.06]) {
    recBaseParts.push(
      { geo: new RoundedBoxGeometry(0.86, 0.62, 0.025, 2, 0.006), pos: [px, 0.53, -0.455] },
      { geo: new RoundedBoxGeometry(0.86, 0.62, 0.025, 2, 0.006), pos: [px, 0.53, 0.455] }
    );
  }
  const receptionBody = new THREE.Mesh(mergeStaticParts(recBaseParts), darkWoodMat);
  receptionBody.castShadow = true;
  receptionBody.receiveShadow = true;
  const receptionTop = new THREE.Mesh(
    new RoundedBoxGeometry(3.68, 0.075, 1.04, 2, 0.022),
    tableWoodMat
  );
  receptionTop.position.set(0, 0.9825, 0);
  receptionTop.castShadow = true;
  receptionTop.receiveShadow = true;
  const receptionBrassTrim = new THREE.Mesh(
    mergeStaticParts([
      { geo: new RoundedBoxGeometry(3.56, 0.018, 0.94, 1, 0.004), pos: [0, 0.94, 0] },
      { geo: new RoundedBoxGeometry(3.5, 0.02, 0.9, 1, 0.004), pos: [0, 0.105, 0] },
      // Brass reception service bell on right side
      { geo: new THREE.CylinderGeometry(0.042, 0.055, 0.014, 14), pos: [1.45, 1.027, -0.22] },
      { geo: new THREE.SphereGeometry(0.036, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), pos: [1.45, 1.034, -0.22] }
    ]),
    brassMat
  );
  receptionGroup.add(receptionBody, receptionTop, receptionBrassTrim);

  // Small neat stack of 3 hardcover books resting on reception desk
  const counterBookColors = ['#2e5344', '#7a3b34', '#2d4b6a'];
  for (let b = 0; b < 3; b++) {
    const cb = new THREE.Mesh(
      new RoundedBoxGeometry(0.24 - b * 0.012, 0.034, 0.32 - b * 0.014, 2, 0.006),
      new THREE.MeshStandardMaterial({
        map: bookClothTex,
        color: counterBookColors[b],
        roughness: 0.68
      })
    );
    cb.position.set(1.52, 1.037 + b * 0.034, 0.12);
    cb.rotation.y = (b - 1) * 0.14;
    receptionGroup.add(cb);
  }
  group.add(receptionGroup);
  obstacleMeshes.push(receptionBody, receptionTop);

  // Welcome Reception Signboard mounted on brass stanchions with molded walnut & brass frame
  const signGroup = new THREE.Group();
  signGroup.position.set(7.22, 1.02, 5.26);
  signGroup.rotation.y = -0.14;

  const signBacking = new THREE.Mesh(
    new RoundedBoxGeometry(1.74, 0.74, 0.06, 2, 0.018),
    darkWoodMat
  );
  signBacking.position.set(0, 0.68, -0.01);
  const signBezel = new THREE.Mesh(
    mergeStaticParts([
      { geo: new RoundedBoxGeometry(1.68, 0.024, 0.03, 1, 0.005), pos: [0, 1.01, 0.026] },
      { geo: new RoundedBoxGeometry(1.68, 0.024, 0.03, 1, 0.005), pos: [0, 0.35, 0.026] },
      { geo: new RoundedBoxGeometry(0.024, 0.68, 0.03, 1, 0.005), pos: [-0.825, 0.68, 0.026] },
      { geo: new RoundedBoxGeometry(0.024, 0.68, 0.03, 1, 0.005), pos: [0.825, 0.68, 0.026] }
    ]),
    brassMat
  );
  const signBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(1.62, 0.64),
    new THREE.MeshStandardMaterial({
      map: createSignTexture('静阅云馆 · 3D 阅览室', '入座计时阅读 · 数据全留本地'),
      roughness: 0.35
    })
  );
  signBoard.position.set(0, 0.68, 0.022);
  const signBoardBack = new THREE.Mesh(
    new THREE.PlaneGeometry(1.62, 0.64),
    new THREE.MeshStandardMaterial({
      map: createSignTexture('静阅云馆 · 3D 阅览室', '入座计时阅读 · 数据全留本地'),
      roughness: 0.35
    })
  );
  signBoardBack.position.set(0, 0.68, -0.042);
  signBoardBack.rotation.y = Math.PI;
  const postGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.34, 12);
  for (const sx of [-0.54, 0.54]) {
    const post = new THREE.Mesh(postGeo, brassMat);
    post.position.set(sx, 0.17, -0.01);
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.026, 14), brassMat);
    flange.position.set(sx, 0.013, -0.01);
    signGroup.add(post, flange);
  }
  signGroup.add(signBacking, signBezel, signBoard, signBoardBack);
  group.add(signGroup);

  // Interactive 3D Digital Library Catalog Terminal clearly separated on the left half of Reception Counter
  const kioskGroup = new THREE.Group();
  kioskGroup.position.set(5.05, 1.02, 5.12);
  kioskGroup.rotation.y = -0.24;

  const kioskStand = new THREE.Mesh(new RoundedBoxGeometry(0.96, 0.055, 0.52, 2, 0.018), metalLegMat);
  kioskStand.position.set(0, 0.028, 0);
  const kioskTrimRing = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.016, 0.42, 1, 0.005), brassMat);
  kioskTrimRing.position.set(0, 0.058, 0);
  const kioskNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.078, 0.42, 16), brassMat);
  kioskNeck.position.set(0, 0.25, -0.06);

  const screenBezel = new THREE.Mesh(new RoundedBoxGeometry(0.94, 0.6, 0.05, 2, 0.016), metalLegMat);
  screenBezel.position.set(0, 0.5, 0.02);
  screenBezel.rotation.x = -0.32;
  const screenBrassBorder = new THREE.Mesh(new RoundedBoxGeometry(0.955, 0.615, 0.024, 2, 0.01), brassMat);
  screenBrassBorder.position.set(0, 0.5, 0.012);
  screenBrassBorder.rotation.x = -0.32;

  const kioskScreenTex = createKioskScreenTexture();
  const screenMat = new THREE.MeshStandardMaterial({
    map: kioskScreenTex,
    emissiveMap: kioskScreenTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.55,
    roughness: 0.22
  });
  const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.52), screenMat);
  screenFace.position.set(0, 0.5, 0.047);
  screenFace.rotation.x = -0.32;

  // Larger invisible raycast box covering screen & counter stand for effortless clicking
  const kioskHitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.95, 0.7),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  kioskHitMesh.position.set(0, 0.48, 0);
  kioskHitMesh.userData = { kioskId: 'catalog-terminal' };
  hitMeshes.push(kioskHitMesh);

  // Crisp floating callout badge above the digital terminal
  const kBadgeCanvas = document.createElement('canvas');
  kBadgeCanvas.width = 360;
  kBadgeCanvas.height = 84;
  const kCtx = kBadgeCanvas.getContext('2d')!;
  kCtx.fillStyle = 'rgba(17, 37, 30, 0.9)';
  kCtx.beginPath();
  kCtx.roundRect(10, 10, 340, 64, 24);
  kCtx.fill();
  kCtx.strokeStyle = '#e5bd73';
  kCtx.lineWidth = 3;
  kCtx.stroke();
  kCtx.fillStyle = '#fbf4e4';
  kCtx.font = '700 24px system-ui, "Microsoft YaHei", sans-serif';
  kCtx.textAlign = 'center';
  kCtx.fillText('🔍 点击打开 · 数字查书终端', 180, 50);
  const kBadgeTex = new THREE.CanvasTexture(kBadgeCanvas);
  kBadgeTex.colorSpace = THREE.SRGBColorSpace;
  const kioskBadgeSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: kBadgeTex, transparent: true, depthWrite: false })
  );
  kioskBadgeSprite.position.set(0, 1.08, 0);
  kioskBadgeSprite.scale.set(1.42, 0.34, 1);

  kioskGroup.add(
    kioskStand,
    kioskTrimRing,
    kioskNeck,
    screenBrassBorder,
    screenBezel,
    screenFace,
    kioskHitMesh,
    kioskBadgeSprite
  );
  group.add(kioskGroup);

  // Warm floor guide ring highlighting a target bookshelf bay searched from the terminal
  const shelfBeaconMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide
  });
  const shelfBeaconMesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 36), shelfBeaconMat);
  shelfBeaconMesh.rotation.x = -Math.PI / 2;
  shelfBeaconMesh.position.y = 0.03;
  shelfBeaconMesh.visible = false;
  group.add(shelfBeaconMesh);

  const setHighlightedBay = (bayId: string | null, faceIdx = 0) => {
    if (!bayId) {
      shelfBeaconMesh.visible = false;
      return;
    }
    const bay = LIBRARY_BAY_LAYOUTS.find((b) => b.id === bayId);
    if (!bay) {
      shelfBeaconMesh.visible = false;
      return;
    }
    const faceSign = bay.doubleSided && faceIdx === 1 ? -1 : 1;
    const fwdX = Math.sin(bay.rotY) * faceSign;
    const fwdZ = Math.cos(bay.rotY) * faceSign;
    const standDist = bay.doubleSided ? 1.1 : 1.05;
    shelfBeaconMesh.position.set(bay.x + fwdX * standDist, 0.03, bay.z + fwdZ * standDist);
    shelfBeaconMesh.visible = true;
  };

  // Sculpted Indoor Fiddle-Leaf Plants (shared curved leaf blade geometry, double-sided foliage)
  const potMat = new THREE.MeshStandardMaterial({ color: '#d4c6b2', roughness: 0.72, metalness: 0.04 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#456f4c', roughness: 0.56, side: THREE.DoubleSide });
  const soilMat = new THREE.MeshStandardMaterial({ color: '#3c2b1e', roughness: 0.95 });
  const stemMat = new THREE.MeshStandardMaterial({ color: '#5c4632', roughness: 0.85 });
  const plantGeos = createPlantGeometries();
  const plantCoords: Array<[number, number, number]> = [
    [-13.75, -8.0, 0.2],
    [13.75, -8.0, -0.8],
    [-13.75, 7.9, 1.3],
    [13.75, 7.9, -2.1]
  ];
  for (const [px, pz, rotY] of plantCoords) {
    const plant = new THREE.Group();
    const pot = new THREE.Mesh(plantGeos.potGeo, potMat);
    pot.castShadow = true;
    pot.receiveShadow = true;
    const soil = new THREE.Mesh(plantGeos.soilGeo, soilMat);
    const stems = new THREE.Mesh(plantGeos.stemGeo, stemMat);
    const leaves = new THREE.Mesh(plantGeos.leafGeo, leafMat);
    leaves.castShadow = true;
    plant.add(pot, soil, stems, leaves);
    plant.position.set(px, 0, pz);
    plant.rotation.y = rotY;
    group.add(plant);
  }

  // Two Beveled Central Reading Tables (with under-top aprons, H-stretchers, brass ferrules & profiled center spine)
  const tableWoodParts: MergePart[] = [];
  const tableMetalParts: MergePart[] = [];
  const tableBrassParts: MergePart[] = [];
  const tableLegGeo = new THREE.CylinderGeometry(0.036, 0.026, 0.7, 12);
  const legCollarGeo = new THREE.CylinderGeometry(0.044, 0.04, 0.035, 12);
  const legFerruleGeo = new THREE.CylinderGeometry(0.028, 0.025, 0.045, 12);

  for (const tx of [-4.2, 4.2]) {
    const top = new THREE.Mesh(new RoundedBoxGeometry(4.65, 0.085, 1.65, 2, 0.024), tableWoodMat);
    top.position.set(tx, 0.76, -0.6);
    top.castShadow = true;
    top.receiveShadow = true;
    group.add(top);
    obstacleMeshes.push(top);

    // Under-top beveled walnut apron frame + profiled center book/divider spine with brass end finials
    tableWoodParts.push(
      { geo: new RoundedBoxGeometry(4.32, 0.075, 1.38, 2, 0.014), pos: [tx, 0.695, -0.6] },
      { geo: new RoundedBoxGeometry(4.24, 0.052, 0.14, 2, 0.016), pos: [tx, 0.822, -0.6] },
      // Lower H-stretcher footrest rails
      { geo: new RoundedBoxGeometry(4.02, 0.04, 0.06, 2, 0.012), pos: [tx, 0.21, -0.6] },
      { geo: new RoundedBoxGeometry(0.06, 0.04, 1.22, 2, 0.012), pos: [tx - 2.0, 0.21, -0.6] },
      { geo: new RoundedBoxGeometry(0.06, 0.04, 1.22, 2, 0.012), pos: [tx + 2.0, 0.21, -0.6] }
    );
    tableBrassParts.push(
      { geo: new RoundedBoxGeometry(0.036, 0.056, 0.15, 1, 0.008), pos: [tx - 2.12, 0.824, -0.6] },
      { geo: new RoundedBoxGeometry(0.036, 0.056, 0.15, 1, 0.008), pos: [tx + 2.12, 0.824, -0.6] },
      { geo: new RoundedBoxGeometry(3.96, 0.014, 0.042, 1, 0.004), pos: [tx, 0.85, -0.6] }
    );

    for (const [lx, lz] of [
      [tx - 2.0, -1.2],
      [tx + 2.0, -1.2],
      [tx - 2.0, 0.0],
      [tx + 2.0, 0.0]
    ]) {
      tableMetalParts.push({ geo: tableLegGeo, pos: [lx, 0.395, lz] });
      tableBrassParts.push(
        { geo: legCollarGeo, pos: [lx, 0.705, lz] },
        { geo: legFerruleGeo, pos: [lx, 0.0225, lz] }
      );
    }
  }

  // 4 Beveled Window Study Desks (with walnut drawer apron, brass drawer pulls & leg ferrules)
  const deskLegGeo = new THREE.CylinderGeometry(0.03, 0.022, 0.7, 12);
  for (const wx of [-6.3, -2.1, 2.1, 6.3]) {
    const deskTop = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.075, 0.98, 2, 0.022), tableWoodMat);
    deskTop.position.set(wx, 0.76, -6.45);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    group.add(deskTop);
    obstacleMeshes.push(deskTop);

    tableWoodParts.push(
      { geo: new RoundedBoxGeometry(1.54, 0.095, 0.78, 2, 0.014), pos: [wx, 0.68, -6.45] },
      { geo: new RoundedBoxGeometry(1.52, 0.036, 0.05, 1, 0.008), pos: [wx, 0.21, -6.82] }
    );
    // Brass drawer pulls facing seated reader (+Z)
    for (const px of [wx - 0.36, wx + 0.36]) {
      tableBrassParts.push({
        geo: new RoundedBoxGeometry(0.11, 0.018, 0.022, 1, 0.005),
        pos: [px, 0.68, -6.052]
      });
    }

    for (const [lx, lz] of [
      [wx - 0.76, -6.82],
      [wx + 0.76, -6.82],
      [wx - 0.76, -6.08],
      [wx + 0.76, -6.08]
    ]) {
      tableMetalParts.push({ geo: deskLegGeo, pos: [lx, 0.395, lz] });
      tableBrassParts.push(
        { geo: legCollarGeo, pos: [lx, 0.705, lz] },
        { geo: legFerruleGeo, pos: [lx, 0.0225, lz] }
      );
    }
  }
  tableLegGeo.dispose();
  deskLegGeo.dispose();
  legCollarGeo.dispose();
  legFerruleGeo.dispose();
  group.add(
    new THREE.Mesh(mergeStaticParts(tableWoodParts), darkWoodMat),
    new THREE.Mesh(mergeStaticParts(tableMetalParts), metalLegMat),
    new THREE.Mesh(mergeStaticParts(tableBrassParts), brassMat)
  );

  // Build 12 Detailed Seats (Ergonomic Armchair + Stitched Leather Blotter + Pen Tray + Brass Lamp + Ceramic Mug + Book)
  const blotterMat = new THREE.MeshStandardMaterial({
    map: blotterTex,
    bumpMap: fabricBump,
    bumpScale: 0.004,
    roughness: 0.76,
    metalness: 0.04
  });
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const decorPageMats = createDecorativeBookMaterials();
  const decorStackMat = new THREE.MeshStandardMaterial({
    map: bookPageTex,
    color: '#efe5d0',
    roughness: 0.94,
    envMapIntensity: 0.12
  });
  const decorHeadbandMat = new THREE.MeshStandardMaterial({ color: '#7f3532', roughness: 0.72 });
  const decorRibbonMat = new THREE.MeshStandardMaterial({ color: '#a83c3c', roughness: 0.55 });
  const coffeeMat = new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.2 });
  const chairShadowMat = new THREE.MeshBasicMaterial({
    color: '#1a1510',
    transparent: true,
    opacity: 0.18,
    depthWrite: false
  });

  // Instanced Chairs across all 12 seats (collapses 144 chair meshes into 3 InstancedMeshes)
  const chairGeos = createChairGeometries();
  const chairWoodInst = new THREE.InstancedMesh(chairGeos.woodGeo, darkWoodMat, SEAT_LAYOUTS.length);
  chairWoodInst.castShadow = true;
  const chairCushionInst = new THREE.InstancedMesh(chairGeos.cushionGeo, cushionMat, SEAT_LAYOUTS.length);
  chairCushionInst.castShadow = true;
  chairCushionInst.receiveShadow = true;
  const chairShadowInst = new THREE.InstancedMesh(chairGeos.shadowGeo, chairShadowMat, SEAT_LAYOUTS.length);
  const chairDummy = new THREE.Object3D();

  const lampGeos = createLampGeometries();
  const mugGeos = createMugGeometries();
  const blotterGeo = new RoundedBoxGeometry(0.68, 0.011, 0.44, 2, 0.004);
  const penTrayGeo = mergeStaticParts([
    { geo: new RoundedBoxGeometry(0.19, 0.014, 0.068, 2, 0.004), pos: [0, 0.007, 0] },
    { geo: new THREE.CylinderGeometry(0.0045, 0.0038, 0.15, 8), pos: [0, 0.017, 0], rot: [0, 0.12, Math.PI / 2] }
  ]);
  const blotterInst = new THREE.InstancedMesh(blotterGeo, blotterMat, SEAT_LAYOUTS.length);
  blotterInst.receiveShadow = true;
  const penTrayInst = new THREE.InstancedMesh(penTrayGeo, darkWoodMat, SEAT_LAYOUTS.length);
  const lampBrassInst = new THREE.InstancedMesh(lampGeos.brassGeo, brassMat, SEAT_LAYOUTS.length);
  const mugCeramicInst = new THREE.InstancedMesh(mugGeos.ceramicGeo, ceramicMat, SEAT_LAYOUTS.length);
  const mugCoffeeInst = new THREE.InstancedMesh(mugGeos.coffeeGeo, coffeeMat, SEAT_LAYOUTS.length);
  const propDummy = new THREE.Object3D();

  for (let sIdx = 0; sIdx < SEAT_LAYOUTS.length; sIdx++) {
    const seat = SEAT_LAYOUTS[sIdx];
    chairDummy.position.set(seat.x, 0, seat.z);
    chairDummy.rotation.set(0, seat.chairYaw, 0);
    chairDummy.scale.set(1, 1, 1);
    chairDummy.updateMatrix();
    chairWoodInst.setMatrixAt(sIdx, chairDummy.matrix);
    chairCushionInst.setMatrixAt(sIdx, chairDummy.matrix);
    chairDummy.position.y = 0.005;
    chairDummy.updateMatrix();
    chairShadowInst.setMatrixAt(sIdx, chairDummy.matrix);

    const deskSurfaceY = Math.abs(seat.deskZ) > 3 ? 0.798 : 0.803;

    propDummy.position.set(seat.deskX, deskSurfaceY + 0.004, seat.deskZ);
    propDummy.rotation.set(0, seat.chairYaw, 0);
    propDummy.scale.set(1, 1, 1);
    propDummy.updateMatrix();
    blotterInst.setMatrixAt(sIdx, propDummy.matrix);

    // Instanced walnut pen tray & ceramic coffee/tea mug beside desk blotter
    const sideOffset = seat.lampX < seat.deskX ? 0.42 : -0.42;
    propDummy.position.set(
      seat.deskX + sideOffset,
      deskSurfaceY,
      seat.deskZ + (seat.chairYaw === 0 ? -0.1 : 0.1)
    );
    propDummy.rotation.set(0, seat.chairYaw + (sIdx % 2 === 0 ? 0.4 : -0.4), 0);
    propDummy.updateMatrix();
    mugCeramicInst.setMatrixAt(sIdx, propDummy.matrix);
    mugCoffeeInst.setMatrixAt(sIdx, propDummy.matrix);

    propDummy.position.set(
      seat.deskX + sideOffset * 0.96,
      deskSurfaceY,
      seat.deskZ + (seat.chairYaw === 0 ? 0.13 : -0.13)
    );
    propDummy.rotation.set(0, seat.chairYaw + 0.18, 0);
    propDummy.updateMatrix();
    penTrayInst.setMatrixAt(sIdx, propDummy.matrix);

    // Curved-neck Brass Banker's Lamp (brass stand + end caps + pull chain instanced; shade/bulb per-seat)
    const lampShadeMat = new THREE.MeshStandardMaterial({
      color: '#256647',
      emissive: '#ffd584',
      emissiveIntensity: 0.08,
      roughness: 0.18,
      metalness: 0.08
    });
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff6e0',
      emissive: '#ffcf73',
      emissiveIntensity: 0.3
    });
    const { group: lampGroup, glowSprite: lampGlowSprite } = buildBankerLampHeadFromShared(
      lampGeos,
      lampShadeMat,
      lampBulbMat,
      glowTex
    );
    const sideSign = seat.lampX < seat.deskX ? 1 : -1;
    const lampRotY = seat.chairYaw === 0 ? Math.PI - sideSign * 0.52 : sideSign * 0.52;
    lampGroup.position.set(seat.lampX, deskSurfaceY, seat.lampZ);
    lampGroup.rotation.y = lampRotY;
    group.add(lampGroup);
    propDummy.position.set(seat.lampX, deskSurfaceY, seat.lampZ);
    propDummy.rotation.set(0, lampRotY, 0);
    propDummy.updateMatrix();
    lampBrassInst.setMatrixAt(sIdx, propDummy.matrix);

    // Realistic Open Hardcover Book resting on the desk blotter (single book per occupied seat)
    const openBookShell = buildOpenBookShell({
      leftPageMat: decorPageMats.leftMat,
      rightPageMat: decorPageMats.rightMat,
      coverColor: '#3f6a58',
      castShadow: false,
      receiveShadow: false,
      sharedStackMat: decorStackMat,
      sharedHeadbandMat: decorHeadbandMat,
      sharedRibbonMat: decorRibbonMat
    });
    const deskBookGroup = openBookShell.group;
    const deskBookCoverMat = openBookShell.coverMat;
    deskBookGroup.scale.setScalar(0.95);
    deskBookGroup.position.set(seat.deskX, 0.8165, seat.deskZ);
    // Align bottom edge (+Z) toward reader sitting at seat
    deskBookGroup.rotation.y = seat.chairYaw + Math.PI;
    deskBookGroup.visible = false;
    group.add(deskBookGroup);

    // Glowing floor availability ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.49, 36), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(seat.x, 0.024, seat.z);
    group.add(ringMesh);

    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.95), hitMat);
    hitMesh.position.set(seat.x, 0.68, seat.z);
    hitMesh.userData = { seatId: seat.id };
    group.add(hitMesh);
    hitMeshes.push(hitMesh);

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 256;
    badgeCanvas.height = 84;
    const badgeTexture = new THREE.CanvasTexture(badgeCanvas);
    badgeTexture.colorSpace = THREE.SRGBColorSpace;
    const badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: badgeTexture, transparent: true, depthTest: false })
    );
    badgeSprite.position.set(seat.x, 1.36, seat.z);
    badgeSprite.scale.set(1.06, 0.35, 1);
    badgeSprite.renderOrder = 18;
    group.add(badgeSprite);

    const handle: SeatVisualHandle = {
      layout: seat,
      hitMesh,
      ringMesh,
      ringMat,
      lampShadeMat,
      lampBulbMat,
      lampGlowSprite,
      deskBookGroup,
      deskBookCoverMat,
      badgeSprite,
      badgeCanvas,
      badgeTexture,
      lastBadgeKey: ''
    };
    updateSeatVisual(handle, false, false, false, null, null);
    seatHandles.set(seat.id, handle);
  }

  chairWoodInst.instanceMatrix.needsUpdate = true;
  chairCushionInst.instanceMatrix.needsUpdate = true;
  chairShadowInst.instanceMatrix.needsUpdate = true;
  blotterInst.instanceMatrix.needsUpdate = true;
  penTrayInst.instanceMatrix.needsUpdate = true;
  lampBrassInst.instanceMatrix.needsUpdate = true;
  mugCeramicInst.instanceMatrix.needsUpdate = true;
  mugCoffeeInst.instanceMatrix.needsUpdate = true;
  group.add(
    chairWoodInst,
    chairCushionInst,
    chairShadowInst,
    blotterInst,
    penTrayInst,
    lampBrassInst,
    mugCeramicInst,
    mugCoffeeInst
  );

  return {
    group,
    seatHandles,
    hitMeshes,
    shelfBookHitMeshes,
    obstacleMeshes,
    updateBackdrop,
    setHighlightedBay,
    updateShelfCatalog
  };
}

export function updateSeatVisual(
  handle: SeatVisualHandle,
  occupied: boolean,
  isSelf: boolean,
  isHighlighted: boolean,
  bookColor: string | null,
  occupantLabel: string | null
): void {
  if (occupied) {
    handle.ringMat.color.set(isSelf ? '#f59e0b' : '#94a3b8');
    handle.ringMat.opacity = isSelf ? 0.72 : 0.22;
    handle.lampShadeMat.emissiveIntensity = 1.05;
    handle.lampBulbMat.emissiveIntensity = 1.8;
    handle.lampGlowSprite.material.opacity = 0.76;
    handle.deskBookGroup.visible = true;
    if (bookColor) handle.deskBookCoverMat.color.set(bookColor);
    handle.badgeSprite.visible = false;
  } else {
    handle.ringMat.color.set(isHighlighted ? '#fde047' : '#34d399');
    handle.ringMat.opacity = isHighlighted ? 0.95 : 0.62;
    handle.lampShadeMat.emissiveIntensity = 0.06;
    handle.lampBulbMat.emissiveIntensity = 0.15;
    handle.lampGlowSprite.material.opacity = 0.08;
    handle.deskBookGroup.visible = false;
    handle.badgeSprite.visible = true;
  }

  const key = `${occupied}|${isSelf}|${isHighlighted}|${occupantLabel ?? ''}`;
  if (key === handle.lastBadgeKey) return;
  handle.lastBadgeKey = key;

  if (!occupied) {
    const ctx = handle.badgeCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 84);
    ctx.fillStyle = isHighlighted ? 'rgba(20, 48, 36, 0.92)' : 'rgba(17, 37, 30, 0.78)';
    ctx.beginPath();
    ctx.roundRect(12, 14, 232, 56, 20);
    ctx.fill();
    ctx.strokeStyle = isHighlighted ? '#fde047' : '#34d399';
    ctx.lineWidth = isHighlighted ? 3 : 2;
    ctx.stroke();

    ctx.fillStyle = '#ecfdf5';
    ctx.textAlign = 'center';
    ctx.font = '600 22px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText(`${handle.layout.id} · 空座可入座`, 128, 49);
    handle.badgeTexture.needsUpdate = true;
  }
}
