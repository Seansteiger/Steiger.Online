'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { NeoGesture } from '@/components/ui/NeoGestureBar';

const NEO_MODEL_URL = '/models/neo.glb';

export interface NeoCharacterProps {
  gesture: NeoGesture;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  showPortalGun?: boolean;
  clickable?: boolean;
  onSelect?: () => void;
  gunTipRef?: React.MutableRefObject<THREE.Vector3>;
  enableHeadLook?: boolean;
}

// Pre-allocated scratch math objects (zero allocations inside useFrame)
const _tmpTargetMat = new THREE.Matrix4();
const _tmpParentInvMat = new THREE.Matrix4();
const _tmpLocalMat = new THREE.Matrix4();
const _tmpHandPos = new THREE.Vector3();
const _tmpHandQuat = new THREE.Quaternion();
const _tmpHandScale = new THREE.Vector3();
const _tmpHolsterPos = new THREE.Vector3();
const _tmpHolsterQuat = new THREE.Quaternion();
const _tmpHolsterScale = new THREE.Vector3();

// Hand.R grip offset: center of palm/fingers (+Y extends ~0.135m from wrist, +Z faces UP toward sky)
const HAND_OFFSET_MAT = new THREE.Matrix4().compose(
  new THREE.Vector3(0, 0.08, 0.025),
  new THREE.Quaternion(),
  new THREE.Vector3(1, 1, 1),
);

// Right-hip holster offset in Hips local space (-X is Neo's right hip outside his lab coat).
// Barrel (+Y) angles downward & slightly forward; glowing green dome (+Z) faces outward (-X).
const HOLSTER_BARREL_Y = new THREE.Vector3(-0.08, -0.95, 0.30).normalize();
const HOLSTER_DOME_HINT = new THREE.Vector3(-0.98, 0.06, 0.18).normalize();
const HOLSTER_SIDE_X = new THREE.Vector3().crossVectors(HOLSTER_BARREL_Y, HOLSTER_DOME_HINT).normalize();
const HOLSTER_DOME_Z = new THREE.Vector3().crossVectors(HOLSTER_SIDE_X, HOLSTER_BARREL_Y).normalize();
const HOLSTER_QUAT = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(HOLSTER_SIDE_X, HOLSTER_BARREL_Y, HOLSTER_DOME_Z),
);
const HOLSTER_OFFSET_MAT = new THREE.Matrix4().compose(
  new THREE.Vector3(-0.24, -0.05, 0.04),
  HOLSTER_QUAT,
  new THREE.Vector3(0.84, 0.84, 0.84),
);

const PRONG_OFFSETS: [number, number, number][] = [
  [0, 0.032, 0],
  [-0.028, -0.017, Math.PI * 0.667],
  [0.028, -0.017, -Math.PI * 0.667],
];

interface PortalGunGroupProps {
  tipRef: React.MutableRefObject<THREE.Group | null>;
  active: boolean;
}

/**
 * Richly detailed 3D Rick-and-Morty-style Portal Gun (~0.30m long).
 * Mounted as a normal direct child of <NeoCharacter> and synced every frame
 * to either Hand.R (while firing) or Hips right-side holster (always visible!).
 * Local frame: +Y = emitter barrel forward, +Z = glowing fluid dome UP, -Z = ergonomic grip.
 */
