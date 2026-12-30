'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Palette Constants — Calibrated Deep Slate Obsidian + Emerald/Teal + Amber
// Zero pure #000000, zero purple/indigo neon, zero starry sparkles.
// ---------------------------------------------------------------------------
const COLORS = {
  voidBg: '#070b12',
  wallBase: '#090d14',
  slateDark: '#0d131d',
  slateMid: '#131b29',
  aluminumDark: '#1c2636',
  aluminumTrim: '#283548',
  metalEdge: '#334155',
  glassTint: '#0b1922',
  emerald: '#10b981',
  emeraldBright: '#34d399',
  emeraldMint: '#d1fae5',
  tealDeep: '#0f766e',
  emeraldDark: '#064e3b',
  amber: '#f59e0b',
  lightHousing: '#101620',
  lightStrip: '#dce8e6',
} as const;

const MATRIX_GLYPHS = '01{}[]<>/\\=;:λ∑Δアイウエオカキクケコサシスセソタチツテト0123456789ABCDEF';

const GUIDE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GUIDE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uPhase;
  uniform vec3 uBaseColor;
  uniform vec3 uPulseColor;
  varying vec2 vUv;

  void main() {
    // Soft transverse edge anti-alias across the narrow strip width
    float across = 1.0 - smoothstep(0.32, 0.5, abs(vUv.x - 0.5));
    // Gentle linear fade at near foreground end so it rises cleanly out of the floor
    float endFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));
    // Smooth traveling signal pulse heading into the server bay
    float travel = fract(vUv.y - uTime * uSpeed + uPhase);
    float pulse = exp(-pow((travel - 0.5) * 6.5, 2.0));
    vec3 col = mix(uBaseColor, uPulseColor, pulse * 0.82);
    float alpha = (0.34 + pulse * 0.58) * across * endFade;
    gl_FragColor = vec4(col, alpha);
  }
