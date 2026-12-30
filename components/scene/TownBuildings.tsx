'use client';

import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { TownBuilding } from '@/lib/townData';
import { getPBRTextures } from '@/lib/pbrTextures';

const NightModeContext = createContext(false);
const BuildingLabelContext = createContext('');

export interface TownBuildingsProps {
  buildings: TownBuilding[];
  selectedId: string | null;
  hoveredId: string | null;
  isNight: boolean;
  overlayRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

interface BuildingMeta {
  plinthW: number;
  plinthD: number;
  labelY: number;
}

function getBuildingMeta(kind: TownBuilding['kind']): BuildingMeta {
  switch (kind) {
    case 'town-hall':
      return { plinthW: 5.6, plinthD: 4.5, labelY: 5.65 };
    case 'church':
      return { plinthW: 4.6, plinthD: 4.9, labelY: 6.0 };
    case 'accommodation':
      return { plinthW: 5.0, plinthD: 4.1, labelY: 5.35 };
    case 'fuel-station':
      return { plinthW: 5.5, plinthD: 4.4, labelY: 3.7 };
    case 'club':
      return { plinthW: 4.8, plinthD: 4.0, labelY: 3.95 };
    case 'gym':
      return { plinthW: 4.8, plinthD: 4.0, labelY: 3.85 };
    case 'internet-cafe':
      return { plinthW: 4.9, plinthD: 4.4, labelY: 3.75 };
    case 'lodge':
      return { plinthW: 4.9, plinthD: 4.3, labelY: 3.9 };
    case 'event-hall':
      return { plinthW: 5.0, plinthD: 4.1, labelY: 3.75 };
    case 'sound-studio':
      return { plinthW: 4.6, plinthD: 4.0, labelY: 4.0 };
    case 'finance-office':
      return { plinthW: 4.8, plinthD: 4.1, labelY: 3.95 };
    case 'arcade':
      return { plinthW: 4.7, plinthD: 4.0, labelY: 3.85 };
    case 'print-house':
      return { plinthW: 4.6, plinthD: 3.9, labelY: 3.8 };
    case 'tech-kiosk':
      return { plinthW: 4.2, plinthD: 3.9, labelY: 3.9 };
    case 'boutique':
      return { plinthW: 4.7, plinthD: 4.0, labelY: 3.65 };
    case 'shop':
    default:
      return { plinthW: 4.6, plinthD: 4.0, labelY: 3.9 };
  }
}

function gableGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

function gothicArchGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const springY = height * 0.56;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, springY);
  shape.quadraticCurveTo(hw * 0.92, height * 0.88, 0, height);
  shape.quadraticCurveTo(-hw * 0.92, height * 0.88, -hw, springY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 14,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

function velvetRopeGeometry(span: number, sag: number): THREE.TubeGeometry {
  const half = span / 2;
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-half, 0, 0),
    new THREE.Vector3(0, -sag * 2, 0),
    new THREE.Vector3(half, 0, 0),
  );
  return new THREE.TubeGeometry(curve, 16, 0.022, 8, false);
}

interface SharedMaterials {
  // Procedural PBR surfaces
  plinthStone: THREE.MeshStandardMaterial;
  plinthTrim: THREE.MeshStandardMaterial;
  brickRed: THREE.MeshStandardMaterial;
  brickDark: THREE.MeshStandardMaterial;
  stuccoWarm: THREE.MeshStandardMaterial;
  stuccoWhite: THREE.MeshStandardMaterial;
  limestoneAshlar: THREE.MeshStandardMaterial;
  limestoneDark: THREE.MeshStandardMaterial;
  woodCedar: THREE.MeshStandardMaterial;
  woodCedarDark: THREE.MeshStandardMaterial;
  roofShingles: THREE.MeshStandardMaterial;
  roofTerracotta: THREE.MeshStandardMaterial;
  roofThatch: THREE.MeshStandardMaterial;
  roofMetal: THREE.MeshStandardMaterial;
  leafFoliage: THREE.MeshStandardMaterial;
  // Architectural trims & metals
  darkSteel: THREE.MeshStandardMaterial;
  darkSlate: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  champagneBrass: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  mahogany: THREE.MeshStandardMaterial;
  stoneTrim: THREE.MeshStandardMaterial;
  terracottaPot: THREE.MeshStandardMaterial;
  soilDark: THREE.MeshStandardMaterial;
  velvetRed: THREE.MeshStandardMaterial;
  rubberBlack: THREE.MeshStandardMaterial;
  // Glazing & emissives
  windowGlass: THREE.MeshPhysicalMaterial;
  frostedLounge: THREE.MeshPhysicalMaterial;
  clearGlass: THREE.MeshPhysicalMaterial;
  stainedAmber: THREE.MeshPhysicalMaterial;
  stainedBlue: THREE.MeshPhysicalMaterial;
  stainedEmerald: THREE.MeshPhysicalMaterial;
  screenGlow: THREE.MeshStandardMaterial;
  sconceGlow: THREE.MeshStandardMaterial;
  marqueeBulb: THREE.MeshStandardMaterial;
}

/* -------------------------------------------------------------------------- */
/*  Reusable Synchronous CanvasTexture Signboard                              */
/* -------------------------------------------------------------------------- */

