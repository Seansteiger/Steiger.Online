'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getPBRTextures } from '@/lib/pbrTextures';
import { mergeStaticHierarchy } from '@/lib/mergeStaticGroup';
import { TOWN_BUILDINGS } from '@/lib/townData';

export interface TownEnvironmentProps {
  isNight: boolean;
  active: boolean;
}

// ---------------------------------------------------------------------------
// Palette Constants (Day ↔ Night Smooth Interpolation)
// ---------------------------------------------------------------------------

const DAY_HORIZON = new THREE.Color('#dde8f0');
const DAY_SKY_TOP = new THREE.Color('#8bb8e0');
const NIGHT_HORIZON = new THREE.Color('#131c31');
const NIGHT_SKY_TOP = new THREE.Color('#070c18');

const DAY_GRASS_TINT = new THREE.Color('#d9e3cc');
const NIGHT_GRASS_TINT = new THREE.Color('#2c3c34');

const DAY_HILL_TINT = new THREE.Color('#cad6bc');
const NIGHT_HILL_TINT = new THREE.Color('#212f2a');

const DAY_ROAD_TINT = new THREE.Color('#cfd5dd');
const NIGHT_ROAD_TINT = new THREE.Color('#475261');

const DAY_PLAZA_TINT = new THREE.Color('#ebe6dc');
const NIGHT_PLAZA_TINT = new THREE.Color('#4c5463');

const DAY_CURB_TINT = new THREE.Color('#e2dfd7');
const NIGHT_CURB_TINT = new THREE.Color('#474f5c');

const DAY_SLATE_TINT = new THREE.Color('#77808a');
const NIGHT_SLATE_TINT = new THREE.Color('#2e3642');

const DAY_SUN = new THREE.Color('#fff4e0');
const NIGHT_MOON = new THREE.Color('#9ec0f2');

const DAY_HEMI_SKY = new THREE.Color('#dcebf7');
const NIGHT_HEMI_SKY = new THREE.Color('#1e2d4d');
const DAY_HEMI_GROUND = new THREE.Color('#8d9f7b');
const NIGHT_HEMI_GROUND = new THREE.Color('#101915');

const DAY_FOLIAGE_MUL = new THREE.Color('#ffffff');
const NIGHT_FOLIAGE_MUL = new THREE.Color('#5c6f69');

// ---------------------------------------------------------------------------
// Spatial Constants (Preserved Clearances with lib/townData.ts)
// ---------------------------------------------------------------------------

const PLAZA_RADIUS = 6.8;
const INNER_ROAD_IN = 6.9;
const INNER_ROAD_OUT = 10.2;
const OUTER_ROAD_IN = 16.5;
const OUTER_ROAD_OUT = 18.8;

const RADIAL_STREET_ANGLES = [-1.12, -2.02, -0.26, 0.52, 2.62, -2.88];
const CROSSWALK_ANGLES = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];

// Diagonal plaza corners — keeps Neo at [0,0,1.8] & NEO_FOCUS_CAMERA [1.15,2.25,5.15] wide open
const PLAZA_LAMP_ANGLES = [
  Math.PI * 0.25,
  Math.PI * 0.75,
  Math.PI * 1.25,
  Math.PI * 1.75,
];

// ---------------------------------------------------------------------------
// Pure Helpers: Deterministic Seeded PRNG, Valley Height & Clearances
// ---------------------------------------------------------------------------

function bumpProps(t: { bumpMap?: THREE.CanvasTexture }, scale: number) {
  return t.bumpMap ? { bumpMap: t.bumpMap, bumpScale: scale } : {};
}

function prepForMerge(
  source: THREE.BufferGeometry,
  matrix?: THREE.Matrix4,
  colorHex?: string
): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();

  const posCount = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }

  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }

  if (colorHex) {
    const c = new THREE.Color(colorHex);
    const colors = new Float32Array(posCount * 3);
    for (let i = 0; i < posCount; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  return g;
}

function mergePrepared(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) {
    throw new Error('Failed to merge tree geometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Continuous rolling parkland elevation around the town valley (flat inside r <= 37).
 */
function getHillHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= 37) return -0.025;
  const theta = Math.atan2(z, x);
  const ramp = smoothstep(37, 62, r);
  const outerDrop = 1 - 0.18 * smoothstep(78, 96, r);
  const ridge =
    Math.sin(theta * 3 + 0.45) * 0.42 +
    Math.cos(theta * 5 - 1.1) * 0.28 +
    Math.sin(theta * 2 + r * 0.09) * 0.3 +
    Math.cos(r * 0.16 - theta * 4) * 0.16;
  return -0.025 + ramp * outerDrop * Math.max(0.25, 3.8 + ridge * 3.1);
}

/**
 * Ensures placed foliage/props never clip into any of the 16 buildings or sightlines.
 */
function isClearOfBuildings(x: number, z: number, minPad = 4.2): boolean {
  for (let i = 0; i < TOWN_BUILDINGS.length; i++) {
    const b = TOWN_BUILDINGS[i];
    const dx = x - b.position[0];
    const dz = z - b.position[2];
    if (dx * dx + dz * dz < minPad * minPad) return false;
  }
  return true;
}

function isClearOfRadialStreets(x: number, z: number, halfWidth = 2.0): boolean {
  const r = Math.hypot(x, z);
  if (r < 9.5 || r > 19.6) return true;
  const a = Math.atan2(z, x);
  for (let i = 0; i < RADIAL_STREET_ANGLES.length; i++) {
    let diff = Math.abs(a - RADIAL_STREET_ANGLES[i]);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    const perpDist = Math.sin(diff) * r;
    if (diff < Math.PI / 2 && perpDist < halfWidth) return false;
  }
  return true;
}

function normalizeAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r;
}

/**
 * Builds continuous solid arc segments with gaps skipped for radial streets / aprons.
 */
function computeOpenArcs(
  gaps: Array<{ center: number; halfSpan: number }>
): Array<[number, number]> {
  const intervals: Array<[number, number]> = [];
  for (const g of gaps) {
    const c = normalizeAngle(g.center);
    const s = c - g.halfSpan;
    const e = c + g.halfSpan;
    if (s < 0) {
      intervals.push([0, e]);
      intervals.push([s + Math.PI * 2, Math.PI * 2]);
    } else if (e > Math.PI * 2) {
      intervals.push([s, Math.PI * 2]);
      intervals.push([0, e - Math.PI * 2]);
    } else {
      intervals.push([s, e]);
    }
  }
  intervals.sort((a, b) => a[0] - b[0]);

  // Merge overlapping gaps
  const merged: Array<[number, number]> = [];
  for (const seg of intervals) {
    if (merged.length === 0 || seg[0] > merged[merged.length - 1][1]) {
      merged.push([seg[0], seg[1]]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], seg[1]);
    }
  }

  if (merged.length === 0) return [[0, Math.PI * 2]];

  const open: Array<[number, number]> = [];
  let cursor = 0;
  for (const [gs, ge] of merged) {
    if (gs > cursor + 0.005) open.push([cursor, gs]);
    cursor = Math.max(cursor, ge);
  }
  if (cursor < Math.PI * 2 - 0.005) open.push([cursor, Math.PI * 2]);
  return open;
}

/**
 * Builds a beveled raised concrete curb arc geometry in XZ plane sitting on y=0.
 */
