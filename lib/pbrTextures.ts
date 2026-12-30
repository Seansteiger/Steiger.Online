import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export type PBRMaterialKey =
  | 'brickRed'
  | 'brickDark'
  | 'stuccoWarm'
  | 'stuccoWhite'
  | 'limestoneAshlar'
  | 'woodCedar'
  | 'roofShingles'
  | 'roofTerracotta'
  | 'roofThatch'
  | 'roofMetal'
  | 'concreteSidewalk'
  | 'asphaltRoad'
  | 'plazaCobble'
  | 'grassLawn'
  | 'treeBark'
  | 'leafFoliage';

interface BaseCanvasSet {
  colorCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
  roughnessCanvas: HTMLCanvasElement;
}

const TEX_SIZE = 256;
const TEX_SCALE = TEX_SIZE / 512;
const TEX_SQRT_SCALE = Math.sqrt(TEX_SCALE);

const baseCanvasCache = new Map<PBRMaterialKey, BaseCanvasSet>();
const textureSetCache = new Map<string, PBRTextureSet>();
const ssrFallbackCache = new Map<string, PBRTextureSet>();

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG & Seamless Periodic Noise
// ---------------------------------------------------------------------------

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function modInt(n: number, m: number): number {
  const r = n % m;
  return r < 0 ? r + m : r;
}

function modFloat(n: number, m: number): number {
  const r = n % m;
  return r < 0 ? r + m : r;
}

function periodicNoise2D(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smoothstep(x - x0);
  const fy = smoothstep(y - y0);

  const px0 = modInt(x0, periodX);
  const px1 = modInt(x0 + 1, periodX);
  const py0 = modInt(y0, periodY);
  const py1 = modInt(y0 + 1, periodY);

  const n00 = hash2D(px0, py0, seed);
  const n10 = hash2D(px1, py0, seed);
  const n01 = hash2D(px0, py1, seed);
  const n11 = hash2D(px1, py1, seed);

  return lerp(lerp(n00, n10, fx), lerp(n01, n11, fx), fy);
}

function periodicFbm2D(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number,
  persistence = 0.5
): number {
  let sum = 0;
  let amp = 1;
  let maxAmp = 0;
  let px = basePeriodX;
  let py = basePeriodY;

  for (let i = 0; i < octaves; i++) {
    sum += periodicNoise2D(u, v, px, py, seed + i * 1013) * amp;
    maxAmp += amp;
    amp *= persistence;
    px *= 2;
    py *= 2;
  }
  return sum / maxAmp;
}

function periodicRidgeFbm2D(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number,
  persistence = 0.5
): number {
  let sum = 0;
  let amp = 1;
  let maxAmp = 0;
  let px = basePeriodX;
  let py = basePeriodY;

  for (let i = 0; i < octaves; i++) {
    const n = periodicNoise2D(u, v, px, py, seed + i * 1973);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += r * r * amp;
    maxAmp += amp;
    amp *= persistence;
    px *= 2;
    py *= 2;
  }
  return sum / maxAmp;
}

// ---------------------------------------------------------------------------
// Canvas Helpers
// ---------------------------------------------------------------------------

function makeCanvas(size = TEX_SIZE): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function createBuffers(size = TEX_SIZE) {
  const colorCanvas = makeCanvas(size);
  const bumpCanvas = makeCanvas(size);
  const roughnessCanvas = makeCanvas(size);

  const colorCtx = colorCanvas.getContext('2d')!;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const roughCtx = roughnessCanvas.getContext('2d')!;

  const colorImg = colorCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  return {
    colorCanvas,
    bumpCanvas,
    roughnessCanvas,
    colorCtx,
    bumpCtx,
    roughCtx,
    colorImg,
    bumpImg,
    roughImg,
  };
}

function commitBuffers(b: ReturnType<typeof createBuffers>): BaseCanvasSet {
  b.colorCtx.putImageData(b.colorImg, 0, 0);
  b.bumpCtx.putImageData(b.bumpImg, 0, 0);
  b.roughCtx.putImageData(b.roughImg, 0, 0);
  return {
    colorCanvas: b.colorCanvas,
    bumpCanvas: b.bumpCanvas,
    roughnessCanvas: b.roughnessCanvas,
  };
}

function setGray(data: Uint8ClampedArray, idx: number, value: number) {
  const c = clampByte(value);
  data[idx] = c;
  data[idx + 1] = c;
  data[idx + 2] = c;
  data[idx + 3] = 255;
}

function setRgb(data: Uint8ClampedArray, idx: number, r: number, g: number, b: number) {
  data[idx] = clampByte(r);
  data[idx + 1] = clampByte(g);
  data[idx + 2] = clampByte(b);
  data[idx + 3] = 255;
}

function drawWrapped(
  ctx: CanvasRenderingContext2D,
  drawFn: (ox: number, oy: number) => void,
  margin = 0,
  x = 0,
  y = 0
) {
  const oxList = [0];
  const oyList = [0];
  if (x < margin) oxList.push(TEX_SIZE);
  if (x > TEX_SIZE - margin) oxList.push(-TEX_SIZE);
  if (y < margin) oyList.push(TEX_SIZE);
  if (y > TEX_SIZE - margin) oyList.push(-TEX_SIZE);

  for (let i = 0; i < oxList.length; i++) {
    for (let j = 0; j < oyList.length; j++) {
      drawFn(oxList[i], oyList[j]);
    }
  }
}

// ---------------------------------------------------------------------------
// 1. BRICK (Red Clay & Dark Charcoal-Umber)
// ---------------------------------------------------------------------------

interface BrickStyle {
  cols: number;
  rows: number;
  mortarX: number; // fraction of brick width
  mortarY: number; // fraction of brick height
  mortarColor: [number, number, number];
  palette: [number, number, number][];
  pitting: number;
  efflorescence: number;
  roughBrick: number;
  roughMortar: number;
}