function FacadeSign({
  text,
  subtitle,
  position,
  width,
  height = 0.42,
  bgColor = '#1e293b',
  textColor = '#f8fafc',
  accentColor,
}: {
  text: string;
  subtitle?: string;
  position: [number, number, number];
  width: number;
  height?: number;
  bgColor?: string;
  textColor?: string;
  accentColor?: string;
}) {
  const isNight = useContext(NightModeContext);
  const contextLabel = useContext(BuildingLabelContext);
  const resolvedSubtitle = subtitle ?? contextLabel;
  const clampedText = (text.length > 22 ? text.slice(0, 21) + '…' : text).toUpperCase();
  const clampedSub = resolvedSubtitle ? resolvedSubtitle.toUpperCase() : '';

  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    const w = 512;
    const h = 128;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(255,255,255,0.10)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.24)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);

      if (accentColor) {
        ctx.fillStyle = accentColor;
        ctx.fillRect(10, h - 16, w - 20, 7);
      }

      const maxTextWidth = w - 56;
      const hasSub = clampedSub.length > 0 && height >= 0.34;
      let fontSize = hasSub ? 46 : 56;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      while (fontSize > 24) {
        ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif`;
        if (ctx.measureText(clampedText).width <= maxTextWidth) break;
        fontSize -= 2;
      }

      ctx.fillStyle = textColor;
      const titleY = hasSub ? (accentColor ? 48 : 50) : accentColor ? 58 : 64;
      ctx.fillText(clampedText, w / 2, titleY, maxTextWidth);

      if (hasSub) {
        ctx.font = `600 21px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif`;
        ctx.fillStyle = 'rgba(248, 250, 252, 0.74)';
        ctx.fillText(clampedSub, w / 2, accentColor ? 90 : 94, maxTextWidth);
      }
    }

    const canvasTex = new THREE.CanvasTexture(canvas);
    canvasTex.colorSpace = THREE.SRGBColorSpace;
    canvasTex.anisotropy = 4;
    canvasTex.needsUpdate = true;
    return canvasTex;
  }, [clampedText, clampedSub, bgColor, textColor, accentColor, height]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={position}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[width + 0.04, height + 0.04, 0.08]} />
        <meshStandardMaterial color={bgColor} roughness={0.52} metalness={0.28} />
      </mesh>
      <mesh position={[0, 0, 0.043]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          map={texture}
          emissiveMap={texture}
          emissive="#ffffff"
          emissiveIntensity={isNight ? 0.88 : 0.14}
          roughness={0.36}
          metalness={0.08}
        />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Reusable Architectural Detail Helpers                                     */
/* -------------------------------------------------------------------------- */

function ArchitecturalWindow({
  position,
  rotation = [0, 0, 0],
  width = 0.56,
  height = 0.76,
  m,
  frameMat,
  mullions = 'cross',
  sill = true,
  lintel = true,
  arch = false,
  glassMat,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  width?: number;
  height?: number;
  m: SharedMaterials;
  frameMat?: THREE.Material;
  mullions?: 'cross' | 'vertical' | 'industrial' | 'none';
  sill?: boolean;
  lintel?: boolean;
  arch?: boolean;
  glassMat?: THREE.Material;
}) {
  const fm = frameMat ?? m.darkSteel;
  const gm = glassMat ?? m.windowGlass;
  const t = 0.042;
  const d = 0.08;

  return (
    <group position={position} rotation={rotation}>
      {/* Recessed reflective architectural glass pane */}
      <mesh position={[0, 0, 0.005]} material={gm}>
        <boxGeometry args={[width - t * 1.4, height - t * 1.4, 0.025]} />
      </mesh>

      {/* Outer perimeter recessed frame rails */}
      <mesh position={[0, height / 2 - t / 2, 0.022]} material={fm} castShadow>
        <boxGeometry args={[width, t, d]} />
      </mesh>
      <mesh position={[0, -height / 2 + t / 2, 0.022]} material={fm} castShadow>
        <boxGeometry args={[width, t, d]} />
      </mesh>
      <mesh position={[-width / 2 + t / 2, 0, 0.022]} material={fm} castShadow>
        <boxGeometry args={[t, height, d]} />
      </mesh>
      <mesh position={[width / 2 - t / 2, 0, 0.022]} material={fm} castShadow>
        <boxGeometry args={[t, height, d]} />
      </mesh>

      {/* Window mullions */}
      {mullions === 'cross' && (
        <>
          <mesh position={[0, 0, 0.028]} material={fm}>
            <boxGeometry args={[0.026, height - t, 0.036]} />
          </mesh>
          <mesh position={[0, 0.02, 0.028]} material={fm}>
            <boxGeometry args={[width - t, 0.026, 0.036]} />
          </mesh>
        </>
      )}
      {mullions === 'vertical' && (
        <mesh position={[0, 0, 0.028]} material={fm}>
          <boxGeometry args={[0.028, height - t, 0.036]} />
        </mesh>
      )}
      {mullions === 'industrial' && (
        <>
          {[-0.25, 0, 0.25].map((frac) => (
            <mesh key={`v-${frac}`} position={[width * frac, 0, 0.028]} material={fm}>
              <boxGeometry args={[0.026, height - t, 0.038]} />
            </mesh>
          ))}
          {[-0.24, 0.12].map((frac) => (
            <mesh key={`h-${frac}`} position={[0, height * frac, 0.028]} material={fm}>
              <boxGeometry args={[width - t, 0.024, 0.038]} />
            </mesh>
          ))}
        </>
      )}

      {/* Optional semicircular arched transom top */}
      {arch && (
        <group position={[0, height / 2 - 0.01, 0]}>
          <mesh position={[0, 0, 0.005]} rotation={[Math.PI / 2, 0, 0]} material={gm}>
            <cylinderGeometry args={[width / 2 - t * 0.7, width / 2 - t * 0.7, 0.025, 16, 1, false, Math.PI / 2, Math.PI]} />
          </mesh>
          <mesh position={[0, 0, 0.024]} material={fm}>
            <torusGeometry args={[width / 2 - t / 2, t * 0.55, 8, 18, Math.PI]} />
          </mesh>
        </group>
      )}

      {/* Protruding dressed stone window sill */}
      {sill && (
        <mesh position={[0, -height / 2 - 0.026, 0.058]} material={m.stoneTrim} castShadow receiveShadow>
          <boxGeometry args={[width + 0.1, 0.056, 0.14]} />
        </mesh>
      )}

      {/* Upper stone lintel header */}
      {lintel && !arch && (
        <mesh position={[0, height / 2 + 0.032, 0.042]} material={m.stoneTrim} castShadow>
          <boxGeometry args={[width + 0.08, 0.062, 0.105]} />
        </mesh>
      )}
    </group>
  );
}

function ArchitecturalDoor({
  position,
  rotation = [0, 0, 0],
  width = 0.88,
  height = 1.24,
  m,
  double = true,
  style = 'mahogany',
  sconces = true,
  step = true,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  width?: number;
  height?: number;
  m: SharedMaterials;
  double?: boolean;
  style?: 'mahogany' | 'glass' | 'bronze' | 'wood';
  sconces?: boolean;
  step?: boolean;
}) {
  const leafMat =
    style === 'mahogany'
      ? m.mahogany
      : style === 'bronze'
        ? m.darkSlate
        : style === 'wood'
          ? m.woodCedarDark
          : m.darkSteel;

  const frameMat = style === 'bronze' ? m.brass : style === 'glass' ? m.darkSteel : m.stoneTrim;
  const leafW = double ? width / 2 - 0.015 : width - 0.04;

  return (
    <group position={position} rotation={rotation}>
      {/* Stone threshold step */}
      {step && (
        <mesh position={[0, -height / 2 + 0.035, 0.12]} material={m.stoneTrim} receiveShadow castShadow>
          <boxGeometry args={[width + 0.28, 0.07, 0.28]} />
        </mesh>
      )}

      {/* Recessed surround jambs & header */}
      <mesh position={[-width / 2 - 0.045, 0.02, 0.035]} material={frameMat} castShadow>
        <boxGeometry args={[0.09, height + 0.04, 0.12]} />
      </mesh>
      <mesh position={[width / 2 + 0.045, 0.02, 0.035]} material={frameMat} castShadow>
        <boxGeometry args={[0.09, height + 0.04, 0.12]} />
      </mesh>
      <mesh position={[0, height / 2 + 0.045, 0.045]} material={frameMat} castShadow>
        <boxGeometry args={[width + 0.2, 0.1, 0.15]} />
      </mesh>

      {/* Dark recessed interior backer */}
      <mesh position={[0, 0, -0.01]} material={m.darkSlate}>
        <boxGeometry args={[width + 0.02, height, 0.04]} />
      </mesh>

      {/* Door leaf(s) */}
      {(double ? [-width / 4, width / 4] : [0]).map((lx, idx) => (
        <group key={idx} position={[lx, 0.01, 0.02]}>
          <mesh material={leafMat} castShadow>
            <boxGeometry args={[leafW, height - 0.04, 0.045]} />
          </mesh>
          {style === 'glass' ? (
            <mesh position={[0, 0.04, 0.012]} material={m.windowGlass}>
              <boxGeometry args={[leafW - 0.08, height - 0.22, 0.028]} />
            </mesh>
          ) : (
            <>
              {/* Upper glass transom / recessed panel */}
              <mesh
                position={[0, height * 0.16, 0.026]}
                material={style === 'wood' ? m.windowGlass : leafMat}
              >
                <boxGeometry args={[leafW * 0.68, height * 0.32, 0.016]} />
              </mesh>
              {/* Lower raised trim panel */}
              <mesh position={[0, -height * 0.2, 0.026]} material={style === 'bronze' ? m.brass : leafMat}>
                <boxGeometry args={[leafW * 0.68, height * 0.28, 0.018]} />
              </mesh>
            </>
          )}
          {/* Brass handle bar */}
          <mesh
            position={[double ? (idx === 0 ? leafW * 0.34 : -leafW * 0.34) : leafW * 0.34, -0.04, 0.048]}
            material={m.brass}
          >
            <cylinderGeometry args={[0.014, 0.014, 0.18, 8]} />
          </mesh>
        </group>
      ))}

      {/* Flanking warm miniature sconce porch lights */}
      {sconces &&
        [-width / 2 - 0.18, width / 2 + 0.18].map((sx) => (
          <group key={sx} position={[sx, height * 0.22, 0.065]}>
            <mesh material={m.darkSteel}>
              <boxGeometry args={[0.065, 0.12, 0.04]} />
            </mesh>
            <mesh position={[0, -0.01, 0.045]} material={m.sconceGlow}>
              <sphereGeometry args={[0.046, 10, 10]} />
            </mesh>
            <mesh position={[0, 0.055, 0.045]} material={m.brass}>
              <cylinderGeometry args={[0.052, 0.022, 0.032, 8]} />
            </mesh>
          </group>
        ))}
    </group>
  );
}

function PlanterBox({
  position,
  m,
  style = 'concrete',
  size = 'md',
  topiary = false,
}: {
  position: [number, number, number];
  m: SharedMaterials;
  style?: 'concrete' | 'terracotta' | 'slate';
  size?: 'sm' | 'md' | 'wide';
  topiary?: boolean;
}) {
  const potMat =
    style === 'terracotta' ? m.terracottaPot : style === 'slate' ? m.darkSlate : m.stoneTrim;
  const w = size === 'sm' ? 0.34 : size === 'wide' ? 0.72 : 0.44;
  const d = size === 'sm' ? 0.34 : 0.42;
  const h = size === 'sm' ? 0.28 : 0.32;

  return (
    <group position={position}>
      {/* Planter box body */}
      <mesh position={[0, h / 2, 0]} material={potMat} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
      </mesh>
      {/* Top lip rim */}
      <mesh position={[0, h + 0.02, 0]} material={potMat} castShadow receiveShadow>
        <boxGeometry args={[w + 0.06, 0.05, d + 0.06]} />
      </mesh>
      {/* Soil bed */}
      <mesh position={[0, h + 0.03, 0]} material={m.soilDark}>
        <boxGeometry args={[w - 0.06, 0.04, d - 0.06]} />
      </mesh>

      {topiary ? (
        <group position={[0, h + 0.04, 0]}>
          {/* Woody trunk */}
          <mesh position={[0, 0.19, 0]} material={m.woodCedarDark} castShadow>
            <cylinderGeometry args={[0.025, 0.038, 0.38, 8]} />
          </mesh>
          {/* Sculpted multi-puff topiary crown */}
          <mesh position={[0, 0.42, 0]} material={m.leafFoliage} castShadow>
            <icosahedronGeometry args={[0.18, 1]} />
          </mesh>
          <mesh position={[0.06, 0.46, 0.05]} material={m.leafFoliage} castShadow>
            <sphereGeometry args={[0.11, 10, 10]} />
          </mesh>
          <mesh position={[-0.07, 0.39, -0.04]} material={m.leafFoliage} castShadow>
            <sphereGeometry args={[0.105, 10, 10]} />
          </mesh>
        </group>
      ) : (
        <group position={[0, h + 0.08, 0]}>
          {/* Multi-puff lush boxwood shrub */}
          <mesh position={[0, 0.09, 0]} material={m.leafFoliage} castShadow>
            <icosahedronGeometry args={[size === 'sm' ? 0.13 : 0.16, 1]} />
          </mesh>
          <mesh
            position={[size === 'wide' ? -0.2 : -0.09, 0.05, 0.04]}
            material={m.leafFoliage}
            castShadow
          >
            <sphereGeometry args={[size === 'sm' ? 0.1 : 0.13, 10, 10]} />
          </mesh>
          <mesh
            position={[size === 'wide' ? 0.2 : 0.1, 0.06, -0.04]}
            material={m.leafFoliage}
            castShadow
          >
            <sphereGeometry args={[size === 'sm' ? 0.095 : 0.125, 10, 10]} />
          </mesh>
          {size === 'wide' && (
            <mesh position={[0.02, 0.12, -0.03]} material={m.leafFoliage} castShadow>
              <sphereGeometry args={[0.14, 10, 10]} />
            </mesh>
          )}
        </group>
      )}
    </group>
  );
}

function RooftopHVAC({
  position,
  m,
  scale = 1,
}: {
  position: [number, number, number];
  m: SharedMaterials;
  scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      {/* Steel mounting curb */}
      <mesh position={[0, 0.04, 0]} material={m.darkSteel} castShadow>
        <boxGeometry args={[0.72, 0.08, 0.56]} />
      </mesh>
      {/* Galvanized sheet-metal unit housing */}
      <mesh position={[0, 0.22, 0]} material={m.chrome} castShadow receiveShadow>
        <boxGeometry args={[0.66, 0.28, 0.5]} />
      </mesh>
      {/* Fan shroud & dark louver grill */}
      <mesh position={[-0.12, 0.37, 0]} material={m.darkSteel}>
        <cylinderGeometry args={[0.16, 0.17, 0.04, 14]} />
      </mesh>
      <mesh position={[0.18, 0.37, 0]} material={m.darkSlate}>
        <boxGeometry args={[0.18, 0.03, 0.3]} />
      </mesh>
      {/* Side sheet-metal duct elbow */}
      <mesh position={[0.42, 0.18, 0]} material={m.chrome} castShadow>
        <boxGeometry args={[0.24, 0.16, 0.22]} />
      </mesh>
      <mesh position={[0.49, 0.08, 0]} material={m.chrome}>
        <boxGeometry args={[0.12, 0.16, 0.2]} />
      </mesh>
    </group>
  );
}

function Chimney({
  position,
  height = 1.4,
  m,
  brick = false,
}: {
  position: [number, number, number];
  height?: number;
  m: SharedMaterials;
  brick?: boolean;
}) {
  return (
    <group position={position}>
      <mesh position={[0, height / 2, 0]} material={brick ? m.brickRed : m.limestoneAshlar} castShadow receiveShadow>
        <boxGeometry args={[0.48, height, 0.48]} />
      </mesh>
      {/* Corbeled stone cap */}
      <mesh position={[0, height + 0.05, 0]} material={m.stoneTrim} castShadow>
        <boxGeometry args={[0.6, 0.1, 0.6]} />
      </mesh>
      {/* Dual terracotta chimney pots */}
      {[-0.11, 0.11].map((x) => (
        <mesh key={x} position={[x, height + 0.18, 0]} material={m.terracottaPot} castShadow>
          <cylinderGeometry args={[0.065, 0.08, 0.18, 10]} />
        </mesh>
      ))}
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Selection Perimeter Frame (Delta Accumulator - ZERO getElapsedTime())     */
/* -------------------------------------------------------------------------- */

function SelectionFrame({
  width,
  depth,
  color,
  active,
  selected,
}: {
  width: number;
  depth: number;
  color: string;
  active: boolean;
  selected: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const timeRef = useRef(0);

  const frameMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0,
        toneMapped: false,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    frameMat.color.set(color);
    frameMat.emissive.set(color);
  }, [color, frameMat]);

  useEffect(() => () => frameMat.dispose(), [frameMat]);

  const pad = 0.22;
  const bar = 0.09;
  const w = width + pad * 2;
  const d = depth + pad * 2;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const pulse = selected ? 0.85 + Math.sin(timeRef.current * 3.2) * 0.15 : 1;
    const targetOpacity = selected ? 0.92 * pulse : active ? 0.68 : 0;

    frameMat.opacity = THREE.MathUtils.damp(frameMat.opacity, targetOpacity, 10, dt);
    frameMat.emissiveIntensity = THREE.MathUtils.damp(
      frameMat.emissiveIntensity,
      selected ? 1.55 * pulse : active ? 1.1 : 0,
      10,
      dt,
    );
    if (groupRef.current) {
      groupRef.current.visible = frameMat.opacity > 0.01 || active || selected;
    }
  });

  return (
    <group ref={groupRef} position={[0, 0.04, 0]}>
      <mesh position={[0, 0, d / 2 - bar / 2]} rotation={[-Math.PI / 2, 0, 0]} material={frameMat}>
        <planeGeometry args={[w, bar]} />
      </mesh>
      <mesh position={[0, 0, -d / 2 + bar / 2]} rotation={[-Math.PI / 2, 0, 0]} material={frameMat}>
        <planeGeometry args={[w, bar]} />
      </mesh>
      <mesh position={[w / 2 - bar / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={frameMat}>
        <planeGeometry args={[bar, d - bar * 2]} />
      </mesh>
      <mesh position={[-w / 2 + bar / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={frameMat}>
        <planeGeometry args={[bar, d - bar * 2]} />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  1. Town Hall — Steiger HQ                                                 */
/* -------------------------------------------------------------------------- */

function TownHallModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  const isNight = useContext(NightModeContext);
  const pedimentGeo = useMemo(() => gableGeometry(4.55, 0.82, 0.42), []);

  const clockTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#faf7ee';
      ctx.beginPath();
      ctx.arc(128, 128, 124, 0, Math.PI * 2);
      ctx.fill();

      // Inner minute ring
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(128, 128, 108, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#b48a34';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(128, 128, 92, 0, Math.PI * 2);
      ctx.stroke();

      // 12 bold hour tick marks
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const inner = i % 3 === 0 ? 78 : 88;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = i % 3 === 0 ? 9 : 5;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(angle) * inner, 128 + Math.sin(angle) * inner);
        ctx.lineTo(128 + Math.cos(angle) * 104, 128 + Math.sin(angle) * 104);
        ctx.stroke();
      }

      // Hour hand (10 o'clock)
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 - 44, 128 - 28);
      ctx.stroke();

      // Minute hand (2 o'clock)
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + 60, 128 - 38);
      ctx.stroke();

      // Center brass pin
      ctx.fillStyle = '#c89a38';
      ctx.beginPath();
      ctx.arc(128, 128, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      pedimentGeo.dispose();
      clockTexture.dispose();
    };
  }, [pedimentGeo, clockTexture]);

  return (
    <group position={[0, 0.18, 0]}>
      {/* Grand stone staircase with stepped risers & balustrades */}
      <mesh position={[0, 0.055, 1.72]} material={m.limestoneDark} castShadow receiveShadow>
        <boxGeometry args={[3.65, 0.11, 0.85]} />
      </mesh>
      <mesh position={[0, 0.145, 1.56]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[3.35, 0.09, 0.62]} />
      </mesh>
      <mesh position={[0, 0.22, 1.4]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[3.1, 0.08, 0.44]} />
      </mesh>
      {[-1.72, 1.72].map((x) => (
        <group key={`bal-${x}`} position={[x, 0, 1.65]}>
          <mesh position={[0, 0.22, 0]} material={m.stoneTrim} castShadow>
            <boxGeometry args={[0.18, 0.44, 0.72]} />
          </mesh>
          <mesh position={[0, 0.28, 0.38]} material={m.limestoneDark} castShadow>
            <boxGeometry args={[0.24, 0.56, 0.24]} />
          </mesh>
          <mesh position={[0, 0.62, 0.38]} material={m.stoneTrim}>
            <sphereGeometry args={[0.09, 10, 10]} />
          </mesh>
        </group>
      ))}

      {/* Main 2-story dressed limestone civic hall */}
      <mesh position={[0, 1.42, -0.22]} material={m.limestoneAshlar} castShadow receiveShadow>
        <boxGeometry args={[4.52, 2.74, 2.86]} />
      </mesh>
      {/* Rusticated darker plinth band */}
      <mesh position={[0, 0.22, -0.22]} material={m.limestoneDark} castShadow receiveShadow>
        <boxGeometry args={[4.66, 0.32, 3.0]} />
      </mesh>
      {/* Mid-story belt course */}
      <mesh position={[0, 1.4, -0.22]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[4.68, 0.13, 3.02]} />
      </mesh>

      {/* Overhanging slate roof cornice & hipped slate cap */}
      <mesh position={[0, 2.82, -0.14]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[4.88, 0.18, 3.46]} />
      </mesh>
      <mesh position={[0, 2.94, -0.22]} material={m.roofShingles} castShadow receiveShadow>
        <boxGeometry args={[4.62, 0.16, 2.96]} />
      </mesh>

      {/* Triangular classical pediment + overhanging raking cornice */}
      <mesh geometry={pedimentGeo} position={[0, 2.9, 1.46]} material={m.limestoneAshlar} castShadow receiveShadow />
      <mesh position={[-1.18, 3.31, 1.54]} rotation={[0, 0, 0.34]} material={m.stoneTrim} castShadow>
        <boxGeometry args={[2.56, 0.11, 0.44]} />
      </mesh>
      <mesh position={[1.18, 3.31, 1.54]} rotation={[0, 0, -0.34]} material={m.stoneTrim} castShadow>
        <boxGeometry args={[2.56, 0.11, 0.44]} />
      </mesh>

      {/* 4 Fluted Doric Columns with plinth bases & stepped capitals */}
      {[-1.58, -0.62, 0.62, 1.58].map((x) => (
        <group key={x} position={[x, 0.12, 1.44]}>
          <mesh position={[0, 0.16, 0]} material={m.limestoneDark} castShadow receiveShadow>
            <boxGeometry args={[0.38, 0.18, 0.38]} />
          </mesh>
          <mesh position={[0, 0.28, 0]} material={m.stoneTrim}>
            <cylinderGeometry args={[0.16, 0.18, 0.08, 12]} />
          </mesh>
          {/* Main column shaft with subtle fluting ribs */}
          <mesh position={[0, 1.48, 0]} material={m.stuccoWhite} castShadow receiveShadow>
            <cylinderGeometry args={[0.125, 0.15, 2.34, 12]} />
          </mesh>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((fi) => {
            const ang = (fi / 8) * Math.PI * 2;
            return (
              <mesh
                key={fi}
                position={[Math.cos(ang) * 0.128, 1.48, Math.sin(ang) * 0.128]}
                material={m.stoneTrim}
              >
                <boxGeometry args={[0.025, 2.22, 0.025]} />
              </mesh>
            );
          })}
          {/* Doric echinus & abacus capital */}
          <mesh position={[0, 2.66, 0]} material={m.stoneTrim}>
            <cylinderGeometry args={[0.17, 0.125, 0.08, 12]} />
          </mesh>
          <mesh position={[0, 2.74, 0]} material={m.stoneTrim} castShadow>
            <boxGeometry args={[0.38, 0.1, 0.38]} />
          </mesh>
        </group>
      ))}

      {/* Entablature beam */}
      <mesh position={[0, 2.86, 1.3]} material={m.limestoneAshlar} castShadow receiveShadow>
        <boxGeometry args={[4.3, 0.22, 0.72]} />
      </mesh>

      {/* Mahogany double entrance doors */}
      <ArchitecturalDoor
        position={[0, 0.84, 1.22]}
        width={0.96}
        height={1.26}
        m={m}
        double
        style="mahogany"
        step={false}
      />

      {/* Classical mullioned windows on front (2 floors) */}
      {[-1.58, -1.0, 1.0, 1.58].map((x) => (
        <React.Fragment key={`fw-${x}`}>
          <ArchitecturalWindow position={[x, 0.88, 1.22]} width={0.42} height={0.68} m={m} frameMat={m.darkSteel} />
          <ArchitecturalWindow position={[x, 2.04, 1.22]} width={0.42} height={0.72} m={m} frameMat={m.darkSteel} arch />
        </React.Fragment>
      ))}
      <ArchitecturalWindow position={[0, 2.04, 1.22]} width={0.62} height={0.74} m={m} frameMat={m.darkSteel} arch />

      {/* Side civic windows */}
      {[-0.9, 0.2].map((z) => (
        <React.Fragment key={`sw-${z}`}>
          <ArchitecturalWindow
            position={[-2.27, 2.04, z]}
            rotation={[0, -Math.PI / 2, 0]}
            width={0.46}
            height={0.7}
            m={m}
          />
          <ArchitecturalWindow
            position={[2.27, 2.04, z]}
            rotation={[0, Math.PI / 2, 0]}
            width={0.46}
            height={0.7}
            m={m}
          />
        </React.Fragment>
      ))}

      {/* Flanking stone topiary planters */}
      <PlanterBox position={[-2.18, 0, 1.55]} m={m} style="concrete" topiary />
      <PlanterBox position={[2.18, 0, 1.55]} m={m} style="concrete" topiary />

      {/* Slate-shingled tiered clock tower */}
      <group position={[0, 3.0, -0.18]}>
        <mesh position={[0, 0.72, 0]} material={m.limestoneAshlar} castShadow receiveShadow>
          <boxGeometry args={[1.44, 1.44, 1.44]} />
        </mesh>
        {/* Corner stone quoins */}
        {[
          [-0.72, 0.72],
          [0.72, 0.72],
          [-0.72, -0.72],
          [0.72, -0.72],
        ].map(([qx, qz], i) => (
          <mesh key={i} position={[qx, 0.72, qz]} material={m.stoneTrim}>
            <boxGeometry args={[0.14, 1.42, 0.14]} />
          </mesh>
        ))}
        <mesh position={[0, 1.5, 0]} material={m.stoneTrim} castShadow>
          <boxGeometry args={[1.64, 0.14, 1.64]} />
        </mesh>
        {/* Slate shingled cupola spire */}
        <mesh position={[0, 1.98, 0]} rotation={[0, Math.PI / 4, 0]} material={m.roofShingles} castShadow>
          <coneGeometry args={[1.14, 0.88, 4]} />
        </mesh>
        {/* Brass finial spire */}
        <mesh position={[0, 2.52, 0]} material={m.brass} castShadow>
          <cylinderGeometry args={[0.022, 0.048, 0.38, 10]} />
        </mesh>
        <mesh position={[0, 2.46, 0]} material={m.brass}>
          <sphereGeometry args={[0.068, 10, 10]} />
        </mesh>

        {/* High-detail circular clock face */}
        <group position={[0, 0.8, 0.73]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.brass}>
            <cylinderGeometry args={[0.45, 0.45, 0.06, 28]} />
          </mesh>
          <mesh position={[0, 0, 0.033]}>
            <circleGeometry args={[0.39, 28]} />
            <meshStandardMaterial
              map={clockTexture}
              emissiveMap={clockTexture}
              emissive="#fef3c7"
              emissiveIntensity={isNight ? 0.95 : 0.08}
              roughness={0.35}
            />
          </mesh>
        </group>
      </group>

      <FacadeSign
        text={b.signText}
        position={[0, 2.66, 1.68]}
        width={2.68}
        height={0.36}
        bgColor="#1e293b"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. Shop — Jozi Student Hub                                                */
/* -------------------------------------------------------------------------- */

function ShopModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  const gableGeo = useMemo(() => gableGeometry(3.86, 0.92, 2.94), []);
  useEffect(() => () => gableGeo.dispose(), [gableGeo]);

  return (
    <group position={[0, 0.18, 0]}>
      {/* Warm brick lower storefront */}
      <mesh position={[0, 0.86, -0.15]} material={m.brickRed} castShadow receiveShadow>
        <boxGeometry args={[3.76, 1.72, 2.86]} />
      </mesh>
      {/* Stone belt course */}
      <mesh position={[0, 1.74, -0.15]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[3.9, 0.11, 3.0]} />
      </mesh>
      {/* Warm stucco upper frieze */}
      <mesh position={[0, 2.08, -0.15]} material={m.stuccoWarm} castShadow receiveShadow>
        <boxGeometry args={[3.78, 0.62, 2.88]} />
      </mesh>

      {/* Pitched terracotta roof with overhanging eaves & fascia trim */}
      <mesh geometry={gableGeo} position={[0, 2.38, -0.15]} material={m.stuccoWarm} castShadow />
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * 1.06, 2.82, -0.15]}
          rotation={[0, 0, -side * 0.44]}
        >
          <mesh material={m.roofTerracotta} castShadow receiveShadow>
            <boxGeometry args={[2.32, 0.12, 3.26]} />
          </mesh>
          <mesh position={[side * 1.12, -0.04, 0]} material={m.woodCedarDark}>
            <boxGeometry args={[0.08, 0.16, 3.28]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 3.3, -0.15]} material={m.terracottaPot} castShadow>
        <cylinderGeometry args={[0.09, 0.09, 3.28, 8]} />
      </mesh>
      <Chimney position={[1.25, 2.6, -0.78]} height={0.95} m={m} brick />

      {/* Scalloped striped amber-and-cream canvas awning + iron brackets */}
      <group position={[0, 1.56, 1.54]}>
        {[-1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5].map((x, idx) => {
          const stripeColor = idx % 2 === 0 ? '#d97706' : '#fef3c7';
          return (
            <group key={x} position={[x, 0, 0]}>
              <mesh rotation={[0.42, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.49, 0.06, 0.78]} />
                <meshStandardMaterial color={stripeColor} roughness={0.86} />
              </mesh>
              {/* Scalloped front valance tab */}
              <mesh position={[0, -0.2, 0.36]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.24, 0.24, 0.045, 12, 1, false, -Math.PI / 2, Math.PI]} />
                <meshStandardMaterial color={stripeColor} roughness={0.86} />
              </mesh>
            </group>
          );
        })}
        {/* Dark iron side support brackets */}
        {[-1.72, 1.72].map((bx) => (
          <mesh key={bx} position={[bx, -0.16, -0.06]} rotation={[-0.65, 0, 0]} material={m.darkSteel}>
            <boxGeometry args={[0.05, 0.05, 0.58]} />
          </mesh>
        ))}
      </group>

      {/* Recessed framed shopfront display windows with miniature stocked shelves */}
      {[-1.12, 1.12].map((x) => (
        <group key={x} position={[x, 0.74, 1.29]}>
          <ArchitecturalWindow
            position={[0, 0, 0]}
            width={1.18}
            height={1.12}
            m={m}
            frameMat={m.woodCedarDark}
            mullions="vertical"
            glassMat={m.clearGlass}
          />
          {/* Warm lit interior backing & shelves */}
          <mesh position={[0, 0, -0.08]} material={m.windowGlass}>
            <boxGeometry args={[1.04, 0.98, 0.02]} />
          </mesh>
          <mesh position={[0, -0.08, -0.04]} material={m.woodCedarDark}>
            <boxGeometry args={[0.98, 0.04, 0.1]} />
          </mesh>
          <mesh position={[-0.26, 0.06, -0.04]}>
            <boxGeometry args={[0.22, 0.24, 0.08]} />
            <meshStandardMaterial color="#b45309" roughness={0.68} />
          </mesh>
          <mesh position={[0.06, 0.03, -0.04]}>
            <boxGeometry args={[0.2, 0.18, 0.08]} />
            <meshStandardMaterial color="#0f766e" roughness={0.68} />
          </mesh>
          <mesh position={[0.3, -0.3, -0.04]}>
            <boxGeometry args={[0.26, 0.22, 0.08]} />
            <meshStandardMaterial color="#475569" roughness={0.72} />
          </mesh>
        </group>
      ))}

      {/* Wooden shop entry door */}
      <ArchitecturalDoor position={[0, 0.68, 1.29]} width={0.78} height={1.24} m={m} double={false} style="wood" />

      {/* Two flanking potted terracotta topiary planters */}
      <PlanterBox position={[-1.98, 0, 1.48]} m={m} style="terracotta" size="sm" topiary />
      <PlanterBox position={[1.98, 0, 1.48]} m={m} style="terracotta" size="sm" topiary />

      {/* Sculpted rooftop tote-bag sign */}
      <group position={[0, 3.68, 0.45]}>
        <mesh castShadow>
          <boxGeometry args={[0.66, 0.7, 0.28]} />
          <meshStandardMaterial color={b.accentColor} roughness={0.46} />
        </mesh>
        <mesh position={[0, 0.35, 0]}>
          <torusGeometry args={[0.17, 0.04, 10, 20, Math.PI]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.38} metalness={0.22} />
        </mesh>
      </group>

      <FacadeSign
        text={b.signText}
        position={[0, 2.06, 1.33]}
        width={3.15}
        height={0.4}
        bgColor="#292524"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. Gym — TKO Boxing Club                                                  */
/* -------------------------------------------------------------------------- */

function GymModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Dark brick industrial warehouse body */}
      <mesh position={[0, 1.22, -0.1]} material={m.brickDark} castShadow receiveShadow>
        <boxGeometry args={[3.96, 2.44, 2.94]} />
      </mesh>
      {/* Stone concrete base course */}
      <mesh position={[0, 0.14, -0.1]} material={m.limestoneDark} castShadow receiveShadow>
        <boxGeometry args={[4.08, 0.28, 3.06]} />
      </mesh>

      {/* Vertical charcoal steel I-beam pilasters */}
      {[-1.98, -0.78, 0.78, 1.98].map((x) => (
        <group key={x} position={[x, 1.24, 1.36]}>
          <mesh material={m.darkSteel} castShadow>
            <boxGeometry args={[0.08, 2.48, 0.16]} />
          </mesh>
          <mesh position={[0, 0, 0.08]} material={m.darkSteel} castShadow>
            <boxGeometry args={[0.2, 2.48, 0.045]} />
          </mesh>
        </group>
      ))}

      {/* Corrugated metal parapet roof + coping cap */}
      <mesh position={[0, 2.5, -0.08]} material={m.darkSteel} castShadow receiveShadow>
        <boxGeometry args={[4.22, 0.22, 3.2]} />
      </mesh>
      <mesh position={[0, 2.58, -0.08]} material={m.roofMetal} castShadow receiveShadow>
        <boxGeometry args={[3.86, 0.12, 2.86]} />
      </mesh>
      {/* Parapet rim walls */}
      <mesh position={[0, 2.66, 1.44]} material={m.darkSlate} castShadow>
        <boxGeometry args={[4.2, 0.16, 0.12]} />
      </mesh>
      <mesh position={[0, 2.66, -1.6]} material={m.darkSlate} castShadow>
        <boxGeometry args={[4.2, 0.16, 0.12]} />
      </mesh>
      {/* Rooftop HVAC ducting */}
      <RooftopHVAC position={[-1.18, 2.64, -0.45]} m={m} scale={0.95} />

      {/* Tall mullioned industrial loft windows revealing boxing ring & heavy bag */}
      {[-1.36, 1.36].map((x) => (
        <group key={x} position={[x, 1.05, 1.38]}>
          <ArchitecturalWindow
            position={[0, 0, 0]}
            width={1.06}
            height={1.42}
            m={m}
            frameMat={m.darkSteel}
            mullions="industrial"
            glassMat={m.clearGlass}
          />
          <mesh position={[0, 0, -0.08]} material={m.windowGlass}>
            <boxGeometry args={[0.96, 1.3, 0.02]} />
          </mesh>
          {/* Interior gym floor mat */}
          <mesh position={[0, -0.62, -0.04]} material={m.darkSlate}>
            <boxGeometry args={[0.92, 0.08, 0.1]} />
          </mesh>
        </group>
      ))}
      {/* Hanging red leather heavy bag inside left window */}
      <group position={[-1.36, 1.15, 1.34]}>
        <mesh position={[0, 0.42, 0]} material={m.chrome}>
          <cylinderGeometry args={[0.018, 0.018, 0.46, 8]} />
        </mesh>
        <mesh castShadow>
          <cylinderGeometry args={[0.14, 0.14, 0.62, 12]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.44} />
        </mesh>
      </group>
      {/* Boxing ring corner posts & ropes inside right window */}
      <group position={[1.36, 0.72, 1.34]}>
        <mesh position={[-0.32, 0.18, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.56, 8]} />
          <meshStandardMaterial color="#dc2626" roughness={0.45} />
        </mesh>
        <mesh position={[0.32, 0.18, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.56, 8]} />
          <meshStandardMaterial color="#2563eb" roughness={0.45} />
        </mesh>
        {[0.08, 0.22, 0.36].map((ry) => (
          <mesh key={ry} position={[0, ry, 0]}>
            <boxGeometry args={[0.64, 0.022, 0.022]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.6} />
          </mesh>
        ))}
      </group>

      {/* Framed glass gym entry */}
      <ArchitecturalDoor position={[0, 0.76, 1.38]} width={1.06} height={1.32} m={m} double style="glass" />

      <PlanterBox position={[-2.05, 0, 1.62]} m={m} style="slate" size="sm" />
      <PlanterBox position={[2.05, 0, 1.62]} m={m} style="slate" size="sm" />

      {/* Rooftop TKO Header + Sculpted Chrome & Iron Barbell Emblem */}
      <FacadeSign
        text={b.signText}
        position={[0, 2.94, 1.24]}
        width={2.95}
        height={0.44}
        bgColor="#111827"
        textColor="#fef2f2"
        accentColor="#ef4444"
      />
      <group position={[0, 3.38, 0.62]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={m.chrome} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 1.56, 12]} />
        </mesh>
        {[-0.64, 0.64].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.25, 0.25, 0.095, 16]} />
              <meshStandardMaterial color="#dc2626" roughness={0.42} metalness={0.38} />
            </mesh>
            <mesh
              position={[x > 0 ? -0.1 : 0.1, 0, 0]}
              rotation={[0, 0, Math.PI / 2]}
              material={m.darkSlate}
              castShadow
            >
              <cylinderGeometry args={[0.185, 0.185, 0.08, 16]} />
            </mesh>
            <mesh position={[x > 0 ? 0.08 : -0.08, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={m.chrome}>
              <cylinderGeometry args={[0.075, 0.075, 0.055, 12]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  4. Church — New Life Baptist                                              */
/* -------------------------------------------------------------------------- */

function ChurchModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  const roofGable = useMemo(() => gableGeometry(3.26, 1.32, 3.22), []);
  const porchGable = useMemo(() => gableGeometry(1.76, 0.72, 0.92), []);
  const gothicPane = useMemo(() => gothicArchGeometry(0.42, 0.98, 0.045), []);
  const gothicFrame = useMemo(() => gothicArchGeometry(0.52, 1.08, 0.07), []);

  useEffect(() => {
    return () => {
      roofGable.dispose();
      porchGable.dispose();
      gothicPane.dispose();
      gothicFrame.dispose();
    };
  }, [roofGable, porchGable, gothicPane, gothicFrame]);

  const stainedMats = [m.stainedAmber, m.stainedBlue, m.stainedEmerald];

  return (
    <group position={[0, 0.18, 0]}>
      {/* Dressed limestone foundation */}
      <mesh position={[0, 0.16, -0.22]} material={m.limestoneAshlar} castShadow receiveShadow>
        <boxGeometry args={[3.32, 0.32, 3.36]} />
      </mesh>
      {/* Stone entry steps */}
      <mesh position={[0, 0.06, 1.98]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[2.2, 0.12, 0.66]} />
      </mesh>
      <mesh position={[0, 0.14, 1.82]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.1, 0.42]} />
      </mesh>

      {/* Main white stucco sanctuary nave */}
      <mesh position={[0, 1.18, -0.24]} material={m.stuccoWhite} castShadow receiveShadow>
        <boxGeometry args={[3.16, 1.96, 3.16]} />
      </mesh>
      {/* Gable end triangles */}
      <mesh geometry={roofGable} position={[0, 2.15, -0.24]} material={m.stuccoWhite} castShadow />
      {/* Steep pitched shingled roof planes with timber eaves */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.92, 2.74, -0.24]} rotation={[0, 0, -side * 0.68]}>
          <mesh material={m.roofShingles} castShadow receiveShadow>
            <boxGeometry args={[2.32, 0.12, 3.58]} />
          </mesh>
          <mesh position={[side * 1.12, -0.04, 0]} material={m.woodCedarDark}>
            <boxGeometry args={[0.08, 0.16, 3.6]} />
          </mesh>
        </group>
      ))}

      {/* Cross-gable welcoming entry porch */}
      <group position={[0, 0, 1.48]}>
        <mesh position={[0, 0.94, 0.08]} material={m.stuccoWhite} castShadow receiveShadow>
          <boxGeometry args={[1.64, 1.64, 0.84]} />
        </mesh>
        <mesh geometry={porchGable} position={[0, 1.76, 0.08]} material={m.stuccoWhite} castShadow />
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * 0.54, 2.08, 0.1]}
            rotation={[0, 0, -side * 0.68]}
            material={m.roofShingles}
            castShadow
          >
            <boxGeometry args={[1.38, 0.1, 1.06]} />
          </mesh>
        ))}
        {/* Timber double sanctuary doors */}
        <ArchitecturalDoor
          position={[0, 0.72, 0.52]}
          width={0.86}
          height={1.16}
          m={m}
          double
          style="mahogany"
          step={false}
        />
      </group>

      {/* Tall paneled bell steeple tower */}
      <group position={[0, 0, 1.14]}>
        <mesh position={[0, 1.98, 0]} material={m.stuccoWhite} castShadow receiveShadow>
          <boxGeometry args={[1.42, 3.74, 1.28]} />
        </mesh>
        {/* Corner trim pilasters */}
        {[
          [-0.7, 0.63],
          [0.7, 0.63],
          [-0.7, -0.63],
          [0.7, -0.63],
        ].map(([px, pz], i) => (
          <mesh key={i} position={[px, 1.98, pz]} material={m.stoneTrim}>
            <boxGeometry args={[0.12, 3.72, 0.12]} />
          </mesh>
        ))}

        {/* Stained-glass rose roundel above porch */}
        <group position={[0, 2.52, 0.66]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.darkSteel}>
            <cylinderGeometry args={[0.36, 0.36, 0.06, 20]} />
          </mesh>
          <mesh position={[0, 0, 0.025]} rotation={[Math.PI / 2, 0, 0]} material={m.stainedAmber}>
            <cylinderGeometry args={[0.29, 0.29, 0.03, 18]} />
          </mesh>
          <mesh position={[0, 0, 0.045]} material={m.darkSteel}>
            <boxGeometry args={[0.04, 0.58, 0.02]} />
          </mesh>
          <mesh position={[0, 0, 0.045]} material={m.darkSteel}>
            <boxGeometry args={[0.58, 0.04, 0.02]} />
          </mesh>
        </group>

        {/* Dark louvered belfry vents on all 4 faces */}
        {[
          { pos: [0, 3.24, 0.65] as [number, number, number], rot: [0, 0, 0] as [number, number, number] },
          { pos: [0, 3.24, -0.65] as [number, number, number], rot: [0, Math.PI, 0] as [number, number, number] },
          { pos: [0.72, 3.24, 0] as [number, number, number], rot: [0, Math.PI / 2, 0] as [number, number, number] },
          { pos: [-0.72, 3.24, 0] as [number, number, number], rot: [0, -Math.PI / 2, 0] as [number, number, number] },
        ].map((face, fi) => (
          <group key={fi} position={face.pos} rotation={face.rot}>
            <mesh material={m.darkSlate}>
              <boxGeometry args={[0.58, 0.72, 0.04]} />
            </mesh>
            {[-0.22, -0.07, 0.08, 0.23].map((ly) => (
              <mesh key={ly} position={[0, ly, 0.03]} rotation={[0.4, 0, 0]} material={m.woodCedarDark}>
                <boxGeometry args={[0.52, 0.055, 0.05]} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Steeple collar cornice & steep shingled spire */}
        <mesh position={[0, 3.88, 0]} material={m.stoneTrim} castShadow>
          <boxGeometry args={[1.58, 0.14, 1.44]} />
        </mesh>
        <mesh position={[0, 4.62, 0]} rotation={[0, Math.PI / 4, 0]} material={m.roofShingles} castShadow>
          <coneGeometry args={[0.98, 1.38, 4]} />
        </mesh>

        {/* Beveled brushed-gold 3D Cross crowning the spire */}
        <group position={[0, 5.56, 0]}>
          <mesh material={m.brass} castShadow>
            <boxGeometry args={[0.1, 0.78, 0.1]} />
          </mesh>
          <mesh position={[0, 0.14, 0]} material={m.brass} castShadow>
            <boxGeometry args={[0.52, 0.1, 0.1]} />
          </mesh>
          <mesh position={[0, -0.38, 0]} material={m.brass}>
            <cylinderGeometry args={[0.09, 0.12, 0.08, 10]} />
          </mesh>
        </group>
      </group>

      {/* Recessed Gothic-pointed arched stained-glass windows on nave sides */}
      {[-1.08, -0.18, 0.72].map((z, idx) => (
        <React.Fragment key={`gw-${z}`}>
          {[-1, 1].map((side) => (
            <group
              key={side}
              position={[side * 1.59, 0.76, z]}
              rotation={[0, side * Math.PI / 2, 0]}
            >
              <mesh geometry={gothicFrame} material={m.stoneTrim} castShadow />
              <mesh geometry={gothicPane} position={[0, 0.02, 0.02]} material={stainedMats[idx % 3]} />
              <mesh position={[0, 0.48, 0.048]} material={m.darkSteel}>
                <boxGeometry args={[0.032, 0.88, 0.022]} />
              </mesh>
              <mesh position={[0, 0.42, 0.048]} material={m.darkSteel}>
                <boxGeometry args={[0.38, 0.032, 0.022]} />
              </mesh>
              <mesh position={[0, -0.02, 0.05]} material={m.stoneTrim}>
                <boxGeometry args={[0.58, 0.06, 0.12]} />
              </mesh>
            </group>
          ))}
        </React.Fragment>
      ))}

      <PlanterBox position={[-1.48, 0, 1.88]} m={m} style="concrete" size="sm" />
      <PlanterBox position={[1.48, 0, 1.88]} m={m} style="concrete" size="sm" />

      <FacadeSign
        text={b.signText}
        position={[0, 1.98, 2.02]}
        width={2.5}
        height={0.34}
        bgColor="#292524"
        accentColor="#d4a23a"
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  5. Internet Café — DocStudio                                              */
/* -------------------------------------------------------------------------- */

function UmbrellaTable({
  position,
  accentColor,
  m,
}: {
  position: [number, number, number];
  accentColor: string;
  m: SharedMaterials;
}) {
  return (
    <group position={position}>
      {/* Bistro pedestal table */}
      <mesh position={[0, 0.03, 0]} material={m.darkSteel} castShadow>
        <cylinderGeometry args={[0.18, 0.22, 0.05, 12]} />
      </mesh>
      <mesh position={[0, 0.26, 0]} material={m.darkSteel}>
        <cylinderGeometry args={[0.035, 0.035, 0.48, 8]} />
      </mesh>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.36, 0.36, 0.05, 16]} />
        <meshStandardMaterial color="#f5f0e6" roughness={0.55} />
      </mesh>

      {/* Two miniature café chairs */}
      {[-0.44, 0.44].map((cx, ci) => (
        <group key={ci} position={[cx, 0, 0]} rotation={[0, ci === 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <mesh position={[0, 0.28, 0]} material={m.woodCedarDark} castShadow>
            <boxGeometry args={[0.24, 0.04, 0.24]} />
          </mesh>
          <mesh position={[0, 0.44, -0.1]} material={m.woodCedarDark} castShadow>
            <boxGeometry args={[0.24, 0.28, 0.04]} />
          </mesh>
          {[
            [-0.09, 0.09],
            [0.09, 0.09],
            [-0.09, -0.09],
            [0.09, -0.09],
          ].map(([lx, lz], li) => (
            <mesh key={li} position={[lx, 0.14, lz]} material={m.darkSteel}>
              <cylinderGeometry args={[0.014, 0.014, 0.28, 6]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Octagonal ribbed fabric café umbrella */}
      <mesh position={[0, 0.94, 0]} material={m.darkSteel}>
        <cylinderGeometry args={[0.022, 0.022, 0.9, 8]} />
      </mesh>
      <mesh position={[0, 1.34, 0]} castShadow>
        <coneGeometry args={[0.64, 0.27, 8]} />
        <meshStandardMaterial color={accentColor} roughness={0.78} />
      </mesh>
      <mesh position={[0, 1.49, 0]} material={m.brass}>
        <sphereGeometry args={[0.036, 8, 8]} />
      </mesh>
    </group>
  );
}

function InternetCafeModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Warm brick lower base */}
      <mesh position={[0, 0.56, -0.35]} material={m.brickRed} castShadow receiveShadow>
        <boxGeometry args={[4.02, 1.12, 2.54]} />
      </mesh>
      {/* Cedar slat modern café upper body */}
      <mesh position={[0, 1.64, -0.35]} material={m.woodCedar} castShadow receiveShadow>
        <boxGeometry args={[4.0, 1.12, 2.52]} />
      </mesh>
      {/* Architectural vertical cedar feature slats */}
      {[-1.82, -1.64, 1.64, 1.82].map((x) => (
        <mesh key={x} position={[x, 1.15, 0.95]} material={m.woodCedarDark} castShadow>
          <boxGeometry args={[0.07, 2.2, 0.08]} />
        </mesh>
      ))}

      {/* Metal angled overhang roof with under-eave warm downlights */}
      <group position={[0, 2.28, -0.22]} rotation={[0.06, 0, 0]}>
        <mesh material={m.roofMetal} castShadow receiveShadow>
          <boxGeometry args={[4.38, 0.18, 3.16]} />
        </mesh>
        <mesh position={[0, -0.04, 1.56]} material={m.darkSteel}>
          <boxGeometry args={[4.4, 0.14, 0.08]} />
        </mesh>
        {[-1.4, -0.46, 0.46, 1.4].map((lx) => (
          <mesh key={lx} position={[lx, -0.1, 1.32]} material={m.sconceGlow}>
            <cylinderGeometry args={[0.055, 0.055, 0.02, 10]} />
          </mesh>
        ))}
      </group>

      {/* Wide mullioned storefront showing glowing interior computer monitors */}
      <group position={[0, 0.96, 0.92]}>
        <ArchitecturalWindow
          position={[-0.78, 0, 0]}
          width={1.66}
          height={1.48}
          m={m}
          frameMat={m.darkSteel}
          mullions="vertical"
          glassMat={m.clearGlass}
        />
        <ArchitecturalWindow
          position={[0.78, 0, 0]}
          width={1.66}
          height={1.48}
          m={m}
          frameMat={m.darkSteel}
          mullions="vertical"
          glassMat={m.clearGlass}
        />
        <mesh position={[0, 0, -0.12]} material={m.windowGlass}>
          <boxGeometry args={[3.1, 1.32, 0.02]} />
        </mesh>
        {[-1.08, 0, 1.08].map((x) => (
          <group key={x} position={[x, -0.34, -0.05]}>
            <mesh material={m.woodCedarDark}>
              <boxGeometry args={[0.74, 0.07, 0.24]} />
            </mesh>
            <mesh position={[0, 0.22, -0.04]} material={m.screenGlow}>
              <boxGeometry args={[0.42, 0.26, 0.04]} />
            </mesh>
            <mesh position={[0, 0.07, -0.04]} material={m.darkSteel}>
              <boxGeometry args={[0.08, 0.08, 0.04]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Sculpted rooftop desktop monitor emblem */}
      <group position={[0, 2.86, 0.34]}>
        <mesh position={[0, -0.28, 0]} material={m.darkSteel}>
          <boxGeometry args={[0.48, 0.08, 0.28]} />
        </mesh>
        <mesh position={[0, -0.1, 0]} material={m.chrome}>
          <boxGeometry args={[0.12, 0.28, 0.1]} />
        </mesh>
        <mesh position={[0, 0.18, 0]} material={m.darkSteel} castShadow>
          <boxGeometry args={[1.08, 0.68, 0.1]} />
        </mesh>
        <mesh position={[0, 0.18, 0.06]} material={m.screenGlow}>
          <boxGeometry args={[0.94, 0.54, 0.02]} />
        </mesh>
      </group>

      {/* Two detailed sidewalk bistro tables with chairs & octagonal umbrellas */}
      <UmbrellaTable position={[-1.22, 0, 1.66]} accentColor={b.accentColor} m={m} />
      <UmbrellaTable position={[1.22, 0, 1.66]} accentColor={b.accentColor} m={m} />

      <FacadeSign
        text={b.signText}
        position={[0, 2.34, 1.38]}
        width={2.85}
        height={0.38}
        bgColor="#0f172a"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  6. Club — Chat.SO                                                         */
/* -------------------------------------------------------------------------- */

function ClubModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  const barRefs = useRef<(THREE.Mesh | null)[]>([]);
  const marqueeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const timeRef = useRef(0);
  const ropeGeo = useMemo(() => velvetRopeGeometry(0.5, 0.09), []);

  useEffect(() => () => ropeGeo.dispose(), [ropeGeo]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;
    barRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const h = 0.52 + (Math.sin(t * (3.1 + i * 0.55) + i * 1.4) * 0.5 + 0.5) * 0.88;
      mesh.scale.y = h;
      mesh.position.y = (0.66 * h) / 2;
    });
    if (marqueeMatRef.current) {
      marqueeMatRef.current.emissiveIntensity = 1.05 + Math.sin(t * 2.8) * 0.35;
    }
  });

  return (
    <group position={[0, 0.18, 0]}>
      {/* Dark brick & fluted slate nightclub body */}
      <mesh position={[0, 1.18, -0.15]} material={m.brickDark} castShadow receiveShadow>
        <boxGeometry args={[3.96, 2.36, 2.74]} />
      </mesh>
      {/* Fluted dark slate side panels */}
      {[-1.78, -1.58, -1.38, 1.38, 1.58, 1.78].map((x) => (
        <mesh key={x} position={[x, 1.18, 1.24]} material={m.darkSlate} castShadow>
          <boxGeometry args={[0.1, 2.26, 0.08]} />
        </mesh>
      ))}
      {/* Parapet cap + rooftop HVAC */}
      <mesh position={[0, 2.4, -0.15]} material={m.darkSlate} castShadow receiveShadow>
        <boxGeometry args={[4.14, 0.14, 2.92]} />
      </mesh>
      <RooftopHVAC position={[-1.3, 2.47, -0.68]} m={m} scale={0.78} />

      {/* Cantilevered dark steel & warm brass VIP canopy */}
      <mesh position={[0, 1.56, 1.5]} material={m.darkSlate} castShadow receiveShadow>
        <boxGeometry args={[2.56, 0.14, 0.96]} />
      </mesh>
      <mesh position={[0, 1.56, 1.98]} material={m.brass}>
        <boxGeometry args={[2.58, 0.08, 0.04]} />
      </mesh>
      <mesh position={[0, 1.48, 1.6]}>
        <boxGeometry args={[2.32, 0.04, 0.7]} />
        <meshStandardMaterial
          ref={marqueeMatRef}
          color={b.accentColor}
          emissive={b.accentColor}
          emissiveIntensity={1.25}
          toneMapped={false}
        />
      </mesh>

      {/* Upper backlit frosted lounge windows */}
      {[-1.02, 1.02].map((x) => (
        <ArchitecturalWindow
          key={x}
          position={[x, 1.96, 1.24]}
          width={0.62}
          height={0.34}
          m={m}
          frameMat={m.brass}
          mullions="none"
          sill={false}
          lintel={false}
          glassMat={m.frostedLounge}
        />
      ))}

      {/* Recessed glowing glass double doors */}
      <ArchitecturalDoor position={[0, 0.72, 1.24]} width={1.08} height={1.34} m={m} double style="glass" />

      {/* Brushed-brass stanchions with draped crimson velvet ropes */}
      {[-0.98, -0.48, 0.48, 0.98].map((x) => (
        <group key={x} position={[x, 0, 1.68]}>
          <mesh position={[0, 0.03, 0]} material={m.brass} castShadow>
            <cylinderGeometry args={[0.075, 0.085, 0.06, 12]} />
          </mesh>
          <mesh position={[0, 0.27, 0]} material={m.brass} castShadow>
            <cylinderGeometry args={[0.024, 0.028, 0.46, 10]} />
          </mesh>
          <mesh position={[0, 0.51, 0]} material={m.brass}>
            <sphereGeometry args={[0.038, 10, 10]} />
          </mesh>
        </group>
      ))}
      <mesh geometry={ropeGeo} position={[-0.73, 0.43, 1.68]} material={m.velvetRed} castShadow />
      <mesh geometry={ropeGeo} position={[0.73, 0.43, 1.68]} material={m.velvetRed} castShadow />

      {/* Animated 3D Equalizer Soundbars on roof parapet */}
      <group position={[0, 2.47, 0.34]}>
        {[-0.9, -0.45, 0, 0.45, 0.9].map((x, idx) => (
          <mesh
            key={x}
            ref={(el) => {
              barRefs.current[idx] = el;
            }}
            position={[x, 0.33, 0]}
            castShadow
          >
            <boxGeometry args={[0.26, 0.66, 0.22]} />
            <meshStandardMaterial
              color={idx % 2 === 0 ? '#10b981' : '#f59e0b'}
              emissive={idx % 2 === 0 ? '#10b981' : '#f59e0b'}
              emissiveIntensity={0.95}
              roughness={0.32}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      <FacadeSign
        text={b.signText}
        position={[0, 2.08, 1.29]}
        width={2.6}
        height={0.4}
        bgColor="#09090b"
        textColor="#fef3c7"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  7. Accommodation — ResHunting                                             */
/* -------------------------------------------------------------------------- */

function AccommodationModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Ground floor brick masonry base */}
      <mesh position={[0, 0.66, -0.15]} material={m.brickRed} castShadow receiveShadow>
        <boxGeometry args={[4.08, 1.32, 2.86]} />
      </mesh>
      {/* Upper 2-story warm stucco contemporary residence */}
      <mesh position={[0, 2.58, -0.15]} material={m.stuccoWarm} castShadow receiveShadow>
        <boxGeometry args={[4.06, 2.56, 2.84]} />
      </mesh>
      {/* Brick vertical accent band */}
      <mesh position={[0, 2.58, -0.15]} material={m.brickRed} castShadow receiveShadow>
        <boxGeometry args={[1.18, 2.56, 2.9]} />
      </mesh>

      {/* Flat parapet roof with coping cap */}
      <mesh position={[0, 3.92, -0.15]} material={m.roofShingles} castShadow receiveShadow>
        <boxGeometry args={[4.22, 0.16, 3.0]} />
      </mesh>
      <mesh position={[0, 4.02, 1.29]} material={m.stoneTrim}>
        <boxGeometry args={[4.24, 0.08, 0.14]} />
      </mesh>

      {/* Ground floor glass lobby canopy + framed double doors */}
      <mesh position={[0, 1.28, 1.56]} material={m.darkSteel} castShadow>
        <boxGeometry args={[1.54, 0.1, 0.56]} />
      </mesh>
      <ArchitecturalDoor position={[0, 0.62, 1.3]} width={1.04} height={1.16} m={m} double style="glass" />

      {/* Cantilevered concrete balconies with glass railings, cedar privacy slats & potted plants */}
      {[1.58, 2.78].map((y, floor) =>
        [-1.18, 1.18].map((x, col) => (
          <group key={`${floor}-${col}`} position={[x, y, 1.56]}>
            <mesh material={m.stoneTrim} castShadow receiveShadow>
              <boxGeometry args={[1.44, 0.12, 0.62]} />
            </mesh>
            {/* Glass railing */}
            <mesh position={[0, 0.22, 0.28]} material={m.clearGlass}>
              <boxGeometry args={[1.38, 0.34, 0.035]} />
            </mesh>
            <mesh position={[0, 0.4, 0.28]} material={m.darkSteel}>
              <boxGeometry args={[1.44, 0.035, 0.05]} />
            </mesh>
            {/* Cedar vertical privacy slat screens */}
            {[-0.64, -0.54, 0.54, 0.64].map((sx, si) => (
              <mesh key={si} position={[sx, 0.54, -0.14]} material={m.woodCedarDark} castShadow>
                <boxGeometry args={[0.04, 0.96, 0.22]} />
              </mesh>
            ))}
            {/* Miniature potted balcony plant */}
            <group position={[col === 0 ? -0.44 : 0.44, 0.08, 0.12]}>
              <mesh position={[0, 0.08, 0]} material={m.terracottaPot}>
                <cylinderGeometry args={[0.07, 0.055, 0.14, 8]} />
              </mesh>
              <mesh position={[0, 0.2, 0]} material={m.leafFoliage}>
                <sphereGeometry args={[0.1, 8, 8]} />
              </mesh>
            </group>
          </group>
        )),
      )}

      {/* Recessed apartment windows (3 floors) */}
      {[0.68, 2.02, 3.22].map((y, row) =>
        [-1.24, 0, 1.24].map((x, col) => {
          if (row === 0 && col === 1) return null;
          return (
            <ArchitecturalWindow
              key={`${row}-${col}`}
              position={[x, y, 1.3]}
              width={0.68}
              height={0.66}
              m={m}
              frameMat={m.darkSteel}
            />
          );
        }),
      )}

      {/* Elevated rooftop water tank on steel trestle */}
      <group position={[-1.12, 4.3, -0.35]}>
        {[
          [-0.24, -0.24],
          [0.24, -0.24],
          [-0.24, 0.24],
          [0.24, 0.24],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, -0.16, lz]} material={m.darkSteel}>
            <boxGeometry args={[0.06, 0.34, 0.06]} />
          </mesh>
        ))}
        <mesh position={[0, 0.26, 0]} material={m.darkSlate} castShadow>
          <cylinderGeometry args={[0.38, 0.38, 0.58, 16]} />
        </mesh>
        <mesh position={[0, 0.57, 0]} material={m.darkSteel}>
          <cylinderGeometry args={[0.12, 0.14, 0.06, 12]} />
        </mesh>
      </group>

      {/* Rooftop solar panel arrays */}
      {[0.35, 1.24].map((x) => (
        <group key={x} position={[x, 4.14, -0.22]}>
          <mesh rotation={[-0.36, 0, 0]} castShadow>
            <boxGeometry args={[0.74, 0.05, 0.94]} />
            <meshStandardMaterial color="#1e3a5f" roughness={0.28} metalness={0.62} />
          </mesh>
          <mesh position={[0, -0.12, -0.22]} material={m.darkSteel}>
            <boxGeometry args={[0.06, 0.24, 0.06]} />
          </mesh>
        </group>
      ))}

      <PlanterBox position={[-1.95, 0, 1.56]} m={m} style="concrete" size="sm" />
      <PlanterBox position={[1.95, 0, 1.56]} m={m} style="concrete" size="sm" />

      <FacadeSign
        text={b.signText}
        position={[0, 3.66, 1.35]}
        width={2.9}
        height={0.38}
        bgColor="#1e293b"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  8. Fuel Station — Eyi'hle Fuel & Energy                                   */
/* -------------------------------------------------------------------------- */

function FuelStationModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  const priceTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 128, 256);

      const rows = [
        { label: 'ULP 95', price: '22.40', color: '#f59e0b', y: 36 },
        { label: 'ULP 93', price: '21.95', color: '#22c55e', y: 108 },
        { label: 'DIESEL', price: '20.15', color: '#38bdf8', y: 180 },
      ];
      rows.forEach((row) => {
        ctx.fillStyle = row.color;
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(row.label, 64, row.y);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(14, row.y + 8, 100, 36);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 24px monospace';
        ctx.fillText(row.price, 64, row.y + 34);
      });
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => () => priceTexture.dispose(), [priceTexture]);

  return (
    <group position={[0, 0.18, 0]}>
      {/* Textured white stucco convenience store kiosk */}
      <mesh position={[-0.45, 0.94, -1.16]} material={m.stuccoWhite} castShadow receiveShadow>
        <boxGeometry args={[2.9, 1.88, 1.38]} />
      </mesh>
      <mesh position={[-0.45, 1.92, -1.16]} material={m.darkSlate} castShadow>
        <boxGeometry args={[3.06, 0.12, 1.54]} />
      </mesh>
      <RooftopHVAC position={[-1.22, 1.98, -1.24]} m={m} scale={0.62} />
      <ArchitecturalWindow position={[-0.95, 0.96, -0.46]} width={1.2} height={1.06} m={m} mullions="vertical" />
      <ArchitecturalDoor position={[0.35, 0.72, -0.46]} width={0.72} height={1.2} m={m} double={false} style="glass" sconces={false} step={false} />

      {/* Wide cantilevered forecourt canopy with ribbed soffit & amber fascia band */}
      <mesh position={[-0.25, 2.3, 0.56]} material={m.roofMetal} castShadow receiveShadow>
        <boxGeometry args={[4.02, 0.28, 2.42]} />
      </mesh>
      <mesh position={[-0.25, 2.3, 1.78]}>
        <boxGeometry args={[4.06, 0.16, 0.06]} />
        <meshStandardMaterial color="#d97706" roughness={0.44} />
      </mesh>
      {/* Ribbed soffit beams & overhead canopy downlights */}
      {[-1.7, -0.95, -0.25, 0.45, 1.2].map((rx) => (
        <mesh key={rx} position={[rx, 2.15, 0.56]} material={m.chrome}>
          <boxGeometry args={[0.08, 0.04, 2.28]} />
        </mesh>
      ))}
      {[-1.35, -0.25, 0.85].map((lx) => (
        <mesh key={lx} position={[lx, 2.14, 0.56]} material={m.sconceGlow}>
          <boxGeometry args={[0.32, 0.03, 0.2]} />
        </mesh>
      ))}

      {/* 2 Clad structural canopy columns */}
      {[-1.35, 0.85].map((x) => (
        <group key={x} position={[x, 0, 0.56]}>
          <mesh position={[0, 1.12, 0]} material={m.stuccoWhite} castShadow>
            <boxGeometry args={[0.24, 2.2, 0.24]} />
          </mesh>
          <mesh position={[0, 0.32, 0]} material={m.darkSteel}>
            <boxGeometry args={[0.28, 0.64, 0.28]} />
          </mesh>
        </group>
      ))}

      {/* 2 Raised concrete pump islands with detailed fuel dispensers & rubber hose loops */}
      {[-1.35, 0.85].map((x) => (
        <group key={`isl-${x}`} position={[x, 0, 0.56]}>
          <mesh position={[0, 0.06, 0]} material={m.plinthStone} receiveShadow castShadow>
            <boxGeometry args={[1.02, 0.12, 0.68]} />
          </mesh>
          {/* Yellow bumper safety rails */}
          {[-0.48, 0.48].map((bx) => (
            <mesh key={bx} position={[bx, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.028, 0.028, 0.58, 8]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.45} />
            </mesh>
          ))}
          {/* Fuel dispenser cabinet */}
          <mesh position={[0, 0.56, 0.22]} material={m.stuccoWhite} castShadow>
            <boxGeometry args={[0.46, 0.88, 0.3]} />
          </mesh>
          <mesh position={[0, 0.96, 0.22]}>
            <boxGeometry args={[0.48, 0.1, 0.32]} />
            <meshStandardMaterial color="#0e7490" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.72, 0.38]}>
            <boxGeometry args={[0.32, 0.24, 0.02]} />
            <meshStandardMaterial color="#059669" emissive="#10b981" emissiveIntensity={0.65} />
          </mesh>
          {/* Rubber hose loops hanging along side of dispenser */}
          <mesh position={[-0.26, 0.56, 0.22]} rotation={[0, 0, Math.PI - 0.18]} material={m.rubberBlack}>
            <torusGeometry args={[0.16, 0.02, 6, 14, Math.PI]} />
          </mesh>
          <mesh position={[0.26, 0.56, 0.22]} rotation={[0, 0, Math.PI + 0.18]} material={m.rubberBlack}>
            <torusGeometry args={[0.16, 0.02, 6, 14, Math.PI]} />
          </mesh>
        </group>
      ))}

      {/* Tall illuminated roadside fuel-price pylon */}
      <group position={[2.16, 0, 1.05]}>
        <mesh position={[0, 1.54, 0]} material={m.darkSlate} castShadow>
          <boxGeometry args={[0.68, 3.08, 0.24]} />
        </mesh>
        <mesh position={[0, 1.48, 0.125]}>
          <planeGeometry args={[0.58, 1.24]} />
          <meshStandardMaterial
            map={priceTexture}
            emissiveMap={priceTexture}
            emissive="#ffffff"
            emissiveIntensity={0.78}
            roughness={0.35}
          />
        </mesh>
      </group>

      <FacadeSign
        text={b.signText}
        position={[-0.25, 2.64, 1.72]}
        width={3.15}
        height={0.36}
        bgColor="#1e293b"
        accentColor="#f59e0b"
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  9. Lodge — Bush Buck Guesthouse                                           */
/* -------------------------------------------------------------------------- */

function LodgeModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Warm limestone stone lower walls */}
      <mesh position={[0, 0.62, -0.3]} material={m.limestoneAshlar} castShadow receiveShadow>
        <boxGeometry args={[3.76, 1.24, 2.54]} />
      </mesh>
      {/* Cedar timber upper cladding */}
      <mesh position={[0, 1.62, -0.3]} material={m.woodCedar} castShadow receiveShadow>
        <boxGeometry args={[3.74, 0.82, 2.52]} />
      </mesh>

      {/* Elevated wooden wrap-around veranda deck */}
      <mesh position={[0, 0.12, 1.26]} material={m.woodCedarDark} receiveShadow castShadow>
        <boxGeometry args={[4.02, 0.24, 0.98]} />
      </mesh>
      <mesh position={[0, 0.05, 1.84]} material={m.woodCedarDark} receiveShadow>
        <boxGeometry args={[1.38, 0.1, 0.26]} />
      </mesh>

      {/* Veranda timber posts & horizontal balustrades */}
      {[-1.76, -0.66, 0.66, 1.76].map((x) => (
        <group key={x} position={[x, 0, 1.62]}>
          <mesh position={[0, 1.04, 0]} material={m.woodCedarDark} castShadow>
            <cylinderGeometry args={[0.062, 0.074, 1.68, 8]} />
          </mesh>
          <mesh position={[0, 0.24, 0]} material={m.limestoneDark}>
            <boxGeometry args={[0.2, 0.16, 0.2]} />
          </mesh>
        </group>
      ))}
      {[-1.21, 1.21].map((x) => (
        <React.Fragment key={x}>
          <mesh position={[x, 0.64, 1.62]} material={m.woodCedarDark}>
            <boxGeometry args={[1.1, 0.065, 0.065]} />
          </mesh>
          <mesh position={[x, 0.42, 1.62]} material={m.woodCedarDark}>
            <boxGeometry args={[1.1, 0.045, 0.045]} />
          </mesh>
        </React.Fragment>
      ))}

      {/* Authentic pitched golden-brown safari thatch roof + exposed dark rafters */}
      <mesh position={[0, 2.66, 0.14]} rotation={[0, Math.PI / 4, 0]} material={m.roofThatch} castShadow receiveShadow>
        <coneGeometry args={[3.56, 1.56, 4]} />
      </mesh>
      <mesh position={[0, 3.44, 0.14]} material={m.woodCedarDark}>
        <cylinderGeometry args={[0.14, 0.28, 0.22, 8]} />
      </mesh>
      {[-1.4, -0.7, 0, 0.7, 1.4].map((rx) => (
        <mesh key={rx} position={[rx, 1.9, 1.72]} rotation={[0.42, 0, 0]} material={m.woodCedarDark}>
          <boxGeometry args={[0.07, 0.07, 0.62]} />
        </mesh>
      ))}

      {/* Stone hearth chimney rising through the thatch roof */}
      <Chimney position={[1.68, 0.24, -0.62]} height={2.96} m={m} />

      {/* Timber door & cozy mullioned lodge windows */}
      <ArchitecturalDoor position={[0, 0.76, 0.99]} width={0.8} height={1.18} m={m} double={false} style="wood" step={false} />
      <ArchitecturalWindow position={[-1.14, 0.98, 0.99]} width={0.72} height={0.68} m={m} frameMat={m.woodCedarDark} />
      <ArchitecturalWindow position={[1.14, 0.98, 0.99]} width={0.72} height={0.68} m={m} frameMat={m.woodCedarDark} />

      {/* Warm safari wall lantern globes on veranda */}
      {[-0.66, 0.66].map((lx) => (
        <mesh key={lx} position={[lx, 1.58, 1.62]} material={m.sconceGlow}>
          <sphereGeometry args={[0.085, 10, 10]} />
        </mesh>
      ))}

      {/* Lush bush planters framing veranda steps */}
      <PlanterBox position={[-1.88, 0, 1.78]} m={m} style="terracotta" size="sm" />
      <PlanterBox position={[1.88, 0, 1.78]} m={m} style="terracotta" size="sm" />

      <FacadeSign
        text={b.signText}
        position={[0, 1.96, 1.78]}
        width={2.75}
        height={0.34}
        bgColor="#44403c"
        textColor="#fef3c7"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  10. Event Hall — Invited                                                  */
/* -------------------------------------------------------------------------- */

function EventHallModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Refined white stucco banquet pavilion */}
      <mesh position={[0, 1.2, -0.15]} material={m.stuccoWhite} castShadow receiveShadow>
        <boxGeometry args={[4.26, 2.4, 2.8]} />
      </mesh>
      {/* Stone entrance step terrace */}
      <mesh position={[0, 0.06, 1.48]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[3.95, 0.12, 0.68]} />
      </mesh>

      {/* Sculpted roof parapet with champagne-brass cornice molding */}
      <mesh position={[0, 2.46, -0.15]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[4.48, 0.18, 3.02]} />
      </mesh>
      <mesh position={[0, 2.42, 1.38]} material={m.champagneBrass}>
        <boxGeometry args={[4.5, 0.07, 0.05]} />
      </mesh>
      {/* Rooftop skylight lantern */}
      <mesh position={[0, 2.66, -0.25]} material={m.champagneBrass} castShadow>
        <boxGeometry args={[2.1, 0.22, 1.2]} />
      </mesh>
      <mesh position={[0, 2.78, -0.25]} material={m.windowGlass}>
        <boxGeometry args={[1.92, 0.04, 1.02]} />
      </mesh>

      {/* Fluted pilasters framing entrance bays */}
      {[-1.78, -0.6, 0.6, 1.78].map((x) => (
        <mesh key={x} position={[x, 1.2, 1.27]} material={m.stoneTrim} castShadow>
          <boxGeometry args={[0.18, 2.28, 0.14]} />
        </mesh>
      ))}

      {/* Sculpted arrival canopy with brass trim */}
      <mesh position={[0, 1.76, 1.54]} material={m.stuccoWhite} castShadow>
        <boxGeometry args={[3.68, 0.1, 0.68]} />
      </mesh>
      <mesh position={[0, 1.76, 1.88]} material={m.champagneBrass}>
        <boxGeometry args={[3.72, 0.06, 0.04]} />
      </mesh>

      {/* 3 tall arched French-glass entrance bays */}
      {[-1.19, 0, 1.19].map((x) => (
        <ArchitecturalWindow
          key={x}
          position={[x, 0.72, 1.26]}
          width={0.86}
          height={1.18}
          m={m}
          frameMat={m.champagneBrass}
          mullions="cross"
          arch
          sill={false}
        />
      ))}

      {/* Warm illuminated pathway bollards */}
      {[-1.58, -0.58, 0.58, 1.58].map((x) => (
        <group key={x} position={[x, 0, 1.74]}>
          <mesh position={[0, 0.22, 0]} material={m.darkSteel} castShadow>
            <cylinderGeometry args={[0.044, 0.055, 0.44, 10]} />
          </mesh>
          <mesh position={[0, 0.47, 0]} material={m.sconceGlow}>
            <sphereGeometry args={[0.064, 10, 10]} />
          </mesh>
        </group>
      ))}

      <PlanterBox position={[-2.12, 0, 1.54]} m={m} style="concrete" size="sm" topiary />
      <PlanterBox position={[2.12, 0, 1.54]} m={m} style="concrete" size="sm" topiary />

      <FacadeSign
        text={b.signText}
        position={[0, 2.1, 1.35]}
        width={2.65}
        height={0.36}
        bgColor="#292524"
        textColor="#fef3c7"
        accentColor="#c9a96e"
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  11. Sound Studio — PureHz                                                 */
/* -------------------------------------------------------------------------- */

function SoundStudioModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Dark concrete acoustic base */}
      <mesh position={[0, 0.34, -0.1]} material={m.limestoneDark} castShadow receiveShadow>
        <boxGeometry args={[3.8, 0.68, 2.78]} />
      </mesh>
      {/* Cedar horizontal acoustic slat upper studio */}
      <mesh position={[0, 1.48, -0.1]} material={m.woodCedar} castShadow receiveShadow>
        <boxGeometry args={[3.76, 1.68, 2.74]} />
      </mesh>
      {/* Horizontal raised acoustic wood fins on front */}
      {[0.88, 1.12, 1.36, 1.6, 1.84].map((fy) => (
        <React.Fragment key={fy}>
          <mesh position={[-1.4, fy, 1.29]} material={m.woodCedarDark} castShadow>
            <boxGeometry args={[0.78, 0.06, 0.08]} />
          </mesh>
          <mesh position={[1.4, fy, 1.29]} material={m.woodCedarDark} castShadow>
            <boxGeometry args={[0.78, 0.06, 0.08]} />
          </mesh>
        </React.Fragment>
      ))}

      {/* Asymmetric angled metal studio roof */}
      <mesh position={[0, 2.48, -0.1]} rotation={[0, 0, -0.09]} material={m.roofMetal} castShadow receiveShadow>
        <boxGeometry args={[4.08, 0.2, 3.04]} />
      </mesh>
      <RooftopHVAC position={[-1.22, 2.52, -0.62]} m={m} scale={0.72} />

      {/* Recessed double-glazed studio control room window showing mixing console */}
      <group position={[0, 1.28, 1.28]}>
        <ArchitecturalWindow
          position={[0, 0, 0]}
          width={1.82}
          height={1.1}
          m={m}
          frameMat={m.darkSteel}
          mullions="none"
          glassMat={m.clearGlass}
        />
        <mesh position={[0, 0, -0.1]} material={m.windowGlass}>
          <boxGeometry args={[1.68, 0.96, 0.02]} />
        </mesh>
        {/* Mixing console silhouette & twin monitor speakers */}
        <mesh position={[0, -0.28, -0.05]} rotation={[0.25, 0, 0]} material={m.darkSlate}>
          <boxGeometry args={[1.18, 0.24, 0.14]} />
        </mesh>
        {[-0.64, 0.64].map((sx) => (
          <mesh key={sx} position={[sx, 0.02, -0.05]} material={m.darkSteel}>
            <boxGeometry args={[0.18, 0.28, 0.12]} />
          </mesh>
        ))}
      </group>

      {/* Acoustic heavy studio door */}
      <ArchitecturalDoor position={[-1.38, 0.56, 1.29]} width={0.62} height={1.06} m={m} double={false} style="bronze" step={false} />
      <PlanterBox position={[1.42, 0, 1.56]} m={m} style="slate" size="sm" />

      {/* Sculpted rooftop vinyl record & soundwave crest */}
      <group position={[0.12, 3.08, 0.28]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.58, 0.58, 0.09, 28]} />
          <meshStandardMaterial color="#18181b" roughness={0.28} metalness={0.42} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.05]}>
          <cylinderGeometry args={[0.21, 0.21, 0.02, 20]} />
          <meshStandardMaterial color={b.accentColor} roughness={0.38} />
        </mesh>
        {[-0.78, 0.78].map((wx, wi) => (
          <mesh
            key={wi}
            position={[wx, 0, 0]}
            rotation={[0, 0, wi === 0 ? Math.PI / 2 : -Math.PI / 2]}
            material={m.brass}
          >
            <torusGeometry args={[0.24, 0.032, 8, 16, Math.PI]} />
          </mesh>
        ))}
      </group>

      <FacadeSign
        text={b.signText}
        position={[0, 2.08, 1.35]}
        width={2.5}
        height={0.36}
        bgColor="#18181b"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  12. Finance Office — Money Shark                                          */
/* -------------------------------------------------------------------------- */

function FinanceOfficeModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  const pedimentGeo = useMemo(() => gableGeometry(4.18, 0.68, 0.34), []);
  useEffect(() => () => pedimentGeo.dispose(), [pedimentGeo]);

  return (
    <group position={[0, 0.18, 0]}>
      {/* Rusticated darker limestone base */}
      <mesh position={[0, 0.3, -0.1]} material={m.limestoneDark} castShadow receiveShadow>
        <boxGeometry args={[4.08, 0.6, 2.86]} />
      </mesh>
      {/* Dressed limestone neoclassical bank body */}
      <mesh position={[0, 1.56, -0.1]} material={m.limestoneAshlar} castShadow receiveShadow>
        <boxGeometry args={[3.96, 2.06, 2.74]} />
      </mesh>
      {/* Roof cornice & slate cap */}
      <mesh position={[0, 2.66, -0.06]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[4.28, 0.18, 3.06]} />
      </mesh>
      <mesh position={[0, 2.76, -0.1]} material={m.roofShingles} castShadow>
        <boxGeometry args={[3.94, 0.12, 2.72]} />
      </mesh>
      {/* Crisp entablature pediment */}
      <mesh geometry={pedimentGeo} position={[0, 2.74, 1.26]} material={m.limestoneAshlar} castShadow />

      {/* 4 Fluted stone pilasters with bases & capitals */}
      {[-1.58, -0.58, 0.58, 1.58].map((x) => (
        <group key={x} position={[x, 1.32, 1.3]}>
          <mesh material={m.stoneTrim} castShadow receiveShadow>
            <boxGeometry args={[0.26, 2.48, 0.14]} />
          </mesh>
          <mesh position={[0, -1.2, 0.02]} material={m.limestoneDark}>
            <boxGeometry args={[0.32, 0.18, 0.18]} />
          </mesh>
          <mesh position={[0, 1.2, 0.02]} material={m.stoneTrim}>
            <boxGeometry args={[0.32, 0.14, 0.18]} />
          </mesh>
        </group>
      ))}

      {/* Tall arched entrance with bronze double doors */}
      <ArchitecturalDoor position={[0, 0.72, 1.29]} width={0.92} height={1.24} m={m} double style="bronze" />

      {/* Brushed-brass circular coin/emblem crest above entry */}
      <group position={[0, 1.78, 1.32]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={m.brass} castShadow>
          <cylinderGeometry args={[0.3, 0.3, 0.07, 24]} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.04]} material={m.champagneBrass}>
          <cylinderGeometry args={[0.2, 0.2, 0.02, 20]} />
        </mesh>
      </group>

      {/* Mullioned tall bank windows with arched transoms */}
      {[-1.08, 1.08].map((x) => (
        <ArchitecturalWindow
          key={x}
          position={[x, 1.26, 1.29]}
          width={0.54}
          height={1.18}
          m={m}
          frameMat={m.darkSteel}
          arch
        />
      ))}

      <PlanterBox position={[-1.92, 0, 1.56]} m={m} style="concrete" size="sm" topiary />
      <PlanterBox position={[1.92, 0, 1.56]} m={m} style="concrete" size="sm" topiary />

      <FacadeSign
        text={b.signText}
        position={[0, 2.38, 1.4]}
        width={2.88}
        height={0.34}
        bgColor="#1c1917"
        textColor="#fef3c7"
        accentColor="#d4a23a"
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  13. Arcade — Game Studio                                                  */
/* -------------------------------------------------------------------------- */

function ArcadeModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Dark brick retro-modern arcade pavilion */}
      <mesh position={[0, 1.18, -0.1]} material={m.brickDark} castShadow receiveShadow>
        <boxGeometry args={[3.88, 2.36, 2.74]} />
      </mesh>
      {/* Angled metal visor awning roof with marquee bulbs */}
      <group position={[0, 2.42, 0.08]} rotation={[0.12, 0, 0]}>
        <mesh material={m.roofMetal} castShadow receiveShadow>
          <boxGeometry args={[4.18, 0.22, 3.2]} />
        </mesh>
        <mesh position={[0, -0.1, 1.56]}>
          <boxGeometry args={[3.96, 0.09, 0.08]} />
          <meshStandardMaterial
            color={b.accentColor}
            emissive={b.accentColor}
            emissiveIntensity={0.9}
            toneMapped={false}
          />
        </mesh>
        {[-1.6, -1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2, 1.6].map((bx) => (
          <mesh key={bx} position={[bx, -0.16, 1.58]} material={m.marqueeBulb}>
            <sphereGeometry args={[0.048, 8, 8]} />
          </mesh>
        ))}
      </group>
      <RooftopHVAC position={[-1.25, 2.48, -0.62]} m={m} scale={0.68} />

      {/* Wide glowing glass arcade storefront with cabinet silhouettes inside */}
      <group position={[0, 0.96, 1.28]}>
        <ArchitecturalWindow
          position={[-0.78, 0, 0]}
          width={1.54}
          height={1.32}
          m={m}
          frameMat={m.darkSteel}
          mullions="vertical"
          glassMat={m.clearGlass}
        />
        <ArchitecturalWindow
          position={[0.78, 0, 0]}
          width={1.54}
          height={1.32}
          m={m}
          frameMat={m.darkSteel}
          mullions="vertical"
          glassMat={m.clearGlass}
        />
        <mesh position={[0, 0, -0.12]} material={m.screenGlow}>
          <boxGeometry args={[3.04, 1.22, 0.02]} />
        </mesh>
        {[-1.02, -0.48, 0.48, 1.02].map((cx) => (
          <group key={cx} position={[cx, -0.22, -0.05]}>
            <mesh material={m.darkSlate}>
              <boxGeometry args={[0.32, 0.82, 0.08]} />
            </mesh>
            <mesh position={[0, 0.14, 0.05]} material={m.screenGlow}>
              <boxGeometry args={[0.24, 0.2, 0.02]} />
            </mesh>
          </group>
        ))}
      </group>

      <PlanterBox position={[-1.98, 0, 1.52]} m={m} style="slate" size="sm" />
      <PlanterBox position={[1.98, 0, 1.52]} m={m} style="slate" size="sm" />

      {/* Sculpted 3D retro arcade gamepad + joystick sign on top */}
      <group position={[0, 2.94, 0.36]}>
        <mesh material={m.darkSlate} castShadow>
          <boxGeometry args={[1.22, 0.56, 0.18]} />
        </mesh>
        <mesh position={[-0.32, 0, 0.1]}>
          <boxGeometry args={[0.25, 0.08, 0.05]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
        </mesh>
        <mesh position={[-0.32, 0, 0.1]}>
          <boxGeometry args={[0.08, 0.25, 0.05]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
        </mesh>
        <mesh position={[0.26, 0.07, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.068, 0.068, 0.05, 12]} />
          <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.55} />
        </mesh>
        <mesh position={[0.42, -0.06, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.068, 0.068, 0.05, 12]} />
          <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.55} />
        </mesh>
        <mesh position={[0, 0.36, 0]} material={m.chrome}>
          <cylinderGeometry args={[0.03, 0.03, 0.24, 8]} />
        </mesh>
        <mesh position={[0, 0.5, 0]} castShadow>
          <sphereGeometry args={[0.115, 12, 12]} />
          <meshStandardMaterial color="#ef4444" roughness={0.28} />
        </mesh>
      </group>

      <FacadeSign
        text={b.signText}
        position={[0, 1.94, 1.35]}
        width={2.72}
        height={0.36}
        bgColor="#0f172a"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  14. Print House — PDFView                                                 */
/* -------------------------------------------------------------------------- */

function PrintHouseModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Warm stucco editorial studio body with dark steel frame */}
      <mesh position={[0, 1.14, -0.1]} material={m.stuccoWarm} castShadow receiveShadow>
        <boxGeometry args={[3.78, 2.28, 2.7]} />
      </mesh>
      {/* Vertical dark steel corner frames */}
      {[-1.88, 1.88].map((x) => (
        <mesh key={x} position={[x, 1.14, 1.24]} material={m.darkSteel} castShadow>
          <boxGeometry args={[0.12, 2.28, 0.12]} />
        </mesh>
      ))}

      {/* Signature layered stacked-paper cantilevered roof overhang */}
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          position={[i * 0.14 - 0.14, 2.34 + i * 0.13, -0.08 + i * 0.06]}
          material={i === 2 ? m.stuccoWhite : m.stoneTrim}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[3.96 - i * 0.1, 0.09, 2.9 - i * 0.1]} />
        </mesh>
      ))}

      {/* Pitched glass skylight roof with dark steel mullions */}
      <group position={[0.24, 2.86, -0.26]} rotation={[-0.36, 0, 0]}>
        <mesh material={m.darkSteel} castShadow>
          <boxGeometry args={[1.76, 0.12, 1.12]} />
        </mesh>
        <mesh position={[0, 0.03, 0]} material={m.windowGlass}>
          <boxGeometry args={[1.6, 0.08, 0.96]} />
        </mesh>
        {[-0.5, 0, 0.5].map((mx) => (
          <mesh key={mx} position={[mx, 0.075, 0]} material={m.darkSteel}>
            <boxGeometry args={[0.045, 0.03, 1.02]} />
          </mesh>
        ))}
      </group>

      {/* Tall studio windows with warm drafting glow */}
      <ArchitecturalWindow
        position={[-0.78, 1.02, 1.27]}
        width={1.6}
        height={1.42}
        m={m}
        frameMat={m.darkSteel}
        mullions="cross"
      />
      <ArchitecturalWindow
        position={[0.88, 1.02, 1.27]}
        width={1.36}
        height={1.42}
        m={m}
        frameMat={m.darkSteel}
        mullions="vertical"
      />
      <PlanterBox position={[-1.92, 0, 1.52]} m={m} style="concrete" size="sm" />
      <PlanterBox position={[1.92, 0, 1.52]} m={m} style="concrete" size="sm" />

      <FacadeSign
        text={b.signText}
        position={[0, 2.04, 1.34]}
        width={2.62}
        height={0.36}
        bgColor="#1e293b"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  15. Tech Kiosk — QR Code Gen                                              */
/* -------------------------------------------------------------------------- */

const QR_MATRIX: number[][] = [
  [1, 1, 1, 0, 1],
  [1, 0, 1, 1, 0],
  [1, 1, 1, 0, 1],
  [0, 1, 0, 1, 1],
  [1, 0, 1, 1, 1],
];

function TechKioskModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Floor-to-ceiling glass pavilion */}
      <mesh position={[0, 1.08, 0]} material={m.clearGlass}>
        <boxGeometry args={[2.94, 2.12, 2.54]} />
      </mesh>
      {/* Brushed aluminum corner columns & window framing */}
      {[
        [-1.46, 1.26],
        [1.46, 1.26],
        [-1.46, -1.26],
        [1.46, -1.26],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.08, z]} material={m.chrome} castShadow>
          <boxGeometry args={[0.16, 2.16, 0.16]} />
        </mesh>
      ))}
      <mesh position={[0, 0.05, 0]} material={m.chrome}>
        <boxGeometry args={[3.04, 0.08, 2.64]} />
      </mesh>

      {/* Warm cedar interior desk counter */}
      <mesh position={[0, 0.46, -0.05]} material={m.woodCedar} castShadow receiveShadow>
        <boxGeometry args={[1.48, 0.88, 0.86]} />
      </mesh>
      <mesh position={[0, 0.92, -0.05]} material={m.stuccoWhite}>
        <boxGeometry args={[1.56, 0.06, 0.94]} />
      </mesh>
      <mesh position={[0, 1.12, -0.05]} rotation={[-0.24, 0, 0]} material={m.screenGlow}>
        <boxGeometry args={[0.56, 0.34, 0.04]} />
      </mesh>

      {/* Slim overhanging metal canopy with glowing soffit ring */}
      <mesh position={[0, 2.22, 0]} material={m.roofMetal} castShadow receiveShadow>
        <boxGeometry args={[3.56, 0.16, 3.16]} />
      </mesh>
      <mesh position={[0, 2.13, 0]} material={m.chrome}>
        <boxGeometry args={[3.58, 0.04, 3.18]} />
      </mesh>
      <mesh position={[0, 2.12, 1.44]} material={m.sconceGlow}>
        <boxGeometry args={[2.8, 0.025, 0.06]} />
      </mesh>

      {/* Sleek raised 3D 5x5 black-and-white QR matrix sculpture */}
      <group position={[0, 2.92, 0.25]}>
        <mesh material={m.chrome} castShadow>
          <boxGeometry args={[1.28, 1.28, 0.18]} />
        </mesh>
        <mesh position={[0, 0, 0.03]} material={m.stuccoWhite}>
          <boxGeometry args={[1.18, 1.18, 0.14]} />
        </mesh>
        {QR_MATRIX.map((row, r) =>
          row.map((val, c) =>
            val ? (
              <mesh key={`${r}-${c}`} position={[(c - 2) * 0.19, (2 - r) * 0.19, 0.115]} material={m.darkSlate}>
                <boxGeometry args={[0.16, 0.16, 0.06]} />
              </mesh>
            ) : null,
          ),
        )}
      </group>

      <PlanterBox position={[-1.68, 0, 1.48]} m={m} style="concrete" size="sm" />
      <PlanterBox position={[1.68, 0, 1.48]} m={m} style="concrete" size="sm" />

      <FacadeSign
        text={b.signText}
        position={[0, 2.24, 1.62]}
        width={2.5}
        height={0.34}
        bgColor="#0f172a"
        accentColor={b.accentColor}
      />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  16. Boutique — Boutique Showcase                                          */
/* -------------------------------------------------------------------------- */

function BoutiqueModel({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  return (
    <group position={[0, 0.18, 0]}>
      {/* Parisian limestone base + warm stucco upper showroom */}
      <mesh position={[0, 0.78, -0.1]} material={m.limestoneAshlar} castShadow receiveShadow>
        <boxGeometry args={[3.86, 1.56, 2.7]} />
      </mesh>
      <mesh position={[0, 1.94, -0.1]} material={m.stuccoWarm} castShadow receiveShadow>
        <boxGeometry args={[3.84, 0.84, 2.68]} />
      </mesh>
      {/* Carved stone cornice & slate mansard cap */}
      <mesh position={[0, 2.38, -0.08]} material={m.stoneTrim} castShadow receiveShadow>
        <boxGeometry args={[4.1, 0.16, 2.94]} />
      </mesh>
      <mesh position={[0, 2.52, -0.1]} material={m.roofShingles} castShadow>
        <boxGeometry args={[3.82, 0.16, 2.62]} />
      </mesh>

      {/* Tailored charcoal-and-brass shop awning */}
      <mesh position={[0, 1.64, 1.5]} rotation={[0.38, 0, 0]} material={m.darkSlate} castShadow>
        <boxGeometry args={[3.56, 0.08, 0.66]} />
      </mesh>
      <mesh position={[0, 1.52, 1.79]} material={m.brass}>
        <boxGeometry args={[3.58, 0.045, 0.04]} />
      </mesh>

      {/* Twin curved brass-framed display bay windows with lit pedestals inside */}
      {[-1.14, 1.14].map((x) => (
        <group key={x} position={[x, 0.78, 1.24]}>
          {/* Curved bay base plinth & crown */}
          <mesh position={[0, -0.62, 0.04]} rotation={[0, 0, 0]} material={m.stoneTrim} castShadow>
            <cylinderGeometry args={[0.52, 0.54, 0.18, 16, 1, false, -Math.PI / 2, Math.PI]} />
          </mesh>
          <mesh position={[0, 0.62, 0.04]} material={m.brass} castShadow>
            <cylinderGeometry args={[0.52, 0.52, 0.08, 16, 1, false, -Math.PI / 2, Math.PI]} />
          </mesh>
          {/* Curved clear bay glass */}
          <mesh position={[0, 0, 0.04]} material={m.clearGlass}>
            <cylinderGeometry args={[0.48, 0.48, 1.14, 16, 1, false, -Math.PI / 2, Math.PI]} />
          </mesh>
          {/* Curved brass mullions */}
          {[-0.46, 0, 0.46].map((ang, ai) => (
            <mesh
              key={ai}
              position={[Math.sin(ang) * 0.49, 0, Math.cos(ang) * 0.49 + 0.04]}
              material={m.brass}
            >
              <boxGeometry args={[0.042, 1.18, 0.042]} />
            </mesh>
          ))}
          {/* Glowing interior backdrop & lit miniature display pedestal */}
          <mesh position={[0, 0, -0.02]} material={m.windowGlass}>
            <boxGeometry args={[0.92, 1.08, 0.02]} />
          </mesh>
          <mesh position={[0, -0.34, 0.14]} material={m.stuccoWhite}>
            <boxGeometry args={[0.28, 0.36, 0.24]} />
          </mesh>
          <mesh position={[0, -0.08, 0.14]} material={m.champagneBrass}>
            <cylinderGeometry args={[0.06, 0.09, 0.16, 12]} />
          </mesh>
        </group>
      ))}

      {/* Paneled double entry doors with brass sconces */}
      <ArchitecturalDoor position={[0, 0.68, 1.27]} width={0.76} height={1.2} m={m} double style="mahogany" />

      {/* Flanked potted topiary planters */}
      <PlanterBox position={[-1.98, 0, 1.56]} m={m} style="terracotta" size="sm" topiary />
      <PlanterBox position={[1.98, 0, 1.56]} m={m} style="terracotta" size="sm" topiary />

      <FacadeSign
        text={b.signText}
        position={[0, 2.04, 1.36]}
        width={2.8}
        height={0.36}
        bgColor="#292524"
        textColor="#fef3c7"
        accentColor="#c9a96e"
      />
    </group>
  );
}

function BuildingArchitecture({ b, m }: { b: TownBuilding; m: SharedMaterials }) {
  switch (b.kind) {
    case 'town-hall':
      return <TownHallModel b={b} m={m} />;
    case 'shop':
      return <ShopModel b={b} m={m} />;
    case 'gym':
      return <GymModel b={b} m={m} />;
    case 'church':
      return <ChurchModel b={b} m={m} />;
    case 'internet-cafe':
      return <InternetCafeModel b={b} m={m} />;
    case 'club':
      return <ClubModel b={b} m={m} />;
    case 'accommodation':
      return <AccommodationModel b={b} m={m} />;
    case 'fuel-station':
      return <FuelStationModel b={b} m={m} />;
    case 'lodge':
      return <LodgeModel b={b} m={m} />;
    case 'event-hall':
      return <EventHallModel b={b} m={m} />;
    case 'sound-studio':
      return <SoundStudioModel b={b} m={m} />;
    case 'finance-office':
      return <FinanceOfficeModel b={b} m={m} />;
    case 'arcade':
      return <ArcadeModel b={b} m={m} />;
    case 'print-house':
      return <PrintHouseModel b={b} m={m} />;
    case 'tech-kiosk':
      return <TechKioskModel b={b} m={m} />;
    case 'boutique':
      return <BoutiqueModel b={b} m={m} />;
    default:
      return <ShopModel b={b} m={m} />;
  }
}

/* -------------------------------------------------------------------------- */
/*  Interactive Building Wrapper                                              */
/* -------------------------------------------------------------------------- */

function TownBuildingItem({
  building,
  materials,
  isSelected,
  isHovered,
  isNight,
  overlayRef,
  onSelect,
  onHover,
}: {
  building: TownBuilding;
  materials: SharedMaterials;
  isSelected: boolean;
  isHovered: boolean;
  isNight: boolean;
  overlayRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const animGroupRef = useRef<THREE.Group>(null);
  const meta = useMemo(() => getBuildingMeta(building.kind), [building.kind]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!animGroupRef.current) return;
    const targetScale = isSelected ? 1.032 : isHovered ? 1.025 : 1.0;
    const targetY = isSelected ? 0.06 : isHovered ? 0.04 : 0;

    const nextS = THREE.MathUtils.damp(animGroupRef.current.scale.x, targetScale, 10, dt);
    animGroupRef.current.scale.set(nextS, nextS, nextS);
    animGroupRef.current.position.y = THREE.MathUtils.damp(
      animGroupRef.current.position.y,
      targetY,
      10,
      dt,
    );
  });

  const highlightColor = isSelected ? '#22c55e' : building.accentColor || '#f59e0b';

  return (
    <group
      position={building.position}
      rotation={[0, building.rotationY, 0]}
      name={`building-${building.id}`}
    >
      <SelectionFrame
        width={meta.plinthW}
        depth={meta.plinthD}
        color={highlightColor}
        active={isHovered}
        selected={isSelected}
      />

      <group
        ref={animGroupRef}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
          onHover(building.id);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'auto';
          onHover(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(building.id);
        }}
      >
        {/* Concrete sidewalk plinth (y = 0 to 0.18) with beveled curb trim */}
        <mesh position={[0, 0.09, 0]} material={materials.plinthStone} receiveShadow castShadow>
          <boxGeometry args={[meta.plinthW, 0.18, meta.plinthD]} />
        </mesh>
        <mesh position={[0, 0.032, 0]} material={materials.plinthTrim} receiveShadow castShadow>
          <boxGeometry args={[meta.plinthW + 0.14, 0.064, meta.plinthD + 0.14]} />
        </mesh>

        <BuildingLabelContext.Provider value={building.buildingLabel}>
          <BuildingArchitecture b={building} m={materials} />
        </BuildingLabelContext.Provider>

        {(isHovered || isSelected) && overlayRef.current && (
          <Html
            position={[0, meta.labelY, 0]}
            center
            distanceFactor={18}
            occlude={false}
            portal={overlayRef as React.MutableRefObject<HTMLElement>}
            zIndexRange={[20, 0]}
          >
            <div
              style={{
                pointerEvents: 'none',
                userSelect: 'none',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 12px',
                borderRadius: 9999,
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                background: isNight ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.90)',
                border: isNight
                  ? '1px solid rgba(255, 255, 255, 0.16)'
                  : '1px solid rgba(15, 23, 42, 0.12)',
                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)',
                color: isNight ? '#f8fafc' : '#0f172a',
                fontFamily: 'system-ui, -apple-system, sans-serif',
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: isSelected ? '#22c55e' : building.accentColor,
                  flexShrink: 0,
                }}
              />
              <span style={{ fontSize: 12, fontWeight: 650, letterSpacing: '-0.01em' }}>
                {building.name}
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  color: isNight ? 'rgba(226, 232, 240, 0.72)' : 'rgba(51, 65, 85, 0.75)',
                }}
              >
                {building.buildingLabel}
              </span>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Exported TownBuildings Component                                          */
/* -------------------------------------------------------------------------- */

export function TownBuildings({
  buildings,
  selectedId,
  hoveredId,
  isNight,
  overlayRef,
  onSelect,
  onHover,
}: TownBuildingsProps) {
  const materials = useMemo<SharedMaterials>(() => {
    const tConcrete = getPBRTextures('concreteSidewalk', 2.2, 2.2);
    const tConcreteTrim = getPBRTextures('concreteSidewalk', 3.0, 0.5);
    const tBrickRed = getPBRTextures('brickRed', 2.2, 1.4);
    const tBrickDark = getPBRTextures('brickDark', 2.2, 1.4);
    const tStuccoWarm = getPBRTextures('stuccoWarm', 2.0, 1.5);
    const tStuccoWhite = getPBRTextures('stuccoWhite', 2.0, 1.5);
    const tLimestone = getPBRTextures('limestoneAshlar', 2.2, 1.5);
    const tWoodCedar = getPBRTextures('woodCedar', 2.0, 1.5);
    const tShingles = getPBRTextures('roofShingles', 3.0, 2.4);
    const tTerracotta = getPBRTextures('roofTerracotta', 3.0, 2.4);
    const tThatch = getPBRTextures('roofThatch', 3.2, 2.6);
    const tMetal = getPBRTextures('roofMetal', 2.8, 2.2);
    const tFoliage = getPBRTextures('leafFoliage', 1.0, 1.0);

    return {
      plinthStone: new THREE.MeshStandardMaterial({
        map: tConcrete.map,
        bumpMap: tConcrete.bumpMap,
        bumpScale: 0.036,
        color: '#f2efe9',
        roughness: 0.88,
        metalness: 0.03,
      }),
      plinthTrim: new THREE.MeshStandardMaterial({
        map: tConcreteTrim.map,
        bumpMap: tConcreteTrim.bumpMap,
        bumpScale: 0.04,
        color: '#c9c4b8',
        roughness: 0.9,
        metalness: 0.04,
      }),
      brickRed: new THREE.MeshStandardMaterial({
        map: tBrickRed.map,
        bumpMap: tBrickRed.bumpMap,
        bumpScale: 0.055,
        roughness: 0.86,
        metalness: 0.04,
      }),
      brickDark: new THREE.MeshStandardMaterial({
        map: tBrickDark.map,
        bumpMap: tBrickDark.bumpMap,
        bumpScale: 0.055,
        roughness: 0.86,
        metalness: 0.06,
      }),
      stuccoWarm: new THREE.MeshStandardMaterial({
        map: tStuccoWarm.map,
        bumpMap: tStuccoWarm.bumpMap,
        bumpScale: 0.032,
        roughness: 0.84,
        metalness: 0.02,
      }),
      stuccoWhite: new THREE.MeshStandardMaterial({
        map: tStuccoWhite.map,
        bumpMap: tStuccoWhite.bumpMap,
        bumpScale: 0.03,
        roughness: 0.82,
        metalness: 0.02,
      }),
      limestoneAshlar: new THREE.MeshStandardMaterial({
        map: tLimestone.map,
        bumpMap: tLimestone.bumpMap,
        bumpScale: 0.05,
        roughness: 0.82,
        metalness: 0.03,
      }),
      limestoneDark: new THREE.MeshStandardMaterial({
        map: tLimestone.map,
        bumpMap: tLimestone.bumpMap,
        bumpScale: 0.052,
        color: '#c7c1b5',
        roughness: 0.86,
        metalness: 0.04,
      }),
      woodCedar: new THREE.MeshStandardMaterial({
        map: tWoodCedar.map,
        bumpMap: tWoodCedar.bumpMap,
        bumpScale: 0.046,
        roughness: 0.78,
        metalness: 0.04,
      }),
      woodCedarDark: new THREE.MeshStandardMaterial({
        map: tWoodCedar.map,
        bumpMap: tWoodCedar.bumpMap,
        bumpScale: 0.046,
        color: '#9c714d',
        roughness: 0.76,
        metalness: 0.05,
      }),
      roofShingles: new THREE.MeshStandardMaterial({
        map: tShingles.map,
        bumpMap: tShingles.bumpMap,
        bumpScale: 0.055,
        roughness: 0.8,
        metalness: 0.08,
      }),
      roofTerracotta: new THREE.MeshStandardMaterial({
        map: tTerracotta.map,
        bumpMap: tTerracotta.bumpMap,
        bumpScale: 0.056,
        roughness: 0.78,
        metalness: 0.05,
      }),
      roofThatch: new THREE.MeshStandardMaterial({
        map: tThatch.map,
        bumpMap: tThatch.bumpMap,
        bumpScale: 0.06,
        roughness: 0.96,
        metalness: 0.0,
      }),
      roofMetal: new THREE.MeshStandardMaterial({
        map: tMetal.map,
        bumpMap: tMetal.bumpMap,
        bumpScale: 0.042,
        roughness: 0.44,
        metalness: 0.58,
      }),
      leafFoliage: new THREE.MeshStandardMaterial({
        map: tFoliage.map,
        bumpMap: tFoliage.bumpMap,
        bumpScale: 0.045,
        color: '#dcefd9',
        roughness: 0.86,
        metalness: 0.0,
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: '#2c3542',
        roughness: 0.38,
        metalness: 0.68,
      }),
      darkSlate: new THREE.MeshStandardMaterial({
        color: '#1e242c',
        roughness: 0.62,
        metalness: 0.28,
      }),
      brass: new THREE.MeshStandardMaterial({
        color: '#d4a23a',
        roughness: 0.28,
        metalness: 0.86,
      }),
      champagneBrass: new THREE.MeshStandardMaterial({
        color: '#c9a96e',
        roughness: 0.28,
        metalness: 0.82,
      }),
      chrome: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        roughness: 0.24,
        metalness: 0.86,
      }),
      mahogany: new THREE.MeshStandardMaterial({
        color: '#5a2e1d',
        roughness: 0.54,
        metalness: 0.08,
      }),
      stoneTrim: new THREE.MeshStandardMaterial({
        color: '#e6e1d6',
        roughness: 0.78,
        metalness: 0.03,
      }),
      terracottaPot: new THREE.MeshStandardMaterial({
        color: '#b46342',
        roughness: 0.82,
        metalness: 0.03,
      }),
      soilDark: new THREE.MeshStandardMaterial({
        color: '#3f2e21',
        roughness: 0.96,
      }),
      velvetRed: new THREE.MeshStandardMaterial({
        color: '#9f1239',
        roughness: 0.82,
        metalness: 0.05,
      }),
      rubberBlack: new THREE.MeshStandardMaterial({
        color: '#18181b',
        roughness: 0.9,
        metalness: 0.05,
      }),
      windowGlass: new THREE.MeshPhysicalMaterial({
        color: '#9ebfd6',
        emissive: '#fbbf24',
        emissiveIntensity: 0.08,
        roughness: 0.08,
        metalness: 0.16,
        reflectivity: 0.9,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      }),
      frostedLounge: new THREE.MeshPhysicalMaterial({
        color: '#fde68a',
        emissive: '#f59e0b',
        emissiveIntensity: 0.35,
        roughness: 0.24,
        metalness: 0.08,
      }),
      clearGlass: new THREE.MeshPhysicalMaterial({
        color: '#cbd5e1',
        transparent: true,
        opacity: 0.36,
        roughness: 0.08,
        metalness: 0.12,
        reflectivity: 0.9,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transmission: 0,
      }),
      stainedAmber: new THREE.MeshPhysicalMaterial({
        color: '#f59e0b',
        emissive: '#fbbf24',
        emissiveIntensity: 0.28,
        roughness: 0.14,
        metalness: 0.12,
      }),
      stainedBlue: new THREE.MeshPhysicalMaterial({
        color: '#3b82f6',
        emissive: '#60a5fa',
        emissiveIntensity: 0.28,
        roughness: 0.14,
        metalness: 0.12,
      }),
      stainedEmerald: new THREE.MeshPhysicalMaterial({
        color: '#10b981',
        emissive: '#34d399',
        emissiveIntensity: 0.26,
        roughness: 0.14,
        metalness: 0.12,
      }),
      screenGlow: new THREE.MeshStandardMaterial({
        color: '#dbeafe',
        emissive: '#60a5fa',
        emissiveIntensity: 0.38,
        roughness: 0.2,
        metalness: 0.14,
      }),
      sconceGlow: new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#f59e0b',
        emissiveIntensity: 0.35,
        roughness: 0.2,
        toneMapped: false,
      }),
      marqueeBulb: new THREE.MeshStandardMaterial({
        color: '#fef9c3',
        emissive: '#fbbf24',
        emissiveIntensity: 0.75,
        roughness: 0.2,
        toneMapped: false,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      // Dispose only locally created materials (cached PBR CanvasTextures remain managed by lib/pbrTextures)
      Object.values(materials).forEach((mat) => mat.dispose());
      document.body.style.cursor = 'auto';
    };
  }, [materials]);

  // Smoothly animate reflective day glazing into warm glowing night interiors
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    materials.windowGlass.emissiveIntensity = THREE.MathUtils.damp(
      materials.windowGlass.emissiveIntensity,
      isNight ? 1.42 : 0.06,
      4.2,
      dt,
    );
    materials.frostedLounge.emissiveIntensity = THREE.MathUtils.damp(
      materials.frostedLounge.emissiveIntensity,
      isNight ? 1.35 : 0.32,
      4.2,
      dt,
    );
    materials.stainedAmber.emissiveIntensity = THREE.MathUtils.damp(
      materials.stainedAmber.emissiveIntensity,
      isNight ? 1.25 : 0.26,
      4.2,
      dt,
    );
    materials.stainedBlue.emissiveIntensity = THREE.MathUtils.damp(
      materials.stainedBlue.emissiveIntensity,
      isNight ? 1.15 : 0.24,
      4.2,
      dt,
    );
    materials.stainedEmerald.emissiveIntensity = THREE.MathUtils.damp(
      materials.stainedEmerald.emissiveIntensity,
      isNight ? 1.1 : 0.22,
      4.2,
      dt,
    );
    materials.screenGlow.emissiveIntensity = THREE.MathUtils.damp(
      materials.screenGlow.emissiveIntensity,
      isNight ? 1.18 : 0.32,
      4.2,
      dt,
    );
    materials.sconceGlow.emissiveIntensity = THREE.MathUtils.damp(
      materials.sconceGlow.emissiveIntensity,
      isNight ? 2.1 : 0.32,
      4.2,
      dt,
    );
    materials.marqueeBulb.emissiveIntensity = THREE.MathUtils.damp(
      materials.marqueeBulb.emissiveIntensity,
      isNight ? 1.85 : 0.65,
      4.2,
      dt,
    );
  });

  return (
    <NightModeContext.Provider value={isNight}>
      <group name="town-buildings">
        {buildings.map((building) => (
          <TownBuildingItem
            key={building.id}
            building={building}
            materials={materials}
            isSelected={selectedId === building.id}
            isHovered={hoveredId === building.id}
            isNight={isNight}
            overlayRef={overlayRef}
            onSelect={onSelect}
            onHover={onHover}
          />
        ))}
      </group>
    </NightModeContext.Provider>
  );
}