function createBeveledArcGeometry(
  innerR: number,
  outerR: number,
  height: number,
  bevel: number,
  startAngle: number,
  endAngle: number,
  uvRepeatPerMeter = 0.65
): THREE.BufferGeometry {
  const span = endAngle - startAngle;
  const midR = (innerR + outerR) * 0.5;
  const segs = Math.max(4, Math.min(32, Math.ceil((span * midR) / 1.45)));
  const bIn = innerR + bevel;
  const bOut = outerR - bevel;

  // Profile around cross-section (inner-bot -> inner-top -> outer-top -> outer-bot)
  const profile: Array<[number, number, number]> = [
    [innerR, 0, 0],
    [bIn, height, 0.25],
    [bOut, height, 0.75],
    [outerR, 0, 1.0],
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = profile.length;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = startAngle + t * span;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const u = t * span * midR * uvRepeatPerMeter;

    for (let j = 0; j < cols; j++) {
      const [pr, py, pv] = profile[j];
      positions.push(ca * pr, py, sa * pr);
      uvs.push(u, pv);
    }
  }

  for (let i = 0; i < segs; i++) {
    const row0 = i * cols;
    const row1 = (i + 1) * cols;
    for (let j = 0; j < cols - 1; j++) {
      const a = row0 + j;
      const b = row1 + j;
      const c = row1 + j + 1;
      const d = row0 + j + 1;
      // (+theta) x (+r) = +Y upward normal in right-handed XZ plane
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // End caps when arc is partial
  if (span < Math.PI * 2 - 0.01) {
    const addCap = (angle: number, flip: boolean) => {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const base = positions.length / 3;
      for (let j = 0; j < cols; j++) {
        const [pr, py] = profile[j];
        positions.push(ca * pr, py, sa * pr);
        uvs.push(j / (cols - 1), py / Math.max(height, 0.01));
      }
      if (flip) {
        indices.push(base, base + 1, base + 2);
        indices.push(base, base + 2, base + 3);
      } else {
        indices.push(base, base + 2, base + 1);
        indices.push(base, base + 3, base + 2);
      }
    };
    addCap(startAngle, true);
    addCap(endAngle, false);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organic irregular foliage cluster mesh (never a smooth sphere!).
 */
function createOrganicFoliageGeometry(
  detail: number,
  seed: number,
  squashY = 0.84,
  wobble = 0.2
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = Math.sin(v.x * 3.1 + seed) * Math.cos(v.z * 2.8 - seed * 0.7);
    const n2 = Math.sin(v.y * 4.2 + v.x * 2.1 + seed * 1.3);
    const n3 = Math.cos(v.z * 5.0 - v.y * 3.3 + seed * 0.4);
    const disp = 1 + (n1 * 0.5 + n2 * 0.32 + n3 * 0.18) * wobble;
    v.multiplyScalar(disp);
    v.y *= squashY;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a slightly organic ruffled foliage tier for layered cypress/cedar trees.
 */
function createCypressTierGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.42, 1.0, 1.0, 7, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const angle = Math.atan2(v.z, v.x);
    const r = Math.hypot(v.x, v.z);
    if (r > 0.05) {
      const ruffle =
        1 +
        Math.sin(angle * 5 + seed) * 0.14 +
        Math.cos(angle * 7 - seed * 1.2) * 0.09 +
        (v.y < 0 ? 0.08 : -0.04);
      v.x *= ruffle;
      v.z *= ruffle;
      v.y += Math.sin(angle * 4 + seed * 0.7) * 0.08;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a continuous rolling parkland valley ring around the town (r = 35..96).
 */
function createParklandTerrainGeometry(): THREE.BufferGeometry {
  const innerR = 35;
  const outerR = 96;
  const radialSegs = 8;
  const angularSegs = 36;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= radialSegs; ir++) {
    const tr = ir / radialSegs;
    const r = innerR + (outerR - innerR) * tr;
    for (let ia = 0; ia <= angularSegs; ia++) {
      const ta = ia / angularSegs;
      const a = ta * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getHillHeight(x, z);
      positions.push(x, y, z);
      uvs.push(x * 0.09, z * 0.09);
    }
  }

  const stride = angularSegs + 1;
  for (let ir = 0; ir < radialSegs; ir++) {
    for (let ia = 0; ia < angularSegs; ia++) {
      const a = ir * stride + ia;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Data Specifications: Trees, Lamps, Benches, Planters, Cars, Clouds
// ---------------------------------------------------------------------------

type TreeStyle = 'oak' | 'jacaranda' | 'cypress';

interface TreeSpec {
  pos: [number, number, number];
  scale: number;
  rotY: number;
  style: TreeStyle;
  phase: number;
  swayAmp: number;
  distant?: boolean;
}

const OAK_GREENS = ['#3a5f3b', '#4a7344', '#58814a', '#2f4f32'];
const JACARANDA_TONES = ['#8b7fa6', '#9b91b8', '#a99fc2', '#526f4c'];
const CYPRESS_TONES = ['#2f4d33', '#3b5d3c', '#486c44'];

function buildTreeList(): TreeSpec[] {
  const rng = seededRand(20261230);
  const trees: TreeSpec[] = [];

  // 4 manicured ornamental trees in the central plaza corners (clear of planters, lamps & Neo sightline!)
  const plazaSpots: Array<[number, number, number]> = [
    [-5.25, -3.75, 0.72],
    [5.25, -3.75, 0.76],
    [-5.25, 3.75, 0.68],
    [5.25, 3.75, 0.7],
  ];
  plazaSpots.forEach(([x, z, scale], i) => {
    trees.push({
      pos: [x, 0.032, z],
      scale,
      rotY: rng() * Math.PI * 2,
      style: i === 1 ? 'jacaranda' : 'oak',
      phase: i * 1.45,
      swayAmp: 0.015,
    });
  });

  // 32 main outer park belt & green-pocket trees
  let placed = 0;
  for (let i = 0; i < 40 && placed < 28; i++) {
    const angle = (i / 32) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const radius = i % 3 === 0 ? 29.4 + rng() * 1.8 : i % 2 === 0 ? 32.8 + rng() * 2.2 : 36.4 + rng() * 3.2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isClearOfBuildings(x, z, 4.6)) continue;

    const rStyle = i % 7 === 2 ? 'jacaranda' : i % 3 === 0 ? 'cypress' : 'oak';
    trees.push({
      pos: [x, getHillHeight(x, z) + 0.02, z],
      scale: 0.94 + rng() * 0.42,
      rotY: rng() * Math.PI * 2,
      style: rStyle,
      phase: rng() * Math.PI * 2,
      swayAmp: 0.016 + rng() * 0.01,
    });
    placed++;
  }

  // 4 carefully verified lawn pocket trees between inner & outer rings (clear of buildings & radial roads)
  const pocketCandidates: Array<[number, number, TreeStyle, number]> = [
    [-7.8, -14.2, 'cypress', 0.85],
    [7.8, -14.2, 'cypress', 0.88],
    [-14.6, -5.0, 'oak', 0.78],
    [14.6, -5.0, 'oak', 0.8],
  ];
  for (const [x, z, style, scale] of pocketCandidates) {
    if (isClearOfBuildings(x, z, 4.4) && isClearOfRadialStreets(x, z, 2.15)) {
      trees.push({
        pos: [x, 0, z],
        scale,
        rotY: rng() * Math.PI * 2,
        style,
        phase: rng() * Math.PI * 2,
        swayAmp: 0.014,
      });
    }
  }

  // 24 distant parkland hillside cluster trees for continuous valley depth
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const radius = 43.5 + rng() * 14.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const style: TreeStyle = i % 5 === 0 ? 'jacaranda' : i % 3 === 0 ? 'cypress' : 'oak';
    trees.push({
      pos: [x, getHillHeight(x, z) - 0.08, z],
      scale: 1.15 + rng() * 0.55,
      rotY: rng() * Math.PI * 2,
      style,
      phase: rng() * Math.PI * 2,
      swayAmp: 0.012,
      distant: true,
    });
  }

  return trees;
}

const TREES: TreeSpec[] = buildTreeList();

// Streetlamps: 4 diagonal plaza corners + 6 outer radial avenue junctions
const LAMP_SPECS: Array<{ pos: [number, number, number]; rotY: number }> = [
  ...PLAZA_LAMP_ANGLES.map((a) => ({
    pos: [Math.cos(a) * 6.26, 0.032, Math.sin(a) * 6.26] as [number, number, number],
    rotY: -a + Math.PI, // arm curves gently inward over the plaza rim
  })),
  ...RADIAL_STREET_ANGLES.map((a) => ({
    pos: [Math.cos(a) * 19.35, 0, Math.sin(a) * 19.35] as [number, number, number],
    rotY: -a + Math.PI, // arm reaches inward toward outer loop road
  })),
];

// 4 Cozy slatted park benches facing the central plaza (clear of lamps, planters, Neo!)
const BENCHES: Array<{ pos: [number, number, number]; rotY: number }> = [
  { pos: [-3.4, 0.032, -3.4], rotY: Math.PI * 0.25 },
  { pos: [3.4, 0.032, -3.4], rotY: -Math.PI * 0.25 },
  { pos: [-4.95, 0.032, 0.48], rotY: Math.PI * 0.5 },
  { pos: [4.95, 0.032, 0.48], rotY: -Math.PI * 0.5 },
];

// 4 Curved low stone planter beds nestled in diagonal plaza edges (clear of lamps & Neo sightline)
const PLANTER_ANGLES = [0.42, 2.72, -2.72, -0.42];

// 6 Sculpted miniature cars parked cleanly tangent along inner & outer curbs
const MINI_CARS: Array<{ pos: [number, number, number]; rotY: number; color: string }> = [
  { pos: [Math.cos(1.04) * 9.45, 0.012, Math.sin(1.04) * 9.45], rotY: -1.04, color: '#3f5d78' },
  { pos: [Math.cos(2.08) * 9.45, 0.012, Math.sin(2.08) * 9.45], rotY: -2.08, color: '#2f4f42' },
  { pos: [Math.cos(-2.45) * 9.45, 0.012, Math.sin(-2.45) * 9.45], rotY: 2.45, color: '#b8bec4' },
  { pos: [Math.cos(-0.68) * 17.95, 0.012, Math.sin(-0.68) * 17.95], rotY: 0.68 + Math.PI, color: '#9c4c38' },
  { pos: [Math.cos(-2.46) * 17.95, 0.012, Math.sin(-2.46) * 17.95], rotY: 2.46, color: '#e6e2d9' },
  { pos: [Math.cos(0.14) * 17.95, 0.012, Math.sin(0.14) * 17.95], rotY: -0.14 + Math.PI, color: '#3b4048' },
];

interface CloudSpec {
  baseX: number;
  baseZ: number;
  height: number;
  scale: number;
  speed: number;
  puffs: Array<[number, number, number, number]>;
}

// Kept high (y = 40..48) in the upper background sky (z = -18..-58) so clouds
// frame the horizon and distant hills without ever clipping TOWN_OVERVIEW_CAMERA.
const CLOUDS: CloudSpec[] = [
  {
    baseX: -48,
    baseZ: -26,
    height: 41.5,
    scale: 1.15,
    speed: 0.65,
    puffs: [
      [0, 0, 0, 2.5],
      [-2.1, -0.3, 0.4, 1.9],
      [2.2, -0.25, -0.3, 2.0],
      [-0.8, 0.9, -0.2, 1.75],
      [1.0, 0.75, 0.5, 1.6],
    ],
  },
  {
    baseX: -26,
    baseZ: -44,
    height: 45,
    scale: 1.35,
    speed: 0.5,
    puffs: [
      [0, 0, 0, 2.8],
      [-2.5, -0.4, 0.2, 2.1],
      [2.4, -0.3, 0.3, 2.2],
      [0.4, 1.0, -0.2, 1.95],
      [-1.3, 0.65, -0.5, 1.6],
    ],
  },
  {
    baseX: -8,
    baseZ: -20,
    height: 40.5,
    scale: 0.98,
    speed: 0.72,
    puffs: [
      [0, 0, 0, 2.2],
      [-1.8, -0.3, 0.1, 1.65],
      [1.8, -0.25, -0.2, 1.75],
      [0.2, 0.8, 0.2, 1.55],
    ],
  },
  {
    baseX: 14,
    baseZ: -56,
    height: 47.5,
    scale: 1.45,
    speed: 0.44,
    puffs: [
      [0, 0, 0, 2.9],
      [-2.6, -0.35, 0.5, 2.2],
      [2.7, -0.4, -0.3, 2.1],
      [-1.0, 1.05, 0.1, 1.9],
      [1.3, 0.85, 0.4, 1.75],
      [3.8, -0.6, 0.1, 1.5],
    ],
  },
  {
    baseX: 34,
    baseZ: -32,
    height: 43,
    scale: 1.1,
    speed: 0.6,
    puffs: [
      [0, 0, 0, 2.4],
      [-2.0, -0.2, -0.3, 1.8],
      [2.1, -0.3, 0.3, 1.9],
      [-0.5, 0.85, 0.2, 1.6],
      [1.2, 0.6, -0.4, 1.45],
    ],
  },
  {
    baseX: 54,
    baseZ: -48,
    height: 46,
    scale: 1.25,
    speed: 0.52,
    puffs: [
      [0, 0, 0, 2.6],
      [-2.3, -0.35, 0.2, 1.95],
      [2.3, -0.25, -0.2, 2.05],
      [0.6, 0.9, 0.3, 1.8],
      [-1.1, 0.7, -0.3, 1.6],
    ],
  },
  {
    baseX: -62,
    baseZ: -38,
    height: 44,
    scale: 0.95,
    speed: 0.68,
    puffs: [
      [0, 0, 0, 2.0],
      [-1.6, -0.25, 0.2, 1.5],
      [1.7, -0.25, -0.1, 1.6],
      [0.1, 0.75, 0.1, 1.4],
    ],
  },
  {
    baseX: 2,
    baseZ: -52,
    height: 46.5,
    scale: 1.38,
    speed: 0.48,
    puffs: [
      [0, 0, 0, 2.7],
      [-2.4, -0.4, -0.3, 2.0],
      [2.5, -0.35, 0.4, 2.1],
      [-0.8, 0.95, 0.2, 1.85],
      [1.1, 0.75, -0.3, 1.65],
    ],
  },
];

// ---------------------------------------------------------------------------
// Custom Gradient Sky Dome Shader
// ---------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uNight;
  uniform vec3 uSunDir;
  varying vec3 vWorldDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    float grad = pow(h, 0.62);

    vec3 dayHoriz = vec3(0.867, 0.910, 0.941); // #dde8f0
    vec3 dayMid   = vec3(0.706, 0.816, 0.918); // soft mid sky
    vec3 dayTop   = vec3(0.545, 0.722, 0.878); // #8bb8e0
    vec3 daySky   = mix(dayHoriz, mix(dayMid, dayTop, smoothstep(0.18, 0.92, h)), grad);

    vec3 nightHoriz = vec3(0.075, 0.110, 0.192); // #131c31
    vec3 nightMid   = vec3(0.047, 0.078, 0.149);
    vec3 nightTop   = vec3(0.027, 0.047, 0.094); // #070c18
    vec3 nightSky   = mix(nightHoriz, mix(nightMid, nightTop, smoothstep(0.18, 0.9, h)), grad);

    vec3 col = mix(daySky, nightSky, uNight);

    // Subtle warm sun glow (day) / cool moon glow (night)
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.94, 0.82) * pow(sunDot, 16.0) * 0.24 * (1.0 - uNight);
    col += vec3(0.58, 0.73, 0.95) * pow(sunDot, 22.0) * 0.14 * uNight;

    // Gentle crisp night stars above horizon
    if (uNight > 0.05 && dir.y > 0.08) {
      vec3 cell = floor(dir * 220.0);
      float s = hash(cell);
      if (s > 0.9945) {
        float fade = smoothstep(0.08, 0.38, dir.y);
        float bright = (s - 0.9945) / 0.0055;
        col += vec3(0.85, 0.91, 1.0) * bright * fade * uNight * 0.85;
      }
    }

    // Soft below-horizon blend
    float below = smoothstep(-0.08, 0.02, dir.y);
    vec3 groundFog = mix(dayHoriz, nightHoriz, uNight);
    col = mix(groundFog, col, below);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// Sub-Components: Shared Asset Bundles
// ---------------------------------------------------------------------------

interface SharedAssets {
  barkMat: THREE.MeshLambertMaterial;
  oakFoliageMat: THREE.MeshLambertMaterial;
  jacarandaFoliageMat: THREE.MeshLambertMaterial;
  cypressFoliageMat: THREE.MeshLambertMaterial;
  shrubMat: THREE.MeshLambertMaterial;
  soilMat: THREE.MeshLambertMaterial;
  woodMat: THREE.MeshLambertMaterial;
  castIronMat: THREE.MeshLambertMaterial;
  lanternGlassMat: THREE.MeshPhongMaterial;
  lampFilamentMat: THREE.MeshLambertMaterial;
  tireMat: THREE.MeshLambertMaterial;
  alloyMat: THREE.MeshPhongMaterial;
  carGlassMat: THREE.MeshPhongMaterial;
  headlightMat: THREE.MeshLambertMaterial;
  taillightMat: THREE.MeshLambertMaterial;
  bloomMats: Record<string, THREE.MeshLambertMaterial>;
  puffGeos: THREE.BufferGeometry[];
  treeGeos: Record<TreeStyle, { bark: THREE.BufferGeometry; foliage: THREE.BufferGeometry }>;
  lampBaseGeo: THREE.LatheGeometry;
  lampArmGeo: THREE.TubeGeometry;
  lampCapGeo: THREE.ConeGeometry;
  carBodyGeo: THREE.ExtrudeGeometry;
  carCabinGeo: THREE.ExtrudeGeometry;
}

// ---------------------------------------------------------------------------
// Instanced Realistic Forest (60 Trees → 6 Draw Calls: 3 Bark + 3 Foliage!)
// ---------------------------------------------------------------------------

const BROADLEAF_PUFFS: Array<[number, number, number, number, number, number]> = [
  // [x, y, z, scale, matIdx, geoIdx]
  [0.0, 2.02, 0.0, 0.72, 1, 0],
  [0.48, 1.82, 0.28, 0.56, 2, 1],
  [-0.5, 1.88, 0.24, 0.58, 0, 2],
  [0.24, 1.78, -0.52, 0.54, 0, 1],
  [-0.28, 1.84, -0.46, 0.55, 1, 0],
  [0.68, 1.62, -0.1, 0.44, 3, 2],
  [-0.66, 1.64, -0.18, 0.46, 2, 1],
  [0.12, 2.38, 0.14, 0.49, 2, 0],
  [-0.2, 2.32, -0.14, 0.46, 1, 2],
  [0.34, 2.18, -0.26, 0.4, 3, 1],
  [-0.3, 1.56, 0.48, 0.42, 3, 0],
];

const BRANCH_DIRS: Array<[number, number, number]> = [
  [0.22, 0, 0.35],
  [0.26, 2.1, -0.28],
  [0.24, 4.15, 0.3],
  [0.18, 5.2, -0.22],
];

const CYPRESS_TIER_SPECS: Array<{ y: number; s: number; sx: number; sz: number; r: number; m: number }> = [
  { y: 0.42 + 0.65, s: 0.92, sx: 1.0, sz: 0.96, r: 0.2, m: 0 },
  { y: 0.98 + 0.65, s: 0.8, sx: 0.94, sz: 1.02, r: 1.1, m: 1 },
  { y: 1.48 + 0.65, s: 0.68, sx: 1.02, sz: 0.95, r: 2.3, m: 2 },
  { y: 1.94 + 0.65, s: 0.55, sx: 0.95, sz: 1.0, r: 3.4, m: 1 },
  { y: 2.36 + 0.65, s: 0.42, sx: 1.0, sz: 0.96, r: 4.2, m: 2 },
  { y: 2.7 + 0.65, s: 0.28, sx: 0.95, sz: 0.95, r: 5.1, m: 0 },
];

const TREE_SPECIES_LIST: readonly TreeStyle[] = ['oak', 'jacaranda', 'cypress'];

const TREES_BY_SPECIES: Record<TreeStyle, TreeSpec[]> = {
  oak: TREES.filter((t) => t.style === 'oak'),
  jacaranda: TREES.filter((t) => t.style === 'jacaranda'),
  cypress: TREES.filter((t) => t.style === 'cypress'),
};

const InstancedForest = React.memo(function InstancedForest({
  assets,
  foliageRefs,
}: {
  assets: SharedAssets;
  foliageRefs: React.MutableRefObject<Record<TreeStyle, THREE.InstancedMesh | null>>;
}) {
  const barkRefs = useRef<Record<TreeStyle, THREE.InstancedMesh | null>>({
    oak: null,
    jacaranda: null,
    cypress: null,
  });

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    for (const style of TREE_SPECIES_LIST) {
      const specs = TREES_BY_SPECIES[style];
      const barkMesh = barkRefs.current[style];
      const foliageMesh = foliageRefs.current[style];
      if (!barkMesh || !foliageMesh) continue;

      for (let i = 0; i < specs.length; i++) {
        const tree = specs[i];
        dummy.position.set(tree.pos[0], tree.pos[1], tree.pos[2]);
        dummy.rotation.set(0, tree.rotY, 0);
        dummy.scale.setScalar(tree.scale);
        dummy.updateMatrix();
        barkMesh.setMatrixAt(i, dummy.matrix);
        foliageMesh.setMatrixAt(i, dummy.matrix);
      }
      barkMesh.instanceMatrix.needsUpdate = true;
      foliageMesh.instanceMatrix.needsUpdate = true;
      barkMesh.computeBoundingSphere();
      foliageMesh.computeBoundingSphere();
    }
  }, [foliageRefs]);

  const foliageMats: Record<TreeStyle, THREE.MeshLambertMaterial> = {
    oak: assets.oakFoliageMat,
    jacaranda: assets.jacarandaFoliageMat,
    cypress: assets.cypressFoliageMat,
  };

  return (
    <group name="instanced-forest">
      {TREE_SPECIES_LIST.map((style) => {
        const count = TREES_BY_SPECIES[style].length;
        if (count === 0) return null;
        return (
          <React.Fragment key={style}>
            <instancedMesh
              ref={(el) => {
                barkRefs.current[style] = el;
              }}
              args={[assets.treeGeos[style].bark, assets.barkMat, count]}
              castShadow
              receiveShadow
            />
            <instancedMesh
              ref={(el) => {
                foliageRefs.current[style] = el;
              }}
              args={[assets.treeGeos[style].foliage, foliageMats[style], count]}
              castShadow
              receiveShadow
            />
          </React.Fragment>
        );
      })}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Cast-Iron Gooseneck Streetlamp with Warm Glass Lantern
// ---------------------------------------------------------------------------

const StreetLamp = React.memo(function StreetLamp({
  pos,
  rotY,
  assets,
}: {
  pos: [number, number, number];
  rotY: number;
  assets: SharedAssets;
}) {
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Fluted pedestal base */}
      <mesh geometry={assets.lampBaseGeo} material={assets.castIronMat} castShadow receiveShadow />

      {/* Tapered cast-iron pole */}
      <mesh position={[0, 1.62, 0]} material={assets.castIronMat} castShadow receiveShadow>
        <cylinderGeometry args={[0.042, 0.068, 2.38, 8]} />
      </mesh>
      {/* Mid decorative collar */}
      <mesh position={[0, 1.95, 0]} material={assets.castIronMat} castShadow receiveShadow>
        <torusGeometry args={[0.066, 0.018, 6, 8]} />
      </mesh>

      {/* Curved gooseneck lantern arm extending forward along +X */}
      <mesh geometry={assets.lampArmGeo} material={assets.castIronMat} castShadow receiveShadow />

      {/* Hanging lantern housing at arm tip [0.56, 2.98, 0] */}
      <group position={[0.56, 2.92, 0]}>
        <mesh position={[0, 0.14, 0]} geometry={assets.lampCapGeo} material={assets.castIronMat} castShadow receiveShadow />
        {/* Glass lantern body */}
        <mesh position={[0, -0.02, 0]} material={assets.lanternGlassMat}>
          <cylinderGeometry args={[0.105, 0.082, 0.23, 6]} />
        </mesh>
        {/* Warm glowing filament bulb core */}
        <mesh position={[0, -0.01, 0]} material={assets.lampFilamentMat}>
          <sphereGeometry args={[0.062, 6, 6]} />
        </mesh>
        {/* Bottom finial cup */}
        <mesh position={[0, -0.15, 0]} material={assets.castIronMat} castShadow receiveShadow>
          <coneGeometry args={[0.082, 0.08, 6]} />
        </mesh>
        {/* 4 slim lantern ribs */}
        {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((a, i) => (
          <mesh
            key={i}
            position={[Math.cos(a) * 0.098, -0.02, Math.sin(a) * 0.098]}
            material={assets.castIronMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.012, 0.24, 0.012]} />
          </mesh>
        ))}
      </group>
    </group>
  );
});

// ---------------------------------------------------------------------------
// Slatted Cedar & Wrought-Iron Park Bench
// ---------------------------------------------------------------------------

const ParkBench = React.memo(function ParkBench({
  pos,
  rotY,
  assets,
}: {
  pos: [number, number, number];
  rotY: number;
  assets: SharedAssets;
}) {
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Scrolled wrought-iron side frames */}
      {[-0.62, 0.62].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          {/* Front & rear legs */}
          <mesh position={[0, 0.19, 0.16]} rotation={[-0.08, 0, 0]} material={assets.castIronMat} castShadow receiveShadow>
            <boxGeometry args={[0.048, 0.39, 0.048]} />
          </mesh>
          <mesh position={[0, 0.35, -0.18]} rotation={[0.14, 0, 0]} material={assets.castIronMat} castShadow receiveShadow>
            <boxGeometry args={[0.048, 0.72, 0.048]} />
          </mesh>
          {/* Seat cross-bar */}
          <mesh position={[0, 0.36, -0.01]} material={assets.castIronMat} castShadow receiveShadow>
            <boxGeometry args={[0.045, 0.042, 0.42]} />
          </mesh>
          {/* Curved armrest loop */}
          <mesh position={[0, 0.52, 0.01]} rotation={[0, Math.PI / 2, 0]} material={assets.castIronMat} castShadow receiveShadow>
            <torusGeometry args={[0.16, 0.018, 6, 8, Math.PI]} />
          </mesh>
          {/* Decorative scroll curl beneath seat */}
          <mesh position={[0, 0.21, 0.0]} rotation={[0, Math.PI / 2, 0]} material={assets.castIronMat} castShadow receiveShadow>
            <torusGeometry args={[0.095, 0.012, 6, 8]} />
          </mesh>
        </group>
      ))}
      {/* Under-seat steel tie bar */}
      <mesh position={[0, 0.22, -0.02]} material={assets.castIronMat} castShadow receiveShadow>
        <boxGeometry args={[1.24, 0.028, 0.028]} />
      </mesh>

      {/* 3 Individual cedar seat slats */}
      {[-0.09, 0.03, 0.15].map((z, i) => (
        <mesh key={`s-${i}`} position={[0, 0.395, z]} material={assets.woodMat} receiveShadow>
          <boxGeometry args={[1.44, 0.034, 0.1]} />
        </mesh>
      ))}
      {/* 2 Individual angled cedar backrest slats */}
      {[
        [0.56, -0.185],
        [0.68, -0.215],
      ].map(([y, z], i) => (
        <mesh
          key={`b-${i}`}
          position={[0, y, z]}
          rotation={[0.24, 0, 0]}
          material={assets.woodMat}
          receiveShadow
        >
          <boxGeometry args={[1.44, 0.1, 0.032]} />
        </mesh>
      ))}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Curved Low Stone Plaza Planter Bed with Shrubs & Warm Blooms
// ---------------------------------------------------------------------------

const BLOOM_COLORS = ['#efe6d8', '#d9b5ac', '#b6a8c4', '#f2e8cf'];

const CurvedPlanter = React.memo(function CurvedPlanter({
  angle,
  wallGeo,
  soilGeo,
  wallMat,
  assets,
}: {
  angle: number;
  wallGeo: THREE.BufferGeometry;
  soilGeo: THREE.BufferGeometry;
  wallMat: THREE.MeshLambertMaterial;
  assets: SharedAssets;
}) {
  const bushes = useMemo(() => {
    const rng = seededRand(Math.round(angle * 1000 + 5000));
    const list: Array<{ x: number; z: number; s: number; gIdx: number; bloom?: string }> = [];
    for (let i = -3; i <= 3; i++) {
      const a = angle + i * 0.044;
      const r = 5.44 + (rng() - 0.5) * 0.1;
      list.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        s: 0.22 + rng() * 0.09,
        gIdx: Math.abs(i) % assets.puffGeos.length,
        bloom: rng() > 0.35 ? BLOOM_COLORS[Math.floor(rng() * BLOOM_COLORS.length)] : undefined,
      });
    }
    return list;
  }, [angle, assets.puffGeos.length]);

  return (
    <group>
      <mesh geometry={wallGeo} material={wallMat} castShadow receiveShadow />
      <mesh geometry={soilGeo} material={assets.soilMat} receiveShadow />
      {bushes.map((b, i) => (
        <group key={i} position={[b.x, 0.27, b.z]}>
          <mesh
            geometry={assets.puffGeos[b.gIdx]}
            material={assets.shrubMat}
            scale={[b.s * 1.15, b.s * 0.72, b.s * 1.1]}
            rotation={[0, i * 1.1, 0]}
            receiveShadow
          />
          {b.bloom && (
            <>
              <mesh position={[b.s * 0.45, b.s * 0.48, b.s * 0.2]} material={assets.bloomMats[b.bloom]}>
                <dodecahedronGeometry args={[0.048, 0]} />
              </mesh>
              <mesh position={[-b.s * 0.35, b.s * 0.52, -b.s * 0.28]} material={assets.bloomMats[b.bloom]}>
                <dodecahedronGeometry args={[0.04, 0]} />
              </mesh>
            </>
          )}
        </group>
      ))}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Sculpted Clearcoat Miniature Sedan / Hatchback Car
// ---------------------------------------------------------------------------

const MiniatureCar = React.memo(function MiniatureCar({
  pos,
  rotY,
  color,
  assets,
}: {
  pos: [number, number, number];
  rotY: number;
  color: string;
  assets: SharedAssets;
}) {
  const paintMat = useMemo(
    () =>
      new THREE.MeshPhongMaterial({
        color,
        shininess: 95,
        specular: '#e2e8f0',
      }),
    [color]
  );

  useEffect(() => {
    return () => {
      paintMat.dispose();
    };
  }, [paintMat]);

  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Sculpted lower sedan/hatchback body rotated to face +Z */}
      <mesh
        geometry={assets.carBodyGeo}
        material={paintMat}
        rotation={[0, -Math.PI / 2, 0]}
        position={[0, 0.13, 0]}
        castShadow
        receiveShadow
      />

      {/* Dark lower rocker trim / sill */}
      <mesh position={[0, 0.15, 0]} material={assets.tireMat}>
        <boxGeometry args={[0.88, 0.055, 1.72]} />
      </mesh>

      {/* Sloping tinted glass cabin greenhouse */}
      <mesh
        geometry={assets.carCabinGeo}
        material={assets.carGlassMat}
        rotation={[0, -Math.PI / 2, 0]}
        position={[0, 0.39, 0]}
      />

      {/* Painted body-color roof panel cap */}
      <mesh position={[0, 0.655, -0.14]} material={paintMat} castShadow receiveShadow>
        <boxGeometry args={[0.72, 0.042, 0.72]} />
      </mesh>

      {/* Side wing mirrors */}
      {[-0.45, 0.45].map((x, i) => (
        <mesh key={i} position={[x, 0.43, 0.28]} material={paintMat} castShadow receiveShadow>
          <boxGeometry args={[0.09, 0.055, 0.07]} />
        </mesh>
      ))}

      {/* Front & rear bumpers + grille */}
      <mesh position={[0, 0.18, 0.89]} material={assets.tireMat}>
        <boxGeometry args={[0.86, 0.09, 0.07]} />
      </mesh>
      <mesh position={[0, 0.27, 0.895]} material={assets.alloyMat}>
        <boxGeometry args={[0.38, 0.08, 0.03]} />
      </mesh>
      <mesh position={[0, 0.19, -0.89]} material={assets.tireMat}>
        <boxGeometry args={[0.86, 0.1, 0.07]} />
      </mesh>

      {/* Headlights */}
      {[-0.29, 0.29].map((x) => (
        <mesh key={`h-${x}`} position={[x, 0.31, 0.885]} material={assets.headlightMat}>
          <boxGeometry args={[0.15, 0.065, 0.03]} />
        </mesh>
      ))}

      {/* Red Taillights */}
      {[-0.3, 0.3].map((x) => (
        <mesh key={`t-${x}`} position={[x, 0.33, -0.885]} material={assets.taillightMat}>
          <boxGeometry args={[0.16, 0.058, 0.03]} />
        </mesh>
      ))}

      {/* 4 Rubber tires with metallic alloy hubcaps */}
      {[
        [-0.43, -0.54],
        [0.43, -0.54],
        [-0.43, 0.54],
        [0.43, 0.54],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.145, z]} rotation={[0, 0, Math.PI / 2]}>
          <mesh material={assets.tireMat}>
            <cylinderGeometry args={[0.145, 0.145, 0.115, 8]} />
          </mesh>
          <mesh position={[0, x > 0 ? 0.058 : -0.058, 0]} material={assets.alloyMat}>
            <cylinderGeometry args={[0.088, 0.088, 0.015, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Main TownEnvironment Component
// ---------------------------------------------------------------------------

export function TownEnvironment({ isNight, active }: TownEnvironmentProps) {
  const { scene } = useThree();

  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const nightPlazaLightRef = useRef<THREE.PointLight>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const bgRef = useRef<THREE.Color>(null);
  const cloudRefs = useRef<Array<THREE.Group | null>>([]);
  const staticEnvRef = useRef<THREE.Group>(null);
  const foliageRefs = useRef<Record<TreeStyle, THREE.InstancedMesh | null>>({
    oak: null,
    jacaranda: null,
    cypress: null,
  });
  const nightFactorRef = useRef(isNight ? 1 : 0);

  // Procedural PBR Texture Sets (globally cached in lib/pbrTextures — never dispose!)
  const tex = useMemo(() => {
    return {
      grass: getPBRTextures('grassLawn', 26, 26),
      hills: getPBRTextures('grassLawn', 12, 12),
      asphaltRing: getPBRTextures('asphaltRoad', 14, 14),
      asphaltRadial: getPBRTextures('asphaltRoad', 2.4, 1.0),
      cobble: getPBRTextures('plazaCobble', 6, 6),
      curb: getPBRTextures('concreteSidewalk', 1, 1),
      bark: getPBRTextures('treeBark', 2, 3),
      foliage: getPBRTextures('leafFoliage', 2, 2),
      wood: getPBRTextures('woodCedar', 1, 1),
    };
  }, []);

  // Materials owned by this component (disposed cleanly on unmount)
  const terrainMats = useMemo(() => {
    const grass = new THREE.MeshLambertMaterial({
      map: tex.grass.map,
      ...bumpProps(tex.grass, 0.14),
      color: DAY_GRASS_TINT.clone(),
    });
    const hills = new THREE.MeshLambertMaterial({
      map: tex.hills.map,
      ...bumpProps(tex.hills, 0.22),
      color: DAY_HILL_TINT.clone(),
    });
    const roadRing = new THREE.MeshLambertMaterial({
      map: tex.asphaltRing.map,
      ...bumpProps(tex.asphaltRing, 0.06),
      color: DAY_ROAD_TINT.clone(),
    });
    const roadRadial = new THREE.MeshLambertMaterial({
      map: tex.asphaltRadial.map,
      ...bumpProps(tex.asphaltRadial, 0.05),
      color: DAY_ROAD_TINT.clone(),
    });
    const plaza = new THREE.MeshLambertMaterial({
      map: tex.cobble.map,
      ...bumpProps(tex.cobble, 0.055),
      color: DAY_PLAZA_TINT.clone(),
    });
    const curb = new THREE.MeshLambertMaterial({
      map: tex.curb.map,
      ...bumpProps(tex.curb, 0.04),
      color: DAY_CURB_TINT.clone(),
    });
    const slate = new THREE.MeshLambertMaterial({
      map: tex.curb.map,
      ...bumpProps(tex.curb, 0.03),
      color: DAY_SLATE_TINT.clone(),
    });
    const lanePaint = new THREE.MeshLambertMaterial({
      color: '#e6e4de',
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const cloud = new THREE.MeshLambertMaterial({
      color: '#f4f7fa',
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    const sky = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uNight: { value: isNight ? 1 : 0 },
        uSunDir: { value: new THREE.Vector3(24, 32, 18).normalize() },
      },
    });
    return { grass, hills, roadRing, roadRadial, plaza, curb, slate, lanePaint, cloud, sky };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tex]);

  // Shared props/foliage asset pool
  const assets = useMemo<SharedAssets>(() => {
    const barkMat = new THREE.MeshLambertMaterial({
      map: tex.bark.map,
      ...bumpProps(tex.bark, 0.09),
      color: '#cbb9a6',
    });

    const makeInstancedFoliageMat = () =>
      new THREE.MeshLambertMaterial({
        map: tex.foliage.map,
        ...bumpProps(tex.foliage, 0.08),
        vertexColors: true,
        color: DAY_FOLIAGE_MUL.clone(),
      });

    const oakFoliageMat = makeInstancedFoliageMat();
    const jacarandaFoliageMat = makeInstancedFoliageMat();
    const cypressFoliageMat = makeInstancedFoliageMat();

    const shrubMat = new THREE.MeshLambertMaterial({
      map: tex.foliage.map,
      ...bumpProps(tex.foliage, 0.08),
      color: '#466c41',
    });

    const soilMat = new THREE.MeshLambertMaterial({
      color: '#4a3a2d',
    });

    const woodMat = new THREE.MeshLambertMaterial({
      map: tex.wood.map,
      ...bumpProps(tex.wood, 0.04),
      color: '#d4b496',
    });

    const castIronMat = new THREE.MeshLambertMaterial({
      color: '#1e2630',
    });

    const lanternGlassMat = new THREE.MeshPhongMaterial({
      color: '#fff6de',
      shininess: 95,
      specular: '#e2e8f0',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });

    const lampFilamentMat = new THREE.MeshLambertMaterial({
      color: '#fff1cc',
      emissive: '#ffbe55',
      emissiveIntensity: 0.25,
      toneMapped: false,
    });

    const tireMat = new THREE.MeshLambertMaterial({
      color: '#1d2228',
    });

    const alloyMat = new THREE.MeshPhongMaterial({
      color: '#b8c0ca',
      shininess: 95,
      specular: '#e2e8f0',
    });

    const carGlassMat = new THREE.MeshPhongMaterial({
      color: '#1b2633',
      shininess: 95,
      specular: '#e2e8f0',
    });

    const headlightMat = new THREE.MeshLambertMaterial({
      color: '#fef3c7',
      emissive: '#fde68a',
      emissiveIntensity: 0.22,
      toneMapped: false,
    });

    const taillightMat = new THREE.MeshLambertMaterial({
      color: '#991b1b',
      emissive: '#ef4444',
      emissiveIntensity: 0.2,
      toneMapped: false,
    });

    const bloomMats: Record<string, THREE.MeshLambertMaterial> = {};
    for (const c of BLOOM_COLORS) {
      bloomMats[c] = new THREE.MeshLambertMaterial({ color: c });
    }

    // Tapered subtly curved tree trunk
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.05, 0.48, 0.02),
      new THREE.Vector3(-0.02, 0.98, -0.03),
      new THREE.Vector3(0.02, 1.48, 0.01),
    ]);
    const trunkGeo = new THREE.TubeGeometry(trunkCurve, 6, 0.115, 5, false);
    // Taper radius gently from base to crown
    const tp = trunkGeo.attributes.position as THREE.BufferAttribute;
    const tv = new THREE.Vector3();
    for (let i = 0; i < tp.count; i++) {
      tv.fromBufferAttribute(tp, i);
      const t = THREE.MathUtils.clamp(tv.y / 1.48, 0, 1);
      const scale = THREE.MathUtils.lerp(1.48, 0.62, t);
      const cx = THREE.MathUtils.lerp(0, 0.02, t);
      tp.setXYZ(i, cx + (tv.x - cx) * scale, tv.y, tv.z * scale);
    }
    trunkGeo.computeVertexNormals();

    // Angled curved wooden branch
    const branchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.14, 0.34, 0.06),
      new THREE.Vector3(0.28, 0.72, 0.12),
    ]);
    const branchGeo = new THREE.TubeGeometry(branchCurve, 4, 0.046, 5, false);

    const rootGeo = new THREE.ConeGeometry(0.11, 0.38, 5);

    const puffGeos = [
      createOrganicFoliageGeometry(0, 1.2, 0.82, 0.22),
      createOrganicFoliageGeometry(0, 3.7, 0.86, 0.2),
      createOrganicFoliageGeometry(0, 6.9, 0.78, 0.24),
    ];

    const cypressTiers = [
      createCypressTierGeometry(0.8),
      createCypressTierGeometry(2.5),
      createCypressTierGeometry(4.9),
    ];

    // Build merged single-draw-call bark & vertex-colored foliage geometries per species
    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scl = new THREE.Vector3();

    const makeBarkBaseParts = (withBranches: boolean): THREE.BufferGeometry[] => {
      const parts: THREE.BufferGeometry[] = [prepForMerge(trunkGeo)];
      for (const ang of [0, 1.55, 3.1, 4.7]) {
        pos.set(Math.cos(ang) * 0.12, 0.08, Math.sin(ang) * 0.12);
        euler.set(Math.sin(ang) * 0.55, -ang, -Math.cos(ang) * 0.55);
        quat.setFromEuler(euler);
        scl.set(1, 1, 1);
        mat4.compose(pos, quat, scl);
        parts.push(prepForMerge(rootGeo, mat4));
      }
      if (withBranches) {
        BRANCH_DIRS.forEach(([tilt, yaw], i) => {
          pos.set(0, 1.05 + (i % 2) * 0.12, 0);
          euler.set(tilt, yaw, (i % 2 === 0 ? 1 : -1) * 0.42);
          quat.setFromEuler(euler);
          scl.set(1, 1, 1);
          mat4.compose(pos, quat, scl);
          parts.push(prepForMerge(branchGeo, mat4));
        });
      }
      return parts;
    };

    const makeBroadleafFoliage = (paletteHex: string[]): THREE.BufferGeometry => {
      const parts = BROADLEAF_PUFFS.map(([px, py, pz, s, mIdx, gIdx], i) => {
        pos.set(px, py, pz);
        euler.set(i * 0.7, i * 1.3, i * 0.4);
        quat.setFromEuler(euler);
        scl.set(s, s, s);
        mat4.compose(pos, quat, scl);
        return prepForMerge(puffGeos[gIdx], mat4, paletteHex[mIdx % paletteHex.length]);
      });
      return mergePrepared(parts);
    };

    const cypressFoliageParts = CYPRESS_TIER_SPECS.map((tier, i) => {
      pos.set(Math.sin(tier.r) * 0.03, tier.y, Math.cos(tier.r) * 0.03);
      euler.set(0, tier.r, 0);
      quat.setFromEuler(euler);
      scl.set(tier.s * tier.sx, tier.s * 0.82, tier.s * tier.sz);
      mat4.compose(pos, quat, scl);
      return prepForMerge(cypressTiers[i % cypressTiers.length], mat4, CYPRESS_TONES[tier.m]);
    });

    const treeGeos: Record<TreeStyle, { bark: THREE.BufferGeometry; foliage: THREE.BufferGeometry }> = {
      oak: {
        bark: mergePrepared(makeBarkBaseParts(true)),
        foliage: makeBroadleafFoliage(OAK_GREENS),
      },
      jacaranda: {
        bark: mergePrepared(makeBarkBaseParts(true)),
        foliage: makeBroadleafFoliage(JACARANDA_TONES),
      },
      cypress: {
        bark: mergePrepared(makeBarkBaseParts(false)),
        foliage: mergePrepared(cypressFoliageParts),
      },
    };

    // Dispose raw source geometries now baked into merged buffers
    trunkGeo.dispose();
    branchGeo.dispose();
    rootGeo.dispose();
    cypressTiers.forEach((g) => g.dispose());

    // Fluted cast-iron streetlamp pedestal profile
    const basePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.165, 0.0),
      new THREE.Vector2(0.165, 0.07),
      new THREE.Vector2(0.125, 0.12),
      new THREE.Vector2(0.115, 0.32),
      new THREE.Vector2(0.095, 0.42),
      new THREE.Vector2(0.078, 0.46),
      new THREE.Vector2(0.0, 0.46),
    ];
    const lampBaseGeo = new THREE.LatheGeometry(basePts, 8);

    // Gooseneck curved lantern arm
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.74, 0),
      new THREE.Vector3(0.06, 3.08, 0),
      new THREE.Vector3(0.28, 3.24, 0),
      new THREE.Vector3(0.5, 3.16, 0),
      new THREE.Vector3(0.56, 3.04, 0),
    ]);
    const lampArmGeo = new THREE.TubeGeometry(armCurve, 8, 0.026, 6, false);
    const lampCapGeo = new THREE.ConeGeometry(0.155, 0.11, 6);

    // Sculpted 2-box car body side profile (local +X = front, centered around 0)
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-0.88, 0.02);
    bodyShape.lineTo(0.88, 0.02);
    bodyShape.lineTo(0.9, 0.17);
    bodyShape.lineTo(0.83, 0.24);
    bodyShape.lineTo(0.45, 0.29);
    bodyShape.lineTo(-0.62, 0.3);
    bodyShape.lineTo(-0.86, 0.27);
    bodyShape.lineTo(-0.9, 0.14);
    bodyShape.closePath();

    const carBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.84,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 1,
    });
    carBodyGeo.translate(0, 0, -0.42);

    // Tapered cabin greenhouse profile
    const cabinShape = new THREE.Shape();
    cabinShape.moveTo(-0.56, 0.0);
    cabinShape.lineTo(0.42, 0.0);
    cabinShape.lineTo(0.19, 0.25);
    cabinShape.lineTo(-0.44, 0.25);
    cabinShape.closePath();

    const carCabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
      depth: 0.68,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 1,
    });
    carCabinGeo.translate(0, 0, -0.34);

    return {
      barkMat,
      oakFoliageMat,
      jacarandaFoliageMat,
      cypressFoliageMat,
      shrubMat,
      soilMat,
      woodMat,
      castIronMat,
      lanternGlassMat,
      lampFilamentMat,
      tireMat,
      alloyMat,
      carGlassMat,
      headlightMat,
      taillightMat,
      bloomMats,
      puffGeos,
      treeGeos,
      lampBaseGeo,
      lampArmGeo,
      lampCapGeo,
      carBodyGeo,
      carCabinGeo,
    };
  }, [tex]);

  // Sculpted world geometries (curbs, rolling parkland hills, planters)
  const worldGeos = useMemo(() => {
    const hills = createParklandTerrainGeometry();

    // Raised beveled rim around central plaza
    const plazaCurb = createBeveledArcGeometry(
      PLAZA_RADIUS - 0.06,
      PLAZA_RADIUS + 0.14,
      0.078,
      0.025,
      0,
      Math.PI * 2,
      0.6
    );

    const radialGaps = RADIAL_STREET_ANGLES.map((a) => ({ center: a, halfSpan: 0.13 }));
    const outerGaps = [
      ...radialGaps,
      { center: Math.PI / 2, halfSpan: 0.2 }, // Boutique apron
    ];

    const innerRoadOuterCurbs = computeOpenArcs(
      RADIAL_STREET_ANGLES.map((a) => ({ center: a, halfSpan: 0.125 }))
    ).map(([s, e]) => createBeveledArcGeometry(INNER_ROAD_OUT - 0.02, INNER_ROAD_OUT + 0.24, 0.078, 0.03, s, e, 0.65));

    const outerRoadInnerCurbs = computeOpenArcs(
      RADIAL_STREET_ANGLES.map((a) => ({ center: a, halfSpan: 0.08 }))
    ).map(([s, e]) => createBeveledArcGeometry(OUTER_ROAD_IN - 0.24, OUTER_ROAD_IN + 0.02, 0.078, 0.03, s, e, 0.65));

    const outerRoadOuterCurbs = computeOpenArcs(outerGaps).map(([s, e]) =>
      createBeveledArcGeometry(OUTER_ROAD_OUT - 0.02, OUTER_ROAD_OUT + 0.26, 0.082, 0.03, s, e, 0.65)
    );

    const planters = PLANTER_ANGLES.map((a) => ({
      angle: a,
      wallGeo: createBeveledArcGeometry(5.16, 5.72, 0.28, 0.045, a - 0.155, a + 0.155, 0.8),
      soilGeo: createBeveledArcGeometry(5.23, 5.65, 0.23, 0.0, a - 0.142, a + 0.142, 0.8),
    }));

    return {
      hills,
      plazaCurb,
      innerRoadOuterCurbs,
      outerRoadInnerCurbs,
      outerRoadOuterCurbs,
      planters,
    };
  }, []);

  // Save base shrub color so Night tinting multiplies cleanly without cumulative drift
  const baseShrubColor = useMemo(() => new THREE.Color('#466c41'), []);

  const scratchColor = useMemo(() => new THREE.Color(), []);

  // Cleanly dispose all geometries & materials created in this component
  useEffect(() => {
    return () => {
      Object.values(terrainMats).forEach((m) => m.dispose());
      assets.barkMat.dispose();
      assets.oakFoliageMat.dispose();
      assets.jacarandaFoliageMat.dispose();
      assets.cypressFoliageMat.dispose();
      assets.shrubMat.dispose();
      assets.soilMat.dispose();
      assets.woodMat.dispose();
      assets.castIronMat.dispose();
      assets.lanternGlassMat.dispose();
      assets.lampFilamentMat.dispose();
      assets.tireMat.dispose();
      assets.alloyMat.dispose();
      assets.carGlassMat.dispose();
      assets.headlightMat.dispose();
      assets.taillightMat.dispose();
      Object.values(assets.bloomMats).forEach((m) => m.dispose());
      assets.puffGeos.forEach((g) => g.dispose());
      TREE_SPECIES_LIST.forEach((style) => {
        assets.treeGeos[style].bark.dispose();
        assets.treeGeos[style].foliage.dispose();
      });
      assets.lampBaseGeo.dispose();
      assets.lampArmGeo.dispose();
      assets.lampCapGeo.dispose();
      assets.carBodyGeo.dispose();
      assets.carCabinGeo.dispose();

      worldGeos.hills.dispose();
      worldGeos.plazaCurb.dispose();
      worldGeos.innerRoadOuterCurbs.forEach((g) => g.dispose());
      worldGeos.outerRoadInnerCurbs.forEach((g) => g.dispose());
      worldGeos.outerRoadOuterCurbs.forEach((g) => g.dispose());
      worldGeos.planters.forEach((p) => {
        p.wallGeo.dispose();
        p.soilGeo.dispose();
      });
    };
  }, [terrainMats, assets, worldGeos]);

  // Merge all static environment meshes into ~22 batched draw calls (StrictMode-safe)
  useLayoutEffect(() => {
    if (!staticEnvRef.current) return;
    const res = mergeStaticHierarchy(staticEnvRef.current);
    return () => res.dispose();
  }, []);

  const innerDashes = useMemo(
    () => Array.from({ length: 30 }, (_, i) => (i / 30) * Math.PI * 2),
    []
  );
  // Outer dashes skip the Boutique apron directly around angle = PI/2 (south +Z)
  const outerDashes = useMemo(
    () =>
      Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2).filter(
        (a) => Math.abs(a - Math.PI / 2) > 0.24
      ),
    []
  );

  // Living Day ↔ Night transitions, cloud drift & lamp warmth
  useFrame((state, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const lerpSpeed = Math.min(dt * 3.8, 1);

    nightFactorRef.current = THREE.MathUtils.damp(
      nightFactorRef.current,
      isNight ? 1 : 0,
      3.8,
      dt
    );
    const nf = nightFactorRef.current;

    terrainMats.sky.uniforms.uNight.value = nf;

    const targetBg = isNight ? NIGHT_HORIZON : DAY_HORIZON;
    if (bgRef.current) {
      bgRef.current.lerp(targetBg, lerpSpeed);
    } else if (scene.background instanceof THREE.Color) {
      scene.background.lerp(targetBg, lerpSpeed);
    }
    if (fogRef.current) {
      fogRef.current.color.lerp(targetBg, lerpSpeed);
    }

    if (sunLightRef.current) {
      sunLightRef.current.intensity = THREE.MathUtils.damp(
        sunLightRef.current.intensity,
        isNight ? 0.62 : 2.25,
        4.2,
        dt
      );
      sunLightRef.current.color.lerp(isNight ? NIGHT_MOON : DAY_SUN, lerpSpeed);
    }

    if (rimLightRef.current) {
      rimLightRef.current.intensity = THREE.MathUtils.damp(
        rimLightRef.current.intensity,
        isNight ? 0.28 : 0.52,
        4.2,
        dt
      );
    }

    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = THREE.MathUtils.damp(
        hemiLightRef.current.intensity,
        isNight ? 0.42 : 1.15,
        4.2,
        dt
      );
      hemiLightRef.current.color.lerp(isNight ? NIGHT_HEMI_SKY : DAY_HEMI_SKY, lerpSpeed);
      hemiLightRef.current.groundColor.lerp(
        isNight ? NIGHT_HEMI_GROUND : DAY_HEMI_GROUND,
        lerpSpeed
      );
    }

    if (nightPlazaLightRef.current) {
      nightPlazaLightRef.current.intensity = THREE.MathUtils.damp(
        nightPlazaLightRef.current.intensity,
        isNight && active ? 5.5 : 0,
        3.5,
        dt
      );
    }

    terrainMats.grass.color.lerp(isNight ? NIGHT_GRASS_TINT : DAY_GRASS_TINT, lerpSpeed);
    terrainMats.hills.color.lerp(isNight ? NIGHT_HILL_TINT : DAY_HILL_TINT, lerpSpeed);
    terrainMats.roadRing.color.lerp(isNight ? NIGHT_ROAD_TINT : DAY_ROAD_TINT, lerpSpeed);
    terrainMats.roadRadial.color.lerp(isNight ? NIGHT_ROAD_TINT : DAY_ROAD_TINT, lerpSpeed);
    terrainMats.plaza.color.lerp(isNight ? NIGHT_PLAZA_TINT : DAY_PLAZA_TINT, lerpSpeed);
    terrainMats.curb.color.lerp(isNight ? NIGHT_CURB_TINT : DAY_CURB_TINT, lerpSpeed);
    terrainMats.slate.color.lerp(isNight ? NIGHT_SLATE_TINT : DAY_SLATE_TINT, lerpSpeed);

    // Subtle multiplicative night foliage cooling preserving natural botanical hue variety
    scratchColor.copy(DAY_FOLIAGE_MUL).lerp(NIGHT_FOLIAGE_MUL, nf);
    assets.oakFoliageMat.color.copy(scratchColor);
    assets.jacarandaFoliageMat.color.copy(scratchColor);
    assets.cypressFoliageMat.color.copy(scratchColor);
    assets.shrubMat.color.copy(baseShrubColor).multiply(scratchColor);

    // Gentle living breeze sway across the 3 instanced foliage layers (zero per-tree loop)
    for (let i = 0; i < TREE_SPECIES_LIST.length; i++) {
      const style = TREE_SPECIES_LIST[i];
      const fMesh = foliageRefs.current[style];
      if (!fMesh) continue;
      const phase = i * 1.9;
      fMesh.position.x = Math.sin(t * 1.05 + phase) * 0.028;
      fMesh.position.z = Math.cos(t * 0.82 + phase) * 0.02;
    }

    // Lantern filaments & car headlights/taillights warm up at night
    const targetLampGlow = active ? (isNight ? 2.6 : 0.22) : 0.14;
    assets.lampFilamentMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.lampFilamentMat.emissiveIntensity,
      targetLampGlow,
      4.2,
      dt
    );
    assets.headlightMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.headlightMat.emissiveIntensity,
      isNight ? 1.85 : 0.22,
      4.0,
      dt
    );
    assets.taillightMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.taillightMat.emissiveIntensity,
      isNight ? 1.6 : 0.18,
      4.0,
      dt
    );

    // Clouds drift gently across the upper background sky & fade into twilight
    const cloudOpacity = (1 - nf) * 0.84;
    terrainMats.cloud.opacity = cloudOpacity;
    const cloudSpan = 140;
    for (let i = 0; i < CLOUDS.length; i++) {
      const grp = cloudRefs.current[i];
      if (!grp) continue;
      grp.visible = cloudOpacity > 0.02;
      if (!grp.visible) continue;
      const c = CLOUDS[i];
      const x =
        ((((c.baseX + t * c.speed + cloudSpan * 0.5) % cloudSpan) + cloudSpan) %
          cloudSpan) -
        cloudSpan * 0.5;
      grp.position.set(
        x,
        c.height + Math.sin(t * 0.18 + i) * 0.45,
        c.baseZ + Math.sin(t * 0.08 + i * 1.3) * 1.5
      );
      grp.rotation.y = Math.sin(t * 0.05 + i) * 0.08;
    }
  });

  return (
    <group name="town-environment">
      <color ref={bgRef} attach="background" args={['#dde8f0']} />
      <fog ref={fogRef} attach="fog" args={['#dde8f0', 44, 118]} />

      {/* Smooth vertical gradient Sky Dome */}
      <mesh material={terrainMats.sky} renderOrder={-2}>
        <sphereGeometry args={[120, 24, 16]} />
      </mesh>

      {/* Drifting soft multi-puff daytime clouds */}
      {CLOUDS.map((cloud, ci) => (
        <group
          key={`cloud-${ci}`}
          ref={(el) => {
            cloudRefs.current[ci] = el;
          }}
          position={[cloud.baseX, cloud.height, cloud.baseZ]}
          scale={cloud.scale}
        >
          {cloud.puffs.map(([px, py, pz, r], pi) => (
            <mesh key={pi} position={[px, py, pz]} scale={[1.22, 0.56, 0.95]} material={terrainMats.cloud}>
              <dodecahedronGeometry args={[r, 0]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Primary Key Sun / Moon Light (shared lightweight Environment lives at Canvas root) */}
      <directionalLight
        ref={sunLightRef}
        position={[24, 32, 18]}
        intensity={2.25}
        color="#fff4e0"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={36}
        shadow-camera-bottom={-36}
        shadow-camera-near={2}
        shadow-camera-far={105}
        shadow-bias={-0.0004}
        shadow-normalBias={0.035}
      />

      {/* Soft opposite sky rim fill */}
      <directionalLight
        ref={rimLightRef}
        position={[-18, 16, -16]}
        intensity={0.52}
        color="#bfdbfe"
      />

      {/* Hemisphere bounce */}
      <hemisphereLight
        ref={hemiLightRef}
        args={['#dcebf7', '#8d9f7b', 1.15]}
      />

      {/* Gentle warm plaza ambiance light active only at night */}
      <pointLight
        ref={nightPlazaLightRef}
        position={[0, 3.6, 0]}
        color="#ffd28a"
        intensity={0}
        distance={16}
        decay={2}
      />

      {/* Instanced branching trees (60 Oaks, Jacarandas & Cypresses → 6 draw calls!) */}
      <InstancedForest assets={assets} foliageRefs={foliageRefs} />

      {/* Merged Static Environment Geometry (terrain, roads, curbs, planters, lamps, benches, cars) */}
      <group ref={staticEnvRef} name="town-static-env">
        {/* Lush PBR Grass Lawn Ground */}
        <mesh
          position={[0, -0.02, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          material={terrainMats.grass}
        >
          <circleGeometry args={[37.5, 36]} />
        </mesh>

        {/* Continuous Rolling Distant Parkland Valley Hills (r = 35..96) */}
        <mesh geometry={worldGeos.hills} material={terrainMats.hills} receiveShadow />

        {/* Cobblestone / Travertine Central Town Square Plaza (r = 6.8) */}
        <mesh position={[0, 0.015, 0]} receiveShadow material={terrainMats.plaza}>
          <cylinderGeometry args={[PLAZA_RADIUS, PLAZA_RADIUS + 0.08, 0.034, 32]} />
        </mesh>
        {/* Decorative concentric slate-stone border rings */}
        <mesh position={[0, 0.0335, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={terrainMats.slate}>
          <ringGeometry args={[5.42, 5.66, 32]} />
        </mesh>
        <mesh position={[0, 0.0335, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={terrainMats.slate}>
          <ringGeometry args={[2.68, 2.84, 32]} />
        </mesh>
        {/* Raised beveled stone curb rim framing the central plaza */}
        <mesh geometry={worldGeos.plazaCurb} material={terrainMats.curb} receiveShadow />

        {/* 4 Curved Low Stone Planter Beds with Shrubs & Warm Blooms */}
        {worldGeos.planters.map((p, i) => (
          <CurvedPlanter
            key={`planter-${i}`}
            angle={p.angle}
            wallGeo={p.wallGeo}
            soilGeo={p.soilGeo}
            wallMat={terrainMats.curb}
            assets={assets}
          />
        ))}

        {/* Inner Ring Road (r = 6.9..10.2) */}
        <mesh
          position={[0, 0.01, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          material={terrainMats.roadRing}
        >
          <ringGeometry args={[INNER_ROAD_IN, INNER_ROAD_OUT, 36]} />
        </mesh>

        {/* Outer Loop Road (r = 16.5..18.8) */}
        <mesh
          position={[0, 0.01, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          material={terrainMats.roadRing}
        >
          <ringGeometry args={[OUTER_ROAD_IN, OUTER_ROAD_OUT, 40]} />
        </mesh>

        {/* Raised beveled concrete curb arcs along road edges */}
        {worldGeos.innerRoadOuterCurbs.map((geo, i) => (
          <mesh key={`ic-${i}`} geometry={geo} material={terrainMats.curb} receiveShadow />
        ))}
        {worldGeos.outerRoadInnerCurbs.map((geo, i) => (
          <mesh key={`oc-in-${i}`} geometry={geo} material={terrainMats.curb} receiveShadow />
        ))}
        {worldGeos.outerRoadOuterCurbs.map((geo, i) => (
          <mesh key={`oc-out-${i}`} geometry={geo} material={terrainMats.curb} receiveShadow />
        ))}

        {/* 6 Radial Connector Streets with low side curbs */}
        {RADIAL_STREET_ANGLES.map((a, idx) => (
          <group
            key={`rad-${idx}`}
            position={[Math.cos(a) * 13.4, 0, Math.sin(a) * 13.4]}
            rotation={[0, -a, 0]}
          >
            <mesh
              position={[0, 0.011, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              receiveShadow
              material={terrainMats.roadRadial}
            >
              <planeGeometry args={[6.6, 2.3]} />
            </mesh>
            {/* Left & right low concrete curb edging */}
            {[-1.24, 1.24].map((zOff) => (
              <mesh
                key={zOff}
                position={[0, 0.036, zOff]}
                material={terrainMats.curb}
                receiveShadow
              >
                <boxGeometry args={[6.15, 0.072, 0.18]} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Bold pedestrian zebra crosswalk stripes around central plaza */}
        {CROSSWALK_ANGLES.map((a, idx) => (
          <group key={`cw-${idx}`} rotation={[0, a, 0]}>
            {[-0.86, -0.43, 0, 0.43, 0.86].map((stripeX) => (
              <mesh
                key={stripeX}
                position={[stripeX, 0.022, 7.65]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={terrainMats.lanePaint}
              >
                <planeGeometry args={[0.24, 1.05]} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Crisp dashed white road lane centerlines */}
        {innerDashes.map((a, idx) => (
          <mesh
            key={`in-${idx}`}
            position={[Math.cos(a) * 8.55, 0.022, Math.sin(a) * 8.55]}
            rotation={[-Math.PI / 2, 0, -a]}
            material={terrainMats.lanePaint}
          >
            <planeGeometry args={[0.1, 0.96]} />
          </mesh>
        ))}
        {outerDashes.map((a, idx) => (
          <mesh
            key={`out-${idx}`}
            position={[Math.cos(a) * 17.65, 0.022, Math.sin(a) * 17.65]}
            rotation={[-Math.PI / 2, 0, -a]}
            material={terrainMats.lanePaint}
          >
            <planeGeometry args={[0.1, 1.08]} />
          </mesh>
        ))}

        {/* Detailed cast-iron gooseneck streetlamps */}
        {LAMP_SPECS.map((lamp, idx) => (
          <StreetLamp key={`lamp-${idx}`} pos={lamp.pos} rotY={lamp.rotY} assets={assets} />
        ))}

        {/* Slatted cedar & wrought-iron park benches */}
        {BENCHES.map((bench, idx) => (
          <ParkBench key={`bench-${idx}`} pos={bench.pos} rotY={bench.rotY} assets={assets} />
        ))}

        {/* Sculpted clearcoat miniature parked cars */}
        {MINI_CARS.map((car, idx) => (
          <MiniatureCar key={`car-${idx}`} pos={car.pos} rotY={car.rotY} color={car.color} assets={assets} />
        ))}
      </group>
    </group>
  );
}
