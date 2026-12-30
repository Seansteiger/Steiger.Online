'use client';

import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const PORTAL_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float r = length(uv * 2.0 - 1.0);
    float wave = sin(r * 7.0 - uTime * 3.8) * 0.035 * uOpen;
    pos.z += wave * smoothstep(0.0, 0.85, r);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const PORTAL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  uniform float uOpacity;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = atan(p.y, p.x);

    // Organic wobbling undulating tear edge (liquid portal outline, scaled safely inside quad)
    float edgeNoise =
      fbm(vec2(cos(a) * 2.2, sin(a) * 2.2) + vec2(uTime * 0.55, -uTime * 0.42)) * 0.13 +
      sin(a * 5.0 - uTime * 2.3) * 0.022 +
      sin(a * 3.0 + uTime * 1.6) * 0.018 +
      cos(a * 7.0 - uTime * 1.1) * 0.012;

    float edgeRadius = 0.56 + edgeNoise;

    // Swirling polar coordinates for classic green dimensional vortex arms
    float swirl = a + r * 5.2 - uTime * 2.45;
    vec2 flowUv = vec2(cos(swirl), sin(swirl)) * (1.2 + r * 2.4) + vec2(0.0, -uTime * 0.6);
    float n1 = fbm(flowUv * 1.45);
    float n2 = fbm(flowUv * 2.75 - vec2(uTime * 0.9, -uTime * 0.7));

    // Layered concentric fluid rings
    float rings = sin(r * 16.0 - uTime * 4.2 + n1 * 5.8) * 0.5 + 0.5;
    float spiralArms = sin(a * 3.0 + r * 9.5 - uTime * 2.8 + n2 * 4.5) * 0.5 + 0.5;
    float vortex = mix(rings, spiralArms, 0.52);
    float energy = clamp(vortex * 0.65 + n1 * 0.45 + n2 * 0.25, 0.0, 1.0);

    // Palette: deep pine -> emerald -> vivid green -> chartreuse/lime -> bright core rim
    vec3 cDeep = vec3(0.008, 0.173, 0.133);      // #022c22
    vec3 cEmerald = vec3(0.020, 0.588, 0.412);   // #059669
    vec3 cGreen = vec3(0.133, 0.773, 0.369);     // #22c55e
    vec3 cChartreuse = vec3(0.745, 0.949, 0.392);// #bef264
    vec3 cHotRim = vec3(0.925, 0.988, 0.796);    // #ecfccb

    vec3 col = mix(cDeep, cEmerald, smoothstep(0.12, 0.45, energy));
    col = mix(col, cGreen, smoothstep(0.38, 0.68, energy));
    col = mix(col, cChartreuse, smoothstep(0.62, 0.86, energy));

    // Bright rim ring hugging the organic undulating border
    float rim = smoothstep(edgeRadius - 0.16, edgeRadius - 0.03, r) *
                smoothstep(edgeRadius + 0.04, edgeRadius - 0.04, r);
    col = mix(col, cChartreuse, rim * 0.75);
    col += cHotRim * rim * 0.55;

    // Bright central tear eye
    float eye = smoothstep(0.20, 0.0, r) * (0.45 + 0.55 * n2);
    col = mix(col, cHotRim, eye * 0.62);

    // Subtle organic liquid droplet wisps just outside the edge
    float outerField = fbm(vec2(cos(a) * 4.5, sin(a) * 4.5) + uTime * 0.75);
    float wisp = smoothstep(0.68, 0.82, outerField) *
                 smoothstep(edgeRadius + 0.12, edgeRadius - 0.02, r) *
                 smoothstep(edgeRadius - 0.04, edgeRadius + 0.03, r);

    // Smooth liquid alpha cutout + hard radial safety fade well before quad edge (r = 0.96 => length(vUv - 0.5) = 0.48)
    float mainAlpha = smoothstep(edgeRadius + 0.02, edgeRadius - 0.07, r);
    float edgeGuard = smoothstep(0.95, 0.78, r);
    float alpha = clamp(max(mainAlpha, wisp * 0.85), 0.0, 1.0) * edgeGuard * uOpacity;

    // Fade softly while closing
    alpha *= smoothstep(0.02, 0.25, uOpen);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col * (1.05 + rim * 0.35), alpha);
  }