function PortalGunGroup({ tipRef, active }: PortalGunGroupProps) {
  const fluidMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lensMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const prongMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.033);
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * (active ? 8.5 : 2.8)) * (active ? 0.18 : 0.08);

    if (fluidMatRef.current) {
      fluidMatRef.current.emissiveIntensity = (active ? 2.5 : 1.1) * pulse;
    }
    if (lensMatRef.current) {
      lensMatRef.current.emissiveIntensity = (active ? 3.1 : 0.6) * pulse;
    }
    for (let i = 0; i < prongMatRefs.current.length; i++) {
      const m = prongMatRefs.current[i];
      if (m) m.emissiveIntensity = (active ? 2.2 : 0.45) * pulse;
    }
    if (lightRef.current) {
      const targetIntensity = (active ? 1.6 : 0.35) * pulse;
      lightRef.current.intensity = THREE.MathUtils.damp(
        lightRef.current.intensity,
        targetIntensity,
        10,
        dt,
      );
    }
  });

  return (
    <group name="neo-portal-gun">
      {/* Dark ribbed ergonomic handle + trigger guard gripped right in Neo's palm */}
      <mesh position={[0, -0.015, -0.028]} rotation={[-0.28, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.042, 0.105, 0.072]} />
        <meshStandardMaterial color="#1e293b" roughness={0.78} metalness={0.18} />
      </mesh>
      {/* Subtle rubberized grip ribs */}
      {[-0.042, -0.024, -0.006, 0.012].map((ry, i) => (
        <mesh key={i} position={[0, ry, -0.036]} rotation={[-0.28, 0, 0]}>
          <boxGeometry args={[0.045, 0.008, 0.056]} />
          <meshStandardMaterial color="#0f172a" roughness={0.85} metalness={0.12} />
        </mesh>
      ))}
      {/* Trigger guard loop */}
      <mesh position={[0, 0.038, -0.012]} castShadow>
        <boxGeometry args={[0.018, 0.038, 0.034]} />
        <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.62} />
      </mesh>
      {/* Pommel base cap */}
      <mesh position={[0, -0.068, -0.046]} rotation={[-0.28, 0, 0]}>
        <boxGeometry args={[0.048, 0.014, 0.066]} />
        <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.65} />
      </mesh>

      {/* Main sculpted brushed-aluminum / light-grey chassis (0.085 x 0.24 x 0.085) */}
      <mesh position={[0, 0.088, 0.032]} castShadow receiveShadow>
        <boxGeometry args={[0.085, 0.24, 0.074]} />
        <meshPhysicalMaterial
          color="#e2e8f0"
          roughness={0.34}
          metalness={0.28}
          clearcoat={0.25}
          clearcoatRoughness={0.3}
        />
      </mesh>

      {/* Chamfered top spine cap for iconic rounded silhouette */}
      <mesh position={[0, 0.086, 0.071]} castShadow>
        <boxGeometry args={[0.068, 0.218, 0.016]} />
        <meshPhysicalMaterial
          color="#cbd5e1"
          roughness={0.32}
          metalness={0.42}
          clearcoat={0.3}
        />
      </mesh>

      {/* Chamfered side trim panels */}
      <mesh position={[-0.045, 0.095, 0.032]} castShadow>
        <boxGeometry args={[0.012, 0.195, 0.052]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.38} metalness={0.55} />
      </mesh>
      <mesh position={[0.045, 0.095, 0.032]} castShadow>
        <boxGeometry args={[0.012, 0.195, 0.052]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.38} metalness={0.55} />
      </mesh>

      {/* Side glowing green energy sight strips */}
      <mesh position={[-0.0515, 0.105, 0.032]}>
        <boxGeometry args={[0.004, 0.09, 0.012]} />
        <meshStandardMaterial
          color="#4ade80"
          emissive="#22c55e"
          emissiveIntensity={active ? 1.8 : 0.7}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0.0515, 0.105, 0.032]}>
        <boxGeometry args={[0.004, 0.09, 0.012]} />
        <meshStandardMaterial
          color="#4ade80"
          emissive="#22c55e"
          emissiveIntensity={active ? 1.8 : 0.7}
          toneMapped={false}
        />
      </mesh>

      {/* Brushed chrome collar ring anchoring the large glass fluid dome */}
      <mesh position={[0, 0.102, 0.078]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.052, 0.057, 0.02, 24]} />
        <meshStandardMaterial color="#64748b" roughness={0.26} metalness={0.82} />
      </mesh>

      {/* Inner glowing emerald-lime portal fluid sphere (pulsing) */}
      <mesh position={[0, 0.102, 0.092]}>
        <sphereGeometry args={[0.042, 20, 18]} />
        <meshStandardMaterial
          ref={fluidMatRef}
          color="#22c55e"
          emissive="#4ade80"
          emissiveIntensity={2.5}
          roughness={0.18}
          metalness={0.05}
          toneMapped={false}
        />
      </mesh>

      {/* Large translucent glass fluid dome (radius 0.052m, clearcoat sheen) */}
      <mesh position={[0, 0.102, 0.092]}>
        <sphereGeometry args={[0.052, 24, 20]} />
        <meshPhysicalMaterial
          color="#bbf7d0"
          roughness={0.08}
          metalness={0.05}
          clearcoat={1.0}
          clearcoatRoughness={0.06}
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </mesh>

      {/* Real emerald pointLight casting glow onto Neo's white lab coat & fingers */}
      <pointLight
        ref={lightRef}
        position={[0, 0.105, 0.125]}
        color="#4ade80"
        intensity={active ? 1.6 : 0.35}
        distance={2.6}
        decay={2}
      />

      {/* Rear dimensional readout display panel bezel */}
      <mesh position={[0, 0.008, 0.081]} castShadow>
        <boxGeometry args={[0.056, 0.032, 0.012]} />
        <meshStandardMaterial color="#0f172a" roughness={0.32} metalness={0.45} />
      </mesh>
      {/* Dimensional coordinates LED readouts */}
      <mesh position={[-0.012, 0.012, 0.088]}>
        <boxGeometry args={[0.018, 0.009, 0.004]} />
        <meshStandardMaterial
          color="#86efac"
          emissive="#22c55e"
          emissiveIntensity={2.0}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0.014, 0.012, 0.088]}>
        <boxGeometry args={[0.016, 0.009, 0.004]} />
        <meshStandardMaterial
          color="#bef264"
          emissive="#84cc16"
          emissiveIntensity={1.7}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[-0.012, 0.002, 0.088]}>
        <boxGeometry args={[0.012, 0.005, 0.004]} />
        <meshStandardMaterial
          color="#4ade80"
          emissive="#16a34a"
          emissiveIntensity={1.5}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0.012, 0.002, 0.088]}>
        <sphereGeometry args={[0.004, 8, 8]} />
        <meshStandardMaterial
          color="#f87171"
          emissive="#ef4444"
          emissiveIntensity={1.8}
          toneMapped={false}
        />
      </mesh>

      {/* Rear metallic heel cap */}
      <mesh position={[0, -0.034, 0.032]} castShadow>
        <boxGeometry args={[0.076, 0.018, 0.064]} />
        <meshStandardMaterial color="#475569" roughness={0.35} metalness={0.72} />
      </mesh>

      {/* Front metallic emitter barrel ring */}
      <mesh position={[0, 0.214, 0.032]} castShadow>
        <cylinderGeometry args={[0.038, 0.044, 0.032, 22]} />
        <meshStandardMaterial color="#334155" roughness={0.3} metalness={0.78} />
      </mesh>
      {/* Brushed silver muzzle bevel collar */}
      <mesh position={[0, 0.232, 0.032]}>
        <cylinderGeometry args={[0.033, 0.038, 0.014, 22]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.25} metalness={0.85} />
      </mesh>
      {/* Bright glowing inner emitter lens */}
      <mesh position={[0, 0.24, 0.032]}>
        <cylinderGeometry args={[0.024, 0.024, 0.008, 18]} />
        <meshStandardMaterial
          ref={lensMatRef}
          color="#ecfccb"
          emissive="#4ade80"
          emissiveIntensity={3.1}
          toneMapped={false}
        />
      </mesh>

      {/* 3 distinct metallic & glowing emerald nozzle prongs */}
      {PRONG_OFFSETS.map(([px, pz], idx) => (
        <group key={idx} position={[px, 0.242, 0.032 + pz]}>
          {/* Metallic base mount */}
          <mesh position={[0, 0.004, 0]} castShadow>
            <cylinderGeometry args={[0.008, 0.011, 0.02, 10]} />
            <meshStandardMaterial color="#475569" roughness={0.3} metalness={0.82} />
          </mesh>
          {/* Glowing emerald emitter prong tip */}
          <mesh position={[0, 0.026, 0]} castShadow>
            <cylinderGeometry args={[0.0045, 0.0075, 0.032, 10]} />
            <meshStandardMaterial
              ref={(el) => {
                prongMatRefs.current[idx] = el;
              }}
              color="#86efac"
              emissive="#22c55e"
              emissiveIntensity={2.2}
              roughness={0.18}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* World-space muzzle tip anchor synced every frame for PortalBeam */}
      <group ref={tipRef} position={[0, 0.28, 0.015]} />
    </group>
  );
}

