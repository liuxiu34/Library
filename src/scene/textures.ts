import * as THREE from 'three';

export function createOakFloorTextures(
  repeatX = 7,
  repeatY = 6
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 512;
  colorCanvas.height = 512;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = '#bf9669';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  const plankW = 256;
  const tones = ['#c59c6f', '#b88d5f', '#cda67a', '#b18659', '#c9a072'];

  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * (plankW / 2);
    for (let col = -1; col < 3; col++) {
      const x = col * plankW + offset;
      const y = row * plankH;
      ctx.fillStyle = tones[(row * 5 + col + 4) % tones.length];
      ctx.fillRect(x, y, plankW, plankH);

      bCtx.fillStyle = '#a8a8a8';
      bCtx.fillRect(x + 2, y + 2, plankW - 4, plankH - 4);

      // Fine wood grain
      for (let g = 5; g < plankH - 4; g += 5) {
        const alpha = 0.06 + ((g * 13) % 7) * 0.015;
        ctx.strokeStyle = `rgba(92, 58, 28, ${alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + g);
        ctx.bezierCurveTo(x + 85, y + g + 2.5, x + 175, y + g - 2.5, x + plankW - 2, y + g);
        ctx.stroke();

        bCtx.strokeStyle = 'rgba(130,130,130,0.45)';
        bCtx.lineWidth = 1;
        bCtx.beginPath();
        bCtx.moveTo(x + 2, y + g);
        bCtx.lineTo(x + plankW - 2, y + g);
        bCtx.stroke();
      }

      // Beveled plank groove
      ctx.strokeStyle = 'rgba(72, 44, 20, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, plankW, plankH);

      bCtx.strokeStyle = '#303030';
      bCtx.lineWidth = 3;
      bCtx.strokeRect(x, y, plankW, plankH);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);

  return { map, bumpMap };
}

export function createWoodTableTexture(baseHex = '#9c7148'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle plank lamination bands so large wood surfaces avoid flat uniform fill
  const bandHeights = [128, 96, 144, 144];
  let bandY = 0;
  for (let b = 0; b < bandHeights.length; b++) {
    const bh = bandHeights[b];
    ctx.fillStyle = b % 2 === 0 ? 'rgba(255, 236, 206, 0.045)' : 'rgba(34, 18, 6, 0.055)';
    ctx.fillRect(0, bandY, 512, bh);
    ctx.fillStyle = 'rgba(42, 22, 8, 0.14)';
    ctx.fillRect(0, bandY, 512, 1.5);
    bandY += bh;
  }

  // Cathedral & straight grain striations
  for (let y = 3; y < 512; y += 5) {
    const isMajor = y % 20 === 0;
    ctx.strokeStyle = isMajor ? 'rgba(44, 24, 10, 0.22)' : 'rgba(58, 32, 12, 0.1)';
    ctx.lineWidth = isMajor ? 1.8 : 0.9;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      140,
      y + Math.sin(y * 0.085) * 5.5,
      360,
      y - Math.cos(y * 0.075) * 5.5,
      512,
      y
    );
    ctx.stroke();
  }

  // Fine wood pores & warm figure highlights
  for (let i = 0; i < 650; i++) {
    const x = (i * 131) % 512;
    const y = (i * 89) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 228, 188, 0.06)' : 'rgba(38, 18, 6, 0.08)';
    ctx.fillRect(x, y, 8 + (i % 14), 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createWoodBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 2; y < 256; y += 4) {
    ctx.strokeStyle = y % 12 === 0 ? 'rgba(56,56,56,0.55)' : 'rgba(164,164,164,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(75, y + Math.sin(y * 0.1) * 3, 175, y - Math.cos(y * 0.1) * 3, 256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createFabricBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const bright = (x + y) % 8 === 0 ? '#a6a6a6' : '#656565';
      ctx.fillStyle = bright;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function createRugTexture(baseHex = '#6d5c4f', borderHex = '#b99f7b'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle radial warmth gradient in center field
  const centerGlow = ctx.createRadialGradient(256, 256, 20, 256, 256, 240);
  centerGlow.addColorStop(0, 'rgba(255, 240, 214, 0.08)');
  centerGlow.addColorStop(1, 'rgba(24, 18, 12, 0.12)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, 512, 512);

  // Woven warp/weft texture
  for (let i = 0; i < 4200; i++) {
    const x = (i * 97) % 512;
    const y = (i * 53) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
    ctx.fillRect(x, y, 3, 2);
  }

  // Layered classic library carpet border & corner motifs
  ctx.strokeStyle = 'rgba(34, 48, 41, 0.55)';
  ctx.lineWidth = 34;
  ctx.strokeRect(25, 25, 462, 462);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(38, 38, 436, 436);
  ctx.strokeStyle = 'rgba(224, 198, 152, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(48, 48, 416, 416);

  // Repeating border key ticks
  ctx.fillStyle = 'rgba(214, 186, 138, 0.42)';
  for (let t = 56; t <= 456; t += 24) {
    ctx.fillRect(t - 3, 24, 6, 6);
    ctx.fillRect(t - 3, 482, 6, 6);
    ctx.fillRect(24, t - 3, 6, 6);
    ctx.fillRect(482, t - 3, 6, 6);
  }

  // Subtle corner diamond medallions
  const drawDiamond = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  ctx.fillStyle = 'rgba(198, 170, 129, 0.25)';
  ctx.strokeStyle = 'rgba(232, 208, 166, 0.48)';
  ctx.lineWidth = 2;
  for (const [cx, cy] of [
    [76, 76],
    [436, 76],
    [76, 436],
    [436, 436]
  ]) {
    drawDiamond(cx, cy, 16);
  }

  // Subtle central rosette medallion
  ctx.fillStyle = 'rgba(42, 62, 52, 0.22)';
  ctx.strokeStyle = 'rgba(210, 182, 136, 0.32)';
  ctx.lineWidth = 2;
  drawDiamond(256, 256, 54);
  drawDiamond(256, 256, 30);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPlasterWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#efe8db';
  ctx.fillRect(0, 0, 512, 512);

  // Soft limewash mottled patches so walls read like real plaster instead of flat color
  for (let i = 0; i < 65; i++) {
    const x = (i * 193) % 512;
    const y = (i * 127) % 512;
    const r = 36 + (i % 5) * 16;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const warm = i % 2 === 0 ? 'rgba(224, 210, 188, 0.14)' : 'rgba(255, 252, 244, 0.16)';
    grad.addColorStop(0, warm);
    grad.addColorStop(1, 'rgba(239, 232, 219, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(176,158,132,0.065)' : 'rgba(255,255,255,0.09)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlasterBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const x = (i * 61) % 256;
    const y = (i * 107) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(104,104,104,0.35)' : 'rgba(154,154,154,0.35)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2.5);
  return tex;
}

export function createSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 240;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 640, 240);
  grad.addColorStop(0, '#1e312a');
  grad.addColorStop(1, '#2b4339');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 240);

  ctx.strokeStyle = '#c8a875';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, 612, 212);
  ctx.strokeStyle = 'rgba(200, 168, 117, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 592, 192);

  ctx.fillStyle = '#f8efe0';
  ctx.font = 'bold 46px system-ui, "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 320, 108);

  ctx.fillStyle = '#d3dfd6';
  ctx.font = '500 24px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText(subtitle, 320, 166);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Stylized 3D-anime / painterly coastal seascape panorama for north windows.
 * Horizon aligns with the mid-window aperture so both seated readers and
 * overview camera see crisp turquoise waves, sunlit clouds, cape & sailboats.
 */
export function createWindowSeascapeTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const W = 2560;
  const H = 854;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const horizonY = H * 0.55;
  const sunX = W * 0.59;
  const sunY = H * 0.29;

  // Deterministic PRNG so clouds, sparkles, and waves remain stable across reloads
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1. Luminous Shinkai-inspired anime sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0.0, '#2d79c7');
  skyGrad.addColorStop(0.32, '#5aaee3');
  skyGrad.addColorStop(0.66, '#a5dbf1');
  skyGrad.addColorStop(0.89, '#dff3ec');
  skyGrad.addColorStop(1.0, '#fff2d2');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, horizonY + 4);

  // Warm sun bloom & atmospheric halo
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 14, sunX, sunY, W * 0.26);
  sunHalo.addColorStop(0.0, 'rgba(255, 253, 236, 0.96)');
  sunHalo.addColorStop(0.11, 'rgba(255, 243, 200, 0.58)');
  sunHalo.addColorStop(0.42, 'rgba(255, 232, 178, 0.17)');
  sunHalo.addColorStop(1.0, 'rgba(255, 232, 178, 0)');
  ctx.fillStyle = sunHalo;
  ctx.fillRect(0, 0, W, horizonY + 90);

  // Soft diagonal sunlit sky beams
  ctx.save();
  for (let i = 0; i < 5; i++) {
    const bx = sunX + (i - 2) * 145;
    const beamGrad = ctx.createLinearGradient(sunX, sunY, bx - 220, horizonY);
    beamGrad.addColorStop(0, 'rgba(255, 249, 224, 0.11)');
    beamGrad.addColorStop(1, 'rgba(255, 249, 224, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(sunX - 18, sunY);
    ctx.lineTo(sunX + 18, sunY);
    ctx.lineTo(bx + 170, horizonY);
    ctx.lineTo(bx - 150, horizonY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Feathered high-altitude cirrus ribbons (dual-pass soft stroke, zero expensive CPU shadowBlur)
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const x0 = W * (0.04 + rand() * 0.78);
    const y0 = H * (0.08 + rand() * 0.21);
    const len = 180 + rand() * 340;
    const lift = -12 - rand() * 22;
    const alphaA = 0.18 + rand() * 0.16;
    const alphaB = 0.12 + rand() * 0.12;
    const baseW = 5 + rand() * 8;
    const grad = ctx.createLinearGradient(x0, y0, x0 + len, y0 + lift);
    grad.addColorStop(0, 'rgba(255, 253, 248, 0)');
    grad.addColorStop(0.35, `rgba(255, 253, 248, ${alphaA})`);
    grad.addColorStop(0.75, `rgba(240, 248, 255, ${alphaB})`);
    grad.addColorStop(1, 'rgba(255, 253, 248, 0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x0 + len * 0.48, y0 + lift * 0.65 - 8, x0 + len, y0 + lift);
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = grad;
    ctx.lineWidth = baseW * 2.4;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = baseW;
    ctx.stroke();
  }
  ctx.restore();

  // 2. Towering asymmetric cel-shaded cumulus cloud formations
  interface CloudPuff {
    x: number;
    y: number;
    r: number;
  }

  const drawAnimeCumulus = (
    puffs: CloudPuff[],
    baseY: number,
    minX: number,
    maxX: number,
    opacity = 0.98
  ) => {
    const center = (minX + maxX) * 0.5;
    const dirToSun = Math.sign(sunX - center) || 1;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.rect(minX - 180, 0, maxX - minX + 360, baseY + 6);
    ctx.clip();

    // Pass 1: Cool lavender-cerulean cloud shadow belly
    ctx.fillStyle = '#94b7db';
    for (const p of puffs) {
      ctx.beginPath();
      ctx.arc(p.x - dirToSun * p.r * 0.1, p.y + p.r * 0.12, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pass 2: Soft periwinkle mid-shadow transition
    ctx.fillStyle = '#bdd7ee';
    for (const p of puffs) {
      ctx.beginPath();
      ctx.arc(p.x - dirToSun * p.r * 0.03, p.y + p.r * 0.03, p.r * 0.94, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pass 3: Luminous ivory-blue cloud body shifted toward sunlight
    ctx.fillStyle = '#edf6fc';
    for (const p of puffs) {
      ctx.beginPath();
      ctx.arc(p.x + dirToSun * p.r * 0.11, p.y - p.r * 0.15, p.r * 0.86, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pass 4: Crisp sunlit rim crests along upper lobes
    ctx.fillStyle = '#fffef9';
    for (const p of puffs) {
      if (p.y > baseY - 34) continue;
      ctx.beginPath();
      ctx.arc(p.x + dirToSun * p.r * 0.21, p.y - p.r * 0.27, p.r * 0.67, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft bottom horizon mist fade so clouds float gently behind the distant sea
    const baseMist = ctx.createLinearGradient(0, baseY - 26, 0, baseY + 6);
    baseMist.addColorStop(0, 'rgba(232, 245, 245, 0)');
    baseMist.addColorStop(1, 'rgba(232, 245, 245, 0.68)');
    ctx.fillStyle = baseMist;
    ctx.fillRect(minX - 180, baseY - 26, maxX - minX + 360, 32);

    ctx.restore();
  };

  const makeTowerCloud = (
    cx: number,
    baseY: number,
    spanW: number,
    towerH: number,
    peakBias: number
  ): CloudPuff[] => {
    const puffs: CloudPuff[] = [];
    // Wide flat cloud apron along bottom
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      puffs.push({
        x: cx + (u - 0.5) * spanW,
        y: baseY - 10 - Math.sin(u * Math.PI) * 18,
        r: 24 + Math.sin(u * Math.PI) * 20 + rand() * 8
      });
    }
    // Secondary shoulder puffs
    for (let i = 0; i < 9; i++) {
      const u = i / 8;
      const env = Math.pow(Math.sin(u * Math.PI), 0.75);
      puffs.push({
        x: cx + (u - 0.5) * spanW * 0.82 + (rand() - 0.5) * 16,
        y: baseY - 24 - env * towerH * 0.48 - rand() * 14,
        r: 22 + env * 34 + rand() * 12
      });
    }
    // Asymmetric billowing cumulus tower peak
    const peakX = cx + peakBias * spanW * 0.22;
    for (let i = 0; i < 6; i++) {
      const v = i / 5;
      puffs.push({
        x: peakX + (rand() - 0.5) * (spanW * 0.26 * (1 - v * 0.4)),
        y: baseY - towerH * (0.42 + v * 0.56),
        r: (38 - v * 12) + rand() * 12
      });
    }
    return puffs;
  };

  // Multi-tiered towering clouds across the sky (especially rich framing for Windows 1-4)
  drawAnimeCumulus(makeTowerCloud(W * 0.11, horizonY - 8, 320, 105, 0.35), horizonY - 8, W * 0.03, W * 0.19, 0.84);
  drawAnimeCumulus(makeTowerCloud(W * 0.34, horizonY - 12, 420, 175, -0.35), horizonY - 12, W * 0.24, W * 0.44, 0.96);
  drawAnimeCumulus(makeTowerCloud(W * 0.485, horizonY - 10, 220, 88, 0.25), horizonY - 10, W * 0.43, W * 0.54, 0.88);
  drawAnimeCumulus(makeTowerCloud(W * 0.69, horizonY - 14, 460, 188, -0.25), horizonY - 14, W * 0.58, W * 0.80, 0.96);
  drawAnimeCumulus(makeTowerCloud(W * 0.88, horizonY - 10, 350, 120, -0.4), horizonY - 10, W * 0.80, W * 0.96, 0.88);

  // 3. Distant atmospheric mountain islands & faceted lighthouse cape
  ctx.save();
  // Far misty coastal range (left & right)
  ctx.fillStyle = '#93bed4';
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(W * 0.04, horizonY - 34);
  ctx.quadraticCurveTo(W * 0.09, horizonY - 48, W * 0.14, horizonY - 22);
  ctx.quadraticCurveTo(W * 0.19, horizonY - 10, W * 0.24, horizonY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#9ac3d7';
  ctx.beginPath();
  ctx.moveTo(W * 0.78, horizonY);
  ctx.quadraticCurveTo(W * 0.83, horizonY - 24, W * 0.88, horizonY - 36);
  ctx.quadraticCurveTo(W * 0.94, horizonY - 22, W, horizonY - 10);
  ctx.lineTo(W, horizonY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Mid-distance emerald coastal cape with cel-shaded cliff & lighthouse (framed in Window 1: 22.5%-32.5%)
  const capePeakX = W * 0.268;
  ctx.save();
  // Shaded base slope
  ctx.fillStyle = '#487959';
  ctx.beginPath();
  ctx.moveTo(W * 0.168, horizonY);
  ctx.quadraticCurveTo(W * 0.205, horizonY - 26, W * 0.236, horizonY - 46);
  ctx.quadraticCurveTo(W * 0.262, horizonY - 64, W * 0.285, horizonY - 56);
  ctx.lineTo(W * 0.304, horizonY - 34);
  ctx.lineTo(W * 0.324, horizonY);
  ctx.closePath();
  ctx.fill();

  // Sunlit grass terrace & upper ridge (cel-shaded bright green toward right sun)
  ctx.fillStyle = '#7dbf70';
  ctx.beginPath();
  ctx.moveTo(W * 0.195, horizonY - 12);
  ctx.quadraticCurveTo(W * 0.228, horizonY - 42, W * 0.264, horizonY - 61);
  ctx.quadraticCurveTo(W * 0.282, horizonY - 58, W * 0.296, horizonY - 38);
  ctx.quadraticCurveTo(W * 0.265, horizonY - 34, W * 0.235, horizonY - 22);
  ctx.closePath();
  ctx.fill();

  // Warm sandstone cliff bluff facing sea
  ctx.fillStyle = '#a58c6c';
  ctx.beginPath();
  ctx.moveTo(W * 0.275, horizonY - 44);
  ctx.lineTo(W * 0.304, horizonY - 34);
  ctx.lineTo(W * 0.324, horizonY);
  ctx.lineTo(W * 0.282, horizonY);
  ctx.closePath();
  ctx.fill();

  // Shaded cliff facet
  ctx.fillStyle = '#75644f';
  ctx.beginPath();
  ctx.moveTo(W * 0.268, horizonY);
  ctx.lineTo(W * 0.275, horizonY - 44);
  ctx.lineTo(W * 0.282, horizonY);
  ctx.closePath();
  ctx.fill();

  // Rounded stylized seaside trees beside lighthouse
  for (const [bx, by, br, col] of [
    [capePeakX - 36, horizonY - 46, 12, '#3a6949'],
    [capePeakX - 24, horizonY - 53, 14, '#589460'],
    [capePeakX - 20, horizonY - 56, 9, '#83be74'],
    [capePeakX + 20, horizonY - 43, 10, '#447654'],
    [capePeakX + 28, horizonY - 38, 8, '#73af6d']
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized anime coastal lighthouse
  const lhX = capePeakX - 2;
  const lhBaseY = horizonY - 54;
  ctx.fillStyle = '#fdf9f0';
  ctx.beginPath();
  ctx.moveTo(lhX - 9, lhBaseY);
  ctx.lineTo(lhX - 6, lhBaseY - 46);
  ctx.lineTo(lhX + 6, lhBaseY - 46);
  ctx.lineTo(lhX + 9, lhBaseY);
  ctx.closePath();
  ctx.fill();

  // Left-side shadow edge (sun is to the right!)
  ctx.fillStyle = 'rgba(116, 148, 178, 0.34)';
  ctx.beginPath();
  ctx.moveTo(lhX - 9, lhBaseY);
  ctx.lineTo(lhX - 6, lhBaseY - 46);
  ctx.lineTo(lhX - 1.5, lhBaseY - 46);
  ctx.lineTo(lhX - 1.5, lhBaseY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#c84f45';
  ctx.fillRect(lhX - 7.3, lhBaseY - 29, 14.6, 8);
  ctx.fillRect(lhX - 6.3, lhBaseY - 44, 12.6, 6);

  ctx.fillStyle = '#2d3b46';
  ctx.fillRect(lhX - 8, lhBaseY - 48, 16, 3);
  ctx.fillStyle = '#fff0b3';
  ctx.fillRect(lhX - 4.5, lhBaseY - 56, 9, 8);
  ctx.fillStyle = '#c84f45';
  ctx.beginPath();
  ctx.moveTo(lhX - 7.5, lhBaseY - 56);
  ctx.lineTo(lhX, lhBaseY - 65);
  ctx.lineTo(lhX + 7.5, lhBaseY - 56);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Cozy sunlit green island on right-side horizon (framed in Window 4: 67.5%-77.5%)
  ctx.save();
  ctx.fillStyle = '#4e8362';
  ctx.beginPath();
  ctx.moveTo(W * 0.706, horizonY);
  ctx.quadraticCurveTo(W * 0.735, horizonY - 30, W * 0.768, horizonY - 15);
  ctx.quadraticCurveTo(W * 0.785, horizonY - 6, W * 0.798, horizonY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7bb974';
  ctx.beginPath();
  ctx.moveTo(W * 0.722, horizonY - 12);
  ctx.quadraticCurveTo(W * 0.742, horizonY - 29, W * 0.768, horizonY - 15);
  ctx.quadraticCurveTo(W * 0.75, horizonY - 10, W * 0.722, horizonY - 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 4. Stylized sparkling ocean (horizonY -> H)
  const seaH = H - horizonY;
  const seaGrad = ctx.createLinearGradient(0, horizonY, 0, H);
  seaGrad.addColorStop(0.0, '#78d4de');
  seaGrad.addColorStop(0.14, '#36a8ce');
  seaGrad.addColorStop(0.48, '#1f80b3');
  seaGrad.addColorStop(1.0, '#144e7a');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, horizonY, W, seaH);

  // Broad painterly sunlit vs deeper current patches across the ocean
  ctx.save();
  for (let i = 0; i < 18; i++) {
    const t = rand();
    const y = horizonY + 25 + Math.pow(t, 1.45) * (seaH * 0.8);
    const x = rand() * W;
    const rx = 180 + t * 340;
    const ry = 8 + t * 24;
    const g = ctx.createRadialGradient(x, y, 4, x, y, rx);
    if (i % 2 === 0) {
      g.addColorStop(0, 'rgba(92, 206, 222, 0.2)');
      g.addColorStop(1, 'rgba(92, 206, 222, 0)');
    } else {
      g.addColorStop(0, 'rgba(13, 66, 108, 0.2)');
      g.addColorStop(1, 'rgba(13, 66, 108, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Luminous misty horizon line
  const mistGrad = ctx.createLinearGradient(0, horizonY - 6, 0, horizonY + 24);
  mistGrad.addColorStop(0, 'rgba(255, 249, 226, 0.62)');
  mistGrad.addColorStop(0.45, 'rgba(214, 248, 246, 0.3)');
  mistGrad.addColorStop(1, 'rgba(120, 212, 222, 0)');
  ctx.fillStyle = mistGrad;
  ctx.fillRect(0, horizonY - 6, W, 30);

  // Coastal surf foam line along base of lighthouse cape & right island
  ctx.save();
  ctx.fillStyle = 'rgba(248, 254, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(W * 0.246, horizonY + 1, W * 0.082, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(248, 254, 255, 0.62)';
  ctx.beginPath();
  ctx.ellipse(W * 0.752, horizonY + 1, W * 0.048, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Curved painterly wave swells & crisp cel-shaded seafoam crests
  ctx.save();
  const rows = 22;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const yBase = horizonY + 10 + Math.pow(t, 1.58) * (seaH - 22);
    const segCount = Math.floor(11 + (1 - t) * 16);

    for (let s = 0; s < segCount; s++) {
      const x = rand() * W;
      const w = (55 + t * 230) * (0.6 + rand() * 0.7);
      const y = yBase + (rand() - 0.5) * (4 + t * 10);
      const curve = (rand() - 0.5) * (2 + t * 5);

      ctx.strokeStyle =
        rand() > 0.48
          ? `rgba(196, 249, 252, ${0.22 + (1 - t * 0.35) * 0.26})`
          : `rgba(12, 64, 104, ${0.15 + t * 0.14})`;
      ctx.lineWidth = 1.2 + t * 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, y);
      ctx.quadraticCurveTo(x, y + curve, x + w * 0.5, y);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Sunlit golden shimmer path + four-point anime sparkle glints
  ctx.save();
  for (let i = 0; i < 140; i++) {
    const t = Math.pow(rand(), 1.32);
    const y = horizonY + 4 + t * (seaH * 0.76);
    const spread = 50 + t * 340;
    const x = sunX + (rand() - 0.5) * spread * (0.4 + rand() * 0.8);
    const w = 12 + t * 60 * (0.4 + rand() * 0.7);
    const h = 1.4 + t * 3.0;
    const alpha = (0.38 + (1 - t) * 0.52) * (0.6 + rand() * 0.4);
    ctx.fillStyle = rand() > 0.35 ? `rgba(255, 250, 220, ${alpha})` : `rgba(255, 232, 160, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (i % 9 === 0 && t > 0.12 && t < 0.72) {
      const sr = 4 + rand() * 6;
      ctx.fillStyle = `rgba(255, 253, 238, ${0.65 + rand() * 0.3})`;
      ctx.beginPath();
      ctx.moveTo(x - sr * 1.4, y);
      ctx.lineTo(x, y - sr * 0.35);
      ctx.lineTo(x + sr * 1.4, y);
      ctx.lineTo(x, y + sr * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y - sr);
      ctx.lineTo(x + sr * 0.25, y);
      ctx.lineTo(x, y + sr);
      ctx.lineTo(x - sr * 0.25, y);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // 5. Stylized white sailboats with gentle water reflections (framed in Windows 2, 3, 4)
  const drawSailboat = (bx: number, by: number, scale: number) => {
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(scale, scale);

    ctx.fillStyle = 'rgba(20, 82, 122, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 18, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(246, 250, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-4, 5);
    ctx.lineTo(1, 22);
    ctx.lineTo(6, 5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#4e3c34';
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.lineTo(10, 4.5);
    ctx.lineTo(-10, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f9f5eb';
    ctx.fillRect(-12, -1.5, 24, 2);

    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.moveTo(-1, -2);
    ctx.lineTo(-1, -34);
    ctx.quadraticCurveTo(9, -18, 10, -2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d8eaf5';
    ctx.beginPath();
    ctx.moveTo(-3, -2);
    ctx.lineTo(-2, -26);
    ctx.lineTo(-11, -3);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  };

  drawSailboat(W * 0.425, horizonY + 26, 1.05);
  drawSailboat(W * 0.545, horizonY + 14, 0.72);
  drawSailboat(W * 0.728, horizonY + 34, 1.15);

  // 6. Distant graceful seagulls placed cleanly in open sky
  ctx.save();
  ctx.strokeStyle = 'rgba(42, 74, 104, 0.65)';
  ctx.lineCap = 'round';
  for (const [gx, gy, gs] of [
    [W * 0.242, horizonY - 122, 1.0],
    [W * 0.258, horizonY - 138, 0.78],
    [W * 0.46, horizonY - 146, 0.85],
    [W * 0.745, horizonY - 178, 0.82]
  ] as const) {
    ctx.lineWidth = 2.0 * gs;
    ctx.beginPath();
    ctx.moveTo(gx - 11 * gs, gy + 2 * gs);
    ctx.quadraticCurveTo(gx - 5 * gs, gy - 6 * gs, gx, gy);
    ctx.quadraticCurveTo(gx + 5 * gs, gy - 6 * gs, gx + 11 * gs, gy + 2 * gs);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function createShelfPlaqueTexture(
  titleZh: string,
  titleEn: string,
  editionHint: string
): THREE.CanvasTexture {
  const W = 512;
  const H = 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#182b24');
  grad.addColorStop(0.5, '#223a31');
  grad.addColorStop(1, '#182b24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#d4b06a';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, W - 16, H - 16);
  ctx.strokeStyle = 'rgba(212, 176, 106, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(14, 14, W - 28, H - 28);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fbf3e2';
  ctx.font = 'bold 34px "Noto Serif SC", "Microsoft YaHei", serif';
  ctx.fillText(titleZh, W * 0.5, 52);

  ctx.fillStyle = '#d9bf86';
  ctx.font = '600 15px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText(titleEn, W * 0.5, 80);

  ctx.fillStyle = 'rgba(220, 232, 224, 0.78)';
  ctx.font = '500 14px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText(editionHint, W * 0.5, 104);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createShelfLabelAtlas(
  labels: readonly string[],
  maxAnisotropy = 4
): { texture: THREE.CanvasTexture; cols: number; rows: number } {
  const cols = 8;
  const rows = Math.max(1, Math.ceil(labels.length / cols));
  const W = 2048;
  const H = 2048;
  const cellW = W / cols; // 256 px
  const cellH = H / rows; // ~45 px for 360 labels
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#182b24';
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < labels.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellW;
    const y = row * cellH;
    const padX = 5;
    const padY = 4;

    // Warm ivory catalog label card inside dark brass bevel
    ctx.fillStyle = '#f6efde';
    ctx.fillRect(x + padX, y + padY, cellW - padX * 2, cellH - padY * 2);

    ctx.strokeStyle = '#b99352';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + padX + 2, y + padY + 2, cellW - padX * 2 - 4, cellH - padY * 2 - 4);

    ctx.fillStyle = '#182b23';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = labels[i] ?? '';
    const fontSize = text.length > 11 ? 20 : 23;
    ctx.font = `700 ${fontSize}px ui-monospace, "Cascadia Mono", Consolas, "Microsoft YaHei", sans-serif`;
    ctx.fillText(text, x + cellW * 0.5, y + cellH * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return { texture: tex, cols, rows };
}

export function createKioskScreenTexture(): THREE.CanvasTexture {
  const W = 640;
  const H = 400;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f231d');
  bg.addColorStop(1, '#1a382e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle gold hairline border
  ctx.strokeStyle = 'rgba(218, 182, 114, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, W - 24, H - 24);

  // Header bar
  ctx.fillStyle = '#f7efe0';
  ctx.font = 'bold 26px "Noto Serif SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('静阅云馆 · 馆藏数字检索终端', 36, 62);

  ctx.fillStyle = '#d8bc82';
  ctx.font = '600 14px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText('DIGITAL CATALOG TERMINAL · 中图法索书号查询', 36, 90);

  // Simulated GUI Search Box
  ctx.fillStyle = 'rgba(255, 252, 244, 0.94)';
  ctx.beginPath();
  ctx.roundRect(36, 116, W - 72, 54, 14);
  ctx.fill();
  ctx.fillStyle = '#5e564a';
  ctx.font = '500 18px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText('🔍  按书名（英/中）、作者或索书号检索...', 56, 149);

  // Quick category chips
  const chips = ['I 文学', 'B 哲学', 'F 经济', 'K 历史', 'Q 科学', 'T 技术'];
  let cx = 36;
  for (let i = 0; i < chips.length; i++) {
    const cw = 88;
    ctx.fillStyle = i === 0 ? '#d4b06a' : 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.roundRect(cx, 192, cw, 34, 17);
    ctx.fill();
    ctx.fillStyle = i === 0 ? '#14261f' : '#efe7d4';
    ctx.font = '600 15px system-ui, "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(chips[i], cx + cw * 0.5, 214);
    cx += cw + 10;
  }

  // Sample result preview row
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.roundRect(36, 246, W - 72, 112, 14);
  ctx.fill();

  ctx.fillStyle = '#d4b06a';
  ctx.beginPath();
  ctx.roundRect(54, 266, 96, 36, 8);
  ctx.fill();
  ctx.fillStyle = '#14261f';
  ctx.font = 'bold 20px ui-monospace, Consolas, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('I561.1', 102, 290);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fbf5e8';
  ctx.font = 'bold 21px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText('Hamlet / 哈姆雷特  ·  William Shakespeare', 166, 288);
  ctx.fillStyle = '#b9ddd0';
  ctx.font = '500 16px system-ui, "Microsoft YaHei", sans-serif';
  ctx.fillText('架位：左外排 WO-3（英国文学馆）· 第 5 层第 1 栏 · 架签 I561.1–I561.3', 54, 334);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBookPageBlockTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f2e9d5';
  ctx.fillRect(0, 0, W, H);

  // Fine page leaf striations along top/fore edges
  for (let y = 0; y < H; y += 2) {
    const tone = (y * 19) % 7;
    ctx.fillStyle =
      tone === 0
        ? 'rgba(122, 98, 66, 0.2)'
        : tone < 3
          ? 'rgba(156, 134, 102, 0.1)'
          : 'rgba(255, 252, 242, 0.22)';
    ctx.fillRect(0, y, W, 1);
  }
  for (let x = 0; x < W; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(126, 102, 70, 0.16)' : 'rgba(255, 252, 244, 0.26)';
    ctx.fillRect(x, 0, 1, H);
  }

  // Subtle recessed cover-board overhang shadow along top & left/right edges
  const edgeShadow = ctx.createLinearGradient(0, 0, 0, 36);
  edgeShadow.addColorStop(0, 'rgba(84, 64, 40, 0.26)');
  edgeShadow.addColorStop(1, 'rgba(84, 64, 40, 0)');
  ctx.fillStyle = edgeShadow;
  ctx.fillRect(0, 0, W, 36);

  const sideL = ctx.createLinearGradient(0, 0, 18, 0);
  sideL.addColorStop(0, 'rgba(84, 64, 40, 0.18)');
  sideL.addColorStop(1, 'rgba(84, 64, 40, 0)');
  ctx.fillStyle = sideL;
  ctx.fillRect(0, 0, 18, H);

  const sideR = ctx.createLinearGradient(W, 0, W - 18, 0);
  sideR.addColorStop(0, 'rgba(84, 64, 40, 0.18)');
  sideR.addColorStop(1, 'rgba(84, 64, 40, 0)');
  ctx.fillStyle = sideR;
  ctx.fillRect(W - 18, 0, 18, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBookClothTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ececec';
  ctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.075)';
    ctx.fillRect(0, y, S, 1);
  }
  for (let x = 0; x < S; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, 0, 1, S);
  }
  // Subtle organic buckram slub variation
  for (let i = 0; i < 400; i++) {
    const x = (i * 83) % S;
    const y = (i * 139) % S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 4, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBookClothBumpTexture(): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      ctx.fillStyle = (x + y) % 4 === 0 ? '#a8a8a8' : '#646464';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 4);
  return tex;
}

export function createBookSpineLabelTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 192;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fbf6ec';
  ctx.fillRect(0, 0, W, H);

  // Subtle parchment shading + classic inner frame rule
  ctx.strokeStyle = 'rgba(130, 96, 46, 0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = 'rgba(130, 96, 46, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(17, 17, W - 34, H - 34);

  // Simulated engraved title lines & bottom catalog rule
  ctx.fillStyle = 'rgba(42, 34, 24, 0.72)';
  ctx.fillRect(28, 44, W - 56, 8);
  ctx.fillRect(34, 62, W - 68, 6);
  ctx.fillStyle = 'rgba(42, 34, 24, 0.45)';
  ctx.fillRect(42, 82, W - 84, 5);
  ctx.fillStyle = 'rgba(148, 106, 48, 0.65)';
  ctx.fillRect(32, 118, W - 64, 3);
  ctx.fillStyle = 'rgba(42, 34, 24, 0.55)';
  ctx.fillRect(36, 136, W - 72, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBlotterTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 320;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#293931';
  ctx.fillRect(0, 0, W, H);

  // Fine pebble grain
  for (let i = 0; i < 3200; i++) {
    const x = (i * 97) % W;
    const y = (i * 59) % H;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Saddle-stitched perimeter border & gold-tooled inner trim
  ctx.strokeStyle = 'rgba(220, 198, 152, 0.52)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.setLineDash([]);

  ctx.strokeStyle = 'rgba(202, 166, 98, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createDoorGlassTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Warm sunlit frosted vestibule glass gradient (never exposes empty void outside)
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0.0, '#dce8e4');
  bg.addColorStop(0.45, '#efe7d6');
  bg.addColorStop(1.0, '#d8d2c3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical reeded glass ribs
  for (let x = 0; x < W; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(80, 96, 88, 0.06)';
    ctx.fillRect(x, 0, 4, H);
  }

  // Etched frosted border frame
  ctx.strokeStyle = 'rgba(130, 118, 96, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeStyle = 'rgba(255, 252, 244, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(22, 22, W - 44, H - 44);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWallArtTexture(variant: 0 | 1 | 2): THREE.CanvasTexture {
  const W = 384;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Cream conservation mat board
  ctx.fillStyle = '#f2ece0';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(110, 92, 68, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 46, W - 84, H - 92);

  // Artwork canvas area
  const ax = 48;
  const ay = 52;
  const aw = W - 96;
  const ah = H - 104;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ax, ay, aw, ah);
  ctx.clip();

  if (variant === 0) {
    // Coastal horizon & lighthouse print
    const sky = ctx.createLinearGradient(0, ay, 0, ay + ah * 0.62);
    sky.addColorStop(0, '#7eb2cf');
    sky.addColorStop(1, '#f3e4c6');
    ctx.fillStyle = sky;
    ctx.fillRect(ax, ay, aw, ah);

    ctx.fillStyle = '#4c8ea3';
    ctx.fillRect(ax, ay + ah * 0.58, aw, ah * 0.42);
    ctx.fillStyle = '#3f5b52';
    ctx.beginPath();
    ctx.moveTo(ax, ay + ah * 0.66);
    ctx.quadraticCurveTo(ax + aw * 0.35, ay + ah * 0.52, ax + aw * 0.68, ay + ah * 0.66);
    ctx.lineTo(ax, ay + ah * 0.72);
    ctx.fill();

    ctx.fillStyle = '#fbf4e6';
    ctx.beginPath();
    ctx.arc(ax + aw * 0.72, ay + ah * 0.32, 24, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 1) {
    // Botanical fern / olive herbarium plate
    ctx.fillStyle = '#e7dfd0';
    ctx.fillRect(ax, ay, aw, ah);
    ctx.strokeStyle = '#3a5d48';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ax + aw * 0.48, ay + ah * 0.88);
    ctx.quadraticCurveTo(ax + aw * 0.44, ay + ah * 0.45, ax + aw * 0.55, ay + ah * 0.14);
    ctx.stroke();

    ctx.fillStyle = '#4e7758';
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const sy = ay + ah * (0.78 - t * 0.55);
      const sx = ax + aw * (0.48 + Math.sin(t * 1.4) * 0.04);
      const side = i % 2 === 0 ? 1 : -1;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(side * 0.55);
      ctx.beginPath();
      ctx.ellipse(side * 28, 0, 30, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // Classical library arch & warm sun study
    const bg = ctx.createLinearGradient(0, ay, 0, ay + ah);
    bg.addColorStop(0, '#c89b6e');
    bg.addColorStop(1, '#5d473a');
    ctx.fillStyle = bg;
    ctx.fillRect(ax, ay, aw, ah);

    ctx.fillStyle = '#efe2c8';
    ctx.beginPath();
    ctx.arc(ax + aw * 0.5, ay + ah * 0.44, aw * 0.28, Math.PI, 0);
    ctx.lineTo(ax + aw * 0.78, ay + ah * 0.86);
    ctx.lineTo(ax + aw * 0.22, ay + ah * 0.86);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#314f45';
    ctx.fillRect(ax + aw * 0.34, ay + ah * 0.62, aw * 0.32, ah * 0.24);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createWallClockTexture(): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f6efe0';
  ctx.fillRect(0, 0, S, S);

  const cx = S / 2;
  const cy = S / 2;
  const r = S * 0.45;

  // Inner chapter ring
  ctx.strokeStyle = '#9a7a44';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(42, 34, 24, 0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.stroke();

  // 60 minute ticks + 12 bold hour markers
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = i % 5 === 0;
    const r0 = isHour ? r * 0.78 : r * 0.88;
    const r1 = r * 0.94;
    ctx.strokeStyle = isHour ? '#231c15' : 'rgba(42, 34, 24, 0.45)';
    ctx.lineWidth = isHour ? 7 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  ctx.fillStyle = '#4a3d2f';
  ctx.font = 'bold 26px "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('静阅 · LIBRARY', cx, cy + 78);

  // Classic 10:10 hour & minute hands
  const drawHand = (angle: number, len: number, width: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(angle) * 22, cy - Math.sin(angle) * 22);
    ctx.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
    ctx.stroke();
  };
  drawHand((-145 * Math.PI) / 180, r * 0.52, 12, '#1f1a15');
  drawHand((-32 * Math.PI) / 180, r * 0.74, 8, '#1f1a15');
  drawHand((115 * Math.PI) / 180, r * 0.78, 3, '#b07b32');

  ctx.fillStyle = '#b07b32';
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface SpineTitleAtlasInput {
  titlePrimary: string;
  callNumber: string;
  author: string;
}

export function createBookSpineTitleAtlas(
  entries: readonly SpineTitleAtlasInput[],
  maxAnisotropy = 4
): { texture: THREE.CanvasTexture; cols: number; rows: number } {
  const cols = 12;
  const rows = Math.max(6, Math.ceil(Math.max(1, entries.length) / cols));
  const W = 2048;
  const H = 2048;
  const cellW = W / cols;
  const cellH = H / rows;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#21362c';
  ctx.fillRect(0, 0, W, H);

  const bgTones = ['#f6eedb', '#efe3ca', '#f2ebdc', '#eae2cf'];
  const cjkRe = /[\u4e00-\u9fff\u3040-\u30ff]/;

  for (let i = 0; i < entries.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellW;
    const y = row * cellH;
    const pad = 4;
    const cw = cellW - pad * 2;
    const ch = cellH - pad * 2;

    // Archival vellum spine label card with double gilt border
    ctx.fillStyle = bgTones[i % bgTones.length];
    ctx.fillRect(x + pad, y + pad, cw, ch);

    ctx.strokeStyle = '#b48c46';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + pad + 4, y + pad + 4, cw - 8, ch - 8);
    ctx.strokeStyle = 'rgba(180, 140, 70, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + pad + 9, y + pad + 9, cw - 18, ch - 18);

    const item = entries[i];
    // Top call-number header
    ctx.fillStyle = '#1d3a2d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 18px ui-monospace, Consolas, "Microsoft YaHei", sans-serif';
    ctx.fillText(item.callNumber.slice(0, 8), x + cellW * 0.5, y + pad + 26);

    ctx.fillStyle = 'rgba(155, 114, 48, 0.65)';
    ctx.fillRect(x + pad + 20, y + pad + 41, cw - 40, 2);

    const cleanTitle = (item.titlePrimary || '馆藏典籍').trim();
    if (cjkRe.test(cleanTitle)) {
      const compact = cleanTitle.replace(/（.*?）|\(.*?\)/g, '').trim() || cleanTitle;
      const chars = Array.from(compact).slice(0, 7);
      const stepY = Math.min(34, (ch - 96) / Math.max(1, chars.length));
      const fontSize = chars.length > 5 ? 24 : chars.length > 4 ? 27 : 31;
      ctx.fillStyle = '#1b1814';
      ctx.font = `700 ${fontSize}px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif`;
      const startY = y + pad + 56 + (ch - 102 - (chars.length - 1) * stepY) * 0.5;
      for (let ci = 0; ci < chars.length; ci++) {
        ctx.fillText(chars[ci], x + cellW * 0.5, startY + ci * stepY);
      }
    } else {
      ctx.save();
      ctx.translate(x + cellW * 0.5, y + cellH * 0.54);
      ctx.rotate(Math.PI / 2);
      const maxLenPx = ch - 96;
      let fontSize = 26;
      ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
      while (fontSize > 16 && ctx.measureText(cleanTitle).width > maxLenPx) {
        fontSize -= 2;
        ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
      }
      const displayTitle =
        ctx.measureText(cleanTitle).width > maxLenPx ? cleanTitle.slice(0, 22) + '…' : cleanTitle;
      ctx.fillStyle = '#1b1814';
      ctx.fillText(displayTitle, 0, 0);
      ctx.restore();
    }

    // Bottom author footer
    ctx.fillStyle = 'rgba(155, 114, 48, 0.5)';
    ctx.fillRect(x + pad + 26, y + ch - 26, cw - 52, 1.5);
    ctx.fillStyle = '#4e4234';
    ctx.font = '600 14px system-ui, "Microsoft YaHei", sans-serif';
    const shortAuthor = (item.author || '').slice(0, 10);
    ctx.fillText(shortAuthor, x + cellW * 0.5, y + ch - 11);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return { texture: tex, cols, rows };
}

export function createBorrowedBadgeTexture(): THREE.CanvasTexture {
  const S = 192;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  const cx = S / 2;
  const cy = S / 2;
  const r = S * 0.44;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#c92a2a';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#f8e6ba';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px "Noto Serif SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('已借出', cx, cy + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createDriftingCloudsTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  let seed = 88421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Seamless horizontal anime cloud wisps & soft cumulus puffs
  const drawWrappedPuff = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
    for (const offsetX of [-W, 0, W]) {
      const x = cx + offsetX;
      if (x + rx < 0 || x - rx > W) continue;
      ctx.save();
      ctx.translate(x, cy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      grad.addColorStop(0, `rgba(255, 253, 246, ${alpha})`);
      grad.addColorStop(0.55, `rgba(248, 252, 255, ${alpha * 0.55})`);
      grad.addColorStop(1, 'rgba(248, 252, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  // High-altitude soft cloud clusters
  for (let c = 0; c < 9; c++) {
    const baseX = (c / 9) * W + (rand() - 0.5) * 70;
    const baseY = 58 + rand() * 105;
    const puffCount = 4 + Math.floor(rand() * 4);
    for (let p = 0; p < puffCount; p++) {
      const dx = (p - puffCount * 0.5) * (24 + rand() * 18);
      const dy = (rand() - 0.5) * 20 - Math.sin((p / puffCount) * Math.PI) * 14;
      const rx = 38 + rand() * 44;
      const ry = 16 + rand() * 18;
      drawWrappedPuff(baseX + dx, baseY + dy, rx, ry, 0.24 + rand() * 0.16);
    }
  }

  // Soft bottom fade so drifting clouds never clip abruptly near horizon/islands
  ctx.globalCompositeOperation = 'destination-in';
  const maskGrad = ctx.createLinearGradient(0, 0, 0, H);
  maskGrad.addColorStop(0.0, 'rgba(255,255,255,0.65)');
  maskGrad.addColorStop(0.25, 'rgba(255,255,255,1)');
  maskGrad.addColorStop(0.72, 'rgba(255,255,255,0.85)');
  maskGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = maskGrad;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