`;

export interface DimensionalPortalProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
  radius?: number;
  openProgress?: number;
  openProgressRef?: React.MutableRefObject<number>;
  active?: boolean;
}

export function DimensionalPortal({
  position = [0, 1.55, -1.8],
  rotation = [0, 0, 0],
  radius = 1.65,
  openProgress = 1,
  openProgressRef,
  active = true,
}: DimensionalPortalProps) {
  const groupRef = useRef<THREE.Group>(null);
  const frontMatRef = useRef<THREE.ShaderMaterial>(null);
  const backMatRef = useRef<THREE.ShaderMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const scaleRef = useRef(0);

  const frontUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uOpacity: { value: 1.0 },
    }),
    [],
  );

  const backUniforms = useMemo(
    () => ({
      uTime: { value: 2.3 },
      uOpen: { value: 0 },
      uOpacity: { value: 0.45 },
    }),
    [],
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.033);
    const t = state.clock.elapsedTime;
    const rawOpen = openProgressRef ? openProgressRef.current : openProgress;
    const targetOpen = active ? THREE.MathUtils.clamp(rawOpen, 0, 1) : 0;

    scaleRef.current = THREE.MathUtils.damp(scaleRef.current, targetOpen, 7.5, dt);
    const currentOpen = scaleRef.current;

    if (groupRef.current) {
      // Subtle organic liquid wobble on X/Y axes as it breathes
      const wobbleX = 1 + Math.sin(t * 3.1) * 0.025 * currentOpen;
      const wobbleY = 1 + Math.cos(t * 2.7) * 0.03 * currentOpen;
      groupRef.current.scale.set(
        currentOpen * wobbleX,
        currentOpen * 1.12 * wobbleY,
        Math.max(currentOpen, 0.001),
      );
      groupRef.current.visible = currentOpen > 0.005;
    }

    if (frontMatRef.current) {
      frontMatRef.current.uniforms.uTime.value = t;
      frontMatRef.current.uniforms.uOpen.value = currentOpen;
    }

    if (backMatRef.current) {
      backMatRef.current.uniforms.uTime.value = t * 0.8 + 2.3;
      backMatRef.current.uniforms.uOpen.value = currentOpen;
    }

    if (lightRef.current) {
      const pulse = 1 + Math.sin(t * 4.5) * 0.12;
      lightRef.current.intensity = THREE.MathUtils.damp(
        lightRef.current.intensity,
        currentOpen * 3.2 * pulse,
        8,
        dt,
      );
    }
  });

  const planeSize = radius * 3.1;

  return (
    <group ref={groupRef} position={position} rotation={rotation}>
      <mesh renderOrder={3}>
        <planeGeometry args={[planeSize, planeSize, 24, 24]} />
        <shaderMaterial
          ref={frontMatRef}
          vertexShader={PORTAL_VERTEX_SHADER}
          fragmentShader={PORTAL_FRAGMENT_SHADER}
          uniforms={frontUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      {/* Offset rear swirling layer for subtle depth when orbiting */}
      <mesh position={[0, 0, -0.05]} rotation={[0, 0, 0.9]} scale={0.96} renderOrder={2}>
        <planeGeometry args={[planeSize, planeSize, 16, 16]} />
        <shaderMaterial
          ref={backMatRef}
          vertexShader={PORTAL_VERTEX_SHADER}
          fragmentShader={PORTAL_FRAGMENT_SHADER}
          uniforms={backUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <pointLight
        ref={lightRef}
        position={[0, 0, 0.45]}
        color="#4ade80"
        intensity={0}
        distance={10}
        decay={2}
      />
    </group>
  );
}

export interface PortalBeamProps {
  origin?: [number, number, number];
  originRef?: React.MutableRefObject<THREE.Vector3>;
  target?: [number, number, number];
  visible?: boolean;
  visibleRef?: React.MutableRefObject<boolean>;
  progress?: number;
  progressRef?: React.MutableRefObject<number>;
}

const _beamStart = new THREE.Vector3();
const _beamEnd = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _beamDirNorm = new THREE.Vector3();
const _beamMid = new THREE.Vector3();
const _beamQuat = new THREE.Quaternion();
const _beamUp = new THREE.Vector3(0, 1, 0);

export function PortalBeam({
  origin = [0.6, 1.32, 1.65],
  originRef,
  target = [0, 1.55, -1.8],
  visible = false,
  visibleRef,
  progress = 0,
  progressRef,
}: PortalBeamProps) {
  const beamGroupRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sheathMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const isVis = visibleRef ? visibleRef.current : visible;
    const prog = progressRef ? progressRef.current : progress;
    const p = THREE.MathUtils.clamp(prog, 0, 1);

    if (!beamGroupRef.current) return;
    if (!isVis || p <= 0.01) {
      beamGroupRef.current.visible = false;
      return;
    }
    beamGroupRef.current.visible = true;

    if (originRef && originRef.current.lengthSq() > 0.0001) {
      _beamStart.copy(originRef.current);
    } else {
      _beamStart.set(origin[0], origin[1], origin[2]);
    }
    _beamEnd.set(target[0], target[1], target[2]);
    _beamDir.subVectors(_beamEnd, _beamStart);
    const length = Math.max(_beamDir.length(), 0.01);
    _beamDirNorm.copy(_beamDir).divideScalar(length);
    _beamQuat.setFromUnitVectors(_beamUp, _beamDirNorm);

    // 0..0.38 extends head forward, 0.38..0.72 full beam, 0.72..1 fades & thins out
    const extend = THREE.MathUtils.smoothstep(p, 0, 0.38);
    const fade = 1 - THREE.MathUtils.smoothstep(p, 0.72, 1.0);
    const thickness = (0.9 + Math.sin(t * 28.0) * 0.14) * fade;

    const currentLen = Math.max(length * extend, 0.01);
    _beamMid.copy(_beamStart).addScaledVector(_beamDirNorm, currentLen * 0.5);

    beamGroupRef.current.position.copy(_beamMid);
    beamGroupRef.current.quaternion.copy(_beamQuat);
    beamGroupRef.current.scale.set(thickness, currentLen, thickness);

    if (coreMatRef.current) {
      coreMatRef.current.opacity = 0.96 * fade;
    }
    if (sheathMatRef.current) {
      sheathMatRef.current.opacity = 0.52 * fade;
    }
    if (pulseRingRef.current) {
      const pulsePos = ((t * 4.5) % 1) - 0.5;
      pulseRingRef.current.position.y = pulsePos * 0.9;
      pulseRingRef.current.scale.setScalar(1.3 + Math.sin(t * 18) * 0.16);
    }
  });

  return (
    <group ref={beamGroupRef} visible={false}>
      {/* Hot lime core */}
      <mesh renderOrder={5}>
        <cylinderGeometry args={[0.045, 0.032, 1, 12]} />
        <meshBasicMaterial
          ref={coreMatRef}
          color="#ecfccb"
          transparent
          opacity={0.95}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* Emerald glowing sheath */}
      <mesh renderOrder={4}>
        <cylinderGeometry args={[0.125, 0.085, 1, 14]} />
        <meshBasicMaterial
          ref={sheathMatRef}
          color="#22c55e"
          transparent
          opacity={0.45}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* Traveling energy ring */}
      <mesh ref={pulseRingRef} rotation={[Math.PI / 2, 0, 0]} renderOrder={6}>
        <torusGeometry args={[0.11, 0.025, 8, 20]} />
        <meshBasicMaterial
          color="#bef264"
          transparent
          opacity={0.8}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

export interface TownPortalPadProps {
  position?: [number, number, number];
  active?: boolean;
  isNight?: boolean;
}

export function TownPortalPad({
  position = [0, 0.03, -1.8],
  active = true,
  isNight = false,
}: TownPortalPadProps) {
  const glowRingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const innerLineMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);

    if (glowRingMatRef.current) {
      const target = active ? (isNight ? 2.1 : 1.35) + pulse * 0.55 : isNight ? 0.5 : 0.2;
      glowRingMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        glowRingMatRef.current.emissiveIntensity,
        target,
        6,
        dt,
      );
    }

    if (innerLineMatRef.current) {
      const target = active ? (isNight ? 1.2 : 0.65) + pulse * 0.25 : 0.12;
      innerLineMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        innerLineMatRef.current.emissiveIntensity,
        target,
        6,
        dt,
      );
    }
  });

  const tickAngles = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];

  return (
    <group position={position} name="town-portal-pad">
      {/* Outer brushed-metal collar */}
      <mesh position={[0, 0.03, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.08, 2.22, 0.06, 48]} />
        <meshStandardMaterial color="#64748b" metalness={0.62} roughness={0.38} />
      </mesh>

      {/* Main matte dark slate stone disc */}
      <mesh position={[0, 0.065, 0]} receiveShadow>
        <cylinderGeometry args={[1.92, 1.96, 0.03, 48]} />
        <meshStandardMaterial color="#334155" roughness={0.78} metalness={0.12} />
      </mesh>

      {/* Subtle lighter stone inner inlay */}
      <mesh position={[0, 0.082, 0]} receiveShadow>
        <cylinderGeometry args={[1.38, 1.4, 0.014, 48]} />
        <meshStandardMaterial color="#475569" roughness={0.72} metalness={0.08} />
      </mesh>

      {/* Pulsing emerald outer rim ring */}
      <mesh position={[0, 0.086, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.76, 1.88, 64]} />
        <meshStandardMaterial
          ref={glowRingMatRef}
          color="#22c55e"
          emissive="#4ade80"
          emissiveIntensity={1.2}
          roughness={0.28}
          metalness={0.1}
          toneMapped={false}
        />
      </mesh>

      {/* Delicate inner emerald hairline ring */}
      <mesh position={[0, 0.091, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.18, 1.23, 64]} />
        <meshStandardMaterial
          ref={innerLineMatRef}
          color="#86efac"
          emissive="#22c55e"
          emissiveIntensity={0.6}
          roughness={0.3}
          toneMapped={false}
        />
      </mesh>

      {/* 4 cardinal brushed-metal alignment ticks */}
      {tickAngles.map((angle, idx) => (
        <group key={idx} rotation={[0, angle, 0]}>
          <mesh position={[0, 0.084, 1.58]} castShadow>
            <boxGeometry args={[0.14, 0.018, 0.26]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.68} roughness={0.34} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