function findBoneRobust(
  root: THREE.Object3D,
  exactNames: string[],
  pattern: RegExp,
): THREE.Object3D | null {
  for (const name of exactNames) {
    const found = root.getObjectByName(name);
    if (found) return found;
  }
  let match: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (match) return;
    if (obj.name && pattern.test(obj.name)) {
      match = obj;
    }
  });
  return match;
}

export function NeoCharacter({
  gesture,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  showPortalGun = false,
  clickable = false,
  onSelect,
  gunTipRef,
  enableHeadLook = true,
}: NeoCharacterProps) {
  const groupRef = useRef<THREE.Group>(null);
  const gunGroupRef = useRef<THREE.Group>(null);
  const localTipRef = useRef<THREE.Group | null>(null);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);
  const drawBlendRef = useRef(showPortalGun ? 1 : 0);
  const [hovered, setHovered] = useState(false);

  const { scene, animations } = useGLTF(NEO_MODEL_URL);

  const { clonedScene, handBone, hipsBone, headBone } = useMemo(() => {
    const clone = SkeletonUtils.clone(scene);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const hand = findBoneRobust(clone, ['Hand.R', 'HandR', 'mixamorigRightHand'], /hand.*r/i);
    const hips = findBoneRobust(clone, ['Hips', 'Pelvis', 'mixamorigHips'], /hips|pelvis/i);
    const head = findBoneRobust(clone, ['Head', 'mixamorigHead'], /^head$/i);
    return { clonedScene: clone, handBone: hand, hipsBone: hips, headBone: head };
  }, [scene]);

  const { actions } = useAnimations(animations, groupRef);

  // Smooth cursor state when Neo is clickable in the town plaza
  useEffect(() => {
    if (!clickable) {
      setHovered(false);
      return;
    }
    document.body.style.cursor = hovered ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered, clickable]);

  // Velocity-matched cross-fade between Idle, Wave, PortalShoot, and Dance clips
  useEffect(() => {
    if (!actions) return;

    const targetAction = actions[gesture] ?? actions['Idle'] ?? Object.values(actions)[0];
    if (!targetAction) return;

    const prevAction = activeActionRef.current;

    targetAction.enabled = true;
    targetAction.setEffectiveTimeScale(1);
    targetAction.setEffectiveWeight(1);

    if (gesture === 'PortalShoot') {
      targetAction.setLoop(THREE.LoopOnce, 1);
      targetAction.clampWhenFinished = true;
    } else {
      targetAction.setLoop(THREE.LoopRepeat, Infinity);
      targetAction.clampWhenFinished = false;
    }

    if (prevAction && prevAction !== targetAction) {
      targetAction.reset().play();
      prevAction.crossFadeTo(targetAction, 0.36, true);
    } else if (!prevAction) {
      targetAction.reset().fadeIn(0.24).play();
    } else {
      targetAction.reset().play();
    }

    activeActionRef.current = targetAction;
  }, [actions, gesture]);

  // Clean up mixer action fade on unmount
  useEffect(() => {
    return () => {
      activeActionRef.current?.fadeOut(0.15);
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.033);

    // Subtle natural cursor head-tracking while standing Idle
    if (enableHeadLook && gesture === 'Idle' && headBone) {
      const targetYaw = THREE.MathUtils.clamp(state.pointer.x * 0.24, -0.26, 0.26);
      const targetPitch = THREE.MathUtils.clamp(-state.pointer.y * 0.14, -0.14, 0.14);
      headBone.rotation.y = THREE.MathUtils.damp(headBone.rotation.y, targetYaw, 4.5, dt);
      headBone.rotation.x = THREE.MathUtils.damp(headBone.rotation.x, targetPitch, 4.5, dt);
    }

    // Smoothly interpolate portal gun between hip holster (0) and right-hand grip (1)
    drawBlendRef.current = THREE.MathUtils.damp(
      drawBlendRef.current,
      showPortalGun ? 1 : 0,
      9.5,
      dt,
    );
    const blend = drawBlendRef.current;

    // Track portal gun directly from live bone world matrices in local groupRef space
    const gunGroup = gunGroupRef.current;
    const parent = groupRef.current;
    if (gunGroup && parent && (handBone || hipsBone)) {
      parent.updateWorldMatrix(true, false);
      _tmpParentInvMat.copy(parent.matrixWorld).invert();

      const holsterBone = hipsBone ?? handBone!;
      const holsterOffset = hipsBone ? HOLSTER_OFFSET_MAT : HAND_OFFSET_MAT;
      holsterBone.updateWorldMatrix(true, false);
      _tmpTargetMat.multiplyMatrices(holsterBone.matrixWorld, holsterOffset);
      _tmpLocalMat.multiplyMatrices(_tmpParentInvMat, _tmpTargetMat);
      _tmpLocalMat.decompose(_tmpHolsterPos, _tmpHolsterQuat, _tmpHolsterScale);

      const gripBone = handBone ?? hipsBone!;
      const gripOffset = handBone ? HAND_OFFSET_MAT : HOLSTER_OFFSET_MAT;
      gripBone.updateWorldMatrix(true, false);
      _tmpTargetMat.multiplyMatrices(gripBone.matrixWorld, gripOffset);
      _tmpLocalMat.multiplyMatrices(_tmpParentInvMat, _tmpTargetMat);
      _tmpLocalMat.decompose(_tmpHandPos, _tmpHandQuat, _tmpHandScale);

      gunGroup.position.lerpVectors(_tmpHolsterPos, _tmpHandPos, blend);
      gunGroup.quaternion.slerpQuaternions(_tmpHolsterQuat, _tmpHandQuat, blend);
      gunGroup.scale.lerpVectors(_tmpHolsterScale, _tmpHandScale, blend);
      gunGroup.updateMatrixWorld(true);
    }

    // Keep gunTipRef synced to the live world-space muzzle nozzle position every frame
    if (localTipRef.current && gunTipRef) {
      localTipRef.current.getWorldPosition(gunTipRef.current);
    }
  });

  return (
    <group
      ref={groupRef}
      name="neo-character"
      position={position}
      rotation={rotation}
      scale={scale}
      onPointerOver={(e) => {
        if (!clickable) return;
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={(e) => {
        if (!clickable) return;
        e.stopPropagation();
        setHovered(false);
      }}
      onClick={(e) => {
        if (!clickable || !onSelect) return;
        e.stopPropagation();
        onSelect();
      }}
    >
      <primitive object={clonedScene} />

      {/* Direct-child Portal Gun tracked imperatively to Hand.R (firing) or Hips (holstered) */}
      <group ref={gunGroupRef} name="neo-portal-gun-anchor">
        <PortalGunGroup tipRef={localTipRef} active={showPortalGun} />
      </group>

      {/* Generous invisible hit capsule so clicking Neo in the plaza is effortless */}
      {clickable && (
        <mesh position={[0, 0.92, 0]}>
          <capsuleGeometry args={[0.42, 1.05, 6, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      )}
    </group>
  );
}

useGLTF.preload(NEO_MODEL_URL);