`;

const DESK_SCREEN_CODE_LINES = [
  { text: 'import { useFrame } from "@react-three/fiber";', color: '#94a3b8' },
  { text: 'import * as THREE from "three";', color: '#94a3b8' },
  { text: '', color: '#64748b' },
  { text: 'export const PORTAL_UNIFORMS = {', color: '#34d399' },
  { text: '  uTime:    { value: 0.0 },', color: '#cbd5e1' },
  { text: '  uOpen:    { value: 1.0 },', color: '#cbd5e1' },
  { text: '  uEmerald: { value: new THREE.Color("#10b981") },', color: '#6ee7b7' },
  { text: '  uCore:    { value: new THREE.Color("#d1fae5") },', color: '#6ee7b7' },
  { text: '};', color: '#34d399' },
  { text: '', color: '#64748b' },
  { text: 'function fbm(vec2 p) {', color: '#f59e0b' },
  { text: '  float v = 0.0; float a = 0.5;', color: '#e2e8f0' },
  { text: '  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);', color: '#cbd5e1' },
  { text: '  for (int i = 0; i < 4; i++) {', color: '#34d399' },
  { text: '    v += a * noise(p);', color: '#e2e8f0' },
  { text: '    p = rot * p * 2.03 + vec2(1.7, 9.2);', color: '#94a3b8' },
  { text: '    a *= 0.5;', color: '#cbd5e1' },
  { text: '  }', color: '#34d399' },
  { text: '  return v;', color: '#f59e0b' },
  { text: '}', color: '#f59e0b' },
  { text: '', color: '#64748b' },
  { text: 'export function useLabSync(ref: Ref<Group>) {', color: '#34d399' },
  { text: '  useFrame((state, delta) => {', color: '#e2e8f0' },
  { text: '    const t = state.clock.elapsedTime;', color: '#6ee7b7' },
  { text: '    const dt = Math.min(delta, 0.05);', color: '#cbd5e1' },
  { text: '    if (!ref.current) return;', color: '#94a3b8' },
  { text: '    syncServerTelemetry(ref.current, t, dt);', color: '#34d399' },
  { text: '  });', color: '#e2e8f0' },
  { text: '}', color: '#34d399' },
  { text: '// ✓ WebGL2 pipeline locked at 60fps', color: '#10b981' },
  { text: '// ✓ Instanced LEDs: 1 draw call (240 nodes)', color: '#10b981' },
  { text: '// ✓ Next.js 15 / React 19 / Three 0.188', color: '#6ee7b7' },
];

const TERMINAL_LOGS = [
  '[01:54:01] steiger-core   initializing spatial runtime...',
  '[01:54:02] webgl2         adapter OK · anisotropic 4x',
  '[01:54:02] shader-cache   compiled 6/6 GLSL programs (4.1ms)',
  '[01:54:03] racks[0..3]    48 blades online · thermal 31.4°C',
  '[01:54:04] portal-link    phase lock nominal (0.002 drift)',
  '[01:54:05] edge-nyc-01    200 OK · p99 latency 4.2ms',
  '[01:54:06] next build     ✓ compiled IntroTechLab in 182ms',
  '[01:54:07] matrix-feed    stream nominal · 20Hz canvas sync',
  '[01:54:08] telemetry      VRAM 42.8 MB · draw calls: 41',
  '[01:54:09] neo-stage      foreground corridor clear (z > -1.8)',
  '[01:54:10] uptime         99.998% · zero warnings',
  '[01:54:11] worker-pool    4/4 threads idle · waiting input',
];

// Deterministic PRNG so layout/LED patterns stay crisp and reproducible across renders
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Custom Geometry Helper: Concave Curved Ultrawide Monitor Screen
// Explicitly emits vertices, inward normals (+Z toward viewer), and upright
// left-to-right UVs so code/text is never mirrored or inside-out.
// ---------------------------------------------------------------------------
function createCurvedMonitorGeometry(
  width: number,
  height: number,
  radius: number,
  segments = 24,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const halfArc = width / (2 * radius);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = (u - 0.5) * 2 * halfArc;
    const x = radius * Math.sin(ang);
    // Curves gently forward toward +Z at left/right edges while center sits at z = 0
    const z = radius * (1 - Math.cos(ang));
    const nx = -Math.sin(ang);
    const nz = Math.cos(ang);

    for (let j = 0; j <= 1; j++) {
      const v = j;
      const y = (v - 0.5) * height;
      positions.push(x, y, z);
      normals.push(nx, 0, nz);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = (i + 1) * 2;
    const c = (i + 1) * 2 + 1;
    const d = i * 2 + 1;
    // Counter-clockwise winding facing +Z (viewer)
    indices.push(a, b, c, a, c, d);
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------------------
// Procedural Architectural Surface Textures
// ---------------------------------------------------------------------------
function createFloorTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvasSize = 512;
  const size = 1024;
  const rng = mulberry32(4201);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = canvasSize;
  colorCanvas.height = canvasSize;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.scale(0.5, 0.5);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = canvasSize;
  roughCanvas.height = canvasSize;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.scale(0.5, 0.5);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = canvasSize;
  bumpCanvas.height = canvasSize;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.scale(0.5, 0.5);

  // Base slate metal fill
  cCtx.fillStyle = '#111722';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);

  const tiles = 2;
  const step = size / tiles;

  for (let tx = 0; tx < tiles; tx++) {
    for (let ty = 0; ty < tiles; ty++) {
      const ox = tx * step;
      const oy = ty * step;

      // Subtle alternating tone between adjacent architectural tiles
      const toneShift = (tx + ty) % 2 === 0 ? 1 : -1;
      const grad = cCtx.createLinearGradient(ox, oy, ox + step, oy + step);
      grad.addColorStop(0, toneShift > 0 ? '#141b27' : '#101620');
      grad.addColorStop(0.5, toneShift > 0 ? '#111722' : '#131a25');
      grad.addColorStop(1, toneShift > 0 ? '#0e141e' : '#0f1520');
      cCtx.fillStyle = grad;
      cCtx.fillRect(ox + 3, oy + 3, step - 6, step - 6);

      // Roughness variation per tile (lower = shinier satin anodized finish)
      const rVal = toneShift > 0 ? 152 : 172;
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(ox + 4, oy + 4, step - 8, step - 8);

      // Fine directional brushed metal micro-grain
      for (let i = 0; i < 240; i++) {
        const y = oy + 6 + rng() * (step - 12);
        const x = ox + 6 + rng() * (step - 80);
        const w = 24 + rng() * 90;
        const alpha = 0.015 + rng() * 0.025;
        cCtx.fillStyle = rng() > 0.5 ? `rgba(180,205,225,${alpha})` : `rgba(6,10,16,${alpha * 1.4})`;
        cCtx.fillRect(x, y, w, 1);

        const rv = Math.floor(rVal + (rng() - 0.5) * 34);
        rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
        rCtx.fillRect(x, y, w, 1);
      }

      // Inner crisp chamfer highlight
      cCtx.strokeStyle = 'rgba(71, 95, 122, 0.22)';
      cCtx.lineWidth = 2;
      cCtx.strokeRect(ox + 5, oy + 5, step - 10, step - 10);

      // Subtle corner recessed fastener dimples (clean-room lab deck feel)
      const inset = 18;
      const corners = [
        [ox + inset, oy + inset],
        [ox + step - inset, oy + inset],
        [ox + inset, oy + step - inset],
        [ox + step - inset, oy + step - inset],
      ];
      for (const [cx, cy] of corners) {
        cCtx.fillStyle = '#0a0f17';
        cCtx.beginPath();
        cCtx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.strokeStyle = 'rgba(100,126,156,0.28)';
        cCtx.lineWidth = 1;
        cCtx.stroke();

        bCtx.fillStyle = '#505050';
        bCtx.beginPath();
        bCtx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Deep crisp panel seams
  cCtx.strokeStyle = '#070a0f';
  cCtx.lineWidth = 5;
  rCtx.strokeStyle = '#ececec';
  rCtx.lineWidth = 6;
  bCtx.strokeStyle = '#242424';
  bCtx.lineWidth = 7;

  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    for (const ctx of [cCtx, rCtx, bCtx]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  }

  // Subtle recessed micro-subdivision hairline inside tiles
  cCtx.strokeStyle = 'rgba(16, 185, 129, 0.045)';
  cCtx.lineWidth = 1;
  for (let tx = 0; tx < tiles; tx++) {
    for (let ty = 0; ty < tiles; ty++) {
      const mx = tx * step + step * 0.5;
      const my = ty * step + step * 0.5;
      cCtx.beginPath();
      cCtx.moveTo(mx, ty * step + 12);
      cCtx.lineTo(mx, (ty + 1) * step - 12);
      cCtx.stroke();
      cCtx.beginPath();
      cCtx.moveTo(tx * step + 12, my);
      cCtx.lineTo((tx + 1) * step - 12, my);
      cCtx.stroke();
    }
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(7, 5);
    tex.anisotropy = 4;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(colorCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  };
}

function createServerBladeTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Brushed anodized chassis face
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#1e2736');
  grad.addColorStop(0.5, '#131a26');
  grad.addColorStop(1, '#0e131d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Outer rack ear flanges
  ctx.fillStyle = '#0c1119';
  ctx.fillRect(0, 0, 22, h);
  ctx.fillRect(w - 22, 0, 22, h);
  ctx.fillStyle = '#3c4b62';
  for (const x of [11, w - 11]) {
    for (const y of [24, h - 24]) {
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 4 horizontal drive bays with crisp latches and perforated vents
  const bays = 4;
  const bayAreaX = 36;
  const bayAreaW = w - 110;
  const gap = 8;
  const bayW = (bayAreaW - gap * (bays - 1)) / bays;

  for (let b = 0; b < bays; b++) {
    const bx = bayAreaX + b * (bayW + gap);
    ctx.fillStyle = '#0b1018';
    ctx.fillRect(bx, 18, bayW, h - 36);
    ctx.strokeStyle = '#293548';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, 18, bayW, h - 36);

    // Ventilation slot perforation grid
    ctx.fillStyle = '#05080e';
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        ctx.fillRect(bx + 10 + col * 9, 30 + row * 17, 5, 11);
      }
    }

    // Subtle latch tab bar
    ctx.fillStyle = '#2c3a4f';
    ctx.fillRect(bx + bayW - 10, 28, 5, h - 56);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(bx + bayW - 9, 44, 3, 18);
  }

  // Right-side status bay silkscreen
  ctx.fillStyle = '#0b1018';
  ctx.fillRect(w - 66, 18, 36, h - 36);
  ctx.strokeStyle = '#263244';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(w - 66, 18, 36, h - 36);
  ctx.fillStyle = '#475569';
  ctx.fillRect(w - 58, 34, 20, 3);
  ctx.fillRect(w - 58, 42, 14, 2);
  ctx.fillRect(w - 58, 86, 18, 2);

  // Subtle top bevel highlight
  ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.fillRect(0, 1, w, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createWalnutDeskTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const rng = mulberry32(9012);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#161b23';
  ctx.fillRect(0, 0, w, h);

  // Smoked charcoal walnut horizontal woodgrain streaks
  for (let i = 0; i < 180; i++) {
    const y = rng() * h;
    const thick = 1 + rng() * 3.5;
    const dark = rng() > 0.45;
    ctx.fillStyle = dark
      ? `rgba(8, 11, 16, ${0.18 + rng() * 0.25})`
      : `rgba(46, 54, 66, ${0.1 + rng() * 0.18})`;
    ctx.fillRect(0, y, w, thick);
  }

  // Subtle organic cathedral waves
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 22; i++) {
    const baseY = (i / 22) * h;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(62, 68, 78, 0.16)' : 'rgba(10, 13, 18, 0.24)';
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const yy = baseY + Math.sin(x * 0.015 + i * 0.7) * 5.5;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createWallPanelTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c121c';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical anodized acoustic slats
  const slatCount = 16;
  const slatW = w / slatCount;
  for (let i = 0; i < slatCount; i++) {
    const x = i * slatW;
    const g = ctx.createLinearGradient(x, 0, x + slatW, 0);
    g.addColorStop(0, '#080c13');
    g.addColorStop(0.18, '#101723');
    g.addColorStop(0.75, '#0d131d');
    g.addColorStop(1, '#070b11');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, slatW, h);
  }

  // Horizontal reveal seam
  ctx.fillStyle = '#06090f';
  ctx.fillRect(0, h * 0.5 - 2, w, 4);
  ctx.fillStyle = 'rgba(100, 126, 152, 0.12)';
  ctx.fillRect(0, h * 0.5 + 2, w, 1.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Live Offscreen Canvas Controllers (Matrix Rain + 3 Workstation Displays)
// ---------------------------------------------------------------------------
interface MatrixRainController {
  texture: THREE.CanvasTexture;
  step: (elapsed: number) => void;
  dispose: () => void;
}

function createMatrixRainController(): MatrixRainController {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(1337);

  ctx.fillStyle = COLORS.voidBg;
  ctx.fillRect(0, 0, width, height);

  const colW = 8;
  const rowH = 9;
  const cols = Math.floor(width / colW);
  const drops = new Float32Array(cols);
  const speeds = new Float32Array(cols);
  const brightFlags = new Uint8Array(cols);

  for (let i = 0; i < cols; i++) {
    drops[i] = rng() * 34;
    speeds[i] = 0.38 + rng() * 0.92;
    brightFlags[i] = rng() > 0.72 ? 1 : 0;
  }

  // Pre-seed columns so frame 0 already looks lush and cinematic
  const fontSpec = 'bold 9px "JetBrains Mono", "Fira Code", "Cascadia Code", Consolas, monospace';
  ctx.font = fontSpec;
  ctx.textBaseline = 'top';

  const drawPass = () => {
    // Soft deep obsidian trail veil (never pure #000000)
    ctx.fillStyle = 'rgba(7, 11, 18, 0.135)';
    ctx.fillRect(0, 0, width, height);

    ctx.font = fontSpec;
    for (let i = 0; i < cols; i++) {
      const x = i * colW + 1;
      const yRow = Math.floor(drops[i]);
      const y = yRow * rowH;

      if (y >= 0 && y < height + rowH) {
        const chHead = MATRIX_GLYPHS[Math.floor(rng() * MATRIX_GLYPHS.length)];
        // Lead character: crisp mint-white highlight
        ctx.fillStyle = brightFlags[i] ? '#e6fff5' : COLORS.emeraldMint;
        ctx.fillText(chHead, x, y);

        // Immediate trailing glyphs: vivid emerald fading smoothly into deep forest teal
        const trail1 = MATRIX_GLYPHS[Math.floor(rng() * MATRIX_GLYPHS.length)];
        ctx.fillStyle = COLORS.emeraldBright;
        ctx.fillText(trail1, x, y - rowH);

        const trail2 = MATRIX_GLYPHS[Math.floor(rng() * MATRIX_GLYPHS.length)];
        ctx.fillStyle = COLORS.emerald;
        ctx.fillText(trail2, x, y - rowH * 2);

        if (rng() > 0.45) {
          const trail3 = MATRIX_GLYPHS[Math.floor(rng() * MATRIX_GLYPHS.length)];
          ctx.fillStyle = COLORS.tealDeep;
          ctx.fillText(trail3, x, y - rowH * 3);
        }

        if (rng() > 0.55) {
          const trail4 = MATRIX_GLYPHS[Math.floor(rng() * MATRIX_GLYPHS.length)];
          ctx.fillStyle = COLORS.emeraldDark;
          ctx.fillText(trail4, x, y - rowH * 5);
        }
      }

      drops[i] += speeds[i];
      if (drops[i] * rowH > height + rowH * 3 && rng() > 0.945) {
        drops[i] = -rng() * 11;
        speeds[i] = 0.36 + rng() * 0.96;
        brightFlags[i] = rng() > 0.72 ? 1 : 0;
      }
    }

    // Subtle edge vignette baked on top so display edges tuck gracefully into mullions
    const vGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      width * 0.16,
      width * 0.5,
      height * 0.5,
      width * 0.56,
    );
    vGrad.addColorStop(0, 'rgba(7, 11, 18, 0.0)');
    vGrad.addColorStop(1, 'rgba(7, 11, 18, 0.36)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, width, height);
  };

  for (let p = 0; p < 34; p++) {
    drawPass();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  let lastUpdate = -1;
  return {
    texture,
    step: (elapsed: number) => {
      // Throttled cleanly to ~14fps
      if (lastUpdate >= 0 && elapsed - lastUpdate < 0.072) return;
      lastUpdate = elapsed;
      drawPass();
      texture.needsUpdate = true;
    },
    dispose: () => {
      texture.dispose();
    },
  };
}

interface ScreenController {
  ultrawideTex: THREE.CanvasTexture;
  verticalTex: THREE.CanvasTexture;
  telemetryTex: THREE.CanvasTexture;
  step: (elapsed: number) => void;
  dispose: () => void;
}

function createWorkstationScreenController(): ScreenController {
  // 1) Center Curved Ultrawide (256×128): IDE split pane + live build terminal
  const uwCanvas = document.createElement('canvas');
  uwCanvas.width = 256;
  uwCanvas.height = 128;
  const uwCtx = uwCanvas.getContext('2d')!;
  uwCtx.scale(0.5, 0.5);

  // 2) Portrait Vertical Monitor (128×256): Smooth scrolling TypeScript/GLSL
  const vtCanvas = document.createElement('canvas');
  vtCanvas.width = 128;
  vtCanvas.height = 256;
  const vtCtx = vtCanvas.getContext('2d')!;
  vtCtx.scale(0.5, 0.5);

  // 3) Telemetry / Waveform Monitor (256×128): Oscilloscope + network metrics
  const tmCanvas = document.createElement('canvas');
  tmCanvas.width = 256;
  tmCanvas.height = 128;
  const tmCtx = tmCanvas.getContext('2d')!;
  tmCtx.scale(0.5, 0.5);

  const drawUltrawide = (t: number) => {
    uwCtx.fillStyle = '#080e16';
    uwCtx.fillRect(0, 0, 512, 256);

    // Top chrome bar
    uwCtx.fillStyle = '#101826';
    uwCtx.fillRect(0, 0, 512, 20);
    uwCtx.fillStyle = '#10b981';
    uwCtx.beginPath();
    uwCtx.arc(12, 10, 3, 0, Math.PI * 2);
    uwCtx.fill();
    uwCtx.fillStyle = '#f59e0b';
    uwCtx.beginPath();
    uwCtx.arc(24, 10, 3, 0, Math.PI * 2);
    uwCtx.fill();
    uwCtx.fillStyle = '#334155';
    uwCtx.beginPath();
    uwCtx.arc(36, 10, 3, 0, Math.PI * 2);
    uwCtx.fill();
    uwCtx.fillStyle = '#64748b';
    uwCtx.font = '10px Consolas, monospace';
    uwCtx.fillText('Steiger.Online  —  components/scene/IntroTechLab.tsx', 54, 13);

    // Left file sidebar
    uwCtx.fillStyle = '#0b121c';
    uwCtx.fillRect(0, 20, 86, 236);
    uwCtx.strokeStyle = '#1b2636';
    uwCtx.beginPath();
    uwCtx.moveTo(86, 20);
    uwCtx.lineTo(86, 256);
    uwCtx.stroke();

    const files = ['scene/', '  NeoChar.tsx', '  Portal.tsx', '  TechLab.tsx', '  Canvas.tsx', 'lib/', '  townData.ts', 'app/', '  page.tsx'];
    uwCtx.font = '9px Consolas, monospace';
    files.forEach((f, idx) => {
      const active = idx === 3;
      if (active) {
        uwCtx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        uwCtx.fillRect(0, 30 + idx * 16, 86, 14);
      }
      uwCtx.fillStyle = active ? '#34d399' : '#64748b';
      uwCtx.fillText(f, 8, 40 + idx * 16);
    });

    // Main code pane scrolling gently
    const scrollPx = (t * 14) % (DESK_SCREEN_CODE_LINES.length * 13);
    uwCtx.save();
    uwCtx.beginPath();
    uwCtx.rect(92, 24, 412, 138);
    uwCtx.clip();
    uwCtx.font = '10px Consolas, monospace';
    for (let rep = 0; rep < 2; rep++) {
      DESK_SCREEN_CODE_LINES.forEach((line, i) => {
        const yy = 34 + (i + rep * DESK_SCREEN_CODE_LINES.length) * 13 - scrollPx;
        if (yy < 16 || yy > 170) return;
        uwCtx.fillStyle = '#334155';
        uwCtx.fillText(String(i + 1).padStart(2, '0'), 96, yy);
        uwCtx.fillStyle = line.color;
        uwCtx.fillText(line.text, 118, yy);
      });
    }
    // Subtle blinking cursor
    if (Math.floor(t * 2.5) % 2 === 0) {
      uwCtx.fillStyle = '#34d399';
      uwCtx.fillRect(284, 96, 6, 11);
    }
    uwCtx.restore();

    // Bottom terminal split panel
    uwCtx.fillStyle = '#060b11';
    uwCtx.fillRect(86, 166, 426, 90);
    uwCtx.strokeStyle = '#1e293b';
    uwCtx.beginPath();
    uwCtx.moveTo(86, 166);
    uwCtx.lineTo(512, 166);
    uwCtx.stroke();
    uwCtx.fillStyle = '#10b981';
    uwCtx.font = 'bold 9px Consolas, monospace';
    uwCtx.fillText('TERMINAL · LIVE BUILD', 96, 179);

    const logOffset = Math.floor(t * 1.1) % TERMINAL_LOGS.length;
    uwCtx.font = '9px Consolas, monospace';
    for (let row = 0; row < 5; row++) {
      const msg = TERMINAL_LOGS[(logOffset + row) % TERMINAL_LOGS.length];
      uwCtx.fillStyle = row === 4 ? '#d1fae5' : msg.includes('✓') ? '#34d399' : '#64748b';
      uwCtx.fillText(msg, 96, 194 + row * 12);
    }
  };

  const drawVertical = (t: number) => {
    vtCtx.fillStyle = '#080e16';
    vtCtx.fillRect(0, 0, 256, 512);

    vtCtx.fillStyle = '#101826';
    vtCtx.fillRect(0, 0, 256, 26);
    vtCtx.fillStyle = '#34d399';
    vtCtx.font = 'bold 11px Consolas, monospace';
    vtCtx.fillText('GLSL · SHADER AUDIT', 12, 17);

    const scroll = (t * 22) % (DESK_SCREEN_CODE_LINES.length * 16);
    vtCtx.save();
    vtCtx.beginPath();
    vtCtx.rect(0, 30, 256, 410);
    vtCtx.clip();
    vtCtx.font = '11px Consolas, monospace';
    for (let rep = 0; rep < 2; rep++) {
      DESK_SCREEN_CODE_LINES.forEach((line, i) => {
        const y = 44 + (i + rep * DESK_SCREEN_CODE_LINES.length) * 16 - scroll;
        if (y < 20 || y > 450) return;
        vtCtx.fillStyle = '#334155';
        vtCtx.fillText(String(i + 1).padStart(2, '0'), 10, y);
        vtCtx.fillStyle = line.color;
        vtCtx.fillText(line.text.slice(0, 30), 34, y);
      });
    }
    vtCtx.restore();

    // Footer status gauge
    vtCtx.fillStyle = '#0b121c';
    vtCtx.fillRect(0, 446, 256, 66);
    vtCtx.strokeStyle = '#1e293b';
    vtCtx.beginPath();
    vtCtx.moveTo(0, 446);
    vtCtx.lineTo(256, 446);
    vtCtx.stroke();

    const pct = 0.64 + Math.sin(t * 1.4) * 0.14;
    vtCtx.fillStyle = '#64748b';
    vtCtx.font = '10px Consolas, monospace';
    vtCtx.fillText(`GPU FRAME BUDGET  ${Math.round(pct * 100)}%`, 14, 470);
    vtCtx.fillStyle = '#162232';
    vtCtx.fillRect(14, 480, 228, 12);
    vtCtx.fillStyle = '#10b981';
    vtCtx.fillRect(14, 480, Math.round(228 * pct), 12);
  };

  const drawTelemetry = (t: number) => {
    tmCtx.fillStyle = '#070c14';
    tmCtx.fillRect(0, 0, 512, 256);

    // Subtle oscilloscope grid
    tmCtx.strokeStyle = 'rgba(30, 52, 68, 0.55)';
    tmCtx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 32) {
      tmCtx.beginPath();
      tmCtx.moveTo(x, 28);
      tmCtx.lineTo(x, 168);
      tmCtx.stroke();
    }
    for (let y = 28; y <= 168; y += 28) {
      tmCtx.beginPath();
      tmCtx.moveTo(0, y);
      tmCtx.lineTo(512, y);
      tmCtx.stroke();
    }

    // Header
    tmCtx.fillStyle = '#0f1724';
    tmCtx.fillRect(0, 0, 512, 26);
    tmCtx.fillStyle = '#34d399';
    tmCtx.font = 'bold 11px Consolas, monospace';
    tmCtx.fillText('NETWORK TELEMETRY · CLUSTER-EAST', 14, 17);
    tmCtx.fillStyle = '#f59e0b';
    tmCtx.fillText(`PING ${(3.8 + Math.sin(t * 2.1) * 0.4).toFixed(1)}ms`, 408, 17);

    // Primary emerald waveform
    tmCtx.strokeStyle = '#10b981';
    tmCtx.lineWidth = 2.4;
    tmCtx.beginPath();
    for (let x = 0; x <= 512; x += 4) {
      const y =
        98 +
        Math.sin(x * 0.032 - t * 4.2) * 28 +
        Math.sin(x * 0.075 - t * 2.6) * 14 +
        Math.cos(x * 0.014 + t * 1.4) * 10;
      if (x === 0) tmCtx.moveTo(x, y);
      else tmCtx.lineTo(x, y);
    }
    tmCtx.stroke();

    // Secondary crisp teal/mint harmonic wave
    tmCtx.strokeStyle = '#6ee7b7';
    tmCtx.lineWidth = 1.3;
    tmCtx.beginPath();
    for (let x = 0; x <= 512; x += 6) {
      const y = 98 + Math.sin(x * 0.048 - t * 5.8 + 1.2) * 18 + Math.cos(x * 0.02 + t) * 12;
      if (x === 0) tmCtx.moveTo(x, y);
      else tmCtx.lineTo(x, y);
    }
    tmCtx.stroke();

    // Bottom live rack load bars
    const bars = 24;
    for (let b = 0; b < bars; b++) {
      const norm = 0.28 + 0.52 * (0.5 + 0.5 * Math.sin(t * 2.4 + b * 0.65) * Math.cos(t * 0.9 - b * 0.3));
      const bh = Math.round(norm * 54);
      const bx = 18 + b * 20;
      tmCtx.fillStyle = '#12202d';
      tmCtx.fillRect(bx, 184, 13, 56);
      tmCtx.fillStyle = norm > 0.72 ? '#f59e0b' : b % 3 === 0 ? '#34d399' : '#10b981';
      tmCtx.fillRect(bx, 240 - bh, 13, bh);
    }
  };

  drawUltrawide(0);
  drawVertical(0);
  drawTelemetry(0);

  const makeTex = (canvas: HTMLCanvasElement) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  const ultrawideTex = makeTex(uwCanvas);
  const verticalTex = makeTex(vtCanvas);
  const telemetryTex = makeTex(tmCanvas);

  let lastUw = 0;
  let lastVt = -0.05;
  let lastTm = -0.10;

  return {
    ultrawideTex,
    verticalTex,
    telemetryTex,
    step: (elapsed: number) => {
      // Staggered updates (~6fps each, dt >= 0.16s), max 1 canvas upload per frame
      if (elapsed - lastUw >= 0.16) {
        lastUw = elapsed;
        drawUltrawide(elapsed);
        ultrawideTex.needsUpdate = true;
      } else if (elapsed - lastVt >= 0.16) {
        lastVt = elapsed;
        drawVertical(elapsed);
        verticalTex.needsUpdate = true;
      } else if (elapsed - lastTm >= 0.16) {
        lastTm = elapsed;
        drawTelemetry(elapsed);
        telemetryTex.needsUpdate = true;
      }
    },
    dispose: () => {
      ultrawideTex.dispose();
      verticalTex.dispose();
      telemetryTex.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Sub-component: 4 Detailed Server Racks + Single InstancedMesh Blinking LEDs
// ---------------------------------------------------------------------------
interface RackConfig {
  pos: [number, number, number];
  rotY: number;
  seed: number;
}

const RACK_CONFIGS: RackConfig[] = [
  { pos: [-3.6, 0, -3.5], rotY: 0.28, seed: 101 },
  { pos: [-2.35, 0, -4.1], rotY: 0.16, seed: 202 },
  { pos: [2.65, 0, -4.1], rotY: -0.18, seed: 303 },
  { pos: [3.9, 0, -3.4], rotY: -0.30, seed: 404 },
];

interface LedMeta {
  phase: number;
  speed: number;
  mode: number; // 0 = steady emerald, 1 = pulse teal, 2 = burst blink, 3 = warm amber
}

function ServerRackCluster({
  bladeTex,
  active,
}: {
  bladeTex: THREE.CanvasTexture;
  active: boolean;
}) {
  const ledMeshRef = useRef<THREE.InstancedMesh>(null);
  const topBarRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const timeRef = useRef(0);

  const { ledMatrices, ledMetas } = useMemo(() => {
    const matrices: THREE.Matrix4[] = [];
    const metas: LedMeta[] = [];
    const dummy = new THREE.Object3D();
    const rackGroup = new THREE.Matrix4();
    const localMat = new THREE.Matrix4();
    const euler = new THREE.Euler();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);

    const bladeCount = 12;
    const ledsPerBlade = 5;

    RACK_CONFIGS.forEach((rack) => {
      const rng = mulberry32(rack.seed);
      euler.set(0, rack.rotY, 0);
      quat.setFromEuler(euler);
      pos.set(rack.pos[0], rack.pos[1], rack.pos[2]);
      rackGroup.compose(pos, quat, scale);

      for (let b = 0; b < bladeCount; b++) {
        const y = 0.28 + b * 0.185;
        for (let l = 0; l < ledsPerBlade; l++) {
          const lx = -0.30 + l * 0.048 + (l >= 3 ? 0.42 : 0);
          const lz = 0.415;
          dummy.position.set(lx, y, lz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          localMat.copy(rackGroup).multiply(dummy.matrix);
          matrices.push(localMat.clone());

          const roll = rng();
          const mode = roll > 0.87 ? 3 : roll > 0.56 ? 2 : roll > 0.26 ? 1 : 0;
          metas.push({
            phase: rng() * Math.PI * 2,
            speed: 1.8 + rng() * 5.2,
            mode,
          });
        }
      }
    });

    return { ledMatrices: matrices, ledMetas: metas };
  }, []);

  const scratchColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const inst = ledMeshRef.current;
    if (!inst) return;
    ledMatrices.forEach((m, i) => {
      inst.setMatrixAt(i, m);
      const mode = ledMetas[i].mode;
      scratchColor.set(mode === 3 ? COLORS.amber : mode === 1 ? COLORS.tealDeep : COLORS.emerald);
      inst.setColorAt(i, scratchColor);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }, [ledMatrices, ledMetas, scratchColor]);

  useFrame((_, delta) => {
    if (!active) return;
    timeRef.current += Math.min(delta, 0.033);
    const t = timeRef.current;
    const inst = ledMeshRef.current;
    if (inst) {
      for (let i = 0; i < ledMetas.length; i++) {
        const meta = ledMetas[i];
        let intensity = 0.8;
        if (meta.mode === 0) {
          intensity = 0.65 + 0.35 * Math.sin(t * 1.4 + meta.phase);
          scratchColor.setRGB(0.06 * intensity, 0.92 * intensity, 0.62 * intensity);
        } else if (meta.mode === 1) {
          intensity = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(t * meta.speed * 0.55 + meta.phase));
          scratchColor.setRGB(0.08 * intensity, 0.68 * intensity, 0.65 * intensity);
        } else if (meta.mode === 2) {
          const wave = Math.sin(t * meta.speed + meta.phase) * Math.sin(t * 2.1 + meta.phase * 1.7);
          intensity = wave > 0.2 ? 1.15 : 0.14;
          scratchColor.setRGB(0.18 * intensity, 1.0 * intensity, 0.76 * intensity);
        } else {
          // Subtle warm amber disk-activity LED
          const pulse = Math.sin(t * meta.speed * 0.85 + meta.phase);
          intensity = pulse > 0.05 ? 1.05 : 0.2;
          scratchColor.setRGB(1.0 * intensity, 0.62 * intensity, 0.06 * intensity);
        }
        inst.setColorAt(i, scratchColor);
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }

    topBarRefs.current.forEach((mat, idx) => {
      if (!mat) return;
      mat.emissiveIntensity = 0.55 + 0.2 * Math.sin(t * 1.3 + idx * 1.1);
    });
  });

  const bladeYs = useMemo(() => Array.from({ length: 12 }, (_, i) => 0.28 + i * 0.185), []);

  return (
    <group name="server-racks">
      {RACK_CONFIGS.map((rack, rIdx) => (
        <group
          key={rack.seed}
          position={rack.pos}
          rotation={[0, rack.rotY, 0]}
          name={`server-rack-${rIdx}`}
        >
          {/* Low leveling feet grounding the cabinet cleanly at y = 0 */}
          {[
            [-0.36, 0.02, -0.38],
            [0.36, 0.02, -0.38],
            [-0.36, 0.02, 0.38],
            [0.36, 0.02, 0.38],
          ].map((fp, fi) => (
            <mesh key={fi} position={fp as [number, number, number]}>
              <cylinderGeometry args={[0.04, 0.045, 0.04, 10]} />
              <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.6} />
            </mesh>
          ))}

          {/* Solid chassis plinth & crown */}
          <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.88, 0.1, 0.92]} />
            <meshStandardMaterial color={COLORS.slateDark} roughness={0.44} metalness={0.58} />
          </mesh>
          <mesh position={[0, 2.51, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.9, 0.08, 0.94]} />
            <meshStandardMaterial color={COLORS.slateDark} roughness={0.42} metalness={0.6} />
          </mesh>

          {/* Back & recessed side structural panels */}
          <mesh position={[0, 1.3, -0.41]}>
            <boxGeometry args={[0.84, 2.38, 0.08]} />
            <meshStandardMaterial color={COLORS.voidBg} roughness={0.65} metalness={0.35} />
          </mesh>
          <mesh position={[-0.415, 1.3, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.05, 2.38, 0.88]} />
            <meshStandardMaterial color={COLORS.slateMid} roughness={0.46} metalness={0.52} />
          </mesh>
          <mesh position={[0.415, 1.3, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.05, 2.38, 0.88]} />
            <meshStandardMaterial color={COLORS.slateMid} roughness={0.46} metalness={0.52} />
          </mesh>

          {/* Vertical brushed front frame pillars */}
          <mesh position={[-0.41, 1.3, 0.435]}>
            <boxGeometry args={[0.06, 2.42, 0.05]} />
            <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.36} metalness={0.68} />
          </mesh>
          <mesh position={[0.41, 1.3, 0.435]}>
            <boxGeometry args={[0.06, 2.42, 0.05]} />
            <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.36} metalness={0.68} />
          </mesh>

          {/* Stacked 1U / 2U metallic server blades */}
          {bladeYs.map((by, bi) => (
            <group key={bi} position={[0, by, 0.02]}>
              <mesh>
                <boxGeometry args={[0.76, bi % 4 === 0 ? 0.16 : 0.138, 0.76]} />
                <meshStandardMaterial
                  color="#161f2e"
                  roughness={0.4}
                  metalness={0.64}
                />
              </mesh>
              <mesh position={[0, 0, 0.382]}>
                <planeGeometry args={[0.75, bi % 4 === 0 ? 0.155 : 0.132]} />
                <meshStandardMaterial
                  map={bladeTex}
                  roughness={0.38}
                  metalness={0.62}
                />
              </mesh>
            </group>
          ))}

          {/* Smoked glass front door pane + slim vertical anodized handle */}
          <mesh position={[0, 1.3, 0.45]}>
            <planeGeometry args={[0.76, 2.34]} />
            <meshStandardMaterial
              color={COLORS.glassTint}
              roughness={0.14}
              metalness={0.22}
              transparent
              opacity={0.18}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0.33, 1.24, 0.47]}>
            <boxGeometry args={[0.024, 0.36, 0.026]} />
            <meshStandardMaterial color={COLORS.metalEdge} roughness={0.3} metalness={0.8} />
          </mesh>

          {/* Sleek top cabinet status light bar */}
          <mesh position={[0, 2.515, 0.474]}>
            <boxGeometry args={[0.64, 0.016, 0.012]} />
            <meshStandardMaterial
              ref={(el) => {
                topBarRefs.current[rIdx] = el;
              }}
              color={COLORS.emeraldBright}
              emissive={COLORS.emerald}
              emissiveIntensity={0.65}
              toneMapped={false}
            />
          </mesh>

          {/* Top cable-entry grommet conduit dropping up into the overhead tray */}
          <mesh position={[0, 2.61, -0.18]}>
            <cylinderGeometry args={[0.055, 0.065, 0.18, 12]} />
            <meshStandardMaterial color="#141b26" roughness={0.55} metalness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Single draw-call InstancedMesh for all 240 blinking status LEDs */}
      <instancedMesh
        ref={ledMeshRef}
        args={[undefined, undefined, ledMatrices.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.022, 0.014, 0.016]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>

      {/* Overhead Industrial Steel Cable Trays (y = 2.68) */}
      <group position={[0, 2.68, 0]} name="overhead-cable-trays">
        {/* Left rack bank ladder tray */}
        <CableTraySpan x1={-5.35} z1={-3.65} x2={-1.75} z2={-4.15} />
        {/* Right rack bank ladder tray */}
        <CableTraySpan x1={2.05} z1={-4.15} x2={5.35} z2={-3.65} />
        {/* Rear high cross-bridge uniting left & right rack banks behind center stage */}
        <CableTraySpan x1={-2.1} z1={-4.38} x2={2.3} z2={-4.38} />
      </group>
    </group>
  );
}

function CableTraySpan({
  x1,
  z1,
  x2,
  z2,
}: {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;
  const rotY = -Math.atan2(dz, dx);
  const rungs = Math.max(3, Math.floor(length / 0.42));

  return (
    <group position={[cx, 0, cz]} rotation={[0, rotY, 0]}>
      {/* Front & rear anodized steel side rails */}
      <mesh position={[0, 0, 0.14]}>
        <boxGeometry args={[length, 0.055, 0.026]} />
        <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.44} metalness={0.68} />
      </mesh>
      <mesh position={[0, 0, -0.14]}>
        <boxGeometry args={[length, 0.055, 0.026]} />
        <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.44} metalness={0.68} />
      </mesh>

      {/* Ladder cross rungs */}
      {Array.from({ length: rungs }, (_, i) => {
        const rx = -length * 0.5 + (i + 0.5) * (length / rungs);
        return (
          <mesh key={i} position={[rx, -0.02, 0]}>
            <boxGeometry args={[0.026, 0.016, 0.28]} />
            <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.5} metalness={0.65} />
          </mesh>
        );
      })}

      {/* Dark bundled power & fiber conduits + restrained emerald fiber tracer */}
      <mesh position={[0, 0.008, -0.05]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.022, 0.022, length * 0.99, 8]} />
        <meshStandardMaterial color="#0b1018" roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.006, 0.015]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.018, 0.018, length * 0.99, 8]} />
        <meshStandardMaterial color="#151e2b" roughness={0.55} metalness={0.25} />
      </mesh>
      <mesh position={[0, 0.018, 0.068]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.009, 0.009, length * 0.99, 8]} />
        <meshStandardMaterial
          color={COLORS.tealDeep}
          emissive={COLORS.emerald}
          emissiveIntensity={0.45}
          roughness={0.35}
        />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: Curved Multi-Monitor Developer Workstation
// ---------------------------------------------------------------------------
interface WorkstationProps {
  position: [number, number, number];
  rotationY: number;
  mirrorSide: boolean;
  walnutTex: THREE.CanvasTexture;
  curvedScreenGeo: THREE.BufferGeometry;
  curvedBackGeo: THREE.BufferGeometry;
  screens: ScreenController;
  active: boolean;
  name: string;
}

function DeveloperWorkstation({
  position,
  rotationY,
  mirrorSide,
  walnutTex,
  curvedScreenGeo,
  curvedBackGeo,
  screens,
  active,
  name,
}: WorkstationProps) {
  const fanRing1Ref = useRef<THREE.Mesh>(null);
  const fanRing2Ref = useRef<THREE.Mesh>(null);
  const timeRef = useRef(0);
  const sign = mirrorSide ? -1 : 1;

  useFrame((_, delta) => {
    if (!active) return;
    timeRef.current += Math.min(delta, 0.033);
    const t = timeRef.current;
    const speed = mirrorSide ? -2.2 : 2.5;
    if (fanRing1Ref.current) fanRing1Ref.current.rotation.z = t * speed;
    if (fanRing2Ref.current) fanRing2Ref.current.rotation.z = -t * speed * 0.85;
  });

  // Desk top surface sits at y = 0.78 (thickness = 0.04, top surface y = 0.80)
  return (
    <group position={position} rotation={[0, rotationY, 0]} name={name}>
      {/* Charcoal walnut tabletop */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.44, 0.04, 0.64]} />
        <meshStandardMaterial
          map={walnutTex}
          roughness={0.56}
          metalness={0.08}
        />
      </mesh>
      {/* Slim dark anodized aluminum edge trim around tabletop */}
      <mesh position={[0, 0.78, 0.322]}>
        <boxGeometry args={[1.444, 0.022, 0.008]} />
        <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.34} metalness={0.78} />
      </mesh>

      {/* Slender architectural dual-post legs + rear steel crossbar */}
      {[-0.64, 0.64].map((lx, idx) => (
        <group key={idx} position={[lx, 0, 0]}>
          <mesh position={[0, 0.38, -0.22]} castShadow>
            <boxGeometry args={[0.042, 0.76, 0.052]} />
            <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.38} metalness={0.72} />
          </mesh>
          <mesh position={[0, 0.38, 0.2]} castShadow>
            <boxGeometry args={[0.042, 0.76, 0.052]} />
            <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.38} metalness={0.72} />
          </mesh>
          <mesh position={[0, 0.02, -0.01]} receiveShadow>
            <boxGeometry args={[0.048, 0.036, 0.56]} />
            <meshStandardMaterial color={COLORS.slateDark} roughness={0.4} metalness={0.68} />
          </mesh>
          <mesh position={[0, 0.735, -0.01]}>
            <boxGeometry args={[0.044, 0.032, 0.52]} />
            <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.4} metalness={0.72} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.62, -0.22]}>
        <boxGeometry args={[1.26, 0.05, 0.034]} />
        <meshStandardMaterial color={COLORS.slateDark} roughness={0.42} metalness={0.68} />
      </mesh>

      {/* Under-desk recessed cable spine */}
      <mesh position={[0, 0.69, -0.2]}>
        <boxGeometry args={[0.92, 0.05, 0.09]} />
        <meshStandardMaterial color="#0e141f" roughness={0.6} metalness={0.4} />
      </mesh>

      {/* Dark aluminum PC tower nestled under outer desk edge */}
      <group position={[sign * -0.45, 0, -0.02]}>
        <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.21, 0.48, 0.44]} />
          <meshStandardMaterial color={COLORS.slateDark} roughness={0.36} metalness={0.7} />
        </mesh>
        {/* Front dark tempered glass panel revealing dual teal cooling fan rings */}
        <mesh position={[0, 0.24, 0.222]}>
          <planeGeometry args={[0.18, 0.44]} />
          <meshStandardMaterial
            color="#07111a"
            roughness={0.12}
            metalness={0.3}
          />
        </mesh>
        <mesh ref={fanRing1Ref} position={[0, 0.31, 0.226]}>
          <ringGeometry args={[0.046, 0.058, 24]} />
          <meshBasicMaterial color={COLORS.emerald} toneMapped={false} />
        </mesh>
        <mesh ref={fanRing2Ref} position={[0, 0.16, 0.226]}>
          <ringGeometry args={[0.046, 0.058, 24]} />
          <meshBasicMaterial color={COLORS.tealDeep} toneMapped={false} />
        </mesh>
        {/* Subtle vertical anodized power bar */}
        <mesh position={[0.088, 0.41, 0.225]}>
          <boxGeometry args={[0.008, 0.06, 0.006]} />
          <meshBasicMaterial color={COLORS.emeraldBright} toneMapped={false} />
        </mesh>
      </group>

      {/* Desk mat, low-profile illuminated mechanical keyboard, mouse & encoder puck */}
      <mesh position={[0.05 * sign, 0.802, 0.12]} receiveShadow>
        <boxGeometry args={[0.72, 0.004, 0.3]} />
        <meshStandardMaterial color="#0e131b" roughness={0.86} metalness={0.04} />
      </mesh>
      {/* Keyboard chassis + subtle emerald underglow line */}
      <group position={[0.0 * sign, 0.812, 0.12]}>
        <mesh castShadow>
          <boxGeometry args={[0.34, 0.016, 0.125]} />
          <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.38} metalness={0.62} />
        </mesh>
        <mesh position={[0, 0.009, 0]}>
          <boxGeometry args={[0.315, 0.004, 0.102]} />
          <meshStandardMaterial
            color="#101824"
            emissive={COLORS.tealDeep}
            emissiveIntensity={0.42}
            roughness={0.5}
          />
        </mesh>
      </group>
      {/* Sculpted mouse */}
      <mesh position={[0.25 * sign, 0.814, 0.13]} scale={[1, 0.52, 1.55]}>
        <sphereGeometry args={[0.032, 14, 10]} />
        <meshStandardMaterial color="#1b2433" roughness={0.38} metalness={0.45} />
      </mesh>
      {/* Aluminum rotary macro dial puck with subtle emerald ring */}
      <group position={[-0.24 * sign, 0.814, 0.14]}>
        <mesh>
          <cylinderGeometry args={[0.032, 0.036, 0.022, 20]} />
          <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.3} metalness={0.82} />
        </mesh>
        <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.031, 0.035, 24]} />
          <meshBasicMaterial color={COLORS.emerald} toneMapped={false} />
        </mesh>
      </group>

      {/* Articulated Monitor Arm Riser (bolted at rear center) */}
      <group position={[0, 0.8, -0.24]}>
        <mesh position={[0, 0.018, 0]}>
          <boxGeometry args={[0.14, 0.036, 0.12]} />
          <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.36} metalness={0.78} />
        </mesh>
        <mesh position={[0, 0.24, 0]}>
          <cylinderGeometry args={[0.022, 0.026, 0.44, 12]} />
          <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.35} metalness={0.78} />
        </mesh>
        {/* Horizontal articulated arm crossbars extending cleanly behind all 3 monitors */}
        <mesh position={[0, 0.36, 0.03]}>
          <boxGeometry args={[1.18, 0.026, 0.03]} />
          <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.36} metalness={0.75} />
        </mesh>
        <mesh position={[0, 0.36, 0.065]}>
          <boxGeometry args={[0.044, 0.038, 0.08]} />
          <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.36} metalness={0.75} />
        </mesh>
        {/* Outer monitor side arm links */}
        <mesh position={[-sign * 0.56, 0.36, 0.11]} rotation={[0, sign * 0.32, 0]}>
          <boxGeometry args={[0.032, 0.032, 0.16]} />
          <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.36} metalness={0.75} />
        </mesh>
        <mesh position={[sign * 0.58, 0.36, 0.11]} rotation={[0, -sign * 0.34, 0]}>
          <boxGeometry args={[0.032, 0.032, 0.16]} />
          <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.36} metalness={0.75} />
        </mesh>
      </group>

      {/* 1) Center Curved Ultrawide Monitor (facing +Z toward hero camera!) */}
      <group position={[0, 1.15, -0.11]}>
        <mesh geometry={curvedBackGeo} position={[0, 0, -0.016]}>
          <meshStandardMaterial
            color="#121823"
            roughness={0.38}
            metalness={0.68}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh geometry={curvedScreenGeo}>
          <meshBasicMaterial map={screens.ultrawideTex} toneMapped={false} />
        </mesh>
        {/* Subtle bottom chin power LED */}
        <mesh position={[0, -0.184, -0.004]}>
          <boxGeometry args={[0.028, 0.005, 0.012]} />
          <meshBasicMaterial color={COLORS.emeraldBright} toneMapped={false} />
        </mesh>
      </group>

      {/* 2) Outer Vertical Portrait Code Monitor */}
      <group position={[-sign * 0.56, 1.21, -0.03]} rotation={[0, sign * 0.32, 0]}>
        <mesh position={[0, 0, -0.014]}>
          <boxGeometry args={[0.315, 0.54, 0.022]} />
          <meshStandardMaterial color="#121823" roughness={0.38} metalness={0.68} />
        </mesh>
        <mesh position={[0, 0, 0.002]}>
          <planeGeometry args={[0.295, 0.518]} />
          <meshBasicMaterial map={screens.verticalTex} toneMapped={false} />
        </mesh>
      </group>

      {/* 3) Inner Landscape Telemetry / Waveform Monitor */}
      <group position={[sign * 0.59, 1.16, -0.03]} rotation={[0, -sign * 0.34, 0]}>
        <mesh position={[0, 0, -0.014]}>
          <boxGeometry args={[0.455, 0.285, 0.022]} />
          <meshStandardMaterial color="#121823" roughness={0.38} metalness={0.68} />
        </mesh>
        <mesh position={[0, 0, 0.002]}>
          <planeGeometry args={[0.435, 0.265]} />
          <meshBasicMaterial map={screens.telemetryTex} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Main Component: IntroTechLab
// ---------------------------------------------------------------------------
export function IntroTechLab({ active = true }: { active?: boolean }): React.JSX.Element {
  const timeRef = useRef(0);
  // Build procedural textures & controllers once
  const resources = useMemo(() => {
    const floor = createFloorTextures();
    const bladeTex = createServerBladeTexture();
    const walnutTex = createWalnutDeskTexture();
    const wallTex = createWallPanelTexture();
    const matrixRain = createMatrixRainController();
    const screens = createWorkstationScreenController();

    const curvedScreenGeo = createCurvedMonitorGeometry(0.76, 0.35, 1.38, 24);
    const curvedBackGeo = createCurvedMonitorGeometry(0.79, 0.38, 1.38, 24);

    // Custom animated shader materials for recessed emerald-teal floor guide strips
    const createGuideMat = (speed: number, phase: number) =>
      new THREE.ShaderMaterial({
        vertexShader: GUIDE_VERTEX_SHADER,
        fragmentShader: GUIDE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: speed },
          uPhase: { value: phase },
          uBaseColor: { value: new THREE.Color(COLORS.tealDeep) },
          uPulseColor: { value: new THREE.Color(COLORS.emeraldBright) },
        },
      });

    const guideMatCenter = createGuideMat(0.32, 0.0);
    const guideMatLeft = createGuideMat(0.28, 0.35);
    const guideMatRight = createGuideMat(0.28, 0.72);

    return {
      floor,
      bladeTex,
      walnutTex,
      wallTex,
      matrixRain,
      screens,
      curvedScreenGeo,
      curvedBackGeo,
      guideMatCenter,
      guideMatLeft,
      guideMatRight,
    };
  }, []);

  // Clean GPU resource disposal on unmount
  useEffect(() => {
    return () => {
      resources.floor.map.dispose();
      resources.floor.roughnessMap.dispose();
      resources.floor.bumpMap.dispose();
      resources.bladeTex.dispose();
      resources.walnutTex.dispose();
      resources.wallTex.dispose();
      resources.matrixRain.dispose();
      resources.screens.dispose();
      resources.curvedScreenGeo.dispose();
      resources.curvedBackGeo.dispose();
      resources.guideMatCenter.dispose();
      resources.guideMatLeft.dispose();
      resources.guideMatRight.dispose();
    };
  }, [resources]);

  // Smoothly animate Matrix rain, workstation screens, and floor guide light pulses
  useFrame((_, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.033);
    timeRef.current += dt;
    const t = timeRef.current;
    resources.matrixRain.step(t);
    resources.screens.step(t);
    resources.guideMatCenter.uniforms.uTime.value = t;
    resources.guideMatLeft.uniforms.uTime.value = t;
    resources.guideMatRight.uniforms.uTime.value = t;
  });

  // Architectural vertical mullion positions across the 14m Matrix glass wall
  const mullionXs = [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4];
  const sideColumnZs = [-5.6, -3.7, -1.88];
  const lightBarZs = [-1.85, -3.35, -4.85];

  return (
    <group name="intro-tech-lab">
      {/* -------------------------------------------------------------------
          Subtle Localized Lab Fill / Rim Lights (keeps blacks luminous slate,
          never harsh or flat, tight distance so foreground stays balanced)
      ------------------------------------------------------------------- */}
      <pointLight
        position={[-2.9, 1.85, -3.1]}
        color="#10b981"
        intensity={2.6}
        distance={6.8}
        decay={2}
      />
      <pointLight
        position={[3.1, 1.85, -3.1]}
        color="#14b8a6"
        intensity={2.6}
        distance={6.8}
        decay={2}
      />
      <pointLight
        position={[0, 2.35, -4.9]}
        color="#34d399"
        intensity={3.2}
        distance={8.5}
        decay={2}
      />
      <pointLight
        position={[0, 3.9, -2.5]}
        color="#cbd5e1"
        intensity={3.5}
        distance={9.0}
        decay={2}
      />

      {/* -------------------------------------------------------------------
          1. Brushed Dark Architectural Floor & Studio Deck (y = -0.002)
      ------------------------------------------------------------------- */}
      <mesh
        position={[0, -0.002, -1.8]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        name="lab-floor-deck"
      >
        <planeGeometry args={[22, 16]} />
        <meshStandardMaterial
          map={resources.floor.map}
          roughnessMap={resources.floor.roughnessMap}
          bumpMap={resources.floor.bumpMap}
          bumpScale={0.008}
          roughness={0.56}
          metalness={0.28}
        />
      </mesh>

      {/* Low-profile brushed threshold dividing Neo's stage from the tech bay */}
      <mesh position={[0, 0.001, -1.82]} receiveShadow>
        <boxGeometry args={[10.8, 0.004, 0.08]} />
        <meshStandardMaterial color={COLORS.aluminumTrim} roughness={0.38} metalness={0.7} />
      </mesh>

      {/* Recessed emerald-teal hairline floor guide strips leading back into the bay */}
      <group name="floor-guide-strips">
        {/* Center twin runway hairlines */}
        <mesh
          position={[-0.75, 0.004, -3.72]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={resources.guideMatCenter}
        >
          <planeGeometry args={[0.045, 3.76]} />
        </mesh>
        <mesh
          position={[0.75, 0.004, -3.72]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={resources.guideMatCenter}
        >
          <planeGeometry args={[0.045, 3.76]} />
        </mesh>

        {/* Outer angled lead-in hairlines framing the workstations and racks */}
        <mesh
          position={[-2.05, 0.004, -3.72]}
          rotation={[-Math.PI / 2, 0, -0.14]}
          material={resources.guideMatLeft}
        >
          <planeGeometry args={[0.036, 3.85]} />
        </mesh>
        <mesh
          position={[2.05, 0.004, -3.72]}
          rotation={[-Math.PI / 2, 0, 0.14]}
          material={resources.guideMatRight}
        >
          <planeGeometry args={[0.036, 3.85]} />
        </mesh>

        {/* Crisp transverse recessed seam right in front of the Matrix glass wall */}
        <mesh position={[0, 0.004, -5.52]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10.8, 0.024]} />
          <meshBasicMaterial color={COLORS.emerald} transparent opacity={0.5} toneMapped={false} />
        </mesh>
      </group>

      {/* Subtle dark architectural side walls & structural steel columns (x = ±5.4) */}
      <group name="architectural-enclosure">
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 5.4, 0, 0]}>
            {/* Slatted anodized slate wall */}
            <mesh position={[side * 0.14, 2.6, -2.1]} receiveShadow>
              <boxGeometry args={[0.16, 5.2, 7.6]} />
              <meshStandardMaterial
                map={resources.wallTex}
                roughness={0.52}
                metalness={0.34}
              />
            </mesh>
            {/* Grounded dark steel baseboard skirting */}
            <mesh position={[side * 0.04, 0.08, -2.1]}>
              <boxGeometry args={[0.08, 0.16, 7.6]} />
              <meshStandardMaterial color={COLORS.slateDark} roughness={0.42} metalness={0.62} />
            </mesh>
            {/* Structural chamfered steel columns */}
            {sideColumnZs.map((cz, ci) => (
              <group key={ci} position={[0, 0, cz]}>
                <mesh position={[0, 2.45, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.26, 4.9, 0.28]} />
                  <meshStandardMaterial color={COLORS.slateMid} roughness={0.38} metalness={0.66} />
                </mesh>
                {/* Thin recessed vertical emerald accent slit on rear columns */}
                {ci < 2 && (
                  <mesh position={[-side * 0.132, 2.15, 0]}>
                    <boxGeometry args={[0.008, 2.65, 0.018]} />
                    <meshBasicMaterial
                      color={COLORS.tealDeep}
                      transparent
                      opacity={0.78}
                      toneMapped={false}
                    />
                  </mesh>
                )}
              </group>
            ))}
          </group>
        ))}

        {/* Rear ceiling fascia soffit framing top of the glass wall */}
        <mesh position={[0, 4.35, -5.62]}>
          <boxGeometry args={[12.4, 0.56, 0.44]} />
          <meshStandardMaterial color={COLORS.slateDark} roughness={0.45} metalness={0.58} />
        </mesh>
      </group>

      {/* -------------------------------------------------------------------
          2. Matrix Digital Code Rain Architectural Glass Wall (z = -5.8)
      ------------------------------------------------------------------- */}
      <group name="matrix-glass-wall">
        {/* Live-animated 512×256 code rain display plane */}
        <mesh position={[0, 3.35, -5.8]}>
          <planeGeometry args={[14, 7.5]} />
          <meshBasicMaterial map={resources.matrixRain.texture} color="#eafaf3" toneMapped={false} />
        </mesh>

        {/* Tinted sleek architectural glass front sheet catching subtle highlights */}
        <mesh position={[0, 3.35, -5.64]}>
          <planeGeometry args={[14, 7.5]} />
          <meshStandardMaterial
            color="#0b1a22"
            roughness={0.09}
            metalness={0.28}
            transparent
            opacity={0.18}
            depthWrite={false}
          />
        </mesh>

        {/* Vertical dark anodized mullion dividers */}
        {mullionXs.map((mx) => (
          <mesh key={mx} position={[mx, 2.55, -5.6]}>
            <boxGeometry args={[0.082, 5.2, 0.12]} />
            <meshStandardMaterial color={COLORS.slateDark} roughness={0.36} metalness={0.72} />
          </mesh>
        ))}

        {/* Sleek horizontal glass wall transoms & grounded bottom curb */}
        <mesh position={[0, 1.72, -5.6]}>
          <boxGeometry args={[12.0, 0.048, 0.08]} />
          <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.38} metalness={0.72} />
        </mesh>
        <mesh position={[0, 3.32, -5.6]}>
          <boxGeometry args={[12.0, 0.052, 0.09]} />
          <meshStandardMaterial color={COLORS.aluminumDark} roughness={0.38} metalness={0.72} />
        </mesh>
        <mesh position={[0, 0.075, -5.6]}>
          <boxGeometry args={[12.0, 0.15, 0.16]} />
          <meshStandardMaterial color={COLORS.slateDark} roughness={0.42} metalness={0.62} />
        </mesh>
      </group>

      {/* -------------------------------------------------------------------
          3. Four Detailed 3D Server Racks + Overhead Cable Trays
      ------------------------------------------------------------------- */}
      <ServerRackCluster bladeTex={resources.bladeTex} active={active} />

      {/* -------------------------------------------------------------------
          4. Two Curved Multi-Monitor Developer Workstations
      ------------------------------------------------------------------- */}
      <DeveloperWorkstation
        position={[-2.55, 0, -2.25]}
        rotationY={0.34}
        mirrorSide={false}
        walnutTex={resources.walnutTex}
        curvedScreenGeo={resources.curvedScreenGeo}
        curvedBackGeo={resources.curvedBackGeo}
        screens={resources.screens}
        active={active}
        name="workstation-left"
      />
      <DeveloperWorkstation
        position={[2.75, 0, -2.35]}
        rotationY={-0.34}
        mirrorSide
        walnutTex={resources.walnutTex}
        curvedScreenGeo={resources.curvedScreenGeo}
        curvedBackGeo={resources.curvedBackGeo}
        screens={resources.screens}
        active={active}
        name="workstation-right"
      />

      {/* -------------------------------------------------------------------
          5. Subtle Architectural Overhead Light Bars & Ceiling Baffles (y = 4.2)
      ------------------------------------------------------------------- */}
      <group name="overhead-light-fixtures">
        {/* Dark architectural ceiling deck closing the studio silhouette */}
        <mesh position={[0, 4.46, -2.6]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[13.2, 8.2]} />
          <meshStandardMaterial color={COLORS.wallBase} roughness={0.78} metalness={0.22} />
        </mesh>

        {lightBarZs.map((lz, idx) => (
          <group key={idx} position={[0, 4.2, lz]}>
            {/* Slim recessed anodized linear fixture housing */}
            <mesh>
              <boxGeometry args={[8.8, 0.068, 0.12]} />
              <meshStandardMaterial color={COLORS.lightHousing} roughness={0.42} metalness={0.68} />
            </mesh>
            {/* Clean diffused studio linear strip */}
            <mesh position={[0, -0.036, 0]}>
              <boxGeometry args={[8.4, 0.008, 0.058]} />
              <meshBasicMaterial color={COLORS.lightStrip} toneMapped={false} />
            </mesh>
            {/* Restrained emerald-teal flanking hairline edge */}
            <mesh position={[0, -0.035, 0.044]}>
              <boxGeometry args={[8.4, 0.006, 0.008]} />
              <meshBasicMaterial
                color={COLORS.tealDeep}
                transparent
                opacity={0.72}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