function buildBrick(seed: number, style: BrickStyle): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const { cols, rows, mortarX, mortarY, mortarColor, palette, pitting, efflorescence } = style;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const localY = rowF - row;
    const rowOffset = (row & 1) ? 0.5 : 0.0;

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const colF = modFloat(u * cols + rowOffset, cols);
      const col = Math.floor(colF);
      const localX = colF - col;

      // Subtle organic mortar edge wobble
      const edgeNoise = (periodicFbm2D(u, v, 32, 32, 2, seed + 17) - 0.5) * 0.022;
      const dx = Math.min(localX, 1 - localX) - edgeNoise * 0.6;
      const dy = Math.min(localY, 1 - localY) - edgeNoise;

      const halfMX = mortarX * 0.5;
      const halfMY = mortarY * 0.5;

      const brickHash = hash2D(col, row, seed + 301);
      const brickHash2 = hash2D(col, row, seed + 709);
      const brickHash3 = hash2D(col, row, seed + 997);

      const grain = periodicFbm2D(u, v, 64, 64, 3, seed + 41);
      const fineSpeck = hash2D(x, y, seed + 53);
      const broadPatina = periodicFbm2D(u, v, 4, 4, 3, seed + 83);

      // Compute brick face mask with slight chamfered bevel
      const maskX = clamp((dx - halfMX) / 0.018, 0, 1);
      const maskY = clamp((dy - halfMY) / 0.045, 0, 1);
      const faceMask = smoothstep(Math.min(maskX, maskY));

      // Mortar base
      const mortarGrain = (fineSpeck - 0.5) * 24 + (grain - 0.5) * 18;
      const mr = mortarColor[0] + mortarGrain + (broadPatina - 0.5) * 10;
      const mg = mortarColor[1] + mortarGrain + (broadPatina - 0.5) * 9;
      const mb = mortarColor[2] + mortarGrain + (broadPatina - 0.5) * 8;
      const mHeight = 46 + (grain - 0.5) * 24 + (fineSpeck - 0.5) * 18;

      if (faceMask <= 0.001) {
        setRgb(cData, idx, mr, mg, mb);
        setGray(hData, idx, mHeight);
        setGray(rData, idx, style.roughMortar + (fineSpeck - 0.5) * 14);
        continue;
      }

      // Brick face color from deterministic palette
      const pIdx = Math.floor(brickHash * palette.length) % palette.length;
      const base = palette[pIdx];
      const nextBase = palette[(pIdx + 1) % palette.length];
      const blend = (brickHash2 - 0.5) * 0.55;
      const tMix = clamp(0.25 + blend, 0, 1);

      let br = lerp(base[0], nextBase[0], tMix);
      let bg = lerp(base[1], nextBase[1], tMix);
      let bb = lerp(base[2], nextBase[2], tMix);

      // Per-brick kiln value shift & subtle vertical flash gradient
      const valueShift = (brickHash3 - 0.5) * 26;
      const flash = (localY - 0.5) * (brickHash2 - 0.5) * 16;
      const faceNoise = (grain - 0.5) * 28 + (fineSpeck - 0.5) * 16 + (broadPatina - 0.5) * 14;

      br += valueShift + flash + faceNoise;
      bg += valueShift * 0.85 + flash * 0.8 + faceNoise * 0.85;
      bb += valueShift * 0.7 + flash * 0.65 + faceNoise * 0.72;

      // Subtle mineral efflorescence dust patches
      if (efflorescence > 0) {
        const eff = periodicFbm2D(u, v, 8, 8, 3, seed + 223);
        const effMask = clamp((eff - 0.68) * 3.8, 0, 1) * efflorescence;
        br = lerp(br, 214, effMask * 0.25);
        bg = lerp(bg, 206, effMask * 0.24);
        bb = lerp(bb, 194, effMask * 0.22);
      }

      // Realistic brick surface pitting
      const pitField = periodicNoise2D(u, v, 96, 96, seed + 449);
      let pitDrop = 0;
      if (pitField < pitting) {
        const pStrength = 1 - pitField / pitting;
        pitDrop = pStrength * 52;
        br -= pStrength * 26;
        bg -= pStrength * 24;
        bb -= pStrength * 22;
      }

      // Slight recessed edge shading along mortar joint
      const edgeAO = lerp(0.84, 1.0, smoothstep(clamp((Math.min(maskX, maskY)) * 1.15, 0, 1)));
      br *= edgeAO;
      bg *= edgeAO;
      bb *= edgeAO;

      // Slightly uneven brick protrusion
      const brickHeightBias = (brickHash2 - 0.5) * 28;
      const bHeight =
        178 + brickHeightBias + (grain - 0.5) * 26 + (fineSpeck - 0.5) * 16 - pitDrop;

      const rr = lerp(mr, br, faceMask);
      const gg = lerp(mg, bg, faceMask);
      const bbOut = lerp(mb, bb, faceMask);
      const hh = lerp(mHeight, bHeight, faceMask);
      const rough = lerp(
        style.roughMortar,
        style.roughBrick + (grain - 0.5) * 20 + pitDrop * 0.45,
        faceMask
      );

      setRgb(cData, idx, rr, gg, bbOut);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 2. STUCCO (Warm Sand Plaster & Crisp Alabaster)
// ---------------------------------------------------------------------------

function buildStucco(
  seed: number,
  baseRgb: [number, number, number],
  tintRange: number,
  swirlCount: number,
  swirlStrength: number,
  sandStrength: number,
  roughBase: number
): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const macro = periodicFbm2D(u, v, 3, 3, 3, seed + 11) - 0.5;
      const mid = periodicFbm2D(u, v, 10, 10, 3, seed + 37) - 0.5;
      const warpX = periodicFbm2D(u, v, 6, 6, 2, seed + 71) * 0.08;
      const warpY = periodicFbm2D(u, v, 6, 6, 2, seed + 97) * 0.08;
      const trowel = periodicFbm2D(u + warpX, v + warpY, 16, 16, 3, seed + 131) - 0.5;
      const sand = periodicNoise2D(u, v, 128, 128, seed + 163) - 0.5;
      const speck = hash2D(x, y, seed + 211) - 0.5;

      const tone = macro * tintRange + mid * tintRange * 0.55 + trowel * swirlStrength;
      const grain = sand * sandStrength + speck * (sandStrength * 0.55);

      const r = baseRgb[0] + tone + grain;
      const g = baseRgb[1] + tone * 0.96 + grain * 0.96;
      const bl = baseRgb[2] + tone * 0.88 + grain * 0.92;

      const h = 132 + trowel * 72 + mid * 28 + sand * 46 + speck * 22;
      const rough = roughBase + mid * 18 - trowel * 14 + sand * 20;

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, h);
      setGray(rData, idx, rough);
    }
  }

  const set = commitBuffers(b);

  // Layer delicate seamless troweled plaster swirl arcs
  const rng = createRng(seed + 555);
  const cCtx = set.colorCanvas.getContext('2d')!;
  const hCtx = set.bumpCanvas.getContext('2d')!;

  for (let i = 0; i < swirlCount; i++) {
    const cx = rng() * TEX_SIZE;
    const cy = rng() * TEX_SIZE;
    const radius = (28 + rng() * 68) * TEX_SCALE;
    const startA = rng() * Math.PI * 2;
    const sweep = 0.8 + rng() * 1.4;
    const lw = Math.max(1.2, (3 + rng() * 8) * TEX_SCALE);
    const light = rng() > 0.45;

    const cCol = light ? 'rgba(255,250,242,0.055)' : 'rgba(92,76,58,0.045)';
    const hCol = light ? 'rgba(220,220,220,0.12)' : 'rgba(70,70,70,0.10)';

    drawWrapped(
      cCtx,
      (ox, oy) => {
        cCtx.beginPath();
        cCtx.arc(cx + ox, cy + oy, radius, startA, startA + sweep);
        cCtx.strokeStyle = cCol;
        cCtx.lineWidth = lw;
        cCtx.lineCap = 'round';
        cCtx.stroke();
      },
      radius + lw,
      cx,
      cy
    );

    drawWrapped(
      hCtx,
      (ox, oy) => {
        hCtx.beginPath();
        hCtx.arc(cx + ox, cy + oy, radius, startA, startA + sweep);
        hCtx.strokeStyle = hCol;
        hCtx.lineWidth = lw;
        hCtx.lineCap = 'round';
        hCtx.stroke();
      },
      radius + lw,
      cx,
      cy
    );
  }

  return set;
}

// ---------------------------------------------------------------------------
// 3. LIMESTONE ASHLAR (Dressed Cut Stone Blocks with Chamfered Joints)
// ---------------------------------------------------------------------------

function buildLimestoneAshlar(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const cols = 4;
  const rows = 8;
  const palette: [number, number, number][] = [
    [216, 206, 188],
    [206, 195, 174],
    [224, 215, 198],
    [198, 189, 171],
    [212, 203, 186],
    [192, 184, 169],
  ];

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const localY = rowF - row;
    const rowOffset = (row & 1) ? 0.5 : 0.0;

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const colF = modFloat(u * cols + rowOffset, cols);
      const col = Math.floor(colF);
      const localX = colF - col;

      const h1 = hash2D(col, row, seed + 13);
      const h2 = hash2D(col, row, seed + 47);

      const chipNoise = (periodicFbm2D(u, v, 32, 32, 2, seed + 89) - 0.5) * 0.012;
      const distX = Math.min(localX, 1 - localX) - chipNoise * 0.5;
      const distY = Math.min(localY, 1 - localY) - chipNoise;

      // Crisp chamfered joint profile
      const bevelX = clamp((distX - 0.012) / 0.026, 0, 1);
      const bevelY = clamp((distY - 0.024) / 0.052, 0, 1);
      const bevel = Math.min(bevelX, bevelY);
      const jointMask = clamp((Math.min(distX - 0.011, (distY - 0.022) * 0.5)) * 120, 0, 1);

      // Sedimentary / fossil mineral marbling
      const warp = periodicFbm2D(u, v, 6, 6, 3, seed + 127) * 0.14;
      const strata = periodicFbm2D(u + h1 * 0.37, v + warp + h2 * 0.21, 6, 20, 4, seed + 193);
      const fine = periodicNoise2D(u, v, 128, 128, seed + 251) - 0.5;
      const fossil = periodicRidgeFbm2D(u + warp * 0.6, v + h1 * 0.5, 10, 12, 3, seed + 307);

      const pIdx = Math.floor(h1 * palette.length) % palette.length;
      const base = palette[pIdx];
      const shift = (h2 - 0.5) * 18;
      const veinDelta = (strata - 0.5) * 24 + (fossil > 0.86 ? (fossil - 0.86) * -75 : 0);

      let sr = base[0] + shift + veinDelta + fine * 10;
      let sg = base[1] + shift * 0.96 + veinDelta * 0.95 + fine * 10;
      let sb = base[2] + shift * 0.9 + veinDelta * 0.88 + fine * 9;

      // Tiny limestone pores
      const pore = periodicNoise2D(u, v, 128, 128, seed + 401);
      let poreDrop = 0;
      if (pore < 0.09) {
        poreDrop = (1 - pore / 0.09) * 34;
        sr -= poreDrop * 0.7;
        sg -= poreDrop * 0.68;
        sb -= poreDrop * 0.65;
      }

      // Chamfer shading
      const chamferLight =
        bevel < 1
          ? lerp(0.82, 1.0, bevel) + (localY < 0.5 ? 0.06 * (1 - bevel) : -0.05 * (1 - bevel))
          : 1.0;

      sr *= chamferLight;
      sg *= chamferLight;
      sb *= chamferLight;

      // Mortar color
      const mortarNoise = fine * 20 + (strata - 0.5) * 14;
      const mr = 148 + mortarNoise;
      const mg = 142 + mortarNoise;
      const mb = 131 + mortarNoise;

      const rr = lerp(mr, sr, jointMask);
      const gg = lerp(mg, sg, jointMask);
      const bb = lerp(mb, sb, jointMask);

      const stoneHeight = 148 + bevel * 68 + (strata - 0.5) * 16 + fine * 10 - poreDrop + (h2 - 0.5) * 12;
      const hh = lerp(38 + fine * 16, stoneHeight, jointMask);
      const rough = lerp(228, 168 + (strata - 0.5) * 24 + poreDrop * 0.8, jointMask);

      setRgb(cData, idx, rr, gg, bb);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 4. WOOD CEDAR (Horizontal Siding Planks with Organic Grain & Knots)
// ---------------------------------------------------------------------------

function buildWoodCedar(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const planks = 8;
  const palette: [number, number, number][] = [
    [164, 108, 66],
    [148, 92, 54],
    [176, 120, 74],
    [136, 84, 49],
    [158, 102, 61],
    [144, 96, 59],
  ];

  // Deterministic knot per plank
  const knots: { u: number; vLocal: number; rx: number; ry: number; strength: number }[] = [];
  for (let p = 0; p < planks; p++) {
    const rng = createRng(seed + p * 977 + 19);
    if (rng() > 0.25) {
      knots.push({
        u: 0.1 + rng() * 0.8,
        vLocal: 0.22 + rng() * 0.56,
        rx: 0.04 + rng() * 0.05,
        ry: 0.12 + rng() * 0.14,
        strength: 0.7 + rng() * 0.6,
      });
    } else {
      knots.push({ u: -10, vLocal: -10, rx: 0.05, ry: 0.15, strength: 0 });
    }
  }

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const plankF = v * planks;
    const plank = Math.floor(plankF);
    const lv = plankF - plank;
    const pHash = hash2D(plank, 11, seed + 23);
    const pHash2 = hash2D(plank, 37, seed + 59);
    const base = palette[Math.floor(pHash * palette.length) % palette.length];
    const knot = knots[plank];

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      // Knot displacement (periodic along u)
      let du = u - knot.u;
      if (du > 0.5) du -= 1;
      if (du < -0.5) du += 1;
      const dv = lv - knot.vLocal;
      const kDist = Math.sqrt((du / knot.rx) ** 2 + (dv / knot.ry) ** 2);

      let knotDark = 0;
      let grainDeflect = 0;
      if (knot.strength > 0 && kDist < 2.2) {
        const push = Math.exp(-kDist * 1.45);
        grainDeflect = Math.sign(dv || 1) * push * 0.35 * knot.strength;
        if (kDist < 1.0) {
          const core = smoothstep(1 - kDist);
          knotDark = core * 0.62;
        }
      }

      // Organic flowing wood grain rings + fine fibers
      const uShift = u + pHash * 0.73;
      const warp = periodicFbm2D(uShift, v + pHash2 * 0.4, 3, 12, 3, seed + 109 + plank * 17);
      const ringCoord = (lv + grainDeflect + warp * 0.55) * (9 + pHash2 * 7);
      const ring = Math.sin(ringCoord * Math.PI * 2) * 0.5 + 0.5;
      const ringSharp = Math.pow(ring, 1.5);

      const fineFiber = periodicFbm2D(uShift, v, 8, 96, 2, seed + 233 + plank * 31) - 0.5;
      const checkNoise = periodicNoise2D(uShift, v, 16, 128, seed + 409) - 0.5;

      // Horizontal bevel / lap seam shadow
      const seamTop = clamp(lv / 0.055, 0, 1);
      const seamBot = clamp((1 - lv) / 0.045, 0, 1);
      const groove = Math.min(seamTop, seamBot);
      const isSeamGap = lv < 0.025 || lv > 0.985;
      const lapHighlight = lv >= 0.025 && lv < 0.07 ? lerp(0.14, 0, (lv - 0.025) / 0.045) : 0;

      const valueShift = (pHash2 - 0.5) * 18;
      let r = base[0] + valueShift + (ringSharp - 0.5) * -30 + fineFiber * 24;
      let g = base[1] + valueShift * 0.8 + (ringSharp - 0.5) * -24 + fineFiber * 18;
      let bl = base[2] + valueShift * 0.6 + (ringSharp - 0.5) * -17 + fineFiber * 14;

      // Darken knot center
      r = lerp(r, 56, knotDark);
      g = lerp(g, 33, knotDark);
      bl = lerp(bl, 20, knotDark);

      // Apply lap bevel shadow & top edge catchlight
      const bevelShade = isSeamGap ? 0.28 : lerp(0.55, 1.0, smoothstep(groove)) + lapHighlight;
      r *= bevelShade;
      g *= bevelShade;
      bl *= bevelShade;

      // Bump height follows plank bevel + grain ridges
      const plankSlope = lerp(196, 152, lv); // subtle clapboard tilt
      const grainBump = (ringSharp - 0.5) * -22 + fineFiber * 28 + checkNoise * 12;
      const h = isSeamGap ? 26 : plankSlope * lerp(0.65, 1.0, smoothstep(groove)) + grainBump - knotDark * 28;
      const rough = isSeamGap ? 235 : 158 + ringSharp * 26 + fineFiber * 18 - lapHighlight * 40;

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, h);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 5. ROOF SHINGLES (Architectural Laminated Slate-Charcoal Shingles)
// ---------------------------------------------------------------------------

function buildRoofShingles(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const courses = 8;
  const tabs = 6;
  const palette: [number, number, number][] = [
    [62, 67, 74],
    [74, 78, 84],
    [54, 58, 66],
    [82, 84, 88],
    [66, 68, 72],
    [58, 63, 71],
  ];

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const courseF = v * courses;
    const course = Math.floor(courseF);
    const lv = courseF - course;
    const rowShift = ((course * 0.37) % 1);

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const tabF = modFloat(u * tabs + rowShift * tabs, tabs);
      const tab = Math.floor(tabF);
      const lu = tabF - tab;

      const h1 = hash2D(tab, course, seed + 19);
      const h2 = hash2D(tab, course, seed + 83);
      const pIdx = Math.floor(h1 * palette.length) % palette.length;
      const base = palette[pIdx];

      // Laminated double-layer raised tab strip
      const isDoubleLayer = h2 > 0.42;
      const tabGap = Math.min(lu, 1 - lu) < 0.022;

      // Asphalt mineral granule texture
      const granule = (hash2D(x, y, seed + 311) - 0.5) * 26;
      const speckle = periodicNoise2D(u, v, 128, 128, seed + 199) - 0.5;
      const weather = periodicFbm2D(u, v, 4, 8, 3, seed + 149) - 0.5;

      // Shadow underlap beneath each course edge
      const shadowBand = smoothstep(clamp(lv / 0.22, 0, 1));
      const courseAO = lerp(0.38, 1.0, shadowBand);
      const valueShift = (h2 - 0.5) * 18;
      const lamBoost = isDoubleLayer && lv > 0.26 ? 9 : 0;

      let r = (base[0] + valueShift + lamBoost + weather * 14 + speckle * 18 + granule) * courseAO;
      let g = (base[1] + valueShift + lamBoost + weather * 13 + speckle * 17 + granule) * courseAO;
      let bl = (base[2] + valueShift + lamBoost + weather * 14 + speckle * 18 + granule) * courseAO;

      if (tabGap) {
        r *= 0.45;
        g *= 0.45;
        bl *= 0.45;
      }

      // Sawtooth overlapping bump profile
      const saw = lerp(98, 224, lv);
      let hh = saw + (isDoubleLayer && lv > 0.24 ? 22 : 0) + granule * 0.85 + speckle * 16;
      if (lv < 0.06) hh = 28 + granule * 0.3;
      if (tabGap) hh *= 0.4;

      const rough = 186 + speckle * 26 + granule * 0.65 - (isDoubleLayer ? 8 : 0);

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 6. ROOF TERRACOTTA (Curved Mediterranean Clay Barrel Tiles)
// ---------------------------------------------------------------------------

function buildRoofTerracotta(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const barrels = 10;
  const courses = 6;
  const palette: [number, number, number][] = [
    [186, 94, 58],
    [172, 82, 48],
    [198, 108, 66],
    [164, 78, 46],
    [191, 98, 62],
    [154, 72, 44],
  ];

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const courseF = v * courses;
    const course = Math.floor(courseF);
    const lv = courseF - course;

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const barrelF = u * barrels;
      const barrel = Math.floor(barrelF);
      const lu = barrelF - barrel;

      const h1 = hash2D(barrel, course, seed + 29);
      const h2 = hash2D(barrel, course, seed + 71);
      const base = palette[Math.floor(h1 * palette.length) % palette.length];

      // Barrel cylindrical curve: 0 at edge trough, 1 at crest
      const arch = Math.sin(lu * Math.PI);
      const crestLit = lerp(0.56, 1.12, Math.pow(arch, 0.72));

      // Subtle directional sun offset across barrel for sculptural form
      const sideBias = (lu - 0.5) * -0.16;

      // Overlapping course lip shadow
      const lapShadow = smoothstep(clamp(lv / 0.14, 0, 1));
      const courseAO = lerp(0.35, 1.0, lapShadow);

      // Clay dust & subtle lichen aging near lower laps
      const clayGrain = (periodicFbm2D(u, v, 32, 32, 3, seed + 149) - 0.5) * 22;
      const fine = (hash2D(x, y, seed + 271) - 0.5) * 10;
      const patina = periodicFbm2D(u, v, 8, 8, 3, seed + 353);
      const ageDark = (lv < 0.25 ? (1 - lv / 0.25) : 0) * clamp((patina - 0.45) * 1.8, 0, 1) * 0.28;

      const valueShift = (h2 - 0.5) * 26;
      const shade = (crestLit + sideBias) * courseAO * (1 - ageDark);

      let r = (base[0] + valueShift + clayGrain + fine) * shade;
      let g = (base[1] + valueShift * 0.72 + clayGrain * 0.76 + fine * 0.8) * shade;
      let bl = (base[2] + valueShift * 0.55 + clayGrain * 0.65 + fine * 0.65) * shade;

      // Slight dusty warm highlight on barrel crests
      if (arch > 0.82 && lv > 0.14) {
        const dust = (arch - 0.82) * 35;
        r += dust * 0.9;
        g += dust * 0.7;
        bl += dust * 0.5;
      }

      // Sculpted vertical cylindrical bump + horizontal course step
      const slope = lerp(0.76, 1.0, lv);
      const hh = (26 + arch * 214) * slope * lerp(0.45, 1.0, lapShadow) + clayGrain * 0.45;
      const rough = 148 + (1 - arch) * 36 + ageDark * 75 + clayGrain * 0.8;

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 7. ROOF THATCH (South African Safari Lodge Golden-Brown Layered Reed)
// ---------------------------------------------------------------------------

function buildRoofThatch(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  // Base warm shadowed thatch bed with subtle bundle bands
  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const wave = periodicFbm2D(u, v, 8, 6, 3, seed + 17) * 0.08;
      const bundleV = modFloat((v + wave) * 6, 1);
      const bundleShade = lerp(0.62, 1.05, Math.pow(bundleV, 0.55));
      const fiber = periodicFbm2D(u, v, 64, 8, 3, seed + 97);
      const micro = hash2D(x, y, seed + 173) - 0.5;

      const r = (128 + fiber * 46 + micro * 16) * bundleShade;
      const g = (94 + fiber * 36 + micro * 13) * bundleShade;
      const bl = (50 + fiber * 20 + micro * 9) * bundleShade;
      const hh = (65 + fiber * 95) * bundleShade + micro * 18;
      const rough = 216 + (1 - fiber) * 28;

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  const set = commitBuffers(b);
  const cCtx = set.colorCanvas.getContext('2d')!;
  const hCtx = set.bumpCanvas.getContext('2d')!;
  const rCtx = set.roughnessCanvas.getContext('2d')!;
  const rng = createRng(seed + 421);

  const strandPalette = [
    [186, 142, 74],
    [164, 122, 62],
    [206, 166, 94],
    [138, 98, 48],
    [112, 78, 38],
    [194, 152, 82],
    [150, 110, 56],
  ];

  // Layered overlapping thatch grass strands (drawn seamlessly)
  const layers = 6;
  for (let layer = 0; layer < layers; layer++) {
    const bandY = (layer / layers) * TEX_SIZE;
    const strandCount = Math.round(620 * TEX_SCALE);

    for (let i = 0; i < strandCount; i++) {
      const sx = rng() * TEX_SIZE;
      const sy = modFloat(bandY + (rng() - 0.35) * (TEX_SIZE / layers) * 1.15, TEX_SIZE);
      const len = (54 + rng() * 68) * TEX_SCALE;
      const sway = (rng() - 0.5) * 16 * TEX_SCALE;
      const curve = (rng() - 0.5) * 9 * TEX_SCALE;
      const width = Math.max(0.85, (1.0 + rng() * 1.9) * TEX_SQRT_SCALE);

      const col = strandPalette[Math.floor(rng() * strandPalette.length)];
      const bright = 0.8 + rng() * 0.42;
      const cr = clampByte(col[0] * bright);
      const cg = clampByte(col[1] * bright);
      const cb = clampByte(col[2] * bright);
      const hVal = clampByte(95 + bright * 125);
      const rVal = clampByte(205 + rng() * 38);

      const ex = sx + sway;
      const ey = sy + len;
      const cxp = sx + sway * 0.5 + curve;
      const cyp = sy + len * 0.52;

      const margin = Math.max(len, 40 * TEX_SCALE);
      drawWrapped(
        cCtx,
        (ox, oy) => {
          cCtx.beginPath();
          cCtx.moveTo(sx + ox, sy + oy);
          cCtx.quadraticCurveTo(cxp + ox, cyp + oy, ex + ox, ey + oy);
          cCtx.strokeStyle = `rgba(${cr},${cg},${cb},0.88)`;
          cCtx.lineWidth = width;
          cCtx.lineCap = 'round';
          cCtx.stroke();
        },
        margin,
        sx,
        modFloat(sy, TEX_SIZE)
      );

      drawWrapped(
        hCtx,
        (ox, oy) => {
          hCtx.beginPath();
          hCtx.moveTo(sx + ox, sy + oy);
          hCtx.quadraticCurveTo(cxp + ox, cyp + oy, ex + ox, ey + oy);
          hCtx.strokeStyle = `rgba(${hVal},${hVal},${hVal},0.78)`;
          hCtx.lineWidth = width;
          hCtx.lineCap = 'round';
          hCtx.stroke();
        },
        margin,
        sx,
        modFloat(sy, TEX_SIZE)
      );

      if (i % 2 === 0) {
        drawWrapped(
          rCtx,
          (ox, oy) => {
            rCtx.beginPath();
            rCtx.moveTo(sx + ox, sy + oy);
            rCtx.quadraticCurveTo(cxp + ox, cyp + oy, ex + ox, ey + oy);
            rCtx.strokeStyle = `rgba(${rVal},${rVal},${rVal},0.55)`;
            rCtx.lineWidth = width;
            rCtx.stroke();
          },
          margin,
          sx,
          modFloat(sy, TEX_SIZE)
        );
      }
    }
  }

  return set;
}

// ---------------------------------------------------------------------------
// 8. ROOF METAL (Standing-Seam Architectural Metal Roofing Panels)
// ---------------------------------------------------------------------------

function buildRoofMetal(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const panels = 6;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const panelF = u * panels;
      const panel = Math.floor(panelF);
      const lu = panelF - panel;

      const pHash = hash2D(panel, 7, seed + 13);
      const panelTint = (pHash - 0.5) * 9;

      // Crisp fine vertical brushed metal grain
      const brushed = periodicFbm2D(u, v, 128, 8, 2, seed + 47) - 0.5;
      const microBrush = periodicNoise2D(u, v, 256, 16, seed + 79) - 0.5;
      // Subtle architectural oil-canning wave across each flat pan
      const oilCan = Math.sin(lu * Math.PI * 2) * (periodicFbm2D(u, v, 4, 4, 2, seed + 113) - 0.5) * 10;

      // Base slate-zinc architectural metal
      let r = 92 + panelTint + brushed * 12 + microBrush * 8 + oilCan;
      let g = 99 + panelTint + brushed * 12 + microBrush * 8 + oilCan;
      let bl = 108 + panelTint + brushed * 13 + microBrush * 8 + oilCan;

      let hh = 108 + oilCan * 1.4 + brushed * 10;
      let rough = 94 + brushed * 22 + microBrush * 14 + (pHash - 0.5) * 10;

      // Standing seam vertical rib profile around lu near 0 / 1
      const distEdge = Math.min(lu, 1 - lu);
      if (distEdge < 0.088) {
        if (distEdge < 0.022) {
          // Flat top cap of standing seam
          hh = 242 + brushed * 6;
          r += 24;
          g += 25;
          bl += 27;
          rough = 82 + brushed * 14;
        } else if (distEdge < 0.055) {
          // Steep angled rib flanks (light catch on left, shadow on right)
          const t = (distEdge - 0.022) / 0.033;
          hh = lerp(240, 108, smoothstep(t));
          const lit = lu < 0.5 ? 16 : -28;
          r += lit * (1 - t * 0.45);
          g += lit * (1 - t * 0.45);
          bl += lit * (1 - t * 0.42);
          rough = 106;
        } else {
          // Soft ambient occlusion crease right beside the rib base
          const t = (distEdge - 0.055) / 0.033;
          const ao = lerp(0.76, 1.0, smoothstep(t));
          r *= ao;
          g *= ao;
          bl *= ao;
          rough = lerp(128, rough, t);
        }
      }

      // Subtle stiffening rib lines in panel center (very delicate)
      const midDist = Math.abs(lu - 0.5);
      if (midDist < 0.015) {
        const st = 1 - midDist / 0.015;
        hh += st * 14;
        r += st * 5;
        g += st * 5;
        bl += st * 6;
      }

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 9. CONCRETE SIDEWALK (Jointed Poured Concrete Slabs + Broom Grain)
// ---------------------------------------------------------------------------

function buildConcreteSidewalk(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const slabs = 2;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const svF = v * slabs;
    const sv = Math.floor(svF);
    const lv = svF - sv;

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const suF = u * slabs;
      const su = Math.floor(suF);
      const lu = suF - su;

      const sHash = hash2D(su, sv, seed + 17);
      const slabTone = (sHash - 0.5) * 12;

      const clouds = (periodicFbm2D(u, v, 5, 5, 4, seed + 43) - 0.5) * 20;
      const broom = (periodicFbm2D(u, v, 16, 128, 2, seed + 89) - 0.5) * 9;
      const aggregate = (hash2D(x, y, seed + 137) - 0.5) * 18;
      const stoneSpeck = periodicNoise2D(u, v, 128, 128, seed + 227);
      const speckShade = stoneSpeck > 0.88 ? 16 : stoneSpeck < 0.1 ? -18 : 0;

      // Expansion joint distance
      const edgeNoise = (periodicNoise2D(u, v, 64, 64, seed + 307) - 0.5) * 0.004;
      const dEdge = Math.min(lu, 1 - lu, lv, 1 - lv) + edgeNoise;

      let r = 186 + slabTone + clouds + broom + aggregate + speckShade;
      let g = 184 + slabTone + clouds + broom + aggregate + speckShade;
      let bl = 178 + slabTone + clouds * 0.94 + broom + aggregate + speckShade;

      let hh = 182 + broom * 1.4 + aggregate * 0.9 + (clouds * 0.4);
      let rough = 198 + clouds * 0.7 + aggregate * 0.8;

      if (dEdge < 0.022) {
        const jT = clamp(dEdge / 0.022, 0, 1);
        const darkAO = dEdge < 0.008 ? 0.56 : lerp(0.68, 1.0, smoothstep(jT));
        // Slight dusty grit inside expansion joint
        r = r * darkAO - (1 - jT) * 12;
        g = g * darkAO - (1 - jT) * 11;
        bl = bl * darkAO - (1 - jT) * 14;
        hh = dEdge < 0.008 ? 32 : lerp(58, hh, smoothstep(jT));
        rough = lerp(236, rough, jT);
      } else if (dEdge < 0.05) {
        // Slightly lighter troweled border frame on each poured slab
        const frame = 1 - (dEdge - 0.022) / 0.028;
        r += frame * 7;
        g += frame * 7;
        bl += frame * 6;
        rough -= frame * 12;
      }

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 10. ASPHALT ROAD (Weathered Charcoal Tarmac + Dense Aggregate + Patina)
// ---------------------------------------------------------------------------

function buildAsphaltRoad(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const patina = (periodicFbm2D(u, v, 4, 4, 4, seed + 17) - 0.5) * 16;
      const wearBand = Math.sin(u * Math.PI * 4) * 0.5 + 0.5;
      const trackDark = wearBand * 6;

      // Dense mineral aggregate speckles (basalt, grey granite, quartz flecks)
      const agg1 = hash2D(x, y, seed + 41);
      const agg2 = periodicNoise2D(u, v, 128, 128, seed + 73);
      let aggColor = (agg1 - 0.5) * 26 + (agg2 - 0.5) * 18;
      if (agg1 > 0.94) aggColor += 34; // tiny bright quartz fleck
      if (agg1 < 0.08) aggColor -= 16; // dark bitumen pocket

      const r = 54 + patina - trackDark + aggColor;
      const g = 56 + patina - trackDark + aggColor;
      const bl = 60 + patina - trackDark + aggColor * 1.03;

      const hh = 122 + (agg1 - 0.5) * 76 + (agg2 - 0.5) * 48 + patina * 0.6;
      const rough = clamp(208 - wearBand * 26 + (agg1 - 0.5) * 34 + patina * 0.8, 145, 246);

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  const set = commitBuffers(b);
  const cCtx = set.colorCanvas.getContext('2d')!;
  const hCtx = set.bumpCanvas.getContext('2d')!;
  const rng = createRng(seed + 777);

  // Sparse hairline weathered asphalt micro-cracks (seamless wrap)
  for (let c = 0; c < 4; c++) {
    let px = rng() * TEX_SIZE;
    let py = rng() * TEX_SIZE;
    let angle = rng() * Math.PI * 2;
    const steps = 22 + Math.floor(rng() * 18);

    cCtx.strokeStyle = 'rgba(22,24,27,0.45)';
    cCtx.lineWidth = Math.max(0.7, (1.0 + rng() * 0.7) * TEX_SCALE);
    hCtx.strokeStyle = 'rgba(28,28,28,0.65)';
    hCtx.lineWidth = Math.max(0.85, 1.3 * TEX_SCALE);

    for (let s = 0; s < steps; s++) {
      const len = (8 + rng() * 12) * TEX_SCALE;
      angle += (rng() - 0.5) * 0.65;
      const nx = px + Math.cos(angle) * len;
      const ny = py + Math.sin(angle) * len;

      drawWrapped(
        cCtx,
        (ox, oy) => {
          cCtx.beginPath();
          cCtx.moveTo(px + ox, py + oy);
          cCtx.lineTo(nx + ox, ny + oy);
          cCtx.stroke();
        },
        Math.ceil(24 * TEX_SCALE),
        modFloat(px, TEX_SIZE),
        modFloat(py, TEX_SIZE)
      );
      drawWrapped(
        hCtx,
        (ox, oy) => {
          hCtx.beginPath();
          hCtx.moveTo(px + ox, py + oy);
          hCtx.lineTo(nx + ox, ny + oy);
          hCtx.stroke();
        },
        Math.ceil(24 * TEX_SCALE),
        modFloat(px, TEX_SIZE),
        modFloat(py, TEX_SIZE)
      );

      px = modFloat(nx, TEX_SIZE);
      py = modFloat(ny, TEX_SIZE);
    }
  }

  return set;
}

// ---------------------------------------------------------------------------
// 11. PLAZA COBBLE (Interlocking Travertine / Cobblestone Pavers)
// ---------------------------------------------------------------------------

function buildPlazaCobble(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  const rows = 8;
  const palette: [number, number, number][] = [
    [194, 184, 166], // warm limestone
    [176, 168, 152], // sandy travertine
    [146, 148, 152], // cool slate accent
    [206, 196, 178], // pale cream stone
    [168, 158, 142], // taupe cobble
    [156, 154, 148], // weathered grey-beige
  ];

  // Vary column counts subtly across rows for authentic architectural cobble rhythm
  const rowCols = [6, 8, 6, 8, 6, 8, 6, 8];

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const lv = rowF - row;
    const cols = rowCols[row % rowCols.length];
    const rowShift = ((row * 0.43) % 1);

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const colF = modFloat(u * cols + rowShift * cols, cols);
      const col = Math.floor(colF);
      const lu = colF - col;

      const h1 = hash2D(col, row, seed + 31);
      const h2 = hash2D(col, row, seed + 89);

      // Rounded pillowed cobblestone distance field
      const px = Math.abs(lu - 0.5) * 2; // 0 center .. 1 edge
      const py = Math.abs(lv - 0.5) * 2;
      const edgeWobble = (periodicFbm2D(u, v, 32, 32, 2, seed + 163) - 0.5) * 0.04;

      const cornerR = 0.22;
      const qx = Math.max(px - (1 - cornerR) + edgeWobble, 0);
      const qy = Math.max(py - (1 - cornerR) + edgeWobble, 0);
      const roundedEdge =
        Math.sqrt(qx * qx + qy * qy) + Math.min(Math.max(px - (1 - cornerR), py - (1 - cornerR)), 0) - cornerR;

      // Positive outside stone (grout), negative inside stone
      const groutMask = smoothstep(clamp((-roundedEdge - 0.04) / 0.14, 0, 1));
      const pillow = smoothstep(clamp((-roundedEdge - 0.04) / 0.38, 0, 1));

      // Grout color (sandy warm grey)
      const gNoise = (hash2D(x, y, seed + 211) - 0.5) * 22;
      const gr = 104 + gNoise;
      const gg = 100 + gNoise;
      const gb = 92 + gNoise;

      // Stone paver surface
      const base = palette[Math.floor(h1 * palette.length) % palette.length];
      const stoneGrain = (periodicFbm2D(u, v, 24, 24, 3, seed + 307) - 0.5) * 22;
      const marble = (periodicFbm2D(u + h1 * 0.3, v + h2 * 0.3, 12, 12, 3, seed + 409) - 0.5) * 16;
      const fine = (hash2D(x, y, seed + 503) - 0.5) * 12;
      const vShift = (h2 - 0.5) * 20;

      const domeShade = lerp(0.84, 1.04, pillow);
      const sr = (base[0] + vShift + stoneGrain + marble + fine) * domeShade;
      const sg = (base[1] + vShift * 0.96 + stoneGrain * 0.96 + marble + fine) * domeShade;
      const sb = (base[2] + vShift * 0.9 + stoneGrain * 0.92 + marble + fine) * domeShade;

      const rr = lerp(gr, sr, groutMask);
      const ggOut = lerp(gg, sg, groutMask);
      const bb = lerp(gb, sb, groutMask);

      const heightBias = (h2 - 0.5) * 18;
      const stoneH = 140 + pillow * 82 + heightBias + stoneGrain * 0.5 + fine * 0.4;
      const hh = lerp(34 + gNoise * 0.6, stoneH, groutMask);
      const rough = lerp(236, 162 + (1 - pillow) * 32 + stoneGrain * 0.9, groutMask);

      setRgb(cData, idx, rr, ggOut, bb);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 12. GRASS LAWN (Rich Multi-Tone Manicured Grass with Blade Strokes)
// ---------------------------------------------------------------------------

function buildGrassLawn(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  // Under-turf soil/moss mottled base
  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const meadow = periodicFbm2D(u, v, 3, 3, 4, seed + 17);
      const moss = periodicFbm2D(u, v, 9, 9, 3, seed + 53);
      const turf = periodicFbm2D(u, v, 32, 32, 2, seed + 97);
      const micro = (hash2D(x, y, seed + 151) - 0.5) * 16;

      // Subtle sunlit olive/emerald/moss patches
      const r = 46 + meadow * 30 + (moss - 0.5) * 18 + turf * 16 + micro * 0.6;
      const g = 74 + meadow * 42 + (moss - 0.5) * 24 + turf * 22 + micro * 0.8;
      const bl = 30 + meadow * 16 + (moss - 0.5) * 10 + turf * 10 + micro * 0.4;

      const hh = 56 + turf * 56 + micro * 0.8;
      const rough = 218 + (1 - turf) * 24;

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  const set = commitBuffers(b);
  const cCtx = set.colorCanvas.getContext('2d')!;
  const hCtx = set.bumpCanvas.getContext('2d')!;
  const rCtx = set.roughnessCanvas.getContext('2d')!;
  const rng = createRng(seed + 911);

  const bladeColors = [
    [68, 114, 42],
    [82, 130, 48],
    [54, 94, 34],
    [98, 144, 54],
    [44, 78, 28],
    [112, 152, 62],
    [76, 118, 46],
  ];

  // Thousands of fine seamless grass-blade strokes for genuine tactile turf
  const bladeCount = Math.round(5200 * TEX_SCALE);
  for (let i = 0; i < bladeCount; i++) {
    const bx = rng() * TEX_SIZE;
    const by = rng() * TEX_SIZE;
    const len = (7 + rng() * 14) * TEX_SCALE;
    const angle = -Math.PI / 2 + (rng() - 0.5) * 1.9;
    const bend = (rng() - 0.5) * 7 * TEX_SCALE;

    const ex = bx + Math.cos(angle) * len;
    const ey = by + Math.sin(angle) * len;
    const cxp = (bx + ex) * 0.5 + bend;
    const cyp = (by + ey) * 0.5;

    const meadowPatch = periodicFbm2D(bx / TEX_SIZE, by / TEX_SIZE, 3, 3, 2, seed + 17);
    const col = bladeColors[Math.floor(rng() * bladeColors.length)];
    const lift = 0.8 + meadowPatch * 0.36;
    const cr = clampByte(col[0] * lift);
    const cg = clampByte(col[1] * lift);
    const cb = clampByte(col[2] * lift);
    const width = Math.max(0.85, (0.9 + rng() * 1.35) * TEX_SQRT_SCALE);
    const hVal = clampByte(120 + rng() * 115);

    const margin = Math.ceil(24 * TEX_SCALE);
    drawWrapped(
      cCtx,
      (ox, oy) => {
        cCtx.beginPath();
        cCtx.moveTo(bx + ox, by + oy);
        cCtx.quadraticCurveTo(cxp + ox, cyp + oy, ex + ox, ey + oy);
        cCtx.strokeStyle = `rgba(${cr},${cg},${cb},0.82)`;
        cCtx.lineWidth = width;
        cCtx.lineCap = 'round';
        cCtx.stroke();
      },
      margin,
      bx,
      by
    );

    if (i % 2 === 0) {
      drawWrapped(
        hCtx,
        (ox, oy) => {
          hCtx.beginPath();
          hCtx.moveTo(bx + ox, by + oy);
          hCtx.quadraticCurveTo(cxp + ox, cyp + oy, ex + ox, ey + oy);
          hCtx.strokeStyle = `rgba(${hVal},${hVal},${hVal},0.72)`;
          hCtx.lineWidth = width;
          hCtx.lineCap = 'round';
          hCtx.stroke();
        },
        margin,
        bx,
        by
      );
    }

    if (i % 5 === 0) {
      const rv = clampByte(178 + rng() * 44);
      drawWrapped(
        rCtx,
        (ox, oy) => {
          rCtx.beginPath();
          rCtx.moveTo(bx + ox, by + oy);
          rCtx.lineTo(ex + ox, ey + oy);
          rCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.35)`;
          rCtx.lineWidth = width;
          rCtx.stroke();
        },
        margin,
        bx,
        by
      );
    }
  }

  // Delicate tiny clover specks
  const cloverCount = Math.round(65 * TEX_SCALE);
  for (let i = 0; i < cloverCount; i++) {
    const cx = rng() * TEX_SIZE;
    const cy = rng() * TEX_SIZE;
    const r = (1.1 + rng() * 1.6) * TEX_SQRT_SCALE;
    const tint = rng() > 0.3 ? 'rgba(136,168,78,0.55)' : 'rgba(228,228,210,0.45)';
    drawWrapped(
      cCtx,
      (ox, oy) => {
        cCtx.beginPath();
        cCtx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
        cCtx.fillStyle = tint;
        cCtx.fill();
      },
      Math.ceil(4 * TEX_SQRT_SCALE),
      cx,
      cy
    );
  }

  return set;
}

// ---------------------------------------------------------------------------
// 13. TREE BARK (Deeply Furrowed Organic Oak / Jacaranda Bark)
// ---------------------------------------------------------------------------

function buildTreeBark(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      // Domain-warped vertical ridge fissures
      const warpU = (periodicFbm2D(u, v, 4, 8, 3, seed + 17) - 0.5) * 0.14;
      const warpV = (periodicFbm2D(u, v, 6, 6, 2, seed + 53) - 0.5) * 0.06;

      const ridges = periodicRidgeFbm2D(u + warpU, v + warpV, 14, 4, 4, seed + 97, 0.58);
      const plateBreak = periodicFbm2D(u + warpU * 0.5, v, 10, 12, 3, seed + 149);
      const fineGrain = periodicFbm2D(u, v, 48, 24, 3, seed + 223) - 0.5;
      const micro = (hash2D(x, y, seed + 307) - 0.5) * 16;

      // Sharp deep bark fissures between raised rough plates
      const plateMask = smoothstep(clamp((ridges - 0.16) / 0.58, 0, 1));
      const horizSplit = smoothstep(clamp((plateBreak - 0.22) / 0.45, 0, 1));
      const barkHeight = plateMask * (0.7 + 0.3 * horizSplit);

      // Deep crevice sepia-charcoal vs warm grey-brown outer bark plates
      const cr = 36, cg = 28, cb = 22;
      const br = 96 + (plateBreak - 0.5) * 28 + fineGrain * 26 + micro * 0.6;
      const bg = 82 + (plateBreak - 0.5) * 24 + fineGrain * 22 + micro * 0.55;
      const bb = 68 + (plateBreak - 0.5) * 18 + fineGrain * 18 + micro * 0.5;

      let r = lerp(cr, br, barkHeight);
      let g = lerp(cg, bg, barkHeight);
      let bl = lerp(cb, bb, barkHeight);

      // Subtle pale sage-grey lichen patches on raised outer bark ridges
      const lichen = periodicFbm2D(u, v, 7, 7, 3, seed + 419);
      if (barkHeight > 0.68 && lichen > 0.66) {
        const lMask = clamp((lichen - 0.66) * 3.5, 0, 1) * (barkHeight - 0.68) * 1.8;
        r = lerp(r, 134, lMask * 0.42);
        g = lerp(g, 138, lMask * 0.42);
        bl = lerp(bl, 118, lMask * 0.4);
      }

      const hh = 24 + barkHeight * 204 + fineGrain * 34 + micro * 0.6;
      const rough = lerp(244, 206 + fineGrain * 24, barkHeight);

      setRgb(cData, idx, r, g, bl);
      setGray(hData, idx, hh);
      setGray(rData, idx, rough);
    }
  }

  return commitBuffers(b);
}

// ---------------------------------------------------------------------------
// 14. LEAF FOLIAGE (Dense Overlapping Painterly Botanical Leaf Clusters)
// ---------------------------------------------------------------------------

function buildLeafFoliage(seed: number): BaseCanvasSet {
  const b = createBuffers();
  const cData = b.colorImg.data;
  const hData = b.bumpImg.data;
  const rData = b.roughImg.data;

  // Deep shaded canopy interior base
  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const depth = periodicFbm2D(u, v, 6, 6, 3, seed + 13);
      setRgb(cData, idx, 18 + depth * 18, 38 + depth * 28, 16 + depth * 14);
      setGray(hData, idx, 26 + depth * 32);
      setGray(rData, idx, 232);
    }
  }

  const set = commitBuffers(b);
  const cCtx = set.colorCanvas.getContext('2d')!;
  const hCtx = set.bumpCanvas.getContext('2d')!;
  const rCtx = set.roughnessCanvas.getContext('2d')!;
  const rng = createRng(seed + 613);

  const leafShades = [
    // Deep shadow leaves -> sunlit upper canopy leaves
    [28, 62, 24],
    [38, 78, 30],
    [48, 96, 34],
    [60, 114, 38],
    [74, 130, 44],
    [92, 146, 50],
    [110, 162, 56],
  ];

  // Draw 4 depth passes of overlapping almond-shaped botanical leaves
  const totalLeaves = Math.round(1450 * TEX_SCALE);
  for (let i = 0; i < totalLeaves; i++) {
    const t = i / totalLeaves; // 0 (deep interior) -> 1 (sunlit outer tips)
    const lx = rng() * TEX_SIZE;
    const ly = rng() * TEX_SIZE;
    const len = (13 + rng() * 17) * TEX_SQRT_SCALE;
    const wid = len * (0.44 + rng() * 0.22);
    const angle = rng() * Math.PI * 2;

    const paletteIdx = clamp(
      Math.floor(t * (leafShades.length - 1) + (rng() - 0.35) * 1.4),
      0,
      leafShades.length - 1
    );
    const base = leafShades[paletteIdx];
    const jitter = (rng() - 0.5) * 18;
    const cr = clampByte(base[0] + jitter * 0.8);
    const cg = clampByte(base[1] + jitter);
    const cb = clampByte(base[2] + jitter * 0.5);

    const tipR = clampByte(cr + 22);
    const tipG = clampByte(cg + 26);
    const tipB = clampByte(cb + 10);

    const hBase = clampByte(55 + t * 170 + (rng() - 0.5) * 20);
    const rBase = clampByte(lerp(220, 128, t) + (rng() - 0.5) * 20);

    const margin = len + 8 * TEX_SCALE;

    drawWrapped(
      cCtx,
      (ox, oy) => {
        cCtx.save();
        cCtx.translate(lx + ox, ly + oy);
        cCtx.rotate(angle);

        // Leaf silhouette
        cCtx.beginPath();
        cCtx.moveTo(-len * 0.45, 0);
        cCtx.quadraticCurveTo(0, -wid, len * 0.55, 0);
        cCtx.quadraticCurveTo(0, wid, -len * 0.45, 0);
        cCtx.closePath();

        const grad = cCtx.createLinearGradient(-len * 0.45, 0, len * 0.55, 0);
        grad.addColorStop(0, `rgb(${clampByte(cr * 0.78)},${clampByte(cg * 0.82)},${clampByte(cb * 0.78)})`);
        grad.addColorStop(1, `rgb(${tipR},${tipG},${tipB})`);
        cCtx.fillStyle = grad;
        cCtx.fill();

        // Subtle midrib vein
        cCtx.beginPath();
        cCtx.moveTo(-len * 0.4, 0);
        cCtx.lineTo(len * 0.45, 0);
        cCtx.strokeStyle = `rgba(${clampByte(tipR + 24)},${clampByte(tipG + 24)},${clampByte(tipB + 12)},0.45)`;
        cCtx.lineWidth = Math.max(0.6, 0.85 * TEX_SQRT_SCALE);
        cCtx.stroke();

        cCtx.restore();
      },
      margin,
      lx,
      ly
    );

    drawWrapped(
      hCtx,
      (ox, oy) => {
        hCtx.save();
        hCtx.translate(lx + ox, ly + oy);
        hCtx.rotate(angle);

        hCtx.beginPath();
        hCtx.moveTo(-len * 0.45, 0);
        hCtx.quadraticCurveTo(0, -wid, len * 0.55, 0);
        hCtx.quadraticCurveTo(0, wid, -len * 0.45, 0);
        hCtx.closePath();
        hCtx.fillStyle = `rgb(${hBase},${hBase},${hBase})`;
        hCtx.fill();

        hCtx.restore();
      },
      margin,
      lx,
      ly
    );

    if (i % 2 === 0) {
      drawWrapped(
        rCtx,
        (ox, oy) => {
          rCtx.save();
          rCtx.translate(lx + ox, ly + oy);
          rCtx.rotate(angle);

          rCtx.beginPath();
          rCtx.moveTo(-len * 0.45, 0);
          rCtx.quadraticCurveTo(0, -wid, len * 0.55, 0);
          rCtx.quadraticCurveTo(0, wid, -len * 0.45, 0);
          rCtx.closePath();
          rCtx.fillStyle = `rgb(${rBase},${rBase},${rBase})`;
          rCtx.fill();

          rCtx.restore();
        },
        margin,
        lx,
        ly
      );
    }
  }

  return set;
}

// ---------------------------------------------------------------------------
// Material Generator Registry
// ---------------------------------------------------------------------------

function generateBaseCanvases(key: PBRMaterialKey): BaseCanvasSet {
  const seed = hashString(`steiger-pbr:${key}`);

  switch (key) {
    case 'brickRed':
      return buildBrick(seed, {
        cols: 6,
        rows: 16,
        mortarX: 0.045,
        mortarY: 0.145,
        mortarColor: [188, 179, 165],
        palette: [
          [162, 74, 52],
          [148, 66, 46],
          [176, 86, 58],
          [138, 62, 46],
          [168, 82, 54],
          [124, 58, 44],
        ],
        pitting: 0.075,
        efflorescence: 0.42,
        roughBrick: 204,
        roughMortar: 234,
      });

    case 'brickDark':
      return buildBrick(seed, {
        cols: 6,
        rows: 16,
        mortarX: 0.04,
        mortarY: 0.13,
        mortarColor: [56, 54, 52],
        palette: [
          [68, 56, 49],
          [56, 48, 44],
          [78, 62, 52],
          [48, 44, 42],
          [62, 52, 46],
          [82, 68, 58],
        ],
        pitting: 0.14,
        efflorescence: 0.12,
        roughBrick: 210,
        roughMortar: 240,
      });

    case 'stuccoWarm':
      return buildStucco(seed, [224, 206, 178], 22, 26, 20, 14, 212);

    case 'stuccoWhite':
      return buildStucco(seed, [235, 231, 223], 12, 18, 10, 11, 206);

    case 'limestoneAshlar':
      return buildLimestoneAshlar(seed);

    case 'woodCedar':
      return buildWoodCedar(seed);

    case 'roofShingles':
      return buildRoofShingles(seed);

    case 'roofTerracotta':
      return buildRoofTerracotta(seed);

    case 'roofThatch':
      return buildRoofThatch(seed);

    case 'roofMetal':
      return buildRoofMetal(seed);

    case 'concreteSidewalk':
      return buildConcreteSidewalk(seed);

    case 'asphaltRoad':
      return buildAsphaltRoad(seed);

    case 'plazaCobble':
      return buildPlazaCobble(seed);

    case 'grassLawn':
      return buildGrassLawn(seed);

    case 'treeBark':
      return buildTreeBark(seed);

    case 'leafFoliage':
      return buildLeafFoliage(seed);
  }
}

// ---------------------------------------------------------------------------
// Texture Wrapping & Public API
// ---------------------------------------------------------------------------

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isSRGB: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const ALL_PBR_KEYS: readonly PBRMaterialKey[] = [
  'brickRed',
  'brickDark',
  'stuccoWarm',
  'stuccoWhite',
  'limestoneAshlar',
  'woodCedar',
  'roofShingles',
  'roofTerracotta',
  'roofThatch',
  'roofMetal',
  'concreteSidewalk',
  'asphaltRoad',
  'plazaCobble',
  'grassLawn',
  'treeBark',
  'leafFoliage',
];

let prewarmPromise: Promise<void> | null = null;

function yieldFrame(): Promise<void> {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function prewarmPBRTextures(): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.resolve();
  }
  if (prewarmPromise) {
    return prewarmPromise;
  }

  prewarmPromise = (async () => {
    for (let i = 0; i < ALL_PBR_KEYS.length; i++) {
      const key = ALL_PBR_KEYS[i];
      if (!baseCanvasCache.has(key)) {
        baseCanvasCache.set(key, generateBaseCanvases(key));
        if (i < ALL_PBR_KEYS.length - 1) {
          await yieldFrame();
        }
      }
    }
  })();

  return prewarmPromise;
}

function getSSRFallbackTextureSet(cacheKey: string, repeatX: number, repeatY: number): PBRTextureSet {
  const existing = ssrFallbackCache.get(cacheKey);
  if (existing) return existing;

  const white = new Uint8Array([200, 200, 200, 255]);
  const mid = new Uint8Array([128, 128, 128, 255]);

  const map = new THREE.DataTexture(white, 1, 1) as unknown as THREE.CanvasTexture;
  const bumpMap = new THREE.DataTexture(mid, 1, 1) as unknown as THREE.CanvasTexture;
  const roughnessMap = new THREE.DataTexture(white, 1, 1) as unknown as THREE.CanvasTexture;

  for (const t of [map, bumpMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  map.colorSpace = THREE.SRGBColorSpace;
  bumpMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const set: PBRTextureSet = { map, bumpMap, roughnessMap };
  ssrFallbackCache.set(cacheKey, set);
  return set;
}

export function getPBRTextures(
  key: PBRMaterialKey,
  repeatX = 1,
  repeatY = 1
): PBRTextureSet {
  const cacheKey = `${key}:${repeatX}:${repeatY}`;

  // Safe SSR guard (never touch document during server rendering)
  if (typeof document === 'undefined') {
    return getSSRFallbackTextureSet(cacheKey, repeatX, repeatY);
  }

  const cached = textureSetCache.get(cacheKey);
  if (cached) return cached;

  let base = baseCanvasCache.get(key);
  if (!base) {
    base = generateBaseCanvases(key);
    baseCanvasCache.set(key, base);
  }

  const set: PBRTextureSet = {
    map: configureTexture(base.colorCanvas, repeatX, repeatY, true),
    bumpMap: configureTexture(base.bumpCanvas, repeatX, repeatY, false),
    roughnessMap: configureTexture(base.roughnessCanvas, repeatX, repeatY, false),
  };

  textureSetCache.set(cacheKey, set);
  return set;
}
